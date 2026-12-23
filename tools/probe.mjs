// Dev: stream a clip through the bridge in real time and log the signals as JSONL.
//   node tools/probe.mjs clip.mp4 [seconds] [startSec] [WxH] [cropFilter] > out.jsonl
import { spawnSync } from 'node:child_process';
import WebSocket from 'ws';
const [file, secs = '14', ss = '0', size = '640x360', pre = ''] = process.argv.slice(2);
const [W, H] = size.split('x').map(Number); const N = W * H * 1.5;
const raw = spawnSync('ffmpeg', ['-v', 'error', '-ss', ss, '-t', secs, '-i', file, '-vf', `${pre ? pre + ',' : ''}fps=30,scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'nv12', '-'], { maxBuffer: 2 ** 31 - 1 }).stdout;
const total = Math.floor(raw.length / N);
const ws = new WebSocket(`ws://127.0.0.1:${process.env.PORT || 4747}/sense`, { origin: 'http://localhost' });
const t0 = performance.now();
ws.on('message', (d) => { const m = JSON.parse(d); m.at = performance.now() - t0; console.log(JSON.stringify(m)); if (m.t === 'started') run(); if (m.t === 'error') process.exit(1); });
ws.on('open', () => ws.send(JSON.stringify({ t: 'start' })));
function run() {
  let n = 0; const s0 = performance.now();
  const iv = setInterval(() => {
    while (n < total && s0 + n * 33.333 <= performance.now()) {
      const h = Buffer.alloc(20); h.writeDoubleLE(s0 - t0 + n * 33.333, 0); h.writeUInt32LE(W, 8); h.writeUInt32LE(H, 12); h.writeUInt32LE(4, 16);
      ws.send(h, { binary: true, fin: false }); ws.send(raw.subarray(n * N, (n + 1) * N), { binary: true, fin: true }); n++;
    }
    if (n >= total) { clearInterval(iv); setTimeout(() => { ws.close(); setTimeout(() => process.exit(0), 200); }, 1000); }
  }, 4);
}
