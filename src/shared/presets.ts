import { AlbumSizePreset, PhotoAdjustments } from './types';

export const ALBUM_SIZE_PRESETS: AlbumSizePreset[] = [
  {
    id: '12x36',
    label: '12 × 36 in (Standard Spread)',
    widthIn: 36,
    heightIn: 12,
    dpi: 300,
    widthPx: 10800,
    heightPx: 3600,
    isSpread: true,
    description: 'Most popular Indian & classic wedding panoramic spread',
  },
  {
    id: '12x30',
    label: '12 × 30 in (Medium Spread)',
    widthIn: 30,
    heightIn: 12,
    dpi: 300,
    widthPx: 9000,
    heightPx: 3600,
    isSpread: true,
    description: 'Compact panoramic wedding album spread',
  },
  {
    id: '10x24',
    label: '10 × 24 in (Compact Spread)',
    widthIn: 24,
    heightIn: 10,
    dpi: 300,
    widthPx: 7200,
    heightPx: 3000,
    isSpread: true,
    description: 'Engagement, Haldi & boutique spread format',
  },
  {
    id: '8x24',
    label: '8 × 24 in (Slim Spread)',
    widthIn: 24,
    heightIn: 8,
    dpi: 300,
    widthPx: 7200,
    heightPx: 2400,
    isSpread: true,
    description: 'Mini wedding / birthday panoramic spread',
  },
  {
    id: '12x18',
    label: '12 × 18 in (Single Sheet)',
    widthIn: 18,
    heightIn: 12,
    dpi: 300,
    widthPx: 5400,
    heightPx: 3600,
    isSpread: false,
    description: 'Single-page poster / occasion portfolio sheet',
  },
  {
    id: '12x12',
    label: '12 × 12 in (Square Photobook)',
    widthIn: 12,
    heightIn: 12,
    dpi: 300,
    widthPx: 3600,
    heightPx: 3600,
    isSpread: false,
    description: 'Square fine-art wedding & anniversary page',
  },
  {
    id: '4x5-ig',
    label: 'Instagram Portrait (1080 × 1350)',
    widthIn: 3.6,
    heightIn: 4.5,
    dpi: 300,
    widthPx: 1080,
    heightPx: 1350,
    isSpread: false,
    description: '4:5 vertical portrait post for Instagram & social teasers',
  },
  {
    id: '9x16-story',
    label: 'Story / Reel Portrait (1080 × 1920)',
    widthIn: 3.6,
    heightIn: 6.4,
    dpi: 300,
    widthPx: 1080,
    heightPx: 1920,
    isSpread: false,
    description: '9:16 vertical story & WhatsApp invitation portrait',
  },
  {
    id: '18x12-portrait',
    label: '18 × 12 in (Portrait Sheet)',
    widthIn: 12,
    heightIn: 18,
    dpi: 300,
    widthPx: 3600,
    heightPx: 5400,
    isSpread: false,
    description: 'Full vertical portrait album or poster sheet',
  },
];

export function createCustomPreset(
  widthIn: number,
  heightIn: number,
  dpi = 300,
  isSpread = true
): AlbumSizePreset {
  return {
    id: `custom-${widthIn}x${heightIn}-${dpi}`,
    label: `${heightIn} × ${widthIn} in (Custom)`,
    widthIn,
    heightIn,
    dpi,
    widthPx: Math.round(widthIn * dpi),
    heightPx: Math.round(heightIn * dpi),
    isSpread,
    description: `Custom ${widthIn}×${heightIn} in @ ${dpi} DPI`,
  };
}

export function matchNearestSizePreset(widthPx: number, heightPx: number): string {
  const ratio = widthPx / Math.max(1, heightPx);
  let bestId = '12x36';
  let bestDiff = Infinity;
  for (const preset of ALBUM_SIZE_PRESETS) {
    const pRatio = preset.widthPx / preset.heightPx;
    const diff = Math.abs(ratio - pRatio);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestId = preset.id;
    }
  }
  return bestId;
}

export const DEFAULT_ADJUSTMENTS: PhotoAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  highlights: 0,
  shadows: 0,
  vibrance: 0,
  tint: 0,
  sharpness: 0,
  vignette: 0,
  preset: 'none',
  skinSmooth: 'none',
  autoColor: false,
};

export function getOrientation(width: number, height: number): 'landscape' | 'portrait' | 'square' {
  const ratio = width / Math.max(1, height);
  if (ratio > 1.12) return 'landscape';
  if (ratio < 0.89) return 'portrait';
  return 'square';
}
