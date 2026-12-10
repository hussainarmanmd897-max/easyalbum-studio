import React, { useState } from 'react';
import {
  ClipboardCopy,
  ClipboardPaste,
  FlipHorizontal2,
  FlipVertical2,
  Lock,
  Palette,
  RotateCcw,
  RotateCw,
  Sliders,
  Sparkles,
  Trash2,
  Type,
} from 'lucide-react';
import { DEFAULT_ADJUSTMENTS } from '../../shared/presets';
import {
  AlbumSheet,
  ColorPreset,
  PhotoAdjustments,
  PhotoItem,
  SkinSmoothLevel,
  SlotPlacement,
  TextOverlay,
} from '../../shared/types';
import { mediaUrl } from '../media';

interface PhotoEditorInspectorProps {
  activeSheet: AlbumSheet | null;
  selectedSlotId: string | null;
  selectedPlacement: SlotPlacement | undefined;
  selectedPhoto: PhotoItem | undefined;
  copiedAdjustments: PhotoAdjustments | null;
  onCopyAdjustments: (adj: PhotoAdjustments) => void;
  onUpdatePlacement: (slotId: string, patch: Partial<SlotPlacement>) => void;
  onApplyAdjustmentsToSheet: (adj: PhotoAdjustments) => void;
  onUpdateSheet: (sheetId: string, updater: (s: AlbumSheet) => AlbumSheet) => void;
  onAddTextOverlay: (presetText?: string) => void;
  isDesignLocked?: boolean;
}

const PRESET_CARDS: Array<{ id: ColorPreset; label: string }> = [
  { id: 'none', label: 'Natural' },
  { id: 'cinematic-gold', label: 'Cinematic Gold' },
  { id: 'royal-warm', label: 'Royal Warm' },
  { id: 'pastel-airy', label: 'Pastel Airy' },
  { id: 'moody', label: 'Moody' },
  { id: 'matte-film', label: 'Matte Film' },
  { id: 'bw', label: 'Classic B&W' },
  { id: 'sepia', label: 'Sepia' },
  { id: 'vivid', label: 'Vivid' },
];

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
  selectedSlotId,
  selectedPlacement,
  selectedPhoto,
  copiedAdjustments,
  onCopyAdjustments,
  onUpdatePlacement,
  onApplyAdjustmentsToSheet,
  onUpdateSheet,
  onAddTextOverlay,
  isDesignLocked = false,
}) => {
  const [tab, setTab] = useState<'photo' | 'frame' | 'sheet'>('photo');

  const adj = selectedPlacement?.adjustments || DEFAULT_ADJUSTMENTS;

  const setAdj = (patch: Partial<PhotoAdjustments>) => {
    if (!selectedSlotId) return;
    onUpdatePlacement(selectedSlotId, {
      adjustments: { ...adj, ...patch },
    });
  };

  return (
    <aside className="flex w-76 shrink-0 flex-col border-l border-zinc-800 bg-zinc-900/70 text-xs">
      {/* Inspector Tabs */}
      <div className="grid grid-cols-3 border-b border-zinc-800 text-[11px] font-semibold">
        <button
          type="button"
          onClick={() => setTab('photo')}
          className={`flex items-center justify-center gap-1 py-2.5 transition ${
            tab === 'photo'
              ? 'border-b-2 border-amber-400 bg-zinc-900 text-amber-300'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Sliders className="h-3.5 w-3.5" />
          Photo Edit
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
          <Palette className="h-3.5 w-3.5" />
          Crop &amp; Frame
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
          <Type className="h-3.5 w-3.5" />
          Sheet &amp; Text
        </button>
      </div>

      {isDesignLocked && (
        <div className="flex items-center gap-1.5 border-b border-sky-500/20 bg-sky-500/10 px-3 py-1.5 text-[10px] font-medium text-sky-200">
          <Lock className="h-3 w-3 shrink-0 text-sky-400" />
          <span>Market PSD design locked — change &amp; adjust photos only</span>
        </div>
      )}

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

                {/* Copy / Paste / Apply Sheet */}
                <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => onCopyAdjustments(adj)}
                    className="flex items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 py-1.5 text-zinc-200 hover:bg-zinc-700"
                  >
                    <ClipboardCopy className="h-3 w-3" /> Copy
                  </button>
                  <button
                    type="button"
                    disabled={!copiedAdjustments}
                    onClick={() => copiedAdjustments && setAdj(copiedAdjustments)}
                    className="flex items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 py-1.5 text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
                  >
                    <ClipboardPaste className="h-3 w-3" /> Paste
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyAdjustmentsToSheet(adj)}
                    className="flex items-center justify-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 py-1.5 font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    <Sparkles className="h-3 w-3" /> All Slots
                  </button>
                </div>

                {/* AI Auto + Skin Smooth */}
                <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5">
                  <label className="flex cursor-pointer items-center justify-between">
                    <span className="font-semibold text-sky-300">AI Auto Color &amp; Exposure</span>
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
                </div>

                {/* Wedding LUT Presets */}
                <div>
                  <div className="mb-1.5 text-[11px] font-semibold text-zinc-300">
                    Wedding &amp; Studio Color Looks
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {PRESET_CARDS.map((p) => (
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

                {/* Camera Raw Style Sliders */}
                <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-zinc-300">
                      Light &amp; Color Grading
                    </span>
                    <button
                      type="button"
                      onClick={() => setAdj({ ...DEFAULT_ADJUSTMENTS })}
                      className="text-[10px] text-zinc-400 underline hover:text-amber-300"
                    >
                      Reset
                    </button>
                  </div>

                  {(
                    [
                      ['brightness', 'Exposure / Brightness', -50, 50],
                      ['contrast', 'Contrast', -50, 50],
                      ['highlights', 'Highlights', -50, 50],
                      ['shadows', 'Shadows', -50, 50],
                      ['saturation', 'Saturation', -50, 50],
                      ['vibrance', 'Vibrance', -50, 50],
                      ['warmth', 'Warmth (Temp)', -50, 50],
                      ['tint', 'Tint (Green/Magenta)', -50, 50],
                      ['sharpness', 'Sharpness / Clarity', 0, 100],
                      ['vignette', 'Vignette', 0, 100],
                    ] as const
                  ).map(([key, label, min, max]) => {
                    const val = (adj[key] as number | undefined) ?? 0;
                    return (
                      <div key={key}>
                        <div className="flex justify-between text-[10px] text-zinc-400">
                          <span>{label}</span>
                          <span>{val}</span>
                        </div>
                        <input
                          type="range"
                          min={min}
                          max={max}
                          value={val}
                          onChange={(e) => setAdj({ [key]: Number(e.target.value) })}
                          className="w-full accent-amber-500"
                        />
                      </div>
                    );
                  })}
                </div>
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
                      min={0.5}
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

                {/* Frame Graphics: Border, Radius, Shadow, Opacity */}
                {isDesignLocked ? (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 text-[11px] text-zinc-400">
                    <div className="mb-1 flex items-center gap-1.5 font-semibold text-zinc-300">
                      <Lock className="h-3 w-3 text-sky-400" />
                      Frame Design Locked
                    </div>
                    <p className="text-[10px] text-zinc-500">
                      Original PSD frames, borders, shadows, and masks are preserved. Use Crop &amp;
                      Zoom above to adjust your photo inside the frame.
                    </p>
                  </div>
                ) : (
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
                )}
              </>
            ) : (
              <p className="text-[11px] text-zinc-500">Select a frame on the sheet first.</p>
            )}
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

            {/* Sheet Background Tint Override */}
            {isDesignLocked ? (
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 text-[11px] text-zinc-400">
                <div className="mb-1 flex items-center gap-1.5 font-semibold text-zinc-300">
                  <Lock className="h-3 w-3 text-sky-400" />
                  Market PSD Artwork Locked
                </div>
                <p className="text-[10px] text-zinc-500">
                  Backgrounds, overlays, text, and decorative layers from the original PSD cannot be
                  altered here. Click any frame on the sheet to swap or adjust photos.
                </p>
              </div>
            ) : (
            <>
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

            {/* Wedding Text Badges */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-zinc-300">
                  Ceremony Badges &amp; Titles
                </span>
                <button
                  type="button"
                  onClick={() => onAddTextOverlay()}
                  className="rounded bg-amber-500 px-2 py-1 text-[10px] font-bold text-zinc-950 hover:bg-amber-400"
                >
                  + Custom Text
                </button>
              </div>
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
            {activeSheet.textOverlays.map((txt: TextOverlay) => (
              <div
                key={txt.id}
                className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5"
              >
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={txt.text}
                    onChange={(e) =>
                      onUpdateSheet(activeSheet.id, (s) => ({
                        ...s,
                        textOverlays: s.textOverlays.map((t) =>
                          t.id === txt.id ? { ...t, text: e.target.value } : t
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
                          t.id === txt.id ? { ...t, color: e.target.value } : t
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
                        textOverlays: s.textOverlays.filter((t) => t.id !== txt.id),
                      }))
                    }
                    className="rounded p-1 text-zinc-500 hover:text-red-400"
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
                          t.id === txt.id ? { ...t, fontFamily: e.target.value } : t
                        ),
                      }))
                    }
                    className="col-span-2 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1"
                  >
                    <option value="Georgia">Georgia Serif</option>
                    <option value="Times New Roman">Classic Roman</option>
                    <option value="Arial">Clean Sans</option>
                    <option value="Brush Script MT">Calligraphy Script</option>
                  </select>
                  <input
                    type="number"
                    min={24}
                    max={300}
                    value={txt.fontSize}
                    onChange={(e) =>
                      onUpdateSheet(activeSheet.id, (s) => ({
                        ...s,
                        textOverlays: s.textOverlays.map((t) =>
                          t.id === txt.id ? { ...t, fontSize: Number(e.target.value) || 84 } : t
                        ),
                      }))
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1"
                    title="Font Size"
                  />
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
                      onChange={(e) =>
                        onUpdateSheet(activeSheet.id, (s) => ({
                          ...s,
                          textOverlays: s.textOverlays.map((t) =>
                            t.id === txt.id ? { ...t, x: Number(e.target.value) } : t
                          ),
                        }))
                      }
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
                      onChange={(e) =>
                        onUpdateSheet(activeSheet.id, (s) => ({
                          ...s,
                          textOverlays: s.textOverlays.map((t) =>
                            t.id === txt.id ? { ...t, y: Number(e.target.value) } : t
                          ),
                        }))
                      }
                      className="w-full accent-amber-500"
                    />
                  </label>
                </div>
              </div>
            ))}
            </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
