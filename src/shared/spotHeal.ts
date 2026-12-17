import { SpotHealPoint } from './types';

/**
 * Heals skin blemishes/pimples in-place on an RGBA pixel buffer by sampling the surrounding
 * clean skin ring outside each spot and softly blending radial texture inward.
 * Used identically by both the interactive Face Retouch modal and 300 DPI exportEngine.
 */
export function applySpotHealsToImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  spots?: SpotHealPoint[]
): void {
  if (!spots || spots.length === 0 || width <= 4 || height <= 4) return;
  const minDim = Math.min(width, height);
  const dirs = 20;

  for (const spot of spots) {
    const cx = Math.round(spot.x * width);
    const cy = Math.round(spot.y * height);
    const r = Math.max(2, Math.round(spot.radius * minDim));
    const r2 = r * r;
    const x0 = Math.max(0, cx - r);
    const x1 = Math.min(width - 1, cx + r);
    const y0 = Math.max(0, cy - r);
    const y1 = Math.min(height - 1, cy + r);

    // Pre-sample surrounding ring pixels across 20 directions at two clean rings (1.35r and 1.85r)
    const ringR1 = Math.max(r + 2, Math.round(r * 1.38));
    const ringR2 = Math.max(r + 4, Math.round(r * 1.85));
    const samplesR: number[] = [];
    const samplesG: number[] = [];
    const samplesB: number[] = [];

    for (let d = 0; d < dirs; d++) {
      const ang = (d / dirs) * Math.PI * 2;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      for (const rr of [ringR1, ringR2]) {
        const sx = Math.max(0, Math.min(width - 1, Math.round(cx + cos * rr)));
        const sy = Math.max(0, Math.min(height - 1, Math.round(cy + sin * rr)));
        const idx = (sy * width + sx) * 4;
        samplesR.push(data[idx]);
        samplesG.push(data[idx + 1]);
        samplesB.push(data[idx + 2]);
      }
    }
    if (samplesR.length === 0) continue;

    // Clone original interior before writing so opposite-ring sampling stays consistent
    const origSlice = new Uint8ClampedArray((x1 - x0 + 1) * (y1 - y0 + 1) * 4);
    const sliceW = x1 - x0 + 1;
    for (let y = y0; y <= y1; y++) {
      const srcOff = (y * width + x0) * 4;
      const dstOff = (y - y0) * sliceW * 4;
      origSlice.set(data.subarray(srcOff, srcOff + sliceW * 4), dstOff);
    }

    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const dist2 = dx * dx + dy * dy;
        if (dist2 > r2) continue;

        const dist = Math.sqrt(dist2);
        const normDist = dist / r;
        // Smooth radial falloff: 1.0 at center -> 0.0 at edge
        const feather = 1 - normDist * normDist * (3 - 2 * normDist);

        // Directionally weighted average of surrounding ring + subtle skin-grain jitter
        const ang = Math.atan2(dy, dx);
        const dIdx = Math.round(((ang + Math.PI) / (Math.PI * 2)) * dirs) % dirs;
        const oppIdx = (dIdx + dirs / 2) % dirs;
        const s1 = dIdx * 2;
        const s2 = oppIdx * 2;
        const grainSeed = ((x * 73856093) ^ (y * 19349663)) & 7;
        const s3 = ((dIdx + grainSeed) % dirs) * 2 + 1;

        const w1 = 0.45 * (1 - normDist * 0.2);
        const w2 = 0.35;
        const w3 = 1 - w1 - w2;
        const healR = samplesR[s1] * w1 + samplesR[s2] * w2 + samplesR[s3] * w3;
        const healG = samplesG[s1] * w1 + samplesG[s2] * w2 + samplesG[s3] * w3;
        const healB = samplesB[s1] * w1 + samplesB[s2] * w2 + samplesB[s3] * w3;

        const origIdx = ((y - y0) * sliceW + (x - x0)) * 4;
        const dstIdx = (y * width + x) * 4;
        data[dstIdx] = Math.round(origSlice[origIdx] * (1 - feather) + healR * feather);
        data[dstIdx + 1] = Math.round(origSlice[origIdx + 1] * (1 - feather) + healG * feather);
        data[dstIdx + 2] = Math.round(origSlice[origIdx + 2] * (1 - feather) + healB * feather);
      }
    }
  }
}
