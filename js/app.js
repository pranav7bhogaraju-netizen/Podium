/* Podium: the app shell. Title scene, lobby, course, challenges, concert
   season, practice, settings, the podium itself, results and replays. */
(function () {
  const { Patterns, Music, Orchestra, Tracker, Session, FX, Content } = window.Podium;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const F = Content.FOUNDATIONS, A = Content.AMBIDEXTROUS, C = Content.CHALLENGES, S = Content.SEASON;

  // ------------------------------------------------------------ storage
  const KEY = 'podium.v1';
  const defaults = { welcomed: false, experienced: false, stars: {}, best: {}, practiceBest: {},
    settings: { hand: 'right', input: 'camera', latencyMs: 90, clickVolume: 0.5, skeleton: true, intro: true } };
  let store;
  try { store = Object.assign({}, defaults, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { store = { ...defaults }; }
  store.settings = Object.assign({}, defaults.settings, store.settings);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* storage unavailable */ } };

  // ------------------------------------------------------------ unlocking
  const star = (id) => store.stars[id] || 0;
  const open = {
    ambidextrous: () => store.experienced || star('four') >= 1,
    challenges: () => store.experienced || star('lead2') >= 1,
    season: () => store.experienced || star('largo') >= 1,
  };
  const listOf = (lv) => F.includes(lv) ? F : A.includes(lv) ? A : C.includes(lv) ? C : null;
  function unlocked(lv) {
    const list = listOf(lv); if (!list) return true;
    if (list === A && !open.ambidextrous()) return false;
    if (list === C) return open.challenges();
    const i = list.indexOf(lv);
    return store.experienced || i === 0 || star(list[i - 1].id) >= 1;
  }
  const venueUnlocked = (i) => open.season() && (store.experienced || i === 0 || star(S[i - 1].id) >= 1);
  const starsOf = (list) => list.reduce((a, l) => a + star(l.id), 0);

  // ------------------------------------------------------------ audio, input, pit
  const pit = new FX.Pit();
  let orch = null;
  function ensureAudio() {
    if (!orch) {
      orch = new Orchestra(); orch.setClickVolume(store.settings.clickVolume);
      orch.onNote = (voice, t, dur) => pit.note(voice, (t - orch.now) * 1000, dur);
    }
    return orch.resume();
  }
  const stage = $('#stage'), video = $('#video'), canvas = $('#overlay'), ctx = canvas.getContext('2d');
  const tracker = new Tracker(stage, video);
  tracker.hand = store.settings.hand;

  function updateInputUI(loading) {
    $('#input-gate').hidden = tracker.mode != null;
    const b = $('#cam-btn');
    b.dataset.state = loading ? 'loading' : tracker.mode === 'camera' ? 'on' : 'off';
    $('#cam-label').textContent = loading ? 'Starting…' : tracker.mode === 'camera' ? 'Camera on' : tracker.mode === 'mouse' ? 'Mouse baton' : 'Camera off';
    b.title = tracker.mode === 'camera' ? 'Turn the camera off' : 'Turn the camera on';
  }
  async function startInput(kind) {
    const status = $('#gate-status');
    status.textContent = '';
    try {
      await ensureAudio();
      if (kind === 'mouse') tracker.startMouse();
      else { updateInputUI(true); await tracker.startCamera((m) => (status.textContent = m)); }
      store.settings.input = kind; save();
    } catch (e) {
      console.error(e);
      tracker.stop();
      status.textContent = e && e.name === 'NotAllowedError'
        ? 'Camera permission was denied. Allow the camera for this page in your browser’s site settings, or use the mouse instead.'
        : e && e.name === 'NotFoundError' ? 'No camera was found. Connect one, or use the mouse instead.'
        : (e && e.message) || String(e);
      if (currentView !== 'lesson') flashToast(status.textContent);
    }
    place = null;
    updateInputUI();
  }
  function cameraOff() {
    stopSession(); endReplay(true);
    tracker.stop(); place = null; trail.length = 0;
    updateInputUI();
    if (currentView === 'lesson') setMsg('Camera off. Turn it back on, or use the mouse.');
  }
  function flashToast(text) {
    let t = $('#toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = text; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 4200);
  }

  // ------------------------------------------------------------ views
  let currentView = 'title';
  function show(view) {
    if (currentView === 'studio' && view !== 'studio' && window.Podium.Studio) window.Podium.Studio.stop();
    if (currentView === 'lesson' && view !== 'lesson') { if (window.Podium.Duel) window.Podium.Duel.leave(); document.body.classList.remove('duel-mode'); }
    if (currentView === 'lesson' && view !== 'lesson') { stopSession(); endReplay(true); concert = null; $('#results').hidden = true; $('#interlude').hidden = true; }
    currentView = view;
    $$('.view').forEach((v) => { v.hidden = v.id !== view; });
    const el = $('#' + view);
    el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
    document.body.classList.toggle('on-title', view === 'title');
    const navFor = view === 'lesson' ? current.from : view;
    $$('.nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === navFor));
    if (view === 'lobby') renderLobby();
    if (view === 'course') renderCourse();
    if (view === 'challenges') renderChallenges();
    if (view === 'season') renderSeason();
    if (view === 'practice') syncPractice();
    if (view === 'settings') renderSettings();
    if (view === 'studio' && window.Podium.Studio) window.Podium.Studio.render();
    if (view === 'duel' && window.Podium.Duel) window.Podium.Duel.render();
    window.scrollTo(0, 0);
  }
  function go(view) {
    if (view === currentView && view !== 'title') return Promise.resolve(show(view));
    const big = view === 'lesson' || currentView === 'lesson' || currentView === 'title' || view === 'title';
    return big ? FX.curtain(() => show(view)) : Promise.resolve(show(view));
  }

  // ------------------------------------------------------------ title
  const title = { phase: 'closed', tuning: null, since: 0 };
  function resetTitle() {
    if (title.tuning) title.tuning.stop(0.2);
    title.phase = 'closed'; title.tuning = null;
    $('#title').classList.remove('open', 'fanfare', 'hushed');
    $('#t-hush').hidden = true;
    $('#t-hush-msg').textContent = 'The orchestra is tuning…';
  }
  async function enterHall() {
    if (title.phase !== 'closed') return;
    await ensureAudio();
    title.phase = 'tuning'; title.since = performance.now();
    $('#title').classList.add('open');
    setTimeout(() => { if (title.phase === 'tuning') $('#t-hush').hidden = false; }, 900);
    title.tuning = orch.tuning();
  }
  function hush() {
    if (title.phase !== 'tuning' || performance.now() - title.since < 1500) return;
    title.phase = 'hushed';
    title.tuning.stop(0.5); title.tuning = null;
    $('#title').classList.add('hushed');
    $('#t-hush-msg').textContent = 'Silence…';
    setTimeout(() => { orch.fanfare(); pit.all(1.4); $('#title').classList.add('fanfare'); $('#t-hush-msg').textContent = 'Welcome, maestro.'; }, 800);
    setTimeout(() => { title.phase = 'done'; go('lobby'); }, 3000);
  }
  function skipIntro() { if (title.tuning) title.tuning.stop(0.2); title.tuning = null; title.phase = 'done'; go('lobby'); }

  // ------------------------------------------------------------ lobby
  const ICONS = {
    course: '<path d="M5 27 L25 5"/><circle cx="5" cy="27" r="2.4"/>',
    ambidextrous: '<path d="M8 26c0-6 0-12 3-16M24 26c0-6 0-12-3-16"/><circle cx="11" cy="8" r="2.4"/><circle cx="21" cy="8" r="2.4"/>',
    challenges: '<path d="M18 3 8 18h7l-2 11 11-16h-7z"/>',
    season: '<path d="M4 10h24v4a3 3 0 0 0 0 6v4H4v-4a3 3 0 0 0 0-6z"/><path d="M12 10v14" stroke-dasharray="2 2"/>',
    practice: '<path d="M10 28 14 4h4l4 24z"/><path d="M16 22 24 9"/>',
    duel: '<path d="M5 27 21 5"/><path d="M27 27 11 5"/><circle cx="5" cy="27" r="2"/><circle cx="27" cy="27" r="2"/>',
    studio: '<path d="M6 26c4-1 6-3 8-6l10-13 2 2-12 13c-2 2-5 4-8 4z"/><path d="M5 29h12"/>',
  };
  function renderLobby() {
    const total = F.length + A.length + C.length + S.length;
    const got = starsOf(F) + starsOf(A) + starsOf(C) + starsOf(S);
    $('#lobby-progress').textContent = `${got} of ${total * 3} stars earned.`;
    const tiles = [
      { key: 'course', go: () => { courseTrack = 'foundations'; go('course'); }, t: 'Foundations', s: 'Stance, the beat, patterns in 2, 3 and 4, tempo, dynamics, and leading your first pieces.', p: `${starsOf(F)} / ${F.length * 3} ★`, ok: true },
      { key: 'ambidextrous', go: () => { courseTrack = 'ambidextrous'; go('course'); }, t: 'Ambidextrous', s: 'Use both hands: mirroring, independence, cueing sections and shaping dynamics with your free hand.', p: `${starsOf(A)} / ${A.length * 3} ★`, ok: open.ambidextrous(), lock: 'Unlocks after “Conducting in 4”' },
      { key: 'challenges', go: () => go('challenges'), t: 'Challenges', s: 'Runaway and sleepy orchestras, tempo changes, roller-coaster dynamics, surprise fermatas.', p: `${starsOf(C)} / ${C.length * 3} ★`, ok: open.challenges(), lock: 'Unlocks after your first Lead lesson' },
      { key: 'season', go: () => go('season'), t: 'Concert season', s: 'Four concerts, from an 80-seat village hall to a festival crowd of 2,400.', p: `${starsOf(S)} / ${S.length * 3} ★`, ok: open.season(), lock: 'Unlocks after the Largo (lesson 11)' },
      { key: 'duel', go: () => go('duel'), t: 'Duels', s: 'Conduct head to head against a bot or a friend. See their baton beside yours; the better score wins.', p: (() => { const D = window.Podium.Duel; if (!D) return ''; const inp = tracker.mode || store.settings.input || 'camera'; const r = D.ratingOf(inp).r, lv = D.levelOf(r); return `Lv ${lv.n} ${lv.name} · ${r}`; })(), ok: true },
      { key: 'studio', go: () => go('studio'), t: 'The studio', s: 'Make your own edition of a piece: your dynamics, tempo changes, fermatas and ending. Then conduct it.', p: (() => { const n = Object.keys(store.editions || {}).length; return n ? `${n} edition${n > 1 ? 's' : ''}` : ''; })(), ok: true },
      { key: 'practice', go: () => go('practice'), t: 'Practice room', s: 'Any piece or drill, any tempo. No stars, no pressure.', p: '', ok: true },
    ];
    const box = $('#tiles'); box.innerHTML = '';
    tiles.forEach((tl, i) => {
      const b = document.createElement('button');
      b.className = 'tile' + (tl.ok ? '' : ' locked'); b.disabled = !tl.ok; b.style.setProperty('--i', i);
      b.innerHTML = `<svg viewBox="0 0 32 32" aria-hidden="true">${ICONS[tl.key]}</svg><b></b><span class="tile-sub"></span><span class="tile-foot"></span>`;
      $('b', b).textContent = tl.t; $('.tile-sub', b).textContent = tl.s;
      $('.tile-foot', b).textContent = tl.ok ? tl.p : '🔒 ' + tl.lock;
      b.addEventListener('click', tl.go);
      box.appendChild(b);
    });
    $('#welcome').hidden = store.welcomed;
  }

  // ------------------------------------------------------------ lists of levels
  let courseTrack = 'foundations';
  function levelCard(lv, i, onClick, extraLock) {
    const ok = unlocked(lv) && !extraLock, stars = star(lv.id);
    const b = document.createElement('button');
    b.className = 'level' + (ok ? '' : ' locked') + (stars ? ' done' : '');
    b.disabled = !ok; b.style.setProperty('--i', i);
    b.innerHTML = `<span class="lv-num">${i + 1}</span>
      <span class="lv-body"><span class="lv-skill"></span><span class="lv-title"></span><span class="lv-goal"></span></span>
      <span class="lv-stars" aria-label="${stars} of 3 stars">${'★'.repeat(stars)}<span class="dim">${'★'.repeat(3 - stars)}</span></span>`;
    $('.lv-skill', b).textContent = lv.skill + (lv.needsCamera ? ' · camera' : '');
    $('.lv-title', b).textContent = lv.title;
    $('.lv-goal', b).textContent = ok ? lv.goal : (extraLock || 'Locked: earn a star on the previous one');
    if (store.best[lv.id] != null) b.title = `Best score ${store.best[lv.id]}`;
    b.addEventListener('click', onClick);
    return b;
  }
  function renderCourse() {
    $$('.tab').forEach((t) => { const on = t.dataset.track === courseTrack; t.classList.toggle('active', on); t.setAttribute('aria-selected', on); });
    const list = courseTrack === 'ambidextrous' ? A : F;
    $('#course-title').textContent = courseTrack === 'ambidextrous' ? 'Two hands, one orchestra' : 'From stance to fermata';
    $('#track-note').textContent = courseTrack === 'ambidextrous'
      ? (open.ambidextrous() ? 'Your baton hand keeps time; your free hand (the other one) mirrors, cues and shapes the sound. Left-handed? Your right hand is the free hand.' : 'Unlocks after you earn a star on “Conducting in 4” in Foundations.')
      : 'Eleven lessons. Earn at least one star to unlock the next.';
    const box = $('#levels'); box.innerHTML = '';
    list.forEach((lv, i) => box.appendChild(levelCard(lv, i, () => openLesson(lv, 'course'))));
    $('#course-mode').textContent = store.experienced ? 'Experienced mode: everything is unlocked.' : '';
    $('#toggle-exp').textContent = store.experienced ? 'Lock levels again' : 'I’m experienced: unlock all';
  }
  function renderChallenges() {
    $('#ch-note').textContent = open.challenges() ? 'Play them in any order. The orchestra is less obliging here.' : 'Unlocks after you earn a star on “Lead: Ah vous dirai-je” in Foundations.';
    const box = $('#ch-list'); box.innerHTML = '';
    C.forEach((lv, i) => box.appendChild(levelCard(lv, i, () => openLesson(lv, 'challenges'), open.challenges() ? null : 'Locked')));
  }
  function renderSeason() {
    $('#season-note').textContent = open.season() ? 'Each concert is a programme of pieces, led one after another. Earn a star to unlock the next venue.' : 'Unlocks after you earn a star on the Largo (lesson 11 of Foundations).';
    const box = $('#venues'); box.innerHTML = '';
    S.forEach((v, i) => {
      const ok = venueUnlocked(i), stars = star(v.id), best = store.best[v.id];
      const card = document.createElement('div');
      card.className = 'venue' + (ok ? '' : ' locked'); card.style.setProperty('--i', i);
      card.innerHTML = `<canvas class="seats"></canvas><div class="venue-body"><p class="eyebrow"></p><h3></h3><p class="muted v-desc"></p><ol class="programme"></ol>
        <div class="row"><button class="primary">Perform</button><span class="lv-stars">${'★'.repeat(stars)}<span class="dim">${'★'.repeat(3 - stars)}</span></span><span class="muted v-best"></span></div></div>`;
      $('.eyebrow', card).textContent = `Concert ${i + 1} · ${v.seats.toLocaleString()} seats`;
      $('h3', card).textContent = v.title;
      $('.v-desc', card).textContent = v.desc;
      for (const pid of v.pieces) { const p = Music.byId(pid); const li = document.createElement('li'); li.textContent = `${p.short} (${p.composer})`; $('.programme', card).appendChild(li); }
      $('.v-best', card).textContent = best != null ? `Best ${best}` : '';
      const btn = $('button', card); btn.disabled = !ok;
      if (!ok) btn.textContent = 'Locked';
      btn.addEventListener('click', () => startConcert(v));
      box.appendChild(card);
      requestAnimationFrame(() => drawSeats($('canvas', card), v.seats, best == null ? 0 : best / 100));
    });
  }
  function drawSeats(c, seats, fill) {
    const dpr = devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight;
    c.width = W * dpr; c.height = H * dpr; const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.min(seats, 240), cols = Math.ceil(Math.sqrt(n * W / H)), rows = Math.ceil(n / cols);
    const cw = W / (cols + 1), rh = H / (rows + 1.5);
    const cs = getComputedStyle(document.documentElement);
    g.fillStyle = cs.getPropertyValue('--brass'); g.globalAlpha = 0.9;
    g.fillRect(W * 0.2, 4, W * 0.6, 5);
    let k = 0;
    for (let r = 0; r < rows; r++) for (let i = 0; i < cols && k < n; i++, k++) {
      const filled = (k * 7919) % n < fill * n;
      g.globalAlpha = filled ? 0.9 : 0.18;
      g.fillStyle = filled ? cs.getPropertyValue('--ink') : cs.getPropertyValue('--muted');
      const x = cw * (i + 1) + (r % 2) * cw / 2 - cw / 4, y = rh * (r + 1.6);
      g.beginPath(); g.arc(x, y, Math.min(cw, rh) * 0.28, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }

  // ------------------------------------------------------------ settings
  function renderSettings() {
    const s = store.settings;
    $('#set-hand').value = s.hand; $('#set-input').value = s.input;
    $('#set-latency').value = s.latencyMs; $('#set-latency-v').textContent = s.latencyMs + ' ms';
    $('#set-click').value = Math.round(s.clickVolume * 100);
    $('#set-skel').checked = s.skeleton; $('#set-intro').checked = s.intro;
  }
  function bindSettings() {
    $('#set-hand').addEventListener('change', (e) => { store.settings.hand = e.target.value; tracker.hand = e.target.value; place = null; save(); });
    $('#set-input').addEventListener('change', (e) => { store.settings.input = e.target.value; tracker.stop(); save(); updateInputUI(); });
    $('#set-latency').addEventListener('input', (e) => { store.settings.latencyMs = +e.target.value; $('#set-latency-v').textContent = e.target.value + ' ms'; save(); });
    $('#set-click').addEventListener('input', (e) => { store.settings.clickVolume = e.target.value / 100; orch && orch.setClickVolume(store.settings.clickVolume); save(); });
    $('#set-skel').addEventListener('change', (e) => { store.settings.skeleton = e.target.checked; save(); });
    $('#set-intro').addEventListener('change', (e) => { store.settings.intro = e.target.checked; save(); });
    $('#reset-progress').addEventListener('click', () => { $('#reset-confirm').hidden = false; });
    $('#reset-no').addEventListener('click', () => { $('#reset-confirm').hidden = true; });
    $('#reset-yes').addEventListener('click', () => {
      Object.assign(store, { stars: {}, best: {}, practiceBest: {}, experienced: false, welcomed: false }); save();
      $('#reset-confirm').hidden = true; flashToast('Progress erased.'); go('lobby');
    });
  }

  // ------------------------------------------------------------ the podium
  let current = { level: null, from: 'course' };
  let session = null, stance = null, concert = null, lastReplay = null;
  const resolvePiece = (lv) => lv.pieceObj ? lv.pieceObj() : lv.piece ? Content.piece(lv.piece) : null;
  const meterOf = (lv, piece) => piece ? piece.meter : lv.meter;
  function pieceLine(p, tempo) { return `${p.title}, ${p.composer} (${p.year}) · in ${p.meter}${p.compound ? ' (6/8)' : ''} · ${tempo || p.tempo} BPM`; }

  function openDuelStage() {
    return FX.curtain(() => {
      current = { level: { kind: 'duel', title: 'Duel', teach: [] }, from: 'duel', piece: null };
      stopSession(); endReplay(true);
      show('lesson');
      document.body.classList.add('duel-mode');
      flashes.length = 0; trail.length = 0; place = null;
      $('#results').hidden = true; $('#interlude').hidden = true;
      $('#btn-stop').hidden = true;
      requestAnimationFrame(resizeCanvas);
    });
  }

  function openLesson(level, from) {
    return FX.curtain(() => {
      current = { level, from, piece: resolvePiece(level) };
      show('lesson');
      flashes.length = 0; trail.length = 0; place = null;
      $('#results').hidden = true; $('#interlude').hidden = true;
      const listed = listOf(level);
      $('#l-skill').textContent = level.edition ? 'Your edition' : level.practice ? 'Practice' : level.concert ? level.skill : `${listed === A ? 'Ambidextrous' : listed === C ? 'Challenge' : 'Lesson'} ${listed.indexOf(level) + 1} · ${level.skill}`;
      $('#l-title').textContent = level.title;
      $('#l-goal').textContent = level.goal;
      const ul = $('#l-teach'); ul.innerHTML = '';
      for (const t of level.teach || []) { const li = document.createElement('li'); li.textContent = t; ul.appendChild(li); }
      const p = current.piece;
      $('#l-piece').textContent = p ? pieceLine(p, level.kind === 'guided' ? level.tempo : null) + (p.rit ? ` · rit. from bar ${p.rit}` : '') + (p.fermata ? ' · final fermata' : '') : '';
      $('#l-piece').hidden = !p;
      drawDiagram(level.kind === 'stance' ? null : meterOf(level, p));
      $('.hud').hidden = level.kind === 'stance';
      $('#free-meter').hidden = level.free !== 'cresc';
      $('#hud-cue').hidden = true; $('#hud-tempo').hidden = true;
      $('#btn-start').textContent = 'Start'; $('#btn-stop').hidden = true;
      idleMessage();
      updateInputUI(); resetHud();
      requestAnimationFrame(resizeCanvas);
    });
  }

  function idleMessage() {
    const lv = current.level; if (!lv) return;
    let m = lv.kind === 'lead' ? 'Press Start, then give a preparatory beat and the downbeat.' : 'Press Start (or the space bar) when you are ready.';
    if (lv.needsCamera && tracker.mode !== 'camera') m = 'This lesson tracks both of your hands, so it needs the camera.';
    else if (tracker.mode === 'camera' && place && tracker.frame.sw && place.k / tracker.frame.sw < 0.7) m = 'Tip: step back a little. The pattern has been shrunk to fit the camera picture.';
    current.idle = m;
    setMsg(m);
  }
  function setMsg(m) { const el = $('#stage-msg'); if (el.textContent !== (m || '')) { el.textContent = m || ''; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } el.hidden = !m; }
  function resetHud() {
    $('#hud-beat').textContent = '–'; $('#hud-bar').textContent = ''; $('#hud-mark').textContent = '';
    $('#r-bpm').textContent = '–'; $('#r-bar').textContent = '–'; $('#r-level').style.width = '0%';
    lastHud = {};
  }

  async function startLesson() {
    const lv = current.level;
    if (!tracker.mode) { setMsg('Turn on the camera or the mouse baton first.'); return; }
    if (lv.needsCamera && tracker.mode !== 'camera') { setMsg('This lesson tracks both of your hands, so it needs the camera. Turn it on with the button at the top.'); return; }
    await ensureAudio();
    stopSession(); endReplay(true);
    $('#results').hidden = true; $('#interlude').hidden = true;
    flashes.length = 0; lastHud = {};
    if (lv.kind === 'stance') {
      stance = { since: null, done: false };
      setMsg('Find the ready position: baton hand in front, beside your chest.');
    } else {
      const piece = resolvePiece(lv);
      current.piece = piece;
      const s = new Session({
        orch, mode: lv.kind, piece, meter: lv.meter, tempo: lv.tempo, bars: lv.bars,
        hand: store.settings.hand, clicks: lv.clicks !== false, clickBars: lv.clickBars ?? Infinity, ghostBars: lv.ghostBars ?? Infinity,
        clickVolume: store.settings.clickVolume,
        latencyMs: tracker.mode === 'camera' ? store.settings.latencyMs : 0,
        scoreDynamics: !!lv.scoreDynamics, free: lv.free || null, unruly: lv.unruly || null,
        onMessage: setMsg,
        onCue: (c) => pit.flashPart(c.part, c.status === 'ok' ? colors.good : c.status === 'late' ? colors.brass : colors.warn),
        onDone: (r) => finishLesson(r, s),
      });
      session = s;
      if (place && tracker.frame.sw) s.setScale(place.k / tracker.frame.sw);
      s.start();
    }
    $('#btn-start').textContent = 'Restart';
    $('#btn-stop').hidden = false;
  }

  function stopSession() {
    if (session) { session.o.onDone = null; session.stop(); session = null; }
    stance = null;
    $('#btn-stop').hidden = true;
    $('#btn-start').textContent = 'Start';
  }

  // ------------------------------------------------------------ results
  function finishLesson(r, s) {
    const lv = current.level;
    lastReplay = s ? { data: s.replay(), frame: tracker.snapshot(), place: place && { ...place }, guided: !s.lead } : null;
    session = null; stance = null;
    $('#btn-stop').hidden = true; $('#btn-start').textContent = 'Try again';
    setMsg('');
    if (concert) return concertPieceDone(r);
    const stars = r.total >= 90 ? 3 : r.total >= 75 ? 2 : r.total >= 60 ? 1 : 0;
    let improved = false;
    if (lv.practice) {
      const prev = store.practiceBest[lv.id];
      if (prev == null || r.total > prev) { store.practiceBest[lv.id] = r.total; improved = prev != null; }
    } else {
      if ((store.best[lv.id] ?? -1) < r.total) { improved = store.best[lv.id] != null; store.best[lv.id] = r.total; }
      store.stars[lv.id] = Math.max(star(lv.id), stars);
    }
    save();
    const list = listOf(lv), i = list ? list.indexOf(lv) : -1;
    const next = list && i < list.length - 1 && unlocked(list[i + 1]) ? list[i + 1] : null;
    showResults({
      eyebrow: 'Score', total: r.total, stars: lv.practice ? null : stars, parts: r.parts, tips: r.tips,
      verdict: lv.edition ? (improved ? 'A new best for your edition.' : r.total >= 75 ? 'Your edition, your way. The orchestra played it as you marked it.' : 'Your markings, conducted. Read the tips and try again.')
        : lv.practice ? (improved ? 'New personal best for this exercise.' : 'Practice run complete.')
        : stars === 3 ? 'Superb. The orchestra is on its feet.' : stars === 2 ? 'Well led. Go for three stars, or move on.' : stars === 1 ? (next ? 'Passed. The next one is unlocked.' : 'Passed.') : 'Not quite. You need 60 to pass. Read the tips and try again.',
      next: next && !lv.practice ? { label: list === C ? 'Next challenge' : 'Next lesson', fn: () => openLesson(next, current.from) } : null,
      replay: !!lastReplay && lastReplay.data.samples.length > 10,
    });
  }

  function showResults(o) {
    const box = $('#results');
    $('#res-eyebrow').textContent = o.eyebrow;
    const st = $('#res-stars'); st.innerHTML = '';
    if (o.stars != null) for (let k = 0; k < 3; k++) { const sp = document.createElement('span'); sp.className = 'star'; sp.textContent = '★'; st.appendChild(sp); }
    $('#res-verdict').textContent = o.verdict;
    const pieces = $('#res-pieces'); pieces.innerHTML = ''; pieces.hidden = !o.pieces;
    for (const p of o.pieces || []) { const d = document.createElement('div'); d.innerHTML = '<span></span><b></b>'; $('span', d).textContent = p.name; $('b', d).textContent = p.total; pieces.appendChild(d); }
    const parts = $('#res-parts'); parts.innerHTML = '';
    (o.parts || []).forEach((p, idx) => {
      const row = document.createElement('div'); row.className = 'part'; row.style.setProperty('--i', idx);
      const pct = Math.round(p.score * 100);
      row.innerHTML = `<div class="part-head"><span></span><b>${pct}</b></div><div class="bar"><i style="--w:${pct}%"></i></div><small></small>`;
      $('span', row).textContent = p.label; $('small', row).textContent = p.detail || '';
      row.dataset.q = pct >= 75 ? 'good' : pct >= 50 ? 'ok' : 'low';
      parts.appendChild(row);
    });
    const tips = $('#res-tips'); tips.innerHTML = '';
    for (const t of (o.tips || []).slice(0, 3)) { const li = document.createElement('li'); li.textContent = t; tips.appendChild(li); }
    $('#res-tips-wrap').hidden = !(o.tips && o.tips.length);
    const nb = $('#res-next'); nb.hidden = !o.next; if (o.next) { nb.textContent = o.next.label; nb.onclick = o.next.fn; }
    $('#res-replay').hidden = !o.replay;
    $('#res-retry').hidden = !!o.noRetry;
    box.hidden = false;
    box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
    FX.countUp($('#res-score'), o.total, 1000);
    const score = o.total / 100;
    if (orch && !o.quiet) orch.applause(0.15 + 0.85 * score * score, 2.5 + 3 * score);
    if (o.stars != null) $$('.star', st).forEach((sp, k) => {
      if (k < o.stars) setTimeout(() => { sp.classList.add('on'); orch && orch.starHit(k); }, 1100 + k * 380);
    });
  }

  // ------------------------------------------------------------ concerts
  function startConcert(v) { concert = { venue: v, i: 0, scores: [] }; openConcertPiece(); }
  function concertLevel() {
    const v = concert.venue, pid = v.pieces[concert.i], p = Music.byId(pid);
    return { id: `${v.id}:${concert.i}`, concert: true, kind: 'lead', piece: pid, scoreDynamics: true, title: p.short,
      skill: `${v.title} · piece ${concert.i + 1} of ${v.pieces.length}`, goal: `${p.composer}, ${p.year}. In ${p.meter}, about ${p.tempo} BPM.`,
      teach: [p.note, 'Give a preparatory beat, then the downbeat. The audience is waiting.', p.fermata ? 'Hold the final chord, then cut off.' : 'Follow the dynamics: size is volume.'] };
  }
  function openConcertPiece() { const c = concert; return openLesson(concertLevel(), 'season').then(() => { concert = c; }); }
  function concertPieceDone(r) {
    const v = concert.venue, p = Music.byId(v.pieces[concert.i]);
    concert.scores.push({ name: p.short, total: r.total, parts: r.parts });
    concert.i++;
    if (concert.i < v.pieces.length) {
      orch.applause(0.2 + 0.8 * (r.total / 100) ** 2, 4);
      const n = Music.byId(v.pieces[concert.i]);
      $('#int-eyebrow').textContent = `${v.title} · piece ${concert.i} of ${v.pieces.length} done`;
      $('#int-title').textContent = r.total >= 75 ? 'Warm applause.' : r.total >= 50 ? 'Polite applause.' : 'A few coughs in the audience.';
      $('#int-score').textContent = `${p.short}: ${r.total}`;
      $('#int-next').textContent = `Next on the programme: ${n.short} by ${n.composer}, in ${n.meter}.`;
      const box = $('#interlude'); box.hidden = false; box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
      return;
    }
    const total = Math.round(concert.scores.reduce((a, s) => a + s.total, 0) / concert.scores.length);
    const stars = total >= 90 ? 3 : total >= 75 ? 2 : total >= 60 ? 1 : 0;
    const prev = store.best[v.id];
    if ((prev ?? -1) < total) store.best[v.id] = total;
    store.stars[v.id] = Math.max(star(v.id), stars); save();
    const vi = S.indexOf(v);
    const nextV = vi < S.length - 1 && venueUnlocked(vi + 1) ? S[vi + 1] : null;
    const scores = concert.scores;
    concert = null;
    showResults({
      eyebrow: `${v.title} · concert score`, total, stars, pieces: scores, parts: [], tips: [],
      verdict: stars === 3 ? `A standing ovation from all ${v.seats.toLocaleString()} seats.` : stars === 2 ? 'Bravo! A fine concert.' : stars === 1 ? 'A respectable concert. The next venue is open.' : 'The audience drifted out early. Rehearse in the Practice room and try again.',
      next: nextV ? { label: 'Next concert', fn: () => { $('#results').hidden = true; startConcert(nextV); } } : null,
      replay: false, noRetry: true,
    });
  }

  // ------------------------------------------------------------ replay
  let replay = null;
  function startReplay() {
    if (!lastReplay) return;
    const d = lastReplay.data;
    replay = { ...lastReplay, start: performance.now(), t0: d.samples[0].t, t1: d.samples[d.samples.length - 1].t, i: 0 };
    $('#results').hidden = true;
    stage.classList.add('replaying'); $('#replay-bar').hidden = false;
    setMsg('');
  }
  function endReplay(silent) {
    if (!replay) return;
    replay = null; stage.classList.remove('replaying'); $('#replay-bar').hidden = true;
    if (!silent) { $('#results').hidden = false; }
  }

  // ------------------------------------------------------------ stance
  function checkStance(s) {
    if (!stance || stance.done) return;
    const side = store.settings.hand === 'left' ? -1 : 1;
    const ok = s && s.visible && s.x * side > 0.3 && s.x * side < 1.7 && s.y > -0.4 && s.y < 0.9;
    const now = performance.now();
    if (!s || !s.visible) { stance.since = null; setMsg(tracker.mode === 'camera' ? 'I can’t see your shoulders and baton hand. Step back or adjust the camera.' : 'Move the mouse onto the stage.'); return; }
    if (!ok) { stance.since = null; setMsg('Bring your baton hand in front of you, beside your chest, about level with your heart.'); return; }
    stance.since = stance.since || now;
    const held = (now - stance.since) / 1000;
    setMsg(`Hold it… ${Math.max(0, 2 - held).toFixed(1)} s`);
    if (held >= 2) { stance.done = true; finishLesson({ total: 100, parts: [{ label: 'Ready position', score: 1, detail: 'Held steady for 2 seconds' }], tips: [] }, null); }
  }

  // ------------------------------------------------------------ pattern placement (fits the visible picture)
  let place = null;
  const boxCache = {};
  const tplBox = (meter, hand) => boxCache[meter + hand] || (boxCache[meter + hand] = Patterns.bbox(Patterns.path(meter, hand)));
  function visibleRect() {
    const R = tracker.contentRect();
    const top = 84, bottom = 58, side = 22;
    return { x: R.x + side, y: R.y + top, w: Math.max(40, R.w - 2 * side), h: Math.max(40, R.h - top - bottom) };
  }
  function updatePlace(meter) {
    const hand = store.settings.hand, O = Patterns.ORIGIN;
    const [ax0, ay0] = tracker.toScreen(hand === 'left' ? -O[0] : O[0], O[1]);
    const tb = tplBox(meter, hand), R = visibleRect();
    let k = tracker.frame.sw;
    if (tb.w * k > R.w) k = R.w / tb.w;
    if (tb.h * k > R.h) k = R.h / tb.h;
    let ax = ax0, ay = ay0;
    const x0 = ax + tb.x0 * k, x1 = ax + tb.x1 * k, y0 = ay + tb.y0 * k, y1 = ay + tb.y1 * k;
    if (x0 < R.x) ax += R.x - x0; else if (x1 > R.x + R.w) ax -= x1 - (R.x + R.w);
    if (y0 < R.y) ay += R.y - y0; else if (y1 > R.y + R.h) ay -= y1 - (R.y + R.h);
    if (!place || place.meter !== meter) place = { ax, ay, k, meter };
    else { place.ax += (ax - place.ax) * 0.06; place.ay += (ay - place.ay) * 0.06; place.k += (k - place.k) * 0.06; }
    return place;
  }
  function patScreen(meter, phase, pl) {
    const [x, y] = Patterns.point(meter, phase, store.settings.hand);
    return [pl.ax + x * pl.k, pl.ay + y * pl.k];
  }

  // ------------------------------------------------------------ diagram (side panel)
  function drawDiagram(meter) {
    const c = $('#diagram'), g = c.getContext('2d');
    $('#diagram-wrap').hidden = !meter;
    if (!meter) return;
    const dpr = devicePixelRatio || 1, W = c.clientWidth || 260, H = c.clientHeight || 190;
    c.width = W * dpr; c.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const hand = store.settings.hand;
    const pts = Patterns.path(meter, hand), bb = Patterns.bbox(pts);
    const sc = Math.min((W - 40) / Math.max(bb.w, 0.8), (H - 36) / bb.h);
    const X = (x) => W / 2 + (x - bb.cx) * sc, Y = (y) => H / 2 + (y - bb.cy) * sc;
    const cs = getComputedStyle(document.documentElement);
    const t0 = performance.now();
    cancelAnimationFrame(drawDiagram._raf);
    const frame = () => {
      g.clearRect(0, 0, W, H);
      g.lineWidth = 2.5; g.strokeStyle = cs.getPropertyValue('--ghost'); g.lineCap = 'round'; g.globalAlpha = 0.55;
      g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.stroke(); g.globalAlpha = 1;
      g.font = '600 14px ' + cs.getPropertyValue('--font-ui'); g.textAlign = 'center'; g.textBaseline = 'middle';
      Patterns.RAW[meter].ictus.forEach(([x, y], i) => {
        const xx = X(hand === 'left' ? -x : x), yy = Y(y);
        g.fillStyle = cs.getPropertyValue('--brass'); g.beginPath(); g.arc(xx, yy, 11, 0, 7); g.fill();
        g.fillStyle = cs.getPropertyValue('--hall'); g.fillText(String(i + 1), xx, yy + 1);
      });
      const ph = ((performance.now() - t0) / 1000) * (meter === 1 ? 1 : 1.3);
      const [bx, by] = Patterns.point(meter, ph % meter, hand);
      g.fillStyle = cs.getPropertyValue('--ghost'); g.beginPath(); g.arc(X(bx), Y(by), 6, 0, 7); g.fill();
      if (!$('#diagram-wrap').hidden && currentView === 'lesson') drawDiagram._raf = requestAnimationFrame(frame);
    };
    frame();
    $('#diagram-cap').textContent = meter === 1 ? 'One beat per bar: straight down and up.' : `The ${meter}-beat pattern, as you see it in the mirror.`;
  }

  // ------------------------------------------------------------ stage drawing
  const trail = [], flashes = [];
  let colors = null, lastHud = {};
  function readColors() {
    const c = getComputedStyle(document.documentElement);
    colors = { ghost: c.getPropertyValue('--ghost').trim(), brass: c.getPropertyValue('--brass').trim(), good: c.getPropertyValue('--good').trim(), warn: c.getPropertyValue('--warn').trim(), ink: c.getPropertyValue('--ink').trim(), muted: c.getPropertyValue('--muted').trim(), line: c.getPropertyValue('--line').trim(), font: c.getPropertyValue('--font-ui').trim() };
  }
  function resizeCanvas() {
    const dpr = devicePixelRatio || 1;
    for (const c of [canvas, $('#pit'), $('#title-pit')]) { const W = c.clientWidth, H = c.clientHeight; if (!W) continue; c.width = W * dpr; c.height = H * dpr; c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0); }
  }
  addEventListener('resize', () => { resizeCanvas(); place = null; });

  function drawPattern(meter, info, pl, lv) {
    const showGhost = info && info.ghost && info.pos != null;
    const faded = info && info.state === 'playing' && !info.ghost && lv.kind === 'guided';
    if (!faded) {
      ctx.strokeStyle = colors.ghost; ctx.globalAlpha = 0.4; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let k = 0; k <= meter * 40; k++) { const [x, y] = patScreen(meter, k / 40, pl); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.stroke(); ctx.globalAlpha = 1;
      const nextB = info && info.beatInBar ? info.beatInBar % meter : 0;
      Patterns.RAW[meter].ictus.forEach((_, i) => {
        const [x, y] = patScreen(meter, i, pl);
        const hot = info && info.state === 'playing' && ((showGhost && i === ((Math.round(info.pos) % meter) + meter) % meter) || (!showGhost && i === nextB));
        ctx.fillStyle = hot ? colors.brass : 'rgba(20,18,26,.75)'; ctx.strokeStyle = colors.brass; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y, hot ? 15 : 11, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = hot ? '#15131c' : colors.brass; ctx.font = `700 ${hot ? 15 : 12}px ${colors.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(i + 1), x, y + 1);
      });
    }
    if (showGhost) {
      for (let k = 6; k >= 0; k--) {
        const [x, y] = patScreen(meter, info.pos - k * 0.04, pl);
        ctx.globalAlpha = k ? 0.12 * (7 - k) / 7 : 1; ctx.fillStyle = colors.ghost;
        ctx.beginPath(); ctx.arc(x, y, k ? 9 : 12, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawTrail(pts, frame) {
    if (pts.length < 2) return;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = tracker.toScreen(pts[i - 1].x, pts[i - 1].y, frame), [x1, y1] = tracker.toScreen(pts[i].x, pts[i].y, frame);
      ctx.strokeStyle = colors.ink; ctx.globalAlpha = (i / pts.length) * 0.9; ctx.lineWidth = 1 + 5 * i / pts.length;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const l = pts[pts.length - 1], [x, y] = tracker.toScreen(l.x, l.y, frame);
    ctx.fillStyle = colors.ink; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill();
  }

  function drawRing(x, y, age, color, label) {
    ctx.strokeStyle = color; ctx.globalAlpha = 1 - age; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, 10 + age * 30, 0, 7); ctx.stroke();
    if (label) { ctx.fillStyle = color; ctx.font = `700 16px ${colors.font}`; ctx.textAlign = 'center'; ctx.fillText(label, x, y - 22 - age * 20); }
    ctx.globalAlpha = 1;
  }

  function draw(info) {
    const W = stage.clientWidth, H = stage.clientHeight;
    ctx.clearRect(0, 0, W, H);
    const now = performance.now(), lv = current.level;
    if (replay) return drawReplay(now);
    if (tracker.mode === 'camera' && tracker.landmarks && store.settings.skeleton) {
      const L = tracker.landmarks;
      ctx.strokeStyle = 'rgba(239,232,219,.35)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      for (const [a, b] of [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24]]) {
        if (L[a][2] < 0.4 || L[b][2] < 0.4) continue;
        ctx.beginPath(); ctx.moveTo(L[a][0], L[a][1]); ctx.lineTo(L[b][0], L[b][1]); ctx.stroke();
      }
    }
    const seen = tracker.mode === 'mouse' || (tracker.mode === 'camera' && tracker.landmarks);
    if (!seen) { place = null; return; }
    if (lv && lv.kind === 'stance') {
      const side = store.settings.hand === 'left' ? -1 : 1, R = visibleRect();
      let [x0, y0] = tracker.toScreen(side * 0.3, -0.4), [x1, y1] = tracker.toScreen(side * 1.7, 0.9);
      let rx = clamp(Math.min(x0, x1), R.x, R.x + R.w), rx2 = clamp(Math.max(x0, x1), R.x, R.x + R.w);
      y0 = clamp(y0, R.y, R.y + R.h); y1 = clamp(y1, R.y, R.y + R.h);
      ctx.setLineDash([6, 6]); ctx.strokeStyle = stance && stance.since ? colors.good : colors.ghost; ctx.lineWidth = 2;
      ctx.strokeRect(rx, y0, rx2 - rx, y1 - y0); ctx.setLineDash([]);
      ctx.fillStyle = colors.ghost; ctx.font = `600 13px ${colors.font}`; ctx.textAlign = 'center';
      ctx.fillText('READY ZONE', (rx + rx2) / 2, y0 - 8);
    }
    const meter = info && info.meter ? info.meter : lv && lv.kind !== 'stance' ? meterOf(lv, current.piece) : null;
    if (meter) {
      const pl = updatePlace(meter);
      if (session) session.setScale(pl.k / tracker.frame.sw);
      if (lv.ghostPath !== false) drawPattern(meter, info, pl, lv);
    }
    while (trail.length && now - trail[0].t > 900) trail.shift();
    drawTrail(trail);
    // free hand
    const fs = tracker.last && tracker.last.free;
    if (fs && fs.visible && lv && (lv.free || (current.piece && current.piece.cues))) {
      const [x, y] = tracker.toScreen(fs.x, fs.y);
      ctx.strokeStyle = colors.ghost; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, 10, 0, 7); ctx.stroke();
      ctx.fillStyle = colors.ghost; ctx.font = `600 11px ${colors.font}`; ctx.textAlign = 'center'; ctx.fillText('free', x, y + 24);
    }
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i], age = (now - f.t) / 600;
      if (age > 1) { flashes.splice(i, 1); continue; }
      const [x, y] = tracker.toScreen(f.x, f.y);
      drawRing(x, y, age, f.color, f.label);
    }
  }

  function drawReplay(now) {
    const r = replay, d = r.data, rt = r.t0 + (now - r.start) / 1000;
    if (rt > r.t1 + 0.6) { endReplay(); return; }
    $('#replay-prog').style.width = Math.round(100 * clamp((rt - r.t0) / (r.t1 - r.t0))) + '%';
    while (r.i < d.samples.length - 1 && d.samples[r.i + 1].t <= rt) r.i++;
    const cur = d.samples[r.i];
    if (r.place) drawPattern(d.meter, { ghost: r.guided, pos: cur.pos, meter: d.meter, state: 'playing', beatInBar: cur.pos != null ? Math.floor(cur.pos) % d.meter + 1 : 1 }, r.place, { kind: r.guided ? 'guided' : 'lead' });
    const pts = [];
    for (let j = r.i; j >= 0 && rt - d.samples[j].t < 0.9; j--) pts.unshift(d.samples[j]);
    drawTrail(pts, r.frame);
    for (const ic of d.ictuses) {
      const age = (rt - ic.t) / 0.6;
      if (age < 0 || age > 1) continue;
      const [x, y] = tracker.toScreen(ic.x, ic.y, r.frame);
      const good = r.guided ? Math.abs(ic.offset || 0) < 0.09 : ic.dirOk !== false;
      drawRing(x, y, age, good ? colors.good : colors.warn, String(((ic.beat % d.meter) + d.meter) % d.meter + 1));
    }
    if (cur.pos != null && cur.pos >= 0) {
      const beat = Math.floor(cur.pos);
      $('#hud-beat').textContent = (beat % d.meter) + 1;
      $('#hud-bar').textContent = `bar ${Math.min(d.totalBars, Math.floor(beat / d.meter) + 1)} of ${d.totalBars}`;
    }
  }

  function updateHud(info) {
    if (!info) return;
    if (info.pos == null) {
      if (info.state === 'waiting') { $('#hud-beat').textContent = '–'; $('#hud-bar').textContent = 'waiting for you'; }
      return;
    }
    const counting = info.pos < 0;
    const beatEl = $('#hud-beat');
    if (lastHud.beat !== info.beatInBar) {
      beatEl.textContent = info.beatInBar;
      const hb = beatEl.parentElement; hb.classList.remove('pulse'); void hb.offsetWidth; hb.classList.add('pulse');
      if (info.beatInBar === 1) hb.classList.add('down'); else hb.classList.remove('down');
      lastHud.beat = info.beatInBar;
    }
    $('#hud-bar').textContent = counting ? 'count-in' : `bar ${Math.min(info.bar, info.totalBars)} of ${info.totalBars}`;
    const mark = (info.mark || '') + (info.rit ? ' rit.' : '');
    if (lastHud.mark !== mark) { const m = $('#hud-mark'); m.textContent = mark; m.classList.remove('pop'); void m.offsetWidth; m.classList.add('pop'); lastHud.mark = mark; }
    const tm = $('#hud-tempo');
    tm.hidden = !info.tempoMark;
    if (info.tempoMark) tm.textContent = `${info.tempoMark.label} · ${info.tempoMark.bpm} BPM`;
    const cue = $('#hud-cue');
    const cueText = info.hold ? 'Fermata · hold' : info.cue ? `Cue: ${info.cue.label} ${info.cue.beats > 0.5 ? 'in ' + Math.ceil(info.cue.beats) : 'now!'}` : '';
    cue.hidden = !cueText; if (cueText) cue.textContent = cueText;
    cue.classList.toggle('hold', !!info.hold);
    pit.cue = info.cue || null;
    $('#r-bpm').textContent = info.bpm;
    $('#r-bar').textContent = counting ? '–' : `${Math.min(info.bar, info.totalBars)} / ${info.totalBars}`;
    $('#r-level').style.width = Math.round(clamp(info.level ?? 0.7) * 100) + '%';
    if (current.level && current.level.free === 'cresc') {
      $('#free-level').style.height = Math.round(clamp(info.level) * 100) + '%';
      $('#free-target').style.bottom = Math.round(clamp(info.target ?? 0) * 100) + '%';
      $('#free-target').hidden = info.target == null;
    }
  }

  function drawPitCanvas(c, opts) {
    const g = c.getContext('2d'), W = c.clientWidth, H = c.clientHeight;
    if (!W) return;
    g.clearRect(0, 0, W, H);
    pit.draw(g, 0, 0, W, H, { ...opts, color: colors.brass, cueColor: colors.ghost });
  }

  // ------------------------------------------------------------ main loop
  function loop() {
    if (!colors) readColors();
    const s = tracker.update();
    if (currentView === 'lesson' && window.Podium.Duel && window.Podium.Duel.active()) {
      window.Podium.Duel.frame(s);
      drawPitCanvas($('#pit'), { floor: 0 });
      requestAnimationFrame(loop); return;
    }
    if (s && s.visible) trail.push({ t: performance.now(), x: s.x, y: s.y });
    if (s && !s.visible && tracker.mode === 'camera') trail.length = 0;
    if (session) {
      const ic = session.onSample(s);
      if (ic && currentView === 'lesson') {
        let color = colors.good, label = '';
        if (ic.cueEvent) { const st = ic.cueEvent.status; color = st === 'ok' ? colors.good : colors.brass; label = st === 'ok' ? 'cue!' : 'late cue'; }
        else if (ic.prep) { color = colors.ghost; label = 'prep'; }
        else if (ic.cutoff) { color = colors.brass; label = 'cut-off'; }
        else if (!session.lead) { if (ic.pos < -0.5) color = colors.ghost; else { const okT = Math.abs(ic.offset) < 0.09; color = okT ? colors.good : colors.warn; label = okT ? '' : ic.offset > 0 ? 'late' : 'early'; } }
        else { color = ic.dirOk === false ? colors.warn : colors.good; label = String((ic.beat % session.meter) + 1); }
        flashes.push({ t: performance.now(), x: ic.x, y: ic.y, color, label });
      }
    }
    if (stance) checkStance(tracker.last);
    if (currentView === 'lesson') {
      const info = session ? session.info() : null;
      draw(info);
      if (session) updateHud(info);
      else if (!stance && !replay && current.level && $('#results').hidden && (now10() !== lastIdleCheck)) { lastIdleCheck = now10(); if ($('#stage-msg').textContent === current.idle || !$('#stage-msg').textContent) idleMessage(); }
      drawPitCanvas($('#pit'), { floor: 0 });
    } else if (currentView === 'title') {
      drawPitCanvas($('#title-pit'), { twinkle: title.phase !== 'hushed' && title.phase !== 'done', halo: true });
      if (title.phase === 'tuning' && tracker.last && tracker.last.visible && tracker.last.y < -0.2) hush();
    }
    requestAnimationFrame(loop);
  }
  let lastIdleCheck = 0;
  const now10 = () => Math.floor(performance.now() / 1000);

  // ------------------------------------------------------------ practice
  function practiceId() { return `${$('#p-piece').value}:${$('#p-mode').value}` + ($('#p-mode').value === 'guided' ? `@${$('#p-tempo').value}` : ''); }
  function syncPractice() {
    const sel = $('#p-piece');
    const isDrill = sel.value.startsWith('drill');
    const piece = isDrill ? null : Music.byId(sel.value);
    if (isDrill) $('#p-mode').value = 'guided';
    $('#p-mode').querySelector('[value=lead]').disabled = isDrill;
    $('#p-tempo-row').hidden = $('#p-mode').value === 'lead';
    if (piece && !$('#p-tempo').dataset.touched) $('#p-tempo').value = piece.tempo;
    $('#p-tempo-v').textContent = $('#p-tempo').value + ' BPM';
    $('#p-dyn-row').hidden = isDrill;
    $('#p-desc').textContent = piece ? `${pieceLine(piece)}. ${piece.note}` : 'Clicks only. Practise the pattern shape and timing at any tempo.';
    const best = store.practiceBest[practiceId()];
    $('#p-best').textContent = best != null ? `Your best for this setup: ${best}` : '';
  }
  function buildPractice() {
    const sel = $('#p-piece');
    const g1 = document.createElement('optgroup'); g1.label = 'Repertoire';
    for (const p of Music.PIECES) { const o = document.createElement('option'); o.value = p.id; o.textContent = `${p.short} (${p.composer}) · in ${p.meter}`; g1.appendChild(o); }
    const g2 = document.createElement('optgroup'); g2.label = 'Pattern drills (metronome)';
    for (const m of [1, 2, 3, 4]) { const o = document.createElement('option'); o.value = 'drill-' + m; o.textContent = m === 1 ? 'Ictus drill (in 1)' : `Pattern drill in ${m}`; g2.appendChild(o); }
    sel.append(g1, g2);
    $('#p-tempo').addEventListener('input', (e) => { e.target.dataset.touched = '1'; syncPractice(); });
    sel.addEventListener('change', () => { delete $('#p-tempo').dataset.touched; syncPractice(); });
    $('#p-mode').addEventListener('change', syncPractice);
    $('#p-go').addEventListener('click', () => {
      const isDrill = sel.value.startsWith('drill');
      const piece = isDrill ? null : Music.byId(sel.value);
      const mode = $('#p-mode').value;
      const meter = piece ? piece.meter : +sel.value.split('-')[1];
      openLesson({
        id: practiceId(), practice: true, kind: mode, piece: piece && piece.id, meter, bars: 8,
        tempo: mode === 'guided' ? +$('#p-tempo').value : undefined,
        ghostPath: $('#p-ghost').checked, ghostBars: $('#p-ghost').checked ? Infinity : 0,
        clicks: $('#p-click').checked, scoreDynamics: !isDrill && $('#p-dyn').checked,
        skill: 'Practice', title: piece ? piece.short : sel.selectedOptions[0].textContent,
        goal: mode === 'lead' ? 'Free practice: the orchestra follows you.' : 'Free practice at a fixed tempo.',
        teach: mode === 'lead'
          ? ['Give a preparatory beat, then the downbeat to start.', 'Tempo follows the time between your beats; volume follows their size.', piece && piece.fermata ? 'Hold the final fermata, then cut off with one small beat.' : 'Keep beating to the end.']
          : (Patterns.BEAT_HINTS[meter] || []),
      }, 'practice');
    });
  }

  // ------------------------------------------------------------ wire up
  function init() {
    $$('.nav button').forEach((b) => b.addEventListener('click', () => go(b.dataset.view)));
    $('#brand').addEventListener('click', () => { resetTitle(); go('title'); });
    $('#cam-btn').addEventListener('click', () => { if (tracker.mode === 'camera') cameraOff(); else startInput('camera'); });
    $('#t-enter').addEventListener('click', enterHall);
    $('#t-skip').addEventListener('click', skipIntro);
    $('#title').addEventListener('click', (e) => { if (!e.target.closest('button')) hush(); });
    $('#w-new').addEventListener('click', () => { store.welcomed = true; store.experienced = false; save(); $('#welcome').hidden = true; openLesson(F[0], 'course'); });
    $('#w-exp').addEventListener('click', () => { store.welcomed = true; store.experienced = true; save(); $('#welcome').hidden = true; renderLobby(); });
    $('#toggle-exp').addEventListener('click', () => { store.experienced = !store.experienced; save(); renderCourse(); });
    $$('.tab').forEach((t) => t.addEventListener('click', () => { courseTrack = t.dataset.track; renderCourse(); }));
    $('#gate-camera').addEventListener('click', () => startInput('camera'));
    $('#gate-mouse').addEventListener('click', () => startInput('mouse'));
    $('#btn-start').addEventListener('click', startLesson);
    $('#btn-stop').addEventListener('click', () => { stopSession(); setMsg('Stopped.'); });
    $('#btn-back').addEventListener('click', () => go(current.from));
    $('#res-retry').addEventListener('click', () => { $('#results').hidden = true; startLesson(); });
    $('#res-replay').addEventListener('click', startReplay);
    $('#replay-end').addEventListener('click', () => endReplay());
    $('#res-close').addEventListener('click', () => { $('#results').hidden = true; go(current.from); });
    $('#int-go').addEventListener('click', () => { $('#interlude').hidden = true; openConcertPiece().then(startLesson); });
    $('#int-quit').addEventListener('click', () => { concert = null; $('#interlude').hidden = true; go('season'); });
    addEventListener('keydown', (e) => {
      if (currentView === 'title') {
        if (e.key === 'Escape') return skipIntro();
        if (title.phase === 'closed' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); return enterHall(); }
        if (title.phase === 'tuning') return hush();
        return;
      }
      if (currentView !== 'lesson' || (e.target.closest && e.target.closest('input,select,textarea')) || !$('#results').hidden || !$('#interlude').hidden) return;
      if (e.code === 'Space') { e.preventDefault(); if (!replay) startLesson(); }
      if (e.code === 'Escape') { if (replay) endReplay(); else { stopSession(); setMsg('Stopped.'); } }
    });
    bindSettings();
    buildPractice();
    updateInputUI();
    if (store.settings.intro) show('title'); else { title.phase = 'done'; show('lobby'); }
    requestAnimationFrame(() => { resizeCanvas(); loop(); });
  }

  window.Podium.App = { store, save, levels: { F, A, C, S }, go, openLesson, openDuelStage, startConcert, ensureAudio, toast: flashToast, tracker, setMsg, countUp: FX.countUp, currentView: () => currentView, get colors() { return colors; }, get orch() { return orch; }, get session() { return session; } };
  init();
})();
