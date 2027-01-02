import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Bold,
  Copy,
  Crop,
  Eraser,
  FlipHorizontal2,
  Hand,
  ImagePlus,
  Layers,
  Lock,
  Maximize2,
  Move,
  Pipette,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
  Type,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { applySpotHealsToImageData } from '../../shared/spotHeal';
import { buildPhotoCssFilter, hasAdvancedAdjustments } from '../../shared/photoEnhance';
import { GradedPhotoPreview } from './GradedPhotoPreview';
import {
  buildHeartPolygonPoints,
  ResolvedSheetSlot,
  resolveEffectiveSlots,
  sheetUsesUnpackedElements,
} from '../../shared/sheetLayout';
import {
  AlbumProject,
  AlbumSheet,
  AlbumTemplate,
  CustomFontItem,
  DesignElement,
  PhotoAdjustments,
  PhotoItem,
  SlotPlacement,
  SlotTransformOverride,
  TextOverlay,
} from '../../shared/types';
import { mediaUrl } from '../media';

interface SheetCanvasProps {
  project: AlbumProject;
  sheet: AlbumSheet;
  template: AlbumTemplate | undefined;
  selectedSlotId: string | null;
  selectedSlotIds?: string[];
  selectedTextId?: string | null;
  selectedElementId?: string | null;
  designUnlocked?: boolean;
  customFonts?: CustomFontItem[];
  showGuides: boolean;
  replaceBoxMode?: boolean;
  onCancelReplaceBox?: () => void;
  onCreateTextAtBox?: (patch: Partial<TextOverlay>) => void;
  onSelectSlot: (slotId: string | null, multi?: boolean) => void;
  onSelectText?: (textId: string | null) => void;
  onSelectElement?: (elementId: string | null) => void;
  onPickPhotoForSlot: (slotId: string) => void;
  onUpdatePlacement: (slotId: string, patch: Partial<SlotPlacement>) => void;
  onUpdateSlotOverride?: (slotId: string, patch: Partial<SlotTransformOverride>) => void;
  onDeleteOrHideSlot?: (slotId: string) => void;
  onUpdateElement?: (elementId: string, patch: Partial<DesignElement>) => void;
  onDeleteElement?: (elementId: string) => void;
  onDuplicateElement?: (elementId: string) => void;
  onHideElementAcrossAll?: (el: DesignElement) => void;
  onUpdateTextOverlay?: (textId: string, patch: Partial<TextOverlay>) => void;
  onDeleteTextOverlay?: (textId: string) => void;
  onOpenTextTab?: () => void;
  onAssignPhotoToSlot: (slotId: string, photoId: string) => void;
  onSwapSlots: (slotA: string, slotB: string) => void;
  onSyncPhotoDimensions?: (photoId: string, width: number, height: number) => void;
}

function buildCssFilter(adj: PhotoAdjustments): string {
  return buildPhotoCssFilter(adj);
}

function renderShapeElementSvg(el: DesignElement, ew: number, eh: number, refScale: number) {
  const st = el.shapeType || 'rounded-rect';
  const fillPrimary = el.fillColor || '#d97706';
  const gradId = `elgrad-${el.id.replace(/[^a-z0-9_-]/gi, '')}`;
  const fill = el.fillGradientEnd ? `url(#${gradId})` : el.fillColor === 'transparent' ? 'none' : fillPrimary;
  const sw = Math.max(0, (el.strokeWidth ?? (st === 'gold-frame' ? 8 : 0)) * refScale);
  const stroke = sw > 0 ? el.strokeColor || '#fbbf24' : 'none';
  const w = Math.max(4, ew);
  const h = Math.max(4, eh);

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-full w-full overflow-visible"
      preserveAspectRatio="none"
    >
      {el.fillGradientEnd && (
        <defs>
          <linearGradient
            id={gradId}
            gradientTransform={`rotate(${el.gradientAngle ?? 135} 0.5 0.5)`}
          >
            <stop offset="0%" stopColor={fillPrimary} />
            <stop offset="100%" stopColor={el.fillGradientEnd} />
          </linearGradient>
        </defs>
      )}
      {st === 'line' ? (
        <rect
          x={0}
          y={h / 2 - Math.max(1, sw) / 2}
          width={w}
          height={Math.max(2, sw || 3)}
          fill={fill === 'none' ? fillPrimary : fill}
        />
      ) : st === 'circle' ? (
        <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill={fill} stroke={stroke} strokeWidth={sw} />
      ) : st === 'diamond' ? (
        <polygon
          points={`${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}`}
          fill={fill}
          stroke={stroke}
          strokeWidth={sw}
        />
      ) : st === 'heart' ? (
        <polygon
          points={buildHeartPolygonPoints(w, h)
            .map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`)
            .join(' ')}
          fill={fill}
          stroke={stroke}
          strokeWidth={sw}
        />
      ) : (
        <rect
          x={sw / 2}
          y={sw / 2}
          width={Math.max(1, w - sw)}
          height={Math.max(1, h - sw)}
          rx={st === 'rounded-rect' || st === 'gold-frame' ? Math.min(w / 2, h / 2, (el.cornerRadius ?? 28) * refScale) : 0}
          fill={st === 'gold-frame' ? 'none' : fill}
          stroke={stroke}
          strokeWidth={sw}
        />
      )}
    </svg>
  );
}

export const SheetCanvas: React.FC<SheetCanvasProps> = ({
  project,
  sheet,
  template,
  selectedSlotId,
  selectedSlotIds = [],
  selectedTextId,
  selectedElementId,
  designUnlocked = true,
  customFonts = [],
  showGuides,
  replaceBoxMode = false,
  onCancelReplaceBox,
  onCreateTextAtBox,
  onSelectSlot,
  onSelectText,
  onSelectElement,
  onPickPhotoForSlot,
  onUpdatePlacement,
  onUpdateSlotOverride,
  onDeleteOrHideSlot,
  onUpdateElement,
  onDeleteElement,
  onDuplicateElement,
  onHideElementAcrossAll,
  onUpdateTextOverlay,
  onDeleteTextOverlay,
  onOpenTextTab,
  onAssignPhotoToSlot,
  onSwapSlots,
  onSyncPhotoDimensions,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollWrapRef = useRef<HTMLDivElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const panSheetScrollRef = useRef<{
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const spaceHeldRef = useRef<boolean>(false);
  const pinchStateRef = useRef<{ startDist: number; startZoom: number } | null>(null);
  const quickTextInputRef = useRef<HTMLTextAreaElement>(null);
  const maskAlphaCacheRef = useRef<Map<string, { w: number; h: number; alpha: Uint8Array }>>(new Map());
  const [boxSize, setBoxSize] = useState({ width: 800, height: 300 });
  const [sheetZoom, setSheetZoom] = useState<number>(1);
  const [sheetZoomLocked, setSheetZoomLocked] = useState<boolean>(false);
  const [handPanMode, setHandPanMode] = useState<boolean>(false);
  const [spacePanActive, setSpacePanActive] = useState<boolean>(false);

  const applySheetZoom = (
    targetOrUpdater: number | ((cur: number) => number),
    focusClient?: { x: number; y: number }
  ) => {
    const wrap = scrollWrapRef.current;
    const oldZ = sheetZoom;
    const rawNext = typeof targetOrUpdater === 'function' ? targetOrUpdater(oldZ) : targetOrUpdater;
    const nextZ = Math.max(0.5, Math.min(5, Number(rawNext.toFixed(2))));
    if (wrap && nextZ !== oldZ) {
      const rect = wrap.getBoundingClientRect();
      // Zoom toward mouse pointer when provided (Photoshop-style); otherwise zoom toward viewport center
      const anchorX = focusClient ? focusClient.x - rect.left : wrap.clientWidth / 2;
      const anchorY = focusClient ? focusClient.y - rect.top : wrap.clientHeight / 2;
      const cxRatio = (wrap.scrollLeft + anchorX) / Math.max(1, wrap.scrollWidth);
      const cyRatio = (wrap.scrollTop + anchorY) / Math.max(1, wrap.scrollHeight);
      setSheetZoom(nextZ);
      requestAnimationFrame(() => {
        if (!scrollWrapRef.current) return;
        const nw = scrollWrapRef.current;
        nw.scrollLeft = Math.max(0, cxRatio * nw.scrollWidth - anchorX);
        nw.scrollTop = Math.max(0, cyRatio * nw.scrollHeight - anchorY);
      });
    } else {
      setSheetZoom(nextZ);
    }
    if (nextZ <= 1.01) setHandPanMode(false);
  };

  // Photoshop-style zoom keyboard shortcuts: Ctrl+ +/-, Ctrl+0 (Fit), Ctrl+1 (200%), Space (hold to pan)
  useEffect(() => {
    const isTyping = (target: EventTarget | null) => {
      const tag = (target as HTMLElement | null)?.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if (e.code === 'Space' && !e.repeat && !e.ctrlKey && !e.metaKey) {
        if (sheetZoom > 1.01) {
          e.preventDefault();
          spaceHeldRef.current = true;
          setSpacePanActive(true);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !sheetZoomLocked) {
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          applySheetZoom((z) => z + (z >= 2 ? 0.5 : 0.25));
        } else if (e.key === '-' || e.key === '_') {
          e.preventDefault();
          applySheetZoom((z) => z - (z > 2 ? 0.5 : 0.25));
        } else if (e.key === '0') {
          e.preventDefault();
          applySheetZoom(1);
        } else if (e.key === '1') {
          e.preventDefault();
          applySheetZoom(2);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceHeldRef.current = false;
        setSpacePanActive(false);
        panSheetScrollRef.current = null;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  });

  const zoomToSelectedSlot = () => {
    if (!selectedSlotId || !template || sheetZoomLocked) return;
    const slot = effectiveSlots.find((s) => s.id === selectedSlotId);
    if (!slot || !scrollWrapRef.current) return;
    const targetZ = Math.max(1.5, Math.min(3.5, Number((0.72 / Math.max(0.18, slot.width / template.widthPx)).toFixed(2))));
    const fx = (slot.x + slot.width / 2) / template.widthPx;
    const fy = (slot.y + slot.height / 2) / template.heightPx;
    setSheetZoom(targetZ);
    requestAnimationFrame(() => {
      const nw = scrollWrapRef.current;
      if (!nw) return;
      nw.scrollLeft = Math.max(0, fx * nw.scrollWidth - nw.clientWidth / 2);
      nw.scrollTop = Math.max(0, fy * nw.scrollHeight - nw.clientHeight / 2);
    });
  };
  const [dragHoverSlot, setDragHoverSlot] = useState<string | null>(null);
  const [isPanningSlotId, setIsPanningSlotId] = useState<string | null>(null);
  const [cropGuideMode, setCropGuideMode] = useState<boolean>(false);
  const [eyedropperTextId, setEyedropperTextId] = useState<string | null>(null);
  const [naturalSizes, setNaturalSizes] = useState<Record<string, { w: number; h: number }>>({});
  const [healedUrls, setHealedUrls] = useState<Record<string, string>>({});
  const [drawBoxRect, setDrawBoxRect] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  const tplDir = template ? template.psdFilePath.replace(/[\\/][^\\/]+$/, '') : '';

  const photoMap = useMemo(
    () => new Map<string, PhotoItem>(project.photos.map((p) => [p.id, p])),
    [project.photos]
  );

  const effectiveSlots = useMemo<ResolvedSheetSlot[]>(
    () => resolveEffectiveSlots(sheet, template),
    [sheet, template]
  );
  const unpackedActive = sheetUsesUnpackedElements(sheet, template);
  const belowElements = useMemo(
    () =>
      (sheet.elements || [])
        .filter((el) => !el.hidden && el.placementLayer === 'below-slots')
        .sort((a, b) => a.zOrder - b.zOrder),
    [sheet.elements]
  );
  const aboveElements = useMemo(
    () =>
      (sheet.elements || [])
        .filter((el) => !el.hidden && el.placementLayer === 'above-slots')
        .sort((a, b) => a.zOrder - b.zOrder),
    [sheet.elements]
  );

  // Preload lightweight 160x160 alpha hit-test grids for masked PSD slots & unpacked PNG elements
  // so transparent pixels never swallow clicks intended for photos or elements underneath.
  useEffect(() => {
    if (!template) return;
    let cancelled = false;
    const urlsToCache: string[] = [];
    for (const s of effectiveSlots) {
      if (s.maskFile) urlsToCache.push(mediaUrl(`${tplDir}/${s.maskFile}`));
    }
    for (const el of sheet.elements || []) {
      if (!el.hidden && el.kind === 'psd-layer' && el.imageFile && tplDir) {
        urlsToCache.push(mediaUrl(`${tplDir}/${el.imageFile}`));
      }
    }
    for (const mUrl of urlsToCache) {
      if (!mUrl || maskAlphaCacheRef.current.has(mUrl)) continue;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (cancelled) return;
        const sw = Math.min(160, Math.max(16, img.naturalWidth || 160));
        const sh = Math.min(160, Math.max(16, img.naturalHeight || 160));
        const c = document.createElement('canvas');
        c.width = sw;
        c.height = sh;
        const ctx = c.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, sw, sh);
        const rgba = ctx.getImageData(0, 0, sw, sh).data;
        const alpha = new Uint8Array(sw * sh);
        for (let i = 0; i < alpha.length; i++) {
          alpha[i] = rgba[i * 4 + 3];
        }
        maskAlphaCacheRef.current.set(mUrl, { w: sw, h: sh, alpha });
      };
      img.src = mUrl;
    }
    return () => {
      cancelled = true;
    };
  }, [template, effectiveSlots, sheet.elements, tplDir]);

  const isAlphaGridOpaqueAt = (
    mUrl: string | undefined,
    bx: number,
    by: number,
    bw: number,
    bh: number,
    px: number,
    py: number
  ): boolean => {
    if (px < bx || px > bx + bw || py < by || py > by + bh) return false;
    if (!mUrl) return true;
    const grid = maskAlphaCacheRef.current.get(mUrl);
    if (!grid) return true;
    const u = Math.max(0, Math.min(0.9999, (px - bx) / Math.max(0.0001, bw)));
    const v = Math.max(0, Math.min(0.9999, (py - by) / Math.max(0.0001, bh)));
    return grid.alpha[Math.floor(v * grid.h) * grid.w + Math.floor(u * grid.w)] >= 20;
  };

  const resolveHitSlotId = (preferredSlotId: string, clientX: number, clientY: number): string => {
    if (!template || !paperRef.current) return preferredSlotId;
    const rect = paperRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return preferredSlotId;
    const docX = ((clientX - rect.left) / rect.width) * template.widthPx;
    const docY = ((clientY - rect.top) / rect.height) * template.heightPx;

    const isSlotOpaqueAt = (s: ResolvedSheetSlot): boolean => {
      const mUrl = s.maskFile ? mediaUrl(`${tplDir}/${s.maskFile}`) : undefined;
      return isAlphaGridOpaqueAt(mUrl, s.x, s.y, s.width, s.height, docX, docY);
    };

    const pref = effectiveSlots.find((s) => s.id === preferredSlotId);
    if (pref && isSlotOpaqueAt(pref)) return pref.id;

    for (let i = effectiveSlots.length - 1; i >= 0; i--) {
      const s = effectiveSlots[i];
      if (isSlotOpaqueAt(s)) return s.id;
    }
    return preferredSlotId;
  };

  const findHitElementAt = (
    list: DesignElement[],
    clientX: number,
    clientY: number,
    skipFullBg = false
  ): DesignElement | null => {
    if (!paperRef.current) return null;
    const rect = paperRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;

    for (let i = list.length - 1; i >= 0; i--) {
      const el = list[i];
      if (el.hidden) continue;
      if (skipFullBg && el.width >= 0.94 && el.height >= 0.94) continue;
      if (el.kind === 'shape') {
        if (nx >= el.x && nx <= el.x + el.width && ny >= el.y && ny <= el.y + el.height) {
          return el;
        }
        continue;
      }
      const url = el.imageFile && tplDir ? mediaUrl(`${tplDir}/${el.imageFile}`) : undefined;
      if (isAlphaGridOpaqueAt(url, el.x, el.y, el.width, el.height, nx, ny)) {
        return el;
      }
    }
    return null;
  };

  // Render live healed preview data URLs for any placed photo that has pimple/spot heal points
  const spotHealSig = useMemo(
    () =>
      Object.entries(sheet.placements)
        .filter(([, pl]) => pl?.photoId && pl.spotHeals && pl.spotHeals.length > 0)
        .map(([sid, pl]) => `${sid}:${pl.photoId}:${JSON.stringify(pl.spotHeals)}`)
        .join('|'),
    [sheet.placements]
  );

  useEffect(() => {
    if (!spotHealSig) return;
    let cancelled = false;
    const entries = Object.entries(sheet.placements).filter(
      ([, pl]) => pl?.photoId && pl.spotHeals && pl.spotHeals.length > 0
    );
    for (const [sid, pl] of entries) {
      const photo = pl.photoId ? photoMap.get(pl.photoId) : undefined;
      if (!photo) continue;
      const cacheKey = `${sid}:${pl.photoId}:${JSON.stringify(pl.spotHeals)}`;
      if (healedUrls[cacheKey]) continue;

      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => {
        if (cancelled) return;
        const w = im.naturalWidth || im.width;
        const h = im.naturalHeight || im.height;
        if (!w || !h) return;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(im, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        applySpotHealsToImageData(imgData.data, w, h, pl.spotHeals);
        ctx.putImageData(imgData, 0, 0);
        const url = c.toDataURL('image/jpeg', 0.9);
        setHealedUrls((prev) => ({ ...prev, [cacheKey]: url }));
      };
      im.src = mediaUrl(photo.previewPath || photo.filePath, photo.previewPath ? undefined : 1400);
    }
    return () => {
      cancelled = true;
    };
  }, [spotHealSig, photoMap]);
  const dragTextRef = useRef<{
    textId: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    initX: number;
    initY: number;
    initBoxX: number;
    initBoxY: number;
    initBoxW: number;
    initBoxH: number;
  } | null>(null);
  const dragElemRef = useRef<{
    elementId: string;
    mode: 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'rotate';
    startX: number;
    startY: number;
    initX: number;
    initY: number;
    initW: number;
    initH: number;
    initRot: number;
  } | null>(null);
  const dragSlotGeomRef = useRef<{
    slotId: string;
    mode: 'move' | 'nw' | 'ne' | 'sw' | 'se';
    startX: number;
    startY: number;
    initX: number;
    initY: number;
    initW: number;
    initH: number;
  } | null>(null);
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

  // Preserve native orientation & exact aspect ratio of Market PSDs (portrait Instagram, square, spread, etc.)
  const useTemplateDims = template?.source === 'market-psd' && template.widthPx > 0 && template.heightPx > 0;
  const targetRatio = useTemplateDims
    ? template.widthPx / Math.max(1, template.heightPx)
    : project.sizePreset.widthIn / Math.max(0.1, project.sizePreset.heightIn);
  const pad = boxSize.width < 540 ? 10 : 32;
  const availW = Math.max(200, boxSize.width - pad * 2);
  const availH = Math.max(120, boxSize.height - pad * 2);

  let fitW = availW;
  let fitH = fitW / targetRatio;
  if (fitH > availH) {
    fitH = availH;
    fitW = fitH * targetRatio;
  }
  const canvasW = Math.max(120, Math.round(fitW * sheetZoom));
  const canvasH = Math.max(80, Math.round(fitH * sheetZoom));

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
    const isMultiKey = e.shiftKey || e.ctrlKey || e.metaKey;
    onSelectSlot(slotId, isMultiKey);
    if (isMultiKey || !placement?.photoId) return;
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

  const startElementDrag = (
    e: React.PointerEvent,
    el: DesignElement,
    mode: 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'rotate'
  ) => {
    if (!designUnlocked) return;
    e.stopPropagation();
    onSelectSlot(null);
    onSelectText?.(null);
    onSelectElement?.(el.id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragElemRef.current = {
      elementId: el.id,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      initX: el.x,
      initY: el.y,
      initW: el.width,
      initH: el.height,
      initRot: el.rotation || 0,
    };
  };

  const handleGlobalBoxDragMove = (e: React.PointerEvent) => {
    const elDrag = dragElemRef.current;
    if (elDrag && onUpdateElement) {
      const dx = (e.clientX - elDrag.startX) / Math.max(1, canvasW);
      const dy = (e.clientY - elDrag.startY) / Math.max(1, canvasH);
      if (elDrag.mode === 'move') {
        onUpdateElement(elDrag.elementId, {
          x: Number((elDrag.initX + dx).toFixed(4)),
          y: Number((elDrag.initY + dy).toFixed(4)),
        });
      } else if (elDrag.mode === 'rotate' && paperRef.current) {
        const rect = paperRef.current.getBoundingClientRect();
        const cx = rect.left + (elDrag.initX + elDrag.initW / 2) * rect.width;
        const cy = rect.top + (elDrag.initY + elDrag.initH / 2) * rect.height;
        const ang = Math.round((Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90);
        onUpdateElement(elDrag.elementId, { rotation: ((ang % 360) + 360) % 360 });
      } else {
        let nx = elDrag.initX;
        let ny = elDrag.initY;
        let nw = elDrag.initW;
        let nh = elDrag.initH;
        if (elDrag.mode.includes('e')) nw = Math.max(0.025, elDrag.initW + dx);
        if (elDrag.mode.includes('s')) nh = Math.max(0.025, elDrag.initH + dy);
        if (elDrag.mode.includes('w')) {
          nw = Math.max(0.025, elDrag.initW - dx);
          nx = elDrag.initX + (elDrag.initW - nw);
        }
        if (elDrag.mode.includes('n')) {
          nh = Math.max(0.025, elDrag.initH - dy);
          ny = elDrag.initY + (elDrag.initH - nh);
        }
        onUpdateElement(elDrag.elementId, {
          x: Number(nx.toFixed(4)),
          y: Number(ny.toFixed(4)),
          width: Number(nw.toFixed(4)),
          height: Number(nh.toFixed(4)),
        });
      }
      return true;
    }

    const slotDrag = dragSlotGeomRef.current;
    if (slotDrag && template && onUpdateSlotOverride) {
      const dxDoc = ((e.clientX - slotDrag.startX) / Math.max(1, canvasW)) * template.widthPx;
      const dyDoc = ((e.clientY - slotDrag.startY) / Math.max(1, canvasH)) * template.heightPx;
      if (slotDrag.mode === 'move') {
        onUpdateSlotOverride(slotDrag.slotId, {
          x: Math.round(slotDrag.initX + dxDoc),
          y: Math.round(slotDrag.initY + dyDoc),
        });
      } else {
        let nx = slotDrag.initX;
        let ny = slotDrag.initY;
        let nw = slotDrag.initW;
        let nh = slotDrag.initH;
        const minPx = Math.round(template.widthPx * 0.03);
        if (slotDrag.mode.includes('e')) nw = Math.max(minPx, slotDrag.initW + dxDoc);
        if (slotDrag.mode.includes('s')) nh = Math.max(minPx, slotDrag.initH + dyDoc);
        if (slotDrag.mode.includes('w')) {
          nw = Math.max(minPx, slotDrag.initW - dxDoc);
          nx = slotDrag.initX + (slotDrag.initW - nw);
        }
        if (slotDrag.mode.includes('n')) {
          nh = Math.max(minPx, slotDrag.initH - dyDoc);
          ny = slotDrag.initY + (slotDrag.initH - nh);
        }
        onUpdateSlotOverride(slotDrag.slotId, {
          x: Math.round(nx),
          y: Math.round(ny),
          width: Math.round(nw),
          height: Math.round(nh),
        });
      }
      return true;
    }
    return false;
  };

  const selectedSlotPlacement = selectedSlotId ? sheet.placements[selectedSlotId] : undefined;
  const selectedSlotHasPhoto = !!(
    selectedSlotPlacement?.photoId && photoMap.has(selectedSlotPlacement.photoId)
  );
  const canSwap = effectiveSlots.length > 1;

  const findNextSlotId = (slotId: string): string | null => {
    if (effectiveSlots.length < 2) return null;
    const idx = effectiveSlots.findIndex((s) => s.id === slotId);
    return effectiveSlots[(idx + 1) % effectiveSlots.length].id;
  };

  const sampleSheetColorsAt = async (
    points: Array<{ nx: number; ny: number }>
  ): Promise<{ bgHex: string; inkHex: string }> => {
    const fallback = { bgHex: '#ffffff', inkHex: '#18181b' };
    if (!template || points.length === 0) return fallback;
    try {
      const sampleW = 360;
      const sampleH = Math.max(80, Math.round((canvasH / Math.max(1, canvasW)) * sampleW));
      const c = document.createElement('canvas');
      c.width = sampleW;
      c.height = sampleH;
      const ctx = c.getContext('2d');
      if (!ctx) return fallback;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, sampleW, sampleH);
      const loadImg = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const im = new Image();
          im.crossOrigin = 'anonymous';
          im.onload = () => resolve(im);
          im.onerror = reject;
          im.src = src;
        });
      if (template.backgroundLayerPath) {
        try {
          ctx.drawImage(await loadImg(mediaUrl(template.backgroundLayerPath)), 0, 0, sampleW, sampleH);
        } catch {
          // ignore
        }
      }
      if (template.overlayLayerPath) {
        try {
          ctx.drawImage(await loadImg(mediaUrl(template.overlayLayerPath)), 0, 0, sampleW, sampleH);
        } catch {
          // ignore
        }
      }
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      for (const pt of points) {
        const px = Math.min(sampleW - 1, Math.max(0, Math.round(pt.nx * sampleW)));
        const py = Math.min(sampleH - 1, Math.max(0, Math.round(pt.ny * sampleH)));
        const d = ctx.getImageData(px, py, 1, 1).data;
        rSum += d[0];
        gSum += d[1];
        bSum += d[2];
      }
      const r = Math.round(rSum / points.length);
      const g = Math.round(gSum / points.length);
      const b = Math.round(bSum / points.length);
      const bgHex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      return { bgHex, inkHex: lum < 145 ? '#ffffff' : '#18181b' };
    } catch {
      return fallback;
    }
  };

  const handlePickSheetColorAtEvent = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (!eyedropperTextId || !paperRef.current) return;
    e.stopPropagation();
    const rect = paperRef.current.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    const targetId = eyedropperTextId;
    setEyedropperTextId(null);
    const { bgHex } = await sampleSheetColorsAt([{ nx, ny }]);
    onUpdateTextOverlay?.(targetId, { coverBgColor: bgHex });
  };

  const finalizeReplaceBox = async (rect: { x1: number; y1: number; x2: number; y2: number }) => {
    setDrawBoxRect(null);
    onCancelReplaceBox?.();
    if (!onCreateTextAtBox) return;

    const minX = Math.min(rect.x1, rect.x2);
    const maxX = Math.max(rect.x1, rect.x2);
    const minY = Math.min(rect.y1, rect.y2);
    const maxY = Math.max(rect.y1, rect.y2);
    const dragged = maxX - minX > 0.02 || maxY - minY > 0.02;

    const bw = dragged ? Math.max(0.05, Math.min(0.85, maxX - minX)) : 0.16;
    const bh = dragged ? Math.max(0.03, Math.min(0.5, maxY - minY)) : 0.075;
    const cx = Math.max(0.04, Math.min(0.96, dragged ? (minX + maxX) / 2 : rect.x1));
    const cy = Math.max(0.04, Math.min(0.96, dragged ? (minY + maxY) / 2 : rect.y1));
    const bx = Math.max(0, cx - bw / 2);
    const by = Math.max(0, cy - bh / 2);

    // Sample slightly outside left, right, top & bottom border of box to match ribbon/paper seamlessly
    const padX = 0.008;
    const padY = 0.008;
    const { bgHex, inkHex } = await sampleSheetColorsAt([
      { nx: Math.max(0, bx - padX), ny: cy },
      { nx: Math.min(1, bx + bw + padX), ny: cy },
      { nx: cx, ny: Math.max(0, by - padY) },
      { nx: cx, ny: Math.min(1, by + bh + padY) },
    ]);

    const fontSize = Math.max(24, Math.min(180, Math.round(bh * 3600 * 0.42)));
    onCreateTextAtBox({
      text: 'Client Name',
      x: Number(cx.toFixed(4)),
      y: Number(cy.toFixed(4)),
      boxX: Number(bx.toFixed(4)),
      boxY: Number(by.toFixed(4)),
      boxWidth: Number(bw.toFixed(4)),
      boxHeight: Number(bh.toFixed(4)),
      coverBgColor: bgHex,
      color: inkHex,
      fontSize,
      edited: true,
    });
    setTimeout(() => quickTextInputRef.current?.focus(), 60);
  };

  const selectedTextOverlay = selectedTextId
    ? sheet.textOverlays.find((t) => t.id === selectedTextId)
    : undefined;
  const selectedElement = selectedElementId
    ? (sheet.elements || []).find((el) => el.id === selectedElementId && !el.hidden)
    : undefined;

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
      className="relative h-full w-full overflow-hidden bg-zinc-950/95"
    >
      {/* Top-Right Sheet Workspace Zoom Bar (slider, presets, Focus Slot, Lock, Space+Drag Pan) */}
      <div className="absolute right-3 top-2.5 z-30 flex max-w-[95%] items-center gap-1 rounded-full border border-zinc-700/90 bg-zinc-900/95 px-2.5 py-1 text-[11px] shadow-xl backdrop-blur-md">
        <button
          type="button"
          onClick={() => setSheetZoomLocked((v) => !v)}
          className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold transition ${
            sheetZoomLocked
              ? 'bg-amber-500 text-zinc-950'
              : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
          }`}
          title={
            sheetZoomLocked
              ? 'Sheet zoom locked — click to unlock sheet zoom'
              : 'Lock current sheet zoom so zooming/scrolling photos never shifts the sheet'
          }
        >
          {sheetZoomLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
          <span className="hidden sm:inline">{sheetZoomLocked ? 'Locked' : 'Lock'}</span>
        </button>
        <button
          type="button"
          disabled={sheetZoomLocked}
          onClick={() => applySheetZoom((z) => z - (z > 2 ? 0.5 : 0.25))}
          className="rounded-full p-1 text-zinc-300 hover:bg-zinc-800 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-35"
          title="Zoom out sheet (Ctrl + -)"
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
        <input
          type="range"
          min={50}
          max={500}
          step={5}
          disabled={sheetZoomLocked}
          value={Math.round(sheetZoom * 100)}
          onChange={(e) => applySheetZoom(Number(e.target.value) / 100)}
          title="Drag to smoothly zoom sheet (50% – 500%)"
          className="hidden h-1 w-20 cursor-pointer accent-amber-500 disabled:cursor-not-allowed disabled:opacity-35 md:block"
        />
        <button
          type="button"
          disabled={sheetZoomLocked}
          onClick={() => applySheetZoom(1)}
          title="Click to reset zoom to Fit (Ctrl + 0)"
          className="min-w-11 rounded-full px-1 py-0.5 text-center font-semibold text-zinc-100 hover:bg-zinc-800 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {Math.round(sheetZoom * 100)}%
        </button>
        <button
          type="button"
          disabled={sheetZoomLocked}
          onClick={() => applySheetZoom((z) => z + (z >= 2 ? 0.5 : 0.25))}
          className="rounded-full p-1 text-zinc-300 hover:bg-zinc-800 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-35"
          title="Zoom in sheet up to 500% (Ctrl + Wheel or Ctrl + +)"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
        {([1, 1.5, 2.5, 4] as const).map((preset) => (
          <button
            key={preset}
            type="button"
            disabled={sheetZoomLocked}
            onClick={() => applySheetZoom(preset)}
            className={`hidden rounded-full px-1.5 py-0.5 text-[10px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-35 lg:inline ${
              Math.abs(sheetZoom - preset) < 0.05
                ? 'bg-amber-500 text-zinc-950'
                : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
            }`}
          >
            {preset === 1 ? 'Fit' : `${Math.round(preset * 100)}%`}
          </button>
        ))}
        {selectedSlotId && !sheetZoomLocked && (
          <button
            type="button"
            onClick={zoomToSelectedSlot}
            className="flex items-center gap-1 rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-semibold text-amber-300 transition hover:bg-amber-500 hover:text-zinc-950"
            title="Zoom directly onto the selected photo frame"
          >
            <Maximize2 className="h-3 w-3" />
            <span className="hidden sm:inline">Focus</span>
          </button>
        )}
        {sheetZoom > 1.01 && (
          <button
            type="button"
            onClick={() => setHandPanMode((v) => !v)}
            className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
              handPanMode || spacePanActive
                ? 'bg-sky-500 text-zinc-950'
                : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
            }`}
            title="Hand tool: drag anywhere to scroll across zoomed sheet (or hold Space / middle-mouse drag)"
          >
            <Hand className="h-3 w-3" />
            <span className="hidden sm:inline">Pan</span>
          </button>
        )}
      </div>

      <div
        ref={scrollWrapRef}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            if (sheetZoomLocked) return;
            const step = sheetZoom >= 2 ? 0.3 : 0.15;
            const delta = e.deltaY < 0 ? step : -step;
            applySheetZoom((z) => z + delta, { x: e.clientX, y: e.clientY });
          }
        }}
        onTouchStart={(e) => {
          if (e.touches.length === 2 && !sheetZoomLocked) {
            const dx = e.touches[0].clientX - e.touches[1].clientX;
            const dy = e.touches[0].clientY - e.touches[1].clientY;
            pinchStateRef.current = { startDist: Math.hypot(dx, dy), startZoom: sheetZoom };
          }
        }}
        onTouchMove={(e) => {
          const ps = pinchStateRef.current;
          if (e.touches.length === 2 && ps && !sheetZoomLocked) {
            const dx = e.touches[0].clientX - e.touches[1].clientX;
            const dy = e.touches[0].clientY - e.touches[1].clientY;
            const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
            const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
            const ratio = Math.hypot(dx, dy) / Math.max(1, ps.startDist);
            applySheetZoom(ps.startZoom * ratio, { x: midX, y: midY });
          }
        }}
        onTouchEnd={() => {
          pinchStateRef.current = null;
        }}
        onPointerDown={(e) => {
          if ((handPanMode || spaceHeldRef.current || e.button === 1) && scrollWrapRef.current) {
            e.preventDefault();
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            panSheetScrollRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              scrollLeft: scrollWrapRef.current.scrollLeft,
              scrollTop: scrollWrapRef.current.scrollTop,
            };
          }
        }}
        onPointerMove={(e) => {
          const ps = panSheetScrollRef.current;
          if (ps && scrollWrapRef.current) {
            scrollWrapRef.current.scrollLeft = ps.scrollLeft - (e.clientX - ps.startX);
            scrollWrapRef.current.scrollTop = ps.scrollTop - (e.clientY - ps.startY);
          }
        }}
        onPointerUp={() => {
          panSheetScrollRef.current = null;
        }}
        className={`h-full w-full overflow-auto ${handPanMode || spacePanActive ? 'cursor-grab active:cursor-grabbing' : ''}`}
      >
        <div className="flex min-h-full min-w-full p-6 pb-20 sm:p-8 sm:pb-20">
      {/* Sheet Paper Surface (m-auto lets all 4 zoomed edges scroll cleanly without left/top clip!) */}
      <div
        ref={paperRef}
        onPointerMove={(e) => {
          if (handPanMode || spaceHeldRef.current || panSheetScrollRef.current) return;
          void handleGlobalBoxDragMove(e);
        }}
        onPointerUp={() => {
          dragElemRef.current = null;
          dragSlotGeomRef.current = null;
        }}
        onPointerDown={(e) => {
          if (handPanMode || spaceHeldRef.current || e.button === 1 || eyedropperTextId || !designUnlocked) return;
          const aboveHit = findHitElementAt(aboveElements, e.clientX, e.clientY);
          if (aboveHit) {
            startElementDrag(e, aboveHit, 'move');
            return;
          }
          const belowHit = findHitElementAt(belowElements, e.clientX, e.clientY, true);
          if (belowHit) {
            startElementDrag(e, belowHit, 'move');
          }
        }}
        onClick={(e) => {
          if (handPanMode) return;
          if (eyedropperTextId) {
            void handlePickSheetColorAtEvent(e);
            return;
          }
          if (designUnlocked) {
            const aboveHit = findHitElementAt(aboveElements, e.clientX, e.clientY);
            if (aboveHit) {
              onSelectSlot(null);
              onSelectText?.(null);
              onSelectElement?.(aboveHit.id);
              return;
            }
            const belowHit = findHitElementAt(belowElements, e.clientX, e.clientY, true);
            if (belowHit) {
              onSelectSlot(null);
              onSelectText?.(null);
              onSelectElement?.(belowHit.id);
              return;
            }
          }
          onSelectText?.(null);
          onSelectElement?.(null);
        }}
        style={{
          width: `${canvasW}px`,
          height: `${canvasH}px`,
          filter: sheetFilterCss,
          cursor: handPanMode ? 'grab' : eyedropperTextId ? 'crosshair' : undefined,
        }}
        className={`relative m-auto shrink-0 overflow-hidden bg-zinc-900 shadow-[0_24px_70px_rgba(0,0,0,0.75)] ring-1 ring-zinc-700/80 ${
          handPanMode ? 'pointer-events-none' : ''
        }`}
      >
        {/* 1. Template Background + Optional Custom Color Tint */}
        {!unpackedActive && template.backgroundLayerPath && (
          <img
            src={mediaUrl(template.backgroundLayerPath)}
            alt="Template Background"
            draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full object-fill select-none"
          />
        )}
        {sheet.customBgColor && (
          <div
            style={{
              backgroundColor: sheet.customBgColor,
              opacity: typeof sheet.customBgOpacity === 'number' ? sheet.customBgOpacity : 0.85,
            }}
            className="pointer-events-none absolute inset-0"
          />
        )}

        {/* 1b. Below-Slot Editable Design Elements (PSD Background Art + Canva Shapes) */}
        {belowElements.map((el) => {
          const isElSelected = designUnlocked && selectedElementId === el.id;
          const ew = el.width * canvasW;
          const eh = el.height * canvasH;
          const refScale = canvasH / 3600;
          return (
            <div
              key={el.id}
              style={{
                left: `${el.x * 100}%`,
                top: `${el.y * 100}%`,
                width: `${el.width * 100}%`,
                height: `${el.height * 100}%`,
                opacity: el.opacity ?? 1,
                mixBlendMode: el.blendMode || 'normal',
                filter:
                  (el.shadowBlur || 0) > 0
                    ? `drop-shadow(0 ${Math.round(4 * refScale)}px ${Math.max(1, (el.shadowBlur || 0) * refScale)}px rgba(0,0,0,0.45))`
                    : undefined,
                transform: `rotate(${el.rotation || 0}deg) scale(${el.flipH ? -1 : 1}, ${el.flipV ? -1 : 1})`,
              }}
              onPointerDown={(e) => {
                if (!designUnlocked || (el.width >= 0.94 && el.height >= 0.94 && !isElSelected)) return;
                startElementDrag(e, el, 'move');
              }}
              className={`absolute touch-none select-none ${
                designUnlocked && (el.width < 0.94 || el.height < 0.94 || isElSelected)
                  ? 'cursor-move'
                  : 'pointer-events-none'
              } ${isElSelected ? 'ring-2 ring-sky-400' : ''}`}
            >
              {el.kind === 'psd-layer' && el.imageFile && tplDir ? (
                <img
                  src={mediaUrl(`${tplDir}/${el.imageFile}`)}
                  alt={el.name}
                  draggable={false}
                  className="pointer-events-none h-full w-full object-fill select-none"
                />
              ) : (
                renderShapeElementSvg(el, ew, eh, refScale)
              )}
            </div>
          );
        })}

        {/* 2. Photo Slots (with per-sheet Move, Resize, Rotate & Extra Frames) */}
        {effectiveSlots.map((slot, index) => {
          const leftPct = (slot.x / template.widthPx) * 100;
          const topPct = (slot.y / template.heightPx) * 100;
          const widthPct = (slot.width / template.widthPx) * 100;
          const heightPct = (slot.height / template.heightPx) * 100;

          const slotPxW = (slot.width / template.widthPx) * canvasW;
          const slotPxH = (slot.height / template.heightPx) * canvasH;

          const placement = sheet.placements[slot.id];
          const photo = placement?.photoId ? photoMap.get(placement.photoId) : undefined;
          const isSelected = selectedSlotId === slot.id;
          const isMultiSelected = selectedSlotIds.length > 1 && selectedSlotIds.includes(slot.id);
          const isDragOver = dragHoverSlot === slot.id;

          const maskUrl = slot.maskFile ? mediaUrl(`${tplDir}/${slot.maskFile}`) : undefined;

          const refScale = canvasH / 3600;
          const borderPx = placement?.borderWidth
            ? Math.max(1, placement.borderWidth * refScale)
            : 0;
          const cornerPx = placement?.cornerRadius ? placement.cornerRadius * refScale : 0;
          const shadowPx = placement?.shadowBlur ? placement.shadowBlur * refScale : 0;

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
            <React.Fragment key={slot.id}>
              {slot.backdropFile && (
                <img
                  src={mediaUrl(`${tplDir}/${slot.backdropFile}`)}
                  alt=""
                  draggable={false}
                  style={
                    slot.offsetX || slot.offsetY
                      ? {
                          transform: `translate(${(slot.offsetX / template.widthPx) * 100}%, ${(slot.offsetY / template.heightPx) * 100}%)`,
                        }
                      : undefined
                  }
                  className="pointer-events-none absolute inset-0 h-full w-full object-fill select-none"
                />
              )}
              <div
                style={{
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  width: `${widthPct}%`,
                  height: `${heightPct}%`,
                  transform: slot.rotation ? `rotate(${slot.rotation}deg)` : undefined,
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
                onClick={(e) => {
                  if (eyedropperTextId) return;
                  e.stopPropagation();
                  if (designUnlocked) {
                    const topArt = findHitElementAt(aboveElements, e.clientX, e.clientY);
                    if (topArt) {
                      onSelectSlot(null);
                      onSelectText?.(null);
                      onSelectElement?.(topArt.id);
                      return;
                    }
                  }
                  const targetSlotId = resolveHitSlotId(slot.id, e.clientX, e.clientY);
                  const targetPl = sheet.placements[targetSlotId];
                  const targetHasPhoto = !!(targetPl?.photoId && photoMap.has(targetPl.photoId));
                  onSelectText?.(null);
                  onSelectElement?.(null);
                  onSelectSlot(targetSlotId);
                  if (!targetHasPhoto) {
                    onPickPhotoForSlot(targetSlotId);
                  }
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  const targetSlotId = resolveHitSlotId(slot.id, e.clientX, e.clientY);
                  onPickPhotoForSlot(targetSlotId);
                }}
                onPointerDown={(e) => {
                  if (designUnlocked) {
                    const topArt = findHitElementAt(aboveElements, e.clientX, e.clientY);
                    if (topArt) {
                      startElementDrag(e, topArt, 'move');
                      return;
                    }
                  }
                  const targetSlotId = resolveHitSlotId(slot.id, e.clientX, e.clientY);
                  const targetSlotObj = effectiveSlots.find((s) => s.id === targetSlotId) || slot;
                  const tw = (targetSlotObj.width / template.widthPx) * canvasW;
                  const th = (targetSlotObj.height / template.heightPx) * canvasH;
                  onSelectElement?.(null);
                  handlePointerDown(e, targetSlotId, sheet.placements[targetSlotId], tw, th);
                }}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onWheel={(e) => {
                  if (e.ctrlKey || e.metaKey) {
                    // Ctrl+Wheel / Pinch belongs strictly to sheet zoom, never photo zoom
                    return;
                  }
                  if (!placement?.photoId) return;
                  e.preventDefault();
                  e.stopPropagation();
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
                  const targetSlotId = resolveHitSlotId(slot.id, e.clientX, e.clientY);
                  setDragHoverSlot(targetSlotId);
                }}
                onDragLeave={() => setDragHoverSlot(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragHoverSlot(null);
                  const targetSlotId = resolveHitSlotId(slot.id, e.clientX, e.clientY);
                  const photoId = e.dataTransfer.getData('application/x-album-photo');
                  const fromSlot = e.dataTransfer.getData('application/x-album-slot');
                  if (photoId) {
                    onAssignPhotoToSlot(targetSlotId, photoId);
                  } else if (fromSlot && fromSlot !== targetSlotId) {
                    onSwapSlots(fromSlot, targetSlotId);
                  }
                }}
                className={`group touch-none absolute cursor-pointer overflow-hidden transition-shadow ${
                  photo ? 'bg-transparent' : 'bg-zinc-800/45'
                }`}
              >
              {photo ? (
                placement && hasAdvancedAdjustments(placement.adjustments) ? (
                  <GradedPhotoPreview
                    src={
                      (placement.spotHeals?.length &&
                        healedUrls[
                          `${slot.id}:${placement.photoId}:${JSON.stringify(placement.spotHeals)}`
                        ]) ||
                      mediaUrl(photo.previewPath || photo.filePath, photo.previewPath ? undefined : 1400)
                    }
                    adjustments={placement.adjustments}
                    style={imgStyle}
                    className="pointer-events-none absolute select-none"
                    onNaturalSize={(nw, nh) => {
                      setNaturalSizes((prev) => {
                        const cur = prev[photo.id];
                        if (cur && cur.w === nw && cur.h === nh) return prev;
                        return { ...prev, [photo.id]: { w: nw, h: nh } };
                      });
                      if ((nw < nh) !== (photo.width < photo.height) && onSyncPhotoDimensions) {
                        onSyncPhotoDimensions(photo.id, photo.height, photo.width);
                      }
                    }}
                  />
                ) : (
                <img
                  src={
                    (placement?.spotHeals?.length &&
                      healedUrls[
                        `${slot.id}:${placement.photoId}:${JSON.stringify(placement.spotHeals)}`
                      ]) ||
                    mediaUrl(photo.previewPath || photo.filePath, photo.previewPath ? undefined : 1400)
                  }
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
                )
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
                    : isMultiSelected
                    ? 'ring-2 ring-inset ring-sky-400'
                    : 'ring-0 group-hover:ring-1 group-hover:ring-inset group-hover:ring-amber-300/60'
                }`}
              />
              {isMultiSelected && (
                <span
                  className={`pointer-events-none absolute left-1.5 top-1.5 z-10 rounded px-1.5 py-0.5 text-[9px] font-bold shadow ${
                    isSelected
                      ? 'bg-amber-400 text-zinc-950'
                      : 'bg-sky-500 text-white'
                  }`}
                >
                  ✓ #{index + 1}
                </span>
              )}

              {photo && isSelected && (
                <div className="pointer-events-none absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[9px] text-amber-200">
                  <Move className="h-2.5 w-2.5" />
                  Drag to pan • Wheel zoom
                </div>
              )}
              </div>
              {/* Unlocked Frame Move Grip + Corner Resize Handles (never block inner photo pan!) */}
              {designUnlocked && isSelected && onUpdateSlotOverride && (
                <div
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                    transform: slot.rotation ? `rotate(${slot.rotation}deg)` : undefined,
                  }}
                  className="pointer-events-none absolute z-20 ring-2 ring-amber-400"
                >
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                      dragSlotGeomRef.current = {
                        slotId: slot.id,
                        mode: 'move',
                        startX: e.clientX,
                        startY: e.clientY,
                        initX: slot.x,
                        initY: slot.y,
                        initW: slot.width,
                        initH: slot.height,
                      };
                    }}
                    onClick={(e) => e.stopPropagation()}
                    title="Drag to move entire photo frame"
                    className="pointer-events-auto absolute -top-5 left-0 flex cursor-move items-center gap-1 rounded bg-amber-500 px-1.5 py-0.5 text-[9px] font-bold text-zinc-950 shadow"
                  >
                    <Move className="h-2.5 w-2.5" />
                    Move Frame
                  </button>
                  {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                    <div
                      key={corner}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                        dragSlotGeomRef.current = {
                          slotId: slot.id,
                          mode: corner,
                          startX: e.clientX,
                          startY: e.clientY,
                          initX: slot.x,
                          initY: slot.y,
                          initW: slot.width,
                          initH: slot.height,
                        };
                      }}
                      onClick={(e) => e.stopPropagation()}
                      title="Drag corner to resize frame"
                      className={`pointer-events-auto absolute h-3 w-3 rounded-sm border border-zinc-950 bg-amber-400 shadow ${
                        corner === 'nw'
                          ? '-left-1.5 -top-1.5 cursor-nwse-resize'
                          : corner === 'ne'
                            ? '-right-1.5 -top-1.5 cursor-nesw-resize'
                            : corner === 'sw'
                              ? '-bottom-1.5 -left-1.5 cursor-nesw-resize'
                              : '-bottom-1.5 -right-1.5 cursor-nwse-resize'
                      }`}
                    />
                  ))}
                </div>
              )}
            </React.Fragment>
          );
        })}

        {/* 2b. Visual Crop Ghost Overflow while dragging/cropping a photo */}
        {(() => {
          const activeCropId = isPanningSlotId || (cropGuideMode ? selectedSlotId : null);
          if (!activeCropId || !template) return null;
          const slot = effectiveSlots.find((s) => s.id === activeCropId);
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

        {/* 3. Unpacked Editable Above-Slot Components + Canva Shapes (or fallback flat overlay PNG) */}
        {aboveElements.map((el) => {
          const isElSelected = designUnlocked && selectedElementId === el.id;
          const ew = el.width * canvasW;
          const eh = el.height * canvasH;
          const refScale = canvasH / 3600;
          return (
            <div
              key={el.id}
              style={{
                left: `${el.x * 100}%`,
                top: `${el.y * 100}%`,
                width: `${el.width * 100}%`,
                height: `${el.height * 100}%`,
                opacity: el.opacity ?? 1,
                mixBlendMode: el.blendMode || 'normal',
                filter:
                  (el.shadowBlur || 0) > 0
                    ? `drop-shadow(0 ${Math.round(4 * refScale)}px ${Math.max(1, (el.shadowBlur || 0) * refScale)}px rgba(0,0,0,0.45))`
                    : undefined,
                transform: `rotate(${el.rotation || 0}deg) scale(${el.flipH ? -1 : 1}, ${el.flipV ? -1 : 1})`,
              }}
              onPointerDown={
                el.kind === 'shape' && designUnlocked
                  ? (e) => startElementDrag(e, el, 'move')
                  : undefined
              }
              className={`absolute touch-none select-none ${
                el.kind === 'shape' && designUnlocked
                  ? 'cursor-move'
                  : 'pointer-events-none'
              }`}
            >
              {el.kind === 'psd-layer' && el.imageFile && tplDir ? (
                <img
                  src={mediaUrl(`${tplDir}/${el.imageFile}`)}
                  alt={el.name}
                  draggable={false}
                  className="pointer-events-none h-full w-full object-fill select-none"
                />
              ) : (
                renderShapeElementSvg(el, ew, eh, refScale)
              )}
            </div>
          );
        })}

        {!unpackedActive && template.overlayLayerPath && (
          <img
            src={mediaUrl(template.overlayLayerPath)}
            alt="Template Overlay"
            draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full object-fill select-none"
          />
        )}

        {/* Selected Element Transform Chrome (Corners + Rotate Knob) */}
        {designUnlocked && selectedElement && (
          <div
            style={{
              left: `${selectedElement.x * 100}%`,
              top: `${selectedElement.y * 100}%`,
              width: `${selectedElement.width * 100}%`,
              height: `${selectedElement.height * 100}%`,
              transform: `rotate(${selectedElement.rotation || 0}deg)`,
            }}
            onPointerDown={(e) => startElementDrag(e, selectedElement, 'move')}
            onClick={(e) => e.stopPropagation()}
            className="absolute z-20 cursor-move ring-2 ring-sky-400"
          >
            <div className="pointer-events-none -top-5 left-0 absolute whitespace-nowrap rounded bg-sky-500 px-1.5 py-0.5 text-[9px] font-bold text-zinc-950 shadow">
              {selectedElement.name}
            </div>
            <button
              type="button"
              onPointerDown={(e) => startElementDrag(e, selectedElement, 'rotate')}
              onClick={(e) => e.stopPropagation()}
              title="Drag to rotate"
              className="absolute -top-6 right-0 flex h-4 w-4 cursor-grab items-center justify-center rounded-full border border-zinc-950 bg-sky-400 text-zinc-950 shadow"
            >
              <RotateCw className="h-2.5 w-2.5" />
            </button>
            {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
              <div
                key={corner}
                onPointerDown={(e) => startElementDrag(e, selectedElement, corner)}
                onClick={(e) => e.stopPropagation()}
                title="Drag corner to resize"
                className={`absolute h-3 w-3 rounded-sm border border-zinc-950 bg-sky-400 shadow ${
                  corner === 'nw'
                    ? '-left-1.5 -top-1.5 cursor-nwse-resize'
                    : corner === 'ne'
                      ? '-right-1.5 -top-1.5 cursor-nesw-resize'
                      : corner === 'sw'
                        ? '-bottom-1.5 -left-1.5 cursor-nesw-resize'
                        : '-bottom-1.5 -right-1.5 cursor-nwse-resize'
                }`}
              />
            ))}
          </div>
        )}

        {/* 4. Text Overlays (pixel-exact PSD PNG when untouched, wrapped live text when edited; clickable & draggable!) */}
        {sheet.textOverlays.map((t) => {
          const isTextSelected = selectedTextId === t.id;
          const bw = t.boxWidth || (t.coverBgColor ? 0.28 : 0.35);
          const bh = t.boxHeight || 0.08;
          const boxLeft = typeof t.boxX === 'number' ? t.boxX : Math.max(0, t.x - bw / 2);
          const boxTop = typeof t.boxY === 'number' ? t.boxY : Math.max(0, t.y - bh / 2);

          const startDragText = (e: React.PointerEvent, mode: 'move' | 'resize') => {
            if (eyedropperTextId) return;
            e.stopPropagation();
            onSelectSlot(null);
            onSelectText?.(t.id);
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            dragTextRef.current = {
              textId: t.id,
              mode,
              startX: e.clientX,
              startY: e.clientY,
              initX: t.x,
              initY: t.y,
              initBoxX: boxLeft,
              initBoxY: boxTop,
              initBoxW: bw,
              initBoxH: bh,
            };
          };

          const moveDragText = (e: React.PointerEvent) => {
            const st = dragTextRef.current;
            if (!st || st.textId !== t.id || !onUpdateTextOverlay) return;
            const dx = (e.clientX - st.startX) / Math.max(1, canvasW);
            const dy = (e.clientY - st.startY) / Math.max(1, canvasH);
            if (st.mode === 'move') {
              const nextX = Math.max(0.03, Math.min(0.97, st.initX + dx));
              const nextY = Math.max(0.03, Math.min(0.97, st.initY + dy));
              onUpdateTextOverlay(t.id, {
                x: Number(nextX.toFixed(4)),
                y: Number(nextY.toFixed(4)),
                boxX: Number((st.initBoxX + (nextX - st.initX)).toFixed(4)),
                boxY: Number((st.initBoxY + (nextY - st.initY)).toFixed(4)),
              });
            } else {
              const nextW = Math.max(0.06, Math.min(0.92, st.initBoxW + dx * 2));
              const nextH = Math.max(0.03, Math.min(0.7, st.initBoxH + dy * 2));
              onUpdateTextOverlay(t.id, {
                boxWidth: Number(nextW.toFixed(4)),
                boxHeight: Number(nextH.toFixed(4)),
                boxX: Number((st.initX - nextW / 2).toFixed(4)),
                boxY: Number((st.initY - nextH / 2).toFixed(4)),
              });
            }
          };

          const endDragText = () => {
            dragTextRef.current = null;
          };

          const coverPatchEl = t.coverBgColor ? (
            <div
              style={{
                left: `${t.x * 100}%`,
                top: `${t.y * 100}%`,
                width: `${bw * 100}%`,
                height: `${bh * 100}%`,
                backgroundColor: t.coverBgColor,
                transform: 'translate(-50%, -50%)',
              }}
              onPointerDown={(e) => startDragText(e, 'move')}
              onPointerMove={moveDragText}
              onPointerUp={endDragText}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onSelectSlot(null);
                onSelectText?.(t.id);
                onOpenTextTab?.();
                setTimeout(() => quickTextInputRef.current?.focus(), 30);
              }}
              title="Drag to position cover patch over old text • Double-click to edit"
              className={`absolute touch-none select-none ${
                eyedropperTextId ? 'pointer-events-none' : 'cursor-move'
              } ${
                isTextSelected
                  ? 'ring-2 ring-amber-400'
                  : 'hover:ring-1 hover:ring-dashed hover:ring-amber-300/80'
              }`}
            />
          ) : null;

          if (!t.edited && t.imageFile && tplDir) {
            return (
              <React.Fragment key={t.id}>
                {coverPatchEl}
                <div
                  style={{
                    left: `${boxLeft * 100}%`,
                    top: `${boxTop * 100}%`,
                    width: `${bw * 100}%`,
                    height: `${bh * 100}%`,
                  }}
                  onPointerDown={(e) => startDragText(e, 'move')}
                  onPointerMove={moveDragText}
                  onPointerUp={endDragText}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onSelectSlot(null);
                    onSelectText?.(t.id);
                    onOpenTextTab?.();
                    setTimeout(() => quickTextInputRef.current?.focus(), 30);
                  }}
                  title="PSD Text — Click to select, drag to move, double-click to edit"
                  className={`group absolute touch-none select-none ${
                    eyedropperTextId ? 'pointer-events-none' : 'cursor-move'
                  } ${
                    isTextSelected
                      ? 'rounded ring-2 ring-amber-400 bg-amber-400/5'
                      : 'rounded hover:ring-1 hover:ring-dashed hover:ring-amber-300/75'
                  }`}
                >
                  <img
                    src={mediaUrl(`${tplDir}/${t.imageFile}`)}
                    alt={t.text}
                    draggable={false}
                    className="pointer-events-none h-full w-full object-contain select-none"
                  />
                  {isTextSelected && (
                    <span className="pointer-events-none -top-5 left-0 absolute whitespace-nowrap rounded bg-amber-500 px-1.5 py-0.5 text-[9px] font-bold text-zinc-950 shadow">
                      Double-click or type below to edit
                    </span>
                  )}
                </div>
              </React.Fragment>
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
            <React.Fragment key={t.id}>
              {coverPatchEl}
              <div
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
                onPointerDown={(e) => startDragText(e, 'move')}
                onPointerMove={moveDragText}
                onPointerUp={endDragText}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onSelectSlot(null);
                  onSelectText?.(t.id);
                  onOpenTextTab?.();
                  setTimeout(() => quickTextInputRef.current?.focus(), 30);
                }}
                title="Click to select, drag to move, double-click to edit"
                className={`absolute touch-none break-words px-1 select-none ${
                  eyedropperTextId ? 'pointer-events-none' : 'cursor-move'
                } ${
                  isTextSelected
                    ? 'rounded ring-2 ring-amber-400 bg-amber-400/5'
                    : 'rounded hover:ring-1 hover:ring-dashed hover:ring-amber-300/75'
                }`}
              >
                {t.text || 'Empty Text'}
              </div>
              {isTextSelected && t.coverBgColor && (
                <div
                  style={{
                    left: `${(t.x + bw / 2) * 100}%`,
                    top: `${(t.y + bh / 2) * 100}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  onPointerDown={(e) => startDragText(e, 'resize')}
                  onPointerMove={moveDragText}
                  onPointerUp={endDragText}
                  title="Drag to resize cover patch box"
                  className="absolute z-20 h-3 w-3 cursor-nwse-resize rounded-sm border border-zinc-950 bg-amber-400 shadow"
                />
              )}
            </React.Fragment>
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

        {/* 6. Interactive Drag-to-Replace Baked Text Overlay */}
        {replaceBoxMode && (
          <div
            onPointerDown={(e) => {
              e.stopPropagation();
              if (!paperRef.current) return;
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              const rect = paperRef.current.getBoundingClientRect();
              const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
              const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
              setDrawBoxRect({ x1: nx, y1: ny, x2: nx, y2: ny });
            }}
            onPointerMove={(e) => {
              if (!drawBoxRect || !paperRef.current) return;
              const rect = paperRef.current.getBoundingClientRect();
              const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
              const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
              setDrawBoxRect((prev) => (prev ? { ...prev, x2: nx, y2: ny } : null));
            }}
            onPointerUp={() => {
              if (drawBoxRect) void finalizeReplaceBox(drawBoxRect);
            }}
            className="absolute inset-0 z-30 cursor-crosshair bg-sky-950/15 touch-none"
          >
            {drawBoxRect && (
              <div
                style={{
                  left: `${Math.min(drawBoxRect.x1, drawBoxRect.x2) * 100}%`,
                  top: `${Math.min(drawBoxRect.y1, drawBoxRect.y2) * 100}%`,
                  width: `${Math.abs(drawBoxRect.x2 - drawBoxRect.x1) * 100}%`,
                  height: `${Math.abs(drawBoxRect.y2 - drawBoxRect.y1) * 100}%`,
                }}
                className="pointer-events-none absolute border-2 border-dashed border-amber-400 bg-amber-400/20"
              />
            )}
          </div>
        )}
      </div>
        </div>
      </div>

      {replaceBoxMode && (
        <div className="absolute top-3 left-1/2 z-30 flex max-w-[95%] -translate-x-1/2 items-center gap-2 rounded-full border border-sky-400/60 bg-zinc-900/95 px-4 py-1.5 text-xs font-semibold text-sky-200 shadow-2xl">
          <Eraser className="h-3.5 w-3.5 text-sky-400 shrink-0" />
          <span>
            Click or drag a box right over &ldquo;THE NEW ROYALS&rdquo; or any text to replace it
          </span>
          <button
            type="button"
            onClick={() => onCancelReplaceBox?.()}
            className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-700"
          >
            Cancel
          </button>
        </div>
      )}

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
              const slot = effectiveSlots.find((s) => s.id === selectedSlotId);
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
            title="Clear photo from frame (Delete)"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          {designUnlocked && onDeleteOrHideSlot && (
            <button
              type="button"
              onClick={() => onDeleteOrHideSlot(selectedSlotId)}
              className="rounded-full border border-zinc-700 px-2 py-0.5 text-[10px] text-red-300 hover:border-red-400 hover:bg-red-500/15"
              title="Remove / hide this photo frame from this sheet"
            >
              Remove Frame
            </button>
          )}
        </div>
      )}

      {/* Floating Quick Design Element Bar when a PSD Layer or Canva Shape is Selected */}
      {designUnlocked && selectedElement && onUpdateElement && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-2.5 left-1/2 z-20 flex max-w-[96%] -translate-x-1/2 items-center gap-1.5 overflow-x-auto whitespace-nowrap rounded-full border border-sky-500/40 bg-zinc-900/95 px-3 py-1.5 text-[11px] shadow-2xl backdrop-blur-md"
        >
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-200">
            <Layers className="h-3 w-3 text-sky-400" />
            {selectedElement.name}
          </span>
          <button
            type="button"
            onClick={() =>
              onUpdateElement(selectedElement.id, {
                placementLayer:
                  selectedElement.placementLayer === 'above-slots' ? 'below-slots' : 'above-slots',
              })
            }
            className="flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-200 hover:border-sky-400"
            title="Move above or behind photo frames"
          >
            {selectedElement.placementLayer === 'above-slots' ? (
              <>
                <ArrowDown className="h-3 w-3 text-sky-400" /> Behind Photos
              </>
            ) : (
              <>
                <ArrowUp className="h-3 w-3 text-sky-400" /> Above Photos
              </>
            )}
          </button>
          <div className="flex items-center gap-1 px-1 text-[10px] text-zinc-400">
            <span>Opacity</span>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={selectedElement.opacity ?? 1}
              onChange={(e) =>
                onUpdateElement(selectedElement.id, { opacity: Number(e.target.value) })
              }
              className="h-1 w-16 cursor-pointer accent-sky-400"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateElement(selectedElement.id, {
                rotation: ((selectedElement.rotation || 0) + 45) % 360,
              })
            }
            className="rounded-full p-1 text-zinc-300 hover:bg-zinc-800"
            title="Rotate 45°"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateElement(selectedElement.id, { flipH: !selectedElement.flipH })
            }
            className={`rounded-full p-1 ${
              selectedElement.flipH
                ? 'bg-sky-500/20 text-sky-300'
                : 'text-zinc-300 hover:bg-zinc-800'
            }`}
            title="Flip Horizontal"
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" />
          </button>
          {onDuplicateElement && (
            <button
              type="button"
              onClick={() => onDuplicateElement(selectedElement.id)}
              className="rounded-full p-1 text-zinc-300 hover:bg-zinc-800"
              title="Duplicate element"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          )}
          {typeof selectedElement.origX === 'number' && (
            <button
              type="button"
              onClick={() =>
                onUpdateElement(selectedElement.id, {
                  x: selectedElement.origX,
                  y: selectedElement.origY,
                  width: selectedElement.origWidth,
                  height: selectedElement.origHeight,
                  rotation: 0,
                  flipH: false,
                  flipV: false,
                  opacity: 1,
                })
              }
              className="rounded-full px-1.5 py-0.5 text-[10px] text-amber-300 hover:bg-zinc-800"
              title="Reset back to original PSD position & size"
            >
              Reset
            </button>
          )}
          {selectedElement.kind === 'psd-layer' && onHideElementAcrossAll && (
            <button
              type="button"
              onClick={() => onHideElementAcrossAll(selectedElement)}
              className="flex items-center gap-1 rounded-full border border-red-500/40 bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold text-red-200 hover:bg-red-500/30"
              title="Remove this promo/watermark card at the same spot across all PSD templates"
            >
              <Sparkles className="h-3 w-3" />
              Remove From All PSDs
            </button>
          )}
          {onDeleteElement && (
            <button
              type="button"
              onClick={() => {
                onDeleteElement(selectedElement.id);
                onSelectElement?.(null);
              }}
              className="rounded-full p-1 text-zinc-400 hover:bg-red-500/15 hover:text-red-400"
              title="Hide / Delete component"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Floating Quick Text Edit Bar when a PSD / Custom Text is Selected */}
      {selectedTextOverlay && onUpdateTextOverlay && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-2.5 left-1/2 z-20 flex max-w-[96%] -translate-x-1/2 items-center gap-1.5 overflow-x-auto whitespace-nowrap rounded-2xl border border-amber-500/40 bg-zinc-900/95 px-3 py-1.5 text-[11px] shadow-2xl backdrop-blur-md"
        >
          <Type className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          <textarea
            ref={quickTextInputRef}
            rows={selectedTextOverlay.text.includes('\n') ? 2 : 1}
            value={selectedTextOverlay.text}
            onChange={(e) =>
              onUpdateTextOverlay(selectedTextOverlay.id, {
                text: e.target.value,
                edited: true,
              })
            }
            placeholder="Edit name / date..."
            className="min-w-40 max-w-64 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 focus:border-amber-400 focus:outline-none"
          />
          <select
            value={selectedTextOverlay.fontFamily}
            onChange={(e) =>
              onUpdateTextOverlay(selectedTextOverlay.id, {
                fontFamily: e.target.value,
                edited: true,
              })
            }
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[10px] text-zinc-200"
          >
            <option value="Georgia">Georgia</option>
            <option value="Times New Roman">Roman</option>
            <option value="Arial">Clean Sans</option>
            <option value="Brush Script MT">Script</option>
            {customFonts.map((f) => (
              <option key={f.fileName} value={f.family}>
                {f.family}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={8}
            max={300}
            value={selectedTextOverlay.fontSize}
            onChange={(e) =>
              onUpdateTextOverlay(selectedTextOverlay.id, {
                fontSize: Number(e.target.value) || 36,
                edited: true,
              })
            }
            title="Font Size"
            className="w-13 rounded-lg border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[10px] text-zinc-200"
          />
          <button
            type="button"
            onClick={() =>
              onUpdateTextOverlay(selectedTextOverlay.id, {
                bold: !selectedTextOverlay.bold,
                edited: true,
              })
            }
            className={`rounded p-1 ${
              selectedTextOverlay.bold ? 'bg-amber-500 text-zinc-950' : 'text-zinc-300 hover:bg-zinc-800'
            }`}
            title="Bold"
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <input
            type="color"
            value={selectedTextOverlay.color}
            onChange={(e) =>
              onUpdateTextOverlay(selectedTextOverlay.id, {
                color: e.target.value,
                edited: true,
              })
            }
            title="Text Color"
            className="h-6 w-6 shrink-0 cursor-pointer rounded border border-zinc-700 bg-transparent"
          />
          <span className="h-3.5 w-px bg-zinc-700" />
          <button
            type="button"
            onClick={() =>
              onUpdateTextOverlay(selectedTextOverlay.id, {
                coverBgColor: selectedTextOverlay.coverBgColor ? undefined : '#ffffff',
                boxWidth: selectedTextOverlay.boxWidth || 0.28,
                boxHeight: selectedTextOverlay.boxHeight || 0.08,
              })
            }
            className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
              selectedTextOverlay.coverBgColor
                ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50'
                : 'text-zinc-300 hover:bg-zinc-800'
            }`}
            title="Add opaque background patch to cover baked/rasterized client name or date on PSD"
          >
            <Eraser className="h-3 w-3" />
            {selectedTextOverlay.coverBgColor ? 'Cover On' : 'Cover Old'}
          </button>
          {selectedTextOverlay.coverBgColor && (
            <>
              <input
                type="color"
                value={selectedTextOverlay.coverBgColor}
                onChange={(e) =>
                  onUpdateTextOverlay(selectedTextOverlay.id, {
                    coverBgColor: e.target.value,
                  })
                }
                title="Cover Patch Color"
                className="h-6 w-6 shrink-0 cursor-pointer rounded border border-zinc-700 bg-transparent"
              />
              <button
                type="button"
                onClick={() =>
                  setEyedropperTextId((cur) =>
                    cur === selectedTextOverlay.id ? null : selectedTextOverlay.id
                  )
                }
                className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                  eyedropperTextId === selectedTextOverlay.id
                    ? 'bg-amber-500 text-zinc-950'
                    : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                }`}
                title="Click anywhere on the sheet background to match its color"
              >
                <Pipette className="h-3 w-3" />
                {eyedropperTextId === selectedTextOverlay.id ? 'Click Sheet...' : 'Pick Bg'}
              </button>
            </>
          )}
          {selectedTextOverlay.imageFile && selectedTextOverlay.edited && (
            <button
              type="button"
              onClick={() =>
                onUpdateTextOverlay(selectedTextOverlay.id, {
                  text: selectedTextOverlay.originalText || selectedTextOverlay.text,
                  edited: false,
                })
              }
              className="rounded-full px-2 py-0.5 text-[10px] text-sky-300 hover:bg-zinc-800"
              title="Restore original Photoshop typography"
            >
              Reset Font
            </button>
          )}
          {onDeleteTextOverlay && (
            <button
              type="button"
              onClick={() => {
                onDeleteTextOverlay(selectedTextOverlay.id);
                onSelectText?.(null);
              }}
              className="rounded-full p-1 text-zinc-400 hover:bg-red-500/15 hover:text-red-400"
              title="Remove / hide this text from sheet"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
