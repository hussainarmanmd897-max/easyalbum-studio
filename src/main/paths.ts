import fs from 'fs';
import os from 'os';
import path from 'path';
import { AppSettings } from '../shared/types';

export function getDataRoot(): string {
  if (process.env.EASYALBUM_DATA_DIR) {
    return process.env.EASYALBUM_DATA_DIR;
  }
  // Shared local data folder so projects & templates work seamlessly in both localhost & Electron desktop modes
  const base = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(base, 'EasyAlbumStudioData');
}

export function getTemplatesDir(): string {
  return path.join(getDataRoot(), 'templates');
}

export function getProjectsDir(): string {
  return path.join(getDataRoot(), 'projects');
}

export function getThumbnailsDir(): string {
  return path.join(getDataRoot(), 'thumbnails');
}

export function getUploadsDir(): string {
  return path.join(getDataRoot(), 'uploads');
}

export function getFontsDir(): string {
  return path.join(getDataRoot(), 'fonts');
}

export function getDefaultExportsDir(): string {
  return path.join(os.homedir(), 'Documents', 'EasyAlbum Exports');
}

export function getSettingsPath(): string {
  return path.join(getDataRoot(), 'settings.json');
}

export function ensureAppDirs(): void {
  for (const dir of [
    getDataRoot(),
    getTemplatesDir(),
    getProjectsDir(),
    getThumbnailsDir(),
    getUploadsDir(),
    getFontsDir(),
  ]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
  try {
    const defOut = getDefaultExportsDir();
    if (!fs.existsSync(defOut)) {
      fs.mkdirSync(defOut, { recursive: true });
    }
  } catch {
    // Non-fatal in headless / sandboxed test environments
  }
}

export function detectPhotoshopExecutable(): string {
  const candidates = [
    'C:\\Program Files\\Adobe',
    'C:\\Program Files (x86)\\Adobe',
  ];
  for (const base of candidates) {
    if (!fs.existsSync(base)) continue;
    try {
      const entries = fs.readdirSync(base, { withFileTypes: true });
      const psDirs = entries
        .filter((e) => e.isDirectory() && e.name.toLowerCase().includes('photoshop'))
        .map((e) => e.name)
        .sort()
        .reverse();
      for (const dirName of psDirs) {
        const exePath = path.join(base, dirName, 'Photoshop.exe');
        if (fs.existsSync(exePath)) {
          return exePath;
        }
      }
    } catch {
      // ignore permission errors
    }
  }
  return '';
}

export function loadSettings(): AppSettings {
  ensureAppDirs();
  const settingsPath = getSettingsPath();
  if (fs.existsSync(settingsPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
      return {
        photoshopExePath: raw.photoshopExePath ?? detectPhotoshopExecutable(),
        defaultExportDir: raw.defaultExportDir ?? getDefaultExportsDir(),
        defaultDpi: raw.defaultDpi ?? 300,
        customCategories: Array.isArray(raw.customCategories) ? raw.customCategories : [],
      };
    } catch {
      // fall through to defaults
    }
  }
  const defaults: AppSettings = {
    photoshopExePath: detectPhotoshopExecutable(),
    defaultExportDir: getDefaultExportsDir(),
    defaultDpi: 300,
    customCategories: [],
  };
  saveSettings(defaults);
  return defaults;
}

export function saveSettings(settings: AppSettings): void {
  ensureAppDirs();
  fs.writeFileSync(getSettingsPath(), JSON.stringify(settings, null, 2), 'utf-8');
}
