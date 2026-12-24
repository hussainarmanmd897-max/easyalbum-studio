import {
  AlbumSheet,
  AlbumTemplate,
  DesignElement,
  SheetColorGrade,
  TemplateSlot,
} from './types';

export interface ResolvedSheetSlot extends TemplateSlot {
  isExtra?: boolean;
  zOrder: number;
  /** Pixel shift from original slot position (used to keep PSD backdrop rim aligned if slot moves) */
  offsetX: number;
  offsetY: number;
}

export function cloneTemplateDesignElements(tpl: AlbumTemplate | undefined): DesignElement[] {
  if (!tpl?.designElements || tpl.designElements.length === 0) return [];
  return tpl.designElements.map((el) => ({ ...el, psdLayerPath: el.psdLayerPath ? [...el.psdLayerPath] : undefined }));
}

export function sheetUsesUnpackedElements(
  sheet: AlbumSheet | undefined | null,
  template: AlbumTemplate | undefined | null
): boolean {
  if (!sheet || !template) return false;
  return Boolean(sheet.elementsSynced && template.elementsSynced && (template.designElements?.length || 0) > 0);
}

/**
 * Resolves the effective list of visible photo slots for a sheet, merging template slots
 * with per-sheet moves/resizes/rotations (`slotOverrides`) and extra added slots (`extraSlots`).
 */
export function resolveEffectiveSlots(
  sheet: AlbumSheet | undefined | null,
  template: AlbumTemplate | undefined | null
): ResolvedSheetSlot[] {
  if (!template) return [];
  const overrides = sheet?.slotOverrides || {};
  const combined: Array<{ slot: TemplateSlot; baseIdx: number; isExtra: boolean }> = [
    ...template.slots.map((slot, i) => ({ slot, baseIdx: i * 10, isExtra: false })),
    ...(sheet?.extraSlots || []).map((slot, i) => ({
      slot,
      baseIdx: (template.slots.length + i) * 10,
      isExtra: true,
    })),
  ];

  const out: ResolvedSheetSlot[] = [];
  for (const item of combined) {
    const ov = overrides[item.slot.id];
    if (ov?.hidden) continue;
    const x = typeof ov?.x === 'number' ? ov.x : item.slot.x;
    const y = typeof ov?.y === 'number' ? ov.y : item.slot.y;
    const width = Math.max(24, typeof ov?.width === 'number' ? ov.width : item.slot.width);
    const height = Math.max(24, typeof ov?.height === 'number' ? ov.height : item.slot.height);
    const rotation = typeof ov?.rotation === 'number' ? ov.rotation : item.slot.rotation || 0;
    const zOrder = typeof ov?.zOrder === 'number' ? ov.zOrder : item.baseIdx;
    out.push({
      ...item.slot,
      name: ov?.name || item.slot.name,
      x,
      y,
      width,
      height,
      rotation,
      aspectRatio: width / Math.max(1, height),
      orientation:
        width / Math.max(1, height) > 1.05
          ? 'landscape'
          : width / Math.max(1, height) < 0.95
            ? 'portrait'
            : 'square',
      isExtra: item.isExtra,
      zOrder,
      offsetX: x - item.slot.x,
      offsetY: y - item.slot.y,
    });
  }

  return out.sort((a, b) => a.zOrder - b.zOrder);
}

/**
 * Paints a SheetColorGrade linear gradient layer onto any Canvas-2D-compatible surface.
 */
export function fillLinearGradientForSheetGrade(
  ctx: {
    createLinearGradient: (x0: number, y0: number, x1: number, y1: number) => { addColorStop: (o: number, c: string) => void };
    fillStyle: unknown;
    fillRect: (x: number, y: number, w: number, h: number) => void;
  },
  width: number,
  height: number,
  sg: Pick<SheetColorGrade, 'gradientAngle' | 'gradientColorA' | 'gradientColorB'>
): void {
  const rad = (((sg.gradientAngle || 0) - 90) * Math.PI) / 180;
  const cx = width / 2;
  const cy = height / 2;
  const halfLen = (Math.abs(width * Math.cos(rad)) + Math.abs(height * Math.sin(rad))) / 2;
  const dx = Math.cos(rad) * halfLen;
  const dy = Math.sin(rad) * halfLen;
  const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  grad.addColorStop(0, sg.gradientColorA || '#f59e0b');
  grad.addColorStop(1, sg.gradientColorB || '#831843');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Generates a normalized SVG path / polygon data for Canva shape presets so Canvas and JPEG export stay 1:1.
 */
export function buildHeartPolygonPoints(w: number, h: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const steps = 48;
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const hx = 16 * Math.pow(Math.sin(t), 3);
    const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    const nx = (hx + 16.5) / 33;
    const ny = (hy + 13) / 31;
    pts.push([nx * w, ny * h]);
  }
  return pts;
}
