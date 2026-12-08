/* The repertoire. All compositions are in the public domain; melodies are
   written out here and the accompaniment is arranged automatically from the
   chord symbols, so no recordings or sample libraries are needed.

   Melody tokens: NOTE+OCTAVE:BEATS (e.g. "F#4:1.5" or "E5:1/3"), "r:1" for a rest.
   Chords: one string per bar; space-separated chords split the bar evenly.
   Optional markings used by the advanced modes:
     cues:       [{bar, part, label}]  a section stays silent until you cue it
     fermatas:   [beat, ...]           mid-piece holds (lead mode)
     tempoMarks: [{bar, bpm, label}]   tempo changes you must show
     hairpins:   [{from, to, a, b, label}] dynamic curves for the free hand
     doublings:  [{fromBar, voice, part, shift}] extra copies of the melody */
(function () {
  const PIECES = [
    {
      id: 'mozart', title: 'Variations on “Ah vous dirai-je, maman”', short: 'Ah vous dirai-je',
      composer: 'W. A. Mozart', year: '1781', meter: 2, tempo: 92, transpose: 12,
      melody: 'C4 C4 G4 G4 A4 A4 G4:2 F4 F4 E4 E4 D4 D4 C4:2 G4 G4 F4 F4 E4 E4 D4:2 G4 G4 F4 F4 E4 E4 D4:2 C4 C4 G4 G4 A4 A4 G4:2 F4 F4 E4 E4 D4 D4 C4:2',
      chords: ['C','C','F','C','F','C','G','C', 'C','F','C','G','C','F','C','G', 'C','C','F','C','F','C','G','C'],
      dynamics: { 1: 'p', 9: 'mf', 17: 'f' },
      note: 'A simple theme in 2, good for learning a clean downbeat and a light second beat.',
    },
    {
      id: 'minuet', title: 'Minuet in G', short: 'Minuet in G',
      composer: 'Christian Petzold', year: 'c. 1725', meter: 3, tempo: 100, transpose: 0,
      melody: 'D5 G4:.5 A4:.5 B4:.5 C5:.5 D5 G4 G4 E5 C5:.5 D5:.5 E5:.5 F#5:.5 G5 G4 G4 C5 D5:.5 C5:.5 B4:.5 A4:.5 B4 C5:.5 B4:.5 A4:.5 G4:.5 F#4 G4:.5 A4:.5 B4:.5 G4:.5 A4:3 ' +
              'D5 G4:.5 A4:.5 B4:.5 C5:.5 D5 G4 G4 E5 C5:.5 D5:.5 E5:.5 F#5:.5 G5 G4 G4 C5 D5:.5 C5:.5 B4:.5 A4:.5 B4 C5:.5 B4:.5 A4:.5 G4:.5 A4 B4:.5 A4:.5 G4:.5 F#4:.5 G4:3',
      chords: ['G','G','C','G','Am','G','D','D', 'G','G','C','G','Am','G','D','G'],
      dynamics: { 1: 'mf', 9: 'p', 13: 'f' },
      note: 'A dance in 3, long attributed to J. S. Bach. Keep beat 2 travelling outward.',
    },
    {
      id: 'ode', title: 'Ode to Joy (Symphony No. 9)', short: 'Ode to Joy',
      composer: 'Ludwig van Beethoven', year: '1824', meter: 4, tempo: 96, transpose: 12,
      melody: 'F#4 F#4 G4 A4 A4 G4 F#4 E4 D4 D4 E4 F#4 F#4:1.5 E4:.5 E4:2 ' +
              'F#4 F#4 G4 A4 A4 G4 F#4 E4 D4 D4 E4 F#4 E4:1.5 D4:.5 D4:2 ' +
              'E4 E4 F#4 D4 E4 F#4:.5 G4:.5 F#4 D4 E4 F#4:.5 G4:.5 F#4 E4 D4 E4 A3:2 ' +
              'F#4 F#4 G4 A4 A4 G4 F#4 E4 D4 D4 E4 F#4 E4:1.5 D4:.5 D4:2',
      chords: ['D','D A','D','D A', 'D','D A','D','A D', 'A D','A D','A','D A', 'D','D A','D','A D'],
      dynamics: { 1: 'p', 5: 'mf', 9: 'p', 13: 'f' },
      note: 'The great tune in 4. Soft at first, growing to a full forte.',
    },
    {
      id: 'greensleeves', title: 'Greensleeves', short: 'Greensleeves',
      composer: 'Traditional English', year: '16th century', meter: 2, compound: true, tempo: 50, transpose: 0,
      melody: 'C5:2/3 D5:1/3 E5:1/2 F5:1/6 E5:1/3 D5:2/3 B4:1/3 G4:1/2 A4:1/6 B4:1/3 C5:2/3 A4:1/3 A4:1/2 G#4:1/6 A4:1/3 B4:2/3 G#4:1/3 E4:2/3 A4:1/3 ' +
              'C5:2/3 D5:1/3 E5:1/2 F5:1/6 E5:1/3 D5:2/3 B4:1/3 G4:1/2 A4:1/6 B4:1/3 C5:1/2 B4:1/6 A4:1/3 G#4:1/2 F#4:1/6 G#4:1/3 A4:2 ' +
              'G5:1 G5:1/2 F#5:1/6 E5:1/3 D5:2/3 B4:1/3 G4:1/2 A4:1/6 B4:1/3 C5:2/3 A4:1/3 A4:1/2 G#4:1/6 A4:1/3 B4:2/3 G#4:1/3 E4:1 ' +
              'G5:1 G5:1/2 F#5:1/6 E5:1/3 D5:2/3 B4:1/3 G4:1/2 A4:1/6 B4:1/3 C5:1/2 B4:1/6 A4:1/3 G#4:1/2 F#4:1/6 G#4:1/3 A4:2',
      chords: ['Am','G','Am','E','Am','G','Am E','Am', 'C','G','Am','E','C','G','Am E','Am'],
      dynamics: { 1: 'p', 9: 'mf', 13: 'p' },
      melodyVoice: 'flute',
      note: 'In 6/8, conducted in 2: each beat is a dotted quarter split into three. Keep it lilting.',
    },
    {
      id: 'canon', title: 'Canon in D', short: 'Canon in D',
      composer: 'Johann Pachelbel', year: 'c. 1690', meter: 4, tempo: 60, transpose: 0,
      melody: 'F#5:2 E5:2 D5:2 C#5:2 B4:2 A4:2 B4:2 C#5:2 ' +
              'D5:2 C#5:2 B4:2 A4:2 G4:2 F#4:2 G4:2 E4:2 ' +
              'D5 F#5 A5 G5 F#5 D5 F#5 E5 D5 B4 D5 A5 G5 B5 A5 G5 F#5:4',
      chords: ['D A','Bm F#m','G D','G A', 'D A','Bm F#m','G D','G A', 'D A','Bm F#m','G D','G A', 'D'],
      dynamics: { 1: 'p', 5: 'mp', 9: 'mf' },
      note: 'Slow and smooth in 4 over the famous repeating bass. Keep your beats connected.',
    },
    {
      id: 'largo', title: 'Largo (Symphony “From the New World”)', short: 'New World Largo',
      composer: 'Antonín Dvořák', year: '1893', meter: 4, tempo: 58, transpose: 12,
      melody: 'E4:1.5 G4:.5 G4:2 E4:1.5 D4:.5 C4:2 D4 E4 G4 E4 D4:4 E4:1.5 G4:.5 G4:2 E4:1.5 D4:.5 C4:2 D4 E4 D4:1.5 C4:.5 C4:4',
      chords: ['C','C','G C','G','C','F C','G','C'],
      dynamics: { 1: 'p', 5: 'mp', 7: 'p' },
      rit: 7, fermata: true, melodyVoice: 'horn',
      note: 'Slow and singing. Slow down in bar 7, hold the last chord, then cut the orchestra off.',
    },
  ];

  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function noteToMidi(s) {
    const m = /^([A-G])([#b]?)(-?\d)$/.exec(s);
    if (!m) throw new Error('bad note ' + s);
    return 12 * (+m[3] + 1) + NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  }
  const parseDur = (d) => { if (!d) return 1; if (d.includes('/')) { const [a, b] = d.split('/'); return +a / +b; } return parseFloat(d); };

  const QUAL = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], dim: [0, 3, 6] };
  function parseChord(sym) {
    const m = /^([A-G][#b]?)(m|7|dim)?$/.exec(sym);
    const root = (NOTE[m[1][0]] + (m[1][1] === '#' ? 1 : m[1][1] === 'b' ? -1 : 0) + 12) % 12;
    return { root, tones: QUAL[m[2] || ''].map((i) => (root + i) % 12) };
  }
  const place = (pc, low) => low + ((pc - low) % 12 + 12) % 12;

  const MARK_GAIN = { pp: 0.35, p: 0.5, mp: 0.62, mf: 0.75, f: 0.92, ff: 1.0 };
  // Expected gesture height for each marking, relative scale only.
  const MARK_SIZE = { pp: 0.55, p: 0.7, mp: 0.85, mf: 1.0, f: 1.35, ff: 1.6 };

  function dynamicAt(piece, bar) { // bar is 1-based
    let mark = 'mf';
    for (const b of Object.keys(piece.dynamics || {}).map(Number).sort((a, b) => a - b)) if (b <= bar) mark = piece.dynamics[b];
    return mark;
  }
  function tempoMarkAt(piece, bar) {
    let mk = null;
    for (const t of piece.tempoMarks || []) if (t.bar <= bar) mk = t;
    return mk;
  }
  // Target level (0..1) and label of the hairpin at a (fractional, 1-based) bar.
  function hairpinAt(piece, bar) {
    for (const h of piece.hairpins || []) if (bar >= h.from && bar < h.to) return { level: h.a + (h.b - h.a) * (bar - h.from) / (h.to - h.from), label: h.label };
    return null;
  }

  /* Arrange a piece into timed events: {beat, dur, voice, midi, vel, part, final}.
     beat 0 is the first downbeat. */
  function arrange(piece) {
    const ev = [];
    const m = piece.meter;
    let beat = 0;
    for (const tok of piece.melody.trim().split(/\s+/)) {
      const [n, d] = tok.split(':');
      const dur = parseDur(d);
      if (n !== 'r') ev.push({ beat, dur, voice: piece.melodyVoice || 'violin', midi: noteToMidi(n) + (piece.transpose || 0), vel: 0.9, part: 'melody' });
      beat += dur;
    }
    const mel = ev.slice();
    const lastMel = mel[mel.length - 1];
    lastMel.final = true;
    const finalBeat = lastMel.beat;
    const bars = piece.chords.length;
    const total = bars * m;
    if (Math.abs(beat - total) > 1e-6) console.warn(piece.id, 'melody beats', beat, 'vs', total);

    for (const d of piece.doublings || []) {
      for (const e of mel) if (e.beat >= (d.fromBar - 1) * m) ev.push({ ...e, voice: d.voice, part: d.part, midi: e.midi + (d.shift || 0), vel: 0.8 });
    }

    piece.chords.forEach((barStr, bi) => {
      const syms = barStr.split(' ');
      const span = m / syms.length;
      syms.forEach((sym, si) => {
        const c = parseChord(sym);
        const start = bi * m + si * span;
        const bass = place(c.root, 40);
        const pad = c.tones.slice(0, 3).map((pc) => place(pc, 55));
        if (start >= finalBeat - 1e-9) {
          ev.push({ beat: start, dur: span, voice: 'bass', midi: bass, vel: 0.9, part: 'bass', final: true });
          ev.push({ beat: start, dur: span, voice: 'bass', midi: bass - 12, vel: 0.6, part: 'bass', final: true });
          pad.forEach((p) => ev.push({ beat: start, dur: span, voice: 'strings', midi: p, vel: 0.7, part: 'pad', final: true }));
          ev.push({ beat: start, dur: 1, voice: 'timp', midi: place(c.root, 38), vel: 0.9, part: 'perc', final: true });
          return;
        }
        pad.forEach((p) => ev.push({ beat: start, dur: span, voice: 'strings', midi: p, vel: 0.55, part: 'pad' }));
        if (m === 3) {
          ev.push({ beat: start, dur: 1, voice: 'bass', midi: bass, vel: 0.9, part: 'bass' });
          for (let k = 1; k < 3; k++) pad.forEach((p) => ev.push({ beat: start + k, dur: 0.45, voice: 'pizz', midi: p + 12, vel: 0.5, part: 'rhythm' }));
        } else if (m === 2) {
          const offs = piece.compound ? [2 / 3, 5 / 3] : [0.5, 1.5];
          if (span >= 2) {
            ev.push({ beat: start, dur: 0.9, voice: 'bass', midi: bass, vel: 0.9, part: 'bass' });
            ev.push({ beat: start + 1, dur: 0.9, voice: 'bass', midi: place((c.root + 7) % 12, 40), vel: 0.75, part: 'bass' });
            for (const off of offs) pad.forEach((p) => ev.push({ beat: start + off, dur: 0.3, voice: 'pizz', midi: p + 12, vel: 0.45, part: 'rhythm' }));
          } else {
            ev.push({ beat: start, dur: 0.9, voice: 'bass', midi: bass, vel: 0.85, part: 'bass' });
            pad.forEach((p) => ev.push({ beat: start + offs[0], dur: 0.3, voice: 'pizz', midi: p + 12, vel: 0.45, part: 'rhythm' }));
          }
        } else {
          for (let k = 0; k < span; k += 2) {
            ev.push({ beat: start + k, dur: Math.min(2, span - k) * 0.95, voice: 'bass', midi: k ? place((c.root + 7) % 12, 40) : bass, vel: 0.85, part: 'bass' });
          }
          for (let k = 1; k < span; k += 2) pad.forEach((p) => ev.push({ beat: start + k, dur: 0.4, voice: 'pizz', midi: p + 12, vel: 0.4, part: 'rhythm' }));
        }
      });
      if (bi * m < finalBeat && bi % 2 === 0) {
        const c = parseChord(syms[0]);
        ev.push({ beat: bi * m, dur: 1, voice: 'timp', midi: place(c.root, 38), vel: 0.6, part: 'perc' });
        ev.push({ beat: bi * m, dur: m * 0.9, voice: 'horn', midi: place(c.tones[1], 52), vel: 0.45, part: 'horn' });
      }
    });

    ev.sort((a, b) => a.beat - b.beat);
    return { events: ev, bars, totalBeats: total, finalBeat };
  }

  function drill(meter, bars) {
    const ev = [];
    for (let b = 0; b < bars * meter; b++) ev.push({ beat: b, dur: 0.1, voice: 'click', midi: b % meter === 0 ? 96 : 89, vel: b % meter === 0 ? 1 : 0.7, part: 'click' });
    return { events: ev, bars, totalBeats: bars * meter, finalBeat: bars * meter };
  }

  // A copy of a piece with some fields replaced (used for challenge versions).
  function variant(id, over) { const base = PIECES.find((p) => p.id === id); return Object.assign({}, base, over, { baseId: id }); }

  function randomDynamics(piece, seed) {
    let s = seed || Math.floor(Math.random() * 1e9);
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const marks = ['p', 'f', 'mp', 'ff', 'pp', 'mf'];
    const dyn = {}; let last = '';
    for (let b = 1; b < piece.chords.length; b += 2) { let m; do m = marks[Math.floor(rnd() * marks.length)]; while (m === last); dyn[b] = last = m; }
    return dyn;
  }

  window.Podium = window.Podium || {};
  window.Podium.Music = { PIECES, arrange, drill, variant, randomDynamics, dynamicAt, tempoMarkAt, hairpinAt, MARK_GAIN, MARK_SIZE, byId: (id) => PIECES.find((p) => p.id === id) };
})();
