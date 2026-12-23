import { readFileSync } from 'node:fs';
import { LipMotion, quantile, calibrate } from '../public/js/lipmath.js';
const L = readFileSync(process.argv[2], 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((m) => m.lm);
const M = new LipMotion(); const t0 = L[0].lm[0].ts; const seg = [[], [], [], []]; let line = '';
for (const m of L) for (const s of m.lm) { const v = M.push(s.ts, s.p); const t = (s.ts - t0) / 1000; const k = Math.floor(t / 5); const f = t - k * 5; if (f > 0.5 && f < 4.7 && seg[k]) seg[k].push(v); }
seg.forEach((a, i) => console.log(i % 2 ? 'TALK ' : 'STILL', a.length, [0.05, 0.25, 0.5, 0.75, 0.9, 0.98].map((q) => quantile(a, q).toFixed(3)).join(' ')));
for (const s of [0, 0.5, 1]) { const c = calibrate(seg[0], seg[1], s); console.log('strict', s, c, 'false slips on unseen still', (seg[2].filter((v) => v > c.threshold).length / seg[2].length).toFixed(3), 'caught on unseen talk', (seg[3].filter((v) => v > c.threshold).length / seg[3].length).toFixed(3)); }
