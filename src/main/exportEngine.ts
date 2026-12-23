import fs from 'fs';
import path from 'path';
import { createCanvas, loadImage, Canvas, Image } from '@napi-rs/canvas';
import { readPsd, writePsdBuffer, Layer, Psd } from 'ag-psd';
import sharp from 'sharp';
import { applySpotHealsToImageData } from '../shared/spotHeal';
import {
  buildHeartPolygonPoints,
  resolveEffectiveSlots,
  sheetUsesUnpackedElements,
} from '../shared/sheetLayout';
import {
  AlbumProject,
  AlbumSheet,
  AlbumTemplate,
  DesignElement,
  ExportProgressEvent,
  ExportRequest,
  ExportResultItem,
  PhotoAdjustments,
  PhotoItem,
  SheetColorGrade,
  SlotPlacement,
  TemplateSlot,
} from '../shared/types';
import { createProofingPdf, createZipArchive } from './bundleExport';
import { registerAllCustomFonts } from './fontEngine';
import { initAgPsdCanvas } from './psdEngine';

function applyAdjustmentsToPixels(
  data: Uint8ClampedArray,
  adj: PhotoAdjustments
): void {
  const expGain = Math.max(0.15, 1 + adj.brightness / 100 + (adj.autoColor ? 0.04 : 0));
  const expLift = adj.brightness > 0 ? (adj.brightness / 100) * 14 : 0;
  const effContrast = adj.contrast + (adj.autoColor ? 9 : 0);
  const cFactor = (259 * (effContrast * 2.55 + 255)) / (255 * (259 - effContrast * 2.55));
  const sat = Math.max(0, 1 + adj.saturation / 100 + (adj.autoColor ? 0.06 : 0));
  const warmth = adj.warmth * 0.6;
  const tint = (adj.tint || 0) * 0.45;
  const highlights = (adj.highlights || 0) / 100;
  const shadows = (adj.shadows || 0) / 100;
  const vibrance = (adj.vibrance || 0) / 100 + (adj.autoColor ? 0.06 : 0);

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let bl = data[i + 2];

    // Shadows & Highlights recovery/boost
    if (shadows !== 0 || highlights !== 0) {
      const lumNorm = (0.299 * r + 0.587 * g + 0.114 * bl) / 255;
      const shadowWeight = Math.pow(1 - lumNorm, 2);
      const highWeight = Math.pow(lumNorm, 2);
      const delta = shadows * shadowWeight * 90 + highlights * highWeight * 90;
      r += delta;
      g += delta;
      bl += delta;
    }

    // Multiplicative Exposure / Brightness + gentle lift (matches live Canvas CSS 1:1)
    if (adj.brightness !== 0 || adj.autoColor) {
      r = r * expGain + expLift;
      g = g * expGain + expLift;
      bl = bl * expGain + expLift;
    }

    // Contrast
    r = cFactor * (r - 128) + 128;
    g = cFactor * (g - 128) + 128;
    bl = cFactor * (bl - 128) + 128;

    // Saturation + Vibrance (boosts less-saturated tones without clipping skin)
    const curLum = 0.299 * r + 0.587 * g + 0.114 * bl;
    if (vibrance !== 0) {
      const maxC = Math.max(r, g, bl);
      const minC = Math.min(r, g, bl);
      const amt = vibrance * (1 - Math.min(1, (maxC - minC) / 255));
      r = curLum + (r - curLum) * (1 + amt);
      g = curLum + (g - curLum) * (1 + amt);
      bl = curLum + (bl - curLum) * (1 + amt);
    }
    if (sat !== 1) {
      r = curLum + (r - curLum) * sat;
      g = curLum + (g - curLum) * sat;
      bl = curLum + (bl - curLum) * sat;
    }

    // Warmth & Tint
    if (warmth !== 0) {
      r += warmth;
      bl -= warmth;
    }
    if (tint !== 0) {
      g -= tint;
      r += tint * 0.5;
      bl += tint * 0.5;
    }

    // iPhone Photographic Looks + Pro Wedding LUT Presets
    if (adj.preset === 'iphone-vivid') {
      r *= 1.05;
      g *= 1.05;
      bl *= 1.05;
      const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
      r = 1.12 * (lum + (r - lum) * 1.24 - 128) + 128;
      g = 1.12 * (lum + (g - lum) * 1.24 - 128) + 128;
      bl = 1.12 * (lum + (bl - lum) * 1.24 - 128) + 128;
    } else if (adj.preset === 'iphone-vivid-warm') {
      r = r * 1.07 + 8;
      g = g * 1.04 + 2;
      bl = bl * 0.94 - 6;
      const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
      r = 1.1 * (lum + (r - lum) * 1.2 - 128) + 128;
      g = 1.1 * (lum + (g - lum) * 1.2 - 128) + 128;
      bl = 1.1 * (lum + (bl - lum) * 1.2 - 128) + 128;
    } else if (adj.preset === 'iphone-vivid-cool') {
      r = r * 0.98 - 2;
      g = g * 1.04 + 2;
      bl = bl * 1.1 + 10;
      const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
      r = 1.12 * (lum + (r - lum) * 1.18 - 128) + 128;
      g = 1.12 * (lum + (g - lum) * 1.18 - 128) + 128;
      bl = 1.12 * (lum + (bl - lum) * 1.18 - 128) + 128;
    } else if (adj.preset === 'iphone-dramatic') {
      const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
      r = 1.26 * ((lum + (r - lum) * 0.86) * 0.95 - 128) + 128;
      g = 1.26 * ((lum + (g - lum) * 0.86) * 0.95 - 128) + 128;
      bl = 1.26 * ((lum + (bl - lum) * 0.86) * 0.95 - 128) + 128;
    } else if (adj.preset === 'iphone-dramatic-warm') {
      const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
      r = 1.24 * ((lum + (r - lum) * 0.88) * 0.98 + 8 - 128) + 128;
      g = 1.24 * ((lum + (g - lum) * 0.88) * 0.96 + 2 - 128) + 128;
      bl = 1.24 * ((lum + (bl - lum) * 0.88) * 0.88 - 8 - 128) + 128;
    } else if (adj.preset === 'iphone-silvertone') {
      const gray = 1.2 * (0.299 * r + 0.587 * g + 0.114 * bl * 1.04 - 128) + 132;
      r = gray;
      g = gray;
      bl = gray;
    } else if (adj.preset === 'iphone-noir') {
      const gray = 1.42 * ((0.299 * r + 0.587 * g + 0.114 * bl) * 0.9 - 128) + 124;
      r = gray;
      g = gray;
      bl = gray;
    } else if (adj.preset === 'bw') {
      const gray = 0.299 * r + 0.587 * g + 0.114 * bl;
      r = gray;
      g = gray;
      bl = gray;
    } else if (adj.preset === 'sepia') {
      const tr = 0.393 * r + 0.769 * g + 0.189 * bl;
      const tg = 0.349 * r + 0.686 * g + 0.168 * bl;
      const tb = 0.272 * r + 0.534 * g + 0.131 * bl;
      r = tr;
      g = tg;
      bl = tb;
    } else if (adj.preset === 'warm' || adj.preset === 'royal-warm') {
      r += 16;
      g += 6;
      bl -= 14;
    } else if (adj.preset === 'cinematic-gold') {
      r = r * 1.06 + 8;
      g = g * 1.02 + 2;
      bl = bl * 0.92 - 6;
    } else if (adj.preset === 'pastel-airy') {
      r = r * 0.92 + 24;
      g = g * 0.93 + 22;
      bl = bl * 0.95 + 24;
    } else if (adj.preset === 'moody') {
      const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
      r = lum + (r - lum) * 0.82;
      g = lum + (g - lum) * 0.82;
      bl = lum + (bl - lum) * 0.88;
      r = 1.15 * (r - 128) + 122;
      g = 1.15 * (g - 128) + 122;
      bl = 1.15 * (bl - 128) + 124;
    } else if (adj.preset === 'matte-film') {
      r = r * 0.88 + 18;
      g = g * 0.88 + 17;
      bl = bl * 0.86 + 20;
    } else if (adj.preset === 'vivid') {
      const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
      r = lum + (r - lum) * 1.25;
      g = lum + (g - lum) * 1.25;
      bl = lum + (bl - lum) * 1.25;
    }

    data[i] = Math.max(0, Math.min(255, r));
    data[i + 1] = Math.max(0, Math.min(255, g));
    data[i + 2] = Math.max(0, Math.min(255, bl));
  }
}

function drawVignetteOnCanvas(ctx: ReturnType<Canvas['getContext']>, w: number, h: number, vignettePct: number): void {
  if (vignettePct <= 0) return;
  const vigAlpha = Math.min(0.85, (vignettePct / 100) * 0.78);
  const rad = Math.max(w, h) * 0.72;
  const grad = ctx.createRadialGradient(w / 2, h / 2, rad * 0.35, w / 2, h / 2, rad);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, `rgba(0,0,0,${vigAlpha.toFixed(2)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

function hasNonDefaultAdjustments(adj: PhotoAdjustments): boolean {
  return (
    adj.brightness !== 0 ||
    adj.contrast !== 0 ||
    adj.saturation !== 0 ||
    adj.warmth !== 0 ||
    (adj.highlights || 0) !== 0 ||
    (adj.shadows || 0) !== 0 ||
    (adj.vibrance || 0) !== 0 ||
    (adj.tint || 0) !== 0 ||
    (adj.sharpness || 0) > 0 ||
    (adj.vignette || 0) > 0 ||
    adj.preset !== 'none' ||
    (adj.skinSmooth && adj.skinSmooth !== 'none') ||
    !!adj.autoColor
  );
}

function applySkinSmoothBlend(
  sharpData: Uint8ClampedArray,
  blurredData: Uint8ClampedArray,
  strength: number
): void {
  for (let i = 0; i < sharpData.length; i += 4) {
    const r = sharpData[i];
    const g = sharpData[i + 1];
    const b = sharpData[i + 2];
    // Natural skin hue heuristic (covers wide range of skin tones)
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const isSkin =
      r > 75 &&
      g > 35 &&
      b > 20 &&
      r > g &&
      r > b &&
      maxC - minC > 15 &&
      Math.abs(r - g) > 12;

    if (isSkin) {
      // Preserve fine edges (eyes/eyebrows/lashes) by reducing blend if pixel differs sharply
      const diff =
        (Math.abs(r - blurredData[i]) +
          Math.abs(g - blurredData[i + 1]) +
          Math.abs(b - blurredData[i + 2])) /
        3;
      const edgeFade = Math.max(0, 1 - diff / 38);
      const alpha = strength * edgeFade;
      sharpData[i] = Math.round(r * (1 - alpha) + blurredData[i] * alpha);
      sharpData[i + 1] = Math.round(g * (1 - alpha) + blurredData[i + 1] * alpha);
      sharpData[i + 2] = Math.round(b * (1 - alpha) + blurredData[i + 2] * alpha);
    }
  }
}

/**
 * Loads an original camera photo with EXIF auto-rotation, optional autoColor/sharpen,
 * and high-res pixel spot/pimple healing when placement.spotHeals is populated.
 */
async function loadOrientedPhotoSource(
  filePath: string,
  placement: SlotPlacement
): Promise<Image | Canvas> {
  let pipeline = sharp(filePath, { failOn: 'none' }).rotate();
  if (placement.adjustments.autoColor) {
    pipeline = pipeline.normalise();
  }
  if ((placement.adjustments.sharpness || 0) > 0) {
    const sigma = 0.6 + ((placement.adjustments.sharpness || 0) / 100) * 2.2;
    pipeline = pipeline.sharpen({ sigma });
  }
  const orientedBuf = await pipeline.png({ compressionLevel: 1 }).toBuffer();
  const img = await loadImage(orientedBuf);

  if (placement.spotHeals && placement.spotHeals.length > 0) {
    const healCanvas = createCanvas(img.width, img.height);
    const hctx = healCanvas.getContext('2d');
    hctx.drawImage(img, 0, 0);
    const imgData = hctx.getImageData(0, 0, img.width, img.height);
    applySpotHealsToImageData(imgData.data, img.width, img.height, placement.spotHeals);
    hctx.putImageData(imgData, 0, 0);
    return healCanvas;
  }
  return img;
}

/**
 * Renders a placed user photo fitted & cropped into exact slot dimensions (targetW x targetH).
 * Optionally applies an alpha mask PNG when rendering flattened JPEG.
 */
async function renderPlacedPhotoCanvas(
  photo: PhotoItem,
  targetW: number,
  targetH: number,
  placement: SlotPlacement,
  maskPath?: string
): Promise<Canvas> {
  const w = Math.max(1, Math.round(targetW));
  const h = Math.max(1, Math.round(targetH));

  const img = await loadOrientedPhotoSource(photo.filePath, placement);

  const slotCanvas = createCanvas(w, h);
  const ctx = slotCanvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Cover-fit base scale
  const coverScale = Math.max(w / img.width, h / img.height);
  const finalScale = coverScale * Math.max(0.15, placement.zoom);
  const drawW = img.width * finalScale;
  const drawH = img.height * finalScale;

  // Pan offsets normalized (-1..1) relative to overflow or slot size
  const offsetX = (placement.panX || 0) * (w * 0.5);
  const offsetY = (placement.panY || 0) * (h * 0.5);

  ctx.save();
  ctx.translate(w / 2 + offsetX, h / 2 + offsetY);
  if (placement.rotation) {
    ctx.rotate((placement.rotation * Math.PI) / 180);
  }
  if (placement.flipH || placement.flipV) {
    ctx.scale(placement.flipH ? -1 : 1, placement.flipV ? -1 : 1);
  }
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  if (hasNonDefaultAdjustments(placement.adjustments)) {
    const smoothLevel = placement.adjustments.skinSmooth || 'none';
    if (smoothLevel !== 'none') {
      const sigma = smoothLevel === 'heavy' ? 6 : smoothLevel === 'medium' ? 4 : 2.5;
      const strength = smoothLevel === 'heavy' ? 0.68 : smoothLevel === 'medium' ? 0.45 : 0.25;
      const blurredBuf = await sharp(slotCanvas.toBuffer('image/png')).blur(sigma).png().toBuffer();
      const blurredImg = await loadImage(blurredBuf);
      const bCanvas = createCanvas(w, h);
      bCanvas.getContext('2d').drawImage(blurredImg, 0, 0, w, h);
      const sharpImgData = ctx.getImageData(0, 0, w, h);
      const blurImgData = bCanvas.getContext('2d').getImageData(0, 0, w, h);
      applySkinSmoothBlend(sharpImgData.data, blurImgData.data, strength);
      ctx.putImageData(sharpImgData, 0, 0);
    }

    const imgData = ctx.getImageData(0, 0, w, h);
    applyAdjustmentsToPixels(imgData.data, placement.adjustments);
    ctx.putImageData(imgData, 0, 0);

    drawVignetteOnCanvas(ctx, w, h, placement.adjustments.vignette || 0);
  }

  // Optional corner radius clip (when user adds rounded corners in EasyAlbum)
  if ((placement.cornerRadius || 0) > 0) {
    const r = Math.min(w / 2, h / 2, placement.cornerRadius || 0);
    const rCanvas = createCanvas(w, h);
    const rctx = rCanvas.getContext('2d');
    rctx.beginPath();
    rctx.roundRect(0, 0, w, h, r);
    rctx.clip();
    rctx.drawImage(slotCanvas, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(rCanvas, 0, 0);
  }

  if (maskPath && fs.existsSync(maskPath)) {
    const maskImg = await loadImage(maskPath);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(maskImg, 0, 0, w, h);
    ctx.restore();
  }

  return slotCanvas;
}

async function drawTextOverlaysOnCanvas(
  canvas: Canvas,
  sheet: AlbumSheet,
  targetW: number,
  targetH: number,
  tplDir?: string,
  skipUneditedPsdText = false
): Promise<void> {
  if (!sheet.textOverlays || sheet.textOverlays.length === 0) return;
  registerAllCustomFonts();
  const ctx = canvas.getContext('2d');
  const scaleFactor = targetH / 3600; // Reference 12in @ 300DPI = 3600px

  for (const t of sheet.textOverlays) {
    if (t.coverBgColor) {
      const cw = Math.max(1, Math.round((t.boxWidth || 0.28) * targetW));
      const ch = Math.max(1, Math.round((t.boxHeight || 0.08) * targetH));
      const cx = Math.round(t.x * targetW - cw / 2);
      const cy = Math.round(t.y * targetH - ch / 2);
      ctx.save();
      ctx.fillStyle = t.coverBgColor;
      ctx.fillRect(cx, cy, cw, ch);
      ctx.restore();
    }

    if (!t.edited && t.imageFile && tplDir) {
      if (skipUneditedPsdText) continue;
      const imgPath = path.join(tplDir, t.imageFile);
      if (fs.existsSync(imgPath)) {
        const img = await loadImage(imgPath);
        const bx = Math.round((t.boxX ?? Math.max(0, t.x - (t.boxWidth || 0.3) / 2)) * targetW);
        const by = Math.round((t.boxY ?? Math.max(0, t.y - (t.boxHeight || 0.1) / 2)) * targetH);
        const bw = Math.max(1, Math.round((t.boxWidth || img.width / Math.max(1, targetW)) * targetW));
        const bh = Math.max(1, Math.round((t.boxHeight || img.height / Math.max(1, targetH)) * targetH));
        ctx.drawImage(img, bx, by, bw, bh);
        continue;
      }
    }

    ctx.save();
    const size = Math.max(8, Math.round(t.fontSize * scaleFactor));
    const weight = t.bold ? 'bold ' : '';
    const style = t.italic ? 'italic ' : '';
    ctx.font = `${style}${weight}${size}px "${t.fontFamily}", Georgia, serif`;
    ctx.fillStyle = t.color || '#ffffff';
    ctx.textAlign = t.align || 'center';
    ctx.textBaseline = 'middle';

    const maxWidth = (t.boxWidth ? Math.max(0.15, t.boxWidth) : 0.85) * targetW;
    const paragraphs = (t.text || '').split(/\r?\n/);
    const lines: string[] = [];
    for (const para of paragraphs) {
      if (!para.trim()) {
        lines.push('');
        continue;
      }
      const words = para.split(/\s+/);
      let line = '';
      for (const word of words) {
        const testLine = line ? `${line} ${word}` : word;
        if (ctx.measureText(testLine).width > maxWidth && line) {
          lines.push(line);
          line = word;
        } else {
          line = testLine;
        }
      }
      if (line) lines.push(line);
    }

    const lineHeight = size * 1.32;
    const centerX = Math.round(t.x * targetW);
    const drawX =
      t.align === 'left'
        ? Math.round((t.boxX ?? t.x - (t.boxWidth || 0.4) / 2) * targetW)
        : t.align === 'right'
        ? Math.round(((t.boxX ?? t.x - (t.boxWidth || 0.4) / 2) + (t.boxWidth || 0.4)) * targetW)
        : centerX;
    const totalH = lines.length * lineHeight;
    let curY = Math.round(t.y * targetH - totalH / 2 + lineHeight / 2);
    for (const line of lines) {
      ctx.fillText(line, drawX, curY);
      curY += lineHeight;
    }
    ctx.restore();
  }
}

function scaleCanvas(src: Canvas, newW: number, newH: number): Canvas {
  const out = createCanvas(Math.max(1, newW), Math.max(1, newH));
  const octx = out.getContext('2d');
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(src, 0, 0, newW, newH);
  return out;
}

/**
 * Renders the full uncropped photo layer for PSD export so the designer can freely
 * nudge/reframe the photo inside Photoshop's clipping mask without losing edge pixels!
 */
async function renderFullBleedPsdPhotoLayer(
  photo: PhotoItem,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  placement: SlotPlacement
): Promise<{ canvas: Canvas; left: number; top: number }> {
  const img = await loadOrientedPhotoSource(photo.filePath, placement);

  const coverScale = Math.max(sw / img.width, sh / img.height);
  const finalScale = coverScale * Math.max(0.15, placement.zoom);
  const drawW = Math.max(1, Math.round(img.width * finalScale));
  const drawH = Math.max(1, Math.round(img.height * finalScale));

  const rad = ((placement.rotation || 0) * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const boxW = Math.max(1, Math.ceil(drawW * cos + drawH * sin));
  const boxH = Math.max(1, Math.ceil(drawW * sin + drawH * cos));

  const layerCanvas = createCanvas(boxW, boxH);
  const ctx = layerCanvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.save();
  ctx.translate(boxW / 2, boxH / 2);
  if (placement.rotation) {
    ctx.rotate(rad);
  }
  if (placement.flipH || placement.flipV) {
    ctx.scale(placement.flipH ? -1 : 1, placement.flipV ? -1 : 1);
  }
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  if (hasNonDefaultAdjustments(placement.adjustments)) {
    const smoothLevel = placement.adjustments.skinSmooth || 'none';
    if (smoothLevel !== 'none') {
      const sigma = smoothLevel === 'heavy' ? 6 : smoothLevel === 'medium' ? 4 : 2.5;
      const strength = smoothLevel === 'heavy' ? 0.68 : smoothLevel === 'medium' ? 0.45 : 0.25;
      const blurredBuf = await sharp(layerCanvas.toBuffer('image/png')).blur(sigma).png().toBuffer();
      const blurredImg = await loadImage(blurredBuf);
      const bCanvas = createCanvas(boxW, boxH);
      bCanvas.getContext('2d').drawImage(blurredImg, 0, 0, boxW, boxH);
      const sharpImgData = ctx.getImageData(0, 0, boxW, boxH);
      const blurImgData = bCanvas.getContext('2d').getImageData(0, 0, boxW, boxH);
      applySkinSmoothBlend(sharpImgData.data, blurImgData.data, strength);
      ctx.putImageData(sharpImgData, 0, 0);
    }

    const imgData = ctx.getImageData(0, 0, boxW, boxH);
    applyAdjustmentsToPixels(imgData.data, placement.adjustments);
    ctx.putImageData(imgData, 0, 0);
    drawVignetteOnCanvas(ctx, boxW, boxH, placement.adjustments.vignette || 0);
  }

  const offsetX = (placement.panX || 0) * (sw * 0.5);
  const offsetY = (placement.panY || 0) * (sh * 0.5);
  const left = Math.round(sx + (sw - boxW) / 2 + offsetX);
  const top = Math.round(sy + (sh - boxH) / 2 + offsetY);

  return { canvas: layerCanvas, left, top };
}

function buildSheetGradientCanvas(
  width: number,
  height: number,
  sg: SheetColorGrade
): Canvas {
  const c = createCanvas(width, height);
  const gctx = c.getContext('2d');
  const rad = ((sg.gradientAngle - 90) * Math.PI) / 180;
  const cx = width / 2;
  const cy = height / 2;
  const halfLen = (Math.abs(width * Math.cos(rad)) + Math.abs(height * Math.sin(rad))) / 2;
  const dx = Math.cos(rad) * halfLen;
  const dy = Math.sin(rad) * halfLen;
  const grad = gctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  grad.addColorStop(0, sg.gradientColorA || '#f59e0b');
  grad.addColorStop(1, sg.gradientColorB || '#831843');
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, width, height);
  return c;
}

function applySheetColorGradeToCanvas(
  canvas: Canvas,
  sg?: SheetColorGrade
): void {
  if (!sg) return;
  const hasTone =
    (sg.brightness || 0) !== 0 ||
    (sg.contrast || 0) !== 0 ||
    (sg.saturation || 0) !== 0 ||
    (sg.warmth || 0) !== 0;

  const ctx = canvas.getContext('2d');
  if (hasTone) {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    applyAdjustmentsToPixels(imgData.data, {
      brightness: sg.brightness || 0,
      contrast: sg.contrast || 0,
      saturation: sg.saturation || 0,
      warmth: sg.warmth || 0,
      preset: 'none',
    });
    ctx.putImageData(imgData, 0, 0);
  }

  if (sg.gradientEnabled && sg.gradientOpacity > 0) {
    const gradCanvas = buildSheetGradientCanvas(canvas.width, canvas.height, sg);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, sg.gradientOpacity));
    ctx.globalCompositeOperation =
      sg.gradientBlend === 'normal' ? 'source-over' : sg.gradientBlend;
    ctx.drawImage(gradCanvas, 0, 0);
    ctx.restore();
  }
}

function appendSheetGradientPsdLayer(
  children: Layer[],
  sg: SheetColorGrade | undefined,
  width: number,
  height: number
): void {
  if (!sg) return;
  const hasTone =
    (sg.brightness || 0) !== 0 ||
    (sg.contrast || 0) !== 0 ||
    (sg.saturation || 0) !== 0 ||
    (sg.warmth || 0) !== 0;
  if (hasTone) {
    const applyToneToTree = (layers: Layer[]) => {
      for (const l of layers) {
        if (l.children) applyToneToTree(l.children);
        if (l.canvas && l.canvas.width > 0 && l.canvas.height > 0) {
          const c = l.canvas as unknown as Canvas;
          const lctx = c.getContext('2d');
          const d = lctx.getImageData(0, 0, c.width, c.height);
          applyAdjustmentsToPixels(d.data, {
            brightness: sg.brightness || 0,
            contrast: sg.contrast || 0,
            saturation: sg.saturation || 0,
            warmth: sg.warmth || 0,
            preset: 'none',
          });
          lctx.putImageData(d, 0, 0);
        }
      }
    };
    applyToneToTree(children);
  }
  if (!sg.gradientEnabled || sg.gradientOpacity <= 0) return;
  const blendMode: Layer['blendMode'] =
    sg.gradientBlend === 'soft-light'
      ? 'soft light'
      : sg.gradientBlend === 'normal'
      ? 'normal'
      : sg.gradientBlend;
  children.push({
    name: 'Sheet Gradient Color Overlay',
    left: 0,
    top: 0,
    opacity: sg.gradientOpacity,
    blendMode,
    canvas: buildSheetGradientCanvas(width, height, sg) as unknown as HTMLCanvasElement,
  });
}

function resolveExportDimensions(
  template: AlbumTemplate,
  project: AlbumProject,
  exportDpi: number
): { targetW: number; targetH: number } {
  const projW = Math.round(project.sizePreset.widthIn * exportDpi);
  const projH = Math.round(project.sizePreset.heightIn * exportDpi);
  // Keep Market PSD's native dimensions/orientation whenever it doesn't match the project aspect ratio (e.g. Instagram 1080x1350 portrait PSD)
  if (template.source === 'market-psd' && template.widthPx > 0 && template.heightPx > 0) {
    const tplRatio = template.widthPx / template.heightPx;
    const projRatio = projW / Math.max(1, projH);
    if (Math.abs(tplRatio - projRatio) / Math.max(0.01, tplRatio) > 0.15) {
      return { targetW: template.widthPx, targetH: template.heightPx };
    }
  }
  return { targetW: projW, targetH: projH };
}

/**
 * Exports a single sheet to a high-resolution print-ready JPEG (e.g. 10800x3600 @ 300 DPI).
 */
export async function exportSheetToJpeg(
  sheet: AlbumSheet,
  template: AlbumTemplate,
  project: AlbumProject,
  outputPath: string,
  exportDpi: number,
  jpegQuality: number
): Promise<string> {
  const { targetW, targetH } = resolveExportDimensions(template, project, exportDpi);
  const scaleX = targetW / template.widthPx;
  const scaleY = targetH / template.heightPx;

  const canvas = createCanvas(targetW, targetH);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, targetW, targetH);

  // 1. Background layer (skip flat baked bg when sheet uses unpacked editable PSD components)
  const tplDir = path.dirname(template.psdFilePath);
  const unpackedActive = sheetUsesUnpackedElements(sheet, template);
  if (!unpackedActive && template.backgroundLayerPath && fs.existsSync(template.backgroundLayerPath)) {
    const bgImg = await loadImage(template.backgroundLayerPath);
    ctx.drawImage(bgImg, 0, 0, targetW, targetH);
  }
  if (sheet.customBgColor) {
    ctx.save();
    ctx.globalAlpha = typeof sheet.customBgOpacity === 'number' ? sheet.customBgOpacity : 0.85;
    ctx.fillStyle = sheet.customBgColor;
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.restore();
  }

  const refScale = targetH / 3600;
  const allElements = sheet.elements || [];
  const belowElements = allElements
    .filter((el) => !el.hidden && el.placementLayer === 'below-slots')
    .sort((a, b) => a.zOrder - b.zOrder);
  const aboveElements = allElements
    .filter((el) => !el.hidden && el.placementLayer === 'above-slots')
    .sort((a, b) => a.zOrder - b.zOrder);

  await drawDesignElementsOnCtx(ctx, belowElements, targetW, targetH, tplDir, refScale);

  // 2. Placed photo slots (honoring per-sheet moves/resizes/rotations + extra Canva frames)
  const photoMap = new Map(project.photos.map((p) => [p.id, p]));
  const effectiveSlots = resolveEffectiveSlots(sheet, template);

  for (const slot of effectiveSlots) {
    if (slot.backdropFile) {
      const backdropPath = path.join(tplDir, slot.backdropFile);
      if (fs.existsSync(backdropPath)) {
        const bdImg = await loadImage(backdropPath);
        ctx.drawImage(
          bdImg,
          Math.round(slot.offsetX * scaleX),
          Math.round(slot.offsetY * scaleY),
          targetW,
          targetH
        );
      }
    }

    const sx = Math.round(slot.x * scaleX);
    const sy = Math.round(slot.y * scaleY);
    const sw = Math.round(slot.width * scaleX);
    const sh = Math.round(slot.height * scaleY);

    const placement = sheet.placements[slot.id];
    const photo = placement?.photoId ? photoMap.get(placement.photoId) : undefined;
    const maskPath = slot.maskFile ? path.join(tplDir, slot.maskFile) : undefined;
    const scaledCorner = placement?.cornerRadius ? Math.round(placement.cornerRadius * refScale) : 0;

    ctx.save();
    if (slot.rotation) {
      const cx = sx + sw / 2;
      const cy = sy + sh / 2;
      ctx.translate(cx, cy);
      ctx.rotate((slot.rotation * Math.PI) / 180);
      ctx.translate(-cx, -cy);
    }
    if (placement && typeof placement.opacity === 'number') {
      ctx.globalAlpha = Math.max(0.1, Math.min(1, placement.opacity));
    }
    if (placement && (placement.shadowBlur || 0) > 0) {
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = Math.round((placement.shadowBlur || 0) * refScale);
      ctx.shadowOffsetY = Math.round(6 * refScale);
    }

    if (photo && fs.existsSync(photo.filePath)) {
      const slotPhotoCanvas = await renderPlacedPhotoCanvas(
        photo,
        sw,
        sh,
        { ...placement, cornerRadius: scaledCorner },
        maskPath
      );
      ctx.drawImage(slotPhotoCanvas, sx, sy, sw, sh);
    } else if (maskPath && fs.existsSync(maskPath)) {
      const maskImg = await loadImage(maskPath);
      ctx.drawImage(maskImg, sx, sy, sw, sh);
    } else {
      ctx.fillStyle = '#3f3f46';
      ctx.fillRect(sx, sy, sw, sh);
    }
    ctx.restore();

    // Per-slot custom border stroke
    if (placement && (placement.borderWidth || 0) > 0) {
      const bw = Math.max(1, Math.round((placement.borderWidth || 0) * refScale));
      ctx.save();
      if (slot.rotation) {
        const cx = sx + sw / 2;
        const cy = sy + sh / 2;
        ctx.translate(cx, cy);
        ctx.rotate((slot.rotation * Math.PI) / 180);
        ctx.translate(-cx, -cy);
      }
      ctx.strokeStyle = placement.borderColor || '#ffffff';
      ctx.lineWidth = bw;
      if (scaledCorner > 0) {
        ctx.beginPath();
        ctx.roundRect(sx, sy, sw, sh, Math.min(sw / 2, sh / 2, scaledCorner));
        ctx.stroke();
      } else {
        ctx.strokeRect(sx, sy, sw, sh);
      }
      ctx.restore();
    }
  }

  // 3. Unpacked above-slot elements & custom Canva shapes (or fallback flat overlay PNG)
  await drawDesignElementsOnCtx(ctx, aboveElements, targetW, targetH, tplDir, refScale);
  if (!unpackedActive && template.overlayLayerPath && fs.existsSync(template.overlayLayerPath)) {
    const ovImg = await loadImage(template.overlayLayerPath);
    ctx.drawImage(ovImg, 0, 0, targetW, targetH);
  }

  // 4. Custom & PSD Text Overlays
  await drawTextOverlaysOnCanvas(canvas, sheet, targetW, targetH, tplDir);

  // 4b. Whole-Sheet Gradient & Color Contrast Grade
  applySheetColorGradeToCanvas(canvas, sheet.sheetGrade);

  // 5. Write high-res print JPEG with DPI metadata directly from raw canvas RGBA buffer (low RAM!)
  await sharp(canvas.data(), {
    raw: { width: targetW, height: targetH, channels: 4 },
  })
    .withMetadata({ density: exportDpi })
    .jpeg({ quality: Math.max(70, Math.min(100, jpegQuality)), chromaSubsampling: '4:4:4' })
    .toFile(outputPath);

  return outputPath;
}

/**
 * Renders unpacked PSD artwork components and Canva-style vector shapes onto a target canvas context.
 */
async function drawDesignElementsOnCtx(
  ctx: ReturnType<Canvas['getContext']>,
  elements: DesignElement[],
  targetW: number,
  targetH: number,
  tplDir: string,
  refScale: number
): Promise<void> {
  for (const el of elements) {
    if (el.hidden) continue;
    const ex = Math.round(el.x * targetW);
    const ey = Math.round(el.y * targetH);
    const ew = Math.max(2, Math.round(el.width * targetW));
    const eh = Math.max(2, Math.round(el.height * targetH));

    ctx.save();
    ctx.globalAlpha = Math.max(0.02, Math.min(1, el.opacity ?? 1));
    ctx.globalCompositeOperation = (el.blendMode || 'normal') as GlobalCompositeOperation;
    if ((el.shadowBlur || 0) > 0) {
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = Math.round((el.shadowBlur || 0) * refScale);
      ctx.shadowOffsetY = Math.round(4 * refScale);
    }

    const cx = ex + ew / 2;
    const cy = ey + eh / 2;
    if (el.rotation || el.flipH || el.flipV) {
      ctx.translate(cx, cy);
      if (el.rotation) ctx.rotate((el.rotation * Math.PI) / 180);
      ctx.scale(el.flipH ? -1 : 1, el.flipV ? -1 : 1);
      ctx.translate(-cx, -cy);
    }

    if (el.kind === 'psd-layer' && el.imageFile) {
      const imgPath = path.join(tplDir, el.imageFile);
      if (fs.existsSync(imgPath)) {
        const img = await loadImage(imgPath);
        ctx.drawImage(img, ex, ey, ew, eh);
      }
    } else if (el.kind === 'shape') {
      const st = el.shapeType || 'rounded-rect';
      const fillPrimary = el.fillColor || '#d97706';
      let fillStyle: string | CanvasGradient = fillPrimary;
      if (el.fillGradientEnd) {
        const rad = (((el.gradientAngle ?? 135) - 90) * Math.PI) / 180;
        const r = Math.max(ew, eh) / 2;
        const g = ctx.createLinearGradient(
          cx - Math.cos(rad) * r,
          cy - Math.sin(rad) * r,
          cx + Math.cos(rad) * r,
          cy + Math.sin(rad) * r
        );
        g.addColorStop(0, fillPrimary);
        g.addColorStop(1, el.fillGradientEnd);
        fillStyle = g;
      }

      const drawPath = () => {
        ctx.beginPath();
        if (st === 'circle') {
          ctx.ellipse(cx, cy, ew / 2, eh / 2, 0, 0, Math.PI * 2);
        } else if (st === 'diamond') {
          ctx.moveTo(cx, ey);
          ctx.lineTo(ex + ew, cy);
          ctx.lineTo(cx, ey + eh);
          ctx.lineTo(ex, cy);
          ctx.closePath();
        } else if (st === 'heart') {
          const pts = buildHeartPolygonPoints(ew, eh);
          pts.forEach(([px, py], i) => {
            if (i === 0) ctx.moveTo(ex + px, ey + py);
            else ctx.lineTo(ex + px, ey + py);
          });
          ctx.closePath();
        } else if (st === 'rounded-rect' || st === 'gold-frame') {
          const rad = Math.min(ew / 2, eh / 2, Math.max(0, (el.cornerRadius ?? 28) * refScale));
          ctx.roundRect(ex, ey, ew, eh, rad);
        } else {
          ctx.rect(ex, ey, ew, eh);
        }
      };

      if (st === 'line') {
        ctx.fillStyle = fillStyle;
        ctx.fillRect(ex, cy - Math.max(1, (el.strokeWidth || 6) * refScale) / 2, ew, Math.max(2, (el.strokeWidth || 6) * refScale));
      } else {
        drawPath();
        if (st !== 'gold-frame' && el.fillColor !== 'transparent') {
          ctx.fillStyle = fillStyle;
          ctx.fill();
        }
        const sw = el.strokeWidth ?? (st === 'gold-frame' ? 8 : 0);
        if (sw > 0) {
          ctx.strokeStyle = el.strokeColor || '#fbbf24';
          ctx.lineWidth = Math.max(1, Math.round(sw * refScale));
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }
}

/**
 * Helper to draw per-slot custom borders (borderWidth + borderColor + cornerRadius) onto a canvas.
 */
function drawCustomFrameBorders(
  ctx: ReturnType<Canvas['getContext']>,
  sheet: AlbumSheet,
  template: AlbumTemplate,
  scaleX: number,
  scaleY: number,
  refScale: number
): boolean {
  let drewAny = false;
  for (const slot of resolveEffectiveSlots(sheet, template)) {
    const placement = sheet.placements[slot.id];
    if (!placement || (placement.borderWidth || 0) <= 0) continue;
    const sx = Math.round(slot.x * scaleX);
    const sy = Math.round(slot.y * scaleY);
    const sw = Math.round(slot.width * scaleX);
    const sh = Math.round(slot.height * scaleY);
    const scaledCorner = placement.cornerRadius ? Math.round(placement.cornerRadius * refScale) : 0;
    const bw = Math.max(1, Math.round((placement.borderWidth || 0) * refScale));

    ctx.save();
    if (slot.rotation) {
      const cx = sx + sw / 2;
      const cy = sy + sh / 2;
      ctx.translate(cx, cy);
      ctx.rotate((slot.rotation * Math.PI) / 180);
      ctx.translate(-cx, -cy);
    }
    ctx.strokeStyle = placement.borderColor || '#ffffff';
    ctx.lineWidth = bw;
    if (scaledCorner > 0) {
      ctx.beginPath();
      ctx.roundRect(sx, sy, sw, sh, Math.min(sw / 2, sh / 2, scaledCorner));
      ctx.stroke();
    } else {
      ctx.strokeRect(sx, sy, sw, sh);
    }
    ctx.restore();
    drewAny = true;
  }
  return drewAny;
}

/**
 * Helper to apply rounded-corner alpha clip to a slot base canvas so Photoshop clipping masks
 * match the sheet's cornerRadius setting.
 */
function applyCornerRadiusToBaseCanvas(src: Canvas, cornerPx: number): Canvas {
  if (cornerPx <= 0) return src;
  const out = createCanvas(src.width, src.height);
  const ctx = out.getContext('2d');
  const r = Math.min(src.width / 2, src.height / 2, cornerPx);
  ctx.beginPath();
  ctx.roundRect(0, 0, src.width, src.height, r);
  ctx.clip();
  ctx.drawImage(src, 0, 0);
  return out;
}

/**
 * Exports a Photoshop-aligned layered .PSD file:
 * - Preserves original template layers & structure (including market PSD layers!)
 * - Replaces template demo clipped photos with user's high-res photos as native Clipping Masks (clipping: true)
 * - Scales cleanly to target print dimensions & sets 300 DPI resolutionInfo
 */
export async function exportSheetToPsd(
  sheet: AlbumSheet,
  template: AlbumTemplate,
  project: AlbumProject,
  outputPath: string,
  exportDpi: number
): Promise<string> {
  initAgPsdCanvas();
  const { targetW, targetH } = resolveExportDimensions(template, project, exportDpi);
  const scaleX = targetW / template.widthPx;
  const scaleY = targetH / template.heightPx;
  const needsScale = Math.abs(scaleX - 1) > 0.002 || Math.abs(scaleY - 1) > 0.002;

  const photoMap = new Map(project.photos.map((p) => [p.id, p]));

  if (fs.existsSync(template.psdFilePath)) {
    const psdBuf = fs.readFileSync(template.psdFilePath);
    const psd = readPsd(psdBuf, {
      skipCompositeImageData: true,
      skipLayerImageData: false,
      skipThumbnail: true,
      throwForMissingFeatures: false,
    });

    // Helper to scale all layers in PSD if target print resolution differs from template PSD resolution
    const scaleLayerTree = (children: Layer[] | undefined) => {
      if (!children) return;
      for (const layer of children) {
        if (typeof layer.left === 'number') layer.left = Math.round(layer.left * scaleX);
        if (typeof layer.top === 'number') layer.top = Math.round(layer.top * scaleY);
        if (typeof layer.right === 'number') layer.right = Math.round(layer.right * scaleX);
        if (typeof layer.bottom === 'number') layer.bottom = Math.round(layer.bottom * scaleY);
        if (layer.canvas && layer.canvas.width > 0 && layer.canvas.height > 0) {
          const nw = Math.max(1, Math.round(layer.canvas.width * scaleX));
          const nh = Math.max(1, Math.round(layer.canvas.height * scaleY));
          layer.canvas = scaleCanvas(
            layer.canvas as unknown as Canvas,
            nw,
            nh
          ) as unknown as HTMLCanvasElement;
        }
        if (layer.children) {
          scaleLayerTree(layer.children);
        }
      }
    };

    if (needsScale) {
      scaleLayerTree(psd.children);
    }

    // Build lookup for demo clipped layers, hidden layers/slots, per-sheet slotOverrides, & edited PSD artwork elements
    const demoClippedKeys = new Set<string>();
    const hiddenLayerKeys = new Set<string>(
      (template.hiddenLayerIds || []).map((id) => id.replace(/^L-/, ''))
    );
    const slotOverrideMap = sheet.slotOverrides || {};
    const hiddenSlotKeys = new Set<string>();
    const slotByBaseKey = new Map<string, TemplateSlot>();
    for (const slot of template.slots) {
      const ov = slotOverrideMap[slot.id];
      if (ov?.hidden && slot.layerPath && slot.layerPath.length > 0) {
        hiddenSlotKeys.add(slot.layerPath.join('.'));
        for (const cp of slot.clippedLayerPaths || []) {
          demoClippedKeys.add(cp.join('.'));
        }
        continue;
      }
      if (slot.layerPath && slot.layerPath.length > 0) {
        const effSlot: TemplateSlot = {
          ...slot,
          x: typeof ov?.x === 'number' ? ov.x : slot.x,
          y: typeof ov?.y === 'number' ? ov.y : slot.y,
          width: typeof ov?.width === 'number' ? ov.width : slot.width,
          height: typeof ov?.height === 'number' ? ov.height : slot.height,
          rotation: typeof ov?.rotation === 'number' ? ov.rotation : slot.rotation,
        };
        slotByBaseKey.set(slot.layerPath.join('.'), effSlot);
      }
      for (const cp of slot.clippedLayerPaths || []) {
        demoClippedKeys.add(cp.join('.'));
      }
    }

    const psdElemByKey = new Map<string, DesignElement>();
    for (const el of sheet.elements || []) {
      if (el.kind === 'psd-layer' && el.psdLayerPath && el.psdLayerPath.length > 0) {
        psdElemByKey.set(el.psdLayerPath.join('.'), el);
      }
    }

    const rebuildWithUserPhotos = async (
      children: Layer[] | undefined,
      parentPath: number[] = []
    ): Promise<Layer[] | undefined> => {
      if (!children) return undefined;
      const result: Layer[] = [];

      for (let i = 0; i < children.length; i++) {
        const currentPath = [...parentPath, i];
        const key = currentPath.join('.');
        const layer = children[i];

        // Skip old sample clipped photo layers, hidden watermarks, or user-deleted slots
        const isUnderHidden =
          hiddenLayerKeys.has(key) ||
          hiddenSlotKeys.has(key) ||
          Array.from(hiddenLayerKeys).some((hk) => key.startsWith(`${hk}.`));
        if (demoClippedKeys.has(key) || isUnderHidden) {
          continue;
        }

        const editedEl = psdElemByKey.get(key);
        if (editedEl?.hidden) {
          layer.hidden = true;
        }

        if (layer.children) {
          layer.children = await rebuildWithUserPhotos(layer.children, currentPath);
        }

        // Only strip placedLayer if layer dimensions were rescaled or layer was moved/resized
        if (needsScale || editedEl) {
          delete layer.placedLayer;
        }

        // Apply per-sheet move/resize/opacity edits on unpacked PSD artwork layer
        if (editedEl && !editedEl.hidden) {
          if (typeof editedEl.opacity === 'number') {
            layer.opacity = Math.max(0.02, Math.min(1, editedEl.opacity));
          }
          if (editedEl.blendMode) {
            layer.blendMode = editedEl.blendMode === 'soft-light' ? 'soft light' : editedEl.blendMode;
          }
          const movedOrScaled =
            typeof editedEl.origX === 'number' &&
            (Math.abs(editedEl.x - editedEl.origX) > 0.002 ||
              Math.abs(editedEl.y - (editedEl.origY ?? editedEl.y)) > 0.002 ||
              Math.abs(editedEl.width - (editedEl.origWidth ?? editedEl.width)) > 0.002 ||
              Math.abs(editedEl.height - (editedEl.origHeight ?? editedEl.height)) > 0.002);
          if (movedOrScaled && layer.canvas && layer.canvas.width > 0 && layer.canvas.height > 0) {
            const nx = Math.round(editedEl.x * targetW);
            const ny = Math.round(editedEl.y * targetH);
            const nw = Math.max(2, Math.round(editedEl.width * targetW));
            const nh = Math.max(2, Math.round(editedEl.height * targetH));
            layer.canvas = scaleCanvas(
              layer.canvas as unknown as Canvas,
              nw,
              nh
            ) as unknown as HTMLCanvasElement;
            layer.left = nx;
            layer.top = ny;
            layer.right = nx + nw;
            layer.bottom = ny + nh;
          }
        }

        // If this layer is a Slot Base, apply overrides + cornerRadius & inject full-bleed photo with clipping: true
        const matchedSlot = slotByBaseKey.get(key);
        if (matchedSlot) {
          const origSlot = template.slots.find((s) => s.id === matchedSlot.id);
          const slotChanged =
            origSlot &&
            (Math.abs(matchedSlot.x - origSlot.x) > 1 ||
              Math.abs(matchedSlot.y - origSlot.y) > 1 ||
              Math.abs(matchedSlot.width - origSlot.width) > 1 ||
              Math.abs(matchedSlot.height - origSlot.height) > 1);
          const sx = Math.round(matchedSlot.x * scaleX);
          const sy = Math.round(matchedSlot.y * scaleY);
          const sw = Math.max(2, Math.round(matchedSlot.width * scaleX));
          const sh = Math.max(2, Math.round(matchedSlot.height * scaleY));
          if (slotChanged && layer.canvas && layer.canvas.width > 0 && layer.canvas.height > 0) {
            layer.canvas = scaleCanvas(
              layer.canvas as unknown as Canvas,
              sw,
              sh
            ) as unknown as HTMLCanvasElement;
            layer.left = sx;
            layer.top = sy;
            layer.right = sx + sw;
            layer.bottom = sy + sh;
          }

          const placement = sheet.placements[matchedSlot.id];
          const refScale = targetH / 3600;
          const scaledCorner = placement?.cornerRadius ? Math.round(placement.cornerRadius * refScale) : 0;
          if (scaledCorner > 0 && layer.canvas) {
            layer.canvas = applyCornerRadiusToBaseCanvas(
              layer.canvas as unknown as Canvas,
              scaledCorner
            ) as unknown as HTMLCanvasElement;
          }
          result.push(layer);

          const photo = placement?.photoId ? photoMap.get(placement.photoId) : undefined;
          if (photo && fs.existsSync(photo.filePath)) {
            const fullPhoto = await renderFullBleedPsdPhotoLayer(
              photo,
              sx,
              sy,
              sw,
              sh,
              placement
            );

            result.push({
              name: `${matchedSlot.name} — ${photo.fileName}`,
              left: fullPhoto.left,
              top: fullPhoto.top,
              opacity: typeof placement.opacity === 'number' ? placement.opacity : 1,
              clipping: true,
              canvas: fullPhoto.canvas as unknown as HTMLCanvasElement,
            });
          }
        } else {
          result.push(layer);
        }
      }

      return result;
    };

    psd.width = targetW;
    psd.height = targetH;
    psd.children = (await rebuildWithUserPhotos(psd.children)) || [];

    // Insert custom cover slots & Canva extraSlots added on the sheet
    const extraOrCustomSlots = [
      ...template.slots.filter((s) => (!s.layerPath || s.layerPath.length === 0) && !slotOverrideMap[s.id]?.hidden),
      ...(sheet.extraSlots || []).filter((s) => !slotOverrideMap[s.id]?.hidden),
    ];
    for (const rawSlot of extraOrCustomSlots) {
      const ov = slotOverrideMap[rawSlot.id];
      const slot = {
        ...rawSlot,
        x: typeof ov?.x === 'number' ? ov.x : rawSlot.x,
        y: typeof ov?.y === 'number' ? ov.y : rawSlot.y,
        width: typeof ov?.width === 'number' ? ov.width : rawSlot.width,
        height: typeof ov?.height === 'number' ? ov.height : rawSlot.height,
      };
      const placement = sheet.placements[slot.id];
      const photo = placement?.photoId ? photoMap.get(placement.photoId) : undefined;
      if (!photo || !fs.existsSync(photo.filePath)) continue;
      const sw = Math.max(1, Math.round(slot.width * scaleX));
      const sh = Math.max(1, Math.round(slot.height * scaleY));
      const customTplDir = path.dirname(template.psdFilePath);
      const maskPath = slot.maskFile ? path.join(customTplDir, slot.maskFile) : undefined;
      const slotCanvas = await renderPlacedPhotoCanvas(photo, sw, sh, placement, maskPath);
      psd.children.push({
        name: `${slot.name} — ${photo.fileName}`,
        left: Math.round(slot.x * scaleX),
        top: Math.round(slot.y * scaleY),
        opacity: typeof placement.opacity === 'number' ? placement.opacity : 1,
        canvas: slotCanvas as unknown as HTMLCanvasElement,
      });
    }

    // Add newly created Canva vector shapes as Photoshop pixel layers
    const shapeElements = (sheet.elements || []).filter((el) => !el.hidden && el.kind === 'shape');
    if (shapeElements.length > 0) {
      const shapeCanvas = createCanvas(targetW, targetH);
      await drawDesignElementsOnCtx(
        shapeCanvas.getContext('2d'),
        shapeElements,
        targetW,
        targetH,
        path.dirname(template.psdFilePath),
        targetH / 3600
      );
      psd.children.push({
        name: 'Custom Design Elements',
        left: 0,
        top: 0,
        canvas: shapeCanvas as unknown as HTMLCanvasElement,
      });
    }

    // Sync Custom Sheet Background Tint if set
    if (sheet.customBgColor) {
      const tintCanvas = createCanvas(targetW, targetH);
      const tctx = tintCanvas.getContext('2d');
      tctx.fillStyle = sheet.customBgColor;
      tctx.fillRect(0, 0, targetW, targetH);
      const insertIdx = psd.children.length > 0 ? 1 : 0;
      psd.children.splice(insertIdx, 0, {
        name: 'Custom Background Tint',
        left: 0,
        top: 0,
        opacity: typeof sheet.customBgOpacity === 'number' ? sheet.customBgOpacity : 0.85,
        canvas: tintCanvas as unknown as HTMLCanvasElement,
      });
    }

    // Sync Custom Frame Borders if any slot has borderWidth > 0
    const borderCanvas = createCanvas(targetW, targetH);
    if (drawCustomFrameBorders(borderCanvas.getContext('2d'), sheet, template, scaleX, scaleY, targetH / 3600)) {
      psd.children.push({
        name: 'Custom Frame Borders',
        left: 0,
        top: 0,
        canvas: borderCanvas as unknown as HTMLCanvasElement,
      });
    }

    // Only hide original Photoshop text layers if the user edited/deleted them; untouched ones stay native PSD text!
    const editedOrCustomTexts = (sheet.textOverlays || []).filter(
      (t) => t.edited || !t.psdLayerPath
    );
    if (template.textLayers && template.textLayers.length > 0 && psd.children) {
      const getByPath = (children: Layer[], p: number[]): Layer | undefined => {
        let curList: Layer[] | undefined = children;
        let found: Layer | undefined;
        for (const idx of p) {
          if (!curList || idx < 0 || idx >= curList.length) return undefined;
          found = curList[idx];
          curList = found.children;
        }
        return found;
      };
      const sheetTextById = new Map((sheet.textOverlays || []).map((t) => [t.id, t]));
      const sheetTextByPath = new Map(
        (sheet.textOverlays || [])
          .filter((t) => t.psdLayerPath && t.psdLayerPath.length > 0)
          .map((t) => [t.psdLayerPath!.join('.'), t])
      );
      for (const tl of template.textLayers) {
        if (!tl.psdLayerPath) continue;
        const currentItem =
          sheetTextById.get(tl.id) || sheetTextByPath.get(tl.psdLayerPath.join('.'));
        const stillSame =
          currentItem &&
          !currentItem.edited &&
          !currentItem.coverBgColor &&
          currentItem.text === tl.text &&
          currentItem.color === tl.color;
        if (!stillSame) {
          const orig = getByPath(psd.children, tl.psdLayerPath);
          if (orig) orig.hidden = true;
        }
      }
    }

    // Add Edited or Custom Text Overlays if any
    if (editedOrCustomTexts.length > 0) {
      const textCanvas = createCanvas(targetW, targetH);
      await drawTextOverlaysOnCanvas(
        textCanvas,
        { ...sheet, textOverlays: editedOrCustomTexts },
        targetW,
        targetH,
        path.dirname(template.psdFilePath),
        true
      );
      psd.children.push({
        name: 'Custom Sheet Titles',
        left: 0,
        top: 0,
        canvas: textCanvas as unknown as HTMLCanvasElement,
      });
    }

    appendSheetGradientPsdLayer(psd.children, sheet.sheetGrade, targetW, targetH);

    psd.imageResources = {
      ...(psd.imageResources || {}),
      resolutionInfo: {
        horizontalResolution: exportDpi,
        horizontalResolutionUnit: 'PPI',
        widthUnit: 'Inches',
        verticalResolution: exportDpi,
        verticalResolutionUnit: 'PPI',
        heightUnit: 'Inches',
      },
    };

    const outBuf = writePsdBuffer(psd, { generateThumbnail: true });
    fs.writeFileSync(outputPath, outBuf);
    return outputPath;
  }

  // Fallback clean PSD structure if source.psd was unavailable
  const children: Layer[] = [];
  if (template.backgroundLayerPath && fs.existsSync(template.backgroundLayerPath)) {
    const bgImg = await loadImage(template.backgroundLayerPath);
    const bgCanvas = createCanvas(targetW, targetH);
    bgCanvas.getContext('2d').drawImage(bgImg, 0, 0, targetW, targetH);
    children.push({
      name: 'Background',
      left: 0,
      top: 0,
      canvas: bgCanvas as unknown as HTMLCanvasElement,
    });
  }
  if (sheet.customBgColor) {
    const tintCanvas = createCanvas(targetW, targetH);
    tintCanvas.getContext('2d').fillStyle = sheet.customBgColor;
    tintCanvas.getContext('2d').fillRect(0, 0, targetW, targetH);
    children.push({
      name: 'Custom Background Tint',
      left: 0,
      top: 0,
      opacity: typeof sheet.customBgOpacity === 'number' ? sheet.customBgOpacity : 0.85,
      canvas: tintCanvas as unknown as HTMLCanvasElement,
    });
  }

  const tplDir = path.dirname(template.psdFilePath);
  const fbRefScale = targetH / 3600;
  for (const slot of template.slots) {
    if (slot.backdropFile) {
      const backdropPath = path.join(tplDir, slot.backdropFile);
      if (fs.existsSync(backdropPath)) {
        const bdImg = await loadImage(backdropPath);
        const bdCanvas = createCanvas(targetW, targetH);
        bdCanvas.getContext('2d').drawImage(bdImg, 0, 0, targetW, targetH);
        children.push({
          name: `${slot.name} Backdrop`,
          left: 0,
          top: 0,
          canvas: bdCanvas as unknown as HTMLCanvasElement,
        });
      }
    }

    const sx = Math.round(slot.x * scaleX);
    const sy = Math.round(slot.y * scaleY);
    const sw = Math.round(slot.width * scaleX);
    const sh = Math.round(slot.height * scaleY);

    let baseCanvas = createCanvas(sw, sh);
    const maskPath = slot.maskFile ? path.join(tplDir, slot.maskFile) : undefined;
    if (maskPath && fs.existsSync(maskPath)) {
      const mImg = await loadImage(maskPath);
      baseCanvas.getContext('2d').drawImage(mImg, 0, 0, sw, sh);
    } else {
      const bctx = baseCanvas.getContext('2d');
      bctx.fillStyle = '#3f3f46';
      bctx.fillRect(0, 0, sw, sh);
    }
    const placement = sheet.placements[slot.id];
    const scaledCorner = placement?.cornerRadius ? Math.round(placement.cornerRadius * fbRefScale) : 0;
    if (scaledCorner > 0) {
      baseCanvas = applyCornerRadiusToBaseCanvas(baseCanvas, scaledCorner);
    }

    children.push({
      name: `${slot.name} Mask Base`,
      left: sx,
      top: sy,
      canvas: baseCanvas as unknown as HTMLCanvasElement,
    });

    const photo = placement?.photoId ? photoMap.get(placement.photoId) : undefined;
    if (photo && fs.existsSync(photo.filePath)) {
      const fullPhoto = await renderFullBleedPsdPhotoLayer(photo, sx, sy, sw, sh, placement);
      children.push({
        name: `${slot.name} — ${photo.fileName}`,
        left: fullPhoto.left,
        top: fullPhoto.top,
        opacity: typeof placement.opacity === 'number' ? placement.opacity : 1,
        clipping: true,
        canvas: fullPhoto.canvas as unknown as HTMLCanvasElement,
      });
    }
  }

  if (template.overlayLayerPath && fs.existsSync(template.overlayLayerPath)) {
    const ovImg = await loadImage(template.overlayLayerPath);
    const ovCanvas = createCanvas(targetW, targetH);
    ovCanvas.getContext('2d').drawImage(ovImg, 0, 0, targetW, targetH);
    children.push({
      name: 'Decor & Borders',
      left: 0,
      top: 0,
      canvas: ovCanvas as unknown as HTMLCanvasElement,
    });
  }

  const fbBorderCanvas = createCanvas(targetW, targetH);
  if (drawCustomFrameBorders(fbBorderCanvas.getContext('2d'), sheet, template, scaleX, scaleY, fbRefScale)) {
    children.push({
      name: 'Custom Frame Borders',
      left: 0,
      top: 0,
      canvas: fbBorderCanvas as unknown as HTMLCanvasElement,
    });
  }

  if (sheet.textOverlays && sheet.textOverlays.length > 0) {
    const textCanvas = createCanvas(targetW, targetH);
    await drawTextOverlaysOnCanvas(textCanvas, sheet, targetW, targetH, tplDir);
    children.push({
      name: 'Custom Sheet Titles',
      left: 0,
      top: 0,
      canvas: textCanvas as unknown as HTMLCanvasElement,
    });
  }

  appendSheetGradientPsdLayer(children, sheet.sheetGrade, targetW, targetH);

  const doc: Psd = {
    width: targetW,
    height: targetH,
    channels: 3,
    bitsPerChannel: 8,
    imageResources: {
      resolutionInfo: {
        horizontalResolution: exportDpi,
        horizontalResolutionUnit: 'PPI',
        widthUnit: 'Inches',
        verticalResolution: exportDpi,
        verticalResolutionUnit: 'PPI',
        heightUnit: 'Inches',
      },
    },
    children,
  };

  fs.writeFileSync(outputPath, writePsdBuffer(doc, { generateThumbnail: true }));
  return outputPath;
}

export async function batchExportSheets(
  request: ExportRequest,
  templatesById: Map<string, AlbumTemplate>,
  onProgress?: (ev: ExportProgressEvent) => void
): Promise<ExportResultItem[]> {
  const {
    project,
    sheetIds,
    outputDir,
    exportJpeg,
    exportPsd,
    jpegQuality,
    exportDpi,
    generatePhotoshopJsx,
    exportProofPdf,
    createZipBundle,
  } = request;

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const jpegDir = path.join(outputDir, 'JPEG');
  const psdDir = path.join(outputDir, 'PSD');
  if (exportJpeg && !fs.existsSync(jpegDir)) fs.mkdirSync(jpegDir, { recursive: true });
  if (exportPsd && !fs.existsSync(psdDir)) fs.mkdirSync(psdDir, { recursive: true });

  const sheetsToExport = project.sheets.filter((s) => sheetIds.includes(s.id));
  const results: ExportResultItem[] = [];
  const exportedPsdPaths: string[] = [];
  const zipEntries: Array<{ archivePath: string; filePath: string }> = [];
  const proofPages: Array<{ jpegBuffer: Buffer; width: number; height: number }> = [];

  for (let i = 0; i < sheetsToExport.length; i++) {
    const sheet = sheetsToExport[i];
    const template = templatesById.get(sheet.templateId);
    if (!template) continue;

    const safeName = `${String(sheet.sheetNumber).padStart(2, '0')}_${sheet.occasion.replace(/[^a-z0-9]/gi, '_')}_${project.sizePreset.id}`;
    const item: ExportResultItem = {
      sheetId: sheet.id,
      sheetNumber: sheet.sheetNumber,
    };

    if (exportJpeg) {
      onProgress?.({
        current: i + 1,
        total: sheetsToExport.length,
        sheetTitle: sheet.title,
        stage: 'writing-jpeg',
      });
      const jpgPath = path.join(jpegDir, `${safeName}.jpg`);
      await exportSheetToJpeg(sheet, template, project, jpgPath, exportDpi, jpegQuality);
      item.jpegPath = jpgPath;
      zipEntries.push({ archivePath: `JPEG/${safeName}.jpg`, filePath: jpgPath });
    }

    if (exportPsd) {
      onProgress?.({
        current: i + 1,
        total: sheetsToExport.length,
        sheetTitle: sheet.title,
        stage: 'writing-psd',
      });
      const psdPath = path.join(psdDir, `${safeName}.psd`);
      await exportSheetToPsd(sheet, template, project, psdPath, exportDpi);
      item.psdPath = psdPath;
      exportedPsdPaths.push(psdPath);
      zipEntries.push({ archivePath: `PSD/${safeName}.psd`, filePath: psdPath });
    }

    if (exportProofPdf) {
      onProgress?.({
        current: i + 1,
        total: sheetsToExport.length,
        sheetTitle: sheet.title,
        stage: 'rendering',
      });
      let proofSrcPath = item.jpegPath;
      let tmpProofPath: string | undefined;
      if (!proofSrcPath) {
        tmpProofPath = path.join(outputDir, `.tmp_proof_${i}.jpg`);
        await exportSheetToJpeg(sheet, template, project, tmpProofPath, 100, 88);
        proofSrcPath = tmpProofPath;
      }
      const proofWidth = 1800;
      const proofHeight = Math.max(
        100,
        Math.round((project.sizePreset.heightIn / Math.max(0.1, project.sizePreset.widthIn)) * proofWidth)
      );
      const proofJpgBuf = await sharp(proofSrcPath)
        .resize(proofWidth, proofHeight, { fit: 'fill' })
        .jpeg({ quality: 86 })
        .toBuffer();
      proofPages.push({ jpegBuffer: proofJpgBuf, width: proofWidth, height: proofHeight });
      if (tmpProofPath && fs.existsSync(tmpProofPath)) {
        fs.unlinkSync(tmpProofPath);
      }
    }

    results.push(item);
  }

  if (generatePhotoshopJsx && exportedPsdPaths.length > 0) {
    const jsxPath = path.join(outputDir, 'Open_All_In_Photoshop.jsx');
    const jsxLines = [
      '// Auto-generated by EasyAlbum Studio — Run in Adobe Photoshop (File > Scripts > Browse)',
      '#target photoshop',
      'app.displayDialogs = DialogModes.NO;',
      'var files = [',
      ...exportedPsdPaths.map((p) => `  new File(${JSON.stringify(p.replace(/\\/g, '/'))}),`),
      '];',
      'for (var i = 0; i < files.length; i++) {',
      '  if (files[i].exists) { app.open(files[i]); }',
      '}',
    ];
    fs.writeFileSync(jsxPath, jsxLines.join('\n'), 'utf-8');
    if (results.length > 0) {
      results[0].jsxPath = jsxPath;
      zipEntries.push({ archivePath: 'Open_All_In_Photoshop.jsx', filePath: jsxPath });
    }
  }

  if (exportProofPdf && proofPages.length > 0 && results.length > 0) {
    const pdfPath = path.join(outputDir, 'Client_Proof_Album.pdf');
    createProofingPdf(proofPages, pdfPath);
    results[0].proofPdfPath = pdfPath;
    zipEntries.push({ archivePath: 'Client_Proof_Album.pdf', filePath: pdfPath });
  }

  if (createZipBundle && zipEntries.length > 0 && results.length > 0) {
    const zipPath = path.join(outputDir, 'EasyAlbum_Export.zip');
    createZipArchive(zipEntries, zipPath);
    results[0].zipPath = zipPath;
  }

  onProgress?.({
    current: sheetsToExport.length,
    total: sheetsToExport.length,
    sheetTitle: 'Complete',
    stage: 'done',
  });

  return results;
}
