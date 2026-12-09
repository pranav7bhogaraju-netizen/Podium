/* Duels: two conductors lead the same piece at the same time. Each side of the
   stage shows one conductor's baton (never a camera picture). Both are scored
   by the same judge (Session); the higher score wins.

   Opponents: a bot (four difficulties), a friend over the internet (direct
   peer-to-peer link, see net.js), or a friend on the same computer (taking
   turns, with the first player's baton replayed beside the second).

   Ratings: an Elo-style rating per input type. Webcam and mouse conducting
   are rated separately, because the mouse is much easier; a webcam-vs-mouse
   match is friendly and does not change ratings. */
(function () {
  const { Patterns, Music, Session, Net } = window.Podium;
  const $ = (s, el = document) => el.querySelector(s);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const O = Patterns.ORIGIN;
  const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

  // ------------------------------------------------------------ ratings & levels
  const START = 1000;
  const LEVELS = [
    [0, 'Back desk'], [1050, 'Section player'], [1125, 'Principal'], [1200, 'Concertmaster'], [1300, 'Chorus master'],
    [1400, 'Assistant conductor'], [1500, 'Associate conductor'], [1600, 'Music director'], [1750, 'Maestro'],
  ];
  function levelOf(r) { let i = 0; LEVELS.forEach(([min], k) => { if (r >= min) i = k; }); return { n: i + 1, name: LEVELS[i][1], next: LEVELS[i + 1] ? LEVELS[i + 1][0] : null, min: LEVELS[i][0] }; }
  const INPUT_NAME = { camera: 'Webcam', mouse: 'Mouse' };

  const BOTS = [
    { id: 'easy', name: 'Tuba Tim', level: 'Easy', rating: 850, blurb: 'Enthusiastic. Not always sure which way beat 2 goes.',
      tb: 0.16, jit: 0.22, wrong: 0.36, dyn: 0, hold: 0.8, rit: 0.2 },
    { id: 'medium', name: 'Andante Ann', level: 'Medium', rating: 1050, blurb: 'Solid and steady, a little shy with dynamics.',
      tb: 0.1, jit: 0.15, wrong: 0.2, dyn: 0.25, hold: 1.3, rit: 0.5 },
    { id: 'hard', name: 'Allegra', level: 'Hard', rating: 1250, blurb: 'Precise, musical, rarely drops a beat.',
      tb: 0.06, jit: 0.1, wrong: 0.09, dyn: 0.55, hold: 1.8, rit: 0.8 },
    { id: 'maestro', name: 'The Metronome', level: 'Maestro', rating: 1500, blurb: 'Never late. Never early. Never smiles.',
      tb: 0.012, jit: 0.015, wrong: 0.004, dyn: 1, hold: 2.6, rit: 1 },
  ];

  let app = null;
  const store = () => app.store;
  function ratingOf(input) {
    const s = store(); s.ratings = s.ratings || {};
    return s.ratings[input] || (s.ratings[input] = { r: START, games: 0, w: 0, l: 0, d: 0 });
  }
  function rate(input, oppRating, result) { // result 1 / 0.5 / 0
    const R = ratingOf(input);
    const E = 1 / (1 + Math.pow(10, (oppRating - R.r) / 400));
    const K = R.games < 10 ? 40 : 24;
    const delta = Math.round(K * (result - E));
    const before = R.r;
    R.r = Math.max(100, R.r + delta); R.games++;
    if (result === 1) R.w++; else if (result === 0) R.l++; else R.d++;
    return { before, after: R.r, delta: R.r - before };
  }

  // ------------------------------------------------------------ state
  let D = null;          // the current duel
  let link = null;       // peer link (online)
  let net = { role: null, opp: null, oppReady: false, setupPiece: null }; // online state that survives rematches
  const silentOrch = { get now() { return performance.now() / 1000; }, outputLatency: 0, play() {}, setDynamic() {}, releaseHeld() {}, panic() {}, setClickVolume() {} };

  const myInput = () => app.tracker.mode || store().settings.input || 'camera';
  const myName = () => (store().duelName || '').trim() || 'You';
  const pieceById = (id) => Music.byId(id) || Music.PIECES[0];

  function newDuel(kind, extra) {
    return Object.assign({
      kind, piece: pieceById($('#d-piece').value), phase: 'setup',
      me: { name: myName(), trail: [], flashes: [], live: null, result: null, session: null, ready: false },
      them: { name: '', trail: [], flashes: [], live: null, result: null, session: null, bar: 0, status: '' },
    }, extra);
  }

  // ------------------------------------------------------------ geometry
  function boxes(W, H) {
    const gap = 10, w = (W - gap) / 2;
    return [{ x: 0, y: 0, w, h: H }, { x: w + gap, y: 0, w, h: H }];
  }
  function mapFor(box, hand, meter) {
    const tb = Patterns.bbox(Patterns.path(meter, hand));
    const top = Math.min(84, box.h * 0.3), avail = box.h - top - 14; // keep clear of the score cards
    const sw = Math.min(box.w * 0.8 / tb.w, avail * 0.86 / tb.h);
    const cx = box.x + box.w / 2, cy = box.y + top + avail / 2;
    return { sw, ax: cx - tb.cx * sw, ay: cy - tb.cy * sw, sideO: hand === 'left' ? -O[0] : O[0], hand, meter };
  }
  const toS = (m, ux, uy) => [m.ax + (ux - m.sideO) * m.sw, m.ay + (uy - O[1]) * m.sw];

  // ------------------------------------------------------------ bots
  function makeBot(def, piece) {
    const s = new Session({ orch: silentOrch, mode: 'lead', piece, hand: 'right', scoreDynamics: true, latencyMs: 0 });
    const m = piece.meter;
    return { def, s, meter: m, phase: m - 1 - 0.6, last: null, startAt: performance.now() + 900 + Math.random() * 1500,
      tempoMul: 1 + gauss() * def.tb, beatMul: 1, beatIdx: -99, wrong: new Set(), freezeUntil: 0, frozeFor: null, size: 1 };
  }
  function botSample(b, now) {
    const s = b.s, info = s.info(), def = b.def;
    if (b.last == null) b.last = now;
    const dt = (now - b.last) / 1000; b.last = now;
    if (now >= b.startAt) {
      let tempo = (info.tempoMark && info.tempoMark.bpm) || s.piece.tempo;
      tempo *= b.tempoMul;
      if (info.rit) tempo *= 1 - 0.25 * def.rit;
      if (info.hold && b.frozeFor !== s.holdBeat + ':' + s.state) { b.frozeFor = s.holdBeat + ':' + s.state; b.freezeUntil = now + 1000 * Math.max(0.65, def.hold + gauss() * 0.25); }
      if (now >= b.freezeUntil) b.phase += dt * tempo * b.beatMul / 60;
      const bi = Math.floor(b.phase);
      if (bi !== b.beatIdx) {
        b.beatIdx = bi; b.beatMul = clamp(1 + gauss() * def.jit, 0.6, 1.5);
        if (Math.random() < def.wrong) b.wrong.add(bi + 1);
        const mark = info.mark && Music.MARK_SIZE[info.mark] ? Music.MARK_SIZE[info.mark] : 1;
        b.size = (1 + (mark - 1) * def.dyn) * (1 + gauss() * 0.06);
      }
    }
    let [x, y] = Patterns.point(b.meter, b.phase, 'right');
    if (b.wrong.has(Math.ceil(b.phase))) x = -x;
    b.ss = b.ss == null ? b.size : b.ss + 0.06 * (b.size - b.ss);
    x *= b.ss; y = 0.45 + (y - 0.45) * b.ss;
    b.sx = b.sx == null ? x : b.sx + 0.3 * (x - b.sx); // a hand cannot teleport: glide into a wrong-way beat
    const j = () => gauss() * 0.004;
    return { t: now, x: O[0] + b.sx + j(), y: O[1] + y + j(), visible: true };
  }

  // ------------------------------------------------------------ live score
  function liveScore(s) {
    if (!s || s.state === 'waiting' || s.state === 'idle') return null;
    const n = s.ictuses.filter((i) => i.beat != null).length;
    if (n < 8) return null;
    try {
      const r = s.results();
      const parts = r.parts.filter((p) => p.key !== 'complete');
      const w = parts.reduce((a, p) => a + p.weight, 0);
      return w ? Math.round(100 * parts.reduce((a, p) => a + p.score * p.weight, 0) / w) : null;
    } catch (e) { return null; }
  }

  // ------------------------------------------------------------ stage
  function openStage() {
    const opening = app.openDuelStage();
    const hand = store().settings.hand;
    app.tracker.mouseFrameFn = (W, H) => { const m = mapFor(boxes(W, H)[0], hand, D.piece.meter); return { sw: m.sw, cx: m.ax - m.sideO * m.sw, cy: m.ay - O[1] * m.sw }; };
    $('#duel-hud').hidden = false;
    renderHud(); setupMsg();
    const d = D;
    return Promise.resolve(opening).then(() => { if (D === d && !D.left) { renderHud(); setupMsg(); } });
  }
  function setupMsg() {
    const who = D.them.name;
    if (D.kind === 'local') app.setMsg(`${D.me.name}: press Ready, then give a preparatory beat and the downbeat.`);
    else if (D.kind === 'online') app.setMsg(net.oppReady ? `${who} is ready. Press Ready when you are.` : `Press Ready. The duel starts when you and ${who} are both ready.`);
    else app.setMsg(`Press Ready. After a 3-second count, ${who} and you both start ${D.piece.short}.`);
    setStartLabel('Ready');
  }
  function setStartLabel(t) { const b = $('#btn-start'); b.textContent = t; b.disabled = false; $('#btn-stop').hidden = !(D && (D.phase === 'playing' || D.phase === 'countdown')); }

  function leaveStage() {
    if (!D) return;
    if (D.phase === 'playing' || D.phase === 'countdown') forfeit(true);
    stopSessions();
    app.tracker.mouseFrameFn = null;
    $('#duel-hud').hidden = true; $('#duel-count').hidden = true;
    D.left = true;
  }
  function stopSessions() {
    for (const side of [D.me, D.them]) if (side.session) { side.session.o.onDone = null; side.session.stop(); side.session = null; }
    clearInterval(D.countTimer);
  }

  function ready() {
    if (!D || D.left) return;
    if (D.phase === 'done') { rematch(); return; }
    if (D.phase !== 'setup') return;
    if (!app.tracker.mode) { app.toast('Turn on the camera, or choose the mouse, first.'); return; }
    D.me.ready = true;
    if (D.kind === 'online') {
      link.send({ t: 'ready', input: myInput(), rating: ratingOf(myInput()).r });
      setStartLabel('Waiting…'); $('#btn-start').disabled = true;
      app.setMsg(`Waiting for ${D.them.name}…`);
      if (net.role === 'host' && net.oppReady) { link.send({ t: 'go' }); countdown(); }
      return;
    }
    countdown();
  }

  function countdown() {
    if (D.kind === 'online') D.rated = D.them.input === myInput();
    else if (D.kind === 'bot') D.rated = true;
    D.input = myInput();
    D.phase = 'countdown'; net.oppReady = false;
    app.ensureAudio();
    const el = $('#duel-count'); el.hidden = false;
    let n = 3;
    const tickN = () => {
      if (!D || D.left) return;
      if (n === 0) { el.hidden = true; clearInterval(D.countTimer); begin(); return; }
      el.textContent = n; el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
      if (app.orch) app.orch.play('click', n === 1 ? 96 : 89, app.orch.now + 0.01, 0.1, 0.9);
      n--;
    };
    tickN(); D.countTimer = setInterval(tickN, 1000);
    app.setMsg(''); $('#btn-start').disabled = true; $('#btn-stop').hidden = false;
  }

  function begin() {
    D.phase = 'playing'; D.t0 = performance.now();
    const hand = store().settings.hand;
    const s = new Session({
      orch: app.orch, mode: 'lead', piece: D.piece, hand, scoreDynamics: true,
      latencyMs: app.tracker.mode === 'camera' ? store().settings.latencyMs : 0,
      onMessage: (m) => app.setMsg(m), onDone: (r) => meDone(r),
    });
    D.me.session = s; D.me.rec = []; s.start();
    if (D.kind === 'bot') {
      D.bot = makeBot(D.botDef, D.piece);
      D.them.session = D.bot.s; D.bot.s.o.onDone = (r) => themDone({ total: r.total, parts: r.parts });
      D.bot.s.start();
    }
    $('#btn-start').textContent = 'Conducting…'; $('#btn-start').disabled = true;
  }

  function meDone(r) {
    D.me.result = { total: r.total, parts: r.parts, tips: r.tips };
    D.me.session = null;
    if (D.kind === 'online') link.send({ t: 'done', total: r.total, parts: r.parts.map((p) => ({ label: p.label, score: p.score, key: p.key })) });
    if (D.kind === 'local' && D.turn === 1) { passBaton(); return; }
    if (D.them.result) finish();
    else { D.phase = 'waiting'; app.setMsg(`Finished. Waiting for ${D.them.name}…`); }
  }
  function themDone(res) {
    D.them.result = res; D.them.status = 'finished';
    if (D.them.session && D.kind === 'bot') D.them.session = null;
    if (D.me.result) finish();
  }

  function forfeit(silent) {
    if (!D || D.phase === 'done') return;
    const wasLocalTurn1 = D.kind === 'local' && D.turn === 1;
    if (D.me.session) { D.me.session.o.onDone = null; D.me.session.stop(); D.me.session = null; }
    D.me.result = { total: 0, parts: [], forfeit: true };
    if (D.kind === 'online') link.send({ t: 'done', total: 0, parts: [], forfeit: true });
    if (D.kind === 'bot' && D.them.session) { D.them.session.o.onDone = null; D.them.session.stop(); D.them.session = null; if (!D.them.result) D.them.result = { total: liveScore(D.bot.s) || 50, parts: [] }; }
    if (wasLocalTurn1) { D.phase = 'done'; if (!silent) app.go('duel'); return; }
    if (!D.them.result) D.them.result = { total: D.them.live || 0, parts: [], unfinished: true };
    if (!silent) finish(); else { D.phase = 'done'; }
  }

  // ------------------------------------------------------------ same computer
  function passBaton() {
    D.phase = 'pass';
    D.rec1 = D.me.rec; D.res1 = D.me.result;
    $('#dp-title').textContent = `Pass the baton to ${D.names[1]}`;
    $('#dp-text').textContent = `${D.names[0]} has finished (the score stays secret until the end). ${D.names[1]}, stand where ${D.names[0]} stood. ${D.names[0]}'s baton will be replayed beside you.`;
    $('#duel-pass').hidden = false;
  }
  function secondTurn() {
    $('#duel-pass').hidden = true;
    D.turn = 2;
    D.me = { name: D.names[1], trail: [], flashes: [], live: null, result: null, session: null };
    D.them = { name: D.names[0], trail: [], flashes: [], live: null, result: D.res1, session: null, status: 'replay', rec: D.rec1 };
    D.phase = 'setup'; renderHud(); setupMsg();
  }

  // ------------------------------------------------------------ results
  function finish() {
    D.phase = 'done';
    stopSessions();
    const a = D.me.result, b = D.them.result;
    const meName = D.kind === 'local' ? D.me.name : 'You';
    let outcome = a.total > b.total ? 1 : a.total < b.total ? 0 : 0.5;
    if (a.forfeit && !b.forfeit) outcome = 0;
    if (b.unfinished && !a.forfeit) outcome = 1;
    let ratingLine = '';
    if (D.kind === 'local') ratingLine = 'Same-computer duels are friendly: no ratings change.';
    else if (b.unfinished && D.kind === 'online') ratingLine = `${D.them.name} left before the end. No ratings change.`;
    else if (D.rated) {
      const oppR = D.kind === 'bot' ? D.botDef.rating : D.them.rating;
      const ch = rate(D.input, oppR, outcome);
      const lv = levelOf(ch.after), was = levelOf(ch.before);
      ratingLine = `${INPUT_NAME[D.input]} rating ${ch.before} → ${ch.after} (${ch.delta >= 0 ? '+' : ''}${ch.delta}). Level ${lv.n}: ${lv.name}.` + (lv.n > was.n ? ' Promoted!' : lv.n < was.n ? '' : '');
      D.levelUp = lv.n > was.n;
    } else ratingLine = 'Webcam against mouse is a friendly match: no ratings change.';
    const h = store().duelHistory = store().duelHistory || [];
    h.unshift({ at: Date.now(), kind: D.kind, opp: D.them.name, meName: D.me.name, piece: D.piece.short, me: a.total, them: b.total, outcome, input: D.input, rated: !!D.rated && !b.unfinished && D.kind !== 'local' });
    h.length = Math.min(h.length, 20);
    app.save();

    const winner = outcome === 1 ? meName : outcome === 0 ? D.them.name : null;
    $('#dr-eyebrow').textContent = `${D.piece.short} · ${D.kind === 'bot' ? D.botDef.level + ' bot' : D.kind === 'online' ? 'Online duel' : 'Same-computer duel'}`;
    $('#dr-title').textContent = !winner ? 'A draw!' : D.kind === 'local' ? `${winner} wins!` : outcome === 1 ? 'You win!' : `${winner} wins.`;
    $('#dr-me-name').textContent = meName; $('#dr-them-name').textContent = D.them.name;
    app.countUp($('#dr-me-score'), a.total); app.countUp($('#dr-them-score'), b.total);
    $('#dr-me').classList.toggle('win', outcome === 1); $('#dr-them').classList.toggle('win', outcome === 0);
    const tbl = $('#dr-table'); tbl.innerHTML = '';
    const labels = [...new Set([...(a.parts || []), ...(b.parts || [])].map((p) => p.label))];
    if (labels.length) {
      const head = document.createElement('tr'); head.innerHTML = '<th></th><th></th><th></th>'; head.children[1].textContent = meName; head.children[2].textContent = D.them.name; tbl.appendChild(head);
      for (const L of labels) {
        const pa = (a.parts || []).find((p) => p.label === L), pb = (b.parts || []).find((p) => p.label === L);
        const va = pa ? Math.round(pa.score * 100) : null, vb = pb ? Math.round(pb.score * 100) : null;
        const tr = document.createElement('tr'); tr.innerHTML = '<td></td><td></td><td></td>';
        tr.children[0].textContent = L; tr.children[1].textContent = va ?? '–'; tr.children[2].textContent = vb ?? '–';
        if (va != null && vb != null && va !== vb) tr.children[va > vb ? 1 : 2].classList.add('better');
        tbl.appendChild(tr);
      }
    }
    $('#dr-note').textContent = a.forfeit ? 'You stopped before the end, which counts as a loss.' : b.unfinished ? `${D.them.name} did not finish.` : '';
    $('#dr-rating').textContent = ratingLine;
    $('#dr-rating').classList.toggle('up', !!D.levelUp);
    $('#dr-rematch').hidden = D.kind === 'online' && (!link || link.state !== 'open');
    const box = $('#duel-res'); box.hidden = false; box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
    if (app.orch) app.orch.applause(outcome === 1 ? 0.9 : outcome === 0.5 ? 0.5 : 0.25, outcome === 1 ? 5 : 3);
    setStartLabel('Rematch'); $('#btn-stop').hidden = true; app.setMsg('');
  }

  function rematch() {
    $('#duel-res').hidden = true;
    const kind = D.kind;
    if (kind === 'online') { link.send({ t: 'rematch' }); }
    const extra = kind === 'bot' ? { botDef: D.botDef } : kind === 'local' ? { names: D.names, turn: 1 } : {};
    const piece = D.piece;
    D = newDuel(kind, extra); D.piece = piece;
    if (kind === 'bot') D.them.name = D.botDef.name;
    if (kind === 'local') { D.me.name = D.names[0]; D.them.name = D.names[1]; }
    if (kind === 'online') { D.them.name = net.opp.name; D.them.input = net.opp.input; D.them.rating = net.opp.rating; }
    renderHud(); setupMsg();
  }

  // ------------------------------------------------------------ per-frame (called by the app loop)
  function frame(s) {
    if (!D || D.left) return;
    const now = performance.now();
    const me = D.me, th = D.them;
    if (s && s.visible) me.trail.push({ t: now, x: s.x, y: s.y });
    trim(me.trail, now);
    if (me.session) {
      const ic = me.session.onSample(s);
      if (s && s.visible && D.phase === 'playing') me.rec.push({ t: now - D.t0, x: s.x, y: s.y });
      if (ic && !ic.cueEvent) {
        const f = beatFlash(ic, me.session.meter);
        me.flashes.push({ t: now, x: ic.x, y: ic.y, ...f });
        if (D.phase === 'playing') me.rec.push({ t: now - D.t0, beat: f, x: ic.x, y: ic.y });
        if (D.kind === 'online') link.send({ t: 'b', x: r3(ic.x), y: r3(ic.y), c: f.c, l: f.l });
      }
      if (D.kind === 'online' && s && s.visible && now - (D.lastSend || 0) > 33) { D.lastSend = now; link.send({ t: 'f', x: r3(s.x), y: r3(s.y) }); }
    }
    if (now - (D.lastLive || 0) > 600) {
      D.lastLive = now;
      if (me.session) {
        me.live = liveScore(me.session) ?? me.live;
        const info = me.session.info();
        me.bar = info.bar || 0;
        $('#r-bar').textContent = info.bar ? `${Math.max(1, info.bar)} / ${info.totalBars}` : '–';
        $('#r-bpm').textContent = info.bpm && info.state === 'playing' ? info.bpm : '–';
        $('#r-level').style.width = Math.round(100 * (me.session.level || 0)) + '%';
        if (D.kind === 'online') link.send({ t: 'live', s: me.live, bar: me.bar, st: me.session.state });
      }
      if (D.kind === 'bot' && th.session) { th.live = liveScore(th.session) ?? th.live; th.bar = th.session.info().bar || 0; }
    }
    // the opponent
    if (D.kind === 'bot' && th.session && D.phase !== 'setup') {
      const bs = botSample(D.bot, now);
      th.trail.push({ t: now, x: bs.x, y: bs.y });
      const ic = th.session.onSample(bs);
      if (ic && !ic.cueEvent) th.flashes.push({ t: now, x: ic.x, y: ic.y, ...beatFlash(ic, th.session.meter) });
    }
    if (D.kind === 'local' && D.turn === 2 && th.rec && D.phase === 'playing') {
      const el = now - D.t0;
      if (th.recI === undefined) th.recI = 0;
      while (th.recI < th.rec.length && th.rec[th.recI].t <= el) {
        const q = th.rec[th.recI++];
        if (q.beat) th.flashes.push({ t: now, x: q.x, y: q.y, ...q.beat }); else th.trail.push({ t: now, x: q.x, y: q.y });
      }
    }
    trim(th.trail, now);
    draw(now);
    renderHud();
  }
  const r3 = (v) => Math.round(v * 1000) / 1000;
  function trim(tr, now) { while (tr.length && now - tr[0].t > 900) tr.shift(); }
  function beatFlash(ic, meter) {
    if (ic.prep) return { c: 'ghost', l: 'prep' };
    if (ic.cutoff) return { c: 'brass', l: 'cut-off' };
    return { c: ic.dirOk === false ? 'warn' : 'good', l: String((ic.beat % meter) + 1) };
  }

  // ------------------------------------------------------------ drawing
  function draw(now) {
    const cv = $('#overlay'), g = cv.getContext('2d'), W = cv.clientWidth, H = cv.clientHeight;
    const col = app.colors;
    g.clearRect(0, 0, W, H);
    const [L, R] = boxes(W, H);
    g.fillStyle = 'rgba(255,255,255,.025)'; g.fillRect(R.x, R.y, R.w, R.h);
    g.strokeStyle = col.line || 'rgba(255,255,255,.12)'; g.lineWidth = 1; g.beginPath(); g.moveTo(L.w + 5, 12); g.lineTo(L.w + 5, H - 12); g.stroke();
    const meter = D.piece.meter, hand = store().settings.hand;
    const mm = mapFor(L, hand, meter), tm = mapFor(R, D.them.hand || 'right', meter);
    const myInfo = D.me.session ? D.me.session.info() : null;
    side(g, mm, D.me, col.brass, myInfo, now, col);
    side(g, tm, D.them, col.ghost, D.them.session ? D.them.session.info() : null, now, col);
    if (D.kind === 'local' && D.turn === 1) { g.fillStyle = col.muted || '#a69fb2'; g.font = `15px ${col.font}`; g.textAlign = 'center'; g.fillText(`${D.them.name} waits for their turn`, R.x + R.w / 2, R.y + R.h / 2); }
  }
  function side(g, m, who, color, info, now, col) {
    // pattern guide
    g.strokeStyle = col.ghost; g.globalAlpha = 0.22; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath();
    for (let k = 0; k <= m.meter * 40; k++) { const [px, py] = Patterns.point(m.meter, k / 40, m.hand); const X = m.ax + px * m.sw, Y = m.ay + py * m.sw; k ? g.lineTo(X, Y) : g.moveTo(X, Y); }
    g.stroke(); g.globalAlpha = 1;
    const next = info && info.beatInBar ? info.beatInBar % m.meter : -1;
    Patterns.RAW[m.meter].ictus.forEach((_, i) => {
      const [px, py] = Patterns.point(m.meter, i, m.hand), X = m.ax + px * m.sw, Y = m.ay + py * m.sw, hot = i === next;
      g.fillStyle = hot ? color : 'rgba(20,18,26,.8)'; g.strokeStyle = color; g.lineWidth = 1.2;
      g.beginPath(); g.arc(X, Y, hot ? 12 : 9, 0, 7); g.fill(); g.stroke();
      g.fillStyle = hot ? '#15131c' : color; g.font = `700 ${hot ? 12 : 10}px ${col.font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), X, Y + 1);
    });
    // trail
    const tr = who.trail;
    if (tr.length > 1) {
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (let i = 1; i < tr.length; i++) {
        const a = toS(m, tr[i - 1].x, tr[i - 1].y), b = toS(m, tr[i].x, tr[i].y), age = (now - tr[i].t) / 900;
        g.globalAlpha = Math.max(0, 1 - age); g.strokeStyle = color; g.lineWidth = 2 + 5 * (1 - age);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      }
      const t = toS(m, tr[tr.length - 1].x, tr[tr.length - 1].y);
      g.globalAlpha = 1; g.fillStyle = '#fff'; g.beginPath(); g.arc(t[0], t[1], 6, 0, 7); g.fill();
    }
    // beat rings
    who.flashes = who.flashes.filter((f) => now - f.t < 650);
    for (const f of who.flashes) {
      const age = (now - f.t) / 650, [X, Y] = toS(m, f.x, f.y), c = col[f.c] || color;
      g.globalAlpha = 1 - age; g.strokeStyle = c; g.lineWidth = 3;
      g.beginPath(); g.arc(X, Y, 10 + 26 * age, 0, 7); g.stroke();
      if (f.l) { g.fillStyle = c; g.font = `700 13px ${col.font}`; g.textAlign = 'center'; g.fillText(f.l, X, Y - 22 - 10 * age); }
    }
    g.globalAlpha = 1;
  }

  // ------------------------------------------------------------ HUD
  function renderHud() {
    if (!D) return;
    const total = Music.arrange(D.piece).bars;
    const put = (k, who, sub) => {
      $(`#dh-${k}-name`).textContent = who.name;
      $(`#dh-${k}-sub`).textContent = sub;
      const sc = who.result ? who.result.total : who.live;
      $(`#dh-${k}-score`).textContent = sc == null ? '–' : sc;
      $(`#dh-${k}-score`).classList.toggle('final', !!who.result);
      $(`#dh-${k}-prog`).style.width = Math.round(100 * clamp((who.result ? total : who.bar || 0) / total, 0, 1)) + '%';
    };
    const inp = myInput();
    put('me', D.me, D.kind === 'local' ? 'conducting now' : `${INPUT_NAME[inp]} · ${ratingOf(inp).r}`);
    const ts = D.kind === 'bot' ? `${D.botDef.level} bot · ${D.botDef.rating}`
      : D.kind === 'online' ? `${INPUT_NAME[D.them.input] || '…'} · ${D.them.rating ?? '…'}${D.them.status ? ' · ' + D.them.status : ''}`
        : D.turn === 2 ? 'replay of their turn' : 'next up';
    const hideTheirScore = D.kind === 'local' && D.turn === 2 && !D.me.result;
    put('them', hideTheirScore ? { ...D.them, live: null, result: null, bar: 0 } : D.them, ts);
    if (hideTheirScore) $('#dh-them-score').textContent = '?';
  }

  // ------------------------------------------------------------ online
  function setNetStatus(t, bad) { const el = $('#d-net-status'); el.textContent = t; el.classList.toggle('bad', !!bad); }
  function newLink() {
    if (link) { link.onclose = null; link.close(); }
    net = { role: null, opp: null, oppReady: false, setupPiece: null };
    link = new Net.Link({ stun: $('#d-stun').checked });
    link.onopen = () => {
      link.send({ t: 'hello', v: 1, name: myName(), input: myInput(), rating: ratingOf(myInput()).r, hand: store().settings.hand });
      if (net.role === 'host') link.send({ t: 'setup', piece: $('#d-piece').value });
      setNetStatus('Connected.');
    };
    link.onclose = (why) => {
      setNetStatus(why === 'failed' ? 'Could not connect. You may both need "Connect across the internet" ticked, or your networks block direct connections.' : 'The connection closed.', true);
      $('#d-connected').hidden = true;
      if (D && D.kind === 'online' && !D.left && D.phase !== 'done' && D.phase !== 'setup') { if (!D.them.result) D.them.result = { total: D.them.live || 0, parts: [], unfinished: true }; if (D.me.session) { D.me.session.o.onDone = null; D.me.session.stop(); D.me.session = null; D.me.result = D.me.result || { total: D.me.live || 0, parts: [] }; } finish(); }
      else if (D && D.kind === 'online' && !D.left && D.phase === 'setup') app.setMsg('Your friend disconnected.');
      updateOnlineUI();
    };
    link.onmessage = onNet;
    return link;
  }
  function onNet(m) {
    switch (m.t) {
      case 'hello':
        net.opp = { name: String(m.name || 'Friend').slice(0, 24), input: m.input === 'mouse' ? 'mouse' : 'camera', rating: clamp(+m.rating || START, 100, 4000), hand: m.hand === 'left' ? 'left' : 'right' };
        updateOnlineUI(); break;
      case 'setup':
        if (net.role === 'guest' && Music.byId(m.piece)) { net.setupPiece = m.piece; $('#d-piece').value = m.piece; updateOnlineUI(); if (D && D.kind === 'online' && D.phase === 'setup') { D.piece = pieceById(m.piece); } }
        break;
      case 'stage': if (net.role === 'guest' && (!D || D.left)) app.toast(`${net.opp ? net.opp.name : 'Your friend'} is on the podium. Click “Go to the podium”.`); break;
      case 'ready':
        if (net.opp) { net.opp.input = m.input === 'mouse' ? 'mouse' : 'camera'; net.opp.rating = clamp(+m.rating || START, 100, 4000); }
        net.oppReady = true;
        if (D && D.kind === 'online') { D.them.input = net.opp.input; D.them.rating = net.opp.rating; D.them.status = 'ready'; if (D.phase === 'setup') setupMsg(); }
        if (net.role === 'host' && D && D.kind === 'online' && D.me.ready && D.phase === 'setup') { link.send({ t: 'go' }); countdown(); }
        break;
      case 'go': if (D && D.kind === 'online' && D.phase === 'setup' && D.me.ready) countdown(); break;
      case 'f': if (D && D.kind === 'online' && isFinite(m.x) && isFinite(m.y)) D.them.trail.push({ t: performance.now(), x: +m.x, y: +m.y }); break;
      case 'b': if (D && D.kind === 'online' && isFinite(m.x)) D.them.flashes.push({ t: performance.now(), x: +m.x, y: +m.y, c: ['good', 'warn', 'ghost', 'brass'].includes(m.c) ? m.c : 'good', l: String(m.l || '').slice(0, 8) }); break;
      case 'live': if (D && D.kind === 'online') { D.them.live = m.s == null ? D.them.live : clamp(+m.s, 0, 100); D.them.bar = clamp(+m.bar || 0, 0, 999); D.them.status = m.st === 'waiting' ? 'starting' : 'conducting'; } break;
      case 'done':
        if (D && D.kind === 'online' && !D.them.result) {
          const parts = Array.isArray(m.parts) ? m.parts.slice(0, 12).map((p) => ({ label: String(p.label || '').slice(0, 30), score: clamp(+p.score || 0, 0, 1), key: String(p.key || '') })) : [];
          themDone({ total: clamp(Math.round(+m.total || 0), 0, 100), parts, forfeit: !!m.forfeit });
          if (!D.me.result && D.phase === 'playing') app.toast(`${D.them.name} has finished.`);
        }
        break;
      case 'rematch': if (D && D.kind === 'online' && D.phase === 'done' && !D.left) rematch(); break;
      case 'bye': break;
    }
  }
  function updateOnlineUI() {
    const open = link && link.state === 'open';
    $('#d-connected').hidden = !open || !net.opp;
    if (open && net.opp) {
      const same = net.opp.input === myInput();
      $('#d-opp-line').textContent = `Connected to ${net.opp.name} (${INPUT_NAME[net.opp.input]}, rating ${net.opp.rating}). ` + (same ? 'This duel is rated.' : `You use ${INPUT_NAME[myInput()].toLowerCase()}, they use ${INPUT_NAME[net.opp.input].toLowerCase()}: a friendly, unrated duel.`);
      $('#d-host-box').hidden = true; $('#d-join-box').hidden = true;
      $('#d-piece').disabled = net.role === 'guest';
      $('#d-piece-note').textContent = net.role === 'guest' ? `${net.opp.name} chooses the piece.` : '';
    } else { $('#d-piece').disabled = false; $('#d-piece-note').textContent = ''; }
  }
  async function hostInvite() {
    newLink(); net.role = 'host';
    $('#d-host-box').hidden = false; $('#d-join-box').hidden = true; $('#d-offer').value = 'Making your invite code…';
    try { $('#d-offer').value = await link.host(); setNetStatus('Send the invite code to your friend, then paste their reply code below.'); }
    catch (e) { setNetStatus('Could not create an invite: ' + e.message, true); }
  }
  async function hostConnect() {
    try { await link.accept($('#d-answer-in').value); setNetStatus('Connecting…'); }
    catch (e) { setNetStatus(e.message.includes('code') ? e.message : 'That does not look like a reply code. Paste the whole line, starting with PODIUM-DUEL-1.', true); }
  }
  async function guestJoin() {
    newLink(); net.role = 'guest';
    try { $('#d-answer').value = await link.join($('#d-offer-in').value); $('#d-answer-box').hidden = false; setNetStatus('Send the reply code back to your friend. You will connect when they paste it.'); }
    catch (e) { setNetStatus(e.message.includes('code') ? e.message : 'That does not look like an invite code. Paste the whole line, starting with PODIUM-DUEL-1.', true); }
  }
  async function copy(id) { const ta = $(id); ta.select(); try { await navigator.clipboard.writeText(ta.value); app.toast('Copied.'); } catch (e) { try { document.execCommand('copy'); app.toast('Copied.'); } catch (e2) { app.toast('Select it and copy with Ctrl+C / Cmd+C.'); } } }

  // ------------------------------------------------------------ starting duels
  function startBot(def) {
    D = newDuel('bot', { botDef: def }); D.them.name = def.name;
    openStage();
  }
  function startLocal() {
    const a = $('#d-p1').value.trim() || 'Player 1', b = $('#d-p2').value.trim() || 'Player 2';
    D = newDuel('local', { names: [a, b], turn: 1 }); D.me.name = a; D.them.name = b;
    openStage();
  }
  function startOnline() {
    if (!link || link.state !== 'open' || !net.opp) return;
    D = newDuel('online'); D.them.name = net.opp.name; D.them.input = net.opp.input; D.them.rating = net.opp.rating; D.them.hand = net.opp.hand;
    if (net.role === 'guest' && net.setupPiece) D.piece = pieceById(net.setupPiece);
    if (net.role === 'host') link.send({ t: 'setup', piece: D.piece.id });
    link.send({ t: 'stage' });
    openStage();
  }

  // ------------------------------------------------------------ the duel lobby
  let botSel = 1;
  function render() {
    if (!app) return;
    $('#d-name').value = store().duelName || '';
    const rc = $('#rank-card'); rc.innerHTML = '';
    for (const inp of ['camera', 'mouse']) {
      const R = ratingOf(inp), lv = levelOf(R.r), active = myInput() === inp;
      const prog = lv.next ? clamp((R.r - lv.min) / (lv.next - lv.min), 0, 1) : 1;
      const d = document.createElement('div'); d.className = 'rank' + (active ? ' active' : '');
      d.innerHTML = `<span class="rank-input"></span><span class="rank-lv">Lv <b>${lv.n}</b></span><span class="rank-name"></span><span class="rank-r"></span><i class="rank-bar"><em style="width:${Math.round(prog * 100)}%"></em></i><small></small>`;
      $('.rank-input', d).textContent = INPUT_NAME[inp] + (active ? ' · your current input' : '');
      $('.rank-name', d).textContent = lv.name;
      $('.rank-r', d).textContent = `Rating ${R.r}` + (R.games < 10 ? ' (provisional)' : '');
      $('small', d).textContent = R.games ? `${R.w} won · ${R.l} lost · ${R.d} drawn` + (lv.next ? ` · ${lv.next - R.r} to level ${lv.n + 1}` : '') : 'No rated duels yet';
      rc.appendChild(d);
    }
    const bc = $('#d-bots'); bc.innerHTML = '';
    BOTS.forEach((b, i) => {
      const el = document.createElement('button'); el.className = 'bot' + (i === botSel ? ' on' : ''); el.setAttribute('aria-pressed', i === botSel);
      el.innerHTML = '<b></b><span></span><small></small>';
      $('b', el).textContent = `${b.level}`; $('span', el).textContent = `${b.name} · ${b.rating}`; $('small', el).textContent = b.blurb;
      el.addEventListener('click', () => { botSel = i; render(); });
      bc.appendChild(el);
    });
    const hl = $('#d-history'); hl.innerHTML = '';
    for (const h of (store().duelHistory || []).slice(0, 8)) {
      const li = document.createElement('li');
      const res = h.outcome === 1 ? 'Won' : h.outcome === 0 ? 'Lost' : 'Draw';
      li.innerHTML = '<b></b><span></span><small></small>';
      const local = h.kind === 'local';
      $('b', li).textContent = local ? 'Friendly' : res;
      $('b', li).className = local ? '' : h.outcome === 1 ? 'won' : h.outcome === 0 ? 'lost' : '';
      $('span', li).textContent = local ? `${h.opp} ${h.them} – ${h.me} ${h.meName} · ${h.piece}` : `${h.me}–${h.them} vs ${h.opp} · ${h.piece}`;
      $('small', li).textContent = `${INPUT_NAME[h.input] || ''}${h.rated ? ' · rated' : ' · friendly'}`;
      hl.appendChild(li);
    }
    $('#d-history-wrap').hidden = !hl.children.length;
    updateOnlineUI();
  }

  function init() {
    app = window.Podium.App;
    const sel = $('#d-piece');
    for (const p of Music.PIECES) { const o = document.createElement('option'); o.value = p.id; o.textContent = `${p.short} (${p.composer}) · in ${p.meter}`; sel.appendChild(o); }
    sel.value = 'mozart';
    sel.addEventListener('change', () => { if (net.role === 'host' && link && link.state === 'open') link.send({ t: 'setup', piece: sel.value }); });
    $('#d-name').addEventListener('input', (e) => { store().duelName = e.target.value.slice(0, 24); app.save(); });
    $('#d-bot-go').addEventListener('click', () => startBot(BOTS[botSel]));
    $('#d-local-go').addEventListener('click', startLocal);
    $('#d-host').addEventListener('click', hostInvite);
    $('#d-join').addEventListener('click', () => { $('#d-join-box').hidden = false; $('#d-host-box').hidden = true; $('#d-answer-box').hidden = true; $('#d-offer-in').focus(); });
    $('#d-connect').addEventListener('click', hostConnect);
    $('#d-make-answer').addEventListener('click', guestJoin);
    $('#d-copy-offer').addEventListener('click', () => copy('#d-offer'));
    $('#d-copy-answer').addEventListener('click', () => copy('#d-answer'));
    $('#d-online-go').addEventListener('click', startOnline);
    $('#d-disconnect').addEventListener('click', () => { if (link) link.close(); setNetStatus('Disconnected.'); updateOnlineUI(); });
    $('#dr-rematch').addEventListener('click', rematch);
    $('#dr-close').addEventListener('click', () => { $('#duel-res').hidden = true; app.go('duel'); });
    $('#dp-go').addEventListener('click', secondTurn);
    $('#dp-quit').addEventListener('click', () => { $('#duel-pass').hidden = true; app.go('duel'); });
    // The podium's buttons and keys act on the duel while one is open.
    document.addEventListener('click', (e) => {
      if (!active()) return;
      const id = e.target.closest && e.target.closest('button') && e.target.closest('button').id;
      if (id === 'btn-start') { e.stopImmediatePropagation(); e.preventDefault(); ready(); }
      else if (id === 'btn-stop') { e.stopImmediatePropagation(); forfeit(false); }
      else if (id === 'btn-back') { e.stopImmediatePropagation(); app.go('duel'); }
    }, true);
    window.addEventListener('keydown', (e) => {
      if (!active() || (e.target.closest && e.target.closest('input,select,textarea'))) return;
      if (e.code === 'Space') { e.stopImmediatePropagation(); e.preventDefault(); if (!$('#btn-start').disabled) ready(); }
      else if (e.key === 'Escape') { e.stopImmediatePropagation(); if (D.phase === 'playing' || D.phase === 'countdown') forfeit(false); }
    }, true);
  }
  const active = () => !!D && !D.left && app.currentView() === 'lesson';

  window.Podium.Duel = { init, render, frame, leave: leaveStage, active, BOTS, levelOf, LEVELS, ratingOf, get state() { return D; }, _liveScore: liveScore, _makeBot: makeBot, _botSample: botSample };
  init();
})();
