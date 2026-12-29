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

/**
 * Renders a crisp high-resolution cached pixel-processed canvas preview whenever
 * Photoshop Camera Raw–style adjustments or Skin Smooth are active — matching `exportEngine.ts` 1:1.
 */
export const GradedPhotoPreview: React.FC<GradedPhotoPreviewProps> = ({
  src,
  adjustments,
  style,
  className,
  onNaturalSize,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseCacheRef = useRef<{ src: string; w: number; h: number; data: Uint8ClampedArray } | null>(
    null
  );

  useEffect(() => {
    let cancelled = false;

    const renderPixels = (base: { w: number; h: number; data: Uint8ClampedArray }) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (canvas.width !== base.w || canvas.height !== base.h) {
        canvas.width = base.w;
        canvas.height = base.h;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const out = new Uint8ClampedArray(base.data);
      if (adjustments.skinSmooth && adjustments.skinSmooth !== 'none') {
        applySkinSmoothToPixels(out, base.w, base.h, adjustments.skinSmooth);
      }
      applyAdjustmentsToPixelsShared(out, adjustments);
      const imgData = new ImageData(out, base.w, base.h);
      ctx.putImageData(imgData, 0, 0);
    };

    if (baseCacheRef.current && baseCacheRef.current.src === src) {
      renderPixels(baseCacheRef.current);
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      const nw = img.naturalWidth;
      const nh = img.naturalHeight;
      if (nw > 0 && nh > 0) {
        onNaturalSize?.(nw, nh);
      }
      // Match full preview resolution (up to 1400px) so zooming never shows blocky lining!
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(1, nw, nh));
      const w = Math.max(1, Math.round(nw * scale));
      const h = Math.max(1, Math.round(nh * scale));
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const octx = off.getContext('2d');
      if (!octx) return;
      octx.imageSmoothingEnabled = true;
      octx.imageSmoothingQuality = 'high';
      octx.drawImage(img, 0, 0, w, h);
      const data = new Uint8ClampedArray(octx.getImageData(0, 0, w, h).data);
      baseCacheRef.current = { src, w, h, data };
      renderPixels(baseCacheRef.current);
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
