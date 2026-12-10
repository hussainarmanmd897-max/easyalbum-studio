import type { DesktopApi } from '../preload/preload';
import type { ExportProgressEvent } from '../shared/types';

async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: options?.body && typeof options.body === 'string'
      ? { 'Content-Type': 'application/json' }
      : undefined,
    ...options,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

function selectBrowserFiles(opts: {
  accept?: string;
  multiple?: boolean;
  directory?: boolean;
}): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    if (opts.accept) input.accept = opts.accept;
    if (opts.multiple) input.multiple = true;
    if (opts.directory) {
      input.setAttribute('webkitdirectory', '');
      input.setAttribute('directory', '');
    }
    input.style.display = 'none';
    document.body.appendChild(input);

    let settled = false;
    const cleanup = () => {
      if (input.parentNode) input.parentNode.removeChild(input);
    };

    input.addEventListener('change', () => {
      settled = true;
      const files = Array.from(input.files || []);
      cleanup();
      resolve(files);
    });

    window.addEventListener(
      'focus',
      () => {
        setTimeout(() => {
          if (!settled) {
            cleanup();
            resolve([]);
          }
        }, 400);
      },
      { once: true }
    );

    input.click();
  });
}

async function uploadBrowserFiles(files: File[]): Promise<string[]> {
  const uploadedPaths: string[] = [];
  for (const file of files) {
    const buf = await file.arrayBuffer();
    const res = await fetch(`/api/upload?name=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      body: buf,
    });
    if (!res.ok) {
      throw new Error(`Failed to upload ${file.name}`);
    }
    const data = (await res.json()) as { filePath: string };
    uploadedPaths.push(data.filePath);
  }
  return uploadedPaths;
}

const progressListeners = new Set<(ev: ExportProgressEvent) => void>();

const browserApi: DesktopApi = {
  getSettings: () => apiFetch('/api/settings'),
  saveSettings: (settings) =>
    apiFetch('/api/settings', { method: 'POST', body: JSON.stringify(settings) }),
  detectPhotoshop: async () => {
    const data = await apiFetch<{ path: string }>('/api/settings/detect-photoshop');
    return data.path;
  },
  pickFolder: async (title) => {
    if (title && title.toLowerCase().includes('photo')) {
      const files = await selectBrowserFiles({ directory: true, multiple: true });
      const imageFiles = files.filter((f) =>
        /\.(jpe?g|png|webp|tiff?|bmp)$/i.test(f.name)
      );
      if (imageFiles.length === 0) return null;
      const paths = await uploadBrowserFiles(imageFiles);
      // All uploaded files share parent upload dir? Let's upload into one batch or return parent of first
      // Wait: each upload creates a subdir, so let's instead store a batch marker or return common root:
      // Actually uploadsDir/<subDir>/<file>, so common root is two levels up? No, that would include old uploads!
      // Instead, let's pass a shared batch id via query param? Better: upload with batch!
      // Wait — let's handle batching right here:
      void paths;
      return null;
    }
    const entered = window.prompt(title || 'Enter full Windows folder path:', 'C:\\Users');
    return entered ? entered.trim() : null;
  },
  pickFiles: async (opts) => {
    const exts = (opts.filters || []).flatMap((f) => f.extensions.map((e) => `.${e}`));
    const files = await selectBrowserFiles({
      accept: exts.join(','),
      multiple: !!opts.multi,
    });
    if (files.length === 0) return [];
    return uploadBrowserFiles(files);
  },
  importPhotoFolder: (folderPath, occasion) =>
    apiFetch('/api/photos/import-folder', {
      method: 'POST',
      body: JSON.stringify({ folderPath, occasion }),
    }),
  importPhotoFiles: (filePaths, occasion) =>
    apiFetch('/api/photos/import-files', {
      method: 'POST',
      body: JSON.stringify({ filePaths, occasion }),
    }),
  listTemplates: () => apiFetch('/api/templates'),
  inspectPsd: (psdPath) =>
    apiFetch('/api/templates/inspect-psd', {
      method: 'POST',
      body: JSON.stringify({ psdPath }),
    }),
  importMarketPsd: (params) =>
    apiFetch('/api/templates/import-market-psd', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
  importMarketPsdFolder: (folderPath, defaultOccasion) =>
    apiFetch('/api/templates/import-market-psd-folder', {
      method: 'POST',
      body: JSON.stringify({ folderPath, defaultOccasion }),
    }),
  deleteTemplate: async (templateId) => {
    const res = await apiFetch<{ ok: boolean }>('/api/templates/delete', {
      method: 'POST',
      body: JSON.stringify({ templateId }),
    });
    return res.ok;
  },
  saveSheetAsTemplate: (params) =>
    apiFetch('/api/templates/save-from-sheet', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
  listProjects: () => apiFetch('/api/projects'),
  saveProject: (project) =>
    apiFetch('/api/projects/save', { method: 'POST', body: JSON.stringify(project) }),
  deleteProject: async (projectId) => {
    const res = await apiFetch<{ ok: boolean }>('/api/projects/delete', {
      method: 'POST',
      body: JSON.stringify({ projectId }),
    });
    return res.ok;
  },
  batchExport: async (req) => {
    const timer = window.setInterval(async () => {
      try {
        const p = await apiFetch<ExportProgressEvent | null>('/api/export/progress');
        if (p) {
          progressListeners.forEach((cb) => cb(p));
        }
      } catch {
        // ignore polling error
      }
    }, 350);
    try {
      return await apiFetch('/api/export/batch', {
        method: 'POST',
        body: JSON.stringify(req),
      });
    } finally {
      window.clearInterval(timer);
    }
  },
  onExportProgress: (cb) => {
    progressListeners.add(cb);
    return () => {
      progressListeners.delete(cb);
    };
  },
  openPath: async (targetPath) => {
    const res = await apiFetch<{ ok: boolean }>('/api/shell/open', {
      method: 'POST',
      body: JSON.stringify({ targetPath }),
    });
    return res.ok;
  },
  showInFolder: async (targetPath) => {
    const res = await apiFetch<{ ok: boolean }>('/api/shell/open', {
      method: 'POST',
      body: JSON.stringify({ targetPath }),
    });
    return res.ok;
  },
  openInPhotoshop: (filePath) =>
    apiFetch('/api/photoshop/open', {
      method: 'POST',
      body: JSON.stringify({ filePath }),
    }),
  alignPhotoshopSplitScreen: async () => {
    const topHeightPx = Math.round((window.screen?.availHeight || 1040) * 0.58);
    const screenWidthPx = window.screen?.availWidth || 1920;
    return apiFetch('/api/photoshop/align', {
      method: 'POST',
      body: JSON.stringify({ topHeightPx, screenWidthPx }),
    });
  },
  psSendTemplateWithPhotos: (template, photoPaths) =>
    apiFetch('/api/photoshop/send-template', {
      method: 'POST',
      body: JSON.stringify({ template, photoPaths }),
    }),
  psPlaceSinglePhoto: (photoPath, slotNameHint) =>
    apiFetch('/api/photoshop/place-photo', {
      method: 'POST',
      body: JSON.stringify({ photoPath, slotNameHint }),
    }),
  psAiCorrection: (params) =>
    apiFetch('/api/photoshop/ai-correction', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
  psSaveActiveSheet: (params) =>
    apiFetch('/api/photoshop/save-sheet', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
};

// Override pickFolder in browser mode to batch-upload into a dedicated folder cleanly
browserApi.pickFolder = async (title) => {
  const low = (title || '').toLowerCase();
  if (low.includes('photo') || low.includes('psd')) {
    const isPsd = low.includes('psd');
    const files = await selectBrowserFiles({ directory: true, multiple: true });
    const filtered = files.filter((f) =>
      isPsd ? /\.psd$/i.test(f.name) : /\.(jpe?g|png|webp|tiff?|bmp)$/i.test(f.name)
    );
    if (filtered.length === 0) return null;
    const batchId = `batch-${Date.now()}`;
    let folderPath: string | null = null;
    for (const file of filtered) {
      const buf = await file.arrayBuffer();
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const res = await fetch(
        `/api/upload?batch=${encodeURIComponent(batchId)}&name=${encodeURIComponent(file.name)}&rel=${encodeURIComponent(rel)}`,
        { method: 'POST', body: buf }
      );
      if (res.ok) {
        const data = (await res.json()) as { filePath: string; folderPath?: string };
        folderPath = data.folderPath || folderPath;
      }
    }
    return folderPath;
  }
  const entered = window.prompt(title || 'Enter full Windows folder path:', 'C:\\Users');
  return entered ? entered.trim() : null;
};

export const albumApi: DesktopApi =
  typeof window !== 'undefined' && window.albumApi ? window.albumApi : browserApi;
