import { v4 as uuidv4 } from 'uuid';
import { DEFAULT_ADJUSTMENTS } from './presets';
import { cloneTemplateDesignElements } from './sheetLayout';
import {
  AlbumSheet,
  AlbumTemplate,
  OccasionCategory,
  PhotoItem,
  SlotPlacement,
  TemplateSlot,
  TextOverlay,
} from './types';

/**
 * Computes a head-friendly default vertical pan when a tall portrait photo fills a wider/shorter slot.
 */
export function computeInitialPanY(
  photo: Pick<PhotoItem, 'width' | 'height' | 'orientation'>,
  slot: Pick<TemplateSlot, 'aspectRatio'>
): number {
  const photoRatio = photo.width / Math.max(1, photo.height);
  if (photo.orientation === 'portrait' && photoRatio < slot.aspectRatio * 0.92) {
    const maxPanY = Math.max(0, slot.aspectRatio / Math.max(0.1, photoRatio) - 1);
    return Number(Math.min(maxPanY, maxPanY * 0.65).toFixed(2));
  }
  return 0;
}

export function cloneTemplateTextOverlays(template?: AlbumTemplate): TextOverlay[] {
  if (!template?.textLayers || template.textLayers.length === 0) return [];
  return template.textLayers.map((t) => ({
    ...t,
  }));
}

export function createEmptyPlacements(template: AlbumTemplate): Record<string, SlotPlacement> {
  const placements: Record<string, SlotPlacement> = {};
  for (const slot of template.slots) {
    const saved = template.defaultSlotStyles?.[slot.id];
    placements[slot.id] = {
      slotId: slot.id,
      photoId: null,
      zoom: 1,
      panX: 0,
      panY: 0,
      rotation: 0,
      flipH: false,
      borderWidth: saved?.borderWidth,
      borderColor: saved?.borderColor,
      cornerRadius: saved?.cornerRadius,
      shadowBlur: saved?.shadowBlur,
      opacity: saved?.opacity,
      adjustments: saved?.adjustments ? { ...DEFAULT_ADJUSTMENTS, ...saved.adjustments } : { ...DEFAULT_ADJUSTMENTS },
    };
  }
  return placements;
}

/**
 * Orientation-aware EasyAlbum auto-fill:
 * Assigns photos to slots preferring landscape photos for landscape slots
 * and portrait photos for portrait slots.
 */
export function fillTemplateWithPhotos(
  template: AlbumTemplate,
  photos: PhotoItem[]
): Record<string, SlotPlacement> {
  const placements = createEmptyPlacements(template);
  const remaining = [...photos];

  for (const slot of template.slots) {
    if (remaining.length === 0) break;

    let bestIdx = remaining.findIndex((p) => p.orientation === slot.orientation);
    if (bestIdx === -1) {
      // Closest aspect ratio fallback
      let bestDiff = Infinity;
      remaining.forEach((p, idx) => {
        const pRatio = p.width / Math.max(1, p.height);
        const diff = Math.abs(pRatio - slot.aspectRatio);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = idx;
        }
      });
    }
    if (bestIdx === -1) bestIdx = 0;

    const chosen = remaining.splice(bestIdx, 1)[0];
    placements[slot.id].photoId = chosen.id;

    // Upper-third portrait framing so heads stay cleanly framed inside wider slots
    placements[slot.id].panY = computeInitialPanY(chosen, slot);
  }

  return placements;
}

/**
 * Batch generates album sheets by distributing selected photos across selected templates.
 * Cycles through selected templates until all selected photos are placed.
 */
export function autoGenerateSheets(params: {
  photos: PhotoItem[];
  templates: AlbumTemplate[];
  occasion: OccasionCategory;
  startingSheetNumber: number;
}): AlbumSheet[] {
  const { photos, templates, occasion, startingSheetNumber } = params;
  if (photos.length === 0 || templates.length === 0) return [];

  const pool = [...photos];
  const sheets: AlbumSheet[] = [];
  let sheetNo = startingSheetNumber;
  let tplCursor = 0;

  while (pool.length > 0) {
    // Pick a template whose slot count fits remaining photos nicely, or cycle
    let chosenTemplate = templates[tplCursor % templates.length];

    if (pool.length <= 6) {
      const exactOrSmaller = templates.find(
        (t) => t.slots.length > 0 && t.slots.length <= pool.length
      );
      if (exactOrSmaller && templates.length > 1) {
        // Prefer one with slot count closest to remaining photos
        const sorted = [...templates]
          .filter((t) => t.slots.length > 0)
          .sort((a, b) => {
            const diffA = Math.abs(a.slots.length - pool.length);
            const diffB = Math.abs(b.slots.length - pool.length);
            return diffA - diffB;
          });
        chosenTemplate = sorted[0] || chosenTemplate;
      }
    }

    const slotCount = Math.max(1, chosenTemplate.slots.length);
    // Pull up to slotCount photos, preferring good orientation matches from the pool
    const batchForSheet: PhotoItem[] = [];
    for (const slot of chosenTemplate.slots) {
      if (pool.length === 0) break;
      let matchIdx = pool.findIndex((p) => p.orientation === slot.orientation);
      if (matchIdx === -1) matchIdx = 0;
      batchForSheet.push(pool.splice(matchIdx, 1)[0]);
    }
    // Safety guard in case chosenTemplate had 0 slots
    if (batchForSheet.length === 0 && pool.length > 0) {
      pool.splice(0, slotCount);
    }

    const placements = fillTemplateWithPhotos(chosenTemplate, batchForSheet);

    sheets.push({
      id: `sheet-${uuidv4().slice(0, 8)}`,
      sheetNumber: sheetNo,
      title: `Sheet ${String(sheetNo).padStart(2, '0')} — ${occasion}`,
      occasion,
      templateId: chosenTemplate.id,
      placements,
      textOverlays: cloneTemplateTextOverlays(chosenTemplate),
      psdTextSynced: true,
      elements: cloneTemplateDesignElements(chosenTemplate),
      elementsSynced: Boolean(chosenTemplate.elementsSynced && chosenTemplate.designElements?.length),
      sheetGrade: chosenTemplate.defaultSheetGrade
        ? { ...chosenTemplate.defaultSheetGrade }
        : undefined,
    });

    sheetNo++;
    tplCursor++;
  }

  return sheets;
}
