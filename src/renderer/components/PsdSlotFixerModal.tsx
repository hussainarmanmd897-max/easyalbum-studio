import React, { useEffect, useRef, useState } from 'react';
import {
  CheckSquare,
  Layers,
  Loader2,
  MousePointerClick,
  PlusSquare,
  Square,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  AlbumTemplate,
  CustomSlotRect,
  ParsedPsdInspection,
} from '../../shared/types';
import { albumApi } from '../api';

interface PsdSlotFixerModalProps {
  template: AlbumTemplate | null;
  onClose: () => void;
  onSaveSlots: (
    tpl: AlbumTemplate,
    selectedLayerIds: string[],
    customRects: CustomSlotRect[]
  ) => Promise<void>;
}

export const PsdSlotFixerModal: React.FC<PsdSlotFixerModalProps> = ({
  template,
  onClose,
  onSaveSlots,
}) => {
  const [inspection, setInspection] = useState<ParsedPsdInspection | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedLayerIds, setSelectedLayerIds] = useState<Set<string>>(new Set());
  const [customRects, setCustomRects] = useState<CustomSlotRect[]>([]);
  const [drawMode, setDrawMode] = useState(false);
  const [dragBox, setDragBox] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(
    null
  );
  const previewBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!template) {
      setInspection(null);
      setError(null);
      setDrawMode(false);
      setDragBox(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    albumApi
      .inspectTemplatePsd(template.id)
      .then((res) => {
        if (cancelled) return;
        if (!res) {
          setError('Original source PSD file not found for this template.');
          return;
        }
        setInspection(res);
        const initial =
          res.currentlyActiveLayerIds && res.currentlyActiveLayerIds.length > 0
            ? res.currentlyActiveLayerIds
            : res.detectedSlotLayerIds;
        setSelectedLayerIds(new Set(initial));
        setCustomRects(res.existingCustomRects || []);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [template]);

  if (!template) return null;

  const toggleLayer = (id: string) => {
    setSelectedLayerIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const addPresetSideCover = (side: 'left' | 'right') => {
    if (!inspection) return;
    const w = inspection.widthPx;
    const h = inspection.heightPx;
    const rect: CustomSlotRect =
      side === 'right'
        ? {
            name: 'Right Couple Photo',
            x: Math.round(w * 0.43),
            y: 0,
            width: Math.round(w * 0.57),
            height: h,
            featherPct: 16,
          }
        : {
            name: 'Left Hero Photo',
            x: 0,
            y: 0,
            width: Math.round(w * 0.56),
            height: h,
            featherPct: 16,
          };
    setCustomRects((prev) => [...prev, rect]);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSaveSlots(template, Array.from(selectedLayerIds), customRects);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const toNormCoords = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = previewBoxRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { nx, ny };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawMode || !inspection) return;
    const pt = toNormCoords(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragBox({ x1: pt.nx, y1: pt.ny, x2: pt.nx, y2: pt.ny });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawMode || !dragBox) return;
    const pt = toNormCoords(e);
    if (!pt) return;
    setDragBox((prev) => (prev ? { ...prev, x2: pt.nx, y2: pt.ny } : null));
  };

  const handlePointerUp = () => {
    if (!drawMode || !dragBox || !inspection) {
      setDragBox(null);
      return;
    }
    const left = Math.min(dragBox.x1, dragBox.x2);
    const top = Math.min(dragBox.y1, dragBox.y2);
    const width = Math.abs(dragBox.x2 - dragBox.x1);
    const height = Math.abs(dragBox.y2 - dragBox.y1);
    setDragBox(null);
    if (width >= 0.04 && height >= 0.04) {
      setCustomRects((prev) => [
        ...prev,
        {
          name: `Custom Photo ${selectedLayerIds.size + prev.length + 1}`,
          x: Math.round(left * inspection.widthPx),
          y: Math.round(top * inspection.heightPx),
          width: Math.round(width * inspection.widthPx),
          height: Math.round(height * inspection.heightPx),
          featherPct: 14,
        },
      ]);
      setDrawMode(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-zinc-100">
              <Layers className="h-4 w-4 text-emerald-400" />
              Fix Photo Slots — {template.name}
            </h2>
            <p className="text-[11px] text-zinc-400">
              Check any missing PSD layer below, or add a soft-feathered Cover Frame over a baked couple photo.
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

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {error && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}

          {loading || !inspection ? (
            <div className="flex flex-col items-center justify-center py-16 text-zinc-400">
              <Loader2 className="mb-2 h-8 w-8 animate-spin text-amber-400" />
              Reading original PSD layers...
            </div>
          ) : (
            <>
              {/* Baked Background Guidance Banner when wide PSD has only 1 detected layer */}
              {inspection.widthPx / Math.max(1, inspection.heightPx) >= 1.8 &&
                selectedLayerIds.size + customRects.length <= 1 && (
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-100">
                    <strong>Baked Photo Helper:</strong> Photoshop `.PSD` files often leave only{' '}
                    <strong>{selectedLayerIds.size}</strong> changeable frame layer and flatten the
                    girl/couple image into <strong>Background</strong>. If the girl/couple layer
                    below isn&apos;t listed separately, click{' '}
                    <strong className="text-emerald-300">+ Cover Right Photo</strong> (or{' '}
                    <strong className="text-emerald-300">+ Cover Left Photo</strong>) below and hit{' '}
                    <strong>Save &amp; Apply</strong>!
                  </div>
                )}

              {/* Quick Actions Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedLayerIds(new Set(inspection.detectedSlotLayerIds))}
                    className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-400"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    Auto-Detect All ({inspection.detectedSlotLayerIds.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => addPresetSideCover('left')}
                    className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                    title="Use if the left photo in this PSD was flattened into Background"
                  >
                    <PlusSquare className="h-3.5 w-3.5" />
                    + Cover Left Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => addPresetSideCover('right')}
                    className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                    title="Use if the right couple photo in this PSD was flattened into Background"
                  >
                    <PlusSquare className="h-3.5 w-3.5" />
                    + Cover Right Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawMode((v) => !v)}
                    className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                      drawMode
                        ? 'bg-sky-500 text-zinc-950'
                        : 'border border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                    }`}
                  >
                    <MousePointerClick className="h-3.5 w-3.5" />
                    {drawMode ? 'Drag Box on Image...' : '+ Draw Custom Area'}
                  </button>
                </div>
                <span className="text-xs text-zinc-400">
                  Active slots:{' '}
                  <strong className="text-amber-300">
                    {selectedLayerIds.size + customRects.length}
                  </strong>
                </span>
              </div>

              {/* Exact Aspect-Ratio Preview Box with Overlays */}
              <div className="flex justify-center rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                <div
                  ref={previewBoxRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  style={{
                    aspectRatio: `${inspection.widthPx} / ${Math.max(1, inspection.heightPx)}`,
                    maxHeight: '280px',
                    width:
                      inspection.widthPx >= inspection.heightPx
                        ? '100%'
                        : `${Math.round((inspection.widthPx / Math.max(1, inspection.heightPx)) * 280)}px`,
                  }}
                  className={`relative overflow-hidden rounded-lg bg-zinc-900 select-none ${
                    drawMode ? 'cursor-crosshair ring-2 ring-sky-400' : 'ring-1 ring-zinc-700'
                  }`}
                >
                  <img
                    src={inspection.previewDataUrl}
                    alt="PSD Layers Preview"
                    draggable={false}
                    className="pointer-events-none block h-full w-full object-fill"
                  />

                  {/* PSD Layer Slot Boxes */}
                  {inspection.layers
                    .filter((l) => selectedLayerIds.has(l.id))
                    .map((l, idx) => (
                      <div
                        key={l.id}
                        style={{
                          left: `${(l.left / inspection.widthPx) * 100}%`,
                          top: `${(l.top / inspection.heightPx) * 100}%`,
                          width: `${(l.width / inspection.widthPx) * 100}%`,
                          height: `${(l.height / inspection.heightPx) * 100}%`,
                        }}
                        className="pointer-events-none absolute flex items-center justify-center border-2 border-amber-400 bg-amber-400/15"
                      >
                        <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-zinc-950 shadow">
                          Photo {idx + 1}
                        </span>
                      </div>
                    ))}

                  {/* Custom Cover Frames */}
                  {customRects.map((cr, idx) => (
                    <div
                      key={`custom-${idx}`}
                      style={{
                        left: `${(cr.x / inspection.widthPx) * 100}%`,
                        top: `${(cr.y / inspection.heightPx) * 100}%`,
                        width: `${(cr.width / inspection.widthPx) * 100}%`,
                        height: `${(cr.height / inspection.heightPx) * 100}%`,
                      }}
                      className="absolute flex items-center justify-center border-2 border-dashed border-emerald-400 bg-emerald-400/15"
                    >
                      <span className="rounded bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-zinc-950 shadow">
                        Cover {selectedLayerIds.size + idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCustomRects((prev) => prev.filter((_, i) => i !== idx))
                        }
                        title="Remove cover frame"
                        className="absolute right-1 top-1 rounded bg-black/75 p-1 text-red-300 hover:bg-red-600 hover:text-white"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}

                  {dragBox && (
                    <div
                      style={{
                        left: `${Math.min(dragBox.x1, dragBox.x2) * 100}%`,
                        top: `${Math.min(dragBox.y1, dragBox.y2) * 100}%`,
                        width: `${Math.abs(dragBox.x2 - dragBox.x1) * 100}%`,
                        height: `${Math.abs(dragBox.y2 - dragBox.y1) * 100}%`,
                      }}
                      className="pointer-events-none absolute border-2 border-sky-400 bg-sky-400/20"
                    />
                  )}
                </div>
              </div>

              {/* Layer Checklist */}
              <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
                <div className="flex items-center justify-between border-b border-zinc-800 px-3.5 py-2 text-xs">
                  <span className="font-semibold text-zinc-200">
                    PSD Layers ({inspection.layers.length}) — Check all layers that hold photos
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    If the couple layer has no checkbox below, use “+ Cover Right/Left Photo” above
                  </span>
                </div>
                <div className="max-h-60 divide-y divide-zinc-800/70 overflow-y-auto">
                  {[...inspection.layers].reverse().map((layer) => {
                    const checked = selectedLayerIds.has(layer.id);
                    const disabled = layer.width <= 4 || layer.height <= 4;
                    const wPct = Math.round((layer.width / Math.max(1, inspection.widthPx)) * 100);
                    const hPct = Math.round((layer.height / Math.max(1, inspection.heightPx)) * 100);
                    return (
                      <button
                        key={layer.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => toggleLayer(layer.id)}
                        style={{ paddingLeft: `${12 + layer.depth * 14}px` }}
                        className={`flex w-full items-center gap-2.5 py-1.5 pr-3 text-left text-xs transition ${
                          checked
                            ? 'bg-amber-500/15 text-amber-100'
                            : 'text-zinc-300 hover:bg-zinc-900'
                        } ${disabled ? 'cursor-not-allowed opacity-45' : ''}`}
                      >
                        {checked ? (
                          <CheckSquare className="h-4 w-4 shrink-0 text-amber-400" />
                        ) : (
                          <Square className="h-4 w-4 shrink-0 text-zinc-600" />
                        )}
                        {layer.thumbnailDataUrl && (
                          <img
                            src={layer.thumbnailDataUrl}
                            alt=""
                            className="h-7 w-7 shrink-0 rounded border border-zinc-700 bg-zinc-900 object-contain"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">
                            {layer.clipping ? `↳ ${layer.name}` : layer.name}
                          </div>
                          <div className="flex flex-wrap gap-1.5 text-[10px] text-zinc-500">
                            <span>
                              {layer.width}×{layer.height}px ({wPct}%×{hPct}%)
                            </span>
                            {layer.isGroup && (
                              <span className="rounded bg-zinc-800 px-1 text-zinc-300">Group</span>
                            )}
                            {layer.hidden && (
                              <span className="rounded bg-red-500/15 px-1 text-red-300">Hidden</span>
                            )}
                            {layer.autoDetectedSlot && (
                              <span className="rounded bg-emerald-500/15 px-1 text-emerald-300">
                                Auto-Detected
                              </span>
                            )}
                            {layer.isPhotographic && (
                              <span className="rounded bg-amber-500/15 px-1 text-amber-300">
                                Photo Pixels
                              </span>
                            )}
                            {layer.isDemoClippedPhoto && (
                              <span className="rounded bg-sky-500/15 px-1 text-sky-300">
                                Clipped Photo
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-zinc-800 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || loading || !inspection || selectedLayerIds.size + customRects.length === 0}
            onClick={() => void handleSave()}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save &amp; Apply ({selectedLayerIds.size + customRects.length} Frames)
          </button>
        </div>
      </div>
    </div>
  );
};
