/* A small synthesized orchestra built on the browser's Web Audio API.
   No samples, no downloads: every instrument is generated from oscillators
   and noise, and the concert-hall reverb is a generated impulse response. */
(function () {
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  class Orchestra {
    constructor() {
      const ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      this.ac = ac;
      this.out = ac.createGain(); this.out.gain.value = 0.9;
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2;
      this.out.connect(comp); comp.connect(ac.destination);

      // Dynamics (the conductor's control) feeds both dry and reverb paths.
      this.dyn = ac.createGain(); this.dyn.gain.value = 0.7;
      this.dry = ac.createGain(); this.dry.gain.value = 0.8;
      this.verb = ac.createConvolver(); this.verb.buffer = this._impulse(2.6);
      this.wet = ac.createGain(); this.wet.gain.value = 0.35;
      this.dyn.connect(this.dry); this.dry.connect(this.out);
      this.dyn.connect(this.verb); this.verb.connect(this.wet); this.wet.connect(this.out);

      // Metronome bypasses dynamics so it stays audible.
      this.clickBus = ac.createGain(); this.clickBus.gain.value = 0.5; this.clickBus.connect(this.out);
      this.noise = this._noiseBuffer();
      this.held = [];
      this.onNote = null; // (voice, time, seconds) for the on-screen orchestra lights
    }

    get now() { return this.ac.currentTime; }
    get outputLatency() { return (this.ac.outputLatency || 0) + (this.ac.baseLatency || 0); }
    resume() { return this.ac.resume(); }

    setDynamic(level, time, smooth = 0.12) { // level 0..1
      const g = 0.15 + 0.85 * Math.max(0, Math.min(1, level));
      this.dyn.gain.setTargetAtTime(g, time ?? this.now, smooth);
    }
    setClickVolume(v) { this.clickBus.gain.value = v; }

    _impulse(seconds) {
      const ac = this.ac, len = Math.floor(ac.sampleRate * seconds);
      const buf = ac.createBuffer(2, len, ac.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = buf.getChannelData(c);
        for (let i = 0; i < len; i++) {
          const t = i / len;
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (i < 200 ? i / 200 : 1);
        }
      }
      return buf;
    }
    _noiseBuffer() {
      const ac = this.ac, buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      return buf;
    }

    // Envelope helper: returns gain node, and schedules attack/hold/release.
    _env(t, attack, peak, dur, release, sustainFrac = 0.85) {
      const g = this.ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + attack);
      if (dur != null) {
        g.gain.setTargetAtTime(peak * sustainFrac, t + attack, 0.2);
        const end = t + Math.max(dur, attack + 0.01);
        g.gain.setTargetAtTime(0.0001, end, release / 3);
      }
      return g;
    }

    /* Play one note. dur in seconds; dur === null holds the note until
       releaseHeld() is called (used for the final fermata). */
    play(voice, midi, t, dur, vel = 0.8) {
      const ac = this.ac, f = mtof(midi), hold = dur == null;
      const stopAt = hold ? null : t + dur + 1.5;
      const nodes = [];
      const osc = (type, freq, detune = 0) => {
        const o = ac.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = detune;
        o.start(t); if (stopAt) o.stop(stopAt); nodes.push(o); return o;
      };
      let env, dest = this.dyn;

      switch (voice) {
        case 'violin': {
          env = this._env(t, 0.06, 0.13 * vel, dur, 0.35);
          const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; lp.Q.value = 0.5;
          const vib = osc('sine', 5.6), vibG = ac.createGain();
          vibG.gain.setValueAtTime(0, t); vibG.gain.linearRampToValueAtTime(f * 0.006, t + 0.35);
          vib.connect(vibG);
          for (const d of [-7, 6]) { const o = osc('sawtooth', f, d); vibG.connect(o.frequency); o.connect(lp); }
          const fl = osc('triangle', f); const flg = ac.createGain(); flg.gain.value = 0.6; fl.connect(flg); flg.connect(lp);
          lp.connect(env); break;
        }
        case 'oboe': {
          env = this._env(t, 0.08, 0.1 * vel, dur, 0.4, 0.95);
          const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 0.9;
          const vib = osc('sine', 5), vibG = ac.createGain(); vibG.gain.value = f * 0.004; vib.connect(vibG);
          for (const d of [-3, 3]) { const o = osc('square', f, d); vibG.connect(o.frequency); o.connect(bp); }
          bp.connect(env); break;
        }
        case 'flute': {
          env = this._env(t, 0.05, 0.12 * vel, dur, 0.3, 0.9);
          const vib = osc('sine', 5.2), vibG = ac.createGain();
          vibG.gain.setValueAtTime(0, t); vibG.gain.linearRampToValueAtTime(f * 0.005, t + 0.3); vib.connect(vibG);
          const o = osc('sine', f); vibG.connect(o.frequency); o.connect(env);
          const o2 = osc('triangle', f * 2); const g2 = ac.createGain(); g2.gain.value = 0.18; o2.connect(g2); g2.connect(env);
          const n = ac.createBufferSource(); n.buffer = this.noise; n.loop = true; n.start(t); if (stopAt) n.stop(stopAt); nodes.push(n);
          const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 2; bp.Q.value = 3;
          const ng = ac.createGain(); ng.gain.value = 0.05; n.connect(bp); bp.connect(ng); ng.connect(env);
          break;
        }
        case 'horn': {
          env = this._env(t, 0.09, 0.12 * vel, dur, 0.4);
          const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.2;
          lp.frequency.setValueAtTime(500, t); lp.frequency.linearRampToValueAtTime(1400 + 900 * vel, t + 0.12);
          const vib = osc('sine', 4.8), vibG = ac.createGain(); vibG.gain.value = f * 0.003; vib.connect(vibG);
          for (const d of [-4, 4]) { const o = osc('sawtooth', f, d); vibG.connect(o.frequency); o.connect(lp); }
          lp.connect(env); break;
        }
        case 'strings': {
          env = this._env(t, 0.25, 0.07 * vel, dur, 0.6, 0.95);
          const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1700;
          for (const d of [-10, 0, 9]) osc('sawtooth', f, d).connect(lp);
          lp.connect(env); break;
        }
        case 'bass': {
          env = this._env(t, 0.04, 0.16 * vel, dur, 0.3, 0.7);
          const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 650;
          osc('sawtooth', f, -5).connect(lp); osc('sawtooth', f, 5).connect(lp);
          lp.connect(env); break;
        }
        case 'pizz': {
          env = ac.createGain();
          env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.1 * vel, t + 0.005);
          env.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
          const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(2500, t); lp.frequency.exponentialRampToValueAtTime(400, t + 0.3);
          osc('triangle', f).connect(lp); osc('sawtooth', f, 3).connect(lp);
          lp.connect(env); break;
        }
        case 'timp': {
          env = ac.createGain();
          env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.5 * vel, t + 0.008);
          env.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
          const o = osc('sine', f * 1.08); o.frequency.exponentialRampToValueAtTime(f, t + 0.1);
          o.connect(env);
          const n = ac.createBufferSource(); n.buffer = this.noise; n.start(t); n.stop(t + 0.2); nodes.push(n);
          const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 180; bp.Q.value = 1.5;
          const ng = ac.createGain(); ng.gain.setValueAtTime(0.4 * vel, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
          n.connect(bp); bp.connect(ng); ng.connect(this.dyn);
          break;
        }
        case 'click': {
          dest = this.clickBus;
          env = ac.createGain();
          env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.6 * vel, t + 0.002);
          env.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
          osc('sine', f).connect(env);
          break;
        }
        default: return null;
      }
      env.connect(dest);
      if (this.onNote && voice !== 'click') this.onNote(voice, t, hold ? 4 : dur);
      if (hold) {
        const h = { env, nodes };
        this.held.push(h);
        return h;
      }
      return null;
    }

    releaseHeld(t = this.now, time = 0.35) {
      for (const h of this.held) {
        h.env.gain.cancelScheduledValues(t);
        h.env.gain.setTargetAtTime(0.0001, t, time / 3);
        for (const n of h.nodes) try { n.stop(t + time * 3); } catch (e) { /* already stopped */ }
      }
      this.held = [];
    }

    /* The orchestra tuning up: the oboe gives the A, then everyone joins with
       open strings, long notes and little warm-up runs. Returns {stop(fade)}. */
    tuning() {
      const ac = this.ac, bus = ac.createGain();
      bus.gain.value = 0.0001; bus.gain.setTargetAtTime(1, ac.currentTime, 0.3);
      bus.connect(this.out);
      const saveDyn = this.dyn;
      const t0 = ac.currentTime + 0.1;
      const playTo = (voice, midi, t, dur, vel, glide) => {
        // route through a temporary dyn so the conductor volume does not apply
        this.dyn = bus; const r = this.play(voice, midi, t, dur, vel); this.dyn = saveDyn; return r;
      };
      playTo('oboe', 69, t0, 3.2, 0.9);
      const open = [43, 50, 57, 64, 69, 57, 45, 38]; // G3 D4 A4 E5 A5 ...
      const runs = [62, 64, 66, 67, 69, 71, 73, 74];
      const voices = ['violin', 'strings', 'flute', 'horn', 'bass', 'violin', 'flute'];
      let next = t0 + 1.4, alive = true;
      const timer = setInterval(() => {
        if (!alive) return;
        const horizon = ac.currentTime + 0.3;
        while (next < horizon) {
          const r = Math.random();
          if (r < 0.55) {
            const v = voices[Math.floor(Math.random() * voices.length)];
            const note = open[Math.floor(Math.random() * open.length)] + (v === 'bass' ? -12 : 0);
            playTo(v, note, next, 0.6 + Math.random() * 1.8, 0.35 + Math.random() * 0.35);
          } else if (r < 0.85) {
            const start = Math.floor(Math.random() * 4), dir = Math.random() < 0.5 ? 1 : -1, v = Math.random() < 0.5 ? 'flute' : 'violin';
            for (let k = 0; k < 5; k++) playTo(v, runs[Math.max(0, Math.min(runs.length - 1, start + k * dir + (dir < 0 ? 4 : 0)))] + 12, next + k * 0.09, 0.08, 0.3);
          } else {
            playTo('timp', 38 + (Math.random() < 0.5 ? 0 : 7), next, 0.5, 0.25);
          }
          next += 0.12 + Math.random() * 0.35;
        }
      }, 80);
      return {
        stop: (fade = 0.6) => {
          alive = false; clearInterval(timer);
          bus.gain.cancelScheduledValues(ac.currentTime);
          bus.gain.setTargetAtTime(0.0001, ac.currentTime, fade / 3);
          setTimeout(() => bus.disconnect(), fade * 4000);
        },
      };
    }

    // A short full-orchestra chord (D major) with a timpani roll.
    fanfare(t = this.now + 0.05) {
      this.dyn.gain.cancelScheduledValues(t); this.dyn.gain.setValueAtTime(0.9, t);
      for (const m of [50, 54, 57, 62]) this.play('horn', m, t + 0.02, 1.3, 0.9);
      for (const m of [62, 66, 69, 74]) this.play('strings', m, t, 1.6, 1);
      this.play('violin', 74, t, 1.5, 0.8);
      this.play('bass', 38, t, 1.6, 1);
      for (let k = 0; k < 10; k++) this.play('timp', 38, t + k * 0.06, 0.3, 0.3 + k * 0.05);
    }

    // Brass stab for each star on the results card (rising).
    starHit(i, t = this.now) {
      const base = [57, 59, 62][i] || 62;
      for (const m of [base - 12, base - 5, base]) this.play('horn', m, t, 0.45, 0.9);
      this.play('timp', 38 + (i === 2 ? 7 : 0), t, 0.5, 0.7);
    }

    /* Applause: many clappers, each clapping at their own rate.
       intensity 0..1 controls how many people and how long. */
    applause(intensity = 0.5, seconds = 3.5) {
      const ac = this.ac, t0 = ac.currentTime + 0.05;
      const bus = ac.createGain(); bus.connect(this.out);
      bus.gain.setValueAtTime(0.0001, t0); bus.gain.linearRampToValueAtTime(0.7, t0 + 0.4);
      bus.gain.setTargetAtTime(0.0001, t0 + seconds - 1.2, 0.45);
      const people = Math.round(6 + 44 * intensity);
      for (let p = 0; p < people; p++) {
        const rate = 3.2 + Math.random() * 2.2, f = 900 + Math.random() * 1800, start = t0 + Math.random() * 0.6;
        for (let t = start; t < t0 + seconds; t += 1 / rate * (0.9 + Math.random() * 0.2)) {
          const n = ac.createBufferSource(); n.buffer = this.noise;
          const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 1.2;
          const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12 + Math.random() * 0.1, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
          n.connect(bp); bp.connect(g); g.connect(bus);
          n.start(t, Math.random() * 0.9, 0.04);
        }
      }
      setTimeout(() => bus.disconnect(), (seconds + 2) * 1000);
    }

    // Silence everything quickly (used when leaving a lesson).
    panic() {
      const t = this.now;
      this.releaseHeld(t, 0.1);
      this.dyn.gain.cancelScheduledValues(t);
      this.dyn.gain.setTargetAtTime(0, t, 0.05);
      const restore = () => this.dyn.gain.setTargetAtTime(0.7, this.now, 0.05);
      setTimeout(restore, 400);
    }
  }

  window.Podium = window.Podium || {};
  window.Podium.Orchestra = Orchestra;
})();
