import fs from 'fs';
import path from 'path';
import { GlobalFonts } from '@napi-rs/canvas';
import { CustomFontItem } from '../shared/types';
import { getFontsDir } from './paths';

const SUPPORTED_FONT_EXTS = new Set(['.ttf', '.otf', '.woff', '.woff2']);
const registeredPaths = new Set<string>();

function formatForExt(ext: string): CustomFontItem['format'] {
  if (ext === '.otf') return 'opentype';
  if (ext === '.woff') return 'woff';
  if (ext === '.woff2') return 'woff2';
  return 'truetype';
}

export function deriveFontFamilyName(fileName: string): string {
  const base = path.basename(fileName, path.extname(fileName));
  return (
    base
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Studio Font'
  );
}

/**
 * Registers every uploaded studio font file into @napi-rs/canvas GlobalFonts
 * so 300 DPI JPEG & layered PSD exports render identically to browser CSS @font-face.
 */
export function registerAllCustomFonts(): CustomFontItem[] {
  const dir = getFontsDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const items: CustomFontItem[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!SUPPORTED_FONT_EXTS.has(ext)) continue;

    const fullPath = path.join(dir, entry.name);
    const family = deriveFontFamilyName(entry.name);
    if (!registeredPaths.has(fullPath)) {
      try {
        GlobalFonts.registerFromPath(fullPath, family);
        registeredPaths.add(fullPath);
      } catch (err) {
        console.warn(`[Font Engine] Could not register ${entry.name}:`, err);
      }
    }
    items.push({
      family,
      fileName: entry.name,
      filePath: fullPath,
      format: formatForExt(ext),
    });
  }

  return items.sort((a, b) => a.family.localeCompare(b.family));
}

export function installCustomFontFiles(filePaths: string[]): CustomFontItem[] {
  const dir = getFontsDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  for (const src of filePaths) {
    if (!src || !fs.existsSync(src)) continue;
    const ext = path.extname(src).toLowerCase();
    if (!SUPPORTED_FONT_EXTS.has(ext)) continue;
    const safeName = path.basename(src).replace(/[^a-zA-Z0-9._-]/g, '_');
    const dest = path.join(dir, safeName);
    if (path.resolve(src) !== path.resolve(dest)) {
      fs.copyFileSync(src, dest);
    }
  }
  return registerAllCustomFonts();
}

export function deleteCustomFont(fileName: string): boolean {
  const safeName = path.basename(fileName || '').trim();
  if (!safeName || safeName !== fileName) return false;
  const root = path.resolve(getFontsDir());
  const full = path.resolve(root, safeName);
  if (!full.startsWith(`${root}${path.sep}`)) return false;
  if (fs.existsSync(full)) {
    fs.unlinkSync(full);
    registeredPaths.delete(full);
    return true;
  }
  return false;
}
