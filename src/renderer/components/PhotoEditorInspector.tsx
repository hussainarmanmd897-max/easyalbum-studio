import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  ImagePlus,
  Layers,
  Lock,
  Palette,
  RotateCcw,
  RotateCw,
  Shapes,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Unlock,
  Wand2,
} from 'lucide-react';
import { DEFAULT_ADJUSTMENTS } from '../../shared/presets';
import {
  computeIphoneAutoAdjustments,
  IPHONE_PRESET_CARDS,
  WEDDING_PRESET_CARDS,
} from '../../shared/photoEnhance';
import { resolveEffectiveSlots } from '../../shared/sheetLayout';
import {
  AlbumSheet,
  AlbumTemplate,
  ColorPreset,
  CustomFontItem,
  DesignElement,
  DesignShapeType,
  ElementBlendMode,
  PhotoAdjustments,
  PhotoItem,
  SheetColorGrade,
  SkinSmoothLevel,
  SlotPlacement,
  SlotTransformOverride,
  TextOverlay,
} from '../../shared/types';

const DEFAULT_SHEET_GRADE: SheetColorGrade = {
  contrast: 0,
  brightness: 0,
  saturation: 0,
  warmth: 0,
  gradientEnabled: false,
  gradientColorA: '#f59e0b',
  gradientColorB: '#831843',
  gradientAngle: 135,
  gradientOpacity: 0.22,
  gradientBlend: 'soft-light',
};

const SHEET_GRADIENT_PRESETS: Array<{ label: string; patch: Partial<SheetColorGrade> }> = [
  {
    label: 'Natural (Off)',
    patch: { contrast: 0, brightness: 0, saturation: 0, warmth: 0, gradientEnabled: false },
  },
  {
    label: 'Rich Contrast',
    patch: { contrast: 18, brightness: 4, saturation: 10, warmth: 4, gradientEnabled: false },
  },
  {
    label: 'Golden Wedding',
    patch: {
      contrast: 10,
      brightness: 3,
      saturation: 6,
      warmth: 12,
      gradientEnabled: true,
      gradientColorA: '#fbbf24',
      gradientColorB: '#78350f',
      gradientAngle: 135,
      gradientOpacity: 0.24,
      gradientBlend: 'soft-light',
    },
  },
  {
    label: 'Royal Rose',
    patch: {
      contrast: 12,
      saturation: 8,
      gradientEnabled: true,
      gradientColorA: '#f43f5e',
      gradientColorB: '#4c1d95',
      gradientAngle: 120,
      gradientOpacity: 0.22,
      gradientBlend: 'soft-light',
    },
  },
  {
    label: 'Teal & Gold',
    patch: {
      contrast: 14,
      saturation: 8,
      gradientEnabled: true,
      gradientColorA: '#0d9488',
      gradientColorB: '#d97706',
      gradientAngle: 110,
      gradientOpacity: 0.22,
      gradientBlend: 'soft-light',
    },
  },
  {
    label: 'Dreamy Pastel',
    patch: {
      contrast: -8,
      brightness: 10,
      saturation: -6,
      gradientEnabled: true,
      gradientColorA: '#fbcfe8',
      gradientColorB: '#fef3c7',
      gradientAngle: 90,
      gradientOpacity: 0.2,
      gradientBlend: 'screen',
    },
  },
];
import { mediaUrl } from '../media';
import { AdvancedColorPanel, LiveHistogram } from './AdvancedColorPanel';

interface PhotoEditorInspectorProps {
  activeSheet: AlbumSheet | null;
  activeTemplate?: AlbumTemplate;
  selectedSlotId: string | null;
  selectedSlotIds?: string[];
  selectedTextId?: string | null;
  selectedElementId?: string | null;
  selectedPlacement: SlotPlacement | undefined;
  selectedPhoto: PhotoItem | undefined;
  copiedAdjustments: PhotoAdjustments | null;
  onCopyAdjustments: (adj: PhotoAdjustments) => void;
  onUpdatePlacement: (slotId: string, patch: Partial<SlotPlacement>) => void;
  onApplyAdjustmentsPatchToSlots?: (slotIds: string[], patch: Partial<PhotoAdjustments>) => void;
  onToggleSlotSelection?: (slotId: string) => void;
  onSelectAllFilledSlots?: () => void;
  onUpdateSlotOverride?: (slotId: string, patch: Partial<SlotTransformOverride>) => void;
  onDeleteOrHideSlot?: (slotId: string) => void;
  onAddExtraSlot?: (shapePreset: 'rect' | 'rounded' | 'circle') => void;
  onSelectSlot?: (slotId: string | null) => void;
  onSelectElement?: (elId: string | null) => void;
  onAddShapeElement?: (shapeType: DesignShapeType) => void;
  onUpdateElement?: (elId: string, patch: Partial<DesignElement>) => void;
  onDuplicateElement?: (elId: string) => void;
  onDeleteElement?: (elId: string) => void;
  onHideElementAcrossAll?: (el: DesignElement) => void;
  onUnpackTemplateElements?: () => void;
  unpackingElements?: boolean;
  onApplyAdjustmentsToSheet: (adj: PhotoAdjustments) => void;
  onUpdateSheet: (sheetId: string, updater: (s: AlbumSheet) => AlbumSheet) => void;
  onAddTextOverlay: (presetText?: string, patch?: Partial<TextOverlay>) => void;
  onSelectText?: (textId: string | null) => void;
  onOpenSpotRetouch?: () => void;
  customFonts?: CustomFontItem[];
  onUploadCustomFonts?: () => void;
  onDeleteCustomFont?: (fileName: string) => void;
  replaceBoxMode?: boolean;
  onStartReplaceBox?: () => void;
  activeTab?: 'photo' | 'frame' | 'design' | 'sheet';
  onTabChange?: (tab: 'photo' | 'frame' | 'design' | 'sheet') => void;
  isDesignLocked?: boolean;
  onToggleDesignLock?: () => void;
  className?: string;
}

const BADGE_PRESETS = [
  'Shubh Vivah',
  'Haldi Ceremony',
  'Mehendi Night',
  'Sangeet Gala',
  'The Reception',
  'Save The Date',
  'Forever & Always',
  'Happy Birthday',
];

export const PhotoEditorInspector: React.FC<PhotoEditorInspectorProps> = ({
  activeSheet,
  activeTemplate,
  selectedSlotId,
  selectedSlotIds = [],
  selectedTextId,
  selectedElementId,
  selectedPlacement,
  selectedPhoto,
  copiedAdjustments,
  onCopyAdjustments,
  onUpdatePlacement,
  onApplyAdjustmentsPatchToSlots,
  onToggleSlotSelection,
  onSelectAllFilledSlots,
  onUpdateSlotOverride,
  onDeleteOrHideSlot,
  onAddExtraSlot,
  onSelectSlot,
  onSelectElement,
  onAddShapeElement,
  onUpdateElement,
  onDuplicateElement,
  onDeleteElement,
  onHideElementAcrossAll,
  onUnpackTemplateElements,
  unpackingElements = false,
  onApplyAdjustmentsToSheet,
  onUpdateSheet,
  onAddTextOverlay,
  onSelectText,
  onOpenSpotRetouch,
  customFonts = [],
  onUploadCustomFonts,
  onDeleteCustomFont,
  replaceBoxMode = false,
  onStartReplaceBox,
  activeTab: controlledTab,
  onTabChange,
  isDesignLocked = false,
  onToggleDesignLock,
  className,
}) => {
  const [internalTab, setInternalTab] = useState<'photo' | 'frame' | 'design' | 'sheet'>('photo');
  const tab = controlledTab ?? internalTab;
  const setTab = (next: 'photo' | 'frame' | 'design' | 'sheet') => {
    setInternalTab(next);
    onTabChange?.(next);
  };

  useEffect(() => {
    if (!selectedTextId || tab !== 'sheet') return;
    const el = document.getElementById(`inspector-txt-${selectedTextId}`);
    if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selectedTextId, tab]);

  const adj = selectedPlacement?.adjustments || DEFAULT_ADJUSTMENTS;
  const effectiveSlots = activeSheet && activeTemplate ? resolveEffectiveSlots(activeSheet, activeTemplate) : [];
  const selectedSlotResolved = selectedSlotId ? effectiveSlots.find((s) => s.id === selectedSlotId) : undefined;
  const selectedElement =
    selectedElementId && activeSheet?.elements
      ? activeSheet.elements.find((e) => e.id === selectedElementId)
      : undefined;

  const filledSlots = effectiveSlots.filter((s) => !!activeSheet?.placements[s.id]?.photoId);
  const activeMultiIds =
    selectedSlotIds.length > 0
      ? selectedSlotIds.filter((id) => !!activeSheet?.placements[id]?.photoId)
      : selectedSlotId
      ? [selectedSlotId]
      : [];
  const isMultiMode = activeMultiIds.length > 1;

  const setAdj = (patch: Partial<PhotoAdjustments>) => {
    if (!selectedSlotId) return;
    if (isMultiMode && onApplyAdjustmentsPatchToSlots) {
      onApplyAdjustmentsPatchToSlots(activeMultiIds, patch);
      return;
    }
    onUpdatePlacement(selectedSlotId, {
      adjustments: { ...adj, ...patch },
    });
  };

  const [autoBusy, setAutoBusy] = useState(false);
  const [openLightTone, setOpenLightTone] = useState(true);
  const [openPresence, setOpenPresence] = useState(false);
  const beforeSnapshotRef = React.useRef<PhotoAdjustments | null>(null);
  const [comparingBefore, setComparingBefore] = useState(false);

  const startCompareBefore = () => {
    if (!selectedSlotId || comparingBefore) return;
    beforeSnapshotRef.current = { ...adj };
    setComparingBefore(true);
    setAdj({ ...DEFAULT_ADJUSTMENTS });
  };

  const endCompareBefore = () => {
    if (!comparingBefore || !beforeSnapshotRef.current) return;
    const saved = beforeSnapshotRef.current;
    beforeSnapshotRef.current = null;
    setComparingBefore(false);
    setAdj(saved);
  };

  const lightKeys = ['brightness', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'warmth', 'tint'] as const;
  const presenceKeys = ['dehaze', 'clarity', 'vibrance', 'saturation', 'sharpness', 'vignette', 'grain'] as const;
  const lightActive = lightKeys.some((k) => ((adj[k] as number | undefined) ?? 0) !== 0);
  const presenceActive = presenceKeys.some((k) => ((adj[k] as number | undefined) ?? 0) !== 0);

  const handleIphoneAutoEnhance = () => {
    if (!selectedSlotId || !selectedPhoto) return;
    setAutoBusy(true);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const scale = Math.min(220 / Math.max(1, img.naturalWidth || 220), 1);
        const w = Math.max(16, Math.round((img.naturalWidth || 220) * scale));
        const h = Math.max(16, Math.round((img.naturalHeight || 220) * scale));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          const data = ctx.getImageData(0, 0, w, h).data;
          const autoPatch = computeIphoneAutoAdjustments(data);
          setAdj(autoPatch);
        } else {
          setAdj({ autoColor: true, brightness: 8, contrast: 12, shadows: 14, vibrance: 16, sharpness: 15 });
        }
      } catch {
        setAdj({ autoColor: true, brightness: 8, contrast: 12, shadows: 14, vibrance: 16, sharpness: 15 });
      } finally {
        setAutoBusy(false);
      }
    };
    img.onerror = () => {
      setAdj({ autoColor: true, brightness: 8, contrast: 12, shadows: 14, vibrance: 16, sharpness: 15 });
      setAutoBusy(false);
    };
    img.src = mediaUrl(selectedPhoto.previewPath || selectedPhoto.filePath, selectedPhoto.previewPath ? undefined : 480);
  };

  return (
    <aside
      className={
        className ||
        'flex w-full shrink-0 flex-col border-l border-zinc-800 bg-zinc-900/70 text-xs lg:w-76'
      }
    >
      {/* Inspector Tabs */}
      <div className="grid grid-cols-4 border-b border-zinc-800 text-[10.5px] font-semibold">
        <button
          type="button"
          onClick={() => setTab('photo')}
          className={`flex items-center justify-center gap-1 py-2.5 transition ${
            tab === 'photo'
              ? 'border-b-2 border-amber-400 bg-zinc-900 text-amber-300'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Sliders className="h-3 w-3 shrink-0" />
          Photo
        </button>
        <button
          type="button"
          onClick={() => setTab('frame')}
          className={`flex items-center justify-center gap-1 py-2.5 transition ${
            tab === 'frame'
              ? 'border-b-2 border-amber-400 bg-zinc-900 text-amber-300'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Palette className="h-3 w-3 shrink-0" />
          Frame
        </button>
        <button
          type="button"
          onClick={() => setTab('design')}
          className={`flex items-center justify-center gap-1 py-2.5 transition ${
            tab === 'design'
              ? 'border-b-2 border-sky-400 bg-zinc-900 text-sky-300'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Shapes className="h-3 w-3 shrink-0" />
          Design
        </button>
        <button
          type="button"
          onClick={() => setTab('sheet')}
          className={`flex items-center justify-center gap-1 py-2.5 transition ${
            tab === 'sheet'
              ? 'border-b-2 border-amber-400 bg-zinc-900 text-amber-300'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Type className="h-3 w-3 shrink-0" />
          Sheet
        </button>
      </div>

      <div
        className={`flex items-center justify-between gap-1.5 border-b px-3 py-1.5 text-[10px] font-medium ${
          isDesignLocked
            ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200'
            : 'border-sky-500/25 bg-sky-500/10 text-sky-200'
        }`}
      >
        <span className="flex items-center gap-1.5">
          {isDesignLocked ? (
            <>
              <Lock className="h-3 w-3 shrink-0 text-emerald-400" />
              Design locked — safe photo &amp; filter editing
            </>
          ) : (
            <>
              <Unlock className="h-3 w-3 shrink-0 text-sky-400" />
              Design unlocked — click PSD layers to move
            </>
          )}
        </span>
        {onToggleDesignLock && (
          <button
            type="button"
            onClick={onToggleDesignLock}
            className={`flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold ${
              isDesignLocked
                ? 'bg-sky-500 text-zinc-950 hover:bg-sky-400'
                : 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
            }`}
          >
            {isDesignLocked ? 'Unlock' : 'Lock Design'}
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5">
        {tab === 'photo' && (
          <div className="space-y-4">
            {selectedSlotId && selectedPlacement && selectedPhoto ? (
              <>
                <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-2">
                  <img
                    src={mediaUrl(selectedPhoto.thumbnailPath)}
                    alt=""
                    className="h-9 w-9 rounded object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-zinc-200">
                      {selectedPhoto.fileName}
                    </div>
                    <div className="text-[10px] text-zinc-500">
                      {selectedPhoto.width}×{selectedPhoto.height}px
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdatePlacement(selectedSlotId, { photoId: null })}
                    className="rounded p-1 text-zinc-500 hover:bg-red-500/15 hover:text-red-400"
                    title="Clear photo from slot"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Multi-Photo Simultaneous Editing Bar (Shift+Click on sheet OR tap pills below) */}
                {filledSlots.length > 1 && onToggleSlotSelection && (
                  <div className="space-y-1.5 rounded-xl border border-zinc-800 bg-zinc-950/70 p-2">
                    <div className="flex items-center justify-between text-[10px]">
                      <span
                        className={`font-semibold ${
                          isMultiMode ? 'text-sky-300' : 'text-zinc-400'
                        }`}
                      >
                        {isMultiMode
                          ? `Editing ${activeMultiIds.length} photos together`
                          : 'Edit multiple photos (Shift+Click or tap):'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {onSelectAllFilledSlots && activeMultiIds.length < filledSlots.length && (
                          <button
                            type="button"
                            onClick={onSelectAllFilledSlots}
                            className="text-sky-400 underline hover:text-sky-300"
                          >
                            All
                          </button>
                        )}
                        {isMultiMode && onSelectSlot && (
                          <button
                            type="button"
                            onClick={() => onSelectSlot(selectedSlotId)}
                            className="text-zinc-400 underline hover:text-zinc-200"
                          >
                            Only #{effectiveSlots.findIndex((s) => s.id === selectedSlotId) + 1}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {filledSlots.map((slotItem) => {
                        const frameNum = effectiveSlots.findIndex((s) => s.id === slotItem.id) + 1;
                        const isInMulti = activeMultiIds.includes(slotItem.id);
                        const isPrimary = slotItem.id === selectedSlotId;
                        return (
                          <button
                            key={slotItem.id}
                            type="button"
                            onClick={() => onToggleSlotSelection(slotItem.id)}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                              isPrimary
                                ? 'bg-amber-500 text-zinc-950'
                                : isInMulti
                                ? 'bg-sky-500 text-white'
                                : 'bg-zinc-900 text-zinc-400 ring-1 ring-zinc-700 hover:text-zinc-200'
                            }`}
                            title="Toggle this photo for simultaneous editing"
                          >
                            {isInMulti ? '✓ ' : ''}#{frameNum}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Live RGB Histogram (Photoshop Camera Raw style) */}
                <LiveHistogram
                  imageUrl={
                    selectedPhoto
                      ? mediaUrl(
                          selectedPhoto.previewPath || selectedPhoto.filePath,
                          selectedPhoto.previewPath ? undefined : 640
                        )
                      : undefined
                  }
                  adjustments={adj}
                />

                {/* Copy / Paste / All Slots / Before-After Compare */}
                <div className="grid grid-cols-4 gap-1 text-[10px]">
                  <button
                    type="button"
                    onClick={() => onCopyAdjustments(adj)}
                    className="flex items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 py-1.5 text-zinc-200 hover:bg-zinc-700"
                    title="Copy all edits from this photo"
                  >
                    <ClipboardCopy className="h-3 w-3" /> Copy
                  </button>
                  <button
                    type="button"
                    disabled={!copiedAdjustments}
                    onClick={() => copiedAdjustments && setAdj(copiedAdjustments)}
                    className="flex items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 py-1.5 text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
                    title="Paste copied edits"
                  >
                    <ClipboardPaste className="h-3 w-3" /> Paste
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyAdjustmentsToSheet(adj)}
                    className="flex items-center justify-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 py-1.5 font-semibold text-amber-200 hover:bg-amber-500/25"
                    title="Apply edits to all photo frames on this sheet"
                  >
                    <Sparkles className="h-3 w-3" /> All
                  </button>
                  <button
                    type="button"
                    onPointerDown={startCompareBefore}
                    onPointerUp={endCompareBefore}
                    onPointerLeave={endCompareBefore}
                    onPointerCancel={endCompareBefore}
                    className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 font-semibold transition ${
                      comparingBefore
                        ? 'border-sky-400 bg-sky-500 text-zinc-950'
                        : 'border-zinc-700 bg-zinc-800 text-sky-300 hover:bg-zinc-700'
                    }`}
                    title="Hold to view original unedited photo (Before / After)"
                  >
                    <Eye className="h-3 w-3" /> {comparingBefore ? 'Orig' : 'B/A'}
                  </button>
                </div>

                {/* iPhone-Style 1-Click Auto Enhance + Skin Retouch */}
                <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5">
                  <button
                    type="button"
                    disabled={autoBusy}
                    onClick={handleIphoneAutoEnhance}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-sky-400 py-1.5 text-[11px] font-bold text-zinc-950 shadow transition hover:opacity-95 disabled:opacity-60"
                    title="Auto-balance exposure, shadows, highlights, vibrancy & sharpness like iPhone Photos Magic Wand"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    {autoBusy ? 'Enhancing...' : 'iPhone Auto Enhance'}
                  </button>
                  <label className="flex cursor-pointer items-center justify-between pt-0.5">
                    <span className="font-semibold text-sky-300">Auto Color &amp; Exposure Curve</span>
                    <input
                      type="checkbox"
                      checked={!!adj.autoColor}
                      onChange={(e) => setAdj({ autoColor: e.target.checked })}
                      className="accent-sky-500"
                    />
                  </label>
                  <div>
                    <div className="mb-1 text-[10px] font-medium text-zinc-400">Skin Smooth</div>
                    <div className="grid grid-cols-4 gap-1">
                      {(['none', 'light', 'medium', 'heavy'] as SkinSmoothLevel[]).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setAdj({ skinSmooth: lvl })}
                          className={`rounded py-1 text-[10px] capitalize ${
                            (adj.skinSmooth || 'none') === lvl
                              ? 'bg-sky-600 font-semibold text-white'
                              : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
                          }`}
                        >
                          {lvl === 'none' ? 'Off' : lvl}
                        </button>
                      ))}
                    </div>
                  </div>
                  {onOpenSpotRetouch && (
                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={onOpenSpotRetouch}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 py-1.5 text-[11px] font-semibold text-sky-200 transition hover:bg-sky-500/25"
                      >
                        <Eraser className="h-3.5 w-3.5 text-sky-400" />
                        Pimple / Spot Remover
                        {(selectedPlacement.spotHeals?.length || 0) > 0 &&
                          ` (${selectedPlacement.spotHeals!.length})`}
                      </button>
                      {(selectedPlacement.spotHeals?.length || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => onUpdatePlacement(selectedSlotId, { spotHeals: [] })}
                          className="rounded-lg border border-zinc-700 px-2 py-1.5 text-[10px] text-zinc-400 hover:text-red-400"
                          title="Clear healed spots"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* iPhone Photo Filters */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-zinc-200">
                      iPhone Auto Filters
                    </span>
                    {adj.preset !== 'none' && (
                      <button
                        type="button"
                        onClick={() => setAdj({ preset: 'none' })}
                        className="text-[10px] text-amber-400 underline"
                      >
                        Off
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {IPHONE_PRESET_CARDS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setAdj({ preset: p.id })}
                        className={`flex flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-[9.5px] transition ${
                          adj.preset === p.id
                            ? 'bg-amber-500 font-bold text-zinc-950'
                            : 'bg-zinc-950 text-zinc-300 ring-1 ring-zinc-800 hover:ring-zinc-600'
                        }`}
                      >
                        <span className={`h-2.5 w-full rounded-sm bg-gradient-to-r ${p.swatch}`} />
                        <span className="truncate">{p.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Wedding & Studio Color Looks */}
                <div>
                  <div className="mb-1.5 text-[11px] font-semibold text-zinc-300">
                    Wedding &amp; Studio Color Looks
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {WEDDING_PRESET_CARDS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setAdj({ preset: p.id })}
                        className={`rounded-lg px-1.5 py-1.5 text-[10px] transition ${
                          adj.preset === p.id
                            ? 'bg-amber-500 font-semibold text-zinc-950'
                            : 'bg-zinc-950 text-zinc-300 ring-1 ring-zinc-800 hover:ring-zinc-600'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Collapsible Light & Tone Section (double-click any slider/label to reset to 0!) */}
                <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/60">
                  <div className="flex items-center justify-between px-3 py-2">
                    <button
                      type="button"
                      onClick={() => setOpenLightTone((v) => !v)}
                      className="flex flex-1 items-center gap-1.5 text-left text-[11px] font-semibold text-zinc-200 hover:text-amber-300"
                    >
                      <span>{openLightTone ? '▾' : '▸'}</span>
                      <span>Light &amp; Tone</span>
                      {lightActive && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />}
                    </button>
                    <div className="flex items-center gap-2">
                      {lightActive && (
                        <button
                          type="button"
                          onClick={() =>
                            setAdj({
                              brightness: 0,
                              contrast: 0,
                              highlights: 0,
                              shadows: 0,
                              whites: 0,
                              blacks: 0,
                              warmth: 0,
                              tint: 0,
                            })
                          }
                          className="text-[10px] text-zinc-400 hover:text-amber-300"
                          title="Reset Light & Tone sliders"
                        >
                          <RotateCcw className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setAdj({ ...DEFAULT_ADJUSTMENTS })}
                        className="text-[10px] text-zinc-500 underline hover:text-amber-300"
                        title="Reset every edit on this photo"
                      >
                        Reset All
                      </button>
                    </div>
                  </div>
                  {openLightTone && (
                    <div className="space-y-2 border-t border-zinc-800/80 px-3 pb-3 pt-2">
                      {(
                        [
                          ['brightness', 'Exposure', -50, 50, undefined],
                          ['contrast', 'Contrast', -50, 50, undefined],
                          ['highlights', 'Highlights', -50, 50, undefined],
                          ['shadows', 'Shadows', -50, 50, undefined],
                          ['whites', 'Whites', -50, 50, undefined],
                          ['blacks', 'Blacks', -50, 50, undefined],
                          ['warmth', 'Temp (Warmth)', -50, 50, 'linear-gradient(to right, #3b82f6, #71717a, #f59e0b)'],
                          ['tint', 'Tint (Green/Mag)', -50, 50, 'linear-gradient(to right, #22c55e, #71717a, #ec4899)'],
                        ] as const
                      ).map(([key, label, min, max, trackGrad]) => {
                        const val = (adj[key] as number | undefined) ?? 0;
                        return (
                          <div key={key}>
                            <div
                              onDoubleClick={() => setAdj({ [key]: 0 })}
                              title="Double-click to reset to 0"
                              className="mb-0.5 flex cursor-pointer select-none justify-between text-[10px]"
                            >
                              <span className={val !== 0 ? 'font-medium text-zinc-200' : 'text-zinc-400'}>
                                {label}
                              </span>
                              <span
                                className={`tabular-nums ${
                                  val !== 0 ? 'font-semibold text-amber-400' : 'text-zinc-500'
                                }`}
                              >
                                {val > 0 ? `+${val}` : val}
                              </span>
                            </div>
                            {trackGrad ? (
                              <div
                                style={{ background: trackGrad }}
                                className="flex h-2.5 items-center rounded-full"
                              >
                                <input
                                  type="range"
                                  min={min}
                                  max={max}
                                  value={val}
                                  onDoubleClick={() => setAdj({ [key]: 0 })}
                                  onChange={(e) => setAdj({ [key]: Number(e.target.value) })}
                                  className="h-2.5 w-full cursor-pointer appearance-none bg-transparent [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-zinc-950 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow"
                                />
                              </div>
                            ) : (
                              <input
                                type="range"
                                min={min}
                                max={max}
                                value={val}
                                onDoubleClick={() => setAdj({ [key]: 0 })}
                                onChange={(e) => setAdj({ [key]: Number(e.target.value) })}
                                className="w-full cursor-pointer accent-amber-500"
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Collapsible Presence & Detail Section */}
                <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/60">
                  <div className="flex items-center justify-between px-3 py-2">
                    <button
                      type="button"
                      onClick={() => setOpenPresence((v) => !v)}
                      className="flex flex-1 items-center gap-1.5 text-left text-[11px] font-semibold text-zinc-200 hover:text-amber-300"
                    >
                      <span>{openPresence ? '▾' : '▸'}</span>
                      <span>Presence &amp; Detail</span>
                      {presenceActive && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />}
                    </button>
                    {presenceActive && (
                      <button
                        type="button"
                        onClick={() =>
                          setAdj({
                            dehaze: 0,
                            clarity: 0,
                            vibrance: 0,
                            saturation: 0,
                            sharpness: 0,
                            vignette: 0,
                            grain: 0,
                          })
                        }
                        className="text-[10px] text-zinc-400 hover:text-amber-300"
                        title="Reset Presence & Detail sliders"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  {openPresence && (
                    <div className="space-y-2 border-t border-zinc-800/80 px-3 pb-3 pt-2">
                      {(
                        [
                          ['dehaze', 'Dehaze', -50, 100],
                          ['clarity', 'Clarity / Texture', -50, 100],
                          ['vibrance', 'Vibrance', -50, 50],
                          ['saturation', 'Saturation', -50, 50],
                          ['sharpness', 'Sharpness', 0, 100],
                          ['vignette', 'Vignette', 0, 100],
                          ['grain', 'Film Grain', 0, 100],
                        ] as const
                      ).map(([key, label, min, max]) => {
                        const val = (adj[key] as number | undefined) ?? 0;
                        return (
                          <div key={key}>
                            <div
                              onDoubleClick={() => setAdj({ [key]: 0 })}
                              title="Double-click to reset to 0"
                              className="mb-0.5 flex cursor-pointer select-none justify-between text-[10px]"
                            >
                              <span className={val !== 0 ? 'font-medium text-zinc-200' : 'text-zinc-400'}>
                                {label}
                              </span>
                              <span
                                className={`tabular-nums ${
                                  val !== 0 ? 'font-semibold text-amber-400' : 'text-zinc-500'
                                }`}
                              >
                                {val > 0 ? `+${val}` : val}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={min}
                              max={max}
                              value={val}
                              onDoubleClick={() => setAdj({ [key]: 0 })}
                              onChange={(e) => setAdj({ [key]: Number(e.target.value) })}
                              className="w-full cursor-pointer accent-amber-500"
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Photoshop Camera Raw–Style Tone Curve, 8-Channel HSL Color Mixer & 3-Way Color Grading Wheels */}
                <AdvancedColorPanel adjustments={adj} onChange={setAdj} />
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-zinc-800 p-4 text-center text-[11px] text-zinc-500">
                Click any filled photo frame on the sheet to edit exposure, colors, skin smooth,
                and wedding LUT presets.
              </div>
            )}
          </div>
        )}

        {tab === 'frame' && (
          <div className="space-y-4">
            {selectedSlotId && selectedPlacement ? (
              <>
                <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                  <div className="text-[11px] font-semibold text-zinc-300">
                    Crop, Zoom &amp; Orientation
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-[10px] text-zinc-400">
                      <span>Zoom</span>
                      <span>{selectedPlacement.zoom.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={4}
                      step={0.05}
                      value={selectedPlacement.zoom}
                      onChange={(e) =>
                        onUpdatePlacement(selectedSlotId, { zoom: Number(e.target.value) })
                      }
                      className="w-full accent-amber-500"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-[10px] text-zinc-400">
                      <span>Straighten / Rotate</span>
                      <span>{selectedPlacement.rotation}°</span>
                    </div>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={1}
                      value={selectedPlacement.rotation}
                      onChange={(e) =>
                        onUpdatePlacement(selectedSlotId, { rotation: Number(e.target.value) })
                      }
                      className="w-full accent-amber-500"
                    />
                  </div>

                  <div className="grid grid-cols-4 gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePlacement(selectedSlotId, {
                          rotation: (selectedPlacement.rotation + 90) % 360,
                        })
                      }
                      className="flex items-center justify-center gap-0.5 rounded border border-zinc-700 bg-zinc-900 py-1 text-[10px] hover:bg-zinc-800"
                    >
                      <RotateCw className="h-3 w-3" /> 90°
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePlacement(selectedSlotId, { flipH: !selectedPlacement.flipH })
                      }
                      className={`flex items-center justify-center gap-0.5 rounded border py-1 text-[10px] ${
                        selectedPlacement.flipH
                          ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                          : 'border-zinc-700 bg-zinc-900'
                      }`}
                    >
                      <FlipHorizontal2 className="h-3 w-3" /> H
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePlacement(selectedSlotId, { flipV: !selectedPlacement.flipV })
                      }
                      className={`flex items-center justify-center gap-0.5 rounded border py-1 text-[10px] ${
                        selectedPlacement.flipV
                          ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                          : 'border-zinc-700 bg-zinc-900'
                      }`}
                    >
                      <FlipVertical2 className="h-3 w-3" /> V
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePlacement(selectedSlotId, {
                          zoom: 1,
                          panX: 0,
                          panY: 0,
                          rotation: 0,
                          flipH: false,
                          flipV: false,
                        })
                      }
                      className="flex items-center justify-center gap-0.5 rounded border border-zinc-700 bg-zinc-900 py-1 text-[10px] hover:bg-zinc-800"
                    >
                      <RotateCcw className="h-3 w-3" /> Reset
                    </button>
                  </div>
                </div>

                {/* Unlocked Frame Transform (Move, Resize, Rotate, Order, Delete) */}
                {!isDesignLocked && selectedSlotResolved && onUpdateSlotOverride && (
                  <div className="space-y-2.5 rounded-xl border border-amber-500/25 bg-zinc-950/60 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-amber-300">
                        Frame Transform ({selectedSlotResolved.name})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSlotOverride(selectedSlotId, {
                            x: undefined,
                            y: undefined,
                            width: undefined,
                            height: undefined,
                            rotation: 0,
                          })
                        }
                        className="text-[10px] text-zinc-400 underline hover:text-amber-300"
                      >
                        Reset Box
                      </button>
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] text-zinc-400">
                        <span>Frame Tilt / Rotation</span>
                        <span>{selectedSlotResolved.rotation || 0}°</span>
                      </div>
                      <input
                        type="range"
                        min={-45}
                        max={45}
                        step={1}
                        value={selectedSlotResolved.rotation || 0}
                        onChange={(e) =>
                          onUpdateSlotOverride(selectedSlotId, { rotation: Number(e.target.value) })
                        }
                        className="w-full accent-amber-500"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-1 text-[10px]">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSlotOverride(selectedSlotId, {
                            zOrder: (selectedSlotResolved.zOrder || 0) + 15,
                          })
                        }
                        className="flex items-center justify-center gap-1 rounded border border-zinc-700 bg-zinc-900 py-1 hover:bg-zinc-800"
                      >
                        <ArrowUp className="h-3 w-3" /> Forward
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSlotOverride(selectedSlotId, {
                            zOrder: Math.max(-50, (selectedSlotResolved.zOrder || 0) - 15),
                          })
                        }
                        className="flex items-center justify-center gap-1 rounded border border-zinc-700 bg-zinc-900 py-1 hover:bg-zinc-800"
                      >
                        <ArrowDown className="h-3 w-3" /> Back
                      </button>
                      {onDeleteOrHideSlot && (
                        <button
                          type="button"
                          onClick={() => onDeleteOrHideSlot(selectedSlotId)}
                          className="flex items-center justify-center gap-1 rounded border border-red-500/35 bg-red-500/10 py-1 text-red-300 hover:bg-red-500/20"
                        >
                          <Trash2 className="h-3 w-3" /> Remove
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Frame Graphics: Border, Radius, Shadow, Opacity (always editable on any template) */}
                <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                  <div className="text-[11px] font-semibold text-zinc-300">
                    Frame Borders &amp; Effects
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-zinc-400">Border Color</span>
                    <input
                      type="color"
                      value={selectedPlacement.borderColor || '#ffffff'}
                      onChange={(e) =>
                        onUpdatePlacement(selectedSlotId, { borderColor: e.target.value })
                      }
                      className="h-6 w-10 cursor-pointer rounded border border-zinc-700 bg-transparent"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>Border Width</span>
                      <span>{selectedPlacement.borderWidth || 0}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={40}
                      value={selectedPlacement.borderWidth || 0}
                      onChange={(e) =>
                        onUpdatePlacement(selectedSlotId, { borderWidth: Number(e.target.value) })
                      }
                      className="w-full accent-amber-500"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>Corner Radius</span>
                      <span>{selectedPlacement.cornerRadius || 0}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={240}
                      step={5}
                      value={selectedPlacement.cornerRadius || 0}
                      onChange={(e) =>
                        onUpdatePlacement(selectedSlotId, { cornerRadius: Number(e.target.value) })
                      }
                      className="w-full accent-amber-500"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>Drop Shadow</span>
                      <span>{selectedPlacement.shadowBlur || 0}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={60}
                      value={selectedPlacement.shadowBlur || 0}
                      onChange={(e) =>
                        onUpdatePlacement(selectedSlotId, { shadowBlur: Number(e.target.value) })
                      }
                      className="w-full accent-amber-500"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>Opacity</span>
                      <span>{Math.round((selectedPlacement.opacity ?? 1) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={selectedPlacement.opacity ?? 1}
                      onChange={(e) =>
                        onUpdatePlacement(selectedSlotId, { opacity: Number(e.target.value) })
                      }
                      className="w-full accent-amber-500"
                    />
                  </div>
                </div>
              </>
            ) : (
              <p className="text-[11px] text-zinc-500">Select a frame on the sheet first.</p>
            )}
          </div>
        )}

        {tab === 'design' && activeSheet && (
          <div className="space-y-4">
            {isDesignLocked && onToggleDesignLock && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-500/40 bg-sky-500/10 p-2.5 text-[10.5px] text-sky-200">
                <span>Unlock canvas to drag &amp; resize PSD layers or frames on the sheet.</span>
                <button
                  type="button"
                  onClick={onToggleDesignLock}
                  className="shrink-0 rounded-lg bg-sky-500 px-2.5 py-1 text-[10px] font-bold text-zinc-950 hover:bg-sky-400"
                >
                  Unlock
                </button>
              </div>
            )}
            {/* Quick Add Photo Frames */}
            {onAddExtraSlot && (
              <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-amber-300">
                    + Add Photo Frame
                  </span>
                  <span className="text-[10px] text-zinc-500">Drag corners to resize</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => onAddExtraSlot('rect')}
                    className="flex items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 py-1.5 font-medium text-zinc-200 hover:border-amber-400 hover:text-amber-200"
                  >
                    <ImagePlus className="h-3 w-3 text-amber-400" />
                    Rectangle
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddExtraSlot('rounded')}
                    className="flex items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 py-1.5 font-medium text-zinc-200 hover:border-amber-400 hover:text-amber-200"
                  >
                    <ImagePlus className="h-3 w-3 text-amber-400" />
                    Rounded
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddExtraSlot('circle')}
                    className="flex items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 py-1.5 font-medium text-zinc-200 hover:border-amber-400 hover:text-amber-200"
                  >
                    <ImagePlus className="h-3 w-3 text-amber-400" />
                    Circle
                  </button>
                </div>
              </div>
            )}

            {/* Quick Add Canva Design Shapes */}
            {onAddShapeElement && (
              <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                <div className="text-[11px] font-semibold text-sky-300">
                  + Add Shapes, Frames &amp; Dividers
                </div>
                <div className="grid grid-cols-3 gap-1 text-[10px]">
                  {(
                    [
                      ['rect', 'Rectangle'],
                      ['rounded-rect', 'Card'],
                      ['circle', 'Circle'],
                      ['diamond', 'Diamond'],
                      ['heart', 'Heart'],
                      ['gold-frame', 'Gold Border'],
                      ['line', 'Divider Line'],
                    ] as Array<[DesignShapeType, string]>
                  ).map(([type, label]) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => onAddShapeElement(type)}
                      className="rounded-lg border border-zinc-700 bg-zinc-900 px-1.5 py-1.5 font-medium text-zinc-200 hover:border-sky-400 hover:text-sky-200"
                    >
                      + {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Selected Design Element / Component Properties */}
            {selectedElement && onUpdateElement ? (
              <div className="space-y-2.5 rounded-xl border border-sky-500/40 bg-sky-950/15 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-bold text-sky-200">
                    {selectedElement.name}
                  </span>
                  <div className="flex items-center gap-1">
                    {onDuplicateElement && (
                      <button
                        type="button"
                        onClick={() => onDuplicateElement(selectedElement.id)}
                        className="rounded p-1 text-zinc-300 hover:bg-zinc-800"
                        title="Duplicate"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                    )}
                    {onDeleteElement && (
                      <button
                        type="button"
                        onClick={() => onDeleteElement(selectedElement.id)}
                        className="rounded p-1 text-zinc-400 hover:bg-red-500/20 hover:text-red-300"
                        title="Hide / Delete layer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Stack Position & Blend Mode */}
                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateElement(selectedElement.id, {
                        placementLayer:
                          selectedElement.placementLayer === 'above-slots'
                            ? 'below-slots'
                            : 'above-slots',
                      })
                    }
                    className="flex items-center justify-center gap-1 rounded border border-zinc-700 bg-zinc-900 py-1 font-medium text-zinc-200 hover:border-sky-400"
                  >
                    {selectedElement.placementLayer === 'above-slots' ? (
                      <>
                        <ArrowDown className="h-3 w-3 text-sky-400" /> Send Behind Photos
                      </>
                    ) : (
                      <>
                        <ArrowUp className="h-3 w-3 text-sky-400" /> Bring Above Photos
                      </>
                    )}
                  </button>
                  <select
                    value={selectedElement.blendMode || 'normal'}
                    onChange={(e) =>
                      onUpdateElement(selectedElement.id, {
                        blendMode: e.target.value as ElementBlendMode,
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-zinc-200"
                    title="Photoshop Blend Mode"
                  >
                    <option value="normal">Blend: Normal</option>
                    <option value="multiply">Multiply</option>
                    <option value="screen">Screen</option>
                    <option value="overlay">Overlay</option>
                    <option value="soft-light">Soft Light</option>
                  </select>
                </div>

                <div>
                  <div className="flex justify-between text-[10px] text-zinc-400">
                    <span>Opacity</span>
                    <span>{Math.round((selectedElement.opacity ?? 1) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={selectedElement.opacity ?? 1}
                    onChange={(e) =>
                      onUpdateElement(selectedElement.id, { opacity: Number(e.target.value) })
                    }
                    className="w-full accent-sky-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[10px] text-zinc-400">
                    <span>Rotate</span>
                    <span>{selectedElement.rotation || 0}°</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={359}
                    step={1}
                    value={selectedElement.rotation || 0}
                    onChange={(e) =>
                      onUpdateElement(selectedElement.id, { rotation: Number(e.target.value) })
                    }
                    className="w-full accent-sky-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[10px] text-zinc-400">
                    <span>Drop Shadow</span>
                    <span>{selectedElement.shadowBlur || 0}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={60}
                    step={2}
                    value={selectedElement.shadowBlur || 0}
                    onChange={(e) =>
                      onUpdateElement(selectedElement.id, { shadowBlur: Number(e.target.value) })
                    }
                    className="w-full accent-sky-400"
                  />
                </div>

                {selectedElement.kind === 'shape' && (
                  <div className="space-y-2 border-t border-zinc-800 pt-2">
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <label className="flex items-center gap-1.5 text-zinc-300">
                        Fill
                        <input
                          type="color"
                          value={selectedElement.fillColor === 'transparent' ? '#000000' : selectedElement.fillColor || '#d97706'}
                          onChange={(e) =>
                            onUpdateElement(selectedElement.id, { fillColor: e.target.value })
                          }
                          className="h-6 w-8 cursor-pointer rounded border border-zinc-700 bg-transparent"
                        />
                      </label>
                      <label className="flex cursor-pointer items-center gap-1 text-zinc-300">
                        <input
                          type="checkbox"
                          checked={!!selectedElement.fillGradientEnd}
                          onChange={(e) =>
                            onUpdateElement(selectedElement.id, {
                              fillGradientEnd: e.target.checked ? '#be185d' : undefined,
                            })
                          }
                          className="accent-sky-400"
                        />
                        Gradient
                      </label>
                      {selectedElement.fillGradientEnd && (
                        <input
                          type="color"
                          value={selectedElement.fillGradientEnd}
                          onChange={(e) =>
                            onUpdateElement(selectedElement.id, { fillGradientEnd: e.target.value })
                          }
                          className="h-6 w-8 cursor-pointer rounded border border-zinc-700 bg-transparent"
                        />
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="text-zinc-400">Border ({selectedElement.strokeWidth || 0}px)</span>
                      <input
                        type="range"
                        min={0}
                        max={30}
                        value={selectedElement.strokeWidth || 0}
                        onChange={(e) =>
                          onUpdateElement(selectedElement.id, { strokeWidth: Number(e.target.value) })
                        }
                        className="flex-1 accent-sky-400"
                      />
                      <input
                        type="color"
                        value={selectedElement.strokeColor || '#fbbf24'}
                        onChange={(e) =>
                          onUpdateElement(selectedElement.id, { strokeColor: e.target.value })
                        }
                        className="h-6 w-7 cursor-pointer rounded border border-zinc-700 bg-transparent"
                      />
                    </div>
                  </div>
                )}

                {selectedElement.kind === 'psd-layer' && onHideElementAcrossAll && (
                  <button
                    type="button"
                    onClick={() => onHideElementAcrossAll(selectedElement)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 py-1.5 text-[10px] font-semibold text-red-200 hover:bg-red-500/25"
                  >
                    <Sparkles className="h-3 w-3" />
                    Remove This Card From All Similar PSDs
                  </button>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-zinc-800 px-3 py-2.5 text-[10px] text-zinc-400">
                Click any PSD ornament, shape, border, or promo card directly on the sheet (or in
                the Layers list below) to move, resize, rotate, change opacity, or delete it.
              </div>
            )}

            {/* Photoshop-Style Compact Layers List */}
            <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-200">
                  <Layers className="h-3.5 w-3.5 text-sky-400" />
                  Sheet &amp; PSD Layers
                </span>
                {activeTemplate?.source === 'market-psd' &&
                  !activeTemplate.elementsSynced &&
                  onUnpackTemplateElements && (
                    <button
                      type="button"
                      disabled={unpackingElements}
                      onClick={onUnpackTemplateElements}
                      className="rounded bg-sky-500 px-2 py-0.5 text-[10px] font-bold text-zinc-950 hover:bg-sky-400 disabled:opacity-50"
                    >
                      {unpackingElements ? 'Unpacking...' : 'Unpack PSD Art'}
                    </button>
                  )}
              </div>

              <div className="max-h-60 space-y-1 overflow-y-auto pr-0.5">
                {[...(activeSheet.elements || [])]
                  .sort((a, b) => {
                    if (a.placementLayer !== b.placementLayer) {
                      return a.placementLayer === 'above-slots' ? -1 : 1;
                    }
                    return b.zOrder - a.zOrder;
                  })
                  .map((el) => {
                    const isSel = selectedElementId === el.id;
                    return (
                      <div
                        key={el.id}
                        className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] transition ${
                          el.hidden
                            ? 'border-zinc-800/70 bg-zinc-950/40 text-zinc-500 opacity-65'
                            : isSel
                              ? 'border-sky-400 bg-sky-500/15 text-sky-100'
                              : 'border-zinc-800 bg-zinc-900/70 text-zinc-200 hover:border-zinc-700'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (el.hidden && onUpdateElement) {
                              onUpdateElement(el.id, { hidden: false });
                            }
                            onSelectSlot?.(null);
                            onSelectText?.(null);
                            onSelectElement?.(el.id);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                        >
                          <span className="rounded bg-zinc-800 px-1 py-0.5 text-[9px] text-zinc-400">
                            {el.placementLayer === 'above-slots' ? 'Top' : 'Bg'}
                          </span>
                          <span className="truncate font-medium">{el.name}</span>
                        </button>
                        {onUpdateElement && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateElement(el.id, { hidden: !el.hidden })
                            }
                            title={el.hidden ? 'Show layer' : 'Hide layer'}
                            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                          >
                            {el.hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                          </button>
                        )}
                      </div>
                    );
                  })}

                {effectiveSlots.map((slot) => (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => {
                      onSelectElement?.(null);
                      onSelectText?.(null);
                      onSelectSlot?.(slot.id);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg border px-2 py-1 text-left text-[10.5px] transition ${
                      selectedSlotId === slot.id
                        ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                        : 'border-zinc-800 bg-zinc-900/50 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    <span className="truncate font-medium">Frame: {slot.name}</span>
                    <span className="text-[9px] text-amber-300">Photo</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'sheet' && activeSheet && (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">Sheet Title</label>
              <input
                type="text"
                value={activeSheet.title}
                onChange={(e) =>
                  onUpdateSheet(activeSheet.id, (s) => ({ ...s, title: e.target.value }))
                }
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs"
              />
            </div>

            {/* Whole-Sheet Gradient & Color Contrast (works on both Built-in & Market PSDs!) */}
            {(() => {
              const sg: SheetColorGrade = { ...DEFAULT_SHEET_GRADE, ...(activeSheet.sheetGrade || {}) };
              const updateGrade = (patch: Partial<SheetColorGrade>) =>
                onUpdateSheet(activeSheet.id, (s) => ({
                  ...s,
                  sheetGrade: { ...DEFAULT_SHEET_GRADE, ...(s.sheetGrade || {}), ...patch },
                }));
              return (
                <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-amber-300">
                      Sheet Gradient &amp; Contrast
                    </span>
                    <button
                      type="button"
                      onClick={() => updateGrade(SHEET_GRADIENT_PRESETS[0].patch)}
                      className="text-[10px] text-zinc-400 underline hover:text-amber-300"
                    >
                      Reset
                    </button>
                  </div>

                  {/* Quick Look Presets */}
                  <div className="grid grid-cols-2 gap-1">
                    {SHEET_GRADIENT_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => updateGrade(p.patch)}
                        className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-[10px] text-zinc-200 hover:border-amber-400 hover:text-amber-200"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  {/* Sheet Contrast / Brightness / Saturation / Warmth */}
                  {[
                    { key: 'contrast' as const, label: 'Sheet Contrast', min: -40, max: 40 },
                    { key: 'brightness' as const, label: 'Sheet Brightness', min: -40, max: 40 },
                    { key: 'saturation' as const, label: 'Sheet Color Vibrancy', min: -40, max: 40 },
                    { key: 'warmth' as const, label: 'Sheet Warmth', min: -40, max: 40 },
                  ].map((s) => (
                    <div key={s.key}>
                      <div className="flex justify-between text-[10px] text-zinc-400">
                        <span>{s.label}</span>
                        <span>{sg[s.key] > 0 ? `+${sg[s.key]}` : sg[s.key]}</span>
                      </div>
                      <input
                        type="range"
                        min={s.min}
                        max={s.max}
                        value={sg[s.key]}
                        onChange={(e) => updateGrade({ [s.key]: Number(e.target.value) })}
                        className="w-full accent-amber-500"
                      />
                    </div>
                  ))}

                  {/* Sheet Gradient Color Overlay */}
                  <div className="space-y-2 border-t border-zinc-800 pt-2">
                    <label className="flex cursor-pointer items-center justify-between text-[11px] font-medium text-zinc-200">
                      <span>Gradient Color Overlay</span>
                      <input
                        type="checkbox"
                        checked={sg.gradientEnabled}
                        onChange={(e) => updateGrade({ gradientEnabled: e.target.checked })}
                        className="accent-amber-500"
                      />
                    </label>

                    {sg.gradientEnabled && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <label className="flex items-center gap-1.5 text-zinc-400">
                            Color 1
                            <input
                              type="color"
                              value={sg.gradientColorA}
                              onChange={(e) => updateGrade({ gradientColorA: e.target.value })}
                              className="h-6 w-8 cursor-pointer rounded border border-zinc-700 bg-transparent"
                            />
                          </label>
                          <label className="flex items-center gap-1.5 text-zinc-400">
                            Color 2
                            <input
                              type="color"
                              value={sg.gradientColorB}
                              onChange={(e) => updateGrade({ gradientColorB: e.target.value })}
                              className="h-6 w-8 cursor-pointer rounded border border-zinc-700 bg-transparent"
                            />
                          </label>
                          <select
                            value={sg.gradientBlend}
                            onChange={(e) =>
                              updateGrade({
                                gradientBlend: e.target.value as SheetColorGrade['gradientBlend'],
                              })
                            }
                            className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-[10px] text-zinc-200"
                          >
                            <option value="soft-light">Soft Light</option>
                            <option value="overlay">Overlay</option>
                            <option value="screen">Screen</option>
                            <option value="multiply">Multiply</option>
                            <option value="normal">Normal</option>
                          </select>
                        </div>

                        <div>
                          <div className="flex justify-between text-[10px] text-zinc-400">
                            <span>Gradient Strength</span>
                            <span>{Math.round(sg.gradientOpacity * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min={0.05}
                            max={0.75}
                            step={0.02}
                            value={sg.gradientOpacity}
                            onChange={(e) => updateGrade({ gradientOpacity: Number(e.target.value) })}
                            className="w-full accent-amber-500"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-[10px] text-zinc-400">
                            <span>Angle</span>
                            <span>{sg.gradientAngle}°</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={360}
                            step={5}
                            value={sg.gradientAngle}
                            onChange={(e) => updateGrade({ gradientAngle: Number(e.target.value) })}
                            className="w-full accent-amber-500"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Sheet Background Tint Override */}
            <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-zinc-300">
                  Background Color / Tint
                </span>
                {activeSheet.customBgColor && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSheet(activeSheet.id, (s) => ({
                        ...s,
                        customBgColor: undefined,
                      }))
                    }
                    className="text-[10px] text-amber-400 underline"
                  >
                    Reset
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={activeSheet.customBgColor || '#1f1612'}
                  onChange={(e) =>
                    onUpdateSheet(activeSheet.id, (s) => ({
                      ...s,
                      customBgColor: e.target.value,
                      customBgOpacity: s.customBgOpacity ?? 0.85,
                    }))
                  }
                  className="h-7 w-10 cursor-pointer rounded border border-zinc-700 bg-transparent"
                />
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={activeSheet.customBgOpacity ?? 0.85}
                  onChange={(e) =>
                    onUpdateSheet(activeSheet.id, (s) => ({
                      ...s,
                      customBgOpacity: Number(e.target.value),
                    }))
                  }
                  className="flex-1 accent-amber-500"
                />
              </div>
            </div>

            {/* Editable Text on PSD & Ceremony Badges (unlocked even on Market PSDs!) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold text-zinc-300">
                  PSD Text &amp; Names / Dates
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (onStartReplaceBox) {
                        onStartReplaceBox();
                      } else {
                        onAddTextOverlay('Client Name & Date', {
                          coverBgColor: '#ffffff',
                          color: '#18181b',
                          boxWidth: 0.28,
                          boxHeight: 0.08,
                          fontSize: 46,
                        });
                      }
                    }}
                    className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] font-bold ring-1 transition ${
                      replaceBoxMode
                        ? 'bg-sky-500 text-zinc-950 ring-sky-300'
                        : 'bg-sky-500/20 text-sky-200 ring-sky-400/40 hover:bg-sky-500/30'
                    }`}
                    title="Drag a box directly over any baked text (like 'THE NEW ROYALS') to cover & replace it automatically"
                  >
                    <Eraser className="h-3 w-3" />
                    {replaceBoxMode ? 'Draw Box on Sheet...' : 'Replace Baked'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddTextOverlay()}
                    className="rounded bg-amber-500 px-2 py-1 text-[10px] font-bold text-zinc-950 hover:bg-amber-400"
                  >
                    + Text
                  </button>
                </div>
              </div>
              <p className="text-[10px] leading-relaxed text-zinc-500">
                Click or double-click text directly on the sheet to edit or drag it. Use{' '}
                <strong className="text-sky-300">Replace Baked</strong> to cover client names/dates
                flattened inside a Market PSD.
              </p>
              {onUploadCustomFonts && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-zinc-300">
                      Studio Fonts ({customFonts.length} custom)
                    </span>
                    <button
                      type="button"
                      onClick={onUploadCustomFonts}
                      className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25"
                    >
                      + Upload Font (.ttf/.otf)
                    </button>
                  </div>
                  {customFonts.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {customFonts.map((f) => (
                        <span
                          key={f.fileName}
                          className="inline-flex items-center gap-1 rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] text-zinc-200"
                        >
                          {f.family}
                          {onDeleteCustomFont && (
                            <button
                              type="button"
                              onClick={() => onDeleteCustomFont(f.fileName)}
                              className="text-zinc-400 hover:text-red-400"
                              title={`Remove font ${f.family}`}
                            >
                              ×
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div className="flex flex-wrap gap-1">
                {BADGE_PRESETS.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => onAddTextOverlay(b)}
                    className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[10px] text-zinc-300 hover:border-amber-400 hover:text-amber-200"
                  >
                    + {b}
                  </button>
                ))}
              </div>
            </div>

            {/* Active Text Overlays */}
            {activeSheet.textOverlays.map((txt: TextOverlay) => {
              const isSelectedText = selectedTextId === txt.id;
              return (
              <div
                id={`inspector-txt-${txt.id}`}
                key={txt.id}
                onClick={() => onSelectText?.(txt.id)}
                className={`space-y-2 rounded-xl border bg-zinc-950/60 p-2.5 transition ${
                  isSelectedText
                    ? 'border-amber-400 ring-1 ring-amber-400/40'
                    : 'border-zinc-800 hover:border-zinc-700'
                }`}
              >
                {txt.imageFile && (
                  <div className="flex items-center justify-between text-[10px]">
                    <span className={txt.edited ? 'text-amber-300' : 'text-emerald-300'}>
                      {txt.edited ? 'Edited Text (Live Font)' : 'Original PSD Typography'}
                    </span>
                    {txt.edited && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSheet(activeSheet.id, (s) => ({
                            ...s,
                            textOverlays: s.textOverlays.map((t) =>
                              t.id === txt.id
                                ? { ...t, text: t.originalText || t.text, edited: false }
                                : t
                            ),
                          }))
                        }
                        className="text-sky-400 underline hover:text-sky-300"
                      >
                        Reset PSD Font
                      </button>
                    )}
                  </div>
                )}
                <div className="flex items-start gap-1.5">
                  <textarea
                    rows={txt.text.includes('\n') || txt.text.length > 40 ? 3 : 1}
                    value={txt.text}
                    onChange={(e) =>
                      onUpdateSheet(activeSheet.id, (s) => ({
                        ...s,
                        textOverlays: s.textOverlays.map((t) =>
                          t.id === txt.id ? { ...t, text: e.target.value, edited: true } : t
                        ),
                      }))
                    }
                    className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs"
                  />
                  <input
                    type="color"
                    value={txt.color}
                    onChange={(e) =>
                      onUpdateSheet(activeSheet.id, (s) => ({
                        ...s,
                        textOverlays: s.textOverlays.map((t) =>
                          t.id === txt.id ? { ...t, color: e.target.value, edited: true } : t
                        ),
                      }))
                    }
                    className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSheet(activeSheet.id, (s) => ({
                        ...s,
                        psdTextSynced: true,
                        textOverlays: s.textOverlays.filter((t) => t.id !== txt.id),
                      }))
                    }
                    className="rounded p-1 text-zinc-500 hover:text-red-400"
                    title="Delete / hide text"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                  <select
                    value={txt.fontFamily}
                    onChange={(e) =>
                      onUpdateSheet(activeSheet.id, (s) => ({
                        ...s,
                        textOverlays: s.textOverlays.map((t) =>
                          t.id === txt.id ? { ...t, fontFamily: e.target.value, edited: true } : t
                        ),
                      }))
                    }
                    className="col-span-2 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1"
                  >
                    <option value="Georgia">Georgia Serif</option>
                    <option value="Times New Roman">Classic Roman</option>
                    <option value="Arial">Clean Sans</option>
                    <option value="Brush Script MT">Calligraphy Script</option>
                    {customFonts.map((f) => (
                      <option key={f.fileName} value={f.family}>
                        {f.family} (Studio Font)
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={8}
                    max={300}
                    value={txt.fontSize}
                    onChange={(e) =>
                      onUpdateSheet(activeSheet.id, (s) => ({
                        ...s,
                        textOverlays: s.textOverlays.map((t) =>
                          t.id === txt.id
                            ? { ...t, fontSize: Number(e.target.value) || 36, edited: true }
                            : t
                        ),
                      }))
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1"
                    title="Font Size"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-zinc-900/50 px-2 py-1 text-[10px]">
                  <label className="flex cursor-pointer items-center gap-1.5 text-zinc-300">
                    <input
                      type="checkbox"
                      checked={!!txt.coverBgColor}
                      onChange={(e) =>
                        onUpdateSheet(activeSheet.id, (s) => ({
                          ...s,
                          textOverlays: s.textOverlays.map((t) =>
                            t.id === txt.id
                              ? {
                                  ...t,
                                  coverBgColor: e.target.checked ? t.coverBgColor || '#ffffff' : undefined,
                                  boxWidth: t.boxWidth || 0.28,
                                  boxHeight: t.boxHeight || 0.08,
                                }
                              : t
                          ),
                        }))
                      }
                      className="accent-sky-500"
                    />
                    <span>Cover Old Text Patch</span>
                  </label>
                  {txt.coverBgColor && (
                    <input
                      type="color"
                      value={txt.coverBgColor}
                      onChange={(e) =>
                        onUpdateSheet(activeSheet.id, (s) => ({
                          ...s,
                          textOverlays: s.textOverlays.map((t) =>
                            t.id === txt.id ? { ...t, coverBgColor: e.target.value } : t
                          ),
                        }))
                      }
                      title="Patch background color (or use Pick Bg on canvas bar)"
                      className="h-5 w-7 cursor-pointer rounded border border-zinc-700 bg-transparent"
                    />
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-[10px] text-zinc-400">
                  <label>
                    X: {Math.round(txt.x * 100)}%
                    <input
                      type="range"
                      min={0.05}
                      max={0.95}
                      step={0.01}
                      value={txt.x}
                      onChange={(e) => {
                        const nx = Number(e.target.value);
                        onUpdateSheet(activeSheet.id, (s) => ({
                          ...s,
                          textOverlays: s.textOverlays.map((t) => {
                            if (t.id !== txt.id) return t;
                            const dx = nx - t.x;
                            const bx = typeof t.boxX === 'number' ? t.boxX + dx : undefined;
                            return { ...t, x: nx, boxX: bx };
                          }),
                        }));
                      }}
                      className="w-full accent-amber-500"
                    />
                  </label>
                  <label>
                    Y: {Math.round(txt.y * 100)}%
                    <input
                      type="range"
                      min={0.05}
                      max={0.95}
                      step={0.01}
                      value={txt.y}
                      onChange={(e) => {
                        const ny = Number(e.target.value);
                        onUpdateSheet(activeSheet.id, (s) => ({
                          ...s,
                          textOverlays: s.textOverlays.map((t) => {
                            if (t.id !== txt.id) return t;
                            const dy = ny - t.y;
                            const by = typeof t.boxY === 'number' ? t.boxY + dy : undefined;
                            return { ...t, y: ny, boxY: by };
                          }),
                        }));
                      }}
                      className="w-full accent-amber-500"
                    />
                  </label>
                </div>

                {txt.coverBgColor && (
                  <div className="grid grid-cols-2 gap-2 text-[10px] text-zinc-400">
                    <label>
                      Patch W: {Math.round((txt.boxWidth || 0.28) * 100)}%
                      <input
                        type="range"
                        min={0.06}
                        max={0.9}
                        step={0.01}
                        value={txt.boxWidth || 0.28}
                        onChange={(e) => {
                          const nw = Number(e.target.value);
                          onUpdateSheet(activeSheet.id, (s) => ({
                            ...s,
                            textOverlays: s.textOverlays.map((t) =>
                              t.id === txt.id ? { ...t, boxWidth: nw, boxX: t.x - nw / 2 } : t
                            ),
                          }));
                        }}
                        className="w-full accent-sky-500"
                      />
                    </label>
                    <label>
                      Patch H: {Math.round((txt.boxHeight || 0.08) * 100)}%
                      <input
                        type="range"
                        min={0.03}
                        max={0.6}
                        step={0.01}
                        value={txt.boxHeight || 0.08}
                        onChange={(e) => {
                          const nh = Number(e.target.value);
                          onUpdateSheet(activeSheet.id, (s) => ({
                            ...s,
                            textOverlays: s.textOverlays.map((t) =>
                              t.id === txt.id ? { ...t, boxHeight: nh, boxY: t.y - nh / 2 } : t
                            ),
                          }));
                        }}
                        className="w-full accent-sky-500"
                      />
                    </label>
                  </div>
                )}
              </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
};
