/* Visual flourishes: the orchestra seen from the podium (sections light up
   when they play), number count-ups and the curtain between scenes. */
(function () {
  // Seating, seen from the podium. Angles in degrees around the conductor
  // (180 = far left, 0 = far right); r = distance from the podium.
  const SECTIONS = [
    { id: 'vln1', name: 'First violins', r: [0.30, 0.47], a: [122, 176], n: 14 },
    { id: 'vln2', name: 'Second violins', r: [0.30, 0.47], a: [92, 120], n: 10 },
    { id: 'vla', name: 'Violas', r: [0.30, 0.47], a: [58, 90], n: 9 },
    { id: 'vc', name: 'Cellos', r: [0.30, 0.47], a: [6, 56], n: 10 },
    { id: 'cb', name: 'Basses', r: [0.56, 0.64], a: [6, 32], n: 5 },
    { id: 'ww', name: 'Woodwinds', r: [0.54, 0.64], a: [66, 114], n: 8 },
    { id: 'hn', name: 'Horns', r: [0.68, 0.76], a: [118, 150], n: 4 },
    { id: 'br', name: 'Brass', r: [0.68, 0.76], a: [38, 74], n: 6 },
    { id: 'timp', name: 'Timpani', r: [0.84, 0.88], a: [84, 96], n: 2 },
  ];
  const VOICE_SECTIONS = {
    violin: ['vln1', 'vln2'], flute: ['ww'], oboe: ['ww'], strings: ['vln2', 'vla'], pizz: ['vla', 'vc'],
    bass: ['vc', 'cb'], horn: ['hn', 'br'], timp: ['timp'],
  };
  const PART_SECTIONS = { horn: ['hn'], hornmel: ['hn', 'br'], perc: ['timp'], melody: ['vln1'], bass: ['vc', 'cb'] };

  // Deterministic seat positions
  const seats = [];
  for (const s of SECTIONS) {
    const rows = s.n > 6 ? 3 : s.n > 3 ? 2 : 1;
    const perRow = Math.ceil(s.n / rows);
    let k = 0;
    for (let r = 0; r < rows; r++) for (let i = 0; i < perRow && k < s.n; i++, k++) {
      const rr = s.r[0] + (s.r[1] - s.r[0]) * (rows === 1 ? 0.5 : r / (rows - 1));
      const aa = s.a[0] + (s.a[1] - s.a[0]) * (perRow === 1 ? 0.5 : (i + (r % 2) * 0.5) / perRow);
      seats.push({ sec: s.id, r: rr, a: aa * Math.PI / 180, tw: Math.random() * Math.PI * 2 });
    }
  }

  class Pit {
    constructor() { this.glow = {}; this.cue = null; this.flash = {}; for (const s of SECTIONS) this.glow[s.id] = 0; }
    // Light up the sections that play `voice` at audio time `t` for `dur` seconds.
    note(voice, delayMs, dur) {
      const secs = VOICE_SECTIONS[voice]; if (!secs) return;
      const go = () => { for (const s of secs) this.glow[s] = Math.min(1.4, (this.glow[s] || 0) + 0.7); };
      if (delayMs > 5) setTimeout(go, delayMs); else go();
    }
    flashPart(part, color) { for (const s of PART_SECTIONS[part] || []) this.flash[s] = { t: performance.now(), color }; }
    all(v = 1) { for (const s of SECTIONS) this.glow[s.id] = v; }
    draw(ctx, x, y, w, h, opts = {}) {
      const now = performance.now(), dt = Math.min(0.1, (now - (this._t || now)) / 1000); this._t = now;
      for (const k in this.glow) this.glow[k] = Math.max(opts.floor || 0, this.glow[k] - dt * 1.6);
      const cx = x + w / 2, cy = y + h * 0.97, RX = Math.min(w / 2, h * 2.6) * 1.05, RY = h * 1.05, R = Math.min(RX, RY);
      const cueSecs = this.cue ? PART_SECTIONS[this.cue.part] || [] : [];
      const dot = opts.dot || Math.max(2.4, Math.min(RX * 0.016, RY * 0.03));
      for (const s of seats) {
        const px = cx + Math.cos(s.a) * s.r * RX, py = cy - Math.sin(s.a) * s.r * RY;
        let g = this.glow[s.sec] || 0;
        if (opts.twinkle) g = Math.max(g, 0.25 + 0.2 * Math.sin(now / 400 + s.tw));
        const fl = this.flash[s.sec];
        const cueOn = cueSecs.includes(s.sec) && Math.floor(now / 250) % 2 === 0;
        const base = 0.22 + 0.78 * Math.min(1, g);
        ctx.globalAlpha = Math.max(base, cueOn ? 1 : 0);
        ctx.fillStyle = fl && now - fl.t < 900 ? fl.color : cueOn ? opts.cueColor || '#86c9e6' : opts.color || '#dba54c';
        ctx.beginPath(); ctx.arc(px, py, dot * (1 + 0.5 * Math.min(1, g)), 0, 7); ctx.fill();
        if (g > 0.4 && opts.halo !== false) { ctx.globalAlpha = (g - 0.4) * 0.35; ctx.beginPath(); ctx.arc(px, py, dot * 3.2, 0, 7); ctx.fill(); }
      }
      ctx.globalAlpha = 1;
      // the podium
      ctx.fillStyle = opts.podium || 'rgba(239,232,219,.5)';
      ctx.beginPath(); ctx.arc(cx, cy, dot * 1.6, Math.PI, 0); ctx.fill();
    }
  }

  function countUp(el, to, ms = 900) {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { el.textContent = to; return; }
    const t0 = performance.now();
    const step = (t) => {
      const p = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(to * e);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // Close the curtain, run fn while it is closed, open it again.
  function curtain(fn) {
    const c = document.getElementById('curtain');
    if (!c || matchMedia('(prefers-reduced-motion: reduce)').matches) { fn(); return Promise.resolve(); }
    return new Promise((resolve) => {
      c.classList.remove('opening'); c.classList.add('closing');
      setTimeout(() => {
        fn();
        c.classList.remove('closing'); c.classList.add('opening');
        setTimeout(() => { c.classList.remove('opening'); resolve(); }, 650);
      }, 420);
    });
  }

  window.Podium = window.Podium || {};
  window.Podium.FX = { Pit, SECTIONS, countUp, curtain };
})();
