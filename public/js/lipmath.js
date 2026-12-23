// Lip motion from Presage face landmarks. Pure maths, no DOM: unit-tested.
//
// The question is "did the LIPS move?", not "did the head move?". Every lip
// point is expressed in a frame fixed to the skull (eyes + nose bridge), so
// nodding, swaying or leaning in cancels out. Smiles are slow and handled
// separately by the EXPRESSIONS signal, so slow drift is ignored here.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const len = (a) => Math.hypot(a[0], a[1]);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Lip shape in skull coordinates, or null when the mesh is unusable. */
export function lipShape(p) {
  if (!p || !p[33] || !p[263] || !p[13] || !p[14] || !p[2]) return null;
  const r = mid(p[33], p[133]); const l = mid(p[263], p[362]);
  const eye = mid(r, l);
  const ax = sub(l, r); const w = len(ax);
  if (w < 6) return null;
  const x = [ax[0] / w, ax[1] / w]; const y = [-x[1], x[0]];
  // Vertical scale from the rigid eye-to-nose-base length copes with nodding.
  const nose = sub(p[2], eye); const h = Math.abs(nose[0] * y[0] + nose[1] * y[1]);
  if (h < 4) return null;
  const v = (i) => { const d = sub(p[i], p[2]); return (d[0] * y[0] + d[1] * y[1]) / h; };
  const u = (i) => { const d = sub(p[i], p[2]); return (d[0] * x[0] + d[1] * x[1]) / w; };
  return {
    gap: v(14) - v(13),          // mouth opening
    upper: v(0),                 // upper lip height
    lower: v(17),                // lower lip height: B, P and M live here
    width: u(291) - u(61),       // stretch / pucker
    scale: w,
  };
}

const KEYS = [['gap', 1], ['upper', 0.7], ['lower', 1], ['width', 0.8]];

/** Streaming lip-motion energy: spread of the lip shape over a short window. */
export class LipMotion {
  constructor(windowMs = 260) { this.windowMs = windowMs; this.buf = []; this.value = 0; this.ema = null; }
  reset() { this.buf.length = 0; this.value = 0; this.ema = null; }
  push(ts, points) {
    const s = lipShape(points);
    if (!s) return null;
    // Landmarks arrive as whole pixels: a light smoother removes the 1px dither.
    if (!this.ema || ts - this.buf.at(-1)?.ts > 400) { this.ema = { ...s }; this.buf.length = 0; }
    for (const k in s) this.ema[k] += (s[k] - this.ema[k]) * 0.6;
    this.buf.push({ ts, ...this.ema });
    // On a slow machine keep enough samples to judge, up to half a second back.
    while (this.buf.length && ts - this.buf[0].ts > (this.buf.length > 5 ? this.windowMs : 520)) this.buf.shift();
    if (this.buf.length < 3) return this.value;
    let e = 0;
    for (const [k, wt] of KEYS) {
      let lo = Infinity; let hi = -Infinity;
      for (const b of this.buf) { if (b[k] < lo) lo = b[k]; if (b[k] > hi) hi = b[k]; }
      e += ((hi - lo) * wt) ** 2;
    }
    this.value = Math.sqrt(e);
    return this.value;
  }
}

export const quantile = (arr, q) => {
  if (!arr.length) return 0;
  const a = [...arr].sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.max(0, Math.round(q * (a.length - 1))))];
};

/** Above this the player was moving, not resting: ask again, don't learn from it. */
export const MAX_FLOOR = 0.09;
export const wasStill = (samples) => samples.length > 5 && quantile(samples, 0.85) < MAX_FLOOR;

/**
 * Personal threshold between "still" and "talking" from the dressing-room
 * samples. Returns { floor, talk, threshold, clear }.
 */
export function calibrate(still, talking, strictness = 0.5) {
  const floor = Math.min(MAX_FLOOR, Math.max(0.02, quantile(still, 0.9)));
  const talk = Math.max(floor * 1.6, quantile(talking, 0.6), 0.12);
  // Geometric blend: 0 = forgiving (near talking), 1 = strict (near stillness).
  const k = 0.62 - 0.34 * strictness;
  const threshold = Math.min(0.2, Math.max(floor * 1.25, floor * (talk / floor) ** k));
  return { floor, talk, threshold, clear: quantile(talking, 0.6) > floor * 1.8 };
}
