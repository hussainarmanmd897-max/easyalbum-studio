import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  net,
  protocol,
  screen,
  shell,
} from 'electron';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { pathToFileURL } from 'url';
import {
  AccessUserStatus,
  AlbumProject,
  AlbumSheet,
  AlbumTemplate,
  AppSettings,
  ExportRequest,
  OccasionCategory,
} from '../shared/types';
import {
  createApprovedMember,
  deleteMember,
  getAuthSettingsSummary,
  listAccessUsers,
  setRequireLoginOnLocalhost,
  setupInitialAdminPassword,
  updateAdminPassword,
  updateMemberStatus,
} from './authStore';
import {
  ensureAppDirs,
  loadSettings,
  saveSettings,
  detectPhotoshopExecutable,
} from './paths';
import {
  deleteCustomFont,
  installCustomFontFiles,
  registerAllCustomFonts,
} from './fontEngine';
import {
  collectImagesFromFolder,
  importPhotoFile,
} from './photoEngine';
import {
  applySheetFixesToTemplate,
  batchImportMarketPsdFolder,
  deleteTemplateById,
  ensureBuiltinTemplates,
  findAndRemoveDuplicatePsds,
  hideLayerAcrossMatchingPsds,
  importMarketPsdTemplate,
  ImportMarketPsdParams,
  inspectExistingTemplatePsd,
  inspectMarketPsd,
  listAllTemplates,
  redetectAllMarketPsds,
  redetectTemplateSlotsInPlace,
  saveSheetAsTemplate,
  unpackTemplateDesignElements,
  updateTemplateMeta,
} from './psdEngine';
import { deleteProject, listProjects, saveProject } from './projectStore';
import { batchExportSheets } from './exportEngine';
import {
  alignPhotoshopWindowTopHalf,
  placePhotoIntoActivePhotoshopFrame,
  runAiCorrectionInPhotoshop,
  saveActivePhotoshopDocumentAsJpegAndPsd,
  sendTemplateAndPhotosToPhotoshop,
} from './photoshopBridge';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      bypassCSP: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#09090b',
    title: 'EasyAlbum Studio',
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
  const isDevFlag = process.argv.includes('--dev') || !!process.env.VITE_DEV_SERVER_URL;
  if (!app.isPackaged && isDevFlag) {
    mainWindow.loadURL(devUrl).catch(() => {
      mainWindow?.loadFile(path.join(__dirname, '../../dist/index.html'));
    });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }
}

app.whenReady().then(async () => {
  ensureAppDirs();
  ensureBuiltinTemplates().catch(() => { });

  // Serve local photos, thumbnails, and template PNGs safely to renderer
  protocol.handle('media', (request) => {
    const url = new URL(request.url);
    const filePath = decodeURIComponent(url.searchParams.get('path') || '');
    if (!filePath || !fs.existsSync(filePath)) {
      return new Response('Not found', { status: 404 });
    }
    return net.fetch(pathToFileURL(filePath).toString());
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ============================================================================
// IPC Handlers
// ============================================================================

ipcMain.handle('settings:get', () => loadSettings());

ipcMain.handle('settings:save', (_e, settings: AppSettings) => {
  saveSettings(settings);
  return loadSettings();
});

ipcMain.handle('settings:detectPhotoshop', () => detectPhotoshopExecutable());

ipcMain.handle('dialog:pickFolder', async (_e, title?: string) => {
  const res = await dialog.showOpenDialog({
    title: title || 'Select Folder',
    properties: ['openDirectory'],
  });
  return res.canceled ? null : res.filePaths[0];
});

ipcMain.handle('dialog:pickFiles', async (_e, opts: { title?: string; filters?: Electron.FileFilter[]; multi?: boolean }) => {
  const props: Array<'openFile' | 'multiSelections'> = ['openFile'];
  if (opts.multi) props.push('multiSelections');
  const res = await dialog.showOpenDialog({
    title: opts.title || 'Select Files',
    filters: opts.filters,
    properties: props,
  });
  return res.canceled ? [] : res.filePaths;
});

ipcMain.handle('photos:importFolder', async (_e, folderPath: string, occasion: OccasionCategory) => {
  const files = collectImagesFromFolder(folderPath, true);
  const items = [];
  for (const f of files) {
    const item = await importPhotoFile(f, occasion);
    if (item) items.push(item);
  }
  return items;
});

ipcMain.handle('photos:importFiles', async (_e, filePaths: string[], occasion: OccasionCategory) => {
  const items = [];
  for (const f of filePaths) {
    const item = await importPhotoFile(f, occasion);
    if (item) items.push(item);
  }
  return items;
});

ipcMain.handle('templates:list', async () => {
  return listAllTemplates();
});

ipcMain.handle('templates:inspectPsd', async (_e, psdPath: string) => {
  return inspectMarketPsd(psdPath);
});

ipcMain.handle('templates:importMarketPsd', async (_e, params: ImportMarketPsdParams) => {
  return importMarketPsdTemplate(params);
});

ipcMain.handle(
  'templates:importMarketPsdFolder',
  async (event, folderPath: string, defaultOccasion: OccasionCategory) => {
    return batchImportMarketPsdFolder(folderPath, defaultOccasion, (progress) => {
      event.sender.send('templates:importProgress', progress);
    });
  }
);

ipcMain.handle('templates:delete', async (_e, templateId: string) => {
  return deleteTemplateById(templateId);
});

ipcMain.handle(
  'templates:updateMeta',
  (_e, params: { templateId: string; name?: string; categoryLabel?: string; occasion?: OccasionCategory }) => {
    return updateTemplateMeta(params);
  }
);

ipcMain.handle(
  'templates:inspectExisting',
  (_e, templateId: string) => {
    return inspectExistingTemplatePsd(templateId);
  }
);

ipcMain.handle(
  'templates:redetectSlots',
  (
    _e,
    templateId: string,
    overrideSelectedLayerIds?: string[],
    customRects?: import('../shared/types').CustomSlotRect[],
    overrideHiddenLayerIds?: string[]
  ) => {
    return redetectTemplateSlotsInPlace(
      templateId,
      overrideSelectedLayerIds,
      customRects,
      overrideHiddenLayerIds
    );
  }
);

ipcMain.handle(
  'templates:hideWatermarkBatch',
  (_e, templateId: string, layerId: string) => {
    return hideLayerAcrossMatchingPsds(templateId, layerId);
  }
);

ipcMain.handle(
  'templates:unpackElements',
  (_e, templateId: string) => {
    return unpackTemplateDesignElements(templateId);
  }
);

ipcMain.handle(
  'templates:applySheetFixes',
  (_e, templateId: string, sheet: import('../shared/types').AlbumSheet) => {
    return applySheetFixesToTemplate(templateId, sheet);
  }
);

ipcMain.handle('templates:deduplicate', () => {
  return findAndRemoveDuplicatePsds();
});

ipcMain.handle('templates:redetectAll', () => {
  return redetectAllMarketPsds();
});

ipcMain.handle('fonts:list', () => registerAllCustomFonts());
ipcMain.handle('fonts:install', (_e, filePaths: string[]) => installCustomFontFiles(filePaths));
ipcMain.handle('fonts:delete', (_e, fileName: string) => deleteCustomFont(fileName));

ipcMain.handle('auth:status', () => {
  const summary = getAuthSettingsSummary();
  return {
    authRequired: false,
    isRemoteRequest: false,
    adminConfigured: summary.adminConfigured,
    authenticated: true,
    role: 'admin',
    userName: 'Desktop Studio Owner',
    pendingCount: summary.pendingCount,
    requireOnLocalhost: summary.requireOnLocalhost,
  };
});
ipcMain.handle('auth:setupAdmin', (_e, password: string) => setupInitialAdminPassword(password));
ipcMain.handle('auth:login', () => ({ ok: true, role: 'admin', userName: 'Desktop Studio Owner' }));
ipcMain.handle('auth:requestAccess', () => ({ ok: true }));
ipcMain.handle('auth:logout', () => { });
ipcMain.handle('auth:listUsers', () => listAccessUsers());
ipcMain.handle('auth:createUser', (_e, params: { name: string; password: string; note?: string }) => {
  const r = createApprovedMember(params);
  if (!r.ok) throw new Error(r.error || 'Failed to create user');
  return listAccessUsers();
});
ipcMain.handle('auth:setUserStatus', (_e, userId: string, status: AccessUserStatus) =>
  updateMemberStatus(userId, status)
);
ipcMain.handle('auth:deleteUser', (_e, userId: string) => deleteMember(userId));
ipcMain.handle('auth:changeAdminPassword', (_e, newPassword: string) => updateAdminPassword(newPassword));
ipcMain.handle('auth:setLocalhostLock', (_e, enabled: boolean) => setRequireLoginOnLocalhost(enabled));

ipcMain.handle(
  'templates:saveFromSheet',
  async (
    _e,
    params: {
      sheet: AlbumSheet;
      baseTemplate: AlbumTemplate;
      name: string;
      occasion: OccasionCategory;
      sizePresetId: string;
    }
  ) => {
    return saveSheetAsTemplate(params);
  }
);

ipcMain.handle('projects:list', () => listProjects());

ipcMain.handle('projects:save', (_e, project: AlbumProject) => saveProject(project));

ipcMain.handle('projects:delete', (_e, projectId: string) => deleteProject(projectId));

ipcMain.handle('export:batch', async (event, req: ExportRequest) => {
  const templates = await listAllTemplates();
  const byId = new Map<string, AlbumTemplate>(templates.map((t) => [t.id, t]));
  return batchExportSheets(req, byId, (progress) => {
    event.sender.send('export:progress', progress);
  });
});

ipcMain.handle('shell:openPath', async (_e, targetPath: string) => {
  if (fs.existsSync(targetPath)) {
    await shell.openPath(targetPath);
    return true;
  }
  return false;
});

ipcMain.handle('shell:showInFolder', (_e, targetPath: string) => {
  if (fs.existsSync(targetPath)) {
    shell.showItemInFolder(targetPath);
    return true;
  }
  return false;
});

ipcMain.handle('photoshop:openFile', async (_e, filePath: string) => {
  if (!fs.existsSync(filePath)) {
    return { ok: false, error: 'File does not exist.' };
  }
  const settings = loadSettings();
  const exe = settings.photoshopExePath || detectPhotoshopExecutable();
  if (exe && fs.existsSync(exe)) {
    const child = spawn(exe, [filePath], { detached: true, stdio: 'ignore' });
    child.unref();
    return { ok: true, method: 'photoshop-exe' };
  }
  // Fallback to Windows default file association for .psd
  const err = await shell.openPath(filePath);
  if (err) {
    return { ok: false, error: err };
  }
  return { ok: true, method: 'os-default' };
});

ipcMain.handle('photoshop:alignSplitScreen', async () => {
  const workArea = screen.getPrimaryDisplay().workArea;
  const topHeight = Math.round(workArea.height * 0.58);
  const bottomHeight = workArea.height - topHeight;
  if (mainWindow) {
    mainWindow.unmaximize();
    mainWindow.setBounds({
      x: workArea.x,
      y: workArea.y + topHeight,
      width: workArea.width,
      height: bottomHeight,
    });
  }
  return alignPhotoshopWindowTopHalf(topHeight, workArea.width, workArea.x, workArea.y);
});

ipcMain.handle(
  'photoshop:sendTemplateWithPhotos',
  async (_e, template: AlbumTemplate, photoPaths: string[]) => {
    return sendTemplateAndPhotosToPhotoshop({ template, photoPaths });
  }
);

ipcMain.handle(
  'photoshop:placeSinglePhoto',
  async (_e, photoPath: string, slotNameHint?: string) => {
    return placePhotoIntoActivePhotoshopFrame(photoPath, slotNameHint);
  }
);

ipcMain.handle(
  'photoshop:aiCorrection',
  async (_e, params: { skinSmooth: 'none' | 'light' | 'medium' | 'heavy'; autoColor: boolean }) => {
    return runAiCorrectionInPhotoshop(params);
  }
);

ipcMain.handle(
  'photoshop:saveActiveSheet',
  async (_e, params: { outputDir: string; baseName: string; jpegQuality?: number }) => {
    return saveActivePhotoshopDocumentAsJpegAndPsd(params);
  }
);