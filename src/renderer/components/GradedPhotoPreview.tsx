import React, { useEffect, useRef } from 'react';
import {
  applyAdjustmentsToPixelsShared,
  applySkinSmoothToPixels,
} from '../../shared/photoEnhance';
import { PhotoAdjustments } from '../../shared/types';

interface GradedPhotoPreviewProps {
  src: string;
  adjustments: PhotoAdjustments;
  style: React.CSSProperties;
  className?: string;
  onNaturalSize?: (w: number, h: number) => void;
}

interface PixelTier {
  w: number;
  h: number;
  data: Uint8ClampedArray;
  smoothLevel?: string;
  smoothed?: Uint8ClampedArray;
}

/**
 * Two-tier adaptive live preview renderer matching `exportEngine.ts` 1:1:
 * - Renders instantaneously at ~640px during rapid slider dragging (60 FPS, zero lag).
 * - Automatically refines to crisp full-preview 1400px ~160ms after dragging stops (no lining when zoomed).
 * - Caches the skin-smoothed base buffer per `(src, level)` so color/HSL/curve drags skip re-blurring.
 */
export const GradedPhotoPreview: React.FC<GradedPhotoPreviewProps> = ({
  src,
  adjustments,
  style,
  className,
  onNaturalSize,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cacheRef = useRef<{
    src: string;
    fast: PixelTier;
    hi: PixelTier;
  } | null>(null);
  const rafRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const getSourcePixels = (tier: PixelTier, smoothLevel: string): Uint8ClampedArray => {
      if (!smoothLevel || smoothLevel === 'none') return tier.data;
      if (tier.smoothLevel === smoothLevel && tier.smoothed) {
        return tier.smoothed;
      }
      const copy = new Uint8ClampedArray(tier.data);
      applySkinSmoothToPixels(
        copy,
        tier.w,
        tier.h,
        smoothLevel as 'light' | 'medium' | 'heavy'
      );
      tier.smoothLevel = smoothLevel;
      tier.smoothed = copy;
      return copy;
    };

    const drawTier = (tier: PixelTier) => {
      const canvas = canvasRef.current;
      if (!canvas || cancelled || !mountedRef.current) return;
      if (canvas.width !== tier.w || canvas.height !== tier.h) {
        canvas.width = tier.w;
        canvas.height = tier.h;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const smoothLvl = adjustments.skinSmooth || 'none';
      const base = getSourcePixels(tier, smoothLvl);
      const out = new Uint8ClampedArray(base);
      applyAdjustmentsToPixelsShared(out, adjustments);
      ctx.putImageData(new ImageData(out, tier.w, tier.h), 0, 0);
    };

    const scheduleAdaptiveRender = (entry: { fast: PixelTier; hi: PixelTier }) => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);

      // Instant fast pass for smooth 60 FPS slider scrubbing
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        drawTier(entry.fast);
      });

      // Crisp 1400px refinement once user pauses dragging (~160ms)
      settleTimerRef.current = window.setTimeout(() => {
        settleTimerRef.current = null;
        if (!cancelled && mountedRef.current) {
          drawTier(entry.hi);
        }
      }, 160);
    };

    if (cacheRef.current && cacheRef.current.src === src) {
      scheduleAdaptiveRender(cacheRef.current);
      return () => {
        cancelled = true;
      };
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled || !mountedRef.current) return;
      const nw = img.naturalWidth;
      const nh = img.naturalHeight;
      if (nw > 0 && nh > 0) {
        onNaturalSize?.(nw, nh);
      }

      const buildTier = (maxDim: number): PixelTier => {
        const scale = Math.min(1, maxDim / Math.max(1, nw, nh));
        const w = Math.max(1, Math.round(nw * scale));
        const h = Math.max(1, Math.round(nh * scale));
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const octx = off.getContext('2d');
        if (!octx) return { w, h, data: new Uint8ClampedArray(w * h * 4) };
        octx.imageSmoothingEnabled = true;
        octx.imageSmoothingQuality = 'high';
        octx.drawImage(img, 0, 0, w, h);
        return { w, h, data: new Uint8ClampedArray(octx.getImageData(0, 0, w, h).data) };
      };

      const entry = {
        src,
        fast: buildTier(640),
        hi: buildTier(1400),
      };
      cacheRef.current = entry;
      // On initial photo load, render full crisp 1400px right away
      drawTier(entry.hi);
    };
    img.src = src;

    return () => {
      cancelled = true;
    };
  }, [src, adjustments, onNaturalSize]);

  // Strip CSS filter so we don't double-apply brightness/contrast/saturation on top of pixel output
  const cleanStyle: React.CSSProperties = { ...style, filter: undefined };
  return <canvas ref={canvasRef} style={cleanStyle} className={className} />;
};
