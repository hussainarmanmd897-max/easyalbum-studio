import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createCanvas, loadImage, Canvas, SKRSContext2D } from '@napi-rs/canvas';
import {
  initializeCanvas,
  readPsd,
  writePsdBuffer,
  Layer,
  Psd,
} from 'ag-psd';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import { ALBUM_SIZE_PRESETS, DEFAULT_ADJUSTMENTS, getOrientation, matchNearestSizePreset } from '../shared/presets';
import { fillLinearGradientForSheetGrade, resolveEffectiveSlots } from '../shared/sheetLayout';
import {
  AlbumProject,
  AlbumSheet,
  AlbumTemplate,
  BatchPsdImportProgress,
  CustomSlotRect,
  DesignElement,
  ElementBlendMode,
  OccasionCategory,
  ParsedPsdInspection,
  ParsedPsdLayerInfo,
  SlotPlacement,
  TemplateSlot,
  TextOverlay,
} from '../shared/types';
import { getProjectsDir, getTemplatesDir } from './paths';

let canvasInitialized = false;

async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function ensureTemplateFileHash(tpl: AlbumTemplate): Promise<string | null> {
  if (tpl.sourceFileHash) return tpl.sourceFileHash;
  const srcPath = tpl.psdFilePath;
  if (!srcPath || !fs.existsSync(srcPath)) return null;
  try {
    const hash = await computeFileSha256(srcPath);
    const stat = fs.statSync(srcPath);
    const jsonPath = path.join(path.dirname(srcPath), 'template.json');
    if (fs.existsSync(jsonPath)) {
      const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as AlbumTemplate;
      parsed.sourceFileHash = hash;
      if (!parsed.sourceFileSize) parsed.sourceFileSize = stat.size;
      fs.writeFileSync(jsonPath, JSON.stringify(parsed, null, 2), 'utf-8');
    }
    tpl.sourceFileHash = hash;
    return hash;
  } catch {
    return null;
  }
}

async function findDuplicateMarketTemplate(
  psdPath: string,
  fileSize?: number
): Promise<{ hash: string; match: AlbumTemplate | null }> {
  const size = typeof fileSize === 'number' ? fileSize : fs.statSync(psdPath).size;
  const hash = await computeFileSha256(psdPath);
  const existingList = await listAllTemplates();
  for (const t of existingList) {
    if (t.source !== 'market-psd') continue;
    if (t.sourceFileHash === hash) return { hash, match: t };
    if (!t.sourceFileHash && (!t.sourceFileSize || t.sourceFileSize === size)) {
      const existingHash = await ensureTemplateFileHash(t);
      if (existingHash === hash) return { hash, match: t };
    }
  }
  return { hash, match: null };
}

function canvasToSharp(canvas: Canvas) {
  return sharp(canvas.data(), {
    raw: { width: canvas.width, height: canvas.height, channels: 4 },
  });
}

export function initAgPsdCanvas(): void {
  if (canvasInitialized) return;
  initializeCanvas(
    (width: number, height: number) =>
      createCanvas(Math.max(1, width), Math.max(1, height)) as unknown as HTMLCanvasElement
  );
  canvasInitialized = true;
}

function getLayerBounds(layer: Layer): {
  left: number;
  top: number;
  width: number;
  height: number;
} {
  let left = layer.left ?? 0;
  let top = layer.top ?? 0;
  let right = layer.right ?? (layer.canvas ? left + layer.canvas.width : left);
  let bottom = layer.bottom ?? (layer.canvas ? top + layer.canvas.height : top);

  if ((right - left <= 0 || bottom - top <= 0) && layer.mask) {
    const ml = layer.mask.left ?? 0;
    const mt = layer.mask.top ?? 0;
    const mr = layer.mask.right ?? ml;
    const mb = layer.mask.bottom ?? mt;
    if (mr - ml > 0 && mb - mt > 0) {
      left = ml;
      top = mt;
      right = mr;
      bottom = mb;
    }
  }

  if ((right - left <= 0 || bottom - top <= 0) && layer.vectorMask?.paths?.length) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of layer.vectorMask.paths) {
      for (const k of p.knots || []) {
        if (k.points && k.points.length >= 4) {
          const ax = k.points[2];
          const ay = k.points[3];
          if (ax < minX) minX = ax;
          if (ay < minY) minY = ay;
          if (ax > maxX) maxX = ax;
          if (ay > maxY) maxY = ay;
        }
      }
    }
    if (Number.isFinite(minX) && maxX > minX && maxY > minY) {
      left = Math.round(minX);
      top = Math.round(minY);
      right = Math.round(maxX);
      bottom = Math.round(maxY);
    }
  }

  return {
    left,
    top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

function layerIdFromPath(p: number[]): string {
  return `L-${p.join('.')}`;
}

function isExplicitPhotoSlotName(name: string): boolean {
  return /(photo|pic|picture|img|image|slot|placeholder|couple|bride|groom|portrait|closeup|close[-_ ]?up|cutout|hero|model|subject|album\s*dl|filled_|ph|dsc|mg)[_-]?\d*\b/i.test(
    name.trim()
  );
}

function isLikelySlotName(name: string): boolean {
  return (
    isExplicitPhotoSlotName(name) ||
    /(frame|box|mask|clip|shape|rect|rectangle|ellipse|circle|rounded|smart)[_-]?\d*\b|^layer\s*\d+/i.test(
      name.trim()
    )
  );
}

function isLikelyNonSlotName(name: string): boolean {
  return /\b(bg|background|border|stroke|text|title|decor|flower|floral|overlay|vignette|shadow|glow|bokeh|flare|brush|splash|splatter|logo|watermark|ribbon|particle|light|petal|pattern|texture)\b/i.test(
    name
  );
}

interface LayerRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Computes effective bounding box for either a leaf layer or a masked/layered Group.
 */
function getNodeBounds(node: FlatLayerNode): LayerRect {
  const direct = getLayerBounds(node.layer);
  if (direct.width > 0 && direct.height > 0) return direct;
  if (!node.isGroup || !node.layer.children?.length) return direct;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const walk = (children: Layer[]) => {
    for (const ch of children) {
      if (ch.hidden) continue;
      if (Array.isArray(ch.children)) {
        walk(ch.children);
        continue;
      }
      if (ch.text || ch.adjustment) continue;
      const b = getLayerBounds(ch);
      if (b.width > 0 && b.height > 0) {
        if (b.left < minX) minX = b.left;
        if (b.top < minY) minY = b.top;
        if (b.left + b.width > maxX) maxX = b.left + b.width;
        if (b.top + b.height > maxY) maxY = b.top + b.height;
      }
    }
  };
  walk(node.layer.children);
  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return direct;
  return {
    left: Math.round(minX),
    top: Math.round(minY),
    width: Math.round(maxX - minX),
    height: Math.round(maxY - minY),
  };
}

function hasUsableMask(layer: Layer): boolean {
  if (layer.mask && !layer.mask.disabled) {
    const ml = layer.mask.left ?? 0;
    const mt = layer.mask.top ?? 0;
    const mr = layer.mask.right ?? ml;
    const mb = layer.mask.bottom ?? mt;
    if ((mr - ml > 4 && mb - mt > 4) || !!layer.mask.canvas) return true;
  }
  return Boolean(layer.vectorMask && !layer.vectorMask.disable && layer.vectorMask.paths?.length);
}

function clipRectToDoc(b: LayerRect, docW: number, docH: number): LayerRect {
  const left = Math.max(0, b.left);
  const top = Math.max(0, b.top);
  const right = Math.min(docW, b.left + b.width);
  const bottom = Math.min(docH, b.top + b.height);
  return {
    left,
    top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

function rectIntersectionArea(a: LayerRect, b: LayerRect): number {
  const xOverlap = Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left));
  const yOverlap = Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));
  return xOverlap * yOverlap;
}

function collectClippedFollowers(node: FlatLayerNode): FlatLayerNode[] {
  const followers: FlatLayerNode[] = [];
  for (let j = node.siblingIndex + 1; j < node.siblings.length; j++) {
    const sib = node.siblings[j];
    if (!sib.clipping) break;
    const sibPath = [...node.parentPath, j];
    followers.push({
      id: layerIdFromPath(sibPath),
      path: sibPath,
      layer: sib,
      depth: node.depth,
      isGroup: Array.isArray(sib.children),
      hiddenInTree: node.hiddenInTree || !!sib.hidden,
      parentPath: node.parentPath,
      siblingIndex: j,
      siblings: node.siblings,
    });
  }
  return followers;
}

function isDescendantPath(ancestorPath: number[], candidatePath: number[]): boolean {
  if (candidatePath.length <= ancestorPath.length) return false;
  for (let i = 0; i < ancestorPath.length; i++) {
    if (ancestorPath[i] !== candidatePath[i]) return false;
  }
  return true;
}

/**
 * Measures tight bounding box & fill density of visible non-transparent pixels
 * (intersected with grayscale layer mask when present). Crucial when photographers
 * apply a full-canvas Layer Mask or soft feather eraser so a right/left couple
 * portrait's bounds aren't reported as 100% of the spread.
 */
function getEffectiveNodeBounds(node: FlatLayerNode): {
  bounds: LayerRect;
  fillRatio: number;
  hasPixelData: boolean;
  isPhotographic: boolean;
} {
  const baseBounds = getNodeBounds(node);
  const layer = node.layer;
  const mask = layer.mask && !layer.mask.disabled ? layer.mask : undefined;
  const lCan = !node.isGroup ? (layer.canvas as unknown as Canvas | undefined) : undefined;
  const mCan = mask?.canvas as unknown as Canvas | undefined;

  if ((!lCan || lCan.width === 0 || lCan.height === 0) && (!mCan || mCan.width === 0 || mCan.height === 0)) {
    return { bounds: baseBounds, fillRatio: 1, hasPixelData: false, isPhotographic: false };
  }

  const scanRect = baseBounds.width > 0 && baseBounds.height > 0 ? baseBounds : {
    left: lCan ? (layer.left ?? 0) : (mask?.left ?? 0),
    top: lCan ? (layer.top ?? 0) : (mask?.top ?? 0),
    width: lCan ? lCan.width : (mCan?.width ?? 0),
    height: lCan ? lCan.height : (mCan?.height ?? 0),
  };

  if (scanRect.width <= 4 || scanRect.height <= 4) {
    return { bounds: scanRect, fillRatio: 1, hasPixelData: false, isPhotographic: false };
  }

  const lLeft = layer.left ?? scanRect.left;
  const lTop = layer.top ?? scanRect.top;
  const lData = lCan ? lCan.data() : null;

  const mLeft = mask?.left ?? lLeft;
  const mTop = mask?.top ?? lTop;
  const mDefault = mask ? (mask.defaultColor === 255 ? 255 : 0) : 255;
  const mData = mCan ? mCan.data() : null;

  const step = Math.max(2, Math.floor(Math.max(scanRect.width, scanRect.height) / 360));
  const threshold = 16;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let opaqueSamples = 0;
  let sumLuma = 0;
  let sumLumaSq = 0;
  let minLuma = 255;
  let maxLuma = 0;
  const colorBuckets = new Set<number>();

  for (let sy = scanRect.top; sy < scanRect.top + scanRect.height; sy += step) {
    for (let sx = scanRect.left; sx < scanRect.left + scanRect.width; sx += step) {
      let a = 255;
      let r = 0;
      let g = 0;
      let b = 0;
      if (lData && lCan) {
        const lx = sx - lLeft;
        const ly = sy - lTop;
        if (lx < 0 || ly < 0 || lx >= lCan.width || ly >= lCan.height) continue;
        const idx4 = (ly * lCan.width + lx) * 4;
        a = lData[idx4 + 3];
        if (a < threshold) continue;
        r = lData[idx4];
        g = lData[idx4 + 1];
        b = lData[idx4 + 2];
      }
      if (mask) {
        let ma = mDefault;
        if (mData && mCan) {
          const mx = sx - mLeft;
          const my = sy - mTop;
          if (mx >= 0 && my >= 0 && mx < mCan.width && my < mCan.height) {
            ma = mData[(my * mCan.width + mx) * 4];
          }
        }
        if (ma < threshold) continue;
      }
      opaqueSamples++;
      if (lData) {
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        sumLuma += luma;
        sumLumaSq += luma * luma;
        if (luma < minLuma) minLuma = luma;
        if (luma > maxLuma) maxLuma = luma;
        if (colorBuckets.size < 256) {
          colorBuckets.add(((r >> 5) << 10) | ((g >> 5) << 5) | (b >> 5));
        }
      }
      if (sx < minX) minX = sx;
      if (sy < minY) minY = sy;
      if (sx + step > maxX) maxX = sx + step;
      if (sy + step > maxY) maxY = sy + step;
    }
  }

  if (opaqueSamples === 0 || !Number.isFinite(minX)) {
    return { bounds: scanRect, fillRatio: 0, hasPixelData: true, isPhotographic: false };
  }

  const tight: LayerRect = {
    left: Math.max(scanRect.left, Math.round(minX)),
    top: Math.max(scanRect.top, Math.round(minY)),
    width: Math.min(scanRect.width, Math.max(1, Math.round(maxX - minX))),
    height: Math.min(scanRect.height, Math.max(1, Math.round(maxY - minY))),
  };
  const gridCols = Math.max(1, Math.ceil(tight.width / step));
  const gridRows = Math.max(1, Math.ceil(tight.height / step));
  const fillRatio = Math.min(1, opaqueSamples / (gridCols * gridRows));

  let isPhotographic = false;
  if (lData && opaqueSamples >= 30 && fillRatio >= 0.18) {
    const mean = sumLuma / opaqueSamples;
    const variance = Math.max(0, sumLumaSq / opaqueSamples - mean * mean);
    const stdDev = Math.sqrt(variance);
    isPhotographic = stdDev >= 16 && colorBuckets.size >= 16 && maxLuma - minLuma >= 75;
  }

  return { bounds: tight, fillRatio, hasPixelData: true, isPhotographic };
}

function renderSoftFeatheredMaskCanvas(
  width: number,
  height: number,
  featherPct = 14,
  edges: { left: boolean; right: boolean; top: boolean; bottom: boolean } = {
    left: true,
    right: true,
    top: true,
    bottom: true,
  }
): Canvas {
  const mw = Math.max(1, Math.round(width));
  const mh = Math.max(1, Math.round(height));
  const c = createCanvas(mw, mh);
  const ctx = c.getContext('2d');
  const pct = Math.max(0, Math.min(40, featherPct)) / 100;

  if (pct <= 0.01) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, mw, mh);
    return c;
  }

  // Feather only requested interior edges across the full canvas so center & trim edges stay 100% opaque
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, mw, mh);

  if (edges.left || edges.right) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    const hg = ctx.createLinearGradient(0, 0, mw, 0);
    hg.addColorStop(0, edges.left ? 'rgba(255,255,255,0)' : 'rgba(255,255,255,1)');
    hg.addColorStop(Math.min(0.49, pct), 'rgba(255,255,255,1)');
    hg.addColorStop(Math.max(0.51, 1 - pct), 'rgba(255,255,255,1)');
    hg.addColorStop(1, edges.right ? 'rgba(255,255,255,0)' : 'rgba(255,255,255,1)');
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, mw, mh);
    ctx.restore();
  }

  if (edges.top || edges.bottom) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    const vg = ctx.createLinearGradient(0, 0, 0, mh);
    vg.addColorStop(0, edges.top ? 'rgba(255,255,255,0)' : 'rgba(255,255,255,1)');
    vg.addColorStop(Math.min(0.49, pct), 'rgba(255,255,255,1)');
    vg.addColorStop(Math.max(0.51, 1 - pct), 'rgba(255,255,255,1)');
    vg.addColorStop(1, edges.bottom ? 'rgba(255,255,255,0)' : 'rgba(255,255,255,1)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, mw, mh);
    ctx.restore();
  }
  return c;
}

interface FlatLayerNode {
  id: string;
  path: number[];
  layer: Layer;
  depth: number;
  isGroup: boolean;
  hiddenInTree: boolean;
  parentPath: number[];
  siblingIndex: number;
  siblings: Layer[];
}

function flattenLayerTree(
  children: Layer[] | undefined,
  parentPath: number[] = [],
  depth = 0,
  parentHidden = false
): FlatLayerNode[] {
  if (!children) return [];
  const out: FlatLayerNode[] = [];
  for (let i = 0; i < children.length; i++) {
    const layer = children[i];
    const currentPath = [...parentPath, i];
    const isGroup = Array.isArray(layer.children);
    const hiddenInTree = parentHidden || !!layer.hidden;
    out.push({
      id: layerIdFromPath(currentPath),
      path: currentPath,
      layer,
      depth,
      isGroup,
      hiddenInTree,
      parentPath,
      siblingIndex: i,
      siblings: children,
    });
    if (isGroup && layer.children) {
      out.push(...flattenLayerTree(layer.children, currentPath, depth + 1, hiddenInTree));
    }
  }
  return out;
}

function mapElementBlendMode(mode?: string): ElementBlendMode {
  switch (mode) {
    case 'multiply':
      return 'multiply';
    case 'screen':
      return 'screen';
    case 'overlay':
      return 'overlay';
    case 'soft light':
      return 'soft-light';
    default:
      return 'normal';
  }
}

function hasVisibleCanvasPixels(canvas: Canvas): boolean {
  const data = canvas.data();
  const len = data.length;
  for (let i = 3; i < len; i += 16) {
    if (data[i] >= 3) return true;
  }
  for (let i = 3; i < len; i += 4) {
    if (data[i] >= 3) return true;
  }
  return false;
}

function mapPsdBlendMode(mode?: string): GlobalCompositeOperation {
  switch (mode) {
    case 'multiply':
      return 'multiply';
    case 'screen':
      return 'screen';
    case 'overlay':
      return 'overlay';
    case 'darken':
      return 'darken';
    case 'lighten':
      return 'lighten';
    case 'color dodge':
      return 'color-dodge';
    case 'color burn':
      return 'color-burn';
    case 'hard light':
      return 'hard-light';
    case 'soft light':
      return 'soft-light';
    case 'difference':
      return 'difference';
    case 'exclusion':
      return 'exclusion';
    case 'hue':
      return 'hue';
    case 'saturation':
      return 'saturation';
    case 'color':
      return 'color';
    case 'luminosity':
      return 'luminosity';
    default:
      return 'source-over';
  }
}

function applyGrayscaleMaskToCanvas(
  baseCanvas: Canvas,
  mask: NonNullable<Layer['mask']>,
  originX: number,
  originY: number,
  scale: number
): Canvas {
  const maskCanvas = mask.canvas as unknown as Canvas | undefined;
  if (mask.disabled || !maskCanvas || maskCanvas.width === 0 || maskCanvas.height === 0) {
    return baseCanvas;
  }
  const w = baseCanvas.width;
  const h = baseCanvas.height;
  const mx = mask.left ?? originX;
  const my = mask.top ?? originY;

  const masked = createCanvas(w, h);
  const ctx = masked.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(baseCanvas, 0, 0, w, h);

  // Convert Photoshop grayscale RGB mask into alpha channel at target scale
  const mTmp = createCanvas(w, h);
  const mctx = mTmp.getContext('2d');
  const def = mask.defaultColor === 255 ? 255 : 0;
  mctx.fillStyle = `rgb(${def},${def},${def})`;
  mctx.fillRect(0, 0, w, h);
  mctx.drawImage(
    maskCanvas,
    (mx - originX) * scale,
    (my - originY) * scale,
    maskCanvas.width * scale,
    maskCanvas.height * scale
  );
  const mData = mctx.getImageData(0, 0, w, h);
  const d = mData.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i + 3] = d[i]; // grayscale luminance -> alpha
  }
  mctx.putImageData(mData, 0, 0);

  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mTmp, 0, 0);
  return masked;
}

function getMaskedLayerCanvas(layer: Layer, scale = 1): Canvas | null {
  if (!layer.canvas || layer.canvas.width === 0 || layer.canvas.height === 0) {
    return null;
  }
  const src = layer.canvas as unknown as Canvas;
  if (!layer.mask || layer.mask.disabled || !layer.mask.canvas) {
    return src;
  }
  const maskCanvas = layer.mask.canvas as unknown as Canvas;
  if (maskCanvas.width === 0 || maskCanvas.height === 0) return src;

  const w = Math.max(1, Math.round(src.width * scale));
  const h = Math.max(1, Math.round(src.height * scale));
  const scaled = createCanvas(w, h);
  const sctx = scaled.getContext('2d');
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(src, 0, 0, w, h);

  return applyGrayscaleMaskToCanvas(scaled, layer.mask, layer.left ?? 0, layer.top ?? 0, scale);
}

function renderGroupSlotMaskCanvas(groupLayer: Layer, bounds: LayerRect, scale: number): Canvas | null {
  const mw = Math.max(1, Math.round(bounds.width * scale));
  const mh = Math.max(1, Math.round(bounds.height * scale));
  const out = createCanvas(mw, mh);
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  let drewAny = false;
  const drawChildren = (children: Layer[] | undefined) => {
    if (!children) return;
    for (const ch of children) {
      if (ch.hidden) continue;
      if (Array.isArray(ch.children)) {
        drawChildren(ch.children);
        continue;
      }
      if (ch.text || ch.adjustment) continue;
      const mc = getMaskedLayerCanvas(ch, scale);
      if (!mc) continue;
      const cx = ((ch.left ?? bounds.left) - bounds.left) * scale;
      const cy = ((ch.top ?? bounds.top) - bounds.top) * scale;
      const cw = mc === (ch.canvas as unknown as Canvas) ? mc.width * scale : mc.width;
      const chH = mc === (ch.canvas as unknown as Canvas) ? mc.height * scale : mc.height;
      ctx.drawImage(mc, cx, cy, cw, chH);
      drewAny = true;
    }
  };
  drawChildren(groupLayer.children);

  if (groupLayer.mask && !groupLayer.mask.disabled && groupLayer.mask.canvas) {
    if (!drewAny) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, mw, mh);
    }
    return applyGrayscaleMaskToCanvas(out, groupLayer.mask, bounds.left, bounds.top, scale);
  }
  return drewAny ? out : null;
}

function renderLayerThumbnailDataUrl(layer: Layer, maxDim = 48): string | undefined {
  if (!layer.canvas || layer.canvas.width === 0 || layer.canvas.height === 0) {
    return undefined;
  }
  const src = layer.canvas as unknown as Canvas;
  const scale = Math.min(maxDim / src.width, maxDim / src.height, 1);
  const w = Math.max(1, Math.round(src.width * scale));
  const h = Math.max(1, Math.round(src.height * scale));
  const thumb = createCanvas(w, h);
  const ctx = thumb.getContext('2d');
  ctx.drawImage(src, 0, 0, w, h);
  return thumb.toDataURL('image/jpeg', 0.72);
}

let lastParsedPsdCache: { path: string; psd: Psd } | null = null;

function readPsdSafe(
  buffer: Buffer,
  options: Parameters<typeof readPsd>[1]
): Psd {
  try {
    return readPsd(buffer, {
      skipLinkedFilesData: true,
      skipThumbnail: true,
      throwForMissingFeatures: false,
      ...options,
    });
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    console.error('[PSD Engine] Failed to parse PSD:', raw);
    if (/cmyk/i.test(raw)) {
      throw new Error(
        'This PSD uses CMYK color mode. In Photoshop, convert Image -> Mode -> RGB Color (8 Bits/Channel) and save again.'
      );
    }
    if (/color mode/i.test(raw)) {
      throw new Error(
        `Unsupported Photoshop color mode (${raw}). Please convert the PSD to RGB Color (8-bit) in Photoshop and re-save.`
      );
    }
    if (/bitsPerChannel|bitDepth/i.test(raw)) {
      throw new Error(
        'This PSD uses 16-bit or 32-bit color depth. In Photoshop, set Image -> Mode -> 8 Bits/Channel and save again.'
      );
    }
    if (/Invalid signature|Invalid PSD/i.test(raw)) {
      throw new Error('This file is not a valid Adobe Photoshop (.psd / .psb) document.');
    }
    throw new Error(`Could not read PSD file: ${raw}`);
  }
}

function rgbColorToCss(color: unknown): string | null {
  if (!color || typeof color !== 'object') return null;
  const c = color as { r?: number; g?: number; b?: number };
  if (typeof c.r === 'number' && typeof c.g === 'number' && typeof c.b === 'number') {
    return `rgb(${Math.max(0, Math.min(255, Math.round(c.r)))}, ${Math.max(
      0,
      Math.min(255, Math.round(c.g))
    )}, ${Math.max(0, Math.min(255, Math.round(c.b)))})`;
  }
  return null;
}

function applySolidColorOverlayEffect(
  srcCanvas: Canvas,
  layer: Layer,
  outW: number,
  outH: number
): Canvas {
  const fills = layer.effects?.solidFill;
  if (!fills || fills.length === 0) return srcCanvas;
  const active = fills.find(
    (f) => f && f.enabled !== false && f.present !== false && rgbColorToCss(f.color)
  );
  if (!active) return srcCanvas;
  const css = rgbColorToCss(active.color);
  if (!css) return srcCanvas;

  const cw = Math.max(1, Math.round(outW));
  const ch = Math.max(1, Math.round(outH));
  const tinted = createCanvas(cw, ch);
  const tctx = tinted.getContext('2d');
  tctx.drawImage(srcCanvas, 0, 0, cw, ch);
  tctx.globalCompositeOperation = 'source-atop';
  tctx.globalAlpha = typeof active.opacity === 'number' ? Math.max(0, Math.min(1, active.opacity)) : 1;
  tctx.fillStyle = css;
  tctx.fillRect(0, 0, cw, ch);
  return tinted;
}

function drawSlotStrokeEffectBackdrop(
  sheetCtx: SKRSContext2D,
  slotMaskCanvas: Canvas,
  slot: { x: number; y: number; width: number; height: number },
  layer: Layer,
  sheetScale: number
): boolean {
  const strokes = layer.effects?.stroke;
  if (!strokes || strokes.length === 0) return false;
  const active = strokes.find(
    (s) => s && s.enabled !== false && s.present !== false && rgbColorToCss(s.color)
  );
  if (!active) return false;
  const css = rgbColorToCss(active.color);
  if (!css) return false;

  const rawSize = typeof active.size?.value === 'number' ? active.size.value : 8;
  const strokePx = Math.max(1.5, rawSize * sheetScale);
  const pos = active.position || 'outside';
  if (pos === 'inside') return false;

  const pad = Math.ceil(strokePx) + 2;
  const sw = Math.max(1, Math.round(slot.width * sheetScale));
  const sh = Math.max(1, Math.round(slot.height * sheetScale));
  const ring = createCanvas(sw + pad * 2, sh + pad * 2);
  const rctx = ring.getContext('2d');

  // Stamp radially around the mask silhouette to trace any circle/diamond/brush edge smoothly
  const steps = 12;
  for (let i = 0; i < steps; i++) {
    const ang = (i * Math.PI * 2) / steps;
    rctx.drawImage(
      slotMaskCanvas,
      pad + Math.cos(ang) * strokePx,
      pad + Math.sin(ang) * strokePx,
      sw,
      sh
    );
  }
  rctx.globalCompositeOperation = 'source-in';
  rctx.fillStyle = css;
  rctx.fillRect(0, 0, ring.width, ring.height);

  sheetCtx.save();
  sheetCtx.globalAlpha = typeof active.opacity === 'number' ? Math.max(0, Math.min(1, active.opacity)) : 1;
  sheetCtx.drawImage(ring, slot.x * sheetScale - pad, slot.y * sheetScale - pad);
  sheetCtx.restore();
  return true;
}

function compositePsdToCanvas(
  psd: Psd,
  excludeIds: Set<string> = new Set(),
  maxOutWidth = 2400
): Canvas {
  const scale = Math.min(maxOutWidth / Math.max(1, psd.width), 1);
  const w = Math.max(1, Math.round(psd.width * scale));
  const h = Math.max(1, Math.round(psd.height * scale));
  const out = createCanvas(w, h);
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const docAbCss = rgbColorToCss(psd.artboards?.docDefaultNewArtboardBackgroundColor);
  if (docAbCss) {
    ctx.fillStyle = docAbCss;
    ctx.fillRect(0, 0, w, h);
  }

  const clipTmp = createCanvas(w, h);
  const cctx = clipTmp.getContext('2d');

  const drawList = (children: Layer[] | undefined, parentPath: number[], parentHidden: boolean) => {
    if (!children) return;
    let activeClipBase: { canvas: Canvas; left: number; top: number; width: number; height: number } | null = null;

    for (let i = 0; i < children.length; i++) {
      const layer = children[i];
      const p = [...parentPath, i];
      const id = layerIdFromPath(p);
      const hidden = parentHidden || !!layer.hidden;

      if (excludeIds.has(id)) {
        if (!layer.clipping) activeClipBase = null;
        continue;
      }

      if (hidden) {
        if (!layer.clipping) activeClipBase = null;
        continue;
      }

      if (Array.isArray(layer.children)) {
        activeClipBase = null;
        ctx.save();
        if (typeof layer.opacity === 'number') {
          ctx.globalAlpha *= Math.max(0, Math.min(1, layer.opacity));
        }
        const abColor = rgbColorToCss(layer.artboard?.color);
        if (abColor && layer.artboard?.rect) {
          const r = layer.artboard.rect;
          ctx.fillStyle = abColor;
          ctx.fillRect(
            Math.round((r.left || 0) * scale),
            Math.round((r.top || 0) * scale),
            Math.max(1, Math.round(((r.right || psd.width) - (r.left || 0)) * scale)),
            Math.max(1, Math.round(((r.bottom || psd.height) - (r.top || 0)) * scale))
          );
        }
        drawList(layer.children, p, hidden);
        ctx.restore();
        continue;
      }

      let layerCanvas = getMaskedLayerCanvas(layer, scale);
      let isVectorSynth = false;
      if (!layerCanvas && layer.vectorFill?.type === 'color') {
        const vfCss = rgbColorToCss(layer.vectorFill.color);
        if (vfCss) {
          const lb = getLayerBounds(layer);
          const vx = lb.width > 0 ? lb.left : 0;
          const vy = lb.height > 0 ? lb.top : 0;
          const vw = Math.max(1, Math.round((lb.width > 0 ? lb.width : psd.width) * scale));
          const vh = Math.max(1, Math.round((lb.height > 0 ? lb.height : psd.height) * scale));
          const vCan = createCanvas(vw, vh);
          const vCtx = vCan.getContext('2d');
          vCtx.fillStyle = vfCss;
          vCtx.fillRect(0, 0, vw, vh);
          layerCanvas = vCan;
          isVectorSynth = true;
          void vx;
          void vy;
        }
      }
      if (!layerCanvas) {
        if (!layer.clipping) activeClipBase = null;
        continue;
      }

      const lb = isVectorSynth ? getLayerBounds(layer) : null;
      const lx = ((lb && lb.width > 0 ? lb.left : layer.left) ?? 0) * scale;
      const ly = ((lb && lb.height > 0 ? lb.top : layer.top) ?? 0) * scale;
      let lw =
        layerCanvas === (layer.canvas as unknown as Canvas)
          ? layerCanvas.width * scale
          : layerCanvas.width;
      let lh =
        layerCanvas === (layer.canvas as unknown as Canvas)
          ? layerCanvas.height * scale
          : layerCanvas.height;

      if (!layer.clipping && layer.effects?.solidFill?.length) {
        const tinted = applySolidColorOverlayEffect(layerCanvas, layer, lw, lh);
        if (tinted !== layerCanvas) {
          layerCanvas = tinted;
          lw = tinted.width;
          lh = tinted.height;
        }
      }
      const opAlpha = typeof layer.opacity === 'number' ? Math.max(0, Math.min(1, layer.opacity)) : 1;
      const fillAlpha =
        typeof layer.fillOpacity === 'number' ? Math.max(0, Math.min(1, layer.fillOpacity)) : 1;
      const alpha = opAlpha * fillAlpha;
      const blendOp = mapPsdBlendMode(layer.blendMode);

      if (layer.clipping && activeClipBase) {
        cctx.clearRect(0, 0, w, h);
        cctx.globalCompositeOperation = 'source-over';
        cctx.globalAlpha = 1;
        cctx.drawImage(
          activeClipBase.canvas,
          activeClipBase.left,
          activeClipBase.top,
          activeClipBase.width,
          activeClipBase.height
        );
        cctx.globalCompositeOperation = 'source-in';
        cctx.globalAlpha = alpha;
        cctx.drawImage(layerCanvas, lx, ly, lw, lh);
        ctx.save();
        ctx.globalCompositeOperation = blendOp;
        ctx.drawImage(clipTmp, 0, 0);
        ctx.restore();
      } else {
        activeClipBase = { canvas: layerCanvas, left: lx, top: ly, width: lw, height: lh };
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.globalCompositeOperation = blendOp;
        ctx.drawImage(layerCanvas, lx, ly, lw, lh);
        ctx.restore();
      }
    }
  };

  drawList(psd.children, [], false);
  return out;
}

export async function inspectMarketPsd(psdPath: string): Promise<ParsedPsdInspection> {
  initAgPsdCanvas();
  const stat = fs.statSync(psdPath);
  const isLowMemCloud =
    !!process.env.RENDER ||
    process.env.EASYALBUM_LOW_MEM === '1' ||
    os.totalmem() <= 1.2 * 1024 * 1024 * 1024;

  let buffer: Buffer | null = fs.readFileSync(psdPath);
  let psd: Psd;
  let layersLoaded = false;

  if (!isLowMemCloud && stat.size <= 220 * 1024 * 1024) {
    // On desktop / local studio PCs (12x36 300DPI PSDs are often 50-180MB), load layer pixels so tight mask bounds & photo detection run accurately
    psd = readPsdSafe(buffer, {
      skipCompositeImageData: false,
      skipLayerImageData: false,
    });
    layersLoaded = true;
  } else {
    // Fast & low-memory inspect pass on 512MB cloud or extreme >220MB PSDs
    psd = readPsdSafe(buffer, {
      skipCompositeImageData: false,
      skipLayerImageData: true,
    });
    if (!psd.canvas) {
      psd = readPsdSafe(buffer, {
        skipCompositeImageData: false,
        skipLayerImageData: false,
      });
      layersLoaded = true;
    }
  }
  buffer = null;

  // Cache decoded PSD when layer pixels are loaded & size is modest so import doesn't parse twice
  if (layersLoaded && stat.size <= 90 * 1024 * 1024) {
    lastParsedPsdCache = { path: psdPath, psd };
  } else {
    lastParsedPsdCache = null;
  }

  const canvasArea = Math.max(1, psd.width * psd.height);
  const flat = flattenLayerTree(psd.children);

  // Compute effective (tight opaque + masked + photographic variance) bounds once per layer
  const effectiveMap = new Map<
    string,
    { bounds: LayerRect; fillRatio: number; hasPixelData: boolean; isPhotographic: boolean }
  >();
  for (const node of flat) {
    effectiveMap.set(node.id, getEffectiveNodeBounds(node));
  }

  const demoClippedIds = new Set<string>();
  const fullBaseClippedIds = new Set<string>();
  const autoSlotIds = new Set<string>();
  const hasClippedAboveSet = new Set<string>();
  const slotBoundsList: Array<{ idx: number; path: number[]; bounds: LayerRect }> = [];

  // Pass 1: Detect clipping-mask stacks (leaf or Group base with clipping layers above)
  flat.forEach((node, idx) => {
    if (node.hiddenInTree || node.layer.clipping) return;
    const nextNodes = collectClippedFollowers(node);
    if (nextNodes.length > 0) {
      const bounds = effectiveMap.get(node.id)!.bounds;
      const vis = clipRectToDoc(bounds, psd.width, psd.height);
      const areaRatio = (vis.width * vis.height) / canvasArea;
      if (areaRatio > 0.0012 && areaRatio < 0.96 && vis.width >= 24 && vis.height >= 24) {
        hasClippedAboveSet.add(node.id);
        autoSlotIds.add(node.id);
        slotBoundsList.push({ idx, path: node.path, bounds: vis });
        for (const cn of nextNodes) {
          demoClippedIds.add(cn.id);
        }
      } else if (areaRatio >= 0.96) {
        // Clipped onto a full-canvas background base: promote follower photos for Pass 1b inspection
        for (const cn of nextNodes) {
          fullBaseClippedIds.add(cn.id);
        }
      }
    }
  });

  // Pass 1b: Hybrid non-clipped photo slots (masked cutouts, Smart Objects, named couple/bride portraits,
  // or masked Groups — runs EVEN when Pass 1 already detected clipping-mask frames on the same spread)
  flat.forEach((node, idx) => {
    if (autoSlotIds.size >= 12) return;
    if (
      autoSlotIds.has(node.id) ||
      demoClippedIds.has(node.id) ||
      node.hiddenInTree ||
      (node.layer.clipping && !fullBaseClippedIds.has(node.id)) ||
      node.layer.text ||
      node.layer.adjustment ||
      node.layer.artboard
    ) {
      return;
    }

    // Solid vector blocks / border strokes without clipping followers above are graphic accents, not slots
    if (node.layer.vectorFill || node.layer.vectorStroke) return;

    // Groups are eligible when masked directly and not wrapping an existing detected slot
    const masked = hasUsableMask(node.layer);
    if (node.isGroup) {
      if (!masked) return;
      const wrapsSlot = slotBoundsList.some((s) => isDescendantPath(node.path, s.path));
      if (wrapsSlot) return;
    } else if (slotBoundsList.some((s) => isDescendantPath(s.path, node.path))) {
      return;
    }

    const eff = effectiveMap.get(node.id)!;
    const blend = (node.layer.blendMode || 'normal').toLowerCase();
    if (blend !== 'normal' && blend !== 'pass through') return;

    const name = node.layer.name || '';
    const isSlotNamed = isExplicitPhotoSlotName(name);
    const isPureDecorName = /\b(bokeh|flare|watermark|text|title|vignette|shadow|logo|ribbon|particle)\b/i.test(name);
    if (isPureDecorName && !isSlotNamed && !eff.isPhotographic) return;
    if (!isSlotNamed && !masked && !node.layer.placedLayer && !eff.isPhotographic && isLikelyNonSlotName(name)) {
      return;
    }

    const vis = clipRectToDoc(eff.bounds, psd.width, psd.height);
    if (vis.width <= 12 || vis.height <= 12) return;
    if (eff.hasPixelData && eff.fillRatio < 0.16) return;

    const visArea = vis.width * vis.height;
    const visAreaRatio = visArea / canvasArea;
    if (visAreaRatio < 0.045 || visAreaRatio > 0.92) return;

    const isBottomRoot = node.depth === 0 && node.siblingIndex === 0;
    const fullSpread = vis.width >= psd.width * 0.90 && vis.height >= psd.height * 0.88;
    if (fullSpread && (isBottomRoot || (!masked && !eff.isPhotographic))) return;

    const aspect = vis.width / Math.max(1, vis.height);
    if (aspect < 0.14 || aspect > 7.0) return;

    // Reject backdrops behind existing frames ONLY when they don't carry major separate photo area of their own
    const enclosesLowerSlot = slotBoundsList.some((s) => {
      if (idx >= s.idx) return false;
      const sArea = Math.max(1, s.bounds.width * s.bounds.height);
      return rectIntersectionArea(vis, s.bounds) / sArea >= 0.65 && visArea >= sArea * 1.5;
    });
    if (enclosesLowerSlot) {
      const overlapSum = slotBoundsList.reduce((acc, s) => acc + rectIntersectionArea(vis, s.bounds), 0);
      const unsharedRatio = Math.max(0, visArea - overlapSum) / canvasArea;
      if (unsharedRatio < 0.18) return;
    }

    const isSmartObject = !!node.layer.placedLayer;
    const isPartialSideBottomLayer =
      isBottomRoot && vis.width < psd.width * 0.82 && (!isLikelyNonSlotName(name) || eff.isPhotographic);

    if (
      isBottomRoot &&
      !masked &&
      !isSmartObject &&
      !isSlotNamed &&
      !eff.isPhotographic &&
      !isPartialSideBottomLayer
    ) {
      return;
    }

    // When pixels are loaded, require actual photo diversity / mask / Smart Object / photo-name (ignore solid paint splashes!)
    const unmaskedNonPixelFallback =
      !eff.hasPixelData &&
      !node.isGroup &&
      (node.siblingIndex > 0 || node.depth > 0) &&
      visAreaRatio >= 0.13 &&
      visAreaRatio <= 0.80;

    const isMaskedRealLayer =
      masked &&
      visAreaRatio >= 0.06 &&
      (!eff.hasPixelData ||
        eff.isPhotographic ||
        (!isLikelyNonSlotName(name) &&
          !/(rect|rectangle|shape|ellipse|rounded|swatch|panel|bar|line)/i.test(name) &&
          eff.fillRatio >= 0.25));

    const qualifies =
      (isSlotNamed && visAreaRatio >= 0.045) ||
      isMaskedRealLayer ||
      (isSmartObject && visAreaRatio >= 0.07) ||
      (eff.isPhotographic && visAreaRatio >= 0.10 && visAreaRatio <= 0.84) ||
      (isPartialSideBottomLayer && visAreaRatio >= 0.14 && (!eff.hasPixelData || eff.isPhotographic)) ||
      unmaskedNonPixelFallback;

    if (qualifies) {
      autoSlotIds.add(node.id);
      slotBoundsList.push({ idx, path: node.path, bounds: vis });
    }
  });

  // Pass 2: Fallback if still no slots found — look for named placeholder layers
  if (autoSlotIds.size === 0) {
    for (const node of flat) {
      if (node.isGroup || node.hiddenInTree || node.layer.clipping || node.layer.text || node.layer.vectorFill) continue;
      const bounds = effectiveMap.get(node.id)!.bounds;
      const areaRatio = (bounds.width * bounds.height) / canvasArea;
      const name = node.layer.name || '';
      if (areaRatio >= 0.02 && areaRatio <= 0.85 && isLikelySlotName(name)) {
        autoSlotIds.add(node.id);
      }
    }
  }

  // Pass 3: Ultimate fallback — bounded medium layers that are not backgrounds/text/decor
  if (autoSlotIds.size === 0) {
    for (const node of flat) {
      if (node.isGroup || node.hiddenInTree || node.layer.clipping || node.layer.text || node.layer.vectorFill) continue;
      const bounds = effectiveMap.get(node.id)!.bounds;
      const areaRatio = (bounds.width * bounds.height) / canvasArea;
      const name = node.layer.name || '';
      if (areaRatio >= 0.03 && areaRatio <= 0.80 && !isLikelyNonSlotName(name)) {
        autoSlotIds.add(node.id);
        if (autoSlotIds.size >= 6) break;
      }
    }
  }

  const includeThumbs = layersLoaded && flat.length <= 80;
  const layers: ParsedPsdLayerInfo[] = flat.map((node) => {
    const bounds = effectiveMap.get(node.id)!.bounds;
    return {
      id: node.id,
      path: node.path,
      name: node.layer.name || `Layer ${node.siblingIndex + 1}`,
      depth: node.depth,
      isGroup: node.isGroup,
      hidden: !!node.layer.hidden,
      clipping: !!node.layer.clipping,
      hasClippedAbove: hasClippedAboveSet.has(node.id),
      left: bounds.left,
      top: bounds.top,
      width: bounds.width,
      height: bounds.height,
      opacity: node.layer.opacity ?? 1,
      blendMode: node.layer.blendMode || 'normal',
      autoDetectedSlot: autoSlotIds.has(node.id),
      isDemoClippedPhoto: demoClippedIds.has(node.id),
      isPhotographic: effectiveMap.get(node.id)?.isPhotographic,
      thumbnailDataUrl:
        includeThumbs || autoSlotIds.has(node.id)
          ? renderLayerThumbnailDataUrl(node.layer, 48)
          : undefined,
    };
  });

  // Render preview image scaled down to <= 960px wide
  let previewCanvas: Canvas;
  if (psd.canvas) {
    previewCanvas = psd.canvas as unknown as Canvas;
  } else {
    previewCanvas = compositePsdToCanvas(psd, new Set(), 960);
  }
  const scale = Math.min(960 / psd.width, 480 / psd.height, 1);
  const pw = Math.max(1, Math.round(psd.width * scale));
  const ph = Math.max(1, Math.round(psd.height * scale));
  const scaled = createCanvas(pw, ph);
  scaled.getContext('2d').drawImage(previewCanvas, 0, 0, pw, ph);

  const dpi = Math.round(psd.imageResources?.resolutionInfo?.horizontalResolution || 300);
  const dupCheck = await findDuplicateMarketTemplate(psdPath, stat.size).catch(() => ({
    hash: '',
    match: null as AlbumTemplate | null,
  }));

  return {
    sourcePsdPath: psdPath,
    fileName: path.basename(psdPath),
    widthPx: psd.width,
    heightPx: psd.height,
    dpi,
    suggestedSizePresetId: matchNearestSizePreset(psd.width, psd.height),
    previewDataUrl: scaled.toDataURL('image/png'),
    layers,
    detectedSlotLayerIds: Array.from(autoSlotIds),
    duplicateOf: dupCheck.match
      ? {
          id: dupCheck.match.id,
          name: dupCheck.match.name,
          categoryLabel: dupCheck.match.categoryLabel,
        }
      : undefined,
  };
}

export interface ImportMarketPsdParams {
  sourcePsdPath: string;
  name: string;
  occasion: OccasionCategory;
  categoryLabel?: string;
  sizePresetId: string;
  selectedSlotLayerIds: string[];
  hiddenLayerIds?: string[];
}

async function extractPsdTextAndSplitExclusions(params: {
  psd: Psd;
  flat: FlatLayerNode[];
  selectedSet: Set<string>;
  demoClippedIds: Set<string>;
  hiddenIds?: Set<string>;
  tplDir: string;
  compositeOnly: boolean;
}): Promise<{
  bgExclude: Set<string>;
  overlayExclude: Set<string>;
  hiddenTreeIds: Set<string>;
  slotDescendantIds: Set<string>;
  slotBackdrops: Map<string, Set<string>>;
  extractedTextLayers: TextOverlay[];
}> {
  const { psd, flat, selectedSet, demoClippedIds, hiddenIds, tplDir, compositeOnly } = params;
  const hiddenTreeIds = new Set<string>(hiddenIds || []);
  if (hiddenTreeIds.size > 0) {
    const hiddenPaths = flat.filter((n) => hiddenTreeIds.has(n.id)).map((n) => n.path);
    for (const n of flat) {
      if (hiddenTreeIds.has(n.id)) {
        for (const cf of collectClippedFollowers(n)) {
          hiddenTreeIds.add(cf.id);
        }
      } else if (hiddenPaths.some((hp) => isDescendantPath(hp, n.path))) {
        hiddenTreeIds.add(n.id);
      }
    }
  }

  const slotEntries: Array<{ id: string; idx: number; path: number[]; bounds: LayerRect }> = [];
  flat.forEach((node, idx) => {
    if (selectedSet.has(node.id) && !hiddenTreeIds.has(node.id)) {
      slotEntries.push({ id: node.id, idx, path: node.path, bounds: getNodeBounds(node) });
    }
  });

  // Any child sitting inside a selected Group slot must also be excluded from bg/overlay/text
  const slotDescendantIds = new Set<string>();
  for (const node of flat) {
    if (slotEntries.some((s) => isDescendantPath(s.path, node.path))) {
      slotDescendantIds.add(node.id);
    }
  }

  const minSlotIdx = slotEntries.length ? slotEntries[0].idx : flat.length;
  const bgExclude = new Set<string>([...selectedSet, ...demoClippedIds, ...slotDescendantIds, ...hiddenTreeIds]);
  const overlayExclude = new Set<string>([...selectedSet, ...demoClippedIds, ...slotDescendantIds, ...hiddenTreeIds]);
  const slotBackdrops = new Map<string, Set<string>>();

  const overlapsRect = (a: LayerRect, b: LayerRect) =>
    a.left < b.left + b.width &&
    a.left + a.width > b.left &&
    a.top < b.top + b.height &&
    a.top + a.height > b.top;

  flat.forEach((node, idx) => {
    if (
      selectedSet.has(node.id) ||
      demoClippedIds.has(node.id) ||
      slotDescendantIds.has(node.id) ||
      hiddenTreeIds.has(node.id) ||
      node.isGroup
    ) {
      return;
    }
    const lb = getLayerBounds(node.layer);
    const sitsAboveEarlierSlot = slotEntries.some(
      (s) => idx > s.idx && lb.width > 0 && overlapsRect(lb, s.bounds)
    );
    const laterOverlappingSlots = slotEntries.filter(
      (s) => idx < s.idx && (lb.width === 0 || overlapsRect(lb, s.bounds))
    );

    if (laterOverlappingSlots.length === 0 && idx > minSlotIdx) {
      // Strictly above every overlapping slot -> goes into overlay.png on top of photos
      bgExclude.add(node.id);
    } else if (sitsAboveEarlierSlot && laterOverlappingSlots.length > 0 && lb.width > 0 && !node.layer.text) {
      // Intermediate backing plate / white rim between an earlier slot and a later slot:
      // NEVER put in overlay.png (which would paint white over the later slot); render directly under that slot!
      bgExclude.add(node.id);
      overlayExclude.add(node.id);
      const ownerId = laterOverlappingSlots[0].id;
      const set = slotBackdrops.get(ownerId) || new Set<string>();
      set.add(node.id);
      slotBackdrops.set(ownerId, set);
    } else {
      // Below slots -> goes into background.png
      overlayExclude.add(node.id);
    }
  });

  const extractedTextLayers: TextOverlay[] = [];
  for (const node of flat) {
    if (
      selectedSet.has(node.id) ||
      demoClippedIds.has(node.id) ||
      slotDescendantIds.has(node.id) ||
      hiddenTreeIds.has(node.id)
    ) {
      continue;
    }
    if (node.isGroup || node.hiddenInTree || !node.layer.text?.text) continue;
    const rawText = node.layer.text.text.replace(/\r\n?/g, '\n').trim();
    if (!rawText) continue;
    const bounds = getLayerBounds(node.layer);
    const docW = Math.max(1, psd.width);
    const docH = Math.max(1, psd.height);
    const boxW = bounds.width > 0 ? bounds.width / docW : 0.4;
    const boxH = bounds.height > 0 ? bounds.height / docH : 0.08;
    const boxX = bounds.width > 0 ? bounds.left / docW : 0.3;
    const boxY = bounds.height > 0 ? bounds.top / docH : 0.1;
    const cx = Math.max(0.05, Math.min(0.95, boxX + boxW / 2));
    const cy = Math.max(0.05, Math.min(0.95, boxY + boxH / 2));

    const style = node.layer.text.style;
    const fill = style?.fillColor as { r?: number; g?: number; b?: number } | undefined;
    const hexColor =
      fill && typeof fill.r === 'number' && typeof fill.g === 'number' && typeof fill.b === 'number'
        ? '#' +
          [fill.r, fill.g, fill.b]
            .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
            .join('')
        : '#18181b';
    const refSize = Math.round(((style?.fontSize || 36) * 3600) / docH);

    let imageFile: string | undefined;
    if (!compositeOnly && node.layer.canvas && node.layer.canvas.width > 0 && node.layer.canvas.height > 0) {
      const txtIdx = extractedTextLayers.length + 1;
      const txtScale = Math.min(1800 / Math.max(1, bounds.width), 1);
      const txtMasked =
        getMaskedLayerCanvas(node.layer, txtScale) || (node.layer.canvas as unknown as Canvas);
      const tw = Math.max(1, Math.round((bounds.width || node.layer.canvas.width) * txtScale));
      const th = Math.max(1, Math.round((bounds.height || node.layer.canvas.height) * txtScale));
      const tCanvas = createCanvas(tw, th);
      tCanvas.getContext('2d').drawImage(txtMasked, 0, 0, tw, th);
      const txtFileName = `txt-${txtIdx}.png`;
      await canvasToSharp(tCanvas)
        .png({ compressionLevel: 1 })
        .toFile(path.join(tplDir, txtFileName));
      imageFile = txtFileName;
    }

    extractedTextLayers.push({
      id: `psdtxt-${extractedTextLayers.length + 1}`,
      text: rawText,
      originalText: rawText,
      edited: false,
      x: cx,
      y: cy,
      boxX,
      boxY,
      boxWidth: boxW,
      boxHeight: boxH,
      fontSize: Math.max(10, Math.min(260, refSize)),
      fontFamily: style?.font?.name?.toLowerCase().includes('script')
        ? 'Brush Script MT'
        : style?.font?.name?.toLowerCase().includes('arial') ||
          style?.font?.name?.toLowerCase().includes('sans')
        ? 'Arial'
        : 'Georgia',
      color: hexColor,
      align: rawText.includes('\n') ? 'left' : 'center',
      bold: false,
      italic: false,
      psdLayerPath: node.path,
      imageFile,
    });
    if (!compositeOnly) {
      bgExclude.add(node.id);
      overlayExclude.add(node.id);
    }
  }

  return {
    bgExclude,
    overlayExclude,
    hiddenTreeIds,
    slotDescendantIds,
    slotBackdrops,
    extractedTextLayers,
  };
}

function getAncestorOpacity(flat: FlatLayerNode[], nodePath: number[]): number {
  let mult = 1;
  for (const n of flat) {
    if (n.isGroup && isDescendantPath(n.path, nodePath) && typeof n.layer.opacity === 'number') {
      mult *= Math.max(0, Math.min(1, n.layer.opacity));
    }
  }
  return mult;
}

function synthesizeLayerCanvas(layer: Layer, docW: number, docH: number, scale: number): Canvas | null {
  let lc = getMaskedLayerCanvas(layer, scale);
  if (!lc && layer.vectorFill?.type === 'color') {
    const vfCss = rgbColorToCss(layer.vectorFill.color);
    if (vfCss) {
      const lb = getLayerBounds(layer);
      const vw = Math.max(1, Math.round((lb.width > 0 ? lb.width : docW) * scale));
      const vh = Math.max(1, Math.round((lb.height > 0 ? lb.height : docH) * scale));
      const vCan = createCanvas(vw, vh);
      const vCtx = vCan.getContext('2d');
      vCtx.fillStyle = vfCss;
      vCtx.fillRect(0, 0, vw, vh);
      lc = vCan;
    }
  }
  return lc;
}

async function extractTemplateDesignElements(params: {
  psd: Psd;
  flat: FlatLayerNode[];
  selectedSet: Set<string>;
  demoClippedIds: Set<string>;
  slotDescendantIds: Set<string>;
  hiddenTreeIds: Set<string>;
  slotBackdrops: Map<string, Set<string>>;
  overlayExclude: Set<string>;
  tplDir: string;
}): Promise<DesignElement[]> {
  const {
    psd,
    flat,
    selectedSet,
    demoClippedIds,
    slotDescendantIds,
    hiddenTreeIds,
    slotBackdrops,
    overlayExclude,
    tplDir,
  } = params;

  const backdropIds = new Set<string>();
  for (const s of slotBackdrops.values()) {
    for (const id of s) backdropIds.add(id);
  }

  const processedClipIds = new Set<string>();
  const docW = Math.max(1, psd.width);
  const docH = Math.max(1, psd.height);
  const elements: DesignElement[] = [];
  let belowZ = 1;
  let aboveZ = 1;

  for (const node of flat) {
    if (
      node.isGroup ||
      node.hiddenInTree ||
      node.layer.adjustment ||
      node.layer.text?.text ||
      selectedSet.has(node.id) ||
      demoClippedIds.has(node.id) ||
      slotDescendantIds.has(node.id) ||
      hiddenTreeIds.has(node.id) ||
      backdropIds.has(node.id) ||
      processedClipIds.has(node.id) ||
      node.layer.clipping
    ) {
      continue;
    }

    const followers = collectClippedFollowers(node).filter(
      (f) =>
        !f.hiddenInTree &&
        !f.layer.adjustment &&
        !selectedSet.has(f.id) &&
        !demoClippedIds.has(f.id) &&
        !hiddenTreeIds.has(f.id) &&
        !backdropIds.has(f.id)
    );
    for (const f of followers) processedClipIds.add(f.id);

    let bounds = getNodeBounds(node);
    if ((bounds.width <= 0 || bounds.height <= 0) && node.layer.vectorFill?.type === 'color') {
      bounds = { left: 0, top: 0, width: docW, height: docH };
    }
    if (bounds.width <= 4 || bounds.height <= 4) continue;

    const elScale = Math.min(1400 / Math.max(1, bounds.width, bounds.height), 1);
    let baseCan = synthesizeLayerCanvas(node.layer, docW, docH, elScale);
    if (!baseCan) continue;

    const baseLb = getLayerBounds(node.layer);
    const bl = (baseLb.width > 0 ? baseLb.left : node.layer.left ?? bounds.left) - bounds.left;
    const bt = (baseLb.width > 0 ? baseLb.top : node.layer.top ?? bounds.top) - bounds.top;
    let bw =
      baseCan === (node.layer.canvas as unknown as Canvas) ? baseCan.width * elScale : baseCan.width;
    let bh =
      baseCan === (node.layer.canvas as unknown as Canvas) ? baseCan.height * elScale : baseCan.height;

    if (node.layer.effects?.solidFill?.length) {
      const tinted = applySolidColorOverlayEffect(baseCan, node.layer, bw, bh);
      if (tinted !== baseCan) {
        baseCan = tinted;
        bw = tinted.width;
        bh = tinted.height;
      }
    }

    const cw = Math.max(1, Math.round(bounds.width * elScale));
    const ch = Math.max(1, Math.round(bounds.height * elScale));
    const out = createCanvas(cw, ch);
    const octx = out.getContext('2d');
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(baseCan, bl * elScale, bt * elScale, bw, bh);

    if (followers.length > 0) {
      const maskCopy = createCanvas(cw, ch);
      maskCopy.getContext('2d').drawImage(out, 0, 0);
      const clipBuf = createCanvas(cw, ch);
      const cctx = clipBuf.getContext('2d');
      for (const fl of followers) {
        let fCan = synthesizeLayerCanvas(fl.layer, docW, docH, elScale);
        if (!fCan) continue;
        const fLb = getLayerBounds(fl.layer);
        const flx = ((fLb.width > 0 ? fLb.left : fl.layer.left ?? bounds.left) - bounds.left) * elScale;
        const fly = ((fLb.width > 0 ? fLb.top : fl.layer.top ?? bounds.top) - bounds.top) * elScale;
        let fw =
          fCan === (fl.layer.canvas as unknown as Canvas) ? fCan.width * elScale : fCan.width;
        let fh =
          fCan === (fl.layer.canvas as unknown as Canvas) ? fCan.height * elScale : fCan.height;
        if (fl.layer.effects?.solidFill?.length) {
          const ftinted = applySolidColorOverlayEffect(fCan, fl.layer, fw, fh);
          if (ftinted !== fCan) {
            fCan = ftinted;
            fw = ftinted.width;
            fh = ftinted.height;
          }
        }
        cctx.clearRect(0, 0, cw, ch);
        cctx.globalCompositeOperation = 'source-over';
        cctx.globalAlpha = 1;
        cctx.drawImage(maskCopy, 0, 0);
        cctx.globalCompositeOperation = 'source-in';
        cctx.globalAlpha =
          (typeof fl.layer.opacity === 'number' ? Math.max(0, Math.min(1, fl.layer.opacity)) : 1) *
          (typeof fl.layer.fillOpacity === 'number' ? Math.max(0, Math.min(1, fl.layer.fillOpacity)) : 1);
        cctx.drawImage(fCan, flx, fly, fw, fh);
        octx.save();
        octx.globalCompositeOperation = mapPsdBlendMode(fl.layer.blendMode);
        octx.drawImage(clipBuf, 0, 0);
        octx.restore();
      }
    }

    if (!hasVisibleCanvasPixels(out)) continue;

    const elNum = elements.length + 1;
    const fileName = `el-${elNum}.png`;
    await canvasToSharp(out).png({ compressionLevel: 1 }).toFile(path.join(tplDir, fileName));

    const placementLayer: 'below-slots' | 'above-slots' = !overlayExclude.has(node.id)
      ? 'above-slots'
      : 'below-slots';
    const zOrder = placementLayer === 'above-slots' ? aboveZ++ * 10 : belowZ++ * 10;
    const opAlpha =
      getAncestorOpacity(flat, node.path) *
      (typeof node.layer.opacity === 'number' ? Math.max(0, Math.min(1, node.layer.opacity)) : 1) *
      (typeof node.layer.fillOpacity === 'number' ? Math.max(0, Math.min(1, node.layer.fillOpacity)) : 1);

    const nx = Number((bounds.left / docW).toFixed(5));
    const ny = Number((bounds.top / docH).toFixed(5));
    const nw = Number((bounds.width / docW).toFixed(5));
    const nh = Number((bounds.height / docH).toFixed(5));

    elements.push({
      id: `psdel-${node.id}`,
      name: (node.layer.name || `Layer ${elNum}`).trim(),
      kind: 'psd-layer',
      psdLayerPath: node.path,
      imageFile: fileName,
      x: nx,
      y: ny,
      width: nw,
      height: nh,
      origX: nx,
      origY: ny,
      origWidth: nw,
      origHeight: nh,
      rotation: 0,
      opacity: Number(Math.max(0.05, Math.min(1, opAlpha)).toFixed(3)),
      blendMode: mapElementBlendMode(node.layer.blendMode),
      placementLayer,
      zOrder,
    });
  }

  return elements;
}

function readPsdForTemplateExtraction(
  psdPath: string,
  fileSize: number
): { psd: Psd; compositeOnly: boolean } {
  const isLowMemCloud =
    !!process.env.RENDER ||
    process.env.EASYALBUM_LOW_MEM === '1' ||
    os.totalmem() <= 1.2 * 1024 * 1024 * 1024;

  let psd: Psd;
  let compositeOnly = false;
  if (lastParsedPsdCache && lastParsedPsdCache.path === psdPath) {
    psd = lastParsedPsdCache.psd;
    lastParsedPsdCache = null;
    return { psd, compositeOnly };
  }

  let buffer: Buffer | null = fs.readFileSync(psdPath);
  if (isLowMemCloud && fileSize > 30 * 1024 * 1024) {
    // On 512MB cloud hosting, keep peak RAM safe for huge >30MB 12x36 PSDs by reading composite canvas first
    psd = readPsdSafe(buffer, {
      skipCompositeImageData: false,
      skipLayerImageData: true,
    });
    if (psd.canvas) {
      compositeOnly = true;
    } else {
      psd = readPsdSafe(buffer, {
        skipCompositeImageData: true,
        skipLayerImageData: false,
      });
    }
  } else {
    // Load composite canvas for small/medium PSDs (<=25MB) so Photoshop adjustment tones & previews stay 100% accurate
    psd = readPsdSafe(buffer, {
      skipCompositeImageData: fileSize > 25 * 1024 * 1024,
      skipLayerImageData: false,
    });
  }
  buffer = null;
  return { psd, compositeOnly };
}

async function extractAndWritePsdTemplateAssets(params: {
  psd: Psd;
  selectedSlotLayerIds: string[];
  hiddenLayerIds?: string[];
  customRects?: CustomSlotRect[];
  tplDir: string;
  compositeOnly: boolean;
}): Promise<{
  bgPath: string;
  overlayPath: string;
  previewPath: string;
  slots: TemplateSlot[];
  extractedTextLayers: TextOverlay[];
  designElements: DesignElement[];
  docWidth: number;
  docHeight: number;
  dpi: number;
}> {
  const { psd, selectedSlotLayerIds, hiddenLayerIds, customRects, tplDir, compositeOnly } = params;
  const flat = flattenLayerTree(psd.children);
  const hiddenSet = new Set(hiddenLayerIds || []);
  const selectedSet = new Set(selectedSlotLayerIds.filter((id) => !hiddenSet.has(id)));

  // Determine clipped demo photo layers for each chosen slot
  const demoClippedIds = new Set<string>();
  const slotClippedMap = new Map<string, number[][]>();

  for (const node of flat) {
    if (!selectedSet.has(node.id)) continue;
    const clippedFollowers = collectClippedFollowers(node);
    const clippedPaths: number[][] = [];
    for (const cf of clippedFollowers) {
      demoClippedIds.add(cf.id);
      clippedPaths.push(cf.path);
    }
    slotClippedMap.set(node.id, clippedPaths);
  }

  const { bgExclude, overlayExclude, hiddenTreeIds, slotDescendantIds, slotBackdrops, extractedTextLayers } =
    await extractPsdTextAndSplitExclusions({
      psd,
      flat,
      selectedSet,
      demoClippedIds,
      hiddenIds: hiddenSet,
      tplDir,
      compositeOnly,
    });

  const designElements = compositeOnly
    ? []
    : await extractTemplateDesignElements({
        psd,
        flat,
        selectedSet,
        demoClippedIds,
        slotDescendantIds,
        hiddenTreeIds,
        slotBackdrops,
        overlayExclude,
        tplDir,
      });

  const hasAdjustmentLayer = flat.some((n) => !n.hiddenInTree && !!n.layer.adjustment);

  let bgCanvas: Canvas;
  let overlayCanvas: Canvas;

  if (compositeOnly && psd.canvas) {
    const outScale = Math.min(1800 / Math.max(1, psd.width), 1);
    const outW = Math.max(1, Math.round(psd.width * outScale));
    const outH = Math.max(1, Math.round(psd.height * outScale));
    bgCanvas = createCanvas(outW, outH);
    const bctx = bgCanvas.getContext('2d');
    bctx.imageSmoothingEnabled = true;
    bctx.imageSmoothingQuality = 'high';
    bctx.drawImage(psd.canvas as unknown as Canvas, 0, 0, outW, outH);
    overlayCanvas = createCanvas(outW, outH);
  } else {
    bgCanvas = compositePsdToCanvas(psd, bgExclude, 1800);
    overlayCanvas = compositePsdToCanvas(psd, overlayExclude, 1800);

    // If PSD contains Photoshop Adjustment Layers (e.g. Levels/Curves/Photo Filter/Solid Fill tone)
    // and psd.canvas is available, sample the subtle overall tint / use composite tone outside slots
    if (hasAdjustmentLayer && psd.canvas) {
      const compCanvas = createCanvas(bgCanvas.width, bgCanvas.height);
      compCanvas.getContext('2d').drawImage(psd.canvas as unknown as Canvas, 0, 0, bgCanvas.width, bgCanvas.height);
      const compData = compCanvas.getContext('2d').getImageData(4, 4, 1, 1).data;
      const bgData = bgCanvas.getContext('2d').getImageData(4, 4, 1, 1).data;
      const diff =
        Math.abs(compData[0] - bgData[0]) +
        Math.abs(compData[1] - bgData[1]) +
        Math.abs(compData[2] - bgData[2]);
      if (diff > 12) {
        const bctx = bgCanvas.getContext('2d');
        bctx.save();
        bctx.fillStyle = `rgb(${compData[0]}, ${compData[1]}, ${compData[2]})`;
        bctx.globalCompositeOperation = 'multiply';
        bctx.fillRect(0, 0, bgCanvas.width, bgCanvas.height);
        bctx.restore();
      }
    }
  }

  const bgPath = path.join(tplDir, 'background.png');
  const overlayPath = path.join(tplDir, 'overlay.png');
  await canvasToSharp(bgCanvas).png({ compressionLevel: 1 }).toFile(bgPath);
  await canvasToSharp(overlayCanvas).png({ compressionLevel: 1 }).toFile(overlayPath);

  // Extract slots + alpha masks (supports leaf layers, cropped masked portraits, masked Groups & custom baked cover frames)
  const slots: TemplateSlot[] = [];
  let slotNum = 1;
  for (const node of flat) {
    if (!selectedSet.has(node.id)) continue;
    const rawBounds = getNodeBounds(node);
    const bounds = getEffectiveNodeBounds(node).bounds;
    if (bounds.width <= 4 || bounds.height <= 4) continue;

    const slotId = `slot-${slotNum}`;
    let maskFile: string | undefined;
    let slotMaskForStroke: Canvas | undefined;
    const maskScale = Math.min(1800 / Math.max(1, bounds.width), 1);

    if (node.isGroup) {
      const groupMask = renderGroupSlotMaskCanvas(node.layer, bounds, maskScale);
      if (groupMask) {
        const maskFileName = `mask-${slotId}.png`;
        await canvasToSharp(groupMask)
          .png({ compressionLevel: 1 })
          .toFile(path.join(tplDir, maskFileName));
        maskFile = maskFileName;
        slotMaskForStroke = groupMask;
      }
    } else if (node.layer.canvas && node.layer.canvas.width > 0 && node.layer.canvas.height > 0) {
      const maskedSlot = getMaskedLayerCanvas(node.layer, maskScale) || (node.layer.canvas as unknown as Canvas);
      const mw = Math.max(1, Math.round(bounds.width * maskScale));
      const mh = Math.max(1, Math.round(bounds.height * maskScale));
      const maskCanvas = createCanvas(mw, mh);
      const mctx = maskCanvas.getContext('2d');
      const rawLeft = node.layer.left ?? rawBounds.left;
      const rawTop = node.layer.top ?? rawBounds.top;
      const drawW =
        maskedSlot === (node.layer.canvas as unknown as Canvas)
          ? maskedSlot.width * maskScale
          : maskedSlot.width;
      const drawH =
        maskedSlot === (node.layer.canvas as unknown as Canvas)
          ? maskedSlot.height * maskScale
          : maskedSlot.height;
      mctx.drawImage(
        maskedSlot,
        (rawLeft - bounds.left) * maskScale,
        (rawTop - bounds.top) * maskScale,
        drawW,
        drawH
      );
      const maskFileName = `mask-${slotId}.png`;
      await canvasToSharp(maskCanvas)
        .png({ compressionLevel: 1 })
        .toFile(path.join(tplDir, maskFileName));
      maskFile = maskFileName;
      slotMaskForStroke = maskCanvas;
    }

    let backdropFile: string | undefined;
    const backdropIds = slotBackdrops.get(node.id);
    const hasPsStroke = Boolean(
      node.layer.effects?.stroke?.some(
        (s) => s && s.enabled !== false && s.present !== false && s.position !== 'inside'
      )
    );
    if (!compositeOnly && ((backdropIds && backdropIds.size > 0) || (hasPsStroke && slotMaskForStroke))) {
      const sheetScale = Math.min(1800 / Math.max(1, psd.width), 1);
      let backdropCanvas: Canvas;
      if (backdropIds && backdropIds.size > 0) {
        const backdropExclude = new Set<string>();
        for (const n of flat) {
          if (!n.isGroup && !backdropIds.has(n.id)) {
            backdropExclude.add(n.id);
          }
        }
        backdropCanvas = compositePsdToCanvas(psd, backdropExclude, 1800);
      } else {
        backdropCanvas = createCanvas(
          Math.max(1, Math.round(psd.width * sheetScale)),
          Math.max(1, Math.round(psd.height * sheetScale))
        );
      }
      if (hasPsStroke && slotMaskForStroke) {
        drawSlotStrokeEffectBackdrop(
          backdropCanvas.getContext('2d'),
          slotMaskForStroke,
          { x: bounds.left, y: bounds.top, width: bounds.width, height: bounds.height },
          node.layer,
          sheetScale
        );
      }
      const backdropFileName = `backdrop-${slotId}.png`;
      await canvasToSharp(backdropCanvas)
        .png({ compressionLevel: 1 })
        .toFile(path.join(tplDir, backdropFileName));
      backdropFile = backdropFileName;
    }

    slots.push({
      id: slotId,
      name: node.layer.name || `Slot ${slotNum}`,
      layerPath: node.path,
      clippedLayerPaths: slotClippedMap.get(node.id) || [],
      x: bounds.left,
      y: bounds.top,
      width: bounds.width,
      height: bounds.height,
      aspectRatio: bounds.width / Math.max(1, bounds.height),
      orientation: getOrientation(bounds.width, bounds.height),
      maskFile,
      backdropFile,
      fitMode: 'cover',
    });
    slotNum++;
  }

  for (const crect of customRects || []) {
    const rw = Math.max(16, Math.round(crect.width));
    const rh = Math.max(16, Math.round(crect.height));
    const rx = Math.round(crect.x);
    const ry = Math.round(crect.y);
    const featherPct = crect.featherPct ?? 14;
    const slotId = `slot-${slotNum}`;
    const maskScale = Math.min(1800 / Math.max(1, rw), 1);
    const softMask = renderSoftFeatheredMaskCanvas(rw * maskScale, rh * maskScale, featherPct, {
      left: rx > 8,
      right: rx + rw < psd.width - 8,
      top: ry > 8,
      bottom: ry + rh < psd.height - 8,
    });
    const maskFileName = `mask-${slotId}.png`;
    await canvasToSharp(softMask)
      .png({ compressionLevel: 1 })
      .toFile(path.join(tplDir, maskFileName));

    slots.push({
      id: slotId,
      name: crect.name?.trim() || `Custom Photo ${slotNum}`,
      layerPath: [],
      clippedLayerPaths: [],
      x: rx,
      y: ry,
      width: rw,
      height: rh,
      aspectRatio: rw / Math.max(1, rh),
      orientation: getOrientation(rw, rh),
      maskFile: maskFileName,
      featherPct,
      fitMode: 'cover',
    });
    slotNum++;
  }

  // Generate gallery preview PNG using original Photoshop composite (psd.canvas) when available
  const previewScale = Math.min(720 / psd.width, 360 / psd.height, 1);
  const pw = Math.max(1, Math.round(psd.width * previewScale));
  const ph = Math.max(1, Math.round(psd.height * previewScale));
  const previewCanvas = createCanvas(pw, ph);
  const pctx = previewCanvas.getContext('2d');
  pctx.imageSmoothingEnabled = true;
  pctx.imageSmoothingQuality = 'high';
  pctx.fillStyle = '#18181b';
  pctx.fillRect(0, 0, pw, ph);

  if (psd.canvas && hiddenTreeIds.size === 0) {
    pctx.drawImage(psd.canvas as unknown as Canvas, 0, 0, pw, ph);
  } else {
    const samplePreview = compositePsdToCanvas(psd, hiddenTreeIds, 720);
    pctx.drawImage(samplePreview, 0, 0, pw, ph);
  }

  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    const sx = s.x * previewScale;
    const sy = s.y * previewScale;
    pctx.save();
    pctx.fillStyle = 'rgba(24, 24, 27, 0.78)';
    pctx.fillRect(sx + 4, sy + 4, 20, 16);
    pctx.fillStyle = '#fbbf24';
    pctx.font = 'bold 10px sans-serif';
    pctx.textAlign = 'center';
    pctx.textBaseline = 'middle';
    pctx.fillText(`${i + 1}`, sx + 14, sy + 12);
    pctx.restore();
  }

  const previewPath = path.join(tplDir, 'preview.png');
  await canvasToSharp(previewCanvas).png({ compressionLevel: 1 }).toFile(previewPath);

  const dpi = Math.round(psd.imageResources?.resolutionInfo?.horizontalResolution || 300);
  const docWidth = psd.width;
  const docHeight = psd.height;

  return {
    bgPath,
    overlayPath,
    previewPath,
    slots,
    extractedTextLayers,
    designElements,
    docWidth,
    docHeight,
    dpi,
  };
}

export async function importMarketPsdTemplate(
  params: ImportMarketPsdParams
): Promise<AlbumTemplate> {
  initAgPsdCanvas();
  const id = `tpl-psd-${uuidv4().slice(0, 8)}`;
  const tplDir = path.join(getTemplatesDir(), id);
  fs.mkdirSync(tplDir, { recursive: true });

  const destPsdPath = path.join(tplDir, 'source.psd');
  fs.copyFileSync(params.sourcePsdPath, destPsdPath);

  const stat = fs.statSync(destPsdPath);
  const sourceFileHash = await computeFileSha256(destPsdPath);
  const readSourcePath =
    lastParsedPsdCache && lastParsedPsdCache.path === params.sourcePsdPath
      ? params.sourcePsdPath
      : destPsdPath;
  const extractedRead = readPsdForTemplateExtraction(readSourcePath, stat.size);
  let psd: Psd | null = extractedRead.psd;

  const assets = await extractAndWritePsdTemplateAssets({
    psd,
    selectedSlotLayerIds: params.selectedSlotLayerIds,
    hiddenLayerIds: params.hiddenLayerIds,
    tplDir,
    compositeOnly: extractedRead.compositeOnly,
  });

  // Release heavy decoded layer buffers immediately (critical for 512MB cloud hosting)
  psd.children = undefined;
  psd.canvas = undefined;
  psd = null;

  const template: AlbumTemplate = {
    id,
    name: params.name.trim() || path.basename(params.sourcePsdPath, '.psd'),
    source: 'market-psd',
    occasion: params.occasion,
    categoryLabel: params.categoryLabel || params.occasion.toUpperCase(),
    sizePresetId: params.sizePresetId || matchNearestSizePreset(assets.docWidth, assets.docHeight),
    widthPx: assets.docWidth,
    heightPx: assets.docHeight,
    dpi: assets.dpi,
    psdFilePath: destPsdPath,
    previewPath: assets.previewPath,
    backgroundLayerPath: assets.bgPath,
    overlayLayerPath: assets.overlayPath,
    textLayers: assets.extractedTextLayers.length > 0 ? assets.extractedTextLayers : undefined,
    textLayersSynced: 2,
    designElements: assets.designElements.length > 0 ? assets.designElements : undefined,
    elementsSynced: assets.designElements.length > 0 ? 1 : undefined,
    sourceFileSize: stat.size,
    sourceFileHash,
    sourceFileName: path.basename(params.sourcePsdPath),
    hiddenLayerIds: params.hiddenLayerIds?.length ? params.hiddenLayerIds : undefined,
    slots: assets.slots,
    createdAt: new Date().toISOString(),
  };

  fs.writeFileSync(path.join(tplDir, 'template.json'), JSON.stringify(template, null, 2), 'utf-8');
  return template;
}

// ============================================================================
// Built-in Starter Templates Generator (Generates Real Layered .PSD Templates)
// ============================================================================

interface BuiltinSlotSpec {
  x: number;
  y: number;
  w: number;
  h: number;
  shape?: 'rect' | 'rounded' | 'circle' | 'arch';
}

interface BuiltinSpec {
  id: string;
  name: string;
  occasion: OccasionCategory;
  sizePresetId: string;
  bgGradient: [string, string];
  accentColor: string;
  borderColor: string;
  subtitle: string;
  slots: BuiltinSlotSpec[];
}

const BUILTIN_SPECS: BuiltinSpec[] = [
  {
    id: 'builtin-wedding-royal-3slot',
    name: 'Royal Gold Trio (12×36)',
    occasion: 'Wedding',
    sizePresetId: '12x36',
    bgGradient: ['#1f1612', '#2d1e17'],
    accentColor: '#d4af37',
    borderColor: '#f3e5ab',
    subtitle: 'ROYAL WEDDING COLLECTION',
    slots: [
      { x: 0.035, y: 0.09, w: 0.445, h: 0.82 },
      { x: 0.52, y: 0.09, w: 0.215, h: 0.82 },
      { x: 0.755, y: 0.09, w: 0.21, h: 0.82 },
    ],
  },
  {
    id: 'builtin-wedding-arch-3slot',
    name: 'Mughal Arch & Portraits (12×36)',
    occasion: 'Wedding',
    sizePresetId: '12x36',
    bgGradient: ['#3b1219', '#21090d'],
    accentColor: '#eab308',
    borderColor: '#fde68a',
    subtitle: 'SHUBH VIVAH',
    slots: [
      { x: 0.04, y: 0.09, w: 0.28, h: 0.82, shape: 'arch' },
      { x: 0.355, y: 0.09, w: 0.29, h: 0.82, shape: 'rounded' },
      { x: 0.68, y: 0.09, w: 0.28, h: 0.82, shape: 'arch' },
    ],
  },
  {
    id: 'builtin-wedding-editorial-4slot',
    name: 'Ivory Editorial Quartet (12×36)',
    occasion: 'Wedding',
    sizePresetId: '12x36',
    bgGradient: ['#f8f4ee', '#efe7da'],
    accentColor: '#9c7a4c',
    borderColor: '#ffffff',
    subtitle: 'ETERNAL VOWS',
    slots: [
      { x: 0.04, y: 0.1, w: 0.29, h: 0.8 },
      { x: 0.35, y: 0.1, w: 0.29, h: 0.38 },
      { x: 0.35, y: 0.52, w: 0.29, h: 0.38 },
      { x: 0.66, y: 0.1, w: 0.3, h: 0.8 },
    ],
  },
  {
    id: 'builtin-wedding-hero-panoramic',
    name: 'Grand Couple Panoramic (12×36)',
    occasion: 'Wedding',
    sizePresetId: '12x36',
    bgGradient: ['#141418', '#232026'],
    accentColor: '#e2c07d',
    borderColor: '#e2c07d',
    subtitle: 'FOREVER BEGINS TODAY',
    slots: [
      { x: 0.03, y: 0.07, w: 0.62, h: 0.86 },
      { x: 0.675, y: 0.07, w: 0.295, h: 0.41 },
      { x: 0.675, y: 0.52, w: 0.295, h: 0.41 },
    ],
  },
  {
    id: 'builtin-wedding-single-poster',
    name: 'Full Panorama Hero Spread (12×36)',
    occasion: 'Wedding',
    sizePresetId: '12x36',
    bgGradient: ['#111113', '#1d1c21'],
    accentColor: '#d4af37',
    borderColor: '#f5e1a4',
    subtitle: 'ONE HEART • ONE SOUL',
    slots: [{ x: 0.035, y: 0.08, w: 0.93, h: 0.84, shape: 'rounded' }],
  },
  {
    id: 'builtin-wedding-luxury-7slot',
    name: 'Grand 7-Photo Story Collage (12×36)',
    occasion: 'Wedding',
    sizePresetId: '12x36',
    bgGradient: ['#faf5ef', '#eee3d3'],
    accentColor: '#8c6239',
    borderColor: '#ffffff',
    subtitle: 'THE WEDDING STORY',
    slots: [
      { x: 0.03, y: 0.09, w: 0.28, h: 0.82 },
      { x: 0.33, y: 0.09, w: 0.15, h: 0.39 },
      { x: 0.33, y: 0.52, w: 0.15, h: 0.39 },
      { x: 0.52, y: 0.09, w: 0.15, h: 0.39 },
      { x: 0.52, y: 0.52, w: 0.15, h: 0.39 },
      { x: 0.69, y: 0.09, w: 0.28, h: 0.39 },
      { x: 0.69, y: 0.52, w: 0.28, h: 0.39 },
    ],
  },
  {
    id: 'builtin-haldi-marigold-4slot',
    name: 'Haldi Marigold Glow (12×36)',
    occasion: 'Haldi',
    sizePresetId: '12x36',
    bgGradient: ['#fff6d6', '#fde6a2'],
    accentColor: '#c97a00',
    borderColor: '#ffffff',
    subtitle: 'HALDI CELEBRATION',
    slots: [
      { x: 0.035, y: 0.11, w: 0.22, h: 0.78, shape: 'rounded' },
      { x: 0.275, y: 0.11, w: 0.22, h: 0.78, shape: 'rounded' },
      { x: 0.525, y: 0.11, w: 0.44, h: 0.37, shape: 'rounded' },
      { x: 0.525, y: 0.52, w: 0.44, h: 0.37, shape: 'rounded' },
    ],
  },
  {
    id: 'builtin-haldi-sunburst-5slot',
    name: 'Haldi Sunshine Circle Mix (12×36)',
    occasion: 'Haldi',
    sizePresetId: '12x36',
    bgGradient: ['#fef3c7', '#fcd34d'],
    accentColor: '#b45309',
    borderColor: '#ffffff',
    subtitle: 'GOLDEN MOMENTS',
    slots: [
      { x: 0.04, y: 0.1, w: 0.24, h: 0.8, shape: 'rounded' },
      { x: 0.31, y: 0.12, w: 0.16, h: 0.48, shape: 'circle' },
      { x: 0.3, y: 0.64, w: 0.18, h: 0.27, shape: 'rounded' },
      { x: 0.52, y: 0.1, w: 0.21, h: 0.8, shape: 'rounded' },
      { x: 0.75, y: 0.1, w: 0.21, h: 0.8, shape: 'rounded' },
    ],
  },
  {
    id: 'builtin-mehendi-emerald-5slot',
    name: 'Mehendi Emerald Mosaic (12×36)',
    occasion: 'Mehendi',
    sizePresetId: '12x36',
    bgGradient: ['#0f2922', '#173b31'],
    accentColor: '#a7e0b6',
    borderColor: '#d9f2df',
    subtitle: 'MEHENDI CEREMONY',
    slots: [
      { x: 0.035, y: 0.09, w: 0.29, h: 0.82 },
      { x: 0.345, y: 0.09, w: 0.31, h: 0.39 },
      { x: 0.345, y: 0.52, w: 0.31, h: 0.39 },
      { x: 0.675, y: 0.09, w: 0.29, h: 0.39 },
      { x: 0.675, y: 0.52, w: 0.29, h: 0.39 },
    ],
  },
  {
    id: 'builtin-reception-noir-2slot',
    name: 'Reception Velvet Split (12×30)',
    occasion: 'Reception',
    sizePresetId: '12x30',
    bgGradient: ['#101218', '#1e2230'],
    accentColor: '#c7a46c',
    borderColor: '#c7a46c',
    subtitle: 'THE RECEPTION GALA',
    slots: [
      { x: 0.04, y: 0.1, w: 0.44, h: 0.8 },
      { x: 0.52, y: 0.1, w: 0.44, h: 0.8 },
    ],
  },
  {
    id: 'builtin-reception-spotlight-4slot',
    name: 'Reception Spotlight Gallery (12×36)',
    occasion: 'Reception',
    sizePresetId: '12x36',
    bgGradient: ['#090d16', '#172033'],
    accentColor: '#cbd5e1',
    borderColor: '#94a3b8',
    subtitle: 'EVENING OF ELEGANCE',
    slots: [
      { x: 0.04, y: 0.1, w: 0.43, h: 0.8, shape: 'rounded' },
      { x: 0.52, y: 0.1, w: 0.44, h: 0.38, shape: 'rounded' },
      { x: 0.52, y: 0.52, w: 0.21, h: 0.38, shape: 'rounded' },
      { x: 0.75, y: 0.52, w: 0.21, h: 0.38, shape: 'rounded' },
    ],
  },
  {
    id: 'builtin-sangeet-glam-6slot',
    name: 'Sangeet Night Collage (12×36)',
    occasion: 'Sangeet',
    sizePresetId: '12x36',
    bgGradient: ['#1c1124', '#2c1838'],
    accentColor: '#f0b8d4',
    borderColor: '#f7d8e8',
    subtitle: 'MUSIC • DANCE • CELEBRATION',
    slots: [
      { x: 0.03, y: 0.09, w: 0.22, h: 0.39 },
      { x: 0.03, y: 0.52, w: 0.22, h: 0.39 },
      { x: 0.27, y: 0.09, w: 0.21, h: 0.82 },
      { x: 0.52, y: 0.09, w: 0.21, h: 0.82 },
      { x: 0.75, y: 0.09, w: 0.22, h: 0.39 },
      { x: 0.75, y: 0.52, w: 0.22, h: 0.39 },
    ],
  },
  {
    id: 'builtin-engagement-blush-3slot',
    name: 'Engagement Rose Blush (10×24)',
    occasion: 'Engagement',
    sizePresetId: '10x24',
    bgGradient: ['#fcf1f2', '#f5dde0'],
    accentColor: '#a65c68',
    borderColor: '#ffffff',
    subtitle: 'RING CEREMONY',
    slots: [
      { x: 0.04, y: 0.1, w: 0.3, h: 0.8, shape: 'rounded' },
      { x: 0.36, y: 0.1, w: 0.28, h: 0.8, shape: 'arch' },
      { x: 0.66, y: 0.1, w: 0.3, h: 0.8, shape: 'rounded' },
    ],
  },
  {
    id: 'builtin-prewedding-cinema-3slot',
    name: 'Pre-Wedding Cinema Widescreen (8×24)',
    occasion: 'Pre-Wedding',
    sizePresetId: '8x24',
    bgGradient: ['#18181b', '#27272a'],
    accentColor: '#f59e0b',
    borderColor: '#fafafa',
    subtitle: 'SAVE THE DATE',
    slots: [
      { x: 0.03, y: 0.1, w: 0.45, h: 0.8 },
      { x: 0.52, y: 0.1, w: 0.22, h: 0.8 },
      { x: 0.76, y: 0.1, w: 0.21, h: 0.8 },
    ],
  },
  {
    id: 'builtin-birthday-celebration-4slot',
    name: 'Birthday Joy Mosaic (12×18)',
    occasion: 'Birthday',
    sizePresetId: '12x18',
    bgGradient: ['#f3f7fc', '#e2ecf8'],
    accentColor: '#3b6ca8',
    borderColor: '#ffffff',
    subtitle: 'HAPPY CELEBRATIONS',
    slots: [
      { x: 0.05, y: 0.09, w: 0.54, h: 0.82, shape: 'rounded' },
      { x: 0.62, y: 0.09, w: 0.33, h: 0.25, shape: 'rounded' },
      { x: 0.62, y: 0.375, w: 0.33, h: 0.25, shape: 'rounded' },
      { x: 0.62, y: 0.66, w: 0.33, h: 0.25, shape: 'rounded' },
    ],
  },
  {
    id: 'builtin-anniversary-classic-2slot',
    name: 'Anniversary Timeless Square (12×12)',
    occasion: 'Anniversary',
    sizePresetId: '12x12',
    bgGradient: ['#faf8f5', '#ede6dc'],
    accentColor: '#7a5c3e',
    borderColor: '#d4c3ad',
    subtitle: 'TIMELESS MEMORIES',
    slots: [
      { x: 0.07, y: 0.09, w: 0.41, h: 0.78, shape: 'rounded' },
      { x: 0.52, y: 0.09, w: 0.41, h: 0.78, shape: 'rounded' },
    ],
  },
];

function traceSlotShape(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  shape: BuiltinSlotSpec['shape'] = 'rect'
): void {
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else if (shape === 'arch') {
    const r = w / 2;
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + r);
    ctx.arc(x + r, y + r, r, Math.PI, 0, false);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  } else if (shape === 'rounded') {
    const r = Math.min(w, h) * 0.08;
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

function drawBuiltinBackground(
  ctx: SKRSContext2D,
  w: number,
  h: number,
  spec: BuiltinSpec
): void {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, spec.bgGradient[0]);
  grad.addColorStop(1, spec.bgGradient[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle decorative outer border frame
  const pad = Math.round(Math.min(w, h) * 0.022);
  ctx.strokeStyle = spec.accentColor;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = Math.max(2, Math.round(h * 0.002));
  ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);

  // Center fold indicator ornament (subtle top/bottom marks on spreads)
  if (w > h * 1.6) {
    ctx.beginPath();
    ctx.moveTo(w / 2, pad);
    ctx.lineTo(w / 2, pad + Math.round(h * 0.02));
    ctx.moveTo(w / 2, h - pad);
    ctx.lineTo(w / 2, h - pad - Math.round(h * 0.02));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawBuiltinOverlay(
  ctx: SKRSContext2D,
  w: number,
  h: number,
  spec: BuiltinSpec
): void {
  // Subtle frame borders around each slot following its exact shape
  const bw = Math.max(2, Math.round(h * 0.004));
  ctx.strokeStyle = spec.borderColor;
  ctx.lineWidth = bw;
  for (const s of spec.slots) {
    const sx = Math.round(s.x * w);
    const sy = Math.round(s.y * h);
    const sw = Math.round(s.w * w);
    const sh = Math.round(s.h * h);
    traceSlotShape(ctx, sx, sy, sw, sh, s.shape);
    ctx.stroke();
  }

  // Subtle template header/footer label
  ctx.fillStyle = spec.accentColor;
  ctx.globalAlpha = 0.85;
  const fontSize = Math.max(14, Math.round(h * 0.022));
  ctx.font = `600 ${fontSize}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.subtitle, w / 2, Math.round(h * 0.046));
  ctx.globalAlpha = 1;
}

export async function ensureBuiltinTemplates(): Promise<AlbumTemplate[]> {
  initAgPsdCanvas();
  const templatesDir = getTemplatesDir();
  if (!fs.existsSync(templatesDir)) {
    fs.mkdirSync(templatesDir, { recursive: true });
  }

  const loaded: AlbumTemplate[] = [];

  for (const spec of BUILTIN_SPECS) {
    const tplDir = path.join(templatesDir, spec.id);
    const jsonPath = path.join(tplDir, 'template.json');

    if (fs.existsSync(jsonPath)) {
      try {
        loaded.push(JSON.parse(fs.readFileSync(jsonPath, 'utf-8')));
        continue;
      } catch {
        // regenerate if corrupt
      }
    }

    fs.mkdirSync(tplDir, { recursive: true });

    // Generate working resolution for built-in template canvas (100 DPI for ultra-fast load,
    // automatically scaled to full 300 DPI on JPEG/PSD export!)
    const preset = ALBUM_SIZE_PRESETS.find((p) => p.id === spec.sizePresetId) || ALBUM_SIZE_PRESETS[0];
    const workW = Math.round(preset.widthPx / 3); // e.g. 3600x1200 for 12x36
    const workH = Math.round(preset.heightPx / 3);

    const bgCanvas = createCanvas(workW, workH);
    drawBuiltinBackground(bgCanvas.getContext('2d'), workW, workH, spec);

    const overlayCanvas = createCanvas(workW, workH);
    drawBuiltinOverlay(overlayCanvas.getContext('2d'), workW, workH, spec);

    const bgPath = path.join(tplDir, 'background.png');
    const overlayPath = path.join(tplDir, 'overlay.png');
    await sharp(bgCanvas.toBuffer('image/png')).png().toFile(bgPath);
    await sharp(overlayCanvas.toBuffer('image/png')).png().toFile(overlayPath);

    // Build genuine layered PSD source file with clipping-mask slots
    const psdChildren: Layer[] = [
      {
        name: 'Background',
        left: 0,
        top: 0,
        canvas: bgCanvas as unknown as HTMLCanvasElement,
      },
    ];

    const slots: TemplateSlot[] = [];
    for (let idx = 0; idx < spec.slots.length; idx++) {
      const s = spec.slots[idx];
      const sx = Math.round(s.x * workW);
      const sy = Math.round(s.y * workH);
      const sw = Math.round(s.w * workW);
      const sh = Math.round(s.h * workH);

      const frameCanvas = createCanvas(sw, sh);
      const fctx = frameCanvas.getContext('2d');
      fctx.fillStyle = '#3f3f46';
      traceSlotShape(fctx, 0, 0, sw, sh, s.shape);
      fctx.fill();

      let maskFile: string | undefined;
      if (s.shape && s.shape !== 'rect') {
        maskFile = `mask-slot-${idx + 1}.png`;
        await sharp(frameCanvas.toBuffer('image/png'))
          .png()
          .toFile(path.join(tplDir, maskFile));
      }

      const demoPhotoCanvas = createCanvas(sw, sh);
      const dctx = demoPhotoCanvas.getContext('2d');
      dctx.fillStyle = '#52525b';
      dctx.fillRect(0, 0, sw, sh);
      dctx.fillStyle = '#e4e4e7';
      dctx.font = `bold ${Math.max(20, Math.round(sh * 0.06))}px sans-serif`;
      dctx.textAlign = 'center';
      dctx.textBaseline = 'middle';
      dctx.fillText(`Photo ${idx + 1}`, sw / 2, sh / 2);

      const baseIndex = psdChildren.length;
      psdChildren.push({
        name: `Frame ${idx + 1}`,
        left: sx,
        top: sy,
        canvas: frameCanvas as unknown as HTMLCanvasElement,
      });
      const clippedIndex = psdChildren.length;
      psdChildren.push({
        name: `Photo ${idx + 1} (Clipped)`,
        left: sx,
        top: sy,
        clipping: true,
        canvas: demoPhotoCanvas as unknown as HTMLCanvasElement,
      });

      slots.push({
        id: `slot-${idx + 1}`,
        name: `Slot ${idx + 1}`,
        layerPath: [baseIndex],
        clippedLayerPaths: [[clippedIndex]],
        x: sx,
        y: sy,
        width: sw,
        height: sh,
        aspectRatio: sw / Math.max(1, sh),
        orientation: getOrientation(sw, sh),
        borderColor: spec.borderColor,
        borderWidth: 4,
        maskFile,
        fitMode: 'cover',
      });
    }

    psdChildren.push({
      name: 'Decor & Borders',
      left: 0,
      top: 0,
      canvas: overlayCanvas as unknown as HTMLCanvasElement,
    });

    const psdDoc: Psd = {
      width: workW,
      height: workH,
      channels: 3,
      bitsPerChannel: 8,
      imageResources: {
        resolutionInfo: {
          horizontalResolution: 300,
          horizontalResolutionUnit: 'PPI',
          widthUnit: 'Inches',
          verticalResolution: 300,
          verticalResolutionUnit: 'PPI',
          heightUnit: 'Inches',
        },
      },
      children: psdChildren,
    };

    const psdPath = path.join(tplDir, 'source.psd');
    const psdBuf = writePsdBuffer(psdDoc);
    fs.writeFileSync(psdPath, psdBuf);

    // Preview PNG
    const scale = Math.min(720 / workW, 360 / workH, 1);
    const pw = Math.max(1, Math.round(workW * scale));
    const ph = Math.max(1, Math.round(workH * scale));
    const prevCanvas = createCanvas(pw, ph);
    const pctx = prevCanvas.getContext('2d');
    pctx.drawImage(bgCanvas, 0, 0, pw, ph);
    slots.forEach((s, i) => {
      const sx = s.x * scale;
      const sy = s.y * scale;
      const sw = s.width * scale;
      const sh = s.height * scale;
      pctx.fillStyle = 'rgba(212, 175, 55, 0.22)';
      pctx.fillRect(sx, sy, sw, sh);
      pctx.fillStyle = '#fef3c7';
      pctx.font = 'bold 13px sans-serif';
      pctx.textAlign = 'center';
      pctx.textBaseline = 'middle';
      pctx.fillText(`Photo ${i + 1}`, sx + sw / 2, sy + sh / 2);
    });
    pctx.drawImage(overlayCanvas, 0, 0, pw, ph);
    const previewPath = path.join(tplDir, 'preview.png');
    await sharp(prevCanvas.toBuffer('image/png')).png().toFile(previewPath);

    const template: AlbumTemplate = {
      id: spec.id,
      name: spec.name,
      source: 'builtin',
      occasion: spec.occasion,
      sizePresetId: spec.sizePresetId,
      widthPx: workW,
      heightPx: workH,
      dpi: 300,
      psdFilePath: psdPath,
      previewPath,
      backgroundLayerPath: bgPath,
      overlayLayerPath: overlayPath,
      slots,
      createdAt: new Date().toISOString(),
    };

    fs.writeFileSync(jsonPath, JSON.stringify(template, null, 2), 'utf-8');
    loaded.push(template);
  }

  return loaded;
}

let ensuredBuiltinsForDir: string | null = null;

/**
 * Migrates previously imported Market PSDs that were created before textLayers extraction,
 * extracting txt-N.png & excluding text from static background/overlay in-place without re-importing.
 */
async function syncLegacyMarketTemplateText(tpl: AlbumTemplate, tplDir: string): Promise<AlbumTemplate> {
  if (tpl.source !== 'market-psd' || tpl.textLayersSynced === 2 || !fs.existsSync(tpl.psdFilePath)) {
    return tpl;
  }
  const stat = fs.statSync(tpl.psdFilePath);
  const isLowMemCloud =
    !!process.env.RENDER ||
    process.env.EASYALBUM_LOW_MEM === '1' ||
    os.totalmem() <= 1.2 * 1024 * 1024 * 1024;
  if (isLowMemCloud && stat.size > 30 * 1024 * 1024) {
    return tpl;
  }

  try {
    initAgPsdCanvas();
    let buffer: Buffer | null = fs.readFileSync(tpl.psdFilePath);
    const psd = readPsdSafe(buffer, {
      skipCompositeImageData: stat.size > 25 * 1024 * 1024,
      skipLayerImageData: false,
    });
    buffer = null;

    const flat = flattenLayerTree(psd.children);
    const selectedSet = new Set(tpl.slots.map((s) => layerIdFromPath(s.layerPath)));
    const demoClippedIds = new Set<string>();
    for (const s of tpl.slots) {
      for (const cp of s.clippedLayerPaths || []) {
        demoClippedIds.add(layerIdFromPath(cp));
      }
    }

    const { bgExclude, overlayExclude, extractedTextLayers } =
      await extractPsdTextAndSplitExclusions({
        psd,
        flat,
        selectedSet,
        demoClippedIds,
        tplDir,
        compositeOnly: false,
      });

    if (extractedTextLayers.length > 0) {
      const bgCanvas = compositePsdToCanvas(psd, bgExclude, 1800);
      const overlayCanvas = compositePsdToCanvas(psd, overlayExclude, 1800);
      const bgPath = tpl.backgroundLayerPath || path.join(tplDir, 'background.png');
      const overlayPath = tpl.overlayLayerPath || path.join(tplDir, 'overlay.png');
      await canvasToSharp(bgCanvas).png({ compressionLevel: 1 }).toFile(bgPath);
      await canvasToSharp(overlayCanvas).png({ compressionLevel: 1 }).toFile(overlayPath);
    }

    psd.children = undefined;
    psd.canvas = undefined;

    const updated: AlbumTemplate = {
      ...tpl,
      textLayers: extractedTextLayers.length > 0 ? extractedTextLayers : tpl.textLayers,
      textLayersSynced: 2,
    };
    fs.writeFileSync(path.join(tplDir, 'template.json'), JSON.stringify(updated, null, 2), 'utf-8');
    return updated;
  } catch (err) {
    console.warn(`[PSD Engine] Legacy text sync skipped for ${tpl.name}:`, err);
    return tpl;
  }
}

export async function listAllTemplates(): Promise<AlbumTemplate[]> {
  const templatesDir = getTemplatesDir();
  if (ensuredBuiltinsForDir !== templatesDir) {
    await ensureBuiltinTemplates();
    ensuredBuiltinsForDir = templatesDir;
  }
  if (!fs.existsSync(templatesDir)) return [];

  const dirs = fs.readdirSync(templatesDir, { withFileTypes: true }).filter((d) => d.isDirectory());
  const all: AlbumTemplate[] = [];
  let legacySyncedThisCall = 0;
  for (const d of dirs) {
    const dirPath = path.join(templatesDir, d.name);
    const jsonPath = path.join(dirPath, 'template.json');
    if (fs.existsSync(jsonPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as AlbumTemplate;
        if (parsed.source === 'market-psd' && parsed.textLayersSynced !== 2 && legacySyncedThisCall < 10) {
          all.push(await syncLegacyMarketTemplateText(parsed, dirPath));
          legacySyncedThisCall++;
        } else {
          all.push(parsed);
        }
      } catch {
        // skip invalid
      }
    }
  }
  // Built-in first, then market-psd newest first
  return all.sort((a, b) => {
    if (a.source !== b.source) return a.source === 'market-psd' ? -1 : 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function deleteTemplateById(templateId: string): boolean {
  const safeId = path.basename(templateId || '').trim();
  if (!safeId || safeId !== templateId) return false;
  const templatesRoot = path.resolve(getTemplatesDir());
  const tplDir = path.resolve(templatesRoot, safeId);
  if (!tplDir.startsWith(`${templatesRoot}${path.sep}`)) return false;
  if (fs.existsSync(tplDir)) {
    fs.rmSync(tplDir, { recursive: true, force: true });
    return true;
  }
  return false;
}

export function updateTemplateMeta(params: {
  templateId: string;
  name?: string;
  categoryLabel?: string;
  occasion?: OccasionCategory;
}): AlbumTemplate | null {
  const safeId = path.basename(params.templateId || '').trim();
  if (!safeId || safeId !== params.templateId) return null;
  const templatesRoot = path.resolve(getTemplatesDir());
  const tplDir = path.resolve(templatesRoot, safeId);
  if (!tplDir.startsWith(`${templatesRoot}${path.sep}`)) return null;
  const jsonPath = path.join(tplDir, 'template.json');
  if (!fs.existsSync(jsonPath)) return null;

  const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as AlbumTemplate;
  const next: AlbumTemplate = {
    ...parsed,
    name: params.name !== undefined && params.name.trim() ? params.name.trim() : parsed.name,
    categoryLabel:
      params.categoryLabel !== undefined && params.categoryLabel.trim()
        ? params.categoryLabel.trim().toUpperCase()
        : parsed.categoryLabel,
    occasion: params.occasion || parsed.occasion,
  };
  fs.writeFileSync(jsonPath, JSON.stringify(next, null, 2), 'utf-8');
  return next;
}

/**
 * Inspects an already-imported template's source PSD so users can view/toggle every layer
 * or cover baked-in photos interactively.
 */
export async function inspectExistingTemplatePsd(
  templateId: string
): Promise<ParsedPsdInspection | null> {
  const safeId = path.basename(templateId || '').trim();
  if (!safeId || safeId !== templateId) return null;
  const templatesRoot = path.resolve(getTemplatesDir());
  const tplDir = path.resolve(templatesRoot, safeId);
  if (!tplDir.startsWith(`${templatesRoot}${path.sep}`)) return null;

  const jsonPath = path.join(tplDir, 'template.json');
  if (!fs.existsSync(jsonPath)) return null;
  const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as AlbumTemplate;
  const psdPath = fs.existsSync(path.join(tplDir, 'source.psd'))
    ? path.join(tplDir, 'source.psd')
    : parsed.psdFilePath;
  if (!psdPath || !fs.existsSync(psdPath)) return null;

  const inspection = await inspectMarketPsd(psdPath);
  const currentlyActiveLayerIds = parsed.slots
    .filter((s) => Array.isArray(s.layerPath) && s.layerPath.length > 0)
    .map((s) => layerIdFromPath(s.layerPath));
  const existingCustomRects: CustomSlotRect[] = parsed.slots
    .filter((s) => !s.layerPath || s.layerPath.length === 0)
    .map((s) => ({
      name: s.name,
      x: s.x,
      y: s.y,
      width: s.width,
      height: s.height,
      featherPct: s.featherPct ?? 14,
    }));

  return {
    ...inspection,
    currentlyActiveLayerIds,
    currentlyHiddenLayerIds: parsed.hiddenLayerIds || [],
    existingCustomRects,
  };
}

/**
 * Re-runs improved slot detection on an already-imported Market PSD template in-place
 * (preserving template ID, name, category, and user-edited text layers).
 */
export async function redetectTemplateSlotsInPlace(
  templateId: string,
  overrideSelectedLayerIds?: string[],
  customRects?: CustomSlotRect[],
  overrideHiddenLayerIds?: string[]
): Promise<AlbumTemplate | null> {
  initAgPsdCanvas();
  const safeId = path.basename(templateId || '').trim();
  if (!safeId || safeId !== templateId) return null;
  const templatesRoot = path.resolve(getTemplatesDir());
  const tplDir = path.resolve(templatesRoot, safeId);
  if (!tplDir.startsWith(`${templatesRoot}${path.sep}`)) return null;

  const jsonPath = path.join(tplDir, 'template.json');
  if (!fs.existsSync(jsonPath)) return null;

  const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as AlbumTemplate;
  const psdPath = fs.existsSync(path.join(tplDir, 'source.psd'))
    ? path.join(tplDir, 'source.psd')
    : parsed.psdFilePath;
  if (!psdPath || !fs.existsSync(psdPath)) return null;

  const stat = fs.statSync(psdPath);
  const hasExplicitSelection =
    Array.isArray(overrideSelectedLayerIds) &&
    (overrideSelectedLayerIds.length > 0 || (customRects && customRects.length > 0));

  const selectedSlotIds = hasExplicitSelection
    ? overrideSelectedLayerIds!
    : (await inspectMarketPsd(psdPath)).layers
        .filter((l) => l.autoDetectedSlot)
        .map((l) => l.id);

  // Preserve previously saved custom cover frames unless caller explicitly passes updated list
  const effectiveCustomRects: CustomSlotRect[] =
    customRects !== undefined
      ? customRects
      : parsed.slots
          .filter((s) => !s.layerPath || s.layerPath.length === 0)
          .map((s) => ({
            name: s.name,
            x: s.x,
            y: s.y,
            width: s.width,
            height: s.height,
            featherPct: s.featherPct ?? 14,
          }));

  // Clean up previous mask/backdrop/text/element image extracts before regenerating
  if (!fs.existsSync(tplDir)) return null;
  for (const fname of fs.readdirSync(tplDir)) {
    if (/^(mask-slot-|backdrop-slot-|txt-|el-)\d+\.png$/i.test(fname)) {
      fs.rmSync(path.join(tplDir, fname), { force: true });
    }
  }

  const effectiveHiddenIds =
    overrideHiddenLayerIds !== undefined ? overrideHiddenLayerIds : parsed.hiddenLayerIds || [];

  const extractedRead = readPsdForTemplateExtraction(psdPath, stat.size);
  let psd: Psd | null = extractedRead.psd;
  const assets = await extractAndWritePsdTemplateAssets({
    psd,
    selectedSlotLayerIds: selectedSlotIds,
    hiddenLayerIds: effectiveHiddenIds,
    customRects: effectiveCustomRects,
    tplDir,
    compositeOnly: extractedRead.compositeOnly,
  });

  psd.children = undefined;
  psd.canvas = undefined;
  psd = null;

  // Preserve custom user edits to text layers if any existed; otherwise use fresh PSD text extracts
  const hasCustomEditedTexts = parsed.textLayers?.some((t) => t.edited);
  const nextTextLayers = hasCustomEditedTexts
    ? parsed.textLayers
    : assets.extractedTextLayers.length > 0
      ? assets.extractedTextLayers
      : undefined;

  const updated: AlbumTemplate = {
    ...parsed,
    widthPx: assets.docWidth,
    heightPx: assets.docHeight,
    dpi: assets.dpi,
    psdFilePath: psdPath,
    previewPath: assets.previewPath,
    backgroundLayerPath: assets.bgPath,
    overlayLayerPath: assets.overlayPath,
    textLayers: nextTextLayers,
    textLayersSynced: 2,
    designElements: assets.designElements.length > 0 ? assets.designElements : undefined,
    elementsSynced: assets.designElements.length > 0 ? 1 : undefined,
    hiddenLayerIds: effectiveHiddenIds.length > 0 ? effectiveHiddenIds : undefined,
    slots: assets.slots,
  };

  fs.writeFileSync(jsonPath, JSON.stringify(updated, null, 2), 'utf-8');
  syncTemplatesToSavedProjects(new Map([[updated.id, updated]]));
  return updated;
}

/**
 * Unpacks individual editable PSD artwork/component layers on an existing Market PSD template
 * without disturbing its slots, custom cover rects, or edited text.
 */
export async function unpackTemplateDesignElements(templateId: string): Promise<AlbumTemplate | null> {
  initAgPsdCanvas();
  const safeId = path.basename(templateId || '').trim();
  if (!safeId || safeId !== templateId) return null;
  const templatesRoot = path.resolve(getTemplatesDir());
  const tplDir = path.resolve(templatesRoot, safeId);
  if (!tplDir.startsWith(`${templatesRoot}${path.sep}`)) return null;

  const jsonPath = path.join(tplDir, 'template.json');
  if (!fs.existsSync(jsonPath)) return null;
  const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as AlbumTemplate;
  if (parsed.source !== 'market-psd') return parsed;
  if (parsed.elementsSynced && (parsed.designElements?.length || 0) > 0) return parsed;

  const psdPath = fs.existsSync(path.join(tplDir, 'source.psd'))
    ? path.join(tplDir, 'source.psd')
    : parsed.psdFilePath;
  if (!psdPath || !fs.existsSync(psdPath)) return parsed;

  const stat = fs.statSync(psdPath);
  const extractedRead = readPsdForTemplateExtraction(psdPath, stat.size);
  if (extractedRead.compositeOnly) {
    extractedRead.psd.children = undefined;
    extractedRead.psd.canvas = undefined;
    return parsed;
  }

  let psd: Psd | null = extractedRead.psd;
  const flat = flattenLayerTree(psd.children);
  const hiddenSet = new Set(parsed.hiddenLayerIds || []);
  const selectedSet = new Set<string>(
    parsed.slots
      .filter((s) => Array.isArray(s.layerPath) && s.layerPath.length > 0)
      .map((s) => layerIdFromPath(s.layerPath))
  );
  const demoClippedIds = new Set<string>();
  for (const node of flat) {
    if (!selectedSet.has(node.id)) continue;
    for (const cf of collectClippedFollowers(node)) {
      demoClippedIds.add(cf.id);
    }
  }

  const split = await extractPsdTextAndSplitExclusions({
    psd,
    flat,
    selectedSet,
    demoClippedIds,
    hiddenIds: hiddenSet,
    tplDir,
    compositeOnly: true,
  });

  for (const fname of fs.readdirSync(tplDir)) {
    if (/^el-\d+\.png$/i.test(fname)) {
      fs.rmSync(path.join(tplDir, fname), { force: true });
    }
  }

  const designElements = await extractTemplateDesignElements({
    psd,
    flat,
    selectedSet,
    demoClippedIds,
    slotDescendantIds: split.slotDescendantIds,
    hiddenTreeIds: split.hiddenTreeIds,
    slotBackdrops: split.slotBackdrops,
    overlayExclude: split.overlayExclude,
    tplDir,
  });

  psd.children = undefined;
  psd.canvas = undefined;
  psd = null;

  const updated: AlbumTemplate = {
    ...parsed,
    designElements: designElements.length > 0 ? designElements : undefined,
    elementsSynced: designElements.length > 0 ? 1 : undefined,
  };
  fs.writeFileSync(jsonPath, JSON.stringify(updated, null, 2), 'utf-8');
  return updated;
}

/**
 * Hides a promo/watermark layer (like "AMMU CREATION") on the given template AND removes matching
 * layers with the same normalized position/size (+/-2.5%) across every Market PSD in the library.
 */
export async function hideLayerAcrossMatchingPsds(
  sourceTemplateId: string,
  targetLayerId: string
): Promise<{ updatedTemplates: AlbumTemplate[]; updatedCount: number }> {
  const refInsp = await inspectExistingTemplatePsd(sourceTemplateId);
  if (!refInsp) return { updatedTemplates: [], updatedCount: 0 };
  const refLayer = refInsp.layers.find((l) => l.id === targetLayerId);
  if (!refLayer || refLayer.width <= 4 || refLayer.height <= 4) {
    return { updatedTemplates: [], updatedCount: 0 };
  }

  const refNx = refLayer.left / Math.max(1, refInsp.widthPx);
  const refNy = refLayer.top / Math.max(1, refInsp.heightPx);
  const refNw = refLayer.width / Math.max(1, refInsp.widthPx);
  const refNh = refLayer.height / Math.max(1, refInsp.heightPx);
  const refCleanName = refLayer.name.trim().toLowerCase();
  const useNameMatch =
    refCleanName.length >= 4 && !/^(layer|group|shape|background|rect)\s*\d*$/i.test(refCleanName);

  const templatesDir = getTemplatesDir();
  if (!fs.existsSync(templatesDir)) return { updatedTemplates: [], updatedCount: 0 };

  const updatedTemplates: AlbumTemplate[] = [];
  for (const entry of fs.readdirSync(templatesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const jsonPath = path.join(templatesDir, entry.name, 'template.json');
    if (!fs.existsSync(jsonPath)) continue;
    let parsed: AlbumTemplate;
    try {
      parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as AlbumTemplate;
    } catch {
      continue;
    }
    if (parsed.source !== 'market-psd') continue;

    if (parsed.id === sourceTemplateId) {
      const nextHidden = Array.from(new Set([...(parsed.hiddenLayerIds || []), targetLayerId]));
      const nextSlots = parsed.slots
        .filter((s) => Array.isArray(s.layerPath) && s.layerPath.length > 0 && layerIdFromPath(s.layerPath) !== targetLayerId)
        .map((s) => layerIdFromPath(s.layerPath));
      const u = await redetectTemplateSlotsInPlace(parsed.id, nextSlots, undefined, nextHidden);
      if (u) updatedTemplates.push(u);
      continue;
    }

    const insp = await inspectExistingTemplatePsd(parsed.id);
    if (!insp) continue;
    const matchIds = insp.layers
      .filter((l) => {
        if (l.hidden || l.width <= 4 || l.height <= 4 || l.autoDetectedSlot) return false;
        const nx = l.left / Math.max(1, insp.widthPx);
        const ny = l.top / Math.max(1, insp.heightPx);
        const nw = l.width / Math.max(1, insp.widthPx);
        const nh = l.height / Math.max(1, insp.heightPx);
        const boxMatches =
          Math.abs(nx - refNx) <= 0.025 &&
          Math.abs(ny - refNy) <= 0.025 &&
          Math.abs(nw - refNw) <= 0.025 &&
          Math.abs(nh - refNh) <= 0.025;
        const nameMatches = useNameMatch && l.name.trim().toLowerCase() === refCleanName;
        return boxMatches || nameMatches;
      })
      .map((l) => l.id);

    if (matchIds.length > 0) {
      const nextHidden = Array.from(new Set([...(parsed.hiddenLayerIds || []), ...matchIds]));
      const activeIds = parsed.slots
        .filter((s) => Array.isArray(s.layerPath) && s.layerPath.length > 0 && !matchIds.includes(layerIdFromPath(s.layerPath)))
        .map((s) => layerIdFromPath(s.layerPath));
      const u = await redetectTemplateSlotsInPlace(parsed.id, activeIds, undefined, nextHidden);
      if (u) updatedTemplates.push(u);
    }
  }

  return { updatedTemplates, updatedCount: updatedTemplates.length };
}

/**
 * Permanently saves a sheet's layout/design/text fixes (moved, resized, hidden, or added photo frames;
 * hidden/moved/recolored PSD layers and shapes; removed or adjusted default PSD text layers) directly
 * into the existing template AND propagates those fixes to every saved client project using that template
 * (preserving every client's placed photos and custom-edited text names/dates).
 */
export async function applySheetFixesToTemplate(
  templateId: string,
  sheet: AlbumSheet
): Promise<{
  template: AlbumTemplate | null;
  updatedProjects: number;
  updatedSheets: number;
}> {
  const safeId = path.basename(templateId || '').trim();
  if (!safeId || safeId !== templateId) {
    return { template: null, updatedProjects: 0, updatedSheets: 0 };
  }
  const templatesRoot = path.resolve(getTemplatesDir());
  const tplDir = path.resolve(templatesRoot, safeId);
  if (!tplDir.startsWith(`${templatesRoot}${path.sep}`)) {
    return { template: null, updatedProjects: 0, updatedSheets: 0 };
  }

  const jsonPath = path.join(tplDir, 'template.json');
  if (!fs.existsSync(jsonPath)) {
    return { template: null, updatedProjects: 0, updatedSheets: 0 };
  }

  const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as AlbumTemplate;

  // 1. Permanently bake moved/resized/rotated/hidden/added photo frames into template.slots
  const effectiveSlots = resolveEffectiveSlots(sheet, parsed);

  // 2. Permanently bake hidden/edited/added design elements & track hidden PSD layer IDs
  const hasElements = Array.isArray(sheet.elements) && sheet.elements.length > 0;
  const nextElements = hasElements
    ? sheet.elements!.map((el) => ({ ...el }))
    : parsed.designElements;
  const newlyHiddenIds = new Set<string>(parsed.hiddenLayerIds || []);
  if (hasElements) {
    for (const el of sheet.elements!) {
      if (el.kind === 'psd-layer' && el.hidden) {
        newlyHiddenIds.add(el.id.replace(/^psdel-/, ''));
      }
    }
  }

  // 3. Permanently bake removed/adjusted PSD text layers (so deleted junk text never comes back)
  const nextTextLayers: TextOverlay[] | undefined = Array.isArray(sheet.textOverlays)
    ? sheet.textOverlays.map((t) => ({ ...t }))
    : parsed.textLayers;
  const keptTextIds = new Set((nextTextLayers || []).map((t) => t.id));
  const keptUneditedTextMap = new Map(
    (nextTextLayers || []).filter((t) => !t.edited).map((t) => [t.id, t])
  );

  const updated: AlbumTemplate = {
    ...parsed,
    slots: effectiveSlots,
    designElements: nextElements && nextElements.length > 0 ? nextElements : undefined,
    elementsSynced: nextElements && nextElements.length > 0 ? 1 : parsed.elementsSynced,
    hiddenLayerIds: newlyHiddenIds.size > 0 ? Array.from(newlyHiddenIds) : undefined,
    textLayers: nextTextLayers,
    textLayersSynced: 2,
  };

  fs.writeFileSync(jsonPath, JSON.stringify(updated, null, 2), 'utf-8');

  // 4. Propagate fix across ALL saved client projects (preserving client photos & edited client text!)
  const projectsDir = getProjectsDir();
  let updatedProjects = 0;
  let updatedSheets = 0;

  if (fs.existsSync(projectsDir)) {
    for (const file of fs.readdirSync(projectsDir)) {
      if (!file.endsWith('.json')) continue;
      const pPath = path.join(projectsDir, file);
      try {
        const proj = JSON.parse(fs.readFileSync(pPath, 'utf-8')) as AlbumProject;
        let dirty = false;
        const nextSheets = (proj.sheets || []).map((s) => {
          if (s.templateId !== updated.id) return s;

          // Keep client's placed photos & adjustments for matching slots
          const nextPlacements: Record<string, SlotPlacement> = {};
          for (const slot of updated.slots) {
            if (s.placements && s.placements[slot.id]) {
              nextPlacements[slot.id] = { ...s.placements[slot.id], slotId: slot.id };
            } else {
              nextPlacements[slot.id] = {
                slotId: slot.id,
                photoId: null,
                zoom: 1,
                panX: 0,
                panY: 0,
                rotation: 0,
                flipH: false,
                adjustments: { ...DEFAULT_ADJUSTMENTS },
              };
            }
          }

          // Update unedited PSD text layers & remove deleted PSD text layers; keep custom client edits intact!
          const curTexts = Array.isArray(s.textOverlays) ? s.textOverlays : [];
          const syncedTexts: TextOverlay[] = [];
          for (const t of curTexts) {
            if (t.edited || !t.psdLayerPath) {
              syncedTexts.push(t);
              continue;
            }
            if (!keptTextIds.has(t.id)) {
              continue; // permanently removed from the PSD template
            }
            const tplVer = keptUneditedTextMap.get(t.id);
            syncedTexts.push(tplVer ? { ...tplVer } : t);
          }

          dirty = true;
          updatedSheets += 1;
          return {
            ...s,
            placements: nextPlacements,
            slotOverrides: undefined,
            extraSlots: undefined,
            elements: updated.designElements
              ? updated.designElements.map((el) => ({ ...el }))
              : undefined,
            textOverlays: s.id === sheet.id && Array.isArray(sheet.textOverlays)
              ? sheet.textOverlays.map((t) => ({ ...t }))
              : syncedTexts,
            psdTextSynced: true,
          };
        });

        if (dirty) {
          fs.writeFileSync(pPath, JSON.stringify({ ...proj, sheets: nextSheets }, null, 2), 'utf-8');
          updatedProjects += 1;
        }
      } catch {
        // skip unreadable project
      }
    }
  }

  return { template: updated, updatedProjects, updatedSheets };
}

function syncTemplatesToSavedProjects(updatedById: Map<string, AlbumTemplate>): void {
  const projectsDir = getProjectsDir();
  if (updatedById.size === 0 || !fs.existsSync(projectsDir)) return;
  for (const file of fs.readdirSync(projectsDir)) {
    if (!file.endsWith('.json')) continue;
    const pPath = path.join(projectsDir, file);
    try {
      const proj = JSON.parse(fs.readFileSync(pPath, 'utf-8')) as AlbumProject;
      let dirty = false;
      const nextSheets = (proj.sheets || []).map((s) => {
        const tpl = updatedById.get(s.templateId);
        if (!tpl) return s;
        const nextPlacements: Record<string, SlotPlacement> = {};
        for (const slot of tpl.slots) {
          if (s.placements && s.placements[slot.id]) {
            nextPlacements[slot.id] = { ...s.placements[slot.id], slotId: slot.id };
          } else {
            nextPlacements[slot.id] = {
              slotId: slot.id,
              photoId: null,
              zoom: 1,
              panX: 0,
              panY: 0,
              rotation: 0,
              flipH: false,
              adjustments: { ...DEFAULT_ADJUSTMENTS },
            };
          }
        }
        dirty = true;
        return { ...s, placements: nextPlacements };
      });
      if (dirty) {
        fs.writeFileSync(pPath, JSON.stringify({ ...proj, sheets: nextSheets }, null, 2), 'utf-8');
      }
    } catch {
      // skip unreadable project
    }
  }
}

export interface BatchRedetectSummaryItem {
  id: string;
  name: string;
  beforeSlots: number;
  afterSlots: number;
  slotNames: string[];
  layerCount: number;
  fileSizeMb: number;
}

/**
 * Re-scans all already-imported Market PSD templates in-place using the latest
 * hybrid slot detector and updates matching sheets inside saved projects.
 */
export async function redetectAllMarketPsds(): Promise<{
  total: number;
  changed: number;
  results: BatchRedetectSummaryItem[];
}> {
  const templatesDir = getTemplatesDir();
  if (!fs.existsSync(templatesDir)) {
    return { total: 0, changed: 0, results: [] };
  }
  const dirs = fs.readdirSync(templatesDir, { withFileTypes: true }).filter((d) => d.isDirectory());
  const updatedById = new Map<string, AlbumTemplate>();
  const results: BatchRedetectSummaryItem[] = [];
  let changed = 0;

  for (const d of dirs) {
    const jsonPath = path.join(templatesDir, d.name, 'template.json');
    if (!fs.existsSync(jsonPath)) continue;
    let parsed: AlbumTemplate;
    try {
      parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as AlbumTemplate;
    } catch {
      continue;
    }
    if (parsed.source !== 'market-psd') continue;
    const beforeCount = parsed.slots.length;
    try {
      const updated = await redetectTemplateSlotsInPlace(parsed.id);
      if (updated) {
        updatedById.set(updated.id, updated);
        if (updated.slots.length !== beforeCount) changed++;
        results.push({
          id: updated.id,
          name: updated.name,
          beforeSlots: beforeCount,
          afterSlots: updated.slots.length,
          slotNames: updated.slots.map((s) => s.name),
          layerCount: 0,
          fileSizeMb: Number(((updated.sourceFileSize || 0) / (1024 * 1024)).toFixed(1)),
        });
      }
    } catch (err) {
      console.warn(`[PSD Engine] Re-detect failed for ${parsed.name}:`, err);
    }
  }

  syncTemplatesToSavedProjects(updatedById);
  return { total: results.length, changed, results };
}

function inferOccasionFromFolder(folderName: string, fallback: OccasionCategory): OccasionCategory {
  const low = folderName.toLowerCase();
  if (low.includes('haldi')) return 'Haldi';
  if (low.includes('mehandi') || low.includes('mehendi')) return 'Mehendi';
  if (low.includes('sangeet')) return 'Sangeet';
  if (low.includes('engage')) return 'Engagement';
  if (low.includes('recep')) return 'Reception';
  if (low.includes('pre') && low.includes('wed')) return 'Pre-Wedding';
  if (low.includes('birth')) return 'Birthday';
  if (low.includes('anniv')) return 'Anniversary';
  if (low.includes('wed') || low.includes('vivah') || low.includes('shaadi')) return 'Wedding';
  return fallback;
}

function collectPsdFilesRecursive(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectPsdFilesRecursive(full));
    } else if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.psd') {
      out.push(full);
    }
  }
  return out.sort();
}

export async function batchImportMarketPsdFolder(
  folderPath: string,
  defaultOccasion: OccasionCategory = 'Wedding',
  onProgress?: (progress: BatchPsdImportProgress) => void
): Promise<{ imported: AlbumTemplate[]; skipped: Array<{ file: string; reason: string }> }> {
  const psdFiles = collectPsdFilesRecursive(folderPath);
  const imported: AlbumTemplate[] = [];
  const skipped: Array<{ file: string; reason: string }> = [];

  // Build content-based SHA-256 deduplication index (never relies on filename alone,
  // so different PSDs named "001.psd" stay separate while renamed identical copies are caught!)
  const existingByHash = new Map<string, AlbumTemplate>();
  const existingBySize = new Map<number, AlbumTemplate[]>();
  try {
    const existingList = await listAllTemplates();
    for (const t of existingList) {
      if (t.source !== 'market-psd') continue;
      if (t.sourceFileHash) existingByHash.set(t.sourceFileHash, t);
      if (t.sourceFileSize) {
        const arr = existingBySize.get(t.sourceFileSize) || [];
        arr.push(t);
        existingBySize.set(t.sourceFileSize, arr);
      }
    }
  } catch {
    // non-fatal
  }

  for (let idx = 0; idx < psdFiles.length; idx++) {
    const psdFile = psdFiles[idx];
    const baseName = path.basename(psdFile, '.psd');
    onProgress?.({ current: idx + 1, total: psdFiles.length, fileName: path.basename(psdFile) });

    try {
      const fStat = fs.statSync(psdFile);
      const fileHash = await computeFileSha256(psdFile);

      // Lazily compute hashes for any legacy templates sharing this exact byte size
      for (const cand of existingBySize.get(fStat.size) || []) {
        if (!cand.sourceFileHash) {
          const ch = await ensureTemplateFileHash(cand);
          if (ch) existingByHash.set(ch, cand);
        }
      }

      const existingDup = existingByHash.get(fileHash);
      if (existingDup) {
        skipped.push({
          file: path.basename(psdFile),
          reason: `Already imported as "${existingDup.name}"`,
        });
        continue;
      }

      const info = await inspectMarketPsd(psdFile);
      if (info.detectedSlotLayerIds.length === 0) {
        skipped.push({
          file: path.basename(psdFile),
          reason: 'No clipping-mask or named photo slots auto-detected',
        });
        continue;
      }
      const parentFolder = path.basename(path.dirname(psdFile));
      const categoryLabel =
        path.resolve(path.dirname(psdFile)) !== path.resolve(folderPath)
          ? parentFolder.toUpperCase()
          : defaultOccasion.toUpperCase();
      const occasion = inferOccasionFromFolder(parentFolder, defaultOccasion);

      const tpl = await importMarketPsdTemplate({
        sourcePsdPath: psdFile,
        name: baseName,
        occasion,
        categoryLabel,
        sizePresetId: info.suggestedSizePresetId,
        selectedSlotLayerIds: info.detectedSlotLayerIds,
      });
      imported.push(tpl);
      existingByHash.set(fileHash, tpl);
    } catch (err) {
      skipped.push({
        file: path.basename(psdFile),
        reason: err instanceof Error ? err.message : 'Failed to parse PSD',
      });
    } finally {
      // Explicitly clear cache & yield to Node event loop so importing 100+ PSDs never OOMs or freezes
      lastParsedPsdCache = null;
      await new Promise((r) => setImmediate(r));
      const maybeGc = (globalThis as { gc?: () => void }).gc;
      if (typeof maybeGc === 'function' && idx % 5 === 4) {
        maybeGc();
      }
    }
  }

  return { imported, skipped };
}

/**
 * Finds and safely removes duplicate Market PSD templates using exact SHA-256 content fingerprints.
 * Different designs with the same filename (e.g. "001.psd" from two different packs) are untouched;
 * identical PSD copies are deduplicated while remapping any saved album sheets cleanly to the kept copy.
 */
export async function findAndRemoveDuplicatePsds(): Promise<{
  removedCount: number;
  keptCount: number;
  groups: Array<{ keptName: string; removedNames: string[] }>;
  remappedIds: Record<string, string>;
}> {
  const all = await listAllTemplates();
  const market = all.filter((t) => t.source === 'market-psd');

  // Track which template IDs are actively referenced inside saved client projects
  const usedCounts = new Map<string, number>();
  const projectsDir = getProjectsDir();
  if (fs.existsSync(projectsDir)) {
    for (const file of fs.readdirSync(projectsDir)) {
      if (!file.endsWith('.json')) continue;
      try {
        const proj = JSON.parse(fs.readFileSync(path.join(projectsDir, file), 'utf-8')) as AlbumProject;
        for (const s of proj.sheets || []) {
          usedCounts.set(s.templateId, (usedCounts.get(s.templateId) || 0) + 1);
        }
      } catch {
        // skip
      }
    }
  }

  // Group by SHA-256 hash (pre-grouping by file size makes scanning large libraries near-instant)
  const byHash = new Map<string, AlbumTemplate[]>();
  for (const tpl of market) {
    const hash = await ensureTemplateFileHash(tpl);
    if (!hash) continue;
    const list = byHash.get(hash) || [];
    list.push(tpl);
    byHash.set(hash, list);
  }

  const remappedIds: Record<string, string> = {};
  const groups: Array<{ keptName: string; removedNames: string[] }> = [];
  let removedCount = 0;

  for (const list of byHash.values()) {
    if (list.length <= 1) continue;
    // Prefer template already used in client albums, then oldest createdAt
    const sorted = [...list].sort((a, b) => {
      const ua = usedCounts.get(a.id) || 0;
      const ub = usedCounts.get(b.id) || 0;
      if (ub !== ua) return ub - ua;
      return a.createdAt.localeCompare(b.createdAt);
    });
    const keeper = sorted[0];
    const dupes = sorted.slice(1);
    const removedNames: string[] = [];
    for (const d of dupes) {
      remappedIds[d.id] = keeper.id;
      if (deleteTemplateById(d.id)) {
        removedCount++;
        removedNames.push(d.name);
      }
    }
    if (removedNames.length > 0) {
      groups.push({ keptName: keeper.name, removedNames });
    }
  }

  // Remap any saved project sheets pointing to removed duplicate IDs -> kept ID
  if (Object.keys(remappedIds).length > 0 && fs.existsSync(projectsDir)) {
    for (const file of fs.readdirSync(projectsDir)) {
      if (!file.endsWith('.json')) continue;
      const pPath = path.join(projectsDir, file);
      try {
        const proj = JSON.parse(fs.readFileSync(pPath, 'utf-8')) as AlbumProject;
        let dirty = false;
        const nextSheets = (proj.sheets || []).map((s) => {
          const replacementId = remappedIds[s.templateId];
          if (!replacementId) return s;
          dirty = true;
          return { ...s, templateId: replacementId };
        });
        if (dirty) {
          fs.writeFileSync(pPath, JSON.stringify({ ...proj, sheets: nextSheets }, null, 2), 'utf-8');
        }
      } catch {
        // skip
      }
    }
  }

  return {
    removedCount,
    keptCount: market.length - removedCount,
    groups,
    remappedIds,
  };
}

export async function saveSheetAsTemplate(params: {
  sheet: AlbumSheet;
  baseTemplate: AlbumTemplate;
  name: string;
  occasion: OccasionCategory;
  sizePresetId: string;
}): Promise<AlbumTemplate> {
  initAgPsdCanvas();
  const { sheet, baseTemplate, name, occasion, sizePresetId } = params;
  const id = `tpl-custom-${uuidv4().slice(0, 8)}`;
  const tplDir = path.join(getTemplatesDir(), id);
  fs.mkdirSync(tplDir, { recursive: true });

  const workW = baseTemplate.widthPx;
  const workH = baseTemplate.heightPx;
  const refScale = workH / 3600;
  const baseDir = path.dirname(baseTemplate.psdFilePath);
  const effectiveSlots = resolveEffectiveSlots(sheet, baseTemplate);

  // Preserve unpacked PSD artwork components & Canva shapes cleanly into new template folder
  const savedDesignElements: DesignElement[] = [];
  for (const el of sheet.elements || []) {
    if (el.hidden) continue;
    let nextImgFile = el.imageFile;
    if (el.kind === 'psd-layer' && el.imageFile) {
      const srcElPath = path.join(baseDir, el.imageFile);
      if (fs.existsSync(srcElPath)) {
        const destFile = `el-${savedDesignElements.length + 1}.png`;
        fs.copyFileSync(srcElPath, path.join(tplDir, destFile));
        nextImgFile = destFile;
      }
    }
    savedDesignElements.push({
      ...el,
      imageFile: nextImgFile,
      psdLayerPath: el.psdLayerPath ? [...el.psdLayerPath] : undefined,
    });
  }

  // 1. Background (base background + optional customBgColor tint)
  const bgCanvas = createCanvas(workW, workH);
  const bctx = bgCanvas.getContext('2d');
  if (
    !sheet.elementsSynced &&
    baseTemplate.backgroundLayerPath &&
    fs.existsSync(baseTemplate.backgroundLayerPath)
  ) {
    const bgImg = await loadImage(baseTemplate.backgroundLayerPath);
    bctx.drawImage(bgImg, 0, 0, workW, workH);
  } else {
    bctx.fillStyle = '#18181b';
    bctx.fillRect(0, 0, workW, workH);
  }
  if (sheet.customBgColor) {
    bctx.save();
    bctx.globalAlpha = typeof sheet.customBgOpacity === 'number' ? sheet.customBgOpacity : 0.85;
    bctx.fillStyle = sheet.customBgColor;
    bctx.fillRect(0, 0, workW, workH);
    bctx.restore();
  }
  const bgPath = path.join(tplDir, 'background.png');
  await sharp(bgCanvas.toBuffer('image/png')).png().toFile(bgPath);

  // 2. Overlay (base overlay + custom frame borders + ceremony badges/text overlays)
  const ovCanvas = createCanvas(workW, workH);
  const octx = ovCanvas.getContext('2d');
  if (
    !sheet.elementsSynced &&
    baseTemplate.overlayLayerPath &&
    fs.existsSync(baseTemplate.overlayLayerPath)
  ) {
    const ovImg = await loadImage(baseTemplate.overlayLayerPath);
    octx.drawImage(ovImg, 0, 0, workW, workH);
  }
  for (const slot of effectiveSlots) {
    const pl = sheet.placements[slot.id];
    if (pl && (pl.borderWidth || 0) > 0) {
      const bw = Math.max(1, Math.round((pl.borderWidth || 0) * refScale));
      const cr = pl.cornerRadius ? Math.round(pl.cornerRadius * refScale) : 0;
      octx.save();
      octx.strokeStyle = pl.borderColor || '#ffffff';
      octx.lineWidth = bw;
      if (cr > 0) {
        octx.beginPath();
        octx.roundRect(slot.x, slot.y, slot.width, slot.height, Math.min(slot.width / 2, slot.height / 2, cr));
        octx.stroke();
      } else {
        octx.strokeRect(slot.x, slot.y, slot.width, slot.height);
      }
      octx.restore();
    }
  }
  for (const t of sheet.textOverlays || []) {
    octx.save();
    const px = Math.round(t.x * workW);
    const py = Math.round(t.y * workH);
    const size = Math.max(12, Math.round(t.fontSize * refScale));
    octx.font = `${t.italic ? 'italic ' : ''}${t.bold ? 'bold ' : ''}${size}px "${t.fontFamily}", Georgia, serif`;
    octx.fillStyle = t.color || '#ffffff';
    octx.textAlign = t.align || 'center';
    octx.textBaseline = 'middle';
    octx.fillText(t.text, px, py);
    octx.restore();
  }
  const overlayPath = path.join(tplDir, 'overlay.png');
  await sharp(ovCanvas.toBuffer('image/png')).png().toFile(overlayPath);

  // 3. Slots, masks, saved per-slot photo filter/frame defaults & layered PSD
  const psdChildren: Layer[] = [
    { name: 'Background', left: 0, top: 0, canvas: bgCanvas as unknown as HTMLCanvasElement },
  ];
  const slots: TemplateSlot[] = [];
  const defaultSlotStyles: Record<string, Partial<SlotPlacement>> = {};

  for (let i = 0; i < effectiveSlots.length; i++) {
    const srcSlot = effectiveSlots[i];
    const pl = sheet.placements[srcSlot.id];
    const cr = pl?.cornerRadius ? Math.round(pl.cornerRadius * refScale) : 0;

    if (pl) {
      defaultSlotStyles[srcSlot.id] = {
        adjustments: { ...DEFAULT_ADJUSTMENTS, ...pl.adjustments },
        borderWidth: pl.borderWidth,
        borderColor: pl.borderColor,
        cornerRadius: pl.cornerRadius,
        shadowBlur: pl.shadowBlur,
        opacity: pl.opacity,
      };
    }

    const frameCanvas = createCanvas(srcSlot.width, srcSlot.height);
    const fctx = frameCanvas.getContext('2d');
    const srcMaskPath = srcSlot.maskFile ? path.join(baseDir, srcSlot.maskFile) : undefined;
    if (srcMaskPath && fs.existsSync(srcMaskPath)) {
      const mImg = await loadImage(srcMaskPath);
      fctx.drawImage(mImg, 0, 0, srcSlot.width, srcSlot.height);
    } else {
      fctx.fillStyle = '#3f3f46';
      fctx.fillRect(0, 0, srcSlot.width, srcSlot.height);
    }
    if (cr > 0) {
      const rCanvas = createCanvas(srcSlot.width, srcSlot.height);
      const rctx = rCanvas.getContext('2d');
      rctx.beginPath();
      rctx.roundRect(0, 0, srcSlot.width, srcSlot.height, Math.min(srcSlot.width / 2, srcSlot.height / 2, cr));
      rctx.clip();
      rctx.drawImage(frameCanvas, 0, 0);
      fctx.clearRect(0, 0, srcSlot.width, srcSlot.height);
      fctx.drawImage(rCanvas, 0, 0);
    }

    let maskFile: string | undefined;
    if (srcSlot.maskFile || cr > 0) {
      maskFile = `mask-${srcSlot.id}.png`;
      await sharp(frameCanvas.toBuffer('image/png')).png().toFile(path.join(tplDir, maskFile));
    }

    let backdropFile: string | undefined;
    if (srcSlot.backdropFile) {
      const srcBdPath = path.join(baseDir, srcSlot.backdropFile);
      if (fs.existsSync(srcBdPath)) {
        backdropFile = `backdrop-${srcSlot.id}.png`;
        fs.copyFileSync(srcBdPath, path.join(tplDir, backdropFile));
      }
    }

    const demoCanvas = createCanvas(srcSlot.width, srcSlot.height);
    const dctx = demoCanvas.getContext('2d');
    dctx.fillStyle = '#52525b';
    dctx.fillRect(0, 0, srcSlot.width, srcSlot.height);

    const baseIdx = psdChildren.length;
    psdChildren.push({
      name: srcSlot.name,
      left: srcSlot.x,
      top: srcSlot.y,
      canvas: frameCanvas as unknown as HTMLCanvasElement,
    });
    const clippedIdx = psdChildren.length;
    psdChildren.push({
      name: `Photo ${i + 1} (Clipped)`,
      left: srcSlot.x,
      top: srcSlot.y,
      clipping: true,
      canvas: demoCanvas as unknown as HTMLCanvasElement,
    });

    slots.push({
      ...srcSlot,
      layerPath: [baseIdx],
      clippedLayerPaths: [[clippedIdx]],
      maskFile,
      backdropFile,
    });
  }

  psdChildren.push({
    name: 'Decor & Borders',
    left: 0,
    top: 0,
    canvas: ovCanvas as unknown as HTMLCanvasElement,
  });

  if (sheet.sheetGrade?.gradientEnabled && sheet.sheetGrade.gradientOpacity > 0) {
    const gradPsdCanvas = createCanvas(workW, workH);
    fillLinearGradientForSheetGrade(gradPsdCanvas.getContext('2d'), workW, workH, sheet.sheetGrade);
    psdChildren.push({
      name: 'Sheet Gradient Color Overlay',
      left: 0,
      top: 0,
      opacity: sheet.sheetGrade.gradientOpacity,
      blendMode:
        sheet.sheetGrade.gradientBlend === 'soft-light'
          ? 'soft light'
          : sheet.sheetGrade.gradientBlend === 'normal'
            ? 'normal'
            : sheet.sheetGrade.gradientBlend,
      canvas: gradPsdCanvas as unknown as HTMLCanvasElement,
    });
  }

  const psdPath = path.join(tplDir, 'source.psd');
  fs.writeFileSync(
    psdPath,
    writePsdBuffer({
      width: workW,
      height: workH,
      channels: 3,
      bitsPerChannel: 8,
      imageResources: {
        resolutionInfo: {
          horizontalResolution: 300,
          horizontalResolutionUnit: 'PPI',
          widthUnit: 'Inches',
          verticalResolution: 300,
          verticalResolutionUnit: 'PPI',
          heightUnit: 'Inches',
        },
      },
      children: psdChildren,
    })
  );

  // 4. Preview PNG (renders design elements + borders + gradient so template card reflects everything saved!)
  const scale = Math.min(720 / workW, 360 / workH, 1);
  const pw = Math.max(1, Math.round(workW * scale));
  const ph = Math.max(1, Math.round(workH * scale));
  const prevCanvas = createCanvas(pw, ph);
  const pctx = prevCanvas.getContext('2d');
  pctx.drawImage(bgCanvas, 0, 0, pw, ph);
  for (const el of savedDesignElements.filter((e) => e.placementLayer === 'below-slots')) {
    if (el.kind === 'psd-layer' && el.imageFile) {
      const ep = path.join(tplDir, el.imageFile);
      if (fs.existsSync(ep)) {
        pctx.save();
        pctx.globalAlpha = el.opacity ?? 1;
        pctx.drawImage(await loadImage(ep), el.x * pw, el.y * ph, el.width * pw, el.height * ph);
        pctx.restore();
      }
    }
  }
  slots.forEach((s, i) => {
    pctx.fillStyle = 'rgba(212, 175, 55, 0.22)';
    pctx.fillRect(s.x * scale, s.y * scale, s.width * scale, s.height * scale);
    pctx.fillStyle = '#fef3c7';
    pctx.font = 'bold 13px sans-serif';
    pctx.textAlign = 'center';
    pctx.textBaseline = 'middle';
    pctx.fillText(`Photo ${i + 1}`, (s.x + s.width / 2) * scale, (s.y + s.height / 2) * scale);
  });
  for (const el of savedDesignElements.filter((e) => e.placementLayer === 'above-slots')) {
    if (el.kind === 'psd-layer' && el.imageFile) {
      const ep = path.join(tplDir, el.imageFile);
      if (fs.existsSync(ep)) {
        pctx.save();
        pctx.globalAlpha = el.opacity ?? 1;
        pctx.drawImage(await loadImage(ep), el.x * pw, el.y * ph, el.width * pw, el.height * ph);
        pctx.restore();
      }
    } else if (el.kind === 'shape') {
      pctx.save();
      pctx.globalAlpha = el.opacity ?? 1;
      pctx.fillStyle = el.fillColor === 'transparent' ? 'rgba(0,0,0,0)' : el.fillColor || '#d97706';
      pctx.fillRect(el.x * pw, el.y * ph, el.width * pw, el.height * ph);
      if (el.strokeWidth) {
        pctx.strokeStyle = el.strokeColor || '#fbbf24';
        pctx.lineWidth = Math.max(1, el.strokeWidth * scale);
        pctx.strokeRect(el.x * pw, el.y * ph, el.width * pw, el.height * ph);
      }
      pctx.restore();
    }
  }
  pctx.drawImage(ovCanvas, 0, 0, pw, ph);
  if (sheet.sheetGrade?.gradientEnabled && sheet.sheetGrade.gradientOpacity > 0) {
    const gradPrev = createCanvas(pw, ph);
    fillLinearGradientForSheetGrade(gradPrev.getContext('2d'), pw, ph, sheet.sheetGrade);
    pctx.save();
    pctx.globalAlpha = Math.max(0, Math.min(1, sheet.sheetGrade.gradientOpacity));
    pctx.globalCompositeOperation =
      sheet.sheetGrade.gradientBlend === 'normal'
        ? 'source-over'
        : sheet.sheetGrade.gradientBlend;
    pctx.drawImage(gradPrev, 0, 0);
    pctx.restore();
  }
  const previewPath = path.join(tplDir, 'preview.png');
  await sharp(prevCanvas.toBuffer('image/png')).png().toFile(previewPath);

  const template: AlbumTemplate = {
    id,
    name: name.trim() || 'Custom Sheet Template',
    source: 'market-psd',
    occasion,
    categoryLabel: 'CUSTOM',
    sizePresetId,
    widthPx: workW,
    heightPx: workH,
    dpi: 300,
    psdFilePath: psdPath,
    previewPath,
    backgroundLayerPath: bgPath,
    overlayLayerPath: overlayPath,
    textLayers: sheet.textOverlays.length > 0 ? sheet.textOverlays : undefined,
    textLayersSynced: 2,
    designElements: savedDesignElements.length > 0 ? savedDesignElements : undefined,
    elementsSynced: savedDesignElements.length > 0 ? 1 : undefined,
    defaultSheetGrade: sheet.sheetGrade ? { ...sheet.sheetGrade } : undefined,
    defaultSlotStyles: Object.keys(defaultSlotStyles).length > 0 ? defaultSlotStyles : undefined,
    slots,
    createdAt: new Date().toISOString(),
  };

  fs.writeFileSync(path.join(tplDir, 'template.json'), JSON.stringify(template, null, 2), 'utf-8');
  return template;
}
