import React, { useEffect, useState } from 'react';
import {
  Layers,
  Loader2,
  MousePointerClick,
  PlusSquare,
  Wand2,
  X,
} from 'lucide-react';
import {
  AlbumTemplate,
  CustomSlotRect,
  ParsedPsdInspection,
} from '../../shared/types';
import { albumApi } from '../api';
import { PsdLayerPreviewPicker } from './PsdLayerPreviewPicker';

interface PsdSlotFixerModalProps {
  template: AlbumTemplate | null;
  onClose: () => void;
  onSaveSlots: (
    tpl: AlbumTemplate,
    selectedLayerIds: string[],
    customRects: CustomSlotRect[],
    hiddenLayerIds: string[]
  ) => Promise<void>;
  onHideWatermarkAcrossAll?: (tpl: AlbumTemplate, layerId: string) => Promise<void>;
}

export const PsdSlotFixerModal: React.FC<PsdSlotFixerModalProps> = ({
  template,
  onClose,
  onSaveSlots,
  onHideWatermarkAcrossAll,
}) => {
  const [inspection, setInspection] = useState<ParsedPsdInspection | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyHideAll, setBusyHideAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedLayerIds, setSelectedLayerIds] = useState<Set<string>>(new Set());
  const [hiddenLayerIds, setHiddenLayerIds] = useState<Set<string>>(new Set());
  const [customRects, setCustomRects] = useState<CustomSlotRect[]>([]);
  const [drawMode, setDrawMode] = useState(false);

  useEffect(() => {
    if (!template) {
      setInspection(null);
      setError(null);
      setDrawMode(false);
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
        setHiddenLayerIds(new Set(res.currentlyHiddenLayerIds || []));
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
    setHiddenLayerIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const toggleHideLayer = (id: string) => {
    setHiddenLayerIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
        setSelectedLayerIds((slotPrev) => {
          if (!slotPrev.has(id)) return slotPrev;
          const slotNext = new Set(slotPrev);
          slotNext.delete(id);
          return slotNext;
        });
      }
      return next;
    });
  };

  const handleHideAcrossAll = async (layerId: string) => {
    if (!template || !onHideWatermarkAcrossAll) return;
    setBusyHideAll(true);
    setError(null);
    try {
      await onHideWatermarkAcrossAll(template, layerId);
      setHiddenLayerIds((prev) => new Set(prev).add(layerId));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyHideAll(false);
    }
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
      await onSaveSlots(
        template,
        Array.from(selectedLayerIds),
        customRects,
        Array.from(hiddenLayerIds)
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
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
              Click directly on any photo/frame on the PSD preview to select its layer, or cover a baked photo.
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
        <div className="flex-1 space-y-3 overflow-y-auto p-5">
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
              {inspection.widthPx / Math.max(1, inspection.heightPx) >= 1.8 &&
                selectedLayerIds.size + customRects.length <= 1 && (
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-100">
                    <strong>Baked Photo Helper:</strong> Click directly on the missing photo in the preview
                    below to check if a separate Photoshop layer exists. If it was flattened into{' '}
                    <strong>Background</strong>, click{' '}
                    <strong className="text-emerald-300">+ Cover Right Photo</strong> (or{' '}
                    <strong className="text-emerald-300">+ Cover Left Photo</strong>) and hit{' '}
                    <strong>Save &amp; Apply</strong>.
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
                  >
                    <PlusSquare className="h-3.5 w-3.5" />
                    + Cover Left Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => addPresetSideCover('right')}
                    className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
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

              <PsdLayerPreviewPicker
                inspection={inspection}
                selectedLayerIds={selectedLayerIds}
                onToggleLayer={toggleLayer}
                hiddenLayerIds={hiddenLayerIds}
                onToggleHideLayer={toggleHideLayer}
                onHideAcrossAll={onHideWatermarkAcrossAll ? handleHideAcrossAll : undefined}
                busyHideAll={busyHideAll}
                customRects={customRects}
                onRemoveCustomRect={(idx) =>
                  setCustomRects((prev) => prev.filter((_, i) => i !== idx))
                }
                drawMode={drawMode}
                onFinishDrawRect={(rect) => {
                  setCustomRects((prev) => [...prev, rect]);
                  setDrawMode(false);
                }}
              />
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
