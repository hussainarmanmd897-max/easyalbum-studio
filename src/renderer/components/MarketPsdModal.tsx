import React, { useRef, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FileCode2,
  FolderUp,
  Layers,
  Loader2,
  SlidersHorizontal,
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
  customCategories?: string[];
  onAddCategory?: (categoryName: string) => void;
  onClose: () => void;
  onImported: (template: AlbumTemplate, applyNow?: boolean) => void;
}

export const MarketPsdModal: React.FC<MarketPsdModalProps> = ({
  isOpen,
  customCategories = [],
  onAddCategory,
  onClose,
  onImported,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState('Uploading PSD & detecting photo frames...');
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Instant 1-click import skips confusing layer selection whenever frames are auto-detected
  const [instantAutoImport, setInstantAutoImport] = useState(true);
  const [showAdvancedLayers, setShowAdvancedLayers] = useState(false);

  const [inspection, setInspection] = useState<ParsedPsdInspection | null>(null);
  const [selectedSlotIds, setSelectedSlotIds] = useState<Set<string>>(new Set());
  const [templateName, setTemplateName] = useState('');
  const [occasion, setOccasion] = useState<string>('Wedding');
  const [newCategoryDraft, setNewCategoryDraft] = useState('');
  const [addingCat, setAddingCat] = useState(false);
  const [sizePresetId, setSizePresetId] = useState('12x36');

  if (!isOpen) return null;

  const allCategoryChoices = Array.from(
    new Set<string>([...OCCASION_CATEGORIES, ...customCategories])
  );
  const resolveOccasionAndLabel = (
    chosen: string
  ): { occ: OccasionCategory; categoryLabel: string } => {
    const match = OCCASION_CATEGORIES.find(
      (o) => o.toLowerCase() === chosen.trim().toLowerCase()
    );
    return {
      occ: match || 'General',
      categoryLabel: chosen.trim().toUpperCase() || 'WEDDING',
    };
  };

  const inspectUploadedOrLocalPath = async (psdPath: string) => {
    setUploadPct(null);
    setLoadingStatus('Auto-detecting photo frames in PSD...');
    const info = await albumApi.inspectPsd(psdPath);
    return info;
  };

  const applyInspectionToReview = (info: ParsedPsdInspection) => {
    setInspection(info);
    setSelectedSlotIds(new Set(info.detectedSlotLayerIds));
    setTemplateName(info.fileName.replace(/\.(psd|psb)$/i, ''));
    setSizePresetId(info.suggestedSizePresetId);
    // Only open advanced layer picker automatically if auto-detection found 0 frames
    setShowAdvancedLayers(info.detectedSlotLayerIds.length === 0);
  };

  const processPsdPaths = async (paths: string[]) => {
    if (paths.length === 0) return;

    if (instantAutoImport || paths.length > 1) {
      let importedCount = 0;
      const skippedNames: string[] = [];

      for (let i = 0; i < paths.length; i++) {
        const psdPath = paths[i];
        const fileLabel = psdPath.split(/[\\/]/).pop() || `PSD ${i + 1}`;
        setLoadingStatus(
          paths.length > 1
            ? `Auto-importing (${i + 1}/${paths.length}): "${fileLabel}"...`
            : `Auto-importing "${fileLabel}"...`
        );
        const info = await inspectUploadedOrLocalPath(psdPath);

        if (info.detectedSlotLayerIds.length === 0) {
          if (paths.length === 1) {
            // Fall back smoothly to visual picker for this unusual PSD
            applyInspectionToReview(info);
            setError(
              'Could not auto-detect frames in this PSD. Check the photo frame layers below and click Import.'
            );
            return;
          }
          skippedNames.push(info.fileName);
          continue;
        }

        const { occ, categoryLabel } = resolveOccasionAndLabel(occasion);
        const tpl = await albumApi.importMarketPsd({
          sourcePsdPath: info.sourcePsdPath,
          name: info.fileName.replace(/\.(psd|psb)$/i, ''),
          occasion: occ,
          categoryLabel,
          sizePresetId: info.suggestedSizePresetId,
          selectedSlotLayerIds: info.detectedSlotLayerIds,
        });
        importedCount++;
        onImported(tpl, i === paths.length - 1);
      }

      if (importedCount > 0) {
        setInspection(null);
        onClose();
        if (skippedNames.length > 0) {
          setError(`Imported ${importedCount} PSD(s). Skipped: ${skippedNames.join(', ')}`);
        }
        return;
      }
      if (skippedNames.length > 0) {
        setError(
          `No clipping-mask photo frames auto-detected in: ${skippedNames.join(', ')}. Turn off "Instant 1-Click Auto-Import" to pick frames manually.`
        );
      }
      return;
    }

    // Single PSD preview mode (when Instant Auto-Import is unchecked)
    const info = await inspectUploadedOrLocalPath(paths[0]);
    applyInspectionToReview(info);
  };

  const processBrowserFiles = async (fileList: File[]) => {
    const valid = fileList.filter((f) => /\.(psd|psb)$/i.test(f.name));
    if (valid.length === 0) {
      setError('Please select valid .psd or .psb Photoshop files.');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const uploadedPaths: string[] = [];
      for (let i = 0; i < valid.length; i++) {
        const file = valid[i];
        setUploadPct(0);
        const prefix = valid.length > 1 ? `(${i + 1}/${valid.length}) ` : '';
        setLoadingStatus(`Uploading ${prefix}"${file.name}"... 0%`);
        const uploadedPath = await uploadBrowserFileWithProgress(file, (pct, loaded, total) => {
          setUploadPct(pct);
          const mbLoaded = (loaded / (1024 * 1024)).toFixed(1);
          const mbTotal = (total / (1024 * 1024)).toFixed(1);
          setLoadingStatus(`Uploading ${prefix}"${file.name}"... ${pct}% (${mbLoaded} / ${mbTotal} MB)`);
        });
        uploadedPaths.push(uploadedPath);
      }
      setUploadPct(null);
      await processPsdPaths(uploadedPaths);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload or import PSD file.');
    } finally {
      setLoading(false);
      setUploadPct(null);
    }
  };

  const handleBrowsePsd = async () => {
    setError(null);
    if (!window.albumApi) {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
        fileInputRef.current.click();
      }
      return;
    }
    setLoading(true);
    setLoadingStatus('Selecting PSD file(s)...');
    try {
      const files = await albumApi.pickFiles({
        title: 'Select Market PSD Template(s) (.psd)',
        filters: [{ name: 'Adobe Photoshop PSD', extensions: ['psd', 'psb'] }],
        multi: true,
      });
      if (!files || files.length === 0) {
        setLoading(false);
        return;
      }
      await processPsdPaths(files);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import PSD file.');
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
      setError('Select at least one layer to act as a Photo Frame.');
      setShowAdvancedLayers(true);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const { occ, categoryLabel } = resolveOccasionAndLabel(occasion);
      const tpl = await albumApi.importMarketPsd({
        sourcePsdPath: inspection.sourcePsdPath,
        name: templateName,
        occasion: occ,
        categoryLabel,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 backdrop-blur-sm sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl sm:max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex items-center gap-2.5">
            <FileCode2 className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-base font-semibold text-zinc-100">
                Quick Import Market PSD
              </h2>
              <p className="text-xs text-zinc-400">
                1-click import — automatically locks the PSD design so you only swap &amp; edit photos
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setInspection(null);
              setError(null);
              onClose();
            }}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Hidden native multi-file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".psd,.PSD,.psb,.PSB"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            if (files.length > 0) void processBrowserFiles(files);
          }}
        />

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {error && (
            <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}

          {!inspection ? (
            <div className="space-y-4">
              {/* Simple top settings before selecting PSD */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-zinc-400">Category:</span>
                  <select
                    value={occasion}
                    onChange={(e) => setOccasion(e.target.value)}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-100"
                  >
                    {allCategoryChoices.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  {addingCat ? (
                    <span className="flex items-center gap-1">
                      <input
                        type="text"
                        value={newCategoryDraft}
                        onChange={(e) => setNewCategoryDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && newCategoryDraft.trim()) {
                            e.preventDefault();
                            const clean = newCategoryDraft.trim();
                            onAddCategory?.(clean);
                            setOccasion(clean);
                            setNewCategoryDraft('');
                            setAddingCat(false);
                          }
                        }}
                        placeholder="e.g. Instagram"
                        className="w-28 rounded border border-amber-400 bg-zinc-900 px-2 py-0.5 text-xs text-zinc-100 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (newCategoryDraft.trim()) {
                            const clean = newCategoryDraft.trim();
                            onAddCategory?.(clean);
                            setOccasion(clean);
                            setNewCategoryDraft('');
                          }
                          setAddingCat(false);
                        }}
                        className="rounded bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-zinc-950"
                      >
                        Add
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingCat(true)}
                      className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] text-amber-300 hover:border-amber-400"
                    >
                      + New Category
                    </button>
                  )}
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-zinc-300">
                  <input
                    type="checkbox"
                    checked={instantAutoImport}
                    onChange={(e) => setInstantAutoImport(e.target.checked)}
                    className="accent-amber-500"
                  />
                  <span>
                    <strong className="text-amber-300">Instant 1-Click Auto-Import</strong> (no layer selection needed)
                  </span>
                </label>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const dropped = Array.from(e.dataTransfer.files || []);
                  if (dropped.length > 0) void processBrowserFiles(dropped);
                }}
                className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-14 text-center transition ${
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
                      Drop Market .PSD File(s) Here or Browse
                    </h3>
                    <p className="mt-1.5 max-w-md text-xs text-zinc-400">
                      Select one or multiple 8-bit RGB Market `.psd` files. EasyAlbum auto-detects the
                      photo frames, preserves all original PSD artwork, and lets you place &amp; edit
                      photos immediately.
                    </p>
                    <button
                      type="button"
                      onClick={handleBrowsePsd}
                      className="mt-5 rounded-xl bg-amber-500 px-6 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
                    >
                      Select .PSD File(s)...
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Clean Visual Preview */}
              <div className="relative overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
                <img
                  src={inspection.previewDataUrl}
                  alt="PSD Preview"
                  className="mx-auto block max-h-72 w-full object-contain"
                />
                {/* Highlight overlays for detected slots */}
                <div className="pointer-events-none absolute inset-0 mx-auto aspect-auto">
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
                          className="absolute flex items-center justify-center border-2 border-amber-400 bg-amber-400/15"
                        >
                          <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-zinc-950 shadow">
                            Photo {idx + 1}
                          </span>
                        </div>
                      );
                    })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Template Name</label>
                  <input
                    type="text"
                    value={templateName}
                    onChange={(e) => setTemplateName(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Category</label>
                  <select
                    value={occasion}
                    onChange={(e) => setOccasion(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100"
                  >
                    {allCategoryChoices.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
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
                  Canvas: <strong className="text-zinc-200">{inspection.widthPx}×{inspection.heightPx}px</strong> ({inspection.dpi} DPI) •{' '}
                  <strong className="text-amber-400">{selectedSlotIds.size} photo frame(s)</strong> ready
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedLayers((v) => !v)}
                    className="flex items-center gap-1 text-zinc-300 underline hover:text-amber-300"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    {showAdvancedLayers ? (
                      <>
                        Hide Layer Picker <ChevronDown className="h-3 w-3" />
                      </>
                    ) : (
                      <>
                        Wrong frames? Adjust Layers <ChevronRight className="h-3 w-3" />
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInspection(null);
                      setError(null);
                    }}
                    className="text-amber-400 underline hover:text-amber-300"
                  >
                    Choose Different PSD
                  </button>
                </div>
              </div>

              {/* Collapsible Advanced Layer Picker (Hidden by default!) */}
              {showAdvancedLayers && (
                <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
                  <div className="flex items-center justify-between border-b border-zinc-800 px-3.5 py-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                      <Layers className="h-4 w-4 text-amber-400" />
                      Optional Frame Override ({inspection.layers.length} layers)
                    </div>
                    <span className="text-[11px] text-zinc-400">Check only photo frame layers</span>
                  </div>
                  <div className="max-h-56 divide-y divide-zinc-800/70 overflow-y-auto">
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
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-medium">
                              {layer.clipping ? `↳ ${layer.name}` : layer.name}
                            </div>
                            <div className="flex flex-wrap gap-1 text-[10px] text-zinc-500">
                              <span>{layer.width}×{layer.height}</span>
                              {layer.hasClippedAbove && (
                                <span className="rounded bg-emerald-500/20 px-1 text-emerald-300">
                                  Photo Frame
                                </span>
                              )}
                              {layer.isDemoClippedPhoto && (
                                <span className="rounded bg-sky-500/15 px-1 text-sky-300">
                                  Sample Photo (Auto-Replaced)
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-zinc-800 px-6 py-3.5">
          <button
            type="button"
            onClick={() => {
              setInspection(null);
              setError(null);
              onClose();
            }}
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
                {saving
                  ? 'Importing PSD...'
                  : `Import & Apply PSD Now (${selectedSlotIds.size} frames)`}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
