/* The studio: make your own edition of a piece. You choose the dynamics,
   tempo changes, fermatas and the ending; Podium plays it back, then you
   conduct it and are scored against your own markings. Editions are kept in
   this browser's local storage and can be shared as a short text code. */
(function () {
  const { Music } = window.Podium;
  const $ = (s, el = document) => el.querySelector(s);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const MARKS = ['pp', 'p', 'mp', 'mf', 'f', 'ff'];
  const TEMPI = [
    { kind: 'piu', label: 'Più mosso', hint: 'faster (+20%)' },
    { kind: 'meno', label: 'Meno mosso', hint: 'slower (−20%)' },
    { kind: 'atempo', label: 'A tempo', hint: 'back to the opening tempo' },
    { kind: 'custom', label: 'Exact BPM', hint: 'pick a number' },
  ];
  const TEMPO_NAMES = [[52, 'Largo'], [66, 'Adagio'], [80, 'Andante'], [100, 'Moderato'], [130, 'Allegro'], [999, 'Presto']];
  const tempoName = (bpm) => TEMPO_NAMES.find(([max]) => bpm < max)[1];
  const CODE_PREFIX = 'PODIUM-EDITION-1:';

  let app = null; // window.Podium.App, set in init
  let sel = null; // selected edition id
  let selBar = 1;
  let player = null;
  const arrCache = {};

  const eds = () => (app.store.editions = app.store.editions || {});
  const ed = () => sel && eds()[sel];
  const baseOf = (e) => Music.byId(e.base);
  const barsOf = (e) => baseOf(e).chords.length;
  function arrangement(baseId) { return arrCache[baseId] || (arrCache[baseId] = Music.arrange(Music.byId(baseId))); }

  // ------------------------------------------------------------ the model
  function fresh(baseId, name) {
    const b = Music.byId(baseId);
    return { id: 'e' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), name: name || `My ${b.short}`, base: baseId,
      tempo: b.tempo, dyn: { ...(b.dynamics || { 1: 'mf' }) }, tempi: [], holds: [], rit: b.rit || null, fermata: !!b.fermata, created: Date.now() };
  }
  // Keep an edition consistent with its piece (also used on imported codes).
  function sanitize(e) {
    const b = Music.byId(e.base); if (!b) return null;
    const n = b.chords.length, out = fresh(e.base, String(e.name || '').slice(0, 60) || undefined);
    out.id = e.id || out.id; out.created = e.created || out.created;
    out.tempo = clamp(Math.round(+e.tempo || b.tempo), 40, 176);
    out.dyn = {};
    for (const [k, v] of Object.entries(e.dyn || {})) if (+k >= 1 && +k <= n && MARKS.includes(v)) out.dyn[+k] = v;
    if (!out.dyn[1]) out.dyn[1] = 'mf';
    out.tempi = (e.tempi || []).filter((t) => +t.bar > 1 && +t.bar <= n && TEMPI.some((x) => x.kind === t.kind))
      .map((t) => ({ bar: +t.bar, kind: t.kind, bpm: t.kind === 'custom' ? clamp(Math.round(+t.bpm || out.tempo), 40, 176) : undefined }))
      .sort((a, b2) => a.bar - b2.bar).filter((t, i, a) => !i || a[i - 1].bar !== t.bar);
    out.holds = [...new Set((e.holds || []).map(Number))].filter((h) => h >= 1 && h < n).sort((a, b2) => a - b2);
    out.rit = e.rit && +e.rit > 1 && +e.rit <= n ? +e.rit : null;
    out.fermata = !!e.fermata;
    return out;
  }

  // The beat a fermata in bar `bar` sits on: the last melody note in the bar that starts on a beat.
  function holdBeat(e, bar) {
    const m = baseOf(e).meter, from = (bar - 1) * m, to = bar * m;
    const on = arrangement(e.base).events.filter((x) => x.part === 'melody' && x.beat >= from && x.beat < to && Math.abs(x.beat - Math.round(x.beat)) < 1e-6).map((x) => Math.round(x.beat));
    const b = on.length ? Math.max(...on) : from;
    return b > 0 ? b : null;
  }

  // The tempo marks with their resolved BPM.
  function tempoMarks(e) {
    const out = [{ bar: 1, bpm: e.tempo, label: tempoName(e.tempo) }];
    let cur = e.tempo;
    for (const t of e.tempi) {
      if (e.rit && t.bar >= e.rit) continue; // the ritardando takes over from there
      const bpm = t.kind === 'piu' ? Math.round(cur * 1.2) : t.kind === 'meno' ? Math.round(cur * 0.8) : t.kind === 'atempo' ? e.tempo : t.bpm;
      cur = clamp(bpm, 40, 176);
      out.push({ bar: t.bar, bpm: cur, label: t.kind === 'custom' ? `Tempo ${cur}` : TEMPI.find((x) => x.kind === t.kind).label });
    }
    return out;
  }

  // Turn an edition into a piece the session can play and score.
  function build(e) {
    const b = baseOf(e), marks = tempoMarks(e);
    return Music.variant(e.base, {
      id: 'ed-' + e.id, edition: e.id, short: e.name, title: `${e.name} (your edition of ${b.short})`,
      tempo: e.tempo, dynamics: { ...e.dyn },
      tempoMarks: marks.length > 1 ? marks : undefined,
      fermatas: e.holds.map((bar) => holdBeat(e, bar)).filter((x) => x != null),
      rit: e.rit || null, fermata: !!e.fermata,
    });
  }

  function teach(e) {
    const marks = tempoMarks(e), t = [];
    t.push(`Start at ${e.tempo} BPM (${marks[0].label}): give the preparatory beat at that speed.`);
    if (marks.length > 1) t.push('Tempo changes: ' + marks.slice(1).map((m) => `bar ${m.bar}, ${m.label} (${m.bpm} BPM)`).join('; ') + '.');
    t.push('Show your dynamics with gesture size: ' + Object.keys(e.dyn).map(Number).sort((a, b) => a - b).map((k) => `${e.dyn[k]} at bar ${k}`).join(', ') + '.');
    if (e.holds.length) t.push(`Fermata${e.holds.length > 1 ? 's' : ''} at bar${e.holds.length > 1 ? 's' : ''} ${e.holds.join(', ')}: stop on the beat, hold, then beat on to continue.`);
    if (e.rit) t.push(`Slow down gradually from bar ${e.rit}.`);
    t.push(e.fermata ? 'Hold the final chord, then cut off with one small beat.' : 'Keep beating to the end.');
    return t;
  }

  function level(e) {
    return {
      id: 'ed:' + e.id, practice: true, edition: true, kind: 'lead', pieceObj: () => build(e), scoreDynamics: true,
      skill: 'Your edition', title: e.name,
      goal: 'Conduct your own markings. You are scored against them.', teach: teach(e),
    };
  }

  // ------------------------------------------------------------ preview player
  // Times every beat with the tempo marks, ritardando and fermatas applied,
  // then schedules the arrangement a little ahead, like the session does.
  function timeline(piece) {
    const arr = Music.arrange(piece), m = piece.meter, fb = arr.finalBeat;
    const holds = new Set(piece.fermatas || []);
    const ritBeat = piece.rit ? (piece.rit - 1) * m : Infinity;
    const T = [0];
    for (let b = 0; b < fb + m + 2; b++) {
      const bar = Math.floor(b / m) + 1;
      let bpm = (Music.tempoMarkAt(piece, bar) || { bpm: piece.tempo }).bpm;
      if (b >= ritBeat) bpm *= 1 - 0.32 * clamp((b - ritBeat + 0.5) / Math.max(1, fb - ritBeat), 0, 1);
      T.push(T[b] + 60 / bpm + (holds.has(b) ? 1.8 : 0));
    }
    const at = (beat) => { const i = Math.floor(beat), f = beat - i; const lo = T[i] + (holds.has(i) && f > 0 ? 1.8 : 0); return f ? lo + f * (T[i + 1] - lo) : T[i]; };
    return { arr, at, meter: m, bars: arr.bars, fb };
  }

  async function play() {
    const e = ed(); if (!e) return;
    stop();
    await app.ensureAudio();
    const orch = app.orch, piece = build(e), tl = timeline(piece);
    const t0 = orch.now + 0.25;
    let idx = 0;
    const ev = tl.arr.events;
    for (let bar = 1; bar <= tl.bars; bar++) orch.setDynamic(Music.MARK_GAIN[Music.dynamicAt(piece, bar)], t0 + tl.at((bar - 1) * tl.meter), 0.25);
    const endT = t0 + tl.at(tl.fb) + (piece.fermata ? 4.2 : 2.2);
    player = { t0, tl, endT, timer: setInterval(() => {
      const horizon = orch.now + 0.3;
      while (idx < ev.length && t0 + tl.at(ev[idx].beat) < horizon) {
        const x = ev[idx++], t = t0 + tl.at(x.beat);
        let dur = tl.at(x.beat + x.dur) - tl.at(x.beat);
        if (x.final) dur = piece.fermata ? dur * 1.6 + 2.6 : dur * 1.6;
        orch.play(x.voice, x.midi, Math.max(orch.now, t), dur, x.vel);
      }
      if (orch.now > endT) stop(true);
    }, 40) };
    $('#st-play').textContent = 'Stop'; $('#st-play').classList.add('playing');
    requestAnimationFrame(playhead);
  }
  function stop(natural) {
    if (!player) return;
    clearInterval(player.timer);
    if (!natural && app.orch) app.orch.panic();
    player = null;
    const b = $('#st-play'); if (b) { b.textContent = 'Listen'; b.classList.remove('playing'); }
    document.querySelectorAll('.st-bar.now').forEach((c) => c.classList.remove('now'));
  }
  function playhead() {
    if (!player) return;
    const t = app.orch.now - player.t0, { tl } = player;
    let bar = 0;
    for (let b = 1; b <= tl.bars; b++) if (tl.at((b - 1) * tl.meter) <= t) bar = b;
    document.querySelectorAll('.st-bar').forEach((c) => c.classList.toggle('now', +c.dataset.bar === bar));
    requestAnimationFrame(playhead);
  }

  // ------------------------------------------------------------ rendering
  function save() { app.save(); }

  function renderList() {
    const box = $('#st-list'); box.innerHTML = '';
    const list = Object.values(eds()).sort((a, b) => b.created - a.created);
    $('#st-empty').hidden = list.length > 0;
    list.forEach((e, i) => {
      const b = document.createElement('button');
      b.className = 'st-ed' + (e.id === sel ? ' active' : ''); b.style.setProperty('--i', i);
      const best = app.store.practiceBest['ed:' + e.id];
      b.innerHTML = '<b></b><span></span><small></small>';
      $('b', b).textContent = e.name;
      $('span', b).textContent = `${baseOf(e).short} · ${e.tempo} BPM`;
      $('small', b).textContent = best != null ? `Best ${best}` : 'Not conducted yet';
      b.addEventListener('click', () => { stop(); sel = e.id; selBar = 1; render(); });
      box.appendChild(b);
    });
  }

  function fermataSvg() { return '<svg viewBox="0 0 20 12" class="ferm" aria-label="fermata"><path d="M2 11a8 8 0 0 1 16 0" /><circle cx="10" cy="9" r="1.6" /></svg>'; }

  function renderBars(e) {
    const b = baseOf(e), arr = arrangement(e.base), m = b.meter, n = barsOf(e);
    const mel = arr.events.filter((x) => x.part === 'melody');
    const lo = Math.min(...mel.map((x) => x.midi)), hi = Math.max(...mel.map((x) => x.midi));
    const marks = tempoMarks(e), box = $('#st-bars'); box.innerHTML = '';
    for (let bar = 1; bar <= n; bar++) {
      const c = document.createElement('button');
      c.className = 'st-bar' + (bar === selBar ? ' sel' : '') + (e.rit && bar >= e.rit ? ' rit' : '');
      c.dataset.bar = bar; c.style.setProperty('--i', bar);
      const notes = mel.filter((x) => x.beat >= (bar - 1) * m && x.beat < bar * m);
      const dots = notes.map((x) => {
        const cx = 6 + 48 * ((x.beat - (bar - 1) * m) / m), cy = 26 - 20 * ((x.midi - lo) / Math.max(1, hi - lo));
        return `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="3" ry="2.3" />`;
      }).join('');
      const hb = e.holds.includes(bar) ? holdBeat(e, bar) : null;
      const hx = hb != null ? 6 + 48 * ((hb - (bar - 1) * m) / m) : null;
      const tm = marks.find((x) => x.bar === bar && bar > 1);
      const isLast = bar === n;
      c.innerHTML = `<span class="st-num">${bar}</span>
        <span class="st-tm">${tm ? tm.label : bar === 1 ? marks[0].label : e.rit === bar ? 'rit.' : ''}</span>
        <svg viewBox="0 0 60 30" class="st-notes" aria-hidden="true"><line x1="0" y1="29.5" x2="60" y2="29.5" />${dots}</svg>
        ${hx != null ? `<span class="st-ferm" style="left:${(hx / 60 * 100).toFixed(1)}%">${fermataSvg()}</span>` : ''}
        ${isLast && e.fermata ? `<span class="st-ferm" style="left:86%">${fermataSvg()}</span>` : ''}
        <span class="st-dyn">${e.dyn[bar] || ''}</span>`;
      c.setAttribute('aria-label', `Bar ${bar}` + (e.dyn[bar] ? `, ${e.dyn[bar]}` : '') + (tm ? `, ${tm.label}` : '') + (hb != null ? ', fermata' : ''));
      c.addEventListener('click', () => { selBar = bar; renderBars(e); renderInspector(e); });
      box.appendChild(c);
    }
  }

  function chip(label, on, fn, title) {
    const b = document.createElement('button');
    b.className = 'chip' + (on ? ' on' : ''); b.textContent = label; if (title) b.title = title;
    b.setAttribute('aria-pressed', on);
    b.addEventListener('click', fn);
    return b;
  }
  function changed(e) { stop(); save(); renderBars(e); renderInspector(e); renderSummary(e); renderList(); }

  function renderInspector(e) {
    const n = barsOf(e), bar = selBar;
    $('#st-bar-title').textContent = `Bar ${bar} of ${n}`;
    // dynamics
    const dyn = $('#st-dyn'); dyn.innerHTML = '';
    if (bar > 1) dyn.appendChild(chip('none', !e.dyn[bar], () => { delete e.dyn[bar]; changed(e); }, 'Keep the dynamic from before'));
    for (const mk of MARKS) dyn.appendChild(chip(mk, e.dyn[bar] === mk, () => { e.dyn[bar] = mk; changed(e); }));
    $('#st-dyn-note').textContent = e.dyn[bar] ? '' : `Continues ${Music.dynamicAt(build(e), bar)} from earlier.`;
    // tempo
    const tp = $('#st-tempi'); tp.innerHTML = '';
    const cur = e.tempi.find((t) => t.bar === bar);
    const ritBlocks = e.rit && bar >= e.rit;
    $('#st-tempo-row').hidden = bar === 1;
    if (bar > 1) {
      tp.appendChild(chip('no change', !cur, () => { e.tempi = e.tempi.filter((t) => t.bar !== bar); changed(e); }));
      for (const T of TEMPI) tp.appendChild(chip(T.label, cur && cur.kind === T.kind, () => {
        e.tempi = e.tempi.filter((t) => t.bar !== bar);
        const now = tempoMarks(e).filter((m) => m.bar < bar).pop().bpm;
        e.tempi.push({ bar, kind: T.kind, bpm: T.kind === 'custom' ? now : undefined });
        e.tempi.sort((a, b) => a.bar - b.bar); changed(e);
      }, T.hint));
      const custom = cur && cur.kind === 'custom';
      $('#st-custom').hidden = !custom;
      if (custom) { $('#st-custom-in').value = cur.bpm; $('#st-custom-v').textContent = cur.bpm + ' BPM'; }
      $('#st-tempo-note').textContent = ritBlocks ? 'This bar is inside the ritardando, so tempo changes here are ignored.' : cur ? `${tempoMarks(e).find((m) => m.bar === bar).bpm} BPM from here.` : '';
    }
    // fermata
    const canHold = bar < n && holdBeat(e, bar) != null;
    $('#st-hold').checked = e.holds.includes(bar);
    $('#st-hold').disabled = !canHold;
    $('#st-hold-note').textContent = bar === n ? 'For the last bar, use “Final fermata” under Ending.' : !canHold ? 'No note to hold in this bar.' : 'The orchestra holds the last note of the bar until you beat on.';
  }

  function renderSummary(e) {
    const marks = tempoMarks(e);
    const bits = [`${barsOf(e)} bars in ${baseOf(e).meter}`, `starts ${marks[0].label} ${e.tempo} BPM`];
    if (marks.length > 1) bits.push(`${marks.length - 1} tempo change${marks.length > 2 ? 's' : ''}`);
    const nd = Object.keys(e.dyn).length; bits.push(`${nd} dynamic${nd > 1 ? 's' : ''}`);
    if (e.holds.length) bits.push(`${e.holds.length} fermata${e.holds.length > 1 ? 's' : ''}`);
    if (e.rit) bits.push(`rit. from bar ${e.rit}`);
    if (e.fermata) bits.push('final fermata');
    $('#st-summary').textContent = bits.join(' · ');
    const best = app.store.practiceBest['ed:' + e.id];
    $('#st-best').textContent = best != null ? `Your best: ${best}` : '';
  }

  function renderEditor() {
    const e = ed();
    $('#st-editor').hidden = !e;
    if (!e) return;
    const b = baseOf(e);
    $('#st-name').value = e.name;
    $('#st-base').textContent = `Based on ${b.title}, ${b.composer} (${b.year})`;
    $('#st-tempo').value = e.tempo; $('#st-tempo-v').textContent = `${e.tempo} BPM · ${tempoName(e.tempo)}`;
    const rs = $('#st-rit'); rs.innerHTML = '<option value="">No ritardando</option>';
    for (let k = 2; k <= barsOf(e); k++) { const o = document.createElement('option'); o.value = k; o.textContent = `Ritardando from bar ${k}`; rs.appendChild(o); }
    rs.value = e.rit || '';
    $('#st-final').checked = e.fermata;
    $('#st-share').hidden = true;
    selBar = clamp(selBar, 1, barsOf(e));
    renderBars(e); renderInspector(e); renderSummary(e);
  }

  function render() {
    if (!app) return;
    const list = Object.values(eds());
    if (!sel || !eds()[sel]) sel = list.length ? list.sort((a, b) => b.created - a.created)[0].id : null;
    renderList(); renderEditor();
  }

  // ------------------------------------------------------------ actions
  function create() {
    const e = fresh($('#st-new-base').value);
    let k = 2; const names = new Set(Object.values(eds()).map((x) => x.name)); const root = e.name;
    while (names.has(e.name)) e.name = `${root} ${k++}`;
    eds()[e.id] = e; sel = e.id; selBar = 1; save(); render();
    $('#st-name').focus(); $('#st-name').select();
  }
  function codeOf(e) {
    const { id, created, ...rest } = e;
    return CODE_PREFIX + btoa(unescape(encodeURIComponent(JSON.stringify(rest))));
  }
  function importCode() {
    const raw = $('#st-import-in').value.trim();
    const msg = $('#st-import-msg');
    try {
      if (!raw.startsWith(CODE_PREFIX)) throw new Error('prefix');
      const data = JSON.parse(decodeURIComponent(escape(atob(raw.slice(CODE_PREFIX.length)))));
      const e = sanitize({ ...data, id: undefined, created: Date.now() });
      if (!e) throw new Error('piece');
      const names = new Set(Object.values(eds()).map((x) => x.name)); const root = e.name; let k = 2;
      while (names.has(e.name)) e.name = `${root} (${k++})`;
      eds()[e.id] = e; sel = e.id; selBar = 1; save();
      $('#st-import').hidden = true; $('#st-import-in').value = ''; msg.textContent = '';
      render(); app.toast(`Imported “${e.name}”.`);
    } catch (err) { msg.textContent = 'That does not look like a Podium edition code. Paste the whole line, starting with PODIUM-EDITION-1.'; }
  }

  function init() {
    app = window.Podium.App;
    const nb = $('#st-new-base');
    for (const p of Music.PIECES) { const o = document.createElement('option'); o.value = p.id; o.textContent = `${p.short} (${p.composer}) · in ${p.meter}`; nb.appendChild(o); }
    $('#st-new').addEventListener('click', create);
    $('#st-name').addEventListener('input', (ev) => { const e = ed(); e.name = ev.target.value.slice(0, 60) || 'Untitled'; save(); renderList(); });
    $('#st-tempo').addEventListener('input', (ev) => { const e = ed(); e.tempo = +ev.target.value; $('#st-tempo-v').textContent = `${e.tempo} BPM · ${tempoName(e.tempo)}`; stop(); save(); renderBars(e); renderSummary(e); renderList(); });
    $('#st-custom-in').addEventListener('input', (ev) => { const e = ed(), t = e.tempi.find((x) => x.bar === selBar); if (!t) return; t.bpm = +ev.target.value; $('#st-custom-v').textContent = t.bpm + ' BPM'; stop(); save(); renderBars(e); renderSummary(e); });
    $('#st-hold').addEventListener('change', (ev) => { const e = ed(); e.holds = e.holds.filter((h) => h !== selBar); if (ev.target.checked) e.holds.push(selBar); e.holds.sort((a, b) => a - b); changed(e); });
    $('#st-rit').addEventListener('change', (ev) => { const e = ed(); e.rit = ev.target.value ? +ev.target.value : null; changed(e); });
    $('#st-final').addEventListener('change', (ev) => { const e = ed(); e.fermata = ev.target.checked; changed(e); });
    $('#st-play').addEventListener('click', () => (player ? stop() : play()));
    $('#st-conduct').addEventListener('click', () => { const e = ed(); stop(); app.openLesson(level(e), 'studio'); });
    $('#st-reset').addEventListener('click', () => { const e = ed(), f = fresh(e.base, e.name); Object.assign(e, { tempo: f.tempo, dyn: f.dyn, tempi: [], holds: [], rit: f.rit, fermata: f.fermata }); changed(e); renderEditor(); });
    $('#st-dup').addEventListener('click', () => { const e = ed(), c = sanitize({ ...JSON.parse(JSON.stringify(e)), id: undefined, created: Date.now(), name: e.name + ' (copy)' }); eds()[c.id] = c; sel = c.id; save(); render(); });
    $('#st-del').addEventListener('click', () => { $('#st-del-confirm').hidden = false; });
    $('#st-del-no').addEventListener('click', () => { $('#st-del-confirm').hidden = true; });
    $('#st-del-yes').addEventListener('click', () => { stop(); delete eds()[sel]; delete app.store.practiceBest['ed:' + sel]; sel = null; $('#st-del-confirm').hidden = true; save(); render(); });
    $('#st-share-btn').addEventListener('click', () => { const box = $('#st-share'); box.hidden = !box.hidden; if (!box.hidden) { $('#st-code').value = codeOf(ed()); $('#st-code').select(); } });
    $('#st-copy').addEventListener('click', async () => {
      const ta = $('#st-code'); ta.select();
      try { await navigator.clipboard.writeText(ta.value); app.toast('Code copied. Send it to a friend; they paste it into Import.'); }
      catch (err) { try { document.execCommand('copy'); app.toast('Code copied.'); } catch (e2) { app.toast('Select the code and copy it with Ctrl+C / Cmd+C.'); } }
    });
    $('#st-import-btn').addEventListener('click', () => { $('#st-import').hidden = !$('#st-import').hidden; $('#st-import-in').focus(); });
    $('#st-import-go').addEventListener('click', importCode);
  }

  window.Podium.Studio = { init, render, stop, build, sanitize, timeline, level, tempoMarks, holdBeat };
  init();
})();
