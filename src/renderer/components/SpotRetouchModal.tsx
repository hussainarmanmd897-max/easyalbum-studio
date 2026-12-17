import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, RotateCcw, Sparkles, Undo2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { applySpotHealsToImageData } from '../../shared/spotHeal';
import { PhotoItem, SkinSmoothLevel, SpotHealPoint } from '../../shared/types';
import { mediaUrl } from '../media';

interface SpotRetouchModalProps {
  photo: PhotoItem;
  initialSpots: SpotHealPoint[];
  initialSkinSmooth: SkinSmoothLevel;
  onSave: (spots: SpotHealPoint[], skinSmooth: SkinSmoothLevel) => void;
  onClose: () => void;
}

const BRUSH_PRESETS: Array<{ label: string; radius: number }> = [
  { label: 'Tiny', radius: 0.008 },
  { label: 'Small', radius: 0.015 },
  { label: 'Medium', radius: 0.025 },
  { label: 'Large', radius: 0.04 },
];

export const SpotRetouchModal: React.FC<SpotRetouchModalProps> = ({
  photo,
  initialSpots,
  initialSkinSmooth,
  onSave,
  onClose,
}) => {
  const [spots, setSpots] = useState<SpotHealPoint[]>(initialSpots);
  const [skinSmooth, setSkinSmooth] = useState<SkinSmoothLevel>(initialSkinSmooth || 'none');
  const [brushRadius, setBrushRadius] = useState<number>(0.015);
  const [zoom, setZoom] = useState<number>(1);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let alive = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (alive) setLoadedImg(img);
    };
    img.src = mediaUrl(photo.previewPath || photo.filePath, photo.previewPath ? undefined : 1400);
    return () => {
      alive = false;
    };
  }, [photo]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !loadedImg) return;
    const w = loadedImg.naturalWidth || loadedImg.width || 1000;
    const h = loadedImg.naturalHeight || loadedImg.height || 1000;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);
    if (skinSmooth !== 'none') {
      const pxBlur = skinSmooth === 'heavy' ? 3 : skinSmooth === 'medium' ? 2 : 1;
      ctx.filter = `blur(${pxBlur}px)`;
      ctx.drawImage(loadedImg, 0, 0, w, h);
      ctx.filter = 'none';
      ctx.globalAlpha = skinSmooth === 'heavy' ? 0.52 : skinSmooth === 'medium' ? 0.68 : 0.82;
      ctx.drawImage(loadedImg, 0, 0, w, h);
      ctx.globalAlpha = 1;
    } else {
      ctx.drawImage(loadedImg, 0, 0, w, h);
    }

    if (spots.length > 0) {
      const imgData = ctx.getImageData(0, 0, w, h);
      applySpotHealsToImageData(imgData.data, w, h, spots);
      ctx.putImageData(imgData, 0, 0);
    }
  }, [loadedImg, spots, skinSmooth]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0.005, Math.min(0.995, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0.005, Math.min(0.995, (e.clientY - rect.top) / Math.max(1, rect.height)));
    setSpots((prev) => [...prev, { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)), radius: brushRadius }]);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-sm">
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-100">
              <Sparkles className="h-4 w-4 text-sky-400" />
              Face Retouch &amp; Pimple Remover
            </h2>
            <p className="text-[11px] text-zinc-400">
              Tap directly on any pimple, acne mark, or blemish to heal it naturally at full 300 DPI resolution.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Retouch Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950/60 px-4 py-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-zinc-400">Spot Size:</span>
            {BRUSH_PRESETS.map((b) => (
              <button
                key={b.label}
                type="button"
                onClick={() => setBrushRadius(b.radius)}
                className={`rounded-md px-2 py-1 font-medium transition ${
                  brushRadius === b.radius
                    ? 'bg-sky-600 text-white'
                    : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                }`}
              >
                {b.label}
              </button>
            ))}

            <span className="ml-2 font-semibold text-zinc-400">Skin Smooth:</span>
            {(['none', 'light', 'medium', 'heavy'] as SkinSmoothLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setSkinSmooth(lvl)}
                className={`rounded-md px-2 py-1 capitalize transition ${
                  skinSmooth === lvl
                    ? 'bg-amber-500 font-semibold text-zinc-950'
                    : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                }`}
              >
                {lvl === 'none' ? 'Off' : lvl}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
              className="rounded border border-zinc-700 bg-zinc-800 p-1 text-zinc-200 hover:bg-zinc-700"
              title="Zoom Out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-10 text-center font-semibold text-zinc-300">{zoom}×</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3.5, Number((z + 0.5).toFixed(1))))}
              className="rounded border border-zinc-700 bg-zinc-800 p-1 text-zinc-200 hover:bg-zinc-700"
              title="Zoom In on Face"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={spots.length === 0}
              onClick={() => setSpots((prev) => prev.slice(0, -1))}
              className="ml-1 flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
            >
              <Undo2 className="h-3 w-3" />
              Undo ({spots.length})
            </button>
            <button
              type="button"
              disabled={spots.length === 0}
              onClick={() => setSpots([])}
              className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-zinc-300 hover:text-red-300 disabled:opacity-40"
            >
              <RotateCcw className="h-3 w-3" />
              Clear
            </button>
          </div>
        </div>

        {/* Zoomable Photo Canvas */}
        <div className="flex min-h-72 flex-1 items-center justify-center overflow-auto bg-zinc-950 p-4">
          {!loadedImg ? (
            <div className="text-xs text-zinc-500">Loading photo for retouch...</div>
          ) : (
            <div className="relative inline-block">
              <canvas
                ref={canvasRef}
                onClick={handleCanvasClick}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setHoverPos({
                    x: (e.clientX - rect.left) / Math.max(1, rect.width),
                    y: (e.clientY - rect.top) / Math.max(1, rect.height),
                  });
                }}
                onMouseLeave={() => setHoverPos(null)}
                style={{
                  maxHeight: zoom === 1 ? '60vh' : undefined,
                  maxWidth: zoom === 1 ? '100%' : undefined,
                  width: zoom > 1 ? `${Math.round(zoom * 560)}px` : undefined,
                  height: 'auto',
                }}
                className="cursor-crosshair rounded-lg shadow-xl ring-1 ring-zinc-700"
              />
              {hoverPos && (
                <div
                  style={{
                    left: `${hoverPos.x * 100}%`,
                    top: `${hoverPos.y * 100}%`,
                    width: `${Math.max(10, brushRadius * 200)}px`,
                    height: `${Math.max(10, brushRadius * 200)}px`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="pointer-events-none absolute rounded-full border-2 border-sky-400/90 bg-sky-400/15"
                />
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-zinc-800 px-4 py-3 text-xs">
          <span className="flex items-center gap-1.5 text-zinc-400">
            <Eraser className="h-3.5 w-3.5 text-sky-400" />
            {spots.length === 0
              ? 'Click blemishes to remove them cleanly'
              : `${spots.length} blemish spot(s) healed`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-700 px-3 py-1.5 text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onSave(spots, skinSmooth)}
              className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-1.5 font-bold text-zinc-950 hover:bg-amber-400"
            >
              <Check className="h-3.5 w-3.5" />
              Apply Retouch
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
