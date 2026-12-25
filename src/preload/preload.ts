import { contextBridge, ipcRenderer } from 'electron';
import {
  AccessUserPublic,
  AccessUserStatus,
  AlbumProject,
  AlbumSheet,
  AlbumTemplate,
  AppSettings,
  AuthStatus,
  BatchPsdImportProgress,
  CustomFontItem,
  CustomSlotRect,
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
  inspectTemplatePsd: (templateId: string) => Promise<ParsedPsdInspection | null>;
  importMarketPsd: (params: ImportMarketPsdParams) => Promise<AlbumTemplate>;
  importMarketPsdFolder: (
    folderPath: string,
    defaultOccasion?: OccasionCategory
  ) => Promise<{ imported: AlbumTemplate[]; skipped: Array<{ file: string; reason: string }> }>;
  deleteTemplate: (templateId: string) => Promise<boolean>;
  updateTemplateMeta: (params: {
    templateId: string;
    name?: string;
    categoryLabel?: string;
    occasion?: OccasionCategory;
  }) => Promise<AlbumTemplate | null>;
  redetectTemplateSlots: (
    templateId: string,
    overrideSelectedLayerIds?: string[],
    customRects?: CustomSlotRect[],
    overrideHiddenLayerIds?: string[]
  ) => Promise<AlbumTemplate | null>;
  hideWatermarkAcrossMatchingPsds: (
    templateId: string,
    layerId: string
  ) => Promise<{ updatedTemplates: AlbumTemplate[]; updatedCount: number }>;
  unpackTemplateElements: (templateId: string) => Promise<AlbumTemplate | null>;
  applySheetFixesToTemplate: (
    templateId: string,
    sheet: AlbumSheet
  ) => Promise<{ template: AlbumTemplate | null; updatedProjects: number; updatedSheets: number }>;
  deduplicateTemplates: () => Promise<{
    removedCount: number;
    keptCount: number;
    groups: Array<{ keptName: string; removedNames: string[] }>;
    remappedIds: Record<string, string>;
  }>;
  onPsdImportProgress: (cb: (ev: BatchPsdImportProgress) => void) => () => void;
  listFonts: () => Promise<CustomFontItem[]>;
  installFonts: (filePaths: string[]) => Promise<CustomFontItem[]>;
  deleteFont: (fileName: string) => Promise<boolean>;
  getAuthStatus: () => Promise<AuthStatus>;
  setupAdminPassword: (password: string) => Promise<{ ok: boolean; error?: string }>;
  login: (name: string, password: string) => Promise<{ ok: boolean; role?: 'admin' | 'member'; userName?: string; error?: string }>;
  requestAccess: (params: { name: string; password: string; note?: string }) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  listAccessUsers: () => Promise<AccessUserPublic[]>;
  createApprovedUser: (params: { name: string; password: string; note?: string }) => Promise<AccessUserPublic[]>;
  setAccessUserStatus: (userId: string, status: AccessUserStatus) => Promise<AccessUserPublic[]>;
  deleteAccessUser: (userId: string) => Promise<AccessUserPublic[]>;
  changeAdminPassword: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  setRequireLoginOnLocalhost: (enabled: boolean) => Promise<boolean>;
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
  inspectTemplatePsd: (templateId) => ipcRenderer.invoke('templates:inspectExisting', templateId),
  importMarketPsd: (params) => ipcRenderer.invoke('templates:importMarketPsd', params),
  importMarketPsdFolder: (folderPath, defaultOccasion) =>
    ipcRenderer.invoke('templates:importMarketPsdFolder', folderPath, defaultOccasion),
  deleteTemplate: (templateId) => ipcRenderer.invoke('templates:delete', templateId),
  updateTemplateMeta: (params) => ipcRenderer.invoke('templates:updateMeta', params),
  redetectTemplateSlots: (templateId, overrideSelectedLayerIds, customRects, overrideHiddenLayerIds) =>
    ipcRenderer.invoke(
      'templates:redetectSlots',
      templateId,
      overrideSelectedLayerIds,
      customRects,
      overrideHiddenLayerIds
    ),
  hideWatermarkAcrossMatchingPsds: (templateId, layerId) =>
    ipcRenderer.invoke('templates:hideWatermarkBatch', templateId, layerId),
  unpackTemplateElements: (templateId) =>
    ipcRenderer.invoke('templates:unpackElements', templateId),
  applySheetFixesToTemplate: (templateId, sheet) =>
    ipcRenderer.invoke('templates:applySheetFixes', templateId, sheet),
  deduplicateTemplates: () => ipcRenderer.invoke('templates:deduplicate'),
  onPsdImportProgress: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, ev: BatchPsdImportProgress) => cb(ev);
    ipcRenderer.on('templates:importProgress', listener);
    return () => ipcRenderer.removeListener('templates:importProgress', listener);
  },
  listFonts: () => ipcRenderer.invoke('fonts:list'),
  installFonts: (filePaths) => ipcRenderer.invoke('fonts:install', filePaths),
  deleteFont: (fileName) => ipcRenderer.invoke('fonts:delete', fileName),
  getAuthStatus: () => ipcRenderer.invoke('auth:status'),
  setupAdminPassword: (password) => ipcRenderer.invoke('auth:setupAdmin', password),
  login: (name, password) => ipcRenderer.invoke('auth:login', name, password),
  requestAccess: (params) => ipcRenderer.invoke('auth:requestAccess', params),
  logout: () => ipcRenderer.invoke('auth:logout'),
  listAccessUsers: () => ipcRenderer.invoke('auth:listUsers'),
  createApprovedUser: (params) => ipcRenderer.invoke('auth:createUser', params),
  setAccessUserStatus: (userId, status) => ipcRenderer.invoke('auth:setUserStatus', userId, status),
  deleteAccessUser: (userId) => ipcRenderer.invoke('auth:deleteUser', userId),
  changeAdminPassword: (newPassword) => ipcRenderer.invoke('auth:changeAdminPassword', newPassword),
  setRequireLoginOnLocalhost: (enabled) => ipcRenderer.invoke('auth:setLocalhostLock', enabled),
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
