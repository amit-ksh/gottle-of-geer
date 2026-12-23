// Gottle of Geer: local bridge between the browser and the SmartSpectra SDK.
//
// Presage has no plain-browser SDK, so the page captures the webcam, sends raw
// frames over a loopback WebSocket, and this process runs them through the SDK
// ON THIS COMPUTER. Frames live in memory for one sendFrame() call and are
// never written to disk. The API key never reaches the page.
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import sdkPkg from '@smartspectra/node-sdk';
import messagesPkg from '@smartspectra/node-sdk/messages';

const { SmartSpectraSDK, PixelFormat, MetricType: MT, ValidationCode, SmartSpectraErrorCode, ProcessingStatus } = sdkPkg;
const { decodeMetrics } = messagesPkg;

const ROOT = path.dirname(fileURLToPath(import.meta.url));
if (existsSync(path.join(ROOT, '.env'))) process.loadEnvFile(path.join(ROOT, '.env'));
const API_KEY = (process.env.PRESAGE_API_KEY || '').trim();
const PORT = Number(process.env.PORT || 4747);
const HOST = '127.0.0.1'; // loopback only: camera frames must not cross the network

// ---------------------------------------------------------------- static files
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json',
};
const MOUNTS = [
  ['/vendor/three/', path.join(ROOT, 'node_modules/three/build')],
  ['/', path.join(ROOT, 'public')],
];
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${HOST}`);
    if (url.pathname === '/api/health') {
      res.writeHead(200, { 'content-type': MIME['.json'], 'cache-control': 'no-store' });
      return res.end(JSON.stringify({ ok: true, hasKey: !!API_KEY, sdk: SmartSpectraSDK.version }));
    }
    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const [prefix, dir] = MOUNTS.find(([p]) => pathname.startsWith(p));
    const file = path.resolve(dir, '.' + path.sep + pathname.slice(prefix.length));
    if (!file.startsWith(path.resolve(dir) + path.sep)) { res.writeHead(403); return res.end(); }
    const body = await readFile(file);
    res.writeHead(200, {
      'content-type': MIME[path.extname(file)] || 'application/octet-stream',
      'cache-control': 'no-cache',
      'permissions-policy': 'camera=(self), microphone=(self)',
      'content-security-policy': CSP,
      'x-content-type-options': 'nosniff',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
  }
});

// Lip timing is the whole game, so sensing should win against background work.
if (process.env.GEER_PRIORITY !== 'normal') try { os.setPriority(0, os.constants.priority.PRIORITY_ABOVE_NORMAL); } catch { /* not permitted: fine */ }

// ------------------------------------------------------------- SDK over socket
// Face signals drive the game: no warm-up, about 30 readings a second. If a key
// lacks a metric we fall back instead of failing. Pulse is measured on its own,
// between acts: requesting it alongside the face makes the SDK hold back
// landmarks until the chest is in view, and it needs the player to be quiet.
const PULSE_SET = [MT.PULSE_RATE];
const METRIC_SETS = [
  [MT.FACE_LANDMARKS, MT.TALKING, MT.BLINKING, MT.EXPRESSIONS],
  [MT.FACE_LANDMARKS, MT.TALKING],
  [MT.FACE_LANDMARKS],
];
// Dev: GEER_METRICS=FACE_LANDMARKS,TALKING pins the set.
if (process.env.GEER_METRICS) METRIC_SETS.splice(0, 9, process.env.GEER_METRICS.split(',').map((n) => MT[n]));
const nameOf = (obj, v) => Object.keys(obj).find((k) => obj[k] === v) || String(v);
const MT_NAMES = (set) => set.map((v) => nameOf(MT, v));

let active = null; // the SDK's native state is process-global: one player at a time
let teardown = Promise.resolve();

const allowedOrigin = (o) => {
  try { return ['localhost', '127.0.0.1'].includes(new URL(o).hostname); } catch { return false; }
};
const wss = new WebSocketServer({
  server, path: '/sense', maxPayload: 8 * 1024 * 1024, perMessageDeflate: false,
  verifyClient: ({ origin }) => allowedOrigin(origin),
});

class Session {
  constructor(ws) {
    this.ws = ws; this.sdk = null; this.lastTs = 0; this.frames = 0; this.packets = 0; this.running = false;
    this.seen = {}; this.hint = -1;
  }
  send(o) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }

  async start({ telemetry = false, mode = 'face' } = {}) {
    if (!API_KEY) return this.send({ t: 'error', kind: 'nokey', message: 'No Presage API key. Add PRESAGE_API_KEY to .env and restart.' });
    if (this.sdk) await this.stop();
    if (active && active !== this) { active.send({ t: 'error', kind: 'taken', message: 'The show moved to another tab.' }); await active.stop(); }
    active = this;
    await teardown;
    this.hint = -1; this.lastTs = 0; this.seen = {};
    for (const set of mode === 'pulse' ? [PULSE_SET] : METRIC_SETS) {
      const sdk = new SmartSpectraSDK({ apiKey: API_KEY, requestedMetrics: set, enableTelemetry: telemetry === true });
      sdk.on('metrics', (buf) => this.onMetrics(buf));
      sdk.on('validationStatus', (code, _ts, hint) => {
        if (code === this.hint) return; // the SDK repeats itself every frame
        this.hint = code;
        this.send({ t: 'hint', code: nameOf(ValidationCode, code), hint });
      });
      sdk.on('processingStatus', (s) => this.send({ t: 'status', status: nameOf(ProcessingStatus, s) }));
      sdk.on('error', (code, message, retryable) => {
        console.warn('[presage] error', nameOf(SmartSpectraErrorCode, code), message);
        this.send({ t: 'error', kind: nameOf(SmartSpectraErrorCode, code), message, retryable });
      });
      sdk.useCustomInput();
      try {
        sdk.start();
        this.sdk = sdk; this.running = true;
        console.log('[presage] running:', MT_NAMES(set).join(', '));
        return this.send({ t: 'started', metrics: MT_NAMES(set) });
      } catch (err) {
        const kind = nameOf(SmartSpectraErrorCode, err.code);
        console.warn('[presage] start failed', kind, err.message);
        await sdk.destroy().catch(() => {});
        if (err.code !== SmartSpectraErrorCode.kMetricNotAuthorized && err.code !== SmartSpectraErrorCode.kConfigurationFailed) {
          return this.send({ t: 'error', kind, message: err.message });
        }
      }
    }
    this.send({ t: 'error', kind: 'kMetricNotAuthorized', message: 'This API key cannot use the face signals the game needs.' });
  }

  // Binary frame: f64 capture time (ms) | u32 width | u32 height | u32 format | pixels
  onFrame(buf) {
    if (!this.running || buf.length < 20) return;
    const ts = Math.round(buf.readDoubleLE(0) * 1000);
    const w = buf.readUInt32LE(8); const h = buf.readUInt32LE(12); const format = buf.readUInt32LE(16);
    const bytes = { [PixelFormat.kNV12]: w * h * 1.5, [PixelFormat.kRGBA]: w * h * 4 }[format];
    if (ts <= this.lastTs || w > 1920 || h > 1080 || !bytes || buf.length !== 20 + bytes) return;
    this.lastTs = ts;
    try { this.sdk.sendFrame(buf.subarray(20), w, h, format === PixelFormat.kNV12 ? w : w * 4, format, ts); this.frames++; } catch (err) {
      if (this.frames % 60 === 0) console.warn('[presage] frame rejected', err.message);
    }
  }

  // Samples newer than the last one forwarded, so nothing is lost or repeated.
  fresh(key, arr) {
    const out = [];
    for (const s of arr || []) {
      const ts = Number(s.timestamp || 0);
      if (ts > (this.seen[key] || 0)) { out.push(s); this.seen[key] = ts; }
    }
    return out;
  }

  onMetrics(buf) {
    let m;
    try { m = decodeMetrics(buf); } catch { return; }
    this.packets++;
    const out = { t: 'm' };
    const lm = this.fresh('lm', m.face?.landmarks);
    if (lm.length) out.lm = lm.map((s) => ({ ts: Number(s.timestamp) / 1000, p: packPoints(s.value) }));
    const talk = this.fresh('talk', m.face?.talking);
    if (talk.length) out.talk = talk.map((s) => ({ ts: Number(s.timestamp) / 1000, on: !!s.detected }));
    const blink = this.fresh('blink', m.face?.blinking);
    if (blink.length) out.blink = blink.map((s) => ({ ts: Number(s.timestamp) / 1000, on: !!s.detected }));
    const ex = this.fresh('ex', m.face?.expression).at(-1);
    if (ex?.scores?.length) out.ex = Object.fromEntries(ex.scores.map((s) => [s.type ?? 0, Math.round((s.confidence ?? 0) * 10) / 10]));
    const pr = this.fresh('pulse', m.cardio?.pulseRate).at(-1);
    if (pr?.value) out.pulse = { v: pr.value, c: pr.confidence ?? 0, stable: !!pr.stable };
    if (Object.keys(out).length > 1) this.send(out);
  }

  async stop() {
    if (active === this) active = null;
    this.running = false;
    const sdk = this.sdk; this.sdk = null;
    if (!sdk) return;
    console.log(`[presage] stopped after ${this.frames} frames, ${this.packets} packets`);
    teardown = sdk.stopAsync().catch(() => {}).then(() => sdk.destroy()).catch(() => {});
    await teardown;
    this.send({ t: 'stopped' });
  }
}

// Only the points the game uses leave this process: eyes, nose, lips, chin.
const KEEP = [33, 133, 362, 263, 168, 2, 1, 10, 152, 0, 17, 61, 291, 13, 14, 78, 308,
  // outer lip ring, then inner lip ring (for the mirror overlay)
  146, 91, 181, 84, 314, 405, 321, 375, 409, 270, 269, 267, 37, 39, 40, 185,
  95, 88, 178, 87, 317, 402, 318, 324, 415, 310, 311, 312, 82, 81, 80, 191];
const packPoints = (pts) => {
  const o = {};
  for (const i of KEEP) if (pts?.[i]) o[i] = [+(pts[i].x ?? 0).toFixed(5), +(pts[i].y ?? 0).toFixed(5)];
  return o;
};

wss.on('connection', (ws) => {
  const s = new Session(ws);
  ws.on('message', (data, isBinary) => {
    if (isBinary) return s.onFrame(data);
    let msg; try { msg = JSON.parse(data); } catch { return; }
    if (msg.t === 'start') s.start(msg).catch((e) => s.send({ t: 'error', kind: 'server', message: e.message }));
    if (msg.t === 'stop') s.stop();
  });
  ws.on('close', () => s.stop());
  ws.on('error', () => {});
});

server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is busy. Try: PORT=4848 pnpm start` : e);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  console.log(`\n  🎭  Gottle of Geer is on at  http://localhost:${PORT}\n`);
  if (!API_KEY) console.log('  No PRESAGE_API_KEY in .env yet. Only understudy (keyboard) mode will work.\n');
});

let closing = false;
const shutdown = async () => {
  if (closing) return; closing = true;
  await Promise.race([active?.stop(), new Promise((r) => setTimeout(r, 4000))]);
  process.exit(0);
};
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
