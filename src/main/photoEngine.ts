import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import { getOrientation } from '../shared/presets';
import { OccasionCategory, PhotoItem } from '../shared/types';
import { getThumbnailsDir } from './paths';

const SUPPORTED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.tif', '.tiff', '.bmp']);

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
  occasion: OccasionCategory
): Promise<PhotoItem | null> {
  if (!fs.existsSync(filePath) || !isSupportedImageFile(filePath)) {
    return null;
  }

  const thumbDir = getThumbnailsDir();
  if (!fs.existsSync(thumbDir)) {
    fs.mkdirSync(thumbDir, { recursive: true });
  }

  const stat = fs.statSync(filePath);
  const hash = crypto
    .createHash('sha1')
    .update(`${filePath}:${stat.size}:${stat.mtimeMs}`)
    .digest('hex')
    .slice(0, 16);

  const thumbPath = path.join(thumbDir, `${hash}.jpg`);
  const previewPath = path.join(thumbDir, `${hash}_ed.jpg`);

  const image = sharp(filePath, { failOn: 'none' }).rotate();
  const meta = await image.metadata();
  // sharp().metadata() returns pre-EXIF dimensions even when .rotate() is chained; swap when EXIF rotated 90°/270°
  const isExifSwapped = (meta.orientation || 0) >= 5 && (meta.orientation || 0) <= 8;
  const rawW = meta.width || 1200;
  const rawH = meta.height || 800;
  const width = isExifSwapped ? rawH : rawW;
  const height = isExifSwapped ? rawW : rawH;

  if (!fs.existsSync(thumbPath)) {
    await image
      .clone()
      .resize(420, 420, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toFile(thumbPath);
  }

  if (!fs.existsSync(previewPath)) {
    await image
      .clone()
      .resize(1400, 1400, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 86 })
      .toFile(previewPath);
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
