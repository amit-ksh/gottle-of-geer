import test from 'node:test';
import assert from 'node:assert/strict';
import { LineRun, Show, review } from '../public/js/referee.js';
import { ROUTINES, parseLine, plain } from '../public/js/script.js';
import { LipMotion, lipShape, calibrate, wasStill } from '../public/js/lipmath.js';

const run = (line, sig, secs = 6, dt = 1 / 60) => {
  const r = new LineRun(line); const ev = [];
  for (let t = 0; t < secs && !r.done; t += dt) ev.push(...r.feed(dt, sig(t, r)));
  return { r, ev, n: (type) => ev.filter((e) => e.type === type).length };
};
const beer = { who: 'bar', text: 'A [bottle|gottle] of [beer|geer], [please|tlease].' };
const own = { who: 'you', text: 'Good evening! Say hello, Barnaby.' };
const speak = (until, moving) => (t) => ({ voice: t < until, moving });

test('markup keeps punctuation and finds the lip letters', () => {
  const w = parseLine(beer.text);
  assert.equal(plain(beer.text), 'A bottle of beer, please.');
  assert.deepEqual(w.map((x) => x.hard), [false, true, false, true, true]);
  assert.deepEqual(w[1].letters, ['B']);
});
test('voice with still lips: a perfect Barnaby line', () => {
  const { r, n } = run(beer, speak(1.6, false));
  assert.ok(r.done); assert.equal(n('slip'), 0); assert.equal(n('word'), 5);
});
test('voice with moving lips on Barnaby line: slips', () => {
  const { n } = run(beer, (t) => ({ voice: t < 1.6, moving: t > 0.1 })); assert.ok(n('slip') >= 2);
});
test('moving lips WITHOUT voice costs nothing', () => {
  const { r, ev } = run(beer, () => ({ voice: false, moving: true }), 3);
  assert.equal(ev.length, 0); assert.equal(r.done, false);
});
test('a one-frame flicker is not a slip', () => {
  const { n } = run(beer, (t) => ({ voice: t < 1.6, moving: Math.abs(t - 0.9) < 0.02 })); assert.equal(n('slip'), 0);
});
test('lips still settling after your own line are forgiven, briefly', () => {
  assert.equal(run(beer, (t) => ({ voice: t < 1.6, moving: t < 0.6 })).n('slip'), 0);
  assert.ok(run(beer, (t) => ({ voice: t < 1.9, moving: true })).n('slip') >= 1);
});
test('losing the face is never punished', () => {
  const { n } = run(beer, (t) => ({ voice: t < 1.6, moving: true, tracked: false })); assert.equal(n('slip'), 0);
});
test('your own line wants moving lips', () => {
  assert.equal(run(own, speak(1.9, true)).n('mumble'), 0);
  assert.equal(run(own, speak(1.9, false)).n('mumble'), 1);
});
test('silence never finishes a line; a fast talker still can', () => {
  assert.equal(run(beer, () => ({ voice: false, moving: false }), 10).r.done, false);
  assert.equal(run(beer, speak(1.0, false)).r.done, true);
});
test('belief, stars and nemesis follow the performance', () => {
  const good = new Show(); const bad = new Show();
  for (const l of ROUTINES[0].acts.flatMap((a) => a.lines).filter((x) => x.who === 'bar')) {
    const secs = new LineRun(l).total + 0.1;
    for (const e of run(l, speak(secs, false), 12).ev) good.apply('bar', e);
    for (const e of run(l, (t) => ({ voice: t < secs, moving: t > 0.1 }), 12).ev) bad.apply('bar', e);
  }
  assert.equal(good.stars, 5); assert.equal(good.stillness, 1); assert.ok(good.belief > 90);
  assert.ok(bad.stars <= 2, `bad run got ${bad.stars}`); assert.ok(bad.belief < 10); assert.ok(bad.nemesis);
  assert.match(review(bad).tip, /nemesis/);
});
test('every marked word really contains a lip letter', () => {
  for (const r of ROUTINES) for (const a of r.acts) for (const l of a.lines) {
    if (l.who !== 'bar') continue;
    for (const w of parseLine(l.text)) if (w.hard) assert.ok(w.letters.length, `${w.text} in "${l.text}"`);
  }
});

const face = (dx, dy, s, gap = 0) => {
  const P = { 33: [-40, 0], 133: [-15, 0], 362: [15, 0], 263: [40, 0], 2: [0, 40], 13: [0, 58 - gap / 2], 14: [0, 62 + gap / 2], 0: [0, 50 - gap / 2], 17: [0, 72 + gap / 2], 61: [-22, 60], 291: [22, 60] };
  return Object.fromEntries(Object.entries(P).map(([k, [x, y]]) => [k, [x * s + 300 + dx, y * s + 150 + dy]]));
};
test('swaying, leaning in and rolling the head are not lip motion', () => {
  const m = new LipMotion(); let max = 0;
  for (let i = 0; i < 90; i++) {
    const a = 0.2 * Math.sin(i / 14); const p = face(20 * Math.sin(i / 9), 10 * Math.cos(i / 7), 1 + 0.15 * Math.sin(i / 20));
    for (const k in p) { const [x, y] = [p[k][0] - 300, p[k][1] - 150]; p[k] = [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; }
    max = Math.max(max, m.push(i * 33, p) || 0);
  }
  assert.ok(max < 0.02, `head motion leaked ${max}`);
  const talk = new LipMotion(); let t = 0;
  for (let i = 0; i < 60; i++) t = Math.max(t, talk.push(i * 33, face(0, 0, 1, 6 + 6 * Math.sin(i))) || 0);
  assert.ok(t > 0.2, `talking only ${t}`);
});
test('stricter means a lower threshold; bad meshes are ignored', () => {
  const s = Array(50).fill(0.03); const t = Array(50).fill(0.3);
  assert.ok(calibrate(s, t, 1).threshold < calibrate(s, t, 0).threshold);
  assert.equal(wasStill(s), true); assert.equal(wasStill(t), false);
  assert.ok(calibrate(t, t, 0).threshold <= 0.2, 'fidgeting can never buy an unbeatable limit');
  assert.equal(lipShape({}), null); assert.equal(lipShape(null), null);
});

import { toNV12, planesOf, nv12Size } from '../public/js/yuv.js';
test('camera planes are cropped and scaled to NV12, from I420 and NV12 alike', () => {
  const w = 1280; const h = 720; const i420 = new Uint8Array(w * h * 1.5); const nv = new Uint8Array(w * h * 1.5);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) i420[y * w + x] = nv[y * w + x] = (x >> 3) & 255;
  for (let i = 0; i < w * h / 4; i++) { i420[w * h + i] = nv[w * h + i * 2] = 90; i420[w * h * 1.25 + i] = nv[w * h + i * 2 + 1] = 200; }
  const A = planesOf('I420', [{ offset: 0, stride: w }, { offset: w * h, stride: w / 2 }, { offset: w * h * 1.25, stride: w / 2 }]);
  const B = planesOf('NV12', [{ offset: 0, stride: w }, { offset: w * h, stride: w }]);
  for (const src of [[0, 0, w, h], [320, 180, 640, 360], [101.5, 33.2, 900, 506.25]]) {
    const a = toNV12(i420, A, src, new Uint8Array(nv12Size(640, 360)), 640, 360); const b = toNV12(nv, B, src, new Uint8Array(nv12Size(640, 360)), 640, 360);
    assert.deepEqual(a, b); assert.equal(a[640 * 360], 90); assert.equal(a[640 * 360 + 1], 200);
    assert.ok(Math.abs(a[320] - ((src[0] + src[2] / 2) >> 3)) <= 1, 'centre of the crop lands in the centre'); assert.ok(!a.includes(undefined));
  }
  assert.equal(planesOf('BGRA', []), null);
});
