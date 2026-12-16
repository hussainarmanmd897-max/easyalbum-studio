import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Crop,
  FlipHorizontal2,
  ImagePlus,
  Maximize2,
  Move,
  RotateCcw,
  RotateCw,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AlbumProject,
  AlbumSheet,
  AlbumTemplate,
  PhotoAdjustments,
  PhotoItem,
  SlotPlacement,
} from '../../shared/types';
import { mediaUrl } from '../media';

interface SheetCanvasProps {
  project: AlbumProject;
  sheet: AlbumSheet;
  template: AlbumTemplate | undefined;
  selectedSlotId: string | null;
  showGuides: boolean;
  onSelectSlot: (slotId: string) => void;
  onPickPhotoForSlot: (slotId: string) => void;
  onUpdatePlacement: (slotId: string, patch: Partial<SlotPlacement>) => void;
  onAssignPhotoToSlot: (slotId: string, photoId: string) => void;
  onSwapSlots: (slotA: string, slotB: string) => void;
  onSyncPhotoDimensions?: (photoId: string, width: number, height: number) => void;
}

function buildCssFilter(adj: PhotoAdjustments): string {
  const shadowLift = (adj.shadows || 0) * 0.2;
  const highBoost = (adj.highlights || 0) * 0.15;
  const b = 1 + (adj.brightness + shadowLift + highBoost) / 100 + (adj.autoColor ? 0.04 : 0);
  const c = 1 + adj.contrast / 100 + (adj.autoColor ? 0.08 : 0);
  const s = 1 + (adj.saturation + (adj.vibrance || 0) * 0.7) / 100 + (adj.autoColor ? 0.06 : 0);
  const parts = [`brightness(${b.toFixed(2)})`, `contrast(${c.toFixed(2)})`, `saturate(${s.toFixed(2)})`];
  if (adj.warmth > 0) parts.push(`sepia(${(adj.warmth / 160).toFixed(2)})`);
  if ((adj.tint || 0) !== 0) parts.push(`hue-rotate(${Math.round((adj.tint || 0) * 0.4)}deg)`);
  if (adj.preset === 'bw') parts.push('grayscale(1)');
  else if (adj.preset === 'sepia') parts.push('sepia(0.85)');
  else if (adj.preset === 'warm' || adj.preset === 'royal-warm') parts.push('sepia(0.24) saturate(1.14)');
  else if (adj.preset === 'cinematic-gold') parts.push('sepia(0.18) contrast(1.08) saturate(1.1)');
  else if (adj.preset === 'pastel-airy') parts.push('brightness(1.08) contrast(0.92) saturate(0.92)');
  else if (adj.preset === 'moody') parts.push('brightness(0.92) contrast(1.16) saturate(0.82)');
  else if (adj.preset === 'matte-film') parts.push('brightness(1.04) contrast(0.88) saturate(0.9)');
  else if (adj.preset === 'vivid') parts.push('saturate(1.28) contrast(1.08)');
  return parts.join(' ');
}

export const SheetCanvas: React.FC<SheetCanvasProps> = ({
  project,
  sheet,
  template,
  selectedSlotId,
  showGuides,
  onSelectSlot,
  onPickPhotoForSlot,
  onUpdatePlacement,
  onAssignPhotoToSlot,
  onSwapSlots,
  onSyncPhotoDimensions,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [boxSize, setBoxSize] = useState({ width: 800, height: 300 });
  const [dragHoverSlot, setDragHoverSlot] = useState<string | null>(null);
  const [isPanningSlotId, setIsPanningSlotId] = useState<string | null>(null);
  const [cropGuideMode, setCropGuideMode] = useState<boolean>(false);
  const [naturalSizes, setNaturalSizes] = useState<Record<string, { w: number; h: number }>>({});
  const dragPanRef = useRef<{
    slotId: string;
    startX: number;
    startY: number;
    initPanX: number;
    initPanY: number;
    slotPxW: number;
    slotPxH: number;
    maxPanX: number;
    maxPanY: number;
  } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setBoxSize({ width: rect.width, height: rect.height });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const photoMap = useMemo(
    () => new Map<string, PhotoItem>(project.photos.map((p) => [p.id, p])),
    [project.photos]
  );

  // Preserve native orientation & exact aspect ratio of Market PSDs (portrait Instagram, square, spread, etc.)
  const useTemplateDims = template?.source === 'market-psd' && template.widthPx > 0 && template.heightPx > 0;
  const targetRatio = useTemplateDims
    ? template.widthPx / Math.max(1, template.heightPx)
    : project.sizePreset.widthIn / Math.max(0.1, project.sizePreset.heightIn);
  const pad = boxSize.width < 540 ? 10 : 32;
  const availW = Math.max(200, boxSize.width - pad * 2);
  const availH = Math.max(120, boxSize.height - pad * 2);

  let canvasW = availW;
  let canvasH = canvasW / targetRatio;
  if (canvasH > availH) {
    canvasH = availH;
    canvasW = canvasH * targetRatio;
  }

  const tplDir = template ? template.psdFilePath.replace(/[\\/][^\\/]+$/, '') : '';
  const isMarketPsd = template?.source === 'market-psd';
  const sg = sheet.sheetGrade;
  const sheetFilterCss = sg
    ? [
        `brightness(${(1 + (sg.brightness || 0) / 100).toFixed(2)})`,
        `contrast(${(1 + (sg.contrast || 0) / 100).toFixed(2)})`,
        `saturate(${(1 + (sg.saturation || 0) / 100).toFixed(2)})`,
        (sg.warmth || 0) > 0 ? `sepia(${((sg.warmth || 0) / 160).toFixed(2)})` : '',
      ]
        .filter(Boolean)
        .join(' ')
    : undefined;

  const getOrientedPhotoSize = (photo: PhotoItem): { w: number; h: number } => {
    const nat = naturalSizes[photo.id];
    if (nat && nat.w > 0 && nat.h > 0) return nat;
    return { w: Math.max(1, photo.width), h: Math.max(1, photo.height) };
  };

  const handlePointerDown = (
    e: React.PointerEvent,
    slotId: string,
    placement: SlotPlacement | undefined,
    slotPxW: number,
    slotPxH: number
  ) => {
    e.stopPropagation();
    onSelectSlot(slotId);
    if (!placement?.photoId) return;
    const photo = photoMap.get(placement.photoId);
    let maxPanX = 1;
    let maxPanY = 1;
    if (photo) {
      const { w: imgW, h: imgH } = getOrientedPhotoSize(photo);
      const coverScale = Math.max(slotPxW / imgW, slotPxH / imgH);
      const finalScale = coverScale * Math.max(0.15, placement.zoom || 1);
      const drawW = imgW * finalScale;
      const drawH = imgH * finalScale;
      const rad = ((placement.rotation || 0) * Math.PI) / 180;
      const effW = Math.abs(drawW * Math.cos(rad)) + Math.abs(drawH * Math.sin(rad));
      const effH = Math.abs(drawW * Math.sin(rad)) + Math.abs(drawH * Math.cos(rad));
      maxPanX = Math.max(1, (effW - slotPxW) / Math.max(1, slotPxW));
      maxPanY = Math.max(1, (effH - slotPxH) / Math.max(1, slotPxH));
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragPanRef.current = {
      slotId,
      startX: e.clientX,
      startY: e.clientY,
      initPanX: placement.panX || 0,
      initPanY: placement.panY || 0,
      slotPxW,
      slotPxH,
      maxPanX,
      maxPanY,
    };
    setIsPanningSlotId(slotId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const state = dragPanRef.current;
    if (!state) return;
    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    const panX = Math.max(
      -state.maxPanX,
      Math.min(state.maxPanX, state.initPanX + dx / (state.slotPxW * 0.5))
    );
    const panY = Math.max(
      -state.maxPanY,
      Math.min(state.maxPanY, state.initPanY + dy / (state.slotPxH * 0.5))
    );
    onUpdatePlacement(state.slotId, { panX, panY });
  };

  const handlePointerUp = () => {
    dragPanRef.current = null;
    setIsPanningSlotId(null);
  };

  const selectedSlotPlacement = selectedSlotId ? sheet.placements[selectedSlotId] : undefined;
  const selectedSlotHasPhoto = !!(
    selectedSlotPlacement?.photoId && photoMap.has(selectedSlotPlacement.photoId)
  );
  const canSwap = template && template.slots.length > 1;

  const findNextSlotId = (slotId: string): string | null => {
    if (!template || template.slots.length < 2) return null;
    const idx = template.slots.findIndex((s) => s.id === slotId);
    return template.slots[(idx + 1) % template.slots.length].id;
  };

  if (!template) {
    return (
      <div
        ref={containerRef}
        className="flex h-full w-full items-center justify-center bg-zinc-950 text-xs text-zinc-500"
      >
        Select a template on the left to start designing this sheet.
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative flex h-full w-full items-center justify-center overflow-hidden bg-zinc-950/95 p-4"
    >
      {/* Sheet Paper Surface */}
      <div
        style={{ width: `${canvasW}px`, height: `${canvasH}px`, filter: sheetFilterCss }}
        className="relative overflow-hidden bg-zinc-900 shadow-[0_24px_70px_rgba(0,0,0,0.75)] ring-1 ring-zinc-700/80"
      >
        {/* 1. Template Background + Optional Custom Color Tint */}
        {template.backgroundLayerPath && (
          <img
            src={mediaUrl(template.backgroundLayerPath)}
            alt="Template Background"
            draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full object-fill select-none"
          />
        )}
        {!isMarketPsd && sheet.customBgColor && (
          <div
            style={{
              backgroundColor: sheet.customBgColor,
              opacity: typeof sheet.customBgOpacity === 'number' ? sheet.customBgOpacity : 0.85,
            }}
            className="pointer-events-none absolute inset-0"
          />
        )}

        {/* 2. Photo Slots */}
        {template.slots.map((slot, index) => {
          const leftPct = (slot.x / template.widthPx) * 100;
          const topPct = (slot.y / template.heightPx) * 100;
          const widthPct = (slot.width / template.widthPx) * 100;
          const heightPct = (slot.height / template.heightPx) * 100;

          const slotPxW = (slot.width / template.widthPx) * canvasW;
          const slotPxH = (slot.height / template.heightPx) * canvasH;

          const placement = sheet.placements[slot.id];
          const photo = placement?.photoId ? photoMap.get(placement.photoId) : undefined;
          const isSelected = selectedSlotId === slot.id;
          const isDragOver = dragHoverSlot === slot.id;

          const maskUrl = slot.maskFile ? mediaUrl(`${tplDir}/${slot.maskFile}`) : undefined;

          const refScale = canvasH / 3600;
          const borderPx = !isMarketPsd && placement?.borderWidth
            ? Math.max(1, placement.borderWidth * refScale)
            : 0;
          const cornerPx = !isMarketPsd && placement?.cornerRadius ? placement.cornerRadius * refScale : 0;
          const shadowPx = !isMarketPsd && placement?.shadowBlur ? placement.shadowBlur * refScale : 0;

          // Calculate cover-fit image dimensions using true EXIF-oriented px so UI matches exportEngine 1:1
          let imgStyle: React.CSSProperties = {};
          if (photo && placement) {
            const { w: imgW, h: imgH } = getOrientedPhotoSize(photo);
            const coverScale = Math.max(slotPxW / imgW, slotPxH / imgH);
            const finalScale = coverScale * Math.max(0.15, placement.zoom || 1);
            const drawW = imgW * finalScale;
            const drawH = imgH * finalScale;
            const offsetX = (placement.panX || 0) * (slotPxW * 0.5);
            const offsetY = (placement.panY || 0) * (slotPxH * 0.5);
            imgStyle = {
              width: `${drawW}px`,
              height: `${drawH}px`,
              maxWidth: 'none',
              maxHeight: 'none',
              left: '50%',
              top: '50%',
              transform: `translate(calc(-50% + ${offsetX}px), calc(-50% + ${offsetY}px)) rotate(${placement.rotation || 0}deg) scale(${placement.flipH ? -1 : 1}, ${placement.flipV ? -1 : 1})`,
              filter: buildCssFilter(placement.adjustments),
            };
          }

          return (
            <div
              key={slot.id}
              style={{
                left: `${leftPct}%`,
                top: `${topPct}%`,
                width: `${widthPct}%`,
                height: `${heightPct}%`,
                borderRadius: cornerPx > 0 ? `${cornerPx}px` : undefined,
                border: borderPx > 0 ? `${borderPx}px solid ${placement?.borderColor || '#ffffff'}` : undefined,
                boxShadow: shadowPx > 0 ? `0 ${Math.round(6 * refScale)}px ${shadowPx}px rgba(0,0,0,0.55)` : undefined,
                opacity: typeof placement?.opacity === 'number' ? placement.opacity : 1,
                WebkitMaskImage: maskUrl ? `url("${maskUrl}")` : undefined,
                maskImage: maskUrl ? `url("${maskUrl}")` : undefined,
                WebkitMaskSize: maskUrl ? '100% 100%' : undefined,
                maskSize: maskUrl ? '100% 100%' : undefined,
                WebkitMaskRepeat: 'no-repeat',
                maskRepeat: 'no-repeat',
              }}
              onClick={() => {
                onSelectSlot(slot.id);
                if (!photo) {
                  onPickPhotoForSlot(slot.id);
                }
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onPickPhotoForSlot(slot.id);
              }}
              onPointerDown={(e) => handlePointerDown(e, slot.id, placement, slotPxW, slotPxH)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onWheel={(e) => {
                if (!placement?.photoId) return;
                e.preventDefault();
                const delta = e.deltaY < 0 ? 0.08 : -0.08;
                const nextZoom = Math.max(0.2, Math.min(4, (placement.zoom || 1) + delta));
                onUpdatePlacement(slot.id, { zoom: Number(nextZoom.toFixed(2)) });
              }}
              draggable={!!photo}
              onDragStart={(e) => {
                if (photo && e.altKey) {
                  // Alt+Drag swaps between slots cleanly without interfering with Pan
                  e.dataTransfer.setData('application/x-album-slot', slot.id);
                } else {
                  e.preventDefault();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragHoverSlot(slot.id);
              }}
              onDragLeave={() => setDragHoverSlot(null)}
              onDrop={(e) => {
                e.preventDefault();
                setDragHoverSlot(null);
                const photoId = e.dataTransfer.getData('application/x-album-photo');
                const fromSlot = e.dataTransfer.getData('application/x-album-slot');
                if (photoId) {
                  onAssignPhotoToSlot(slot.id, photoId);
                } else if (fromSlot && fromSlot !== slot.id) {
                  onSwapSlots(fromSlot, slot.id);
                }
              }}
              className={`group touch-none absolute cursor-pointer overflow-hidden transition-shadow ${
                photo ? 'bg-transparent' : 'bg-zinc-800/45'
              }`}
            >
              {photo ? (
                <img
                  src={mediaUrl(photo.previewPath || photo.filePath, photo.previewPath ? undefined : 1400)}
                  alt={photo.fileName}
                  draggable={false}
                  decoding="async"
                  onLoad={(e) => {
                    const nw = e.currentTarget.naturalWidth;
                    const nh = e.currentTarget.naturalHeight;
                    if (nw > 0 && nh > 0) {
                      setNaturalSizes((prev) => {
                        const cur = prev[photo.id];
                        if (cur && cur.w === nw && cur.h === nh) return prev;
                        return { ...prev, [photo.id]: { w: nw, h: nh } };
                      });
                      if ((nw < nh) !== (photo.width < photo.height) && onSyncPhotoDimensions) {
                        onSyncPhotoDimensions(photo.id, photo.height, photo.width);
                      }
                    }
                  }}
                  style={imgStyle}
                  className="pointer-events-none absolute select-none"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-1 border border-dashed border-amber-400/50 bg-zinc-900/60 text-zinc-200 transition group-hover:border-amber-400 group-hover:bg-amber-500/10">
                  <ImagePlus className="h-6 w-6 text-amber-400" />
                  <span className="text-[11px] font-semibold text-amber-200">
                    Click to Add Photo
                  </span>
                  <span className="text-[9px] text-zinc-400">Frame {index + 1}</span>
                </div>
              )}

              {photo && (placement?.adjustments.vignette || 0) > 0 && (
                <div
                  style={{
                    background: `radial-gradient(circle, transparent 38%, rgba(0,0,0,${Math.min(0.85, ((placement.adjustments.vignette || 0) / 100) * 0.78).toFixed(2)}) 100%)`,
                  }}
                  className="pointer-events-none absolute inset-0"
                />
              )}

              {photo && (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onPickPhotoForSlot(slot.id);
                  }}
                  className="absolute right-1.5 top-1.5 z-10 rounded bg-black/75 px-2 py-0.5 text-[9px] font-semibold text-amber-200 opacity-0 transition hover:bg-amber-500 hover:text-zinc-950 group-hover:opacity-100"
                >
                  Change Photo
                </button>
              )}

              {/* Selection / Hover Ring */}
              <div
                className={`pointer-events-none absolute inset-0 transition ${
                  isDragOver
                    ? 'ring-3 ring-inset ring-emerald-400 bg-emerald-400/15'
                    : isSelected
                    ? 'ring-2 ring-inset ring-amber-400'
                    : 'ring-0 group-hover:ring-1 group-hover:ring-inset group-hover:ring-amber-300/60'
                }`}
              />

              {photo && isSelected && (
                <div className="pointer-events-none absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[9px] text-amber-200">
                  <Move className="h-2.5 w-2.5" />
                  Drag to pan • Wheel zoom
                </div>
              )}
            </div>
          );
        })}

        {/* 2b. Visual Crop Ghost Overflow while dragging/cropping a photo */}
        {(() => {
          const activeCropId = isPanningSlotId || (cropGuideMode ? selectedSlotId : null);
          if (!activeCropId || !template) return null;
          const slot = template.slots.find((s) => s.id === activeCropId);
          const placement = sheet.placements[activeCropId];
          const photo = placement?.photoId ? photoMap.get(placement.photoId) : undefined;
          if (!slot || !placement || !photo) return null;
          const leftPct = (slot.x / template.widthPx) * 100;
          const topPct = (slot.y / template.heightPx) * 100;
          const widthPct = (slot.width / template.widthPx) * 100;
          const heightPct = (slot.height / template.heightPx) * 100;
          const slotPxW = (slot.width / template.widthPx) * canvasW;
          const slotPxH = (slot.height / template.heightPx) * canvasH;
          const { w: imgW, h: imgH } = getOrientedPhotoSize(photo);
          const coverScale = Math.max(slotPxW / imgW, slotPxH / imgH);
          const finalScale = coverScale * Math.max(0.15, placement.zoom || 1);
          const drawW = imgW * finalScale;
          const drawH = imgH * finalScale;
          const offsetX = (placement.panX || 0) * (slotPxW * 0.5);
          const offsetY = (placement.panY || 0) * (slotPxH * 0.5);
          return (
            <div
              style={{
                left: `${leftPct}%`,
                top: `${topPct}%`,
                width: `${widthPct}%`,
                height: `${heightPct}%`,
              }}
              className="pointer-events-none absolute z-10 overflow-visible"
            >
              <img
                src={mediaUrl(photo.previewPath || photo.filePath, photo.previewPath ? undefined : 1400)}
                alt=""
                style={{
                  width: `${drawW}px`,
                  height: `${drawH}px`,
                  maxWidth: 'none',
                  maxHeight: 'none',
                  left: '50%',
                  top: '50%',
                  transform: `translate(calc(-50% + ${offsetX}px), calc(-50% + ${offsetY}px)) rotate(${placement.rotation || 0}deg) scale(${placement.flipH ? -1 : 1}, ${placement.flipV ? -1 : 1})`,
                }}
                className="absolute opacity-25 ring-1 ring-amber-400/70 select-none"
              />
            </div>
          );
        })()}

        {/* 3. Template Overlay Decor & Borders */}
        {template.overlayLayerPath && (
          <img
            src={mediaUrl(template.overlayLayerPath)}
            alt="Template Overlay"
            draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full object-fill select-none"
          />
        )}

        {/* 4. Text Overlays (pixel-exact PSD PNG when untouched, wrapped live text when edited) */}
        {sheet.textOverlays.map((t) => {
          if (!t.edited && t.imageFile && tplDir) {
            const leftPct = (t.boxX ?? Math.max(0, t.x - (t.boxWidth || 0.3) / 2)) * 100;
            const topPct = (t.boxY ?? Math.max(0, t.y - (t.boxHeight || 0.1) / 2)) * 100;
            const wPct = (t.boxWidth || 0.35) * 100;
            const hPct = (t.boxHeight || 0.1) * 100;
            return (
              <img
                key={t.id}
                src={mediaUrl(`${tplDir}/${t.imageFile}`)}
                alt={t.text}
                draggable={false}
                style={{
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  width: `${wPct}%`,
                  height: `${hPct}%`,
                }}
                className="pointer-events-none absolute object-contain select-none"
              />
            );
          }

          const scaleFactor = canvasH / 3600;
          const fontPx = Math.max(4, t.fontSize * scaleFactor);
          const posLeftPct =
            t.align === 'left' && typeof t.boxX === 'number'
              ? t.boxX * 100
              : t.align === 'right' && typeof t.boxX === 'number' && typeof t.boxWidth === 'number'
              ? (t.boxX + t.boxWidth) * 100
              : t.x * 100;
          const translateX =
            t.align === 'left' ? '0%' : t.align === 'right' ? '-100%' : '-50%';
          return (
            <div
              key={t.id}
              style={{
                left: `${posLeftPct}%`,
                top: `${t.y * 100}%`,
                maxWidth: `${(t.boxWidth ? Math.max(0.15, t.boxWidth) : 0.88) * 100}%`,
                fontSize: `${fontPx}px`,
                lineHeight: 1.32,
                fontFamily: `${t.fontFamily}, Georgia, serif`,
                color: t.color,
                fontWeight: t.bold ? 700 : 400,
                fontStyle: t.italic ? 'italic' : 'normal',
                textAlign: t.align,
                whiteSpace: 'pre-wrap',
                transform: `translate(${translateX}, -50%)`,
              }}
              className="pointer-events-none absolute break-words select-none"
            >
              {t.text}
            </div>
          );
        })}

        {/* 4b. Whole-Sheet Gradient Color Overlay */}
        {sg?.gradientEnabled && (
          <div
            style={{
              background: `linear-gradient(${sg.gradientAngle}deg, ${sg.gradientColorA}, ${sg.gradientColorB})`,
              opacity: sg.gradientOpacity,
              mixBlendMode: sg.gradientBlend,
            }}
            className="pointer-events-none absolute inset-0"
          />
        )}

        {/* 5. Center Fold & Bleed Safe Guides */}
        {showGuides && (
          <div className="pointer-events-none absolute inset-0">
            {/* Bleed / Safe zone */}
            <div
              style={{
                inset: useTemplateDims
                  ? '2.5%'
                  : `${(0.25 / project.sizePreset.heightIn) * 100}% ${(0.25 / project.sizePreset.widthIn) * 100}%`,
              }}
              className="absolute border border-dashed border-sky-400/50"
            />
            {(useTemplateDims
              ? template.widthPx > template.heightPx * 1.45
              : project.sizePreset.isSpread) && (
              <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 border-l border-dashed border-amber-400/80" />
            )}
          </div>
        )}
      </div>

      {/* Floating Quick-Edit & Crop Bar for Selected Filled Frame */}
      {selectedSlotId && selectedSlotHasPhoto && selectedSlotPlacement && (
        <div className="absolute bottom-2.5 left-1/2 z-20 flex max-w-[96%] -translate-x-1/2 items-center gap-1.5 overflow-x-auto whitespace-nowrap rounded-full border border-zinc-700/90 bg-zinc-900/95 px-3 py-1.5 text-[11px] shadow-2xl backdrop-blur-md">
          <button
            type="button"
            onClick={() => onPickPhotoForSlot(selectedSlotId)}
            className="rounded-full px-2 py-0.5 font-semibold text-amber-300 transition hover:bg-amber-500/15"
          >
            Change Photo
          </button>
          <span className="h-3.5 w-px bg-zinc-700" />
          <button
            type="button"
            onClick={() => setCropGuideMode((v) => !v)}
            className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
              cropGuideMode
                ? 'bg-amber-500 text-zinc-950'
                : 'text-zinc-300 hover:bg-zinc-800'
            }`}
            title="Show full photo crop bounds while adjusting"
          >
            <Crop className="h-3 w-3" />
            Crop
          </button>
          <div className="flex items-center gap-1 px-1">
            <ZoomOut className="h-3 w-3 text-zinc-400" />
            <input
              type="range"
              min={0.2}
              max={3.5}
              step={0.02}
              value={selectedSlotPlacement.zoom || 1}
              onChange={(e) =>
                onUpdatePlacement(selectedSlotId, { zoom: Number(e.target.value) })
              }
              title="Smooth Crop Zoom"
              className="h-1 w-20 cursor-pointer accent-amber-500 sm:w-24"
            />
            <ZoomIn className="h-3 w-3 text-zinc-400" />
          </div>
          <button
            type="button"
            onClick={() => {
              const slot = template?.slots.find((s) => s.id === selectedSlotId);
              const photo = selectedSlotPlacement.photoId
                ? photoMap.get(selectedSlotPlacement.photoId)
                : undefined;
              if (slot && photo && canvasW > 0 && template) {
                const slotPxW = (slot.width / template.widthPx) * canvasW;
                const slotPxH = (slot.height / template.heightPx) * canvasH;
                const { w: imgW, h: imgH } = getOrientedPhotoSize(photo);
                const coverS = Math.max(slotPxW / imgW, slotPxH / imgH);
                const containS = Math.min(slotPxW / imgW, slotPxH / imgH);
                const fitZoom = Number(Math.max(0.15, containS / Math.max(0.001, coverS)).toFixed(2));
                onUpdatePlacement(selectedSlotId, { zoom: fitZoom, panX: 0, panY: 0 });
              }
            }}
            className="flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800"
            title="Fit whole photo inside frame"
          >
            <Maximize2 className="h-3 w-3" />
            Fit
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdatePlacement(selectedSlotId, { zoom: 1, panX: 0, panY: 0, rotation: 0 })
            }
            className="flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800"
            title="Reset crop to default fill"
          >
            <RotateCcw className="h-3 w-3" />
            Fill
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdatePlacement(selectedSlotId, {
                rotation: ((selectedSlotPlacement.rotation || 0) + 90) % 360,
              })
            }
            className="rounded-full p-1 text-zinc-300 hover:bg-zinc-800"
            title="Rotate 90°"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdatePlacement(selectedSlotId, { flipH: !selectedSlotPlacement.flipH })
            }
            className={`rounded-full p-1 transition ${
              selectedSlotPlacement.flipH
                ? 'bg-amber-500/20 text-amber-300'
                : 'text-zinc-300 hover:bg-zinc-800'
            }`}
            title="Flip Horizontal"
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" />
          </button>
          {canSwap && (
            <button
              type="button"
              onClick={() => {
                const nextId = findNextSlotId(selectedSlotId);
                if (nextId) onSwapSlots(selectedSlotId, nextId);
              }}
              className="rounded-full p-1 text-zinc-300 hover:bg-zinc-800"
              title="Swap with next frame"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </button>
          )}
          <span className="h-3.5 w-px bg-zinc-700" />
          <button
            type="button"
            onClick={() => onUpdatePlacement(selectedSlotId, { photoId: null })}
            className="rounded-full p-1 text-zinc-400 hover:bg-red-500/15 hover:text-red-400"
            title="Remove photo from frame (Delete)"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
