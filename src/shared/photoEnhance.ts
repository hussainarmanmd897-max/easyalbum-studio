import { ColorPreset, HslColorChannel, PhotoAdjustments, ToneCurveAdjust } from './types';

export interface HslChannelMeta {
  key: HslColorChannel;
  label: string;
  center: number; // Hue degree center (0..360)
  width: number;  // Half-width influence in degrees
  color: string;
  hueGradient: string;
  satGradient: string;
  lumGradient: string;
}

export const HSL_CHANNELS: HslChannelMeta[] = [
  {
    key: 'red',
    label: 'Reds',
    center: 0,
    width: 30,
    color: '#ef4444',
    hueGradient: 'linear-gradient(to right, #ec4899, #ef4444, #f97316)',
    satGradient: 'linear-gradient(to right, #71717a, #ef4444)',
    lumGradient: 'linear-gradient(to right, #450a0a, #ef4444, #fecaca)',
  },
  {
    key: 'orange',
    label: 'Oranges',
    center: 30,
    width: 28,
    color: '#f97316',
    hueGradient: 'linear-gradient(to right, #ef4444, #f97316, #eab308)',
    satGradient: 'linear-gradient(to right, #71717a, #f97316)',
    lumGradient: 'linear-gradient(to right, #431407, #f97316, #fed7aa)',
  },
  {
    key: 'yellow',
    label: 'Yellows',
    center: 58,
    width: 32,
    color: '#eab308',
    hueGradient: 'linear-gradient(to right, #f97316, #eab308, #84cc16)',
    satGradient: 'linear-gradient(to right, #71717a, #eab308)',
    lumGradient: 'linear-gradient(to right, #422006, #eab308, #fef08a)',
  },
  {
    key: 'green',
    label: 'Greens',
    center: 125,
    width: 48,
    color: '#22c55e',
    hueGradient: 'linear-gradient(to right, #84cc16, #22c55e, #06b6d4)',
    satGradient: 'linear-gradient(to right, #71717a, #22c55e)',
    lumGradient: 'linear-gradient(to right, #052e16, #22c55e, #bbf7d0)',
  },
  {
    key: 'aqua',
    label: 'Aquas',
    center: 180,
    width: 34,
    color: '#06b6d4',
    hueGradient: 'linear-gradient(to right, #22c55e, #06b6d4, #3b82f6)',
    satGradient: 'linear-gradient(to right, #71717a, #06b6d4)',
    lumGradient: 'linear-gradient(to right, #083344, #06b6d4, #a5f3fc)',
  },
  {
    key: 'blue',
    label: 'Blues',
    center: 225,
    width: 38,
    color: '#3b82f6',
    hueGradient: 'linear-gradient(to right, #06b6d4, #3b82f6, #8b5cf6)',
    satGradient: 'linear-gradient(to right, #71717a, #3b82f6)',
    lumGradient: 'linear-gradient(to right, #172554, #3b82f6, #bfdbfe)',
  },
  {
    key: 'purple',
    label: 'Purples',
    center: 275,
    width: 34,
    color: '#a855f7',
    hueGradient: 'linear-gradient(to right, #3b82f6, #a855f7, #ec4899)',
    satGradient: 'linear-gradient(to right, #71717a, #a855f7)',
    lumGradient: 'linear-gradient(to right, #3b0764, #a855f7, #e9d5ff)',
  },
  {
    key: 'magenta',
    label: 'Magentas',
    center: 322,
    width: 34,
    color: '#ec4899',
    hueGradient: 'linear-gradient(to right, #a855f7, #ec4899, #ef4444)',
    satGradient: 'linear-gradient(to right, #71717a, #ec4899)',
    lumGradient: 'linear-gradient(to right, #500724, #ec4899, #fbcfe8)',
  },
];

export function hasHslAdjustments(adj: PhotoAdjustments): boolean {
  if (!adj.hsl) return false;
  for (const ch of HSL_CHANNELS) {
    const v = adj.hsl[ch.key];
    if (v && ((v.h || 0) !== 0 || (v.s || 0) !== 0 || (v.l || 0) !== 0)) {
      return true;
    }
  }
  return false;
}

export function hasCurveAdjustments(curve?: ToneCurveAdjust): boolean {
  if (!curve) return false;
  return (
    (curve.highlights || 0) !== 0 ||
    (curve.lights || 0) !== 0 ||
    (curve.darks || 0) !== 0 ||
    (curve.shadows || 0) !== 0 ||
    (curve.fade || 0) !== 0
  );
}

export function hasColorGradeAdjustments(adj: PhotoAdjustments): boolean {
  const cg = adj.colorGrade;
  if (!cg) return false;
  const s = cg.shadows;
  const m = cg.midtones;
  const h = cg.highlights;
  return (
    !!(s && (s.s > 0 || (s.l || 0) !== 0)) ||
    !!(m && (m.s > 0 || (m.l || 0) !== 0)) ||
    !!(h && (h.s > 0 || (h.l || 0) !== 0))
  );
}

/**
 * Returns true when any Photoshop Camera Raw–level pixel grading control is active.
 * Live preview automatically switches to a fast cached pixel-processed canvas when true.
 */
export function hasAdvancedAdjustments(adj: PhotoAdjustments): boolean {
  return (
    (adj.whites || 0) !== 0 ||
    (adj.blacks || 0) !== 0 ||
    (adj.dehaze || 0) !== 0 ||
    (adj.clarity || 0) !== 0 ||
    (adj.grain || 0) > 0 ||
    (!!adj.skinSmooth && adj.skinSmooth !== 'none') ||
    hasCurveAdjustments(adj.curve) ||
    hasHslAdjustments(adj) ||
    hasColorGradeAdjustments(adj)
  );
}

/**
 * Computes a soft, feathered skin-tone probability (0..1) in YCbCr color space.
 * Accurately targets face & skin tones while sparing hair, glasses, eyes, and bright yellow/red fabrics.
 */
export function computeSkinMaskWeight(r: number, g: number, b: number): number {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  if (y < 38 || y > 248) return 0;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

  // Center of natural skin cluster in YCbCr (covers light to deep Indian & global skin tones)
  const cbCenter = 104;
  const crCenter = 152;
  const cbRad = 26;
  const crRad = 24;
  const normDist = Math.hypot((cb - cbCenter) / cbRad, (cr - crCenter) / crRad);
  if (normDist >= 1.25) return 0;

  // Smooth feathered falloff (no hard seam around face, jawline, or yellow haldi background)
  const w = Math.max(0, Math.min(1, (1.25 - normDist) / 0.65));
  return w * w * (3 - 2 * w);
}

/**
 * Fast edge-preserving bilateral-style skin smoothing for live preview canvas.
 * Smooths pores, blemishes, and compression noise on faces while keeping eyes, brows, lips,
 * glasses, and hair razor sharp.
 */
export function applySkinSmoothToPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  level: 'light' | 'medium' | 'heavy'
): void {
  const strength = level === 'heavy' ? 0.82 : level === 'medium' ? 0.62 : 0.4;
  const radius = level === 'heavy' ? 4 : level === 'medium' ? 3 : 2;
  const edgeThreshold = level === 'heavy' ? 42 : level === 'medium' ? 34 : 26;

  // Two-pass separable box blur into a temp buffer (O(W*H), very fast on preview canvases)
  const len = width * height * 4;
  const horiz = new Uint8ClampedArray(len);
  const blur = new Uint8ClampedArray(len);

  for (let y = 0; y < height; y++) {
    const rowOff = y * width * 4;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let cnt = 0;
    for (let x = 0; x < Math.min(radius, width); x++) {
      const idx = rowOff + x * 4;
      sumR += data[idx];
      sumG += data[idx + 1];
      sumB += data[idx + 2];
      cnt++;
    }
    for (let x = 0; x < width; x++) {
      const addX = x + radius;
      if (addX < width) {
        const idx = rowOff + addX * 4;
        sumR += data[idx];
        sumG += data[idx + 1];
        sumB += data[idx + 2];
        cnt++;
      }
      const remX = x - radius - 1;
      if (remX >= 0) {
        const idx = rowOff + remX * 4;
        sumR -= data[idx];
        sumG -= data[idx + 1];
        sumB -= data[idx + 2];
        cnt--;
      }
      const out = rowOff + x * 4;
      horiz[out] = sumR / cnt;
      horiz[out + 1] = sumG / cnt;
      horiz[out + 2] = sumB / cnt;
      horiz[out + 3] = data[out + 3];
    }
  }

  for (let x = 0; x < width; x++) {
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let cnt = 0;
    for (let y = 0; y < Math.min(radius, height); y++) {
      const idx = (y * width + x) * 4;
      sumR += horiz[idx];
      sumG += horiz[idx + 1];
      sumB += horiz[idx + 2];
      cnt++;
    }
    for (let y = 0; y < height; y++) {
      const addY = y + radius;
      if (addY < height) {
        const idx = (addY * width + x) * 4;
        sumR += horiz[idx];
        sumG += horiz[idx + 1];
        sumB += horiz[idx + 2];
        cnt++;
      }
      const remY = y - radius - 1;
      if (remY >= 0) {
        const idx = (remY * width + x) * 4;
        sumR -= horiz[idx];
        sumG -= horiz[idx + 1];
        sumB -= horiz[idx + 2];
        cnt--;
      }
      const out = (y * width + x) * 4;
      blur[out] = sumR / cnt;
      blur[out + 1] = sumG / cnt;
      blur[out + 2] = sumB / cnt;
      blur[out + 3] = horiz[out + 3];
    }
  }

  for (let i = 0; i < len; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const skinW = computeSkinMaskWeight(r, g, b);
    if (skinW <= 0) continue;

    const br = blur[i];
    const bg = blur[i + 1];
    const bb = blur[i + 2];
    const diff = (Math.abs(r - br) + Math.abs(g - bg) + Math.abs(b - bb)) / 3;
    const edgeFade = Math.max(0, 1 - diff / edgeThreshold);
    const alpha = strength * skinW * edgeFade;
    if (alpha <= 0.005) continue;
    data[i] = Math.round(r * (1 - alpha) + br * alpha);
    data[i + 1] = Math.round(g * (1 - alpha) + bg * alpha);
    data[i + 2] = Math.round(b * (1 - alpha) + bb * alpha);
  }
}

/**
 * Precomputes a smooth 256-entry Tone Curve LUT from Shadows / Darks / Lights / Highlights / Fade.
 */
export function buildToneCurveLut(curve?: ToneCurveAdjust): Uint8Array | null {
  if (!hasCurveAdjustments(curve)) return null;
  const sh = (curve?.shadows || 0) / 100;
  const dk = (curve?.darks || 0) / 100;
  const lt = (curve?.lights || 0) / 100;
  const hi = (curve?.highlights || 0) / 100;
  const fade = Math.max(0, Math.min(1, (curve?.fade || 0) / 100));
  const lut = new Uint8Array(256);

  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    // Smooth overlapping Gaussian zone weights matching Camera Raw parametric curve
    const wSh = Math.exp(-Math.pow((x - 0.14) / 0.16, 2));
    const wDk = Math.exp(-Math.pow((x - 0.36) / 0.18, 2));
    const wLt = Math.exp(-Math.pow((x - 0.66) / 0.18, 2));
    const wHi = Math.exp(-Math.pow((x - 0.88) / 0.16, 2));
    let y = x + sh * 0.24 * wSh + dk * 0.22 * wDk + lt * 0.22 * wLt + hi * 0.24 * wHi;
    if (fade > 0) {
      // Lift black point smoothly (film matte look)
      y = fade * 0.18 + y * (1 - fade * 0.18);
    }
    lut[i] = Math.max(0, Math.min(255, Math.round(y * 255)));
  }
  return lut;
}

function hslToRgbOffsets(hueDeg: number, satPct: number): [number, number, number] {
  const s = Math.max(0, Math.min(1, satPct / 100));
  if (s <= 0) return [0, 0, 0];
  const h = ((hueDeg % 360) + 360) % 360;
  const c = s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  // Center tint around zero so it shifts hue without brightening neutral grays
  const avg = (r + g + b) / 3;
  return [(r - avg) * 90, (g - avg) * 90, (b - avg) * 90];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) * 0.5;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hueToRgbHelper(p: number, q: number, t: number): number {
  let tt = t;
  if (tt < 0) tt += 1;
  if (tt > 1) tt -= 1;
  if (tt < 1 / 6) return p + (q - p) * 6 * tt;
  if (tt < 1 / 2) return q;
  if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
  return p;
}

function hslToRgb(hDeg: number, s: number, l: number): [number, number, number] {
  const ss = Math.max(0, Math.min(1, s));
  const ll = Math.max(0, Math.min(1, l));
  if (ss === 0) {
    const v = Math.round(ll * 255);
    return [v, v, v];
  }
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss;
  const p = 2 * ll - q;
  return [
    Math.round(hueToRgbHelper(p, q, h + 1 / 3) * 255),
    Math.round(hueToRgbHelper(p, q, h) * 255),
    Math.round(hueToRgbHelper(p, q, h - 1 / 3) * 255),
  ];
}

function hueDistanceDeg(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

/**
 * Full unified pixel adjustment engine shared 1:1 between live canvas preview
 * and high-resolution 300 DPI JPEG/PSD export.
 */
export function applyAdjustmentsToPixelsShared(
  data: Uint8ClampedArray,
  adj: PhotoAdjustments
): void {
  const expGain = Math.max(0.15, 1 + adj.brightness / 100 + (adj.autoColor ? 0.04 : 0));
  const expLift = adj.brightness > 0 ? (adj.brightness / 100) * 14 : 0;
  const effContrast = adj.contrast + (adj.autoColor ? 9 : 0) + (adj.clarity || 0) * 0.28 + (adj.dehaze || 0) * 0.42;
  const clampedC = Math.max(-95, Math.min(95, effContrast));
  const cFactor = (259 * (clampedC * 2.55 + 255)) / (255 * (259 - clampedC * 2.55));
  const dehaze = (adj.dehaze || 0) / 100;
  const whites = (adj.whites || 0) / 100;
  const blacks = (adj.blacks || 0) / 100;
  const clarity = (adj.clarity || 0) / 100;
  const sat = Math.max(0, 1 + adj.saturation / 100 + (adj.autoColor ? 0.06 : 0) + dehaze * 0.22);
  const warmth = adj.warmth * 0.6;
  const tint = (adj.tint || 0) * 0.45;
  const highlights = (adj.highlights || 0) / 100;
  const shadows = (adj.shadows || 0) / 100;
  const vibrance = (adj.vibrance || 0) / 100 + (adj.autoColor ? 0.06 : 0);

  const curveLut = buildToneCurveLut(adj.curve);
  const doHsl = hasHslAdjustments(adj);
  const activeHsl = doHsl
    ? HSL_CHANNELS.map((ch) => ({
        center: ch.center,
        width: ch.width,
        h: adj.hsl?.[ch.key]?.h || 0,
        s: adj.hsl?.[ch.key]?.s || 0,
        l: adj.hsl?.[ch.key]?.l || 0,
      })).filter((c) => c.h !== 0 || c.s !== 0 || c.l !== 0)
    : [];

  const doGrade = hasColorGradeAdjustments(adj);
  const cgBal = ((adj.colorGrade?.balance || 0) / 100) * 0.28;
  const shRgb = doGrade && adj.colorGrade?.shadows ? hslToRgbOffsets(adj.colorGrade.shadows.h, adj.colorGrade.shadows.s) : [0, 0, 0];
  const mdRgb = doGrade && adj.colorGrade?.midtones ? hslToRgbOffsets(adj.colorGrade.midtones.h, adj.colorGrade.midtones.s) : [0, 0, 0];
  const hiRgb = doGrade && adj.colorGrade?.highlights ? hslToRgbOffsets(adj.colorGrade.highlights.h, adj.colorGrade.highlights.s) : [0, 0, 0];
  const shLum = (adj.colorGrade?.shadows?.l || 0) * 0.85;
  const mdLum = (adj.colorGrade?.midtones?.l || 0) * 0.85;
  const hiLum = (adj.colorGrade?.highlights?.l || 0) * 0.85;
  const grainAmt = Math.max(0, Math.min(1, (adj.grain || 0) / 100)) * 34;

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let bl = data[i + 2];

    // 1. Whites / Blacks & Dehaze black-point deepening
    if (whites !== 0 || blacks !== 0 || dehaze !== 0) {
      const lumN = (0.299 * r + 0.587 * g + 0.114 * bl) / 255;
      const whiteW = lumN * lumN;
      const blackW = (1 - lumN) * (1 - lumN);
      const shift = whites * whiteW * 68 + blacks * blackW * 68 - dehaze * blackW * 42;
      r += shift;
      g += shift;
      bl += shift;
    }

    // 2. Shadows & Highlights recovery/boost
    if (shadows !== 0 || highlights !== 0) {
      const lumNorm = (0.299 * r + 0.587 * g + 0.114 * bl) / 255;
      const shadowWeight = (1 - lumNorm) * (1 - lumNorm);
      const highWeight = lumNorm * lumNorm;
      const delta = shadows * shadowWeight * 90 + highlights * highWeight * 90;
      r += delta;
      g += delta;
      bl += delta;
    }

    // 3. Clarity midtone punch
    if (clarity !== 0) {
      const lumNorm = (0.299 * r + 0.587 * g + 0.114 * bl) / 255;
      const midW = Math.max(0, 1 - Math.abs(lumNorm - 0.5) * 2.2);
      const k = 1 + clarity * 0.45 * midW;
      r = (r - 128) * k + 128;
      g = (g - 128) * k + 128;
      bl = (bl - 128) * k + 128;
    }

    // 4. Exposure / Brightness
    if (adj.brightness !== 0 || adj.autoColor) {
      r = r * expGain + expLift;
      g = g * expGain + expLift;
      bl = bl * expGain + expLift;
    }

    // 5. Contrast
    if (clampedC !== 0) {
      r = cFactor * (r - 128) + 128;
      g = cFactor * (g - 128) + 128;
      bl = cFactor * (bl - 128) + 128;
    }

    // 6. Tone Curve LUT
    if (curveLut) {
      r = curveLut[Math.max(0, Math.min(255, Math.round(r)))];
      g = curveLut[Math.max(0, Math.min(255, Math.round(g)))];
      bl = curveLut[Math.max(0, Math.min(255, Math.round(bl)))];
    }

    // 7. Vibrance & Saturation
    const curLum = 0.299 * r + 0.587 * g + 0.114 * bl;
    if (vibrance !== 0) {
      const maxC = Math.max(r, g, bl);
      const minC = Math.min(r, g, bl);
      const amt = vibrance * (1 - Math.min(1, (maxC - minC) / 255));
      r = curLum + (r - curLum) * (1 + amt);
      g = curLum + (g - curLum) * (1 + amt);
      bl = curLum + (bl - curLum) * (1 + amt);
    }
    if (sat !== 1) {
      r = curLum + (r - curLum) * sat;
      g = curLum + (g - curLum) * sat;
      bl = curLum + (bl - curLum) * sat;
    }

    // 8. Warmth & Tint
    if (warmth !== 0) {
      r += warmth;
      bl -= warmth;
    }
    if (tint !== 0) {
      g -= tint;
      r += tint * 0.5;
      bl += tint * 0.5;
    }

    // 9. Photoshop Color Mixer (8-channel HSL!)
    if (activeHsl.length > 0) {
      const cr = Math.max(0, Math.min(255, r));
      const cg = Math.max(0, Math.min(255, g));
      const cb = Math.max(0, Math.min(255, bl));
      let [hh, ss, ll] = rgbToHsl(cr, cg, cb);
      if (ss > 0.03) {
        let dH = 0;
        let dS = 0;
        let dL = 0;
        for (let k = 0; k < activeHsl.length; k++) {
          const ch = activeHsl[k];
          const dist = hueDistanceDeg(hh, ch.center);
          if (dist < ch.width) {
            const w = Math.cos((dist / ch.width) * (Math.PI * 0.5));
            const smoothW = w * w * Math.min(1, ss * 3.5);
            dH += (ch.h / 100) * 32 * smoothW;
            dS += (ch.s / 100) * smoothW;
            dL += (ch.l / 100) * 0.28 * smoothW;
          }
        }
        if (dH !== 0 || dS !== 0 || dL !== 0) {
          hh = (hh + dH + 360) % 360;
          ss = Math.max(0, Math.min(1, ss * (1 + dS)));
          ll = Math.max(0, Math.min(1, ll + dL));
          const [nr, ng, nb] = hslToRgb(hh, ss, ll);
          r = nr;
          g = ng;
          bl = nb;
        }
      }
    }

    // 10. 3-Way Color Grading (Shadows / Midtones / Highlights + Balance)
    if (doGrade) {
      const lumN = Math.max(0, Math.min(1, (0.299 * r + 0.587 * g + 0.114 * bl) / 255));
      const pivot = 0.5 - cgBal;
      const wSh = Math.pow(Math.max(0, Math.min(1, (pivot - lumN) / Math.max(0.15, pivot))), 1.4);
      const wHi = Math.pow(Math.max(0, Math.min(1, (lumN - pivot) / Math.max(0.15, 1 - pivot))), 1.4);
      const wMd = Math.max(0, 1 - Math.abs(lumN - pivot) * 2.1);
      r += shRgb[0] * wSh + mdRgb[0] * wMd + hiRgb[0] * wHi + shLum * wSh + mdLum * wMd + hiLum * wHi;
      g += shRgb[1] * wSh + mdRgb[1] * wMd + hiRgb[1] * wHi + shLum * wSh + mdLum * wMd + hiLum * wHi;
      bl += shRgb[2] * wSh + mdRgb[2] * wMd + hiRgb[2] * wHi + shLum * wSh + mdLum * wMd + hiLum * wHi;
    }

    // 11. iPhone Photographic Looks + Pro Wedding LUT Presets
    if (adj.preset === 'iphone-vivid') {
      r *= 1.05; g *= 1.05; bl *= 1.05;
      const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
      r = 1.12 * (lum + (r - lum) * 1.24 - 128) + 128;
      g = 1.12 * (lum + (g - lum) * 1.24 - 128) + 128;
      bl = 1.12 * (lum + (bl - lum) * 1.24 - 128) + 128;
    } else if (adj.preset === 'iphone-vivid-warm') {
      r = r * 1.07 + 8; g = g * 1.04 + 2; bl = bl * 0.94 - 6;
      const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
      r = 1.1 * (lum + (r - lum) * 1.2 - 128) + 128;
      g = 1.1 * (lum + (g - lum) * 1.2 - 128) + 128;
      bl = 1.1 * (lum + (bl - lum) * 1.2 - 128) + 128;
    } else if (adj.preset === 'iphone-vivid-cool') {
      r = r * 0.98 - 2; g = g * 1.04 + 2; bl = bl * 1.1 + 10;
      const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
      r = 1.12 * (lum + (r - lum) * 1.18 - 128) + 128;
      g = 1.12 * (lum + (g - lum) * 1.18 - 128) + 128;
      bl = 1.12 * (lum + (bl - lum) * 1.18 - 128) + 128;
    } else if (adj.preset === 'iphone-dramatic') {
      const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
      r = 1.26 * ((lum + (r - lum) * 0.86) * 0.95 - 128) + 128;
      g = 1.26 * ((lum + (g - lum) * 0.86) * 0.95 - 128) + 128;
      bl = 1.26 * ((lum + (bl - lum) * 0.86) * 0.95 - 128) + 128;
    } else if (adj.preset === 'iphone-dramatic-warm') {
      const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
      r = 1.24 * ((lum + (r - lum) * 0.88) * 0.98 + 8 - 128) + 128;
      g = 1.24 * ((lum + (g - lum) * 0.88) * 0.96 + 2 - 128) + 128;
      bl = 1.24 * ((lum + (bl - lum) * 0.88) * 0.88 - 8 - 128) + 128;
    } else if (adj.preset === 'iphone-silvertone') {
      const gray = 1.2 * (0.299 * r + 0.587 * g + 0.114 * bl * 1.04 - 128) + 132;
      r = gray; g = gray; bl = gray;
    } else if (adj.preset === 'iphone-noir') {
      const gray = 1.42 * ((0.299 * r + 0.587 * g + 0.114 * bl) * 0.9 - 128) + 124;
      r = gray; g = gray; bl = gray;
    } else if (adj.preset === 'bw') {
      const gray = 0.299 * r + 0.587 * g + 0.114 * bl;
      r = gray; g = gray; bl = gray;
    } else if (adj.preset === 'sepia') {
      const tr = 0.393 * r + 0.769 * g + 0.189 * bl;
      const tg = 0.349 * r + 0.686 * g + 0.168 * bl;
      const tb = 0.272 * r + 0.534 * g + 0.131 * bl;
      r = tr; g = tg; bl = tb;
    } else if (adj.preset === 'warm' || adj.preset === 'royal-warm') {
      r += 16; g += 6; bl -= 14;
    } else if (adj.preset === 'cinematic-gold') {
      r = r * 1.06 + 8; g = g * 1.02 + 2; bl = bl * 0.92 - 6;
    } else if (adj.preset === 'pastel-airy') {
      r = r * 0.92 + 24; g = g * 0.93 + 22; bl = bl * 0.95 + 24;
    } else if (adj.preset === 'moody') {
      const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
      r = lum + (r - lum) * 0.82; g = lum + (g - lum) * 0.82; bl = lum + (bl - lum) * 0.88;
      r = 1.15 * (r - 128) + 122; g = 1.15 * (g - 128) + 122; bl = 1.15 * (bl - 128) + 124;
    } else if (adj.preset === 'matte-film') {
      r = r * 0.88 + 18; g = g * 0.88 + 17; bl = bl * 0.86 + 20;
    } else if (adj.preset === 'vivid') {
      const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
      r = lum + (r - lum) * 1.25; g = lum + (g - lum) * 1.25; bl = lum + (bl - lum) * 1.25;
    }

    // 12. Film Grain (proper integer hash — organic texture with zero vertical lining)
    if (grainAmt > 0) {
      let h = (i >> 2) + 0x9e3779b9;
      h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
      h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
      h ^= h >>> 16;
      const n = ((h & 0xffff) / 32767.5) - 1;
      const gDelta = n * grainAmt;
      r += gDelta; g += gDelta; bl += gDelta;
    }

    data[i] = Math.max(0, Math.min(255, r));
    data[i + 1] = Math.max(0, Math.min(255, g));
    data[i + 2] = Math.max(0, Math.min(255, bl));
  }
}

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
