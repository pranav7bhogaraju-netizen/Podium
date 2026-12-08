/* The conducting engine.
   - IctusDetector finds each beat: the lowest point of a downward stroke.
   - FreeHand follows your other hand: cue gestures, height, stillness.
   - Session runs one exercise:
       guided: the orchestra keeps a fixed tempo; you follow the ghost baton.
       lead:   the orchestra waits for and follows your beats.
       lead + unruly: the orchestra drifts on its own; your beats pull it back.
   - results() scores the performance; replay() returns what to play back. */
(function () {
  const { Patterns, Music } = window.Podium;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const mean = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;

  class IctusDetector {
    constructor(threshold = 0.085) { this.thr = threshold; this.reset(); }
    reset() { this.s = null; this.prev = []; this.top = Infinity; this.lastT = -1e9; }
    push(p) {
      if (!p || !p.visible) { this.s = null; this.prev = []; return null; }
      if (!this.s) this.s = { x: p.x, y: p.y };
      else { this.s.x += 0.6 * (p.x - this.s.x); this.s.y += 0.6 * (p.y - this.s.y); }
      const last = this.prev[this.prev.length - 1];
      if (last && last.t === p.t) return null;
      this.prev.push({ t: p.t, x: this.s.x, y: this.s.y });
      if (this.prev.length > 3) this.prev.shift();
      this.top = Math.min(this.top, this.s.y);
      if (this.prev.length < 3) return null;
      const [a, b, c] = this.prev;
      if (b.y > a.y && b.y >= c.y && b.y - this.top >= this.thr && b.t - this.lastT >= 200) {
        const ictus = { t: b.t, x: b.x, y: b.y, depth: b.y - this.top };
        this.top = b.y; this.lastT = b.t;
        return ictus;
      }
      return null;
    }
  }

  class FreeHand {
    constructor() { this.prev = null; this.s = null; this.lastCue = -1e9; this.vx = 0; this.vy = 0; this.speed = 0; }
    push(f, t) {
      if (!f || !f.visible) { this.prev = null; this.s = null; return null; }
      if (!this.s) this.s = { x: f.x, y: f.y };
      else { this.s.x += 0.5 * (f.x - this.s.x); this.s.y += 0.5 * (f.y - this.s.y); }
      let cue = false;
      if (this.prev) {
        const dt = t - this.prev.t;
        if (dt > 0.004) {
          this.vx = (this.s.x - this.prev.x) / dt; this.vy = (this.s.y - this.prev.y) / dt;
          this.speed = 0.6 * this.speed + 0.4 * Math.hypot(this.vx, this.vy);
          // a cue: the free hand lifts quickly to about shoulder height
          if (this.vy < -1.6 && this.s.y < 0.25 && t - this.lastCue > 0.8) { cue = true; this.lastCue = t; }
          this.prev = { t, x: this.s.x, y: this.s.y };
        }
      } else this.prev = { t, x: this.s.x, y: this.s.y };
      return { cue, x: this.s.x, y: this.s.y };
    }
  }

  class Session {
    /* opts: { orch, mode: 'guided'|'lead', piece | null, meter, tempo, bars, hand,
               clicks, clickBars, ghostBars, clickVolume, latencyMs, scoreDynamics,
               free: null|'mirror'|'still'|'cresc', unruly: null|{drift},
               onMessage, onDone, onCue } */
    constructor(opts) {
      this.o = Object.assign({ clicks: true, clickBars: Infinity, ghostBars: Infinity, latencyMs: 0, scoreDynamics: false, free: null, unruly: null, clickVolume: 0.5 }, opts);
      const o = this.o;
      this.orch = o.orch;
      this.piece = o.piece || null;
      this.meter = this.piece ? this.piece.meter : o.meter;
      this.arr = this.piece ? Music.arrange(this.piece) : Music.drill(this.meter, o.bars || 8);
      this.tempo = o.tempo || (this.piece ? this.piece.tempo : 72);
      this.bps = this.tempo / 60;
      this.state = 'idle';
      this.idx = 0;
      this.ictuses = []; this.samples = [];
      this.detector = new IctusDetector(); this.freeHand = new FreeHand();
      this.shapeScores = []; this.freeScores = [];
      this.msg = ''; this.level = 0.7; this.freeLevel = 0.3; this.k = 1;
      this.countIn = this.meter === 1 ? 4 : this.meter;
      this.tplBox = Patterns.bbox(Patterns.path(this.meter, o.hand));
      const m = this.meter;
      this.cues = ((this.piece && this.piece.cues) || []).map((c) => ({ ...c, beat: (c.bar - 1) * m, status: 'pending' }));
      this.gated = new Set(this.cues.map((c) => c.part)); this.enabled = new Set();
      this.fermataBeats = new Set((this.piece && this.piece.fermatas) || []);
      this.fermataLog = []; this.tempoLog = [];
      this.holdBeat = null;
    }

    get now() { return this.orch.now; }
    get outLat() { return this.orch.outputLatency; }
    get lead() { return this.o.mode === 'lead'; }
    get unruly() { return this.lead && !!this.o.unruly; }

    // The pattern guide was shrunk by factor k to fit the screen: scale thresholds too.
    setScale(k) { this.k = clamp(k, 0.3, 1.2); this.detector.thr = Math.max(0.045, 0.085 * this.k); }

    toAudioTime(perfT) { return this.orch.now - (performance.now() - perfT) / 1000 - this.o.latencyMs / 1000; }

    posAt(t) {
      if (this.state === 'idle' || this.state === 'waiting' || this.t0 == null) return null;
      let p = this.pos0 + (t - this.t0) * this.bps;
      if (this.lead && !this.unruly && this.holdLimit != null) p = Math.min(p, this.holdLimit);
      return p;
    }
    get pos() { return this.posAt(this.now - this.outLat); }

    say(m) { if (m === this.msg) return; this.msg = m; this.o.onMessage && this.o.onMessage(m); }

    start() {
      const t = this.now + 0.4;
      if (!this.lead) {
        this.t0 = t + this.countIn / this.bps; this.pos0 = 0;
        for (let b = 0; b < this.countIn; b++) this.orch.play('click', b === 0 || (this.meter > 1 && b % this.meter === 0) ? 96 : 89, t + b / this.bps, 0.1, 1);
        if (this.o.free === 'cresc') this.orch.setDynamic(0.3, t);
        else this.orch.setDynamic(this.piece ? Music.MARK_GAIN[Music.dynamicAt(this.piece, 1)] : 0.7, t);
        this.state = 'playing';
        this.say(this.meter === 1 ? 'Count-in: 4 clicks, then beat with the ghost.' : `Count-in: one bar of ${this.meter}. Start on the next downbeat.`);
      } else {
        this.state = 'waiting'; this.prep = null;
        this.say('Raise your baton to the ready position. Give one preparatory beat, then the downbeat.');
      }
      this._timer = setInterval(() => this.tick(), 25);
    }

    stop() {
      clearInterval(this._timer); this._timer = null; clearTimeout(this._fermataTimer);
      if (this.state !== 'done') this.orch.panic();
      this.state = 'done';
    }

    _retime(t, newBps) { const p = this.posAt(t); this.pos0 = p; this.t0 = t; this.bps = newBps; }

    // ---------- scheduling ----------
    tick() {
      const st = this.state;
      if (st !== 'playing' && st !== 'ending' && st !== 'hold') return;
      const now = this.now;
      const horizon = this.posAt(now + 0.12);
      const ev = this.arr.events;
      while (this.idx < ev.length && ev[this.idx].beat < horizon) {
        const e = ev[this.idx++];
        if (e.final && this.lead) continue;
        if (this.gated.has(e.part) && !this.enabled.has(e.part)) continue;
        const time = Math.max(now, this.t0 + (e.beat - this.pos0) / this.bps);
        if (this.holdBeat != null && Math.abs(e.beat - this.holdBeat) < 1e-6) { this.orch.play(e.voice, e.midi, time, null, e.vel); continue; }
        let dur = e.dur / this.bps;
        if (e.final) dur *= 1.6;
        this.orch.play(e.voice, e.midi, time, dur, e.vel);
      }
      const p = this.posAt(now - this.outLat);
      this._updateCues(p);
      if (!this.lead) {
        const next = Math.ceil(this._clickedTo ?? 0);
        for (let b = next; b < horizon && b < this.arr.totalBeats; b++) {
          const time = this.t0 + b / this.bps, bar = Math.floor(b / this.meter);
          if (this.piece && this.o.clicks && bar < this.o.clickBars) this.orch.play('click', b % this.meter === 0 ? 96 : 89, time, 0.1, 0.55);
          if (this.piece && b % this.meter === 0 && this.o.free !== 'cresc') this.orch.setDynamic(Music.MARK_GAIN[Music.dynamicAt(this.piece, bar + 1)], time, 0.25);
          this._clickedTo = b + 1;
        }
        if (!this.piece) this.orch.setClickVolume(Math.floor(Math.max(0, p ?? 0) / this.meter) < this.o.clickBars ? this.o.clickVolume : 0);
        if (p != null && p >= 0 && !this._go) { this._go = true; this.say(''); }
        if (p != null && isFinite(this.o.ghostBars) && p >= this.o.ghostBars * this.meter && !this._solo) { this._solo = true; this.say('On your own now. Keep the same tempo.'); }
        if (p != null && p > this.arr.totalBeats + (this.piece ? this.meter : 1)) this.finish();
        return;
      }
      if (st === 'ending') { if (now > this.endAt) this.finish(); return; }
      if (this.unruly && st === 'playing') {
        const pn = this.posAt(now), bar = Math.floor(pn / this.meter);
        if (bar > (this._lastBar ?? 0)) { this._lastBar = bar; this.tempoLog.push(this.bps * 60); this._retime(now, clamp(this.bps * (1 + this.o.unruly.drift), 30 / 60, 220 / 60)); }
        if (pn >= this.arr.finalBeat) this._final();
        return;
      }
      if (st === 'playing' && this.posAt(now) >= this.holdLimit && now - this.lastIctusT > Math.max(2.5 / this.bps, 2)) this.say('The orchestra is waiting for your next beat.');
    }

    _updateCues(p) {
      if (p == null) return;
      for (const c of this.cues) {
        if (c.status === 'pending' && p > c.beat + 0.5) {
          c.status = 'missed';
          this.say(`Missed cue: ${c.label}. Cue them now to bring them in late.`);
          this.o.onCue && this.o.onCue(c);
        }
      }
    }

    _cueGesture(t) {
      const p = this.posAt(t - this.outLat);
      if (p == null || !this.cues.length) return null;
      let c = this.cues.find((q) => q.status === 'pending' && p >= q.beat - 2.5 && p <= q.beat + 0.5);
      if (c) { c.status = 'ok'; this.enabled.add(c.part); this.say(`${c.label}: in!`); }
      else {
        c = this.cues.find((q) => q.status === 'missed' && p <= q.beat + 2 * this.meter);
        if (c) { c.status = 'late'; this.enabled.add(c.part); this.say(`${c.label}: in, but late.`); }
      }
      if (c) this.o.onCue && this.o.onCue(c);
      return c;
    }

    // ---------- input ----------
    onSample(s) {
      if (!s) return null;
      const t = this.toAudioTime(s.t);
      const active = this.state !== 'idle' && this.state !== 'done';
      const f = s.free ? this.freeHand.push(s.free, t) : null;
      let out = null;
      if (active) {
        const pos = this.posAt(t - this.outLat);
        if (s.visible) {
          const prev = this.samples[this.samples.length - 1];
          const smp = { t, x: s.x, y: s.y, pos, fx: f ? f.x : null, fy: f ? f.y : null };
          if (!prev || prev.t !== t) this.samples.push(smp);
          const inPlay = pos != null && pos >= 0 && pos < this.arr.totalBeats;
          if (!this.lead && inPlay) this._scoreShape(t, s, pos);
          if (this.o.free && inPlay) this._scoreFree(t, smp, prev, f, pos);
        }
        if (f && f.cue) { const c = this._cueGesture(t); if (c) out = { cueEvent: c, x: f.x, y: f.y, t }; }
      }
      const ic = this.detector.push(s);
      if (ic) return this.onIctus(ic) || out;
      return out;
    }

    _scoreShape(t, s, pos) {
      const win = 2 * Math.max(this.meter, 2) / this.bps;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, n = 0;
      for (let i = this.samples.length - 1; i >= 0; i--) {
        const q = this.samples[i];
        if (t - q.t > win) break;
        n++; if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y;
      }
      if (n < 10 || (this.samples[0] && t - this.samples[0].t < win * 0.6)) return;
      const uh = y1 - y0, tb = this.tplBox;
      if (uh < 0.25 * this.k) { this.shapeScores.push(0); return; }
      const k = tb.h / uh;
      const tx = tb.cx + (s.x - (x0 + x1) / 2) * k, ty = tb.cy + (s.y - (y0 + y1) / 2) * k;
      let best = Infinity;
      for (let ph = pos - 0.3; ph <= pos + 0.1; ph += 0.05) {
        const [gx, gy] = Patterns.point(this.meter, ph, this.o.hand);
        best = Math.min(best, Math.hypot(gx - tx, gy - ty));
      }
      this.shapeScores.push(clamp(1 - (best / tb.h - 0.1) / 0.35));
    }

    _scoreFree(t, smp, prev, f, pos) {
      const mode = this.o.free;
      if (mode === 'mirror') {
        if (!prev || !f || prev.fx == null) return;
        const dt = t - prev.t; if (dt <= 0.004) return;
        const bvx = (smp.x - prev.x) / dt, bvy = (smp.y - prev.y) / dt, bs = Math.hypot(bvx, bvy);
        const fvx = -(smp.fx - prev.fx) / dt, fvy = (smp.fy - prev.fy) / dt, fs = Math.hypot(fvx, fvy);
        if (bs < 0.4 * this.k) return;
        this.freeScores.push(fs < 0.2 * this.k ? 0 : (bvx * fvx + bvy * fvy) / (bs * fs));
      } else if (mode === 'still') {
        this.freeScores.push(f && this.freeHand.speed < 0.45 && f.y > -0.6 && f.y < 1.4 ? 1 : 0);
      } else if (mode === 'cresc') {
        const lvl = f ? clamp((1.0 - f.y) / 1.4) : this.freeLevel;
        this.freeLevel = 0.85 * this.freeLevel + 0.15 * lvl;
        this.orch.setDynamic(this.freeLevel, this.now, 0.05);
        const hp = Music.hairpinAt(this.piece, pos / this.meter + 1);
        if (hp) this.freeScores.push(Math.abs(this.freeLevel - hp.level));
      }
    }

    onIctus(ic) {
      const t = this.toAudioTime(ic.t);
      const prev = this.ictuses[this.ictuses.length - 1];
      const rec = { t, x: ic.x, y: ic.y, depth: ic.depth, dx: prev ? ic.x - prev.x : 0 };

      if (!this.lead) {
        const p = this.posAt(t - this.outLat);
        rec.pos = p; rec.beat = Math.round(p); rec.offset = (p - rec.beat) / this.bps;
        this.ictuses.push(rec);
        return rec;
      }

      if (this.state === 'waiting') {
        if (this.prep && t - this.prep.t >= 0.3 && t - this.prep.t <= 2.0) {
          const interval = t - this.prep.t;
          this.bps = clamp(1 / interval, 35 / 60, 190 / 60);
          this.t0 = t; this.pos0 = 0; this.holdLimit = this.unruly ? null : 1; this._lastBar = 0;
          this.lastIctusT = t; this.state = 'playing';
          rec.beat = 0; rec.interval = interval; rec.prep = this.prep;
          this.level = clamp((this._recentRange(t, 1.5 * interval) / this.k - 0.35) / 1.3);
          if (this.o.free !== 'cresc') this.orch.setDynamic(this.level, this.now, 0.05);
          this.ictuses.push(rec);
          this.say('');
          return rec;
        }
        this.prep = { t, x: ic.x, y: ic.y };
        this.say('Preparatory beat. Now the downbeat!');
        return { t, prep: true, x: ic.x, y: ic.y };
      }
      if (this.state === 'fermata') {
        const held = t - this.fermataAt;
        if (held < 0.5) return null;
        this.orch.releaseHeld(this.now, 0.3);
        this.cutoff = { held, clean: true };
        this.state = 'ending'; this.endAt = this.now + 1.2;
        this.say('Cut-off. Bravo!');
        return { t, cutoff: true, x: ic.x, y: ic.y };
      }
      if (this.state !== 'playing' && this.state !== 'hold') return null;

      let afterHold = false;
      if (this.state === 'hold') {
        if (t - this.holdAt < 0.6) return null;
        this.orch.releaseHeld(this.now, 0.15);
        this.fermataLog.push({ beat: this.holdBeat, held: t - this.holdAt });
        this.holdBeat = null; this.state = 'playing'; afterHold = true;
      }
      const interval = t - this.lastIctusT;
      if (!afterHold && interval < 0.45 / this.bps) return null; // a bounce inside the same beat
      const lastK = prev ? prev.beat : -1;
      let k;
      if (this.unruly) {
        const p = this.posAt(t);
        k = Math.max(lastK + 1, Math.round(p));
        const e = p - k; // + : orchestra ahead of you
        this.pos0 = p - 0.5 * e; this.t0 = t;
        this.bps = clamp(0.5 * this.bps + 0.5 / interval, 30 / 60, 220 / 60);
      } else {
        k = lastK + 1;
        if (!afterHold) this.bps = clamp(0.55 * this.bps + 0.45 / interval, 30 / 60, 200 / 60);
        this.t0 = t; this.pos0 = k; this.holdLimit = k + 1;
        const ev = this.arr.events;
        while (this.idx < ev.length && ev[this.idx].beat < k) this.idx++;
        if (this.fermataBeats.has(k)) {
          this.holdBeat = k; this.holdAt = t; this.state = 'hold'; this.holdLimit = k + 0.01;
          this.say('Fermata: hold it… then beat on to continue.');
        }
      }
      this.lastIctusT = t;
      if (this.o.free !== 'cresc') {
        const lvl = clamp((this._recentRange(t, this.meter / this.bps) / this.k - 0.35) / 1.3);
        this.level = 0.6 * this.level + 0.4 * lvl;
        this.orch.setDynamic(this.level, this.now, 0.08);
      }
      Object.assign(rec, { beat: k, interval, bpm: 60 / interval, afterHold });
      const b = k % this.meter;
      const exp = Patterns.expectedDirection(this.meter, b, this.o.hand);
      rec.expected = exp;
      rec.dirOk = exp === 0 ? (b === 0 ? true : Math.abs(rec.dx) < 0.6 * this.k) : Math.sign(rec.dx) === exp && Math.abs(rec.dx) > 0.12 * this.k;
      this.ictuses.push(rec);
      if (this.state === 'playing') this.say('');
      if (!this.unruly && k >= this.arr.finalBeat) this._final();
      return rec;
    }

    _recentRange(t, win) {
      let y0 = Infinity, y1 = -Infinity;
      for (let i = this.samples.length - 1; i >= 0; i--) {
        const q = this.samples[i];
        if (t - q.t > win) break;
        if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y;
      }
      return y1 > y0 ? y1 - y0 : 0;
    }

    _final() {
      if (this.state === 'ending' || this.state === 'fermata') return;
      this.idx = this.arr.events.length;
      const finals = this.arr.events.filter((e) => e.final);
      const now = this.now;
      if (this.piece && this.piece.fermata) {
        for (const e of finals) this.orch.play(e.voice, e.midi, now, null, e.vel);
        this.state = 'fermata'; this.fermataAt = now;
        this.say('Fermata: hold the chord… then give a clear cut-off beat.');
        this._fermataTimer = setTimeout(() => {
          if (this.state !== 'fermata') return;
          this.orch.releaseHeld(this.now, 1.5);
          this.cutoff = { held: this.now - this.fermataAt, clean: false };
          this.state = 'ending'; this.endAt = this.now + 1.5;
        }, 12000);
      } else {
        let longest = 0;
        for (const e of finals) { const d = e.dur / this.bps * 1.5; longest = Math.max(longest, d); this.orch.play(e.voice, e.midi, now, d, e.vel); }
        this.state = 'ending'; this.endAt = now + longest + 1.2;
      }
    }

    finish() {
      clearInterval(this._timer); this._timer = null; clearTimeout(this._fermataTimer);
      this.state = 'done';
      this.orch.setClickVolume(this.o.clickVolume);
      this.o.onDone && this.o.onDone(this.results());
    }

    // ---------- live info for the display ----------
    info() {
      const p = this.pos;
      const live = { state: this.state, meter: this.meter, msg: this.msg };
      if (p == null) return live;
      const beat = Math.floor(p + 1e-6);
      live.pos = p;
      live.bar = Math.floor(beat / this.meter) + 1;
      live.beatInBar = ((beat % this.meter) + this.meter) % this.meter + 1;
      live.bpm = Math.round(this.bps * 60);
      live.totalBars = this.arr.bars;
      const bar = Math.max(1, live.bar);
      if (this.piece) {
        if (this.o.free === 'cresc') { const hp = Music.hairpinAt(this.piece, Math.max(0, p) / this.meter + 1); live.mark = hp ? hp.label : ''; live.target = hp ? hp.level : null; }
        else live.mark = Music.dynamicAt(this.piece, bar);
        const tm = Music.tempoMarkAt(this.piece, bar);
        if (tm) live.tempoMark = tm;
        if (this.piece.rit && live.bar >= this.piece.rit) live.rit = true;
      }
      live.hold = this.state === 'hold' || this.state === 'fermata';
      const up = this.cues.find((c) => c.status === 'pending' && c.beat - p <= this.meter * 1.5 && c.beat - p > -0.5);
      if (up) live.cue = { label: up.label, part: up.part, beats: up.beat - p };
      live.ghost = !this.lead && live.bar - 1 < this.o.ghostBars;
      live.level = this.o.free === 'cresc' ? this.freeLevel : this.lead ? this.level : (this.piece ? Music.MARK_GAIN[live.mark] || 0.7 : 0.7);
      return live;
    }

    replay() {
      return { samples: this.samples, ictuses: this.ictuses.filter((i) => i.beat != null), meter: this.meter, lead: this.lead, hand: this.o.hand, totalBars: this.arr.bars, piece: this.piece };
    }

    // ---------- scoring ----------
    results() {
      const r = this.lead ? this._leadResults() : this._guidedResults();
      const parts = r.parts.filter((x) => x.score != null && !isNaN(x.score));
      r.parts = parts;
      const wsum = parts.reduce((a, x) => a + x.weight, 0) || 1;
      r.total = Math.round(100 * parts.reduce((a, x) => a + x.score * x.weight, 0) / wsum);
      return r;
    }

    _barAmplitudes(getBar) {
      const bars = {};
      for (const s of this.samples) {
        const bar = getBar(s);
        if (bar == null || bar < 0 || bar >= this.arr.bars) continue;
        const b = bars[bar] || (bars[bar] = { y0: Infinity, y1: -Infinity });
        b.y0 = Math.min(b.y0, s.y); b.y1 = Math.max(b.y1, s.y);
      }
      return Object.fromEntries(Object.entries(bars).map(([k, v]) => [k, v.y1 - v.y0]));
    }

    _dynamicsScore(amps) {
      if (!this.piece) return null;
      const bars = Object.keys(amps).map(Number).filter((b) => b < this.arr.bars - 1);
      if (bars.length < 4) return { score: 0, detail: 'Not enough bars were conducted to judge dynamics.' };
      const user = bars.map((b) => amps[b]);
      const target = bars.map((b) => Music.MARK_SIZE[Music.dynamicAt(this.piece, b + 1)]);
      const mu = median(user) || 1, mt = median(target);
      const per = bars.map((b, i) => clamp(1 - Math.abs(Math.log((user[i] / mu) / (target[i] / mt))) / Math.log(1.6)));
      const byMark = {};
      bars.forEach((b, i) => { const m = Music.dynamicAt(this.piece, b + 1); (byMark[m] = byMark[m] || []).push(user[i] / this.k); });
      const desc = Object.entries(byMark).map(([m, a]) => `${m}: ${mean(a).toFixed(2)}`).join(' · ');
      return { score: mean(per), detail: `Average gesture height by marking (in shoulder widths): ${desc}` };
    }

    _freeParts(tips) {
      const mode = this.o.free;
      if (!mode) return [];
      const n = this.freeScores.length;
      if (mode === 'mirror') {
        const sc = n < 20 ? 0 : clamp((mean(this.freeScores) - 0.2) / 0.6);
        if (sc < 0.6) tips.push('Let your free hand move as a mirror image of the baton: when the baton goes right, your free hand goes left.');
        return [{ key: 'mirror', label: 'Mirroring', weight: 0.8, score: sc, detail: n < 20 ? 'Your free hand was not seen moving' : `${Math.round(clamp(mean(this.freeScores)) * 100)}% in step with the baton` }];
      }
      if (mode === 'still') {
        const frac = mean(this.freeScores);
        const sc = clamp((frac - 0.4) / 0.5);
        if (sc < 0.6) tips.push('Keep the free hand relaxed and still in front of you while the baton keeps time. Independence takes practice.');
        return [{ key: 'still', label: 'Independence', weight: 0.7, score: sc, detail: `Free hand stayed still ${Math.round(frac * 100)}% of the time` }];
      }
      if (mode === 'cresc') {
        const err = n ? mean(this.freeScores) : 1;
        const sc = clamp(1 - (err - 0.1) / 0.3);
        if (sc < 0.6) tips.push('Raise the free hand slowly through each crescendo and lower it through each diminuendo. Watch the level meter.');
        return [{ key: 'cresc', label: 'Crescendo & diminuendo', weight: 0.9, score: sc, detail: `Your free hand was ${Math.round(err * 100)}% off the target level on average` }];
      }
      return [];
    }

    _guidedResults() {
      const total = this.arr.totalBeats;
      const scored = [];
      for (let j = 0; j < total; j++) {
        const cands = this.ictuses.filter((i) => Math.abs(i.pos - j) <= 0.45);
        if (!cands.length) { scored.push(null); continue; }
        const best = cands.reduce((a, b) => Math.abs(a.pos - j) < Math.abs(b.pos - j) ? a : b);
        scored.push((best.pos - j) / this.bps);
      }
      const hits = scored.filter((x) => x != null);
      const timing = mean(scored.map((o) => o == null ? 0 : clamp(1 - (Math.abs(o) - 0.07) / 0.23)));
      const avgOff = mean(hits) * 1000;
      const tips = [];
      if (hits.length < total * 0.7) tips.push(`Only ${hits.length} of ${total} beats were detected. Give each beat a clear bounce at the bottom.`);
      if (hits.length && avgOff > 70) tips.push(`You were behind the beat by about ${Math.round(avgOff)} ms. Arrive at the bottom of each stroke on the click. (If this feels wrong, adjust camera delay in Settings.)`);
      if (hits.length && avgOff < -70) tips.push(`You were ahead of the beat by about ${Math.round(-avgOff)} ms. Let the click come to you.`);
      const shape = this.shapeScores.length ? mean(this.shapeScores) : 0;
      if (shape < 0.6) tips.push('Follow the ghost baton’s path more closely. ' + Patterns.BEAT_HINTS[this.meter].join(' '));
      const parts = [
        { key: 'timing', label: 'Timing', weight: 0.5, score: timing, detail: `${hits.length}/${total} beats detected · average ${avgOff >= 0 ? 'late' : 'early'} by ${Math.abs(Math.round(avgOff))} ms` },
        { key: 'shape', label: 'Pattern shape', weight: 0.4, score: shape, detail: 'How closely your baton followed the pattern' },
      ];
      if (this.o.scoreDynamics) {
        const d = this._dynamicsScore(this._barAmplitudes((s) => s.pos == null ? null : Math.floor(s.pos / this.meter)));
        parts.push({ key: 'dynamics', label: 'Dynamics', weight: 0.6, score: d.score, detail: d.detail });
        if (d.score < 0.6) tips.push('Make the forte bars clearly bigger and the piano bars small and close to your body.');
      }
      parts.push(...this._freeParts(tips));
      return { mode: 'guided', parts, tips };
    }

    _leadResults() {
      const ic = this.ictuses.filter((i) => i.beat != null);
      const tips = [], parts = [];
      const fb = this.arr.finalBeat, m = this.meter;
      const lastBeat = ic.length ? ic[ic.length - 1].beat : -1;
      const completed = this.unruly ? (this.state === 'done' && this.idx >= this.arr.events.length) : lastBeat >= fb;
      parts.push({ key: 'complete', label: 'Completion', weight: 0.1, score: this.unruly ? (completed ? 1 : 0) : clamp((lastBeat + 1) / (fb + 1)), detail: completed ? 'You led the piece to the end' : 'The piece was not finished' });
      const ritBar = this.piece && this.piece.rit ? (this.piece.rit - 1) * m : Infinity;
      const marks = this.piece && this.piece.tempoMarks;
      const sectionStart = (beat) => { let s = 0; for (const t of marks || []) if ((t.bar - 1) * m <= beat) s = (t.bar - 1) * m; return s; };
      const steadyBeats = ic.filter((i) => i.interval && i.beat > 0 && i.beat < ritBar && i.beat < fb && !i.afterHold && (!marks || i.beat - sectionStart(i.beat) >= 2));
      const iv = steadyBeats.map((i) => i.interval);
      if (iv.length >= 4) {
        const devs = iv.map((v, i) => { const ref = median(iv.slice(Math.max(0, i - 2), i + 3)); return Math.abs(v / ref - 1); });
        const md = mean(devs);
        parts.push({ key: 'steady', label: 'Steadiness', weight: 0.3, score: clamp(1 - (md - 0.04) / 0.16), detail: `Beats varied by ${Math.round(md * 100)}% on average` });
        if (md > 0.12) tips.push('Your beats were uneven. Keep a steady pulse inside, and make each beat take the same time.');
        if (marks) {
          const per = marks.map((tm, j) => {
            const from = (tm.bar - 1) * m, to = j + 1 < marks.length ? (marks[j + 1].bar - 1) * m : fb;
            const ivs = steadyBeats.filter((i) => i.beat >= from && i.beat < to).map((i) => i.interval);
            if (!ivs.length) return { tm, score: 0, bpm: null };
            const bpm = 60 / mean(ivs);
            return { tm, bpm, score: clamp(1 - (Math.abs(Math.log(bpm / tm.bpm)) - 0.08) / 0.25) };
          });
          parts.push({ key: 'tempo', label: 'Tempo changes', weight: 0.3, score: mean(per.map((x) => x.score)), detail: per.map((x) => `${x.tm.label}: ${x.bpm ? Math.round(x.bpm) : '–'} of ${x.tm.bpm}`).join(' · ') });
          const worst = per.slice().sort((a, b) => a.score - b.score)[0];
          if (worst && worst.score < 0.6) tips.push(`In “${worst.tm.label}” the target was ${worst.tm.bpm} BPM; you conducted about ${worst.bpm ? Math.round(worst.bpm) : 'nothing'}. Change tempo clearly at bar ${worst.tm.bar}.`);
        } else {
          const bpm = 60 / mean(iv), target = this.piece.tempo;
          const err = Math.abs(Math.log(bpm / target));
          parts.push({ key: 'tempo', label: 'Tempo', weight: 0.15, score: clamp(1 - (err - 0.1) / 0.3), detail: `You averaged ${Math.round(bpm)} BPM; the marking is ${target} BPM` });
          if (err > 0.2) tips.push(bpm > target ? 'You rushed. Set the tempo with your preparatory beat and keep to it.' : 'You dragged. Keep the beats moving forward.');
        }
      }
      if (this.unruly && this.tempoLog.length >= 3) {
        const target = this.piece.tempo;
        const err = mean(this.tempoLog.map((b) => Math.abs(Math.log(b / target))));
        parts.push({ key: 'control', label: 'Orchestra control', weight: 0.4, score: clamp(1 - (err - 0.05) / 0.25), detail: `The orchestra stayed within ${Math.round(err * 100)}% of ${target} BPM on average` });
        if (err > 0.15) tips.push(this.o.unruly.drift > 0 ? 'The orchestra ran away from you. Give firmer, slightly broader beats to hold it back.' : 'The orchestra sagged. Give lighter, more energetic beats to move it forward.');
      }
      const pat = ic.filter((i) => i.beat > 0 && i.beat <= fb);
      if (pat.length >= 4) {
        const ok = pat.filter((i) => i.dirOk).length / pat.length;
        parts.push({ key: 'pattern', label: 'Pattern', weight: 0.35, score: clamp((ok - 0.5) / 0.45), detail: `${Math.round(ok * 100)}% of beats moved in the right direction` });
        if (ok < 0.7) {
          const missed = {};
          pat.filter((i) => !i.dirOk).forEach((i) => { const b = i.beat % m; missed[b] = (missed[b] || 0) + 1; });
          const worst = Object.entries(missed).sort((a, b) => b[1] - a[1])[0];
          if (worst) tips.push(`Beat ${+worst[0] + 1} most often went the wrong way. ${Patterns.BEAT_HINTS[m][+worst[0]]}`);
        }
      }
      if (this.o.scoreDynamics) {
        const d = this._dynamicsScore(this._barAmplitudes((s) => s.pos == null || s.pos >= fb ? null : Math.floor(s.pos / m)));
        parts.push({ key: 'dynamics', label: 'Dynamics', weight: 0.2, score: d.score, detail: d.detail });
        if (d.score < 0.6) tips.push('Show the dynamics with gesture size: small beats for piano, big beats for forte.');
      }
      if (this.piece && this.piece.rit) {
        const before = ic.filter((i) => i.interval && i.beat > 0 && i.beat < ritBar).map((i) => i.interval);
        const during = ic.filter((i) => i.interval && i.beat >= ritBar && i.beat <= fb).map((i) => i.interval);
        if (before.length && during.length) {
          const ratio = mean(during) / mean(before);
          parts.push({ key: 'rit', label: 'Ritardando', weight: 0.1, score: clamp((ratio - 1) / 0.25), detail: `Beats in the ritardando were ${Math.round((ratio - 1) * 100)}% longer` });
          if (ratio < 1.12) tips.push(`Slow down gradually from bar ${this.piece.rit} (the ritardando).`);
        }
      }
      if (this.fermataBeats.size) {
        const held = this.fermataLog.map((f) => f.held);
        const per = [...this.fermataBeats].filter((b) => b <= lastBeat).map((b) => { const f = this.fermataLog.find((x) => x.beat === b); return f ? clamp((f.held - 0.6) / 1.2) : 0; });
        if (per.length) {
          parts.push({ key: 'holds', label: 'Fermatas', weight: 0.25, score: mean(per), detail: held.length ? `Held for ${held.map((h) => h.toFixed(1) + ' s').join(', ')}` : 'No fermata was held' });
          if (mean(per) < 0.7) tips.push('On each fermata, stop beating and hold your hand still for about 2 seconds before moving on.');
        }
      }
      if (this.piece && this.piece.fermata && completed) {
        const c = this.cutoff;
        const score = !c ? 0 : !c.clean ? 0.2 : c.held >= 1.5 ? 1 : 0.6;
        parts.push({ key: 'cutoff', label: 'Fermata & cut-off', weight: 0.1, score, detail: !c ? 'No cut-off' : c.clean ? `Held for ${c.held.toFixed(1)} s, then cut off` : 'No cut-off: the orchestra ran out of breath' });
        if (c && c.clean && c.held < 1.5) tips.push('Hold the fermata longer (2–4 seconds) before the cut-off.');
        if (c && !c.clean) tips.push('After holding the fermata, give a clear small beat to cut the orchestra off.');
      }
      if (this.cues.length) {
        const val = { ok: 1, late: 0.5, missed: 0, pending: 0 };
        const reached = this.cues.filter((c) => c.beat <= lastBeat + 1 || c.status !== 'pending');
        const sc = reached.length ? mean(reached.map((c) => val[c.status])) : 0;
        parts.push({ key: 'cues', label: 'Cues', weight: 0.5, score: sc, detail: this.cues.map((c) => `${c.label}: ${c.status === 'ok' ? 'on time' : c.status}`).join(' · ') });
        if (sc < 0.8) tips.push('Look ahead: cue each section about a bar before it enters by lifting your free hand quickly to shoulder height.');
      }
      parts.push(...this._freeParts(tips));
      if (!completed) tips.push(this.unruly ? 'Stay with it to the end.' : 'Keep beating until the end. The orchestra only moves on when you give the next beat.');
      return { mode: 'lead', parts, tips };
    }
  }

  window.Podium = window.Podium || {};
  window.Podium.Session = Session;
  window.Podium.IctusDetector = IctusDetector;
})();
