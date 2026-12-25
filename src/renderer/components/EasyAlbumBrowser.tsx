import React, { useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  FolderPlus,
  FolderUp,
  ImagePlus,
  Layers,
  Pencil,
  Sparkles,
  Trash2,
  UserCheck,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ALBUM_SIZE_PRESETS } from '../../shared/presets';
import { AlbumProject, AlbumTemplate, PhotoItem } from '../../shared/types';
import { mediaUrl } from '../media';

interface EasyAlbumBrowserProps {
  project: AlbumProject;
  templates: AlbumTemplate[];
  selectedPhotoIds: Set<string>;
  photoUsageCount: Map<string, number>;
  templateUsageSheets?: Map<string, number[]>;
  onTogglePhoto: (photoId: string) => void;
  onSelectUnusedPhotos: () => void;
  onClearPhotoSelection: () => void;
  onImportPhotoFolder: () => void;
  onImportPhotoFiles: () => void;
  onCreateSheetWithTemplateAndSelected: (tpl: AlbumTemplate) => void;
  onSendTemplateToPhotoshop: (tpl: AlbumTemplate) => void;
  onPlacePhotoInActivePs: (photo: PhotoItem) => void;
  onImportPsdFolder: () => void;
  onDeleteTemplate?: (tpl: AlbumTemplate) => void;
  onRenameTemplate?: (tpl: AlbumTemplate, newName: string) => void;
}

export const EasyAlbumBrowser: React.FC<EasyAlbumBrowserProps> = ({
  project,
  templates,
  selectedPhotoIds,
  photoUsageCount,
  templateUsageSheets,
  onTogglePhoto,
  onSelectUnusedPhotos,
  onClearPhotoSelection,
  onImportPhotoFolder,
  onImportPhotoFiles,
  onCreateSheetWithTemplateAndSelected,
  onSendTemplateToPhotoshop,
  onPlacePhotoInActivePs,
  onImportPsdFolder,
  onDeleteTemplate,
  onRenameTemplate,
}) => {
  const [photoTab, setPhotoTab] = useState<'all' | 'unused' | 'used' | 'closeup'>('all');
  const [photoOccasion, setPhotoOccasion] = useState<string>('ALL');
  const [photoZoom, setPhotoZoom] = useState<number>(124);

  const [sizeFilter, setSizeFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [slotFilter, setSlotFilter] = useState<string>('ALL');
  const [psdSearch, setPsdSearch] = useState<string>('');
  const [matchSlotCount, setMatchSlotCount] = useState<boolean>(false);
  const [psdZoom, setPsdZoom] = useState<number>(186);

  const photoOccasions = useMemo(() => {
    const set = new Set<string>();
    project.photos.forEach((p) => set.add(p.occasion));
    return ['ALL', ...Array.from(set)];
  }, [project.photos]);

  const counts = useMemo(() => {
    let unused = 0;
    let used = 0;
    let closeup = 0;
    for (const p of project.photos) {
      const c = photoUsageCount.get(p.id) || 0;
      if (c === 0) unused++;
      else used++;
      if (p.orientation === 'portrait' || p.orientation === 'square') closeup++;
    }
    return { total: project.photos.length, unused, used, closeup };
  }, [project.photos, photoUsageCount]);

  const filteredPhotos = useMemo(() => {
    return project.photos.filter((p) => {
      if (photoOccasion !== 'ALL' && p.occasion !== photoOccasion) return false;
      const usedCount = photoUsageCount.get(p.id) || 0;
      if (photoTab === 'unused' && usedCount > 0) return false;
      if (photoTab === 'used' && usedCount === 0) return false;
      if (photoTab === 'closeup' && p.orientation !== 'portrait' && p.orientation !== 'square') {
        return false;
      }
      return true;
    });
  }, [project.photos, photoOccasion, photoTab, photoUsageCount]);

  const templateCategories = useMemo(() => {
    const set = new Set<string>();
    templates.forEach((t) => {
      set.add((t.categoryLabel || t.occasion).toUpperCase());
    });
    return ['ALL', ...Array.from(set)];
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    const q = psdSearch.trim().toLowerCase();
    return templates.filter((t) => {
      if (sizeFilter !== 'ALL' && t.sizePresetId !== sizeFilter) return false;
      const cat = (t.categoryLabel || t.occasion).toUpperCase();
      if (categoryFilter !== 'ALL' && cat !== categoryFilter) return false;
      if (slotFilter !== 'ALL') {
        if (slotFilter === '9+' ? t.slots.length < 9 : t.slots.length !== Number(slotFilter)) {
          return false;
        }
      }
      if (matchSlotCount && selectedPhotoIds.size > 0) {
        if (t.slots.length !== selectedPhotoIds.size) return false;
      }
      if (q) {
        const hay = `${t.name} ${t.occasion} ${cat} ${t.slots.length} slots ${t.sizePresetId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [templates, sizeFilter, categoryFilter, slotFilter, psdSearch, matchSlotCount, selectedPhotoIds.size]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-zinc-950 lg:overflow-hidden">
      {/* Sub-tabs matching EasyAlbum Pro ("All", "Unused Only", "Used", "Closeup Photos") */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/75 px-4 py-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPhotoTab('all')}
            className={`rounded-lg px-2.5 py-1 font-semibold transition ${
              photoTab === 'all'
                ? 'bg-zinc-800 text-amber-300 ring-1 ring-amber-500/40'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            All Photos ({counts.total})
          </button>
          <button
            type="button"
            onClick={() => setPhotoTab('unused')}
            className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
              photoTab === 'unused'
                ? 'bg-emerald-500 text-zinc-950'
                : 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            Unused Only ({counts.unused})
          </button>
          <button
            type="button"
            onClick={() => setPhotoTab('used')}
            className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
              photoTab === 'used'
                ? 'bg-red-500 text-white'
                : 'bg-red-500/15 text-red-300 hover:bg-red-500/25'
            }`}
          >
            <EyeOff className="h-3.5 w-3.5" />
            Used ({counts.used})
          </button>
          <button
            type="button"
            onClick={() => setPhotoTab('closeup')}
            className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
              photoTab === 'closeup'
                ? 'bg-violet-600 text-white'
                : 'bg-violet-500/15 text-violet-300 hover:bg-violet-500/25'
            }`}
          >
            <UserCheck className="h-3.5 w-3.5" />
            Closeup / Portrait ({counts.closeup})
          </button>
        </div>

        <div className="text-[11px] text-zinc-400">
          Used photos can still be selected &amp; reused multiple times • Send any template to Photoshop for manual editing
        </div>
      </div>

      {/* Dual Pane Split */}
      <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-zinc-800 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
        {/* LEFT PANE: Event Photos */}
        <div className="flex min-h-[340px] flex-col bg-zinc-950 lg:min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/50 px-4 py-2 text-xs">
            <div className="flex items-center gap-3 font-medium">
              <span className="text-zinc-200">
                Showing: <strong>{filteredPhotos.length}</strong> | Selected:{' '}
                <strong className="text-amber-400">{selectedPhotoIds.size}</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onImportPhotoFolder}
                className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-100 hover:bg-zinc-700"
              >
                <FolderPlus className="h-3 w-3 text-amber-400" />
                Add Folder
              </button>
              <button
                type="button"
                onClick={onImportPhotoFiles}
                className="flex items-center gap-1 rounded bg-amber-500 px-2 py-0.5 text-[11px] font-semibold text-zinc-950 hover:bg-amber-400"
              >
                <ImagePlus className="h-3 w-3" />
                Add Photos
              </button>
              <button
                type="button"
                onClick={onSelectUnusedPhotos}
                className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25"
              >
                Select Unused
              </button>
              {selectedPhotoIds.size > 0 && (
                <button
                  type="button"
                  onClick={onClearPhotoSelection}
                  className="rounded border border-zinc-700 px-2 py-0.5 text-[11px] text-zinc-400 hover:text-zinc-200"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setPhotoZoom((z) => Math.max(84, z - 20))}
                className="rounded border border-zinc-700 p-1 text-zinc-300 hover:bg-zinc-800"
                title="Zoom out thumbnails"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setPhotoZoom((z) => Math.min(220, z + 20))}
                className="rounded border border-zinc-700 p-1 text-zinc-300 hover:bg-zinc-800"
                title="Zoom in thumbnails"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Occasion Pills */}
          <div className="flex flex-wrap gap-1.5 border-b border-zinc-800/80 px-4 py-2">
            {photoOccasions.map((occ) => (
              <button
                key={occ}
                type="button"
                onClick={() => setPhotoOccasion(occ)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  photoOccasion === occ
                    ? 'bg-amber-500 text-zinc-950'
                    : 'bg-zinc-800/80 text-zinc-300 hover:bg-zinc-700'
                }`}
              >
                {occ}
              </button>
            ))}
          </div>

          {/* Photo Grid */}
          <div className="flex-1 overflow-y-auto p-3">
            {filteredPhotos.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-zinc-500">
                No photos match this filter. Click &ldquo;Add Folder&rdquo; or &ldquo;Add Photos&rdquo; in the top bar.
              </div>
            ) : (
              <div
                style={{
                  gridTemplateColumns: `repeat(auto-fill, minmax(${photoZoom}px, 1fr))`,
                }}
                className="grid gap-2.5"
              >
                {filteredPhotos.map((p: PhotoItem) => {
                  const selected = selectedPhotoIds.has(p.id);
                  const usedCount = photoUsageCount.get(p.id) || 0;
                  return (
                    <div
                      key={p.id}
                      onClick={() => onTogglePhoto(p.id)}
                      className={`group relative cursor-pointer overflow-hidden rounded-lg border bg-zinc-900 transition ${
                        selected
                          ? 'border-sky-400 ring-2 ring-sky-400/60'
                          : usedCount > 0
                          ? 'border-red-500/40 hover:border-amber-400'
                          : 'border-zinc-800 hover:border-zinc-600'
                      }`}
                    >
                      <div className="aspect-[4/3] w-full overflow-hidden bg-zinc-950">
                        <img
                          src={mediaUrl(p.thumbnailPath)}
                          alt={p.fileName}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      </div>

                      <div
                        className={`absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded border ${
                          selected
                            ? 'border-sky-400 bg-sky-500 text-white'
                            : 'border-zinc-400/70 bg-black/55 text-transparent'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </div>

                      {usedCount > 0 && (
                        <span className="absolute right-1.5 top-1.5 rounded bg-red-600/90 px-1.5 py-0.5 text-[9px] font-bold text-white shadow">
                          USED ×{usedCount}
                        </span>
                      )}

                      {/* Quick 1-click Send to Active Photoshop Frame */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlacePhotoInActivePs(p);
                        }}
                        title="Place this photo directly into the active frame in Adobe Photoshop"
                        className="absolute bottom-7 right-1.5 rounded bg-sky-600/95 px-1.5 py-0.5 text-[9px] font-bold text-white opacity-0 shadow transition hover:bg-sky-500 group-hover:opacity-100"
                      >
                        → PS Frame
                      </button>

                      <div
                        className={`truncate px-1.5 py-1 text-center text-[10px] font-semibold ${
                          usedCount > 0
                            ? 'bg-red-950/70 text-red-300'
                            : 'bg-zinc-900 text-zinc-300'
                        }`}
                      >
                        {usedCount > 0 ? `USED_${p.fileName}` : p.fileName}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANE: Market & Built-In PSD Templates */}
        <div className="flex min-h-[340px] flex-col bg-zinc-950 lg:min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/50 px-4 py-2 text-xs">
            <div className="flex items-center gap-3 font-medium">
              <span className="text-zinc-200">
                PSDs: <strong>{filteredTemplates.length}</strong>
              </span>
              <span className="text-zinc-500">PSDs loaded: {templates.length}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={psdSearch}
                onChange={(e) => setPsdSearch(e.target.value)}
                placeholder="Search PSDs by name or ceremony..."
                className="w-44 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
              />
              <select
                value={slotFilter}
                onChange={(e) => setSlotFilter(e.target.value)}
                title="Filter PSD templates by number of photo slots"
                className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-100 focus:border-amber-400 focus:outline-none"
              >
                <option value="ALL">All Slots</option>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={String(n)}>
                    {n} {n === 1 ? 'Slot' : 'Slots'}
                  </option>
                ))}
                <option value="9+">9+ Slots</option>
              </select>
              <label
                className="flex cursor-pointer items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-[11px]"
                title="Automatically filter PSD templates matching the number of selected photos"
              >
                <input
                  type="checkbox"
                  checked={matchSlotCount}
                  onChange={(e) => setMatchSlotCount(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span className={matchSlotCount ? 'text-emerald-300 font-semibold' : 'text-zinc-400'}>
                  Match Slot Count
                </span>
              </label>

              <button
                type="button"
                onClick={onImportPsdFolder}
                className="flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/25"
              >
                <FolderUp className="h-3 w-3" />
                Scan PSD Folder
              </button>

              <button
                type="button"
                onClick={() => setPsdZoom((z) => Math.max(120, z - 25))}
                className="rounded border border-zinc-700 p-1 text-zinc-300 hover:bg-zinc-800"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setPsdZoom((z) => Math.min(320, z + 25))}
                className="rounded border border-zinc-700 p-1 text-zinc-300 hover:bg-zinc-800"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Size Pills + Subfolder Category Pills */}
          <div className="space-y-1.5 border-b border-zinc-800/80 px-4 py-2">
            <div className="flex flex-wrap gap-1.5">
              {['ALL', ...ALBUM_SIZE_PRESETS.map((p) => p.id)].map((sid) => (
                <button
                  key={sid}
                  type="button"
                  onClick={() => setSizeFilter(sid)}
                  className={`rounded-md px-2.5 py-0.5 text-[11px] font-bold uppercase transition ${
                    sizeFilter === sid
                      ? 'bg-sky-600 text-white'
                      : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                  }`}
                >
                  {sid}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {templateCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-md px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    categoryFilter === cat
                      ? 'bg-zinc-200 text-zinc-950'
                      : 'bg-zinc-800/80 text-zinc-300 hover:bg-zinc-700'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* PSD Template Grid */}
          <div className="flex-1 overflow-y-auto p-3">
            {filteredTemplates.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-xs text-zinc-500">
                <Layers className="mb-2 h-8 w-8 opacity-40" />
                <p>
                  No PSD templates match{' '}
                  {selectedPhotoIds.size > 0 && matchSlotCount
                    ? `${selectedPhotoIds.size} selected photo(s)`
                    : 'this filter'}
                  .
                </p>
                {matchSlotCount && selectedPhotoIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setMatchSlotCount(false)}
                    className="mt-2 text-amber-400 underline"
                  >
                    Show all slot counts
                  </button>
                )}
              </div>
            ) : (
              <div
                style={{
                  gridTemplateColumns: `repeat(auto-fill, minmax(${psdZoom}px, 1fr))`,
                }}
                className="grid gap-3"
              >
                {filteredTemplates.map((tpl) => {
                  const usedSheets = templateUsageSheets?.get(tpl.id) || [];
                  const usedCount = usedSheets.length;
                  return (
                  <div
                    key={tpl.id}
                    className={`group overflow-hidden rounded-lg border bg-zinc-900 transition hover:shadow-lg ${
                      usedCount > 0
                        ? 'border-rose-500/45 hover:border-rose-400'
                        : 'border-zinc-800 hover:border-amber-400'
                    }`}
                  >
                    <div className="relative bg-zinc-950 p-1">
                      <img
                        src={mediaUrl(tpl.previewPath)}
                        alt={tpl.name}
                        loading="lazy"
                        decoding="async"
                        className="h-28 w-full object-contain"
                      />
                      <span className="absolute right-1.5 top-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                        {tpl.slots.length} frames
                      </span>
                      {tpl.source === 'market-psd' && (
                        <span className="absolute left-1.5 top-1.5 rounded bg-sky-600/90 px-1.5 py-0.5 text-[9px] font-bold text-white">
                          MARKET PSD
                        </span>
                      )}
                      {usedCount > 0 && (
                        <span
                          title={`Used in Sheet #${usedSheets.join(', #')}`}
                          className="absolute bottom-1.5 left-1.5 rounded bg-rose-600/95 px-1.5 py-0.5 text-[9px] font-bold text-white shadow"
                        >
                          USED ×{usedCount} • #{usedSheets.join(', #')}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-1 border-t border-zinc-800 px-2 py-1 text-[10px] font-medium text-zinc-300">
                      <span className="min-w-0 truncate">{tpl.name}</span>
                      <div className="flex shrink-0 items-center gap-0.5">
                        {onRenameTemplate && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const nextName = window.prompt('Rename PSD / Template:', tpl.name);
                              if (nextName && nextName.trim() && nextName.trim() !== tpl.name) {
                                onRenameTemplate(tpl, nextName.trim());
                              }
                            }}
                            className="rounded p-1 text-zinc-500 transition hover:bg-amber-500/15 hover:text-amber-300"
                            title={`Rename "${tpl.name}"`}
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        )}
                        {tpl.source === 'market-psd' && onDeleteTemplate && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteTemplate(tpl);
                            }}
                            className="rounded p-1 text-zinc-500 transition hover:bg-red-500/15 hover:text-red-400"
                            title={`Remove PSD "${tpl.name}"`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1 border-t border-zinc-800/70 p-1.5">
                      <button
                        type="button"
                        onClick={() => onSendTemplateToPhotoshop(tpl)}
                        className="flex items-center justify-center gap-1 rounded bg-sky-600 py-1 text-[10px] font-bold text-white hover:bg-sky-500"
                        title="Open PSD in Photoshop with selected photos clipped to frames for manual editing"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Open in PS
                      </button>
                      <button
                        type="button"
                        onClick={() => onCreateSheetWithTemplateAndSelected(tpl)}
                        className="flex items-center justify-center gap-1 rounded bg-amber-500 py-1 text-[10px] font-bold text-zinc-950 hover:bg-amber-400"
                        title="Design in built-in Sheet Designer"
                      >
                        <Sparkles className="h-3 w-3" />
                        Sheet View
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
