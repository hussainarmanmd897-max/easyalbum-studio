import { contextBridge, ipcRenderer } from 'electron';
import {
  AlbumProject,
  AlbumSheet,
  AlbumTemplate,
  AppSettings,
  BatchPsdImportProgress,
  CustomFontItem,
  ExportProgressEvent,
  ExportRequest,
  ExportResultItem,
  OccasionCategory,
  ParsedPsdInspection,
  PhotoItem,
  SkinSmoothLevel,
} from '../shared/types';
import type { PsBridgeResult } from '../main/photoshopBridge';
import type { ImportMarketPsdParams } from '../main/psdEngine';

export interface DesktopApi {
  getSettings: () => Promise<AppSettings>;
  saveSettings: (settings: AppSettings) => Promise<AppSettings>;
  detectPhotoshop: () => Promise<string>;
  pickFolder: (title?: string) => Promise<string | null>;
  pickFiles: (opts: {
    title?: string;
    filters?: Array<{ name: string; extensions: string[] }>;
    multi?: boolean;
  }) => Promise<string[]>;
  importPhotoFolder: (folderPath: string, occasion: OccasionCategory) => Promise<PhotoItem[]>;
  importPhotoFiles: (filePaths: string[], occasion: OccasionCategory) => Promise<PhotoItem[]>;
  listTemplates: () => Promise<AlbumTemplate[]>;
  inspectPsd: (psdPath: string) => Promise<ParsedPsdInspection>;
  importMarketPsd: (params: ImportMarketPsdParams) => Promise<AlbumTemplate>;
  importMarketPsdFolder: (
    folderPath: string,
    defaultOccasion?: OccasionCategory
  ) => Promise<{ imported: AlbumTemplate[]; skipped: Array<{ file: string; reason: string }> }>;
  deleteTemplate: (templateId: string) => Promise<boolean>;
  onPsdImportProgress: (cb: (ev: BatchPsdImportProgress) => void) => () => void;
  listFonts: () => Promise<CustomFontItem[]>;
  installFonts: (filePaths: string[]) => Promise<CustomFontItem[]>;
  deleteFont: (fileName: string) => Promise<boolean>;
  saveSheetAsTemplate: (params: {
    sheet: AlbumSheet;
    baseTemplate: AlbumTemplate;
    name: string;
    occasion: OccasionCategory;
    sizePresetId: string;
  }) => Promise<AlbumTemplate>;
  listProjects: () => Promise<AlbumProject[]>;
  saveProject: (project: AlbumProject) => Promise<AlbumProject>;
  deleteProject: (projectId: string) => Promise<boolean>;
  batchExport: (req: ExportRequest) => Promise<ExportResultItem[]>;
  onExportProgress: (cb: (ev: ExportProgressEvent) => void) => () => void;
  openPath: (targetPath: string) => Promise<boolean>;
  showInFolder: (targetPath: string) => Promise<boolean>;
  openInPhotoshop: (filePath: string) => Promise<{ ok: boolean; method?: string; error?: string }>;
  alignPhotoshopSplitScreen: () => Promise<{ ok: boolean; message: string }>;
  psSendTemplateWithPhotos: (
    template: AlbumTemplate,
    photoPaths: string[]
  ) => Promise<PsBridgeResult>;
  psPlaceSinglePhoto: (photoPath: string, slotNameHint?: string) => Promise<PsBridgeResult>;
  psAiCorrection: (params: {
    skinSmooth: SkinSmoothLevel;
    autoColor: boolean;
  }) => Promise<PsBridgeResult>;
  psSaveActiveSheet: (params: {
    outputDir: string;
    baseName: string;
    jpegQuality?: number;
  }) => Promise<PsBridgeResult>;
}

const api: DesktopApi = {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  detectPhotoshop: () => ipcRenderer.invoke('settings:detectPhotoshop'),
  pickFolder: (title) => ipcRenderer.invoke('dialog:pickFolder', title),
  pickFiles: (opts) => ipcRenderer.invoke('dialog:pickFiles', opts),
  importPhotoFolder: (folderPath, occasion) =>
    ipcRenderer.invoke('photos:importFolder', folderPath, occasion),
  importPhotoFiles: (filePaths, occasion) =>
    ipcRenderer.invoke('photos:importFiles', filePaths, occasion),
  listTemplates: () => ipcRenderer.invoke('templates:list'),
  inspectPsd: (psdPath) => ipcRenderer.invoke('templates:inspectPsd', psdPath),
  importMarketPsd: (params) => ipcRenderer.invoke('templates:importMarketPsd', params),
  importMarketPsdFolder: (folderPath, defaultOccasion) =>
    ipcRenderer.invoke('templates:importMarketPsdFolder', folderPath, defaultOccasion),
  deleteTemplate: (templateId) => ipcRenderer.invoke('templates:delete', templateId),
  onPsdImportProgress: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, ev: BatchPsdImportProgress) => cb(ev);
    ipcRenderer.on('templates:importProgress', listener);
    return () => ipcRenderer.removeListener('templates:importProgress', listener);
  },
  listFonts: () => ipcRenderer.invoke('fonts:list'),
  installFonts: (filePaths) => ipcRenderer.invoke('fonts:install', filePaths),
  deleteFont: (fileName) => ipcRenderer.invoke('fonts:delete', fileName),
  saveSheetAsTemplate: (params) => ipcRenderer.invoke('templates:saveFromSheet', params),
  listProjects: () => ipcRenderer.invoke('projects:list'),
  saveProject: (project) => ipcRenderer.invoke('projects:save', project),
  deleteProject: (projectId) => ipcRenderer.invoke('projects:delete', projectId),
  batchExport: (req) => ipcRenderer.invoke('export:batch', req),
  onExportProgress: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, ev: ExportProgressEvent) => cb(ev);
    ipcRenderer.on('export:progress', listener);
    return () => ipcRenderer.removeListener('export:progress', listener);
  },
  openPath: (targetPath) => ipcRenderer.invoke('shell:openPath', targetPath),
  showInFolder: (targetPath) => ipcRenderer.invoke('shell:showInFolder', targetPath),
  openInPhotoshop: (filePath) => ipcRenderer.invoke('photoshop:openFile', filePath),
  alignPhotoshopSplitScreen: () => ipcRenderer.invoke('photoshop:alignSplitScreen'),
  psSendTemplateWithPhotos: (template, photoPaths) =>
    ipcRenderer.invoke('photoshop:sendTemplateWithPhotos', template, photoPaths),
  psPlaceSinglePhoto: (photoPath, slotNameHint) =>
    ipcRenderer.invoke('photoshop:placeSinglePhoto', photoPath, slotNameHint),
  psAiCorrection: (params) => ipcRenderer.invoke('photoshop:aiCorrection', params),
  psSaveActiveSheet: (params) => ipcRenderer.invoke('photoshop:saveActiveSheet', params),
};

contextBridge.exposeInMainWorld('albumApi', api);
