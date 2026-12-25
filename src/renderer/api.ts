import type { DesktopApi } from '../preload/preload';
import type { BatchPsdImportProgress, ExportProgressEvent } from '../shared/types';

async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: options?.body && typeof options.body === 'string'
      ? { 'Content-Type': 'application/json' }
      : undefined,
    ...options,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    try {
      const parsed = JSON.parse(text) as { error?: string };
      if (parsed?.error) throw new Error(parsed.error);
    } catch (e) {
      if (e instanceof Error && !/JSON/i.test(e.message) && e.message) throw e;
    }
    if (res.status === 502 || res.status === 504) {
      throw new Error(
        `Server busy or timed out (${res.status}). On free cloud hosting, try a smaller 8-bit RGB PSD (<60 MB) or run locally on your PC.`
      );
    }
    throw new Error(text.replace(/<[^>]+>/g, ' ').trim().slice(0, 220) || `Request failed (${res.status})`);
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
    const finish = (files: File[]) => {
      if (settled) return;
      settled = true;
      if (input.parentNode) input.parentNode.removeChild(input);
      resolve(files);
    };

    input.addEventListener('change', () => {
      finish(Array.from(input.files || []));
    });

    input.addEventListener('cancel', () => {
      finish([]);
    });

    window.addEventListener(
      'focus',
      () => {
        setTimeout(() => {
          if (!settled) {
            const current = Array.from(input.files || []);
            if (current.length > 0) finish(current);
            else finish([]);
          }
        }, 2500);
      },
      { once: true }
    );

    input.click();
  });
}

const UPLOAD_CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB chunks avoid proxy/connection drops

function sendChunkXhr(
  url: string,
  blob: Blob,
  fileName: string,
  onChunkProgress?: (loaded: number) => void
): Promise<{ filePath?: string; folderPath?: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.timeout = 120000;

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onChunkProgress) {
        onChunkProgress(ev.loaded);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as { filePath?: string; folderPath?: string });
        } catch {
          reject(new Error(`Unexpected response reading ${fileName}`));
        }
      } else {
        reject(new Error(`Failed to load ${fileName} (HTTP ${xhr.status}): ${xhr.responseText || 'Server error'}`));
      }
    };

    xhr.onerror = () => {
      const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
      reject(
        new Error(
          isLocal
            ? `Local EasyAlbum server stopped or could not read ${fileName}. Run "Launch EasyAlbum Studio.bat" or keep localhost:5173 running.`
            : `Upload connection interrupted for ${fileName}. If you want 100% offline use without internet, open the Desktop App (Launch EasyAlbum Studio.bat) or localhost:5173.`
        )
      );
    };
    xhr.ontimeout = () => reject(new Error(`Timed out sending ${fileName}.`));
    xhr.send(blob);
  });
}

export async function uploadBrowserFileWithProgress(
  file: File,
  onProgress?: (pct: number, loadedBytes: number, totalBytes: number) => void,
  extraQuery?: { batch?: string; rel?: string }
): Promise<string> {
  const totalBytes = Math.max(1, file.size);
  const totalChunks = Math.max(1, Math.ceil(totalBytes / UPLOAD_CHUNK_SIZE));
  const uploadId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const extraQs =
    (extraQuery?.batch ? `&batch=${encodeURIComponent(extraQuery.batch)}` : '') +
    (extraQuery?.rel ? `&rel=${encodeURIComponent(extraQuery.rel)}` : '');

  if (totalChunks === 1) {
    const data = await sendChunkXhr(
      `/api/upload?name=${encodeURIComponent(file.name)}${extraQs}`,
      file,
      file.name,
      (loaded) => onProgress?.(Math.round((loaded / totalBytes) * 100), loaded, totalBytes)
    );
    return data.folderPath && extraQuery?.batch ? data.folderPath : data.filePath || '';
  }

  let finalPath = '';
  let finalFolderPath = '';
  for (let i = 0; i < totalChunks; i++) {
    const start = i * UPLOAD_CHUNK_SIZE;
    const end = Math.min(totalBytes, start + UPLOAD_CHUNK_SIZE);
    const slice = file.slice(start, end);
    const url = `/api/upload?name=${encodeURIComponent(file.name)}&uploadId=${encodeURIComponent(
      uploadId
    )}&chunkIndex=${i}&totalChunks=${totalChunks}${extraQs}`;

    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await sendChunkXhr(url, slice, file.name, (chunkLoaded) => {
          const overall = Math.min(totalBytes, start + chunkLoaded);
          onProgress?.(Math.round((overall / totalBytes) * 100), overall, totalBytes);
        });
        if (res.filePath) finalPath = res.filePath;
        if (res.folderPath) finalFolderPath = res.folderPath;
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < 2) await new Promise((r) => setTimeout(r, 600));
      }
    }
    if (lastErr) throw lastErr;
  }

  onProgress?.(100, totalBytes, totalBytes);
  return extraQuery?.batch && finalFolderPath ? finalFolderPath : finalPath;
}

async function uploadBrowserFiles(files: File[]): Promise<string[]> {
  const uploadedPaths: string[] = [];
  for (const file of files) {
    uploadedPaths.push(await uploadBrowserFileWithProgress(file));
  }
  return uploadedPaths;
}

const progressListeners = new Set<(ev: ExportProgressEvent) => void>();
const psdImportListeners = new Set<(ev: BatchPsdImportProgress) => void>();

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
    const rawExts = (opts.filters || []).flatMap((f) =>
      f.extensions.flatMap((e) => [`.${e.toLowerCase()}`, `.${e.toUpperCase()}`])
    );
    const hasImagesOnly =
      opts.filters?.some((f) => f.extensions.some((e) => /^(jpe?g|png|webp)$/i.test(e))) &&
      !opts.filters?.some((f) => f.extensions.some((e) => /^psd$/i.test(e)));
    const accept = hasImagesOnly ? `image/*,${rawExts.join(',')}` : rawExts.join(',');
    const files = await selectBrowserFiles({
      accept,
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
  inspectTemplatePsd: (templateId) =>
    apiFetch('/api/templates/inspect-existing', {
      method: 'POST',
      body: JSON.stringify({ templateId }),
    }),
  importMarketPsd: (params) =>
    apiFetch('/api/templates/import-market-psd', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
  importMarketPsdFolder: async (folderPath, defaultOccasion) => {
    const timer = window.setInterval(async () => {
      try {
        const p = await apiFetch<BatchPsdImportProgress | null>('/api/templates/import-progress');
        if (p) {
          psdImportListeners.forEach((cb) => cb(p));
        }
      } catch {
        // ignore polling error
      }
    }, 350);
    try {
      return await apiFetch('/api/templates/import-market-psd-folder', {
        method: 'POST',
        body: JSON.stringify({ folderPath, defaultOccasion }),
      });
    } finally {
      window.clearInterval(timer);
    }
  },
  onPsdImportProgress: (cb) => {
    psdImportListeners.add(cb);
    return () => {
      psdImportListeners.delete(cb);
    };
  },
  deleteTemplate: async (templateId) => {
    const res = await apiFetch<{ ok: boolean }>('/api/templates/delete', {
      method: 'POST',
      body: JSON.stringify({ templateId }),
    });
    return res.ok;
  },
  updateTemplateMeta: (params) =>
    apiFetch('/api/templates/update', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
  redetectTemplateSlots: (templateId, overrideSelectedLayerIds, customRects, overrideHiddenLayerIds) =>
    apiFetch('/api/templates/redetect-slots', {
      method: 'POST',
      body: JSON.stringify({
        templateId,
        overrideSelectedLayerIds,
        customRects,
        overrideHiddenLayerIds,
      }),
    }),
  hideWatermarkAcrossMatchingPsds: (templateId, layerId) =>
    apiFetch('/api/templates/hide-watermark-batch', {
      method: 'POST',
      body: JSON.stringify({ templateId, layerId }),
    }),
  unpackTemplateElements: (templateId) =>
    apiFetch('/api/templates/unpack-elements', {
      method: 'POST',
      body: JSON.stringify({ templateId }),
    }),
  applySheetFixesToTemplate: (templateId, sheet) =>
    apiFetch('/api/templates/apply-sheet-fixes', {
      method: 'POST',
      body: JSON.stringify({ templateId, sheet }),
    }),
  deduplicateTemplates: () =>
    apiFetch('/api/templates/deduplicate', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  listFonts: () => apiFetch('/api/fonts'),
  installFonts: (filePaths) =>
    apiFetch('/api/fonts/install', {
      method: 'POST',
      body: JSON.stringify({ filePaths }),
    }),
  deleteFont: async (fileName) => {
    const res = await apiFetch<{ ok: boolean }>('/api/fonts/delete', {
      method: 'POST',
      body: JSON.stringify({ fileName }),
    });
    return res.ok;
  },
  getAuthStatus: () => apiFetch('/api/auth/status'),
  setupAdminPassword: async (password) => {
    try {
      await apiFetch('/api/auth/setup-admin', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Setup failed' };
    }
  },
  login: async (name, password) => {
    try {
      return await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ name, password }),
      });
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Login failed' };
    }
  },
  requestAccess: async (params) => {
    try {
      await apiFetch('/api/auth/request-access', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Request failed' };
    }
  },
  logout: async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  },
  listAccessUsers: () => apiFetch('/api/auth/admin/users'),
  createApprovedUser: (params) =>
    apiFetch('/api/auth/admin/create-user', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
  setAccessUserStatus: (userId, status) =>
    apiFetch('/api/auth/admin/user-status', {
      method: 'POST',
      body: JSON.stringify({ userId, status }),
    }),
  deleteAccessUser: (userId) =>
    apiFetch('/api/auth/admin/delete-user', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),
  changeAdminPassword: async (newPassword) => {
    try {
      await apiFetch('/api/auth/admin/password', {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to update password' };
    }
  },
  setRequireLoginOnLocalhost: async (enabled) => {
    const res = await apiFetch<{ requireOnLocalhost: boolean }>('/api/auth/admin/localhost-lock', {
      method: 'POST',
      body: JSON.stringify({ enabled }),
    });
    return res.requireOnLocalhost;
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
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      folderPath = await uploadBrowserFileWithProgress(file, undefined, { batch: batchId, rel });
    }
    return folderPath;
  }
  const entered = window.prompt(title || 'Enter full Windows folder path:', 'C:\\Users');
  return entered ? entered.trim() : null;
};

export const albumApi: DesktopApi =
  typeof window !== 'undefined' && window.albumApi ? window.albumApi : browserApi;
