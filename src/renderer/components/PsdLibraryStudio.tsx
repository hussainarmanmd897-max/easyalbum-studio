import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold,
  Check,
  Eraser,
  FileCode2,
  FolderUp,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { cloneTemplateTextOverlays } from '../../shared/autoFill';
import {
  AlbumTemplate,
  CustomFontItem,
  OCCASION_CATEGORIES,
  OccasionCategory,
  TextOverlay,
} from '../../shared/types';
import { mediaUrl } from '../media';

interface PsdLibraryStudioProps {
  templates: AlbumTemplate[];
  customCategories: string[];
  customFonts: CustomFontItem[];
  hasActiveSheet: boolean;
  templateUsageSheets?: Map<string, number[]>;
  onAddCategory: (category: string) => void;
  onOpenImportPsd: () => void;
  onImportPsdFolder: () => void;
  onUploadFonts: () => void;
  onDeleteFont: (fileName: string) => void;
  onRenameTemplate: (tpl: AlbumTemplate, newName: string) => void;
  onChangeTemplateCategory: (
    tpl: AlbumTemplate,
    occasion: OccasionCategory,
    categoryLabel: string
  ) => void;
  onRedetectSlots?: (tpl: AlbumTemplate) => Promise<void> | void;
  onRedetectAllPsds?: () => Promise<void> | void;
  onDeduplicatePsds?: () => Promise<void> | void;
  onOpenSlotFixer?: (tpl: AlbumTemplate) => void;
  onDeleteTemplate: (tpl: AlbumTemplate) => void;
  onUseTemplateWithText: (
    tpl: AlbumTemplate,
    editedTexts: TextOverlay[],
    target: 'new' | 'current'
  ) => void;
}

export const PsdLibraryStudio: React.FC<PsdLibraryStudioProps> = ({
  templates,
  customCategories,
  customFonts,
  hasActiveSheet,
  templateUsageSheets,
  onAddCategory,
  onOpenImportPsd,
  onImportPsdFolder,
  onUploadFonts,
  onDeleteFont,
  onRenameTemplate,
  onChangeTemplateCategory,
  onRedetectSlots,
  onRedetectAllPsds,
  onDeduplicatePsds,
  onOpenSlotFixer,
  onDeleteTemplate,
  onUseTemplateWithText,
}) => {
  const [rescanningId, setRescanningId] = useState<string | null>(null);
  const [rescanningAll, setRescanningAll] = useState(false);
  const [deduping, setDeduping] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [slotFilter, setSlotFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatText, setNewCatText] = useState('');
  const [selectedTplId, setSelectedTplId] = useState<string | null>(
    () => templates[0]?.id || null
  );
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [draftTextsByTpl, setDraftTextsByTpl] = useState<Record<string, TextOverlay[]>>({});
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [replaceBoxMode, setReplaceBoxMode] = useState(false);
  const [drawBoxRect, setDrawBoxRect] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const previewSurfaceRef = useRef<HTMLDivElement>(null);

  const allCategories = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of OCCASION_CATEGORIES) map.set(o.toUpperCase(), o);
    for (const c of customCategories) {
      const clean = c.trim();
      if (clean) map.set(clean.toUpperCase(), clean);
    }
    for (const t of templates) {
      const label = (t.categoryLabel || t.occasion).trim();
      if (label && !map.has(label.toUpperCase())) {
        map.set(label.toUpperCase(), label);
      }
    }
    return Array.from(map.entries()).map(([key, label]) => ({ key, label }));
  }, [customCategories, templates]);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((t) => {
      const catKey = (t.categoryLabel || t.occasion).trim().toUpperCase();
      if (categoryFilter !== 'ALL' && catKey !== categoryFilter) return false;
      if (slotFilter !== 'ALL') {
        if (slotFilter === '9+' ? t.slots.length < 9 : t.slots.length !== Number(slotFilter)) {
          return false;
        }
      }
      if (q) {
        const hay = `${t.name} ${t.occasion} ${catKey} ${t.slots.length} slots ${t.sizePresetId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [templates, categoryFilter, slotFilter, search]);

  useEffect(() => {
    if (!selectedTplId && filteredTemplates.length > 0) {
      setSelectedTplId(filteredTemplates[0].id);
    } else if (selectedTplId && !templates.some((t) => t.id === selectedTplId)) {
      setSelectedTplId(templates[0]?.id || null);
    }
  }, [selectedTplId, filteredTemplates, templates]);

  const selectedTpl = useMemo(
    () => templates.find((t) => t.id === selectedTplId) || null,
    [templates, selectedTplId]
  );

  useEffect(() => {
    if (!selectedTpl) return;
    setDraftTextsByTpl((prev) => {
      if (prev[selectedTpl.id]) return prev;
      return { ...prev, [selectedTpl.id]: cloneTemplateTextOverlays(selectedTpl) };
    });
    setReplaceBoxMode(false);
    setSelectedTextId(null);
  }, [selectedTpl]);

  const activeTexts = selectedTpl
    ? draftTextsByTpl[selectedTpl.id] || cloneTemplateTextOverlays(selectedTpl)
    : [];

  const updateTexts = (updater: (cur: TextOverlay[]) => TextOverlay[]) => {
    if (!selectedTpl) return;
    setDraftTextsByTpl((prev) => {
      const cur = prev[selectedTpl.id] || cloneTemplateTextOverlays(selectedTpl);
      return { ...prev, [selectedTpl.id]: updater(cur) };
    });
  };

  const handleAddCategorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCatText.trim();
    if (!clean) return;
    onAddCategory(clean);
    setCategoryFilter(clean.toUpperCase());
    setNewCatText('');
    setNewCatOpen(false);
  };

  const sampleRegionBgAndInk = async (
    tpl: AlbumTemplate,
    bx: number,
    by: number,
    bw: number,
    bh: number
  ): Promise<{ bgHex: string; inkHex: string }> => {
    const fallback = { bgHex: '#ffffff', inkHex: '#18181b' };
    try {
      const sampleW = 320;
      const sampleH = Math.max(80, Math.round((tpl.heightPx / Math.max(1, tpl.widthPx)) * sampleW));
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
      if (tpl.backgroundLayerPath) {
        try {
          ctx.drawImage(await loadImg(mediaUrl(tpl.backgroundLayerPath)), 0, 0, sampleW, sampleH);
        } catch {
          // ignore
        }
      }
      if (tpl.overlayLayerPath) {
        try {
          ctx.drawImage(await loadImg(mediaUrl(tpl.overlayLayerPath)), 0, 0, sampleW, sampleH);
        } catch {
          // ignore
        }
      }
      const cx = bx + bw / 2;
      const cy = by + bh / 2;
      const pts = [
        { nx: Math.max(0, bx - 0.008), ny: cy },
        { nx: Math.min(1, bx + bw + 0.008), ny: cy },
        { nx: cx, ny: Math.max(0, by - 0.008) },
        { nx: cx, ny: Math.min(1, by + bh + 0.008) },
      ];
      let r = 0;
      let g = 0;
      let b = 0;
      for (const pt of pts) {
        const d = ctx.getImageData(
          Math.min(sampleW - 1, Math.max(0, Math.round(pt.nx * sampleW))),
          Math.min(sampleH - 1, Math.max(0, Math.round(pt.ny * sampleH))),
          1,
          1
        ).data;
        r += d[0];
        g += d[1];
        b += d[2];
      }
      r = Math.round(r / pts.length);
      g = Math.round(g / pts.length);
      b = Math.round(b / pts.length);
      const bgHex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      return { bgHex, inkHex: lum < 145 ? '#ffffff' : '#18181b' };
    } catch {
      return fallback;
    }
  };

  const finalizeReplaceBox = async (rect: { x1: number; y1: number; x2: number; y2: number }) => {
    setDrawBoxRect(null);
    setReplaceBoxMode(false);
    if (!selectedTpl) return;
    const minX = Math.min(rect.x1, rect.x2);
    const maxX = Math.max(rect.x1, rect.x2);
    const minY = Math.min(rect.y1, rect.y2);
    const maxY = Math.max(rect.y1, rect.y2);
    const dragged = maxX - minX > 0.02 || maxY - minY > 0.02;
    const bw = dragged ? Math.max(0.06, Math.min(0.85, maxX - minX)) : 0.22;
    const bh = dragged ? Math.max(0.04, Math.min(0.5, maxY - minY)) : 0.08;
    const cx = Math.max(0.05, Math.min(0.95, dragged ? (minX + maxX) / 2 : rect.x1));
    const cy = Math.max(0.05, Math.min(0.95, dragged ? (minY + maxY) / 2 : rect.y1));
    const bx = Math.max(0, cx - bw / 2);
    const by = Math.max(0, cy - bh / 2);
    const { bgHex, inkHex } = await sampleRegionBgAndInk(selectedTpl, bx, by, bw, bh);
    const item: TextOverlay = {
      id: `txt-${uuidv4().slice(0, 6)}`,
      text: 'Client Name & Date',
      x: Number(cx.toFixed(4)),
      y: Number(cy.toFixed(4)),
      boxX: Number(bx.toFixed(4)),
      boxY: Number(by.toFixed(4)),
      boxWidth: Number(bw.toFixed(4)),
      boxHeight: Number(bh.toFixed(4)),
      fontSize: Math.max(24, Math.min(180, Math.round(bh * 3600 * 0.42))),
      fontFamily: customFonts[0]?.family || 'Georgia',
      color: inkHex,
      coverBgColor: bgHex,
      align: 'center',
      bold: true,
      italic: false,
      edited: true,
    };
    updateTexts((cur) => [...cur, item]);
    setSelectedTextId(item.id);
  };

  const tplDir = selectedTpl ? selectedTpl.psdFilePath.replace(/[\\/][^\\/]+$/, '') : '';

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-zinc-950 text-xs">
      {/* Top Simple Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/60 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenImportPsd}
            className="flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-sky-400"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            + Import PSD
          </button>
          <button
            type="button"
            onClick={onImportPsdFolder}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
          >
            <FolderUp className="h-3.5 w-3.5 text-amber-400" />
            Scan PSD Folder
          </button>
          {onRedetectAllPsds && (
            <button
              type="button"
              disabled={rescanningAll}
              onClick={async () => {
                setRescanningAll(true);
                try {
                  await onRedetectAllPsds();
                } finally {
                  setRescanningAll(false);
                }
              }}
              title="Upgrade slot detection across all imported Market PSD templates"
              className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-emerald-400 ${rescanningAll ? 'animate-spin' : ''}`} />
              {rescanningAll ? 'Re-Scanning All...' : 'Re-Scan All PSDs'}
            </button>
          )}
          {onDeduplicatePsds && templates.some((t) => t.source === 'market-psd') && (
            <button
              type="button"
              disabled={deduping}
              onClick={async () => {
                setDeduping(true);
                try {
                  await onDeduplicatePsds();
                } finally {
                  setDeduping(false);
                }
              }}
              title="Find & remove duplicate PSD files using exact file content hash (safe even when different PSDs share names like 001.psd)"
              className="flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-sky-400" />
              {deduping ? 'Checking...' : 'Clean Duplicate PSDs'}
            </button>
          )}
          <button
            type="button"
            onClick={onUploadFonts}
            className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
          >
            <Upload className="h-3.5 w-3.5 text-amber-400" />
            Upload Font Style ({customFonts.length})
          </button>

          {newCatOpen ? (
            <form onSubmit={handleAddCategorySubmit} className="flex items-center gap-1">
              <input
                type="text"
                autoFocus
                value={newCatText}
                onChange={(e) => setNewCatText(e.target.value)}
                placeholder="e.g. Instagram / Couple"
                className="w-40 rounded-lg border border-amber-400 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-100 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-bold text-zinc-950"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => setNewCatOpen(false)}
                className="rounded-lg px-2 py-1 text-zinc-400 hover:text-zinc-200"
              >
                Cancel
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setNewCatOpen(true)}
              className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-amber-400 hover:text-amber-300"
            >
              <Plus className="h-3.5 w-3.5 text-amber-400" />
              New Category
            </button>
          )}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search PSD name or category..."
          className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none sm:w-56"
        />
      </div>

      {/* Category Pills & Installed Font Styles Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-950 px-4 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('ALL')}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
              categoryFilter === 'ALL'
                ? 'bg-amber-500 text-zinc-950'
                : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            All ({templates.length})
          </button>
          {allCategories.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setCategoryFilter(c.key)}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                categoryFilter === c.key
                  ? 'bg-amber-500 text-zinc-950'
                  : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              {c.label}
            </button>
          ))}
          <select
            value={slotFilter}
            onChange={(e) => setSlotFilter(e.target.value)}
            title="Filter PSD templates by number of photo slots"
            className="ml-auto rounded-full border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-200 focus:border-amber-400 focus:outline-none"
          >
            <option value="ALL">All Slots</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n} value={String(n)}>
                {n} {n === 1 ? 'Slot' : 'Slots'}
              </option>
            ))}
            <option value="9+">9+ Slots</option>
          </select>
        </div>

        {customFonts.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 text-[10px]">
            <span className="text-zinc-500">Fonts:</span>
            {customFonts.map((f) => (
              <span
                key={f.fileName}
                style={{ fontFamily: f.family }}
                className="inline-flex items-center gap-1 rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-zinc-200"
              >
                {f.family}
                <button
                  type="button"
                  onClick={() => onDeleteFont(f.fileName)}
                  className="text-zinc-500 hover:text-red-400"
                  title={`Remove font ${f.family}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Main Clean 2-Pane Split */}
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12 lg:overflow-hidden">
        {/* Left: Easy Visual PSD Picker */}
        <div className="border-b border-zinc-800 p-3 lg:col-span-5 lg:overflow-y-auto lg:border-b-0 lg:border-r">
          {filteredTemplates.length === 0 ? (
            <div className="flex h-48 flex-col items-center justify-center text-center text-zinc-500">
              <Layers className="mb-2 h-8 w-8 opacity-40" />
              <p>No PSD templates in this category yet.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {filteredTemplates.map((tpl) => {
                const isSelected = selectedTpl?.id === tpl.id;
                const catValue = (tpl.categoryLabel || tpl.occasion).trim().toUpperCase();
                const usedSheets = templateUsageSheets?.get(tpl.id) || [];
                const usedCount = usedSheets.length;
                return (
                  <div
                    key={tpl.id}
                    onClick={() => setSelectedTplId(tpl.id)}
                    className={`cursor-pointer rounded-xl border p-2 transition ${
                      isSelected
                        ? 'border-amber-400 bg-amber-500/10 ring-1 ring-amber-400/30'
                        : usedCount > 0
                          ? 'border-rose-500/45 bg-zinc-900/60 hover:border-rose-400'
                          : 'border-zinc-800 bg-zinc-900/60 hover:border-zinc-600'
                    }`}
                  >
                    <div className="relative overflow-hidden rounded-lg bg-zinc-950 p-1">
                      <img
                        src={mediaUrl(tpl.previewPath)}
                        alt={tpl.name}
                        loading="lazy"
                        className="h-28 w-full object-contain"
                      />
                      <span className="absolute right-1.5 top-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                        {tpl.slots.length} slots
                      </span>
                      {usedCount > 0 && (
                        <span
                          title={`Used in Sheet #${usedSheets.join(', #')}`}
                          className="absolute bottom-1.5 left-1.5 rounded bg-rose-600/95 px-1.5 py-0.5 text-[9px] font-bold text-white shadow"
                        >
                          USED ×{usedCount} • #{usedSheets.join(', #')}
                        </span>
                      )}
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-1">
                      {editingNameId === tpl.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (nameDraft.trim()) onRenameTemplate(tpl, nameDraft.trim());
                            setEditingNameId(null);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="flex flex-1 items-center gap-1"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={nameDraft}
                            onChange={(e) => setNameDraft(e.target.value)}
                            className="min-w-0 flex-1 rounded border border-amber-400 bg-zinc-950 px-1.5 py-0.5 text-xs text-zinc-100 focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-zinc-950"
                          >
                            Save
                          </button>
                        </form>
                      ) : (
                        <>
                          <span className="min-w-0 flex-1 truncate font-semibold text-zinc-100">
                            {tpl.name}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingNameId(tpl.id);
                              setNameDraft(tpl.name);
                            }}
                            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-amber-300"
                            title="Rename PSD file"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          {tpl.source === 'market-psd' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteTemplate(tpl);
                              }}
                              className="rounded p-1 text-zinc-400 hover:bg-red-500/15 hover:text-red-400"
                              title="Remove PSD"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>

                    <div
                      className="mt-1.5 flex items-center justify-between gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <select
                        value={catValue}
                        onChange={(e) => {
                          const chosenUpper = e.target.value;
                          const matchedOcc =
                            OCCASION_CATEGORIES.find((o) => o.toUpperCase() === chosenUpper) ||
                            tpl.occasion;
                          onChangeTemplateCategory(tpl, matchedOcc, chosenUpper);
                        }}
                        className="flex-1 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-1 text-[10px] text-zinc-300"
                        title="Change PSD category"
                      >
                        {allCategories.map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          onUseTemplateWithText(
                            tpl,
                            draftTextsByTpl[tpl.id] || cloneTemplateTextOverlays(tpl),
                            'new'
                          )
                        }
                        className="rounded bg-amber-500 px-2.5 py-1 text-[10px] font-bold text-zinc-950 hover:bg-amber-400"
                      >
                        Use PSD →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Clean Live PSD Preview + Simple Text & Font Editor */}
        <div className="flex min-h-0 flex-col p-4 lg:col-span-7 lg:overflow-y-auto">
          {!selectedTpl ? (
            <div className="flex flex-1 items-center justify-center text-zinc-500">
              Select any PSD on the left to preview &amp; edit its text and fonts.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Selected Header & Primary CTA */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-4 py-2.5">
                <div>
                  <div className="text-sm font-bold text-zinc-100">{selectedTpl.name}</div>
                  <div className="text-[11px] text-zinc-400">
                    {selectedTpl.widthPx}×{selectedTpl.heightPx}px • {selectedTpl.slots.length}{' '}
                    frames • {activeTexts.length} text element(s)
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onRedetectSlots && selectedTpl.source === 'market-psd' && (
                    <button
                      type="button"
                      disabled={rescanningId === selectedTpl.id}
                      onClick={async () => {
                        setRescanningId(selectedTpl.id);
                        try {
                          await onRedetectSlots(selectedTpl);
                        } finally {
                          setRescanningId(null);
                        }
                      }}
                      title="Re-scan PSD layers to detect missing masked/overlapping couple or portrait photo slots"
                      className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${rescanningId === selectedTpl.id ? 'animate-spin' : ''}`} />
                      {rescanningId === selectedTpl.id ? 'Scanning...' : 'Re-Scan Slots'}
                    </button>
                  )}
                  {onOpenSlotFixer && selectedTpl.source === 'market-psd' && (
                    <button
                      type="button"
                      onClick={() => onOpenSlotFixer(selectedTpl)}
                      className="flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Pick Layers / Fix
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setReplaceBoxMode((v) => !v)}
                    className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      replaceBoxMode
                        ? 'bg-sky-500 text-zinc-950'
                        : 'border border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                    }`}
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    {replaceBoxMode ? 'Drag Over Text...' : 'Replace Baked Text'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextItem: TextOverlay = {
                        id: `txt-${uuidv4().slice(0, 6)}`,
                        text: 'Couple Name & Date',
                        x: 0.5,
                        y: 0.85,
                        fontSize: 64,
                        fontFamily: customFonts[0]?.family || 'Georgia',
                        color: '#ffffff',
                        align: 'center',
                        bold: true,
                        italic: false,
                        edited: true,
                      };
                      updateTexts((cur) => [...cur, nextItem]);
                      setSelectedTextId(nextItem.id);
                    }}
                    className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-700"
                  >
                    <Type className="h-3.5 w-3.5 text-amber-400" />
                    + Add Text
                  </button>
                  {hasActiveSheet && (
                    <button
                      type="button"
                      onClick={() => onUseTemplateWithText(selectedTpl, activeTexts, 'current')}
                      className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                    >
                      Apply to Current Sheet
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onUseTemplateWithText(selectedTpl, activeTexts, 'new')}
                    className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-400"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Use on New Sheet →
                  </button>
                </div>
              </div>

              {/* Live Visual PSD Canvas Preview with Text */}
              <div className="flex justify-center rounded-2xl border border-zinc-800 bg-zinc-950 p-3">
                <div
                  ref={previewSurfaceRef}
                  style={{
                    aspectRatio: `${selectedTpl.widthPx} / ${Math.max(1, selectedTpl.heightPx)}`,
                    maxHeight: '340px',
                    width:
                      selectedTpl.widthPx >= selectedTpl.heightPx
                        ? '100%'
                        : `${Math.round((selectedTpl.widthPx / Math.max(1, selectedTpl.heightPx)) * 340)}px`,
                  }}
                  className="relative overflow-hidden rounded-lg bg-zinc-900 shadow-2xl ring-1 ring-zinc-700"
                >
                  {selectedTpl.backgroundLayerPath && (
                    <img
                      src={mediaUrl(selectedTpl.backgroundLayerPath)}
                      alt=""
                      className="pointer-events-none absolute inset-0 h-full w-full object-fill select-none"
                    />
                  )}
                  {selectedTpl.slots.map((s, idx) => (
                    <div
                      key={s.id}
                      style={{
                        left: `${(s.x / selectedTpl.widthPx) * 100}%`,
                        top: `${(s.y / selectedTpl.heightPx) * 100}%`,
                        width: `${(s.width / selectedTpl.widthPx) * 100}%`,
                        height: `${(s.height / selectedTpl.heightPx) * 100}%`,
                      }}
                      className="pointer-events-none absolute flex items-center justify-center border border-dashed border-amber-400/50 bg-zinc-800/45 text-[10px] font-semibold text-amber-200"
                    >
                      Photo {idx + 1}
                    </div>
                  ))}
                  {selectedTpl.overlayLayerPath && (
                    <img
                      src={mediaUrl(selectedTpl.overlayLayerPath)}
                      alt=""
                      className="pointer-events-none absolute inset-0 h-full w-full object-fill select-none"
                    />
                  )}

                  {activeTexts.map((t) => {
                    const isSel = selectedTextId === t.id;
                    const bw = t.boxWidth || 0.28;
                    const bh = t.boxHeight || 0.08;
                    const previewH = previewSurfaceRef.current?.clientHeight || 260;
                    const fontPx = Math.max(6, t.fontSize * (previewH / 3600));
                    return (
                      <React.Fragment key={t.id}>
                        {t.coverBgColor && (
                          <div
                            style={{
                              left: `${t.x * 100}%`,
                              top: `${t.y * 100}%`,
                              width: `${bw * 100}%`,
                              height: `${bh * 100}%`,
                              backgroundColor: t.coverBgColor,
                              transform: 'translate(-50%, -50%)',
                            }}
                            onClick={() => setSelectedTextId(t.id)}
                            className="absolute cursor-pointer"
                          />
                        )}
                        {!t.edited && t.imageFile && tplDir ? (
                          <img
                            src={mediaUrl(`${tplDir}/${t.imageFile}`)}
                            alt={t.text}
                            onClick={() => setSelectedTextId(t.id)}
                            style={{
                              left: `${(t.boxX ?? t.x - bw / 2) * 100}%`,
                              top: `${(t.boxY ?? t.y - bh / 2) * 100}%`,
                              width: `${(t.boxWidth || 0.35) * 100}%`,
                              height: `${(t.boxHeight || 0.1) * 100}%`,
                            }}
                            className={`absolute cursor-pointer object-contain ${
                              isSel ? 'ring-2 ring-amber-400' : 'hover:ring-1 hover:ring-amber-300/70'
                            }`}
                          />
                        ) : (
                          <div
                            onClick={() => setSelectedTextId(t.id)}
                            style={{
                              left: `${t.x * 100}%`,
                              top: `${t.y * 100}%`,
                              maxWidth: `${Math.max(0.18, bw) * 100}%`,
                              fontSize: `${fontPx}px`,
                              lineHeight: 1.32,
                              fontFamily: `${t.fontFamily}, Georgia, serif`,
                              color: t.color,
                              fontWeight: t.bold ? 700 : 400,
                              fontStyle: t.italic ? 'italic' : 'normal',
                              textAlign: t.align,
                              whiteSpace: 'pre-wrap',
                              transform: 'translate(-50%, -50%)',
                            }}
                            className={`absolute cursor-pointer break-words px-1 ${
                              isSel ? 'rounded ring-2 ring-amber-400' : 'hover:ring-1 hover:ring-amber-300/70'
                            }`}
                          >
                            {t.text || 'Empty Text'}
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}

                  {replaceBoxMode && (
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        if (!previewSurfaceRef.current) return;
                        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                        const r = previewSurfaceRef.current.getBoundingClientRect();
                        const nx = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
                        const ny = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
                        setDrawBoxRect({ x1: nx, y1: ny, x2: nx, y2: ny });
                      }}
                      onPointerMove={(e) => {
                        if (!drawBoxRect || !previewSurfaceRef.current) return;
                        const r = previewSurfaceRef.current.getBoundingClientRect();
                        const nx = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
                        const ny = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
                        setDrawBoxRect((prev) => (prev ? { ...prev, x2: nx, y2: ny } : null));
                      }}
                      onPointerUp={() => {
                        if (drawBoxRect) void finalizeReplaceBox(drawBoxRect);
                      }}
                      className="absolute inset-0 z-20 cursor-crosshair bg-sky-950/15 touch-none"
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

              {/* Clean List of Editable PSD Texts */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-zinc-200">
                  Edit PSD Texts &amp; Choose Font Style
                </div>
                {activeTexts.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 p-4 text-center text-zinc-400">
                    No Photoshop text layers found in this PSD — click{' '}
                    <strong className="text-sky-300">Replace Baked Text</strong> to drag over flattened
                    text (like &ldquo;THE NEW ROYALS&rdquo;) or click{' '}
                    <strong className="text-amber-300">+ Add Text</strong>.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {activeTexts.map((txt) => (
                      <div
                        key={txt.id}
                        onClick={() => setSelectedTextId(txt.id)}
                        className={`space-y-2 rounded-xl border bg-zinc-900/70 p-2.5 transition ${
                          selectedTextId === txt.id
                            ? 'border-amber-400 ring-1 ring-amber-400/30'
                            : 'border-zinc-800'
                        }`}
                      >
                        <div className="flex items-start gap-1.5">
                          <textarea
                            rows={txt.text.includes('\n') ? 2 : 1}
                            value={txt.text}
                            onChange={(e) =>
                              updateTexts((cur) =>
                                cur.map((t) =>
                                  t.id === txt.id ? { ...t, text: e.target.value, edited: true } : t
                                )
                              )
                            }
                            className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-100 focus:border-amber-400 focus:outline-none"
                          />
                          <input
                            type="color"
                            value={txt.color}
                            onChange={(e) =>
                              updateTexts((cur) =>
                                cur.map((t) =>
                                  t.id === txt.id ? { ...t, color: e.target.value, edited: true } : t
                                )
                              )
                            }
                            className="h-7 w-7 cursor-pointer rounded border border-zinc-700 bg-transparent"
                          />
                          {txt.imageFile && txt.edited && (
                            <button
                              type="button"
                              onClick={() =>
                                updateTexts((cur) =>
                                  cur.map((t) =>
                                    t.id === txt.id
                                      ? { ...t, text: t.originalText || t.text, edited: false }
                                      : t
                                  )
                                )
                              }
                              className="rounded p-1 text-sky-400 hover:bg-zinc-800"
                              title="Reset original PSD font"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              updateTexts((cur) => cur.filter((t) => t.id !== txt.id))
                            }
                            className="rounded p-1 text-zinc-500 hover:text-red-400"
                            title="Delete text"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <select
                            value={txt.fontFamily}
                            onChange={(e) =>
                              updateTexts((cur) =>
                                cur.map((t) =>
                                  t.id === txt.id
                                    ? { ...t, fontFamily: e.target.value, edited: true }
                                    : t
                                )
                              )
                            }
                            className="flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-100"
                          >
                            <option value="Georgia">Georgia Serif</option>
                            <option value="Times New Roman">Classic Roman</option>
                            <option value="Arial">Clean Sans</option>
                            <option value="Brush Script MT">Calligraphy Script</option>
                            {customFonts.map((f) => (
                              <option key={f.fileName} value={f.family}>
                                {f.family} (Custom)
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={8}
                            max={300}
                            value={txt.fontSize}
                            onChange={(e) =>
                              updateTexts((cur) =>
                                cur.map((t) =>
                                  t.id === txt.id
                                    ? { ...t, fontSize: Number(e.target.value) || 36, edited: true }
                                    : t
                                )
                              )
                            }
                            className="w-14 rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px]"
                            title="Font Size"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateTexts((cur) =>
                                cur.map((t) =>
                                  t.id === txt.id ? { ...t, bold: !t.bold, edited: true } : t
                                )
                              )
                            }
                            className={`rounded p-1 ${
                              txt.bold
                                ? 'bg-amber-500 text-zinc-950'
                                : 'border border-zinc-700 text-zinc-300'
                            }`}
                            title="Bold"
                          >
                            <Bold className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateTexts((cur) =>
                                cur.map((t) =>
                                  t.id === txt.id
                                    ? {
                                        ...t,
                                        coverBgColor: t.coverBgColor ? undefined : '#ffffff',
                                        boxWidth: t.boxWidth || 0.28,
                                        boxHeight: t.boxHeight || 0.08,
                                      }
                                    : t
                                )
                              )
                            }
                            className={`flex items-center gap-0.5 rounded px-1.5 py-1 text-[10px] ${
                              txt.coverBgColor
                                ? 'bg-sky-500/25 text-sky-200'
                                : 'border border-zinc-700 text-zinc-400'
                            }`}
                            title="Toggle cover patch"
                          >
                            <Check className="h-3 w-3" />
                            Cover
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
