import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import { getOrientation } from '../shared/presets';
import { OccasionCategory, PhotoItem } from '../shared/types';
import { getThumbnailsDir } from './paths';

const SUPPORTED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.tif', '.tiff', '.bmp']);

// Tune sharp concurrency for fast parallel photo decoding without starving the UI/event loop
const BATCH_CONCURRENCY = Math.max(2, Math.min(6, (os.cpus().length || 4) - 1));

export function isSupportedImageFile(filePath: string): boolean {
  return SUPPORTED_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

export function collectImagesFromFolder(folderPath: string, recursive = true): string[] {
  const results: string[] = [];
  if (!fs.existsSync(folderPath)) return results;

  const entries = fs.readdirSync(folderPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(folderPath, entry.name);
    if (entry.isDirectory() && recursive) {
      results.push(...collectImagesFromFolder(fullPath, true));
    } else if (entry.isFile() && isSupportedImageFile(fullPath)) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

export async function importPhotoFile(
  filePath: string,
  occasion: OccasionCategory,
  preEnsuredThumbDir?: string
): Promise<PhotoItem | null> {
  if (!isSupportedImageFile(filePath)) {
    return null;
  }

  let stat: fs.Stats;
  try {
    stat = await fs.promises.stat(filePath);
  } catch {
    return null;
  }

  const thumbDir = preEnsuredThumbDir || getThumbnailsDir();
  if (!preEnsuredThumbDir && !fs.existsSync(thumbDir)) {
    fs.mkdirSync(thumbDir, { recursive: true });
  }

  const hash = crypto
    .createHash('sha1')
    .update(`${filePath}:${stat.size}:${stat.mtimeMs}`)
    .digest('hex')
    .slice(0, 16);

  const thumbPath = path.join(thumbDir, `${hash}.jpg`);
  const previewPath = path.join(thumbDir, `${hash}_ed.jpg`);

  const hasThumb = fs.existsSync(thumbPath);
  const hasPreview = fs.existsSync(previewPath);

  const meta = await sharp(filePath, { failOn: 'none' }).metadata();
  // sharp().metadata() returns pre-EXIF dimensions; swap when EXIF rotated 90°/270°
  const isExifSwapped = (meta.orientation || 0) >= 5 && (meta.orientation || 0) <= 8;
  const rawW = meta.width || 1200;
  const rawH = meta.height || 800;
  const width = isExifSwapped ? rawH : rawW;
  const height = isExifSwapped ? rawW : rawH;

  if (!hasPreview) {
    // Decode the full-resolution camera file ONCE into the 1400px high-quality preview buffer
    // (quality 94 + 4:4:4 chroma subsampling eliminates banding/lining on yellows, reds & skin tones).
    const previewBuf = await sharp(filePath, { failOn: 'none' })
      .rotate()
      .resize(1400, 1400, {
        fit: 'inside',
        withoutEnlargement: true,
        fastShrinkOnLoad: true,
      })
      .jpeg({ quality: 94, chromaSubsampling: '4:4:4', mozjpeg: false })
      .toBuffer();

    const tasks: Promise<unknown>[] = [fs.promises.writeFile(previewPath, previewBuf)];
    if (!hasThumb) {
      tasks.push(
        sharp(previewBuf)
          .resize(420, 420, { fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: 86, chromaSubsampling: '4:4:4', mozjpeg: false })
          .toFile(thumbPath)
      );
    }
    await Promise.all(tasks);
  } else if (!hasThumb) {
    // Derive missing thumbnail from the existing 1400px preview instead of the huge raw photo
    await sharp(previewPath)
      .resize(420, 420, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 86, chromaSubsampling: '4:4:4', mozjpeg: false })
      .toFile(thumbPath);
  }

  return {
    id: `photo-${hash}`,
    filePath,
    fileName: path.basename(filePath),
    occasion,
    width,
    height,
    orientation: getOrientation(width, height),
    thumbnailPath: thumbPath,
    previewPath,
  };
}

/**
 * Imports a batch of photos concurrently using a bounded worker pool while preserving order.
 * Dramatically faster than serial 1-by-1 decoding for large wedding shoots.
 */
export async function importPhotoFilesBatch(
  filePaths: string[],
  occasion: OccasionCategory
): Promise<PhotoItem[]> {
  if (filePaths.length === 0) return [];
  const thumbDir = getThumbnailsDir();
  if (!fs.existsSync(thumbDir)) {
    fs.mkdirSync(thumbDir, { recursive: true });
  }

  const results = new Array<PhotoItem | null>(filePaths.length).fill(null);
  let nextIdx = 0;

  const workerCount = Math.min(BATCH_CONCURRENCY, filePaths.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      const idx = nextIdx++;
      if (idx >= filePaths.length) break;
      try {
        results[idx] = await importPhotoFile(filePaths[idx], occasion, thumbDir);
      } catch {
        results[idx] = null;
      }
    }
  });

  await Promise.all(workers);
  return results.filter((item): item is PhotoItem => item !== null);
}
