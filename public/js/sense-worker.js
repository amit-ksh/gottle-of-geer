// Camera frames -> loopback socket, off the main thread, so a slow 3D frame can
// never make the lip reading late. Frames are read, sent to 127.0.0.1, dropped.
import { toNV12, planesOf, nv12Size } from './yuv.js';

const W = 640; const H = 360; const HEAD = 20; const NV12 = 4; const RGBA = 2; // SmartSpectra PixelFormat codes
const yuv = new Uint8Array(HEAD + nv12Size(W, H)); let rgba = null; let cx = null; let raw = new Uint8Array(0);
const clock = () => performance.timeOrigin + performance.now(); // same clock on both threads
let ws = null; let live = false; let fill = false; let sent = null; let real = 0; let sentAt = 0; let src = null; let last = 0; let reader = null;

function send(packet, now, format) {
  const h = new DataView(packet.buffer); h.setFloat64(0, now, true); h.setUint32(8, W, true); h.setUint32(12, H, true); h.setUint32(16, format, true);
  ws.send(packet); sent = { packet, format }; sentAt = now;
}
// Many webcams drop to 15 fps in a dim room, and SmartSpectra ends a session
// below about 25. For lip reading only, hold the last frame to keep the pace.
// Never for the pulse check: repeated frames would fake a flat signal.
setInterval(() => { const now = clock(); if (live && fill && sent && ws?.readyState === 1 && ws.bufferedAmount < 7e5 && now - sentAt >= 48) send(sent.packet, now, sent.format); }, 8);
let warm = 0; // the first partial second isn't a fair count
setInterval(() => { if (live && warm++ > 0) postMessage({ t: 'fps', v: real }); real = 0; }, 1000);
async function push(frame) {
  const now = clock();
  try {
    // Never queue stale frames: late lip data is worse than less lip data.
    if (!live || !src || ws?.readyState !== 1 || ws.bufferedAmount > 7e5 || now - last < 14) return;
    last = now; real++;
    if (frame.copyTo && /^(I420|I420A|NV12)$/.test(frame.format || '')) {
      const n = frame.allocationSize(); if (raw.length < n) raw = new Uint8Array(n);
      const { x, y } = frame.visibleRect; const planes = planesOf(frame.format, await frame.copyTo(raw, { rect: { x, y, width: frame.visibleRect.width & ~1, height: frame.visibleRect.height & ~1 } }));
      toNV12(raw, planes, src, yuv.subarray(HEAD), W, H); send(yuv, now, NV12); return;
    }
    cx ??= new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true, alpha: false }); rgba ??= new Uint8Array(HEAD + W * H * 4);
    cx.drawImage(frame, ...src, 0, 0, W, H); rgba.set(cx.getImageData(0, 0, W, H).data, HEAD); send(rgba, now, RGBA);
  } finally { frame.close(); }
}
async function read(stream) {
  await reader?.cancel().catch(() => {}); const r = reader = stream.getReader();
  for (;;) { const { value, done } = await r.read(); if (done || r !== reader) { value?.close(); return; } await push(value).catch(() => {}); }
}
onmessage = ({ data: m }) => {
  if (m.t === 'connect') {
    const s = ws = new WebSocket(m.url);
    s.onopen = () => postMessage({ t: 'open' }); s.onmessage = (e) => { if (s === ws) postMessage(JSON.parse(e.data)); };
    s.onclose = () => { if (s === ws) { live = false; postMessage({ t: 'closed' }); } };
  }
  if (m.t === 'send') ws?.readyState === 1 && ws.send(JSON.stringify(m.msg));
  if (m.t === 'live') { live = m.on; fill = !!m.fill; sent = null; real = 0; warm = 0; }
  if (m.t === 'src') src = m.src;
  if (m.t === 'stream') read(m.stream).catch(() => {});
  if (m.t === 'frame') push(m.frame);
};
