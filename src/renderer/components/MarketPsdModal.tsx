import React, { useRef, useState } from 'react';
import {
  CheckSquare,
  FileCode2,
  FolderUp,
  Layers,
  Loader2,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { ALBUM_SIZE_PRESETS } from '../../shared/presets';
import { albumApi, uploadBrowserFileWithProgress } from '../api';
import {
  AlbumTemplate,
  OCCASION_CATEGORIES,
  OccasionCategory,
  ParsedPsdInspection,
} from '../../shared/types';

interface MarketPsdModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (template: AlbumTemplate, applyNow?: boolean) => void;
}

export const MarketPsdModal: React.FC<MarketPsdModalProps> = ({
  isOpen,
  onClose,
  onImported,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState('Uploading PSD & detecting photo frame layers...');
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inspection, setInspection] = useState<ParsedPsdInspection | null>(null);
  const [selectedSlotIds, setSelectedSlotIds] = useState<Set<string>>(new Set());
  const [templateName, setTemplateName] = useState('');
  const [occasion, setOccasion] = useState<OccasionCategory>('Wedding');
  const [sizePresetId, setSizePresetId] = useState('12x36');

  if (!isOpen) return null;

  const inspectUploadedOrLocalPath = async (psdPath: string) => {
    setUploadPct(null);
    setLoadingStatus('Reading Photoshop layers & auto-detecting photo frames...');
    const info = await albumApi.inspectPsd(psdPath);
    setInspection(info);
    setSelectedSlotIds(new Set(info.detectedSlotLayerIds));
    setTemplateName(info.fileName.replace(/\.(psd|psb)$/i, ''));
    setSizePresetId(info.suggestedSizePresetId);
  };

  const processBrowserFile = async (file: File) => {
    if (!/\.(psd|psb)$/i.test(file.name)) {
      setError(`"${file.name}" is not a .psd or .psb file.`);
      return;
    }
    setError(null);
    setLoading(true);
    setUploadPct(0);
    setLoadingStatus(`Uploading "${file.name}" (0%)...`);
    try {
      const uploadedPath = await uploadBrowserFileWithProgress(file, (pct, loaded, total) => {
        setUploadPct(pct);
        const mbLoaded = (loaded / (1024 * 1024)).toFixed(1);
        const mbTotal = (total / (1024 * 1024)).toFixed(1);
        setLoadingStatus(`Uploading "${file.name}"... ${pct}% (${mbLoaded} / ${mbTotal} MB)`);
      });
      await inspectUploadedOrLocalPath(uploadedPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload or parse PSD file.');
    } finally {
      setLoading(false);
      setUploadPct(null);
    }
  };

  const handleBrowsePsd = async () => {
    setError(null);
    // In browser / Render / localhost mode, trigger native JSX <input type="file"> synchronously
    if (!window.albumApi) {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
        fileInputRef.current.click();
      }
      return;
    }
    setLoading(true);
    setLoadingStatus('Opening PSD file...');
    try {
      const files = await albumApi.pickFiles({
        title: 'Select Market PSD Template (.psd)',
        filters: [{ name: 'Adobe Photoshop PSD', extensions: ['psd', 'psb'] }],
        multi: false,
      });
      if (!files || files.length === 0) {
        setLoading(false);
        return;
      }
      await inspectUploadedOrLocalPath(files[0]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse PSD file.');
    } finally {
      setLoading(false);
    }
  };

  const toggleSlot = (layerId: string) => {
    setSelectedSlotIds((prev) => {
      const next = new Set(prev);
      if (next.has(layerId)) next.delete(layerId);
      else next.add(layerId);
      return next;
    });
  };

  const handleSaveTemplate = async (applyNow = true) => {
    if (!inspection) return;
    if (selectedSlotIds.size === 0) {
      setError('Select at least one layer on the right list to act as a Photo Slot.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const tpl = await albumApi.importMarketPsd({
        sourcePsdPath: inspection.sourcePsdPath,
        name: templateName,
        occasion,
        sizePresetId,
        selectedSlotLayerIds: Array.from(selectedSlotIds),
      });
      onImported(tpl, applyNow);
      setInspection(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import market PSD.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <FileCode2 className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-base font-semibold text-zinc-100">
                Import Market PSD Template
              </h2>
              <p className="text-xs text-zinc-400">
                Auto-detects clipping-mask frames &amp; photo slots from any 12×36 / market PSD
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Hidden native file input for fast, reliable browser PSD selection */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".psd,.PSD,.psb,.PSB"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void processBrowserFile(file);
          }}
        />

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}

          {!inspection ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const droppedFile = e.dataTransfer.files?.[0];
                if (droppedFile) void processBrowserFile(droppedFile);
              }}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-16 text-center transition ${
                dragOver
                  ? 'border-amber-400 bg-amber-500/10'
                  : 'border-zinc-700 bg-zinc-950/60'
              }`}
            >
              {loading ? (
                <>
                  <Loader2 className="mb-3 h-10 w-10 animate-spin text-amber-400" />
                  <p className="text-sm font-medium text-zinc-200">{loadingStatus}</p>
                  {uploadPct !== null && (
                    <div className="mt-3 h-2 w-64 overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full bg-amber-500 transition-all duration-150"
                        style={{ width: `${uploadPct}%` }}
                      />
                    </div>
                  )}
                </>
              ) : (
                <>
                  <FolderUp className="mb-3 h-12 w-12 text-amber-400" />
                  <h3 className="text-base font-semibold text-zinc-100">
                    Drop or Select a Market .PSD File
                  </h3>
                  <p className="mt-1.5 max-w-md text-xs text-zinc-400">
                    Works offline &amp; online with layered 8-bit RGB PSDs. Clipping-mask frames are
                    detected automatically, or you can check any layer manually.
                  </p>
                  <button
                    type="button"
                    onClick={handleBrowsePsd}
                    className="mt-5 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
                  >
                    Browse .PSD File...
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left: Preview + Metadata */}
              <div className="space-y-4 lg:col-span-7">
                <div className="relative overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
                  <img
                    src={inspection.previewDataUrl}
                    alt="PSD Preview"
                    className="block w-full object-contain"
                  />
                  {/* Highlight overlays for selected photo slots */}
                  <div className="pointer-events-none absolute inset-0">
                    {inspection.layers
                      .filter((l) => selectedSlotIds.has(l.id))
                      .map((l, idx) => {
                        const leftPct = (l.left / inspection.widthPx) * 100;
                        const topPct = (l.top / inspection.heightPx) * 100;
                        const widthPct = (l.width / inspection.widthPx) * 100;
                        const heightPct = (l.height / inspection.heightPx) * 100;
                        return (
                          <div
                            key={l.id}
                            style={{
                              left: `${leftPct}%`,
                              top: `${topPct}%`,
                              width: `${widthPct}%`,
                              height: `${heightPct}%`,
                            }}
                            className="absolute flex items-center justify-center border-2 border-amber-400 bg-amber-400/20"
                          >
                            <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-zinc-950 shadow">
                              Slot {idx + 1}
                            </span>
                          </div>
                        );
                      })}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-3 sm:col-span-1">
                    <label className="mb-1 block text-xs text-zinc-400">Template Name</label>
                    <input
                      type="text"
                      value={templateName}
                      onChange={(e) => setTemplateName(e.target.value)}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-zinc-400">Occasion</label>
                    <select
                      value={occasion}
                      onChange={(e) => setOccasion(e.target.value as OccasionCategory)}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100"
                    >
                      {OCCASION_CATEGORIES.map((occ) => (
                        <option key={occ} value={occ}>
                          {occ}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-zinc-400">Sheet Size</label>
                    <select
                      value={sizePresetId}
                      onChange={(e) => setSizePresetId(e.target.value)}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100"
                    >
                      {ALBUM_SIZE_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-2.5 text-xs text-zinc-400">
                  <span>
                    Canvas: <strong className="text-zinc-200">{inspection.widthPx}×{inspection.heightPx}px</strong> ({inspection.dpi} DPI)
                  </span>
                  <span>
                    Selected Photo Slots:{' '}
                    <strong className="text-amber-400">{selectedSlotIds.size}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={handleBrowsePsd}
                    className="text-amber-400 underline hover:text-amber-300"
                  >
                    Choose Different PSD
                  </button>
                </div>
              </div>

              {/* Right: PSD Layer Stack Picker */}
              <div className="flex flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 lg:col-span-5">
                <div className="flex items-center justify-between border-b border-zinc-800 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                    <Layers className="h-4 w-4 text-amber-400" />
                    PSD Layers ({inspection.layers.length})
                  </div>
                  <span className="text-[11px] text-zinc-400">Check layers = Photo Slots</span>
                </div>
                <div className="max-h-96 flex-1 divide-y divide-zinc-800/70 overflow-y-auto">
                  {[...inspection.layers].reverse().map((layer) => {
                    const checked = selectedSlotIds.has(layer.id);
                    const disabled = layer.isGroup || layer.width <= 4 || layer.height <= 4;
                    return (
                      <button
                        key={layer.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => toggleSlot(layer.id)}
                        style={{ paddingLeft: `${12 + layer.depth * 14}px` }}
                        className={`flex w-full items-center gap-2.5 py-2 pr-3 text-left text-xs transition ${
                          checked
                            ? 'bg-amber-500/15 text-amber-100'
                            : 'hover:bg-zinc-900 text-zinc-300'
                        } ${disabled ? 'opacity-45 cursor-not-allowed' : ''}`}
                      >
                        {checked ? (
                          <CheckSquare className="h-4 w-4 shrink-0 text-amber-400" />
                        ) : (
                          <Square className="h-4 w-4 shrink-0 text-zinc-600" />
                        )}

                        {layer.thumbnailDataUrl ? (
                          <img
                            src={layer.thumbnailDataUrl}
                            alt=""
                            className="h-7 w-9 shrink-0 rounded border border-zinc-700 bg-zinc-900 object-contain"
                          />
                        ) : (
                          <div className="flex h-7 w-9 shrink-0 items-center justify-center rounded border border-zinc-800 bg-zinc-900 text-[10px] text-zinc-500">
                            {layer.isGroup ? 'GRP' : 'LYR'}
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">
                            {layer.clipping ? `↳ ${layer.name}` : layer.name}
                          </div>
                          <div className="flex flex-wrap gap-1 text-[10px] text-zinc-500">
                            <span>{layer.width}×{layer.height}</span>
                            {layer.hasClippedAbove && (
                              <span className="rounded bg-emerald-500/20 px-1 text-emerald-300">
                                Clipping Base
                              </span>
                            )}
                            {layer.isDemoClippedPhoto && (
                              <span className="rounded bg-sky-500/15 px-1 text-sky-300">
                                Demo Photo (Auto-Replaced)
                              </span>
                            )}
                            {layer.hidden && (
                              <span className="rounded bg-zinc-800 px-1 text-zinc-400">
                                Hidden
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-zinc-800 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
          >
            Cancel
          </button>
          {inspection && (
            <>
              <button
                type="button"
                disabled={saving || selectedSlotIds.size === 0}
                onClick={() => handleSaveTemplate(false)}
                className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-50"
              >
                Save to Library Only
              </button>
              <button
                type="button"
                disabled={saving || selectedSlotIds.size === 0}
                onClick={() => handleSaveTemplate(true)}
                className="flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {saving ? 'Extracting Frames & Overlays...' : `Import & Apply PSD Now (${selectedSlotIds.size} frames)`}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
