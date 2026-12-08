/* Beat patterns, as the conductor sees themself in a mirror.
   Units: x to the right, y downward, roughly in shoulder widths.
   Each pattern lists its ictus points (where each beat "lands") and the
   height of the rebound after each beat. Written for the RIGHT hand;
   left-handed conductors get the mirror image (see `hand`). */
(function () {
  const P = {
    1: { ictus: [[0, 1]], rebound: [0.9] },
    2: { ictus: [[0, 1], [0.4, 0.82]], rebound: [0.45, 1.05] },
    3: { ictus: [[0, 1], [0.75, 0.85], [0.3, 0.62]], rebound: [0.4, 0.35, 0.95] },
    4: { ictus: [[0, 1], [-0.65, 0.85], [0.75, 0.85], [0.2, 0.62]], rebound: [0.4, 0.3, 0.35, 0.95] },
  };

  const smooth = (s) => s * s * (3 - 2 * s);

  // Position of the baton at `phase` beats into the bar (0 <= phase < meter).
  function point(meter, phase, hand) {
    const p = P[meter];
    const n = p.ictus.length;
    phase = ((phase % n) + n) % n;
    const i = Math.floor(phase), s = phase - i;
    const a = p.ictus[i], b = p.ictus[(i + 1) % n];
    const x = a[0] + (b[0] - a[0]) * smooth(s);
    // leave the ictus quickly, fall into the next one accelerating
    const y = a[1] + (b[1] - a[1]) * s - p.rebound[i] * Math.sin(Math.PI * Math.pow(s, 0.8));
    return [hand === 'left' ? -x : x, y];
  }

  // Path for drawing: array of [x,y] samples over one bar.
  function path(meter, hand, samplesPerBeat = 40) {
    const out = [];
    for (let k = 0; k <= meter * samplesPerBeat; k++) out.push(point(meter, k / samplesPerBeat, hand));
    return out;
  }

  function bbox(pts) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }

  // Direction the hand should travel INTO beat `b` (0-based) of the bar.
  // Returns -1 (towards your left), +1 (towards your right) or 0 (mostly vertical).
  function expectedDirection(meter, b, hand) {
    const p = P[meter];
    const n = p.ictus.length;
    const dx = p.ictus[b][0] - p.ictus[(b - 1 + n) % n][0];
    if (Math.abs(dx) < 0.3 || b === 0) return 0;
    const s = Math.sign(dx);
    return hand === 'left' ? -s : s;
  }

  const DIRECTION_WORDS = { '-1': 'to your left', '1': 'to your right', '0': 'straight down' };

  // Plain-language description of each beat, used in lesson text and hints.
  const BEAT_HINTS = {
    1: ['Drop straight down and bounce back up to the same height.'],
    2: ['Beat 1 falls straight down.', 'Beat 2 is a small bounce slightly outward, then lift for the next downbeat.'],
    3: ['Beat 1 falls straight down.', 'Beat 2 travels outward, away from your body.', 'Beat 3 lifts up and back toward the top.'],
    4: ['Beat 1 falls straight down.', 'Beat 2 crosses inward, in front of your body.', 'Beat 3 sweeps outward, the widest beat.', 'Beat 4 lifts up, ready for the next downbeat.'],
  };

  window.Podium = window.Podium || {};
  // Where the pattern sits relative to your body (body units, right hand):
  // to the right of your shoulders, from shoulder height down to the waist.
  const ORIGIN = [0.75, 0.15];
  window.Podium.Patterns = { ORIGIN, point, path, bbox, expectedDirection, DIRECTION_WORDS, BEAT_HINTS, RAW: P };
})();
