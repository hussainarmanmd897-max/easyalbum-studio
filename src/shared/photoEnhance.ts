import { ColorPreset, PhotoAdjustments } from './types';

export const IPHONE_PRESET_CARDS: Array<{ id: ColorPreset; label: string; swatch: string }> = [
  { id: 'none', label: 'Original', swatch: 'from-zinc-600 to-zinc-800' },
  { id: 'iphone-vivid', label: 'Vivid', swatch: 'from-amber-400 to-rose-500' },
  { id: 'iphone-vivid-warm', label: 'Vivid Warm', swatch: 'from-amber-300 to-orange-600' },
  { id: 'iphone-vivid-cool', label: 'Vivid Cool', swatch: 'from-sky-300 to-indigo-500' },
  { id: 'iphone-dramatic', label: 'Dramatic', swatch: 'from-slate-500 to-zinc-900' },
  { id: 'iphone-dramatic-warm', label: 'Dramatic Warm', swatch: 'from-amber-700 to-zinc-950' },
  { id: 'iphone-silvertone', label: 'Silvertone', swatch: 'from-zinc-200 to-zinc-600' },
  { id: 'iphone-noir', label: 'Noir', swatch: 'from-zinc-500 to-black' },
];

export const WEDDING_PRESET_CARDS: Array<{ id: ColorPreset; label: string }> = [
  { id: 'cinematic-gold', label: 'Cinematic Gold' },
  { id: 'royal-warm', label: 'Royal Warm' },
  { id: 'pastel-airy', label: 'Pastel Airy' },
  { id: 'moody', label: 'Moody' },
  { id: 'matte-film', label: 'Matte Film' },
  { id: 'bw', label: 'Classic B&W' },
  { id: 'sepia', label: 'Sepia' },
  { id: 'vivid', label: 'Wedding Vivid' },
];

/**
 * Computes iPhone-Photos-style non-destructive auto adjustments from sampled RGBA pixels
 * (balances underexposed/overexposed portraits while keeping skin tones clean).
 */
export function computeIphoneAutoAdjustments(rgba: Uint8ClampedArray): Partial<PhotoAdjustments> {
  const hist = new Uint32Array(256);
  let totalPixels = 0;
  let satSum = 0;

  for (let i = 0; i < rgba.length; i += 16) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const lum = Math.min(255, Math.max(0, Math.round(0.299 * r + 0.587 * g + 0.114 * b)));
    hist[lum]++;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    satSum += maxC > 0 ? (maxC - minC) / maxC : 0;
    totalPixels++;
  }

  if (totalPixels === 0) {
    return { autoColor: true, contrast: 10, vibrance: 16, shadows: 14, sharpness: 15 };
  }

  const pct = (target: number) => {
    const goal = totalPixels * target;
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= goal) return v;
    }
    return 255;
  };

  const p05 = pct(0.05);
  const p50 = pct(0.5);
  const p95 = pct(0.95);
  const avgSat = satSum / totalPixels;

  // Target balanced wedding midtone (~132), recover dark shadows & protect bright highlights
  const midDiff = 132 - p50;
  const brightness = Math.max(-18, Math.min(26, Math.round(midDiff * 0.42)));
  const dynRange = Math.max(20, p95 - p05);
  const contrast = dynRange < 155 ? Math.min(22, Math.round((175 - dynRange) * 0.22)) : 8;
  const shadows = p05 < 32 ? Math.min(28, Math.round((36 - p05) * 0.8)) : p50 < 110 ? 14 : 6;
  const highlights = p95 > 235 ? -Math.min(24, Math.round((p95 - 228) * 0.9)) : 0;
  const vibrance = avgSat < 0.34 ? Math.min(24, Math.round((0.38 - avgSat) * 90)) : 12;

  return {
    autoColor: true,
    brightness,
    contrast,
    shadows,
    highlights,
    vibrance,
    saturation: 4,
    sharpness: 15,
  };
}

/**
 * Generates CSS filter string mirroring `exportEngine.ts` `applyAdjustmentsToPixels` cleanly.
 */
export function buildPhotoCssFilter(adj: PhotoAdjustments): string {
  const shadowLift = (adj.shadows || 0) * 0.24;
  const highBoost = (adj.highlights || 0) * 0.18;
  const b = Math.max(
    0.15,
    1 + (adj.brightness + shadowLift + highBoost) / 100 + (adj.autoColor ? 0.05 : 0)
  );
  const c = Math.max(0.2, 1 + adj.contrast / 100 + (adj.autoColor ? 0.09 : 0));
  const s = Math.max(
    0,
    1 + (adj.saturation + (adj.vibrance || 0) * 0.7) / 100 + (adj.autoColor ? 0.08 : 0)
  );
  const parts = [
    `brightness(${b.toFixed(2)})`,
    `contrast(${c.toFixed(2)})`,
    `saturate(${s.toFixed(2)})`,
  ];
  if (adj.warmth > 0) parts.push(`sepia(${(adj.warmth / 160).toFixed(2)})`);
  else if (adj.warmth < 0) parts.push(`hue-rotate(${Math.round(adj.warmth * 0.2)}deg)`);
  if ((adj.tint || 0) !== 0) parts.push(`hue-rotate(${Math.round((adj.tint || 0) * 0.4)}deg)`);

  switch (adj.preset) {
    case 'iphone-vivid':
      parts.push('brightness(1.05) contrast(1.12) saturate(1.26)');
      break;
    case 'iphone-vivid-warm':
      parts.push('brightness(1.04) contrast(1.1) saturate(1.22) sepia(0.14)');
      break;
    case 'iphone-vivid-cool':
      parts.push('brightness(1.06) contrast(1.12) saturate(1.18) hue-rotate(-7deg)');
      break;
    case 'iphone-dramatic':
      parts.push('brightness(0.95) contrast(1.26) saturate(0.86)');
      break;
    case 'iphone-dramatic-warm':
      parts.push('brightness(0.95) contrast(1.24) saturate(0.9) sepia(0.16)');
      break;
    case 'iphone-silvertone':
      parts.push('grayscale(1) brightness(1.04) contrast(1.2)');
      break;
    case 'iphone-noir':
      parts.push('grayscale(1) brightness(0.9) contrast(1.42)');
      break;
    case 'bw':
      parts.push('grayscale(1)');
      break;
    case 'sepia':
      parts.push('sepia(0.85)');
      break;
    case 'warm':
    case 'royal-warm':
      parts.push('sepia(0.24) saturate(1.14)');
      break;
    case 'cinematic-gold':
      parts.push('sepia(0.18) contrast(1.08) saturate(1.1)');
      break;
    case 'pastel-airy':
      parts.push('brightness(1.08) contrast(0.92) saturate(0.92)');
      break;
    case 'moody':
      parts.push('brightness(0.92) contrast(1.16) saturate(0.82)');
      break;
    case 'matte-film':
      parts.push('brightness(1.04) contrast(0.88) saturate(0.9)');
      break;
    case 'vivid':
      parts.push('saturate(1.28) contrast(1.08)');
      break;
    default:
      break;
  }
  return parts.join(' ');
}
