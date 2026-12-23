// Dev: the REAL camera route with the real SDK, in real Chrome. The fake webcam
// plays public-domain footage side by side: a motionless face | the same face
// talking. The test picks a half and switches a speech track on or off, so a
// motionless face plus voice is a perfect ventriloquist.
//   node tools/camera.mjs good|bad [routine 0-2] [pulse]
import { chromium } from 'playwright-core'; import { readFileSync } from 'node:fs'; 
const mode = process.argv[2] || 'good'; const tag = `c-${mode}-`;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${process.cwd()}/captures/duo.mjpeg`] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = [];
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.text().slice(0, 300)); }); p.on('pageerror', (e) => errs.push('PAGE ' + e.stack.slice(0, 400)));
await p.route('**/fake/speech.wav', (r) => r.fulfill({ body: readFileSync('captures/speech.wav'), contentType: 'audio/wav' }));
await p.addInitScript(() => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); let gain; let dest;
  navigator.mediaDevices.getUserMedia = async (o) => {
    if (o.video) return real(o);
    if (!dest) { const a = new AudioContext({ sampleRate: 48000 }); const buf = await a.decodeAudioData(await (await fetch('/fake/speech.wav')).arrayBuffer()); const s = new AudioBufferSourceNode(a, { buffer: buf, loop: true }); gain = new GainNode(a, { gain: 0 }); dest = new MediaStreamAudioDestinationNode(a); s.connect(gain).connect(dest); s.start(); }
    return dest.stream.clone();
  };
  window.fake = { set(lips, voice) { if (gain) gain.gain.value = voice ? 1 : 0; const s = window.geer?.sense; if (!s?.stream) return; const x = lips ? 0.75 : 0.25; if (s.zx !== x || s.zoom !== 2) { s.zx = x; s.zy = 0.25; s.zoom = 2; s.crop(); } } };
});
let n = 0; const shot = (name) => p.screenshot({ path: `captures/${tag}${++n}-${name}.png`, timeout: 5000 }).catch(() => console.log('  (no screenshot of', name + ')')); const set = (l, v) => p.evaluate(([l, v]) => fake.set(l, v), [l, v]);
const state = () => p.evaluate(() => ({ l: geer.listening, h: document.querySelector('.side h2')?.textContent, st: document.querySelector('.side .status')?.textContent, bill: !!document.querySelector('.bill'), rev: !!document.querySelector('.review blockquote'), wings: !!document.querySelector('.review [data-go=yes]'), hook: !!document.querySelector('[data-go=end]'), hz: geer.sense.hz | 0, lat: geer.sense.latency | 0, m: +geer.sense.motion.toFixed(3), thr: +geer.sense.cal.threshold.toFixed(3), talk: geer.sense.talkFlag, zoom: +geer.sense.zoom.toFixed(2), ms: +(geer.stage.slow * 1000).toFixed(1), v: geer.voice.speaking }));
await p.goto(`http://localhost:${process.env.PORT || 4747}/?test&backstage`); await p.waitForTimeout(1500); await p.click('[data-go=play]'); await p.click('[data-go=ok]');
const t0 = Date.now(); let prev = ''; const took = new Set(); const once = async (k) => { if (!took.has(k)) { took.add(k); await shot(k); } }; const rec = { slipsWhileStill: 0 };
while (Date.now() - t0 < 420000) {
  const s = await state(); const key = `${s.h}|${s.st}|${s.l}|${s.bill}|${s.wings}`; if (key !== prev) { console.log(((Date.now() - t0) / 1000).toFixed(1), JSON.stringify(s)); prev = key; }
  if (s.rev) break;
  if (s.h === 'Now say it badly') { await set(true, true); await p.waitForTimeout(700); await once('badly'); }
  else if (s.h === 'Now the trick') { await set(false, s.l === 'bar'); if (s.l === 'bar') { await p.waitForTimeout(900); await once('trick'); } }
  else if (s.h) await set(false, false);
  if (s.h === 'The frozen smile') await once('frozen');
  if (s.bill) { await set(false, false); await once('bill'); await p.click(`[data-go="${process.argv[3] || 0}"]`); await p.waitForTimeout(500); }
  if (s.hook) { await once('hook'); await p.click('[data-go=end]'); await p.waitForTimeout(500); }
  if (s.wings) { await once('wings'); await p.click(process.argv[4] === 'pulse' ? '[data-go=yes]' : '[data-go=no]'); await p.waitForTimeout(500); }
  if (!s.h) { if (s.l === 'you') { await set(true, true); await p.waitForTimeout(450); await once('you'); } else if (s.l === 'bar') { await set(mode === 'bad', true); await p.waitForTimeout(650); await once('bar'); } else await set(false, false); }
  await p.waitForTimeout(40);
}
await p.waitForTimeout(1500); await shot('end');
console.log(JSON.stringify(await p.evaluate(() => ({ stars: geer.show.stars, still: +geer.show.stillness.toFixed(2), slips: geer.show.slips, belief: geer.show.belief, mumbles: geer.show.mumbles, stony: geer.show.stony, cracks: geer.show.cracks, hooked: geer.show.hooked, takes: geer.voice.takes.length, cam: !!geer.sense.stream }))), 'errors', errs.length ? errs.slice(0, 8) : 'none');
if (await p.$('#enc')) { await p.click('#enc'); let jaw = 0; for (let i = 0; i < 25; i++) { jaw = Math.max(jaw, await p.evaluate(() => geer.stage.mouth)); await p.waitForTimeout(60); } console.log('encore jaw peak', jaw.toFixed(2)); }
await b.close();
