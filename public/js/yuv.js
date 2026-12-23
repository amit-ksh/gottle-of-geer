// Crop + scale a planar camera frame straight to NV12, which SmartSpectra reads
// natively. No canvas and no GPU round trip: that readback cost 13 to 19 ms a
// frame and fought the 3D scene for the graphics chip.
export const nv12Size = (w, h) => w * h * 1.5;

/**
 * planes: { y, u, v, yStride, uvStride, uvStep } where uvStep is 1 for I420
 * and 2 for NV12 (u and v interleaved). src: [x, y, w, h] in source pixels.
 */
export function toNV12(data, planes, src, out, W, H) {
  const { y, u, v, yStride, uvStride, uvStep } = planes; const [sx, sy, sw, sh] = src;
  const fx = sw / W; const fy = sh / H; const box = fx >= 1.5 && fy >= 1.5;
  const xs = new Int32Array(W); for (let i = 0; i < W; i++) xs[i] = Math.min(sx + sw - 1, sx + (i + 0.5) * fx - (box ? 0.5 : 0)) | 0;
  let o = 0;
  for (let j = 0; j < H; j++) {
    const row = y + (Math.min(sy + sh - 1, sy + (j + 0.5) * fy - (box ? 0.5 : 0)) | 0) * yStride;
    if (box) for (let i = 0; i < W; i++) { const a = row + xs[i]; out[o++] = (data[a] + data[a + 1] + data[a + yStride] + data[a + yStride + 1] + 2) >> 2; }
    else for (let i = 0; i < W; i++) out[o++] = data[row + xs[i]];
  }
  for (let j = 0; j < H / 2; j++) {
    const r = (Math.min(sy + sh - 1, sy + (j * 2 + 1) * fy) >> 1) * uvStride;
    for (let i = 0; i < W; i += 2) { const c = (xs[i] >> 1) * uvStep; out[o++] = data[u + r + c]; out[o++] = data[v + r + c]; }
  }
  return out;
}

/** Describe a WebCodecs layout, or null when the format isn't 4:2:0 planar. */
export function planesOf(format, layout) {
  if (format === 'I420' || format === 'I420A') return { y: layout[0].offset, yStride: layout[0].stride, u: layout[1].offset, v: layout[2].offset, uvStride: layout[1].stride, uvStep: 1 };
  if (format === 'NV12') return { y: layout[0].offset, yStride: layout[0].stride, u: layout[1].offset, v: layout[1].offset + 1, uvStride: layout[1].stride, uvStep: 2 };
  return null;
}
