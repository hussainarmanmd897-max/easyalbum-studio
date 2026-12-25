import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import sharp from 'sharp';
import { pipeline } from 'stream/promises';
import { v4 as uuidv4 } from 'uuid';
import { batchExportSheets } from '../main/exportEngine';
import {
  createApprovedMember,
  deleteMember,
  getAuthSettingsSummary,
  listAccessUsers,
  loginWithCredentials,
  setRequireLoginOnLocalhost,
  updateAdminPassword,
  updateMemberStatus,
  verifySessionToken,
} from '../main/authStore';
import {
  detectPhotoshopExecutable,
  ensureAppDirs,
  getDataRoot,
  getThumbnailsDir,
  getUploadsDir,
  loadSettings,
  saveSettings,
} from '../main/paths';
import {
  deleteCustomFont,
  installCustomFontFiles,
  registerAllCustomFonts,
} from '../main/fontEngine';
import { collectImagesFromFolder, importPhotoFile } from '../main/photoEngine';
import { deleteProject, listProjects, saveProject } from '../main/projectStore';
import {
  alignPhotoshopWindowTopHalf,
  placePhotoIntoActivePhotoshopFrame,
  runAiCorrectionInPhotoshop,
  saveActivePhotoshopDocumentAsJpegAndPsd,
  sendTemplateAndPhotosToPhotoshop,
} from '../main/photoshopBridge';
import {
  applySheetFixesToTemplate,
  batchImportMarketPsdFolder,
  deleteTemplateById,
  ensureBuiltinTemplates,
  findAndRemoveDuplicatePsds,
  hideLayerAcrossMatchingPsds,
  importMarketPsdTemplate,
  inspectExistingTemplatePsd,
  inspectMarketPsd,
  listAllTemplates,
  redetectAllMarketPsds,
  redetectTemplateSlotsInPlace,
  saveSheetAsTemplate,
  unpackTemplateDesignElements,
  updateTemplateMeta,
} from '../main/psdEngine';
import {
  AccessUserStatus,
  AlbumTemplate,
  BatchPsdImportProgress,
  CustomSlotRect,
  ExportProgressEvent,
  OccasionCategory,
} from '../shared/types';

const PORT = Number(process.env.PORT || 5173);
const HOST = process.env.HOST || undefined;
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readBodyBuffer(req: http.IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function readJsonBody<T>(req: http.IncomingMessage): Promise<T> {
  const buf = await readBodyBuffer(req);
  return JSON.parse(buf.toString('utf-8')) as T;
}

const SESSION_COOKIE_NAME = 'easyalbum_session';

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function isRemoteNetworkRequest(req: http.IncomingMessage): boolean {
  if (process.env.RENDER) return true;
  if (req.headers['x-forwarded-for'] || req.headers['x-forwarded-host']) return true;
  const rawHost = String(req.headers.host || '').split(':')[0].trim().toLowerCase();
  const isLoopbackHost =
    rawHost === 'localhost' || rawHost === '127.0.0.1' || rawHost === '::1' || rawHost === '[::1]';
  if (!isLoopbackHost) return true;
  const addr = String(req.socket.remoteAddress || '').toLowerCase();
  const isLoopbackIp = addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
  return !isLoopbackIp;
}

function buildSessionCookie(token: string, maxAgeSec = 60 * 60 * 24 * 7): string {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

function isInsideDataRoot(targetPath: string): boolean {
  const root = path.resolve(getDataRoot());
  const resolved = path.resolve(targetPath);
  return resolved === root || resolved.startsWith(`${root}${path.sep}`);
}

let latestExportProgress: ExportProgressEvent | null = null;
let latestPsdImportProgress: BatchPsdImportProgress | null = null;
const failedLoginTracker = new Map<string, { count: number; resetAt: number }>();

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
    const pathname = reqUrl.pathname;

    if (pathname === '/api/health' && req.method === 'GET') {
      sendJson(res, 200, { ok: true });
      return;
    }

    const remoteReq = isRemoteNetworkRequest(req);
    const authSummary = getAuthSettingsSummary();
    const authRequired = remoteReq || authSummary.requireOnLocalhost;
    const cookies = parseCookies(req.headers.cookie);
    const session = verifySessionToken(cookies[SESSION_COOKIE_NAME]);

    // Public Auth Endpoints
    if (pathname === '/api/auth/status' && req.method === 'GET') {
      const effectiveRole: 'admin' | 'member' | null = authRequired
        ? session?.role || null
        : session?.role || 'admin';
      const authenticated = authRequired ? !!session : true;
      sendJson(res, 200, {
        authRequired,
        isRemoteRequest: remoteReq,
        adminConfigured: authSummary.adminConfigured,
        authenticated,
        role: authenticated ? effectiveRole : null,
        userName: authenticated ? session?.userName || 'Local Studio Owner' : null,
        pendingCount: effectiveRole === 'admin' ? authSummary.pendingCount : 0,
        requireOnLocalhost: authSummary.requireOnLocalhost,
      });
      return;
    }

    if (pathname === '/api/auth/setup-admin' || pathname === '/api/auth/request-access') {
      sendJson(res, 403, {
        error: 'Pre-configured password mode active. Ask the studio owner for the access password.',
      });
      return;
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const clientKey = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown');
      const now = Date.now();
      const rec = failedLoginTracker.get(clientKey);
      if (rec && rec.resetAt > now && rec.count >= 10) {
        sendJson(res, 429, { error: 'Too many wrong password attempts. Please wait 1 minute.' });
        return;
      }
      const { name, password } = await readJsonBody<{ name?: string; password: string }>(req);
      const r = loginWithCredentials(name || '', password);
      if (!r.ok || !r.token) {
        const nextCount = rec && rec.resetAt > now ? rec.count + 1 : 1;
        failedLoginTracker.set(clientKey, { count: nextCount, resetAt: now + 60_000 });
        sendJson(res, 401, { error: r.error || 'Incorrect password. Ask the studio owner.' });
        return;
      }
      failedLoginTracker.delete(clientKey);
      res.setHeader('Set-Cookie', buildSessionCookie(r.token));
      sendJson(res, 200, { ok: true, role: r.role, userName: r.userName });
      return;
    }

    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      res.setHeader('Set-Cookie', buildSessionCookie('', 0));
      sendJson(res, 200, { ok: true });
      return;
    }

    // Protect ALL API, Upload, Download & Media routes whenever online or Auth enabled
    const isProtectedPath = pathname.startsWith('/api/') || pathname === '/media';
    if (isProtectedPath && authRequired && !session) {
      sendJson(res, 401, { error: 'Password required. Ask the studio owner for access.' });
      return;
    }

    // Admin Access Management Endpoints
    const isAdminSession = !authRequired ? session?.role !== 'member' : session?.role === 'admin';
    if (pathname.startsWith('/api/auth/admin/')) {
      if (!isAdminSession) {
        sendJson(res, 403, { error: 'Owner (Admin) privileges required.' });
        return;
      }
      if (pathname === '/api/auth/admin/users' && req.method === 'GET') {
        sendJson(res, 200, listAccessUsers());
        return;
      }
      if (pathname === '/api/auth/admin/create-user' && req.method === 'POST') {
        const body = await readJsonBody<{ name: string; password: string; note?: string }>(req);
        const r = createApprovedMember(body);
        if (!r.ok) {
          sendJson(res, 400, { error: r.error || 'Failed to create user' });
          return;
        }
        sendJson(res, 200, listAccessUsers());
        return;
      }
      if (pathname === '/api/auth/admin/user-status' && req.method === 'POST') {
        const { userId, status } = await readJsonBody<{ userId: string; status: AccessUserStatus }>(req);
        sendJson(res, 200, updateMemberStatus(userId, status));
        return;
      }
      if (pathname === '/api/auth/admin/delete-user' && req.method === 'POST') {
        const { userId } = await readJsonBody<{ userId: string }>(req);
        sendJson(res, 200, deleteMember(userId));
        return;
      }
      if (pathname === '/api/auth/admin/password' && req.method === 'POST') {
        const { newPassword } = await readJsonBody<{ newPassword: string }>(req);
        const r = updateAdminPassword(newPassword);
        if (!r.ok || !r.token) {
          sendJson(res, 400, { error: r.error || 'Invalid password' });
          return;
        }
        res.setHeader('Set-Cookie', buildSessionCookie(r.token));
        sendJson(res, 200, { ok: true });
        return;
      }
      if (pathname === '/api/auth/admin/localhost-lock' && req.method === 'POST') {
        const { enabled } = await readJsonBody<{ enabled: boolean }>(req);
        const val = setRequireLoginOnLocalhost(enabled);
        sendJson(res, 200, { requireOnLocalhost: val });
        return;
      }
    }

    // Serve local media files (thumbnails, photos, template PNGs) with ETag + fast screen resize cache
    if (pathname === '/media') {
      let filePath = reqUrl.searchParams.get('path') || '';
      const reqW = Number(reqUrl.searchParams.get('w') || 0);
      if (!filePath || !fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('File not found');
        return;
      }
      if (remoteReq && !isInsideDataRoot(filePath)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      if (reqW > 0 && reqW <= 1800 && /\.(jpe?g|png|webp|tiff?|bmp)$/i.test(ext)) {
        const origStat = fs.statSync(filePath);
        const cacheKey = crypto
          .createHash('sha1')
          .update(`${filePath}:${reqW}:${origStat.size}:${origStat.mtimeMs}`)
          .digest('hex')
          .slice(0, 16);
        const cachePath = path.join(getThumbnailsDir(), `ed_${cacheKey}.jpg`);
        if (!fs.existsSync(cachePath)) {
          ensureAppDirs();
          await sharp(filePath, { failOn: 'none' })
            .rotate()
            .resize(reqW, reqW, { fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: 85 })
            .toFile(cachePath);
        }
        filePath = cachePath;
      }

      const stat = fs.statSync(filePath);
      const etag = `W/"${stat.size}-${Math.round(stat.mtimeMs)}"`;
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304);
        res.end();
        return;
      }

      const serveExt = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[serveExt] || 'application/octet-stream',
        'Cache-Control': 'public, max-age=86400',
        ETag: etag,
      });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    // Download exported JPEG / PSD / JSX directly to remote browser
    if (pathname === '/api/download') {
      const filePath = reqUrl.searchParams.get('path') || '';
      if (!filePath || !fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('Exported file not found');
        return;
      }
      if (remoteReq && !isInsideDataRoot(filePath)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      const fileName = path.basename(filePath);
      const ext = path.extname(fileName).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${fileName.replace(/"/g, '')}"`,
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    // Upload raw or chunked file from browser <input type="file"> into local uploads dir
    if (pathname === '/api/upload' && req.method === 'POST') {
      ensureAppDirs();
      const rawName = reqUrl.searchParams.get('name') || `file_${Date.now()}`;
      const rel = reqUrl.searchParams.get('rel') || '';
      const batch = reqUrl.searchParams.get('batch');
      const uploadId = reqUrl.searchParams.get('uploadId');
      const chunkIndex = Number(reqUrl.searchParams.get('chunkIndex') ?? -1);
      const totalChunks = Number(reqUrl.searchParams.get('totalChunks') ?? 0);

      const safeName = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, '_');
      const safeBatch = batch
        ? batch.replace(/[^a-zA-Z0-9._-]/g, '_')
        : uploadId
        ? uploadId.replace(/[^a-zA-Z0-9._-]/g, '_')
        : uuidv4().slice(0, 8);
      const safeRelParts = rel
        .split(/[\\/]/)
        .slice(0, -1)
        .filter((seg) => seg && seg !== '.' && seg !== '..')
        .map((seg) => seg.replace(/[^a-zA-Z0-9 ._-]/g, '_'));
      const batchRoot = path.join(getUploadsDir(), safeBatch);
      const targetDir = safeRelParts.length > 0 ? path.join(batchRoot, ...safeRelParts) : batchRoot;
      fs.mkdirSync(targetDir, { recursive: true });
      const destPath = path.join(targetDir, safeName);

      if (uploadId && totalChunks > 1 && chunkIndex >= 0) {
        const chunkPath = `${destPath}.part.${chunkIndex}`;
        await pipeline(req, fs.createWriteStream(chunkPath));

        if (chunkIndex === totalChunks - 1) {
          const outStream = fs.createWriteStream(destPath);
          for (let i = 0; i < totalChunks; i++) {
            const p = `${destPath}.part.${i}`;
            await pipeline(fs.createReadStream(p), outStream, { end: false });
            fs.unlinkSync(p);
          }
          await new Promise<void>((resolve, reject) => {
            outStream.on('error', reject);
            outStream.end(() => resolve());
          });
          sendJson(res, 200, { filePath: destPath, folderPath: batchRoot, done: true });
        } else {
          sendJson(res, 200, { chunkIndex, done: false });
        }
        return;
      }

      await pipeline(req, fs.createWriteStream(destPath));
      sendJson(res, 200, { filePath: destPath, folderPath: batchRoot, done: true });
      return;
    }

    // Settings
    if (pathname === '/api/settings' && req.method === 'GET') {
      sendJson(res, 200, loadSettings());
      return;
    }
    if (pathname === '/api/settings' && req.method === 'POST') {
      const body = await readJsonBody(req);
      saveSettings(body as any);
      sendJson(res, 200, loadSettings());
      return;
    }
    if (pathname === '/api/settings/detect-photoshop' && req.method === 'GET') {
      sendJson(res, 200, { path: detectPhotoshopExecutable() });
      return;
    }

    // Photos
    if (pathname === '/api/photos/import-folder' && req.method === 'POST') {
      const { folderPath, occasion } = await readJsonBody<{
        folderPath: string;
        occasion: OccasionCategory;
      }>(req);
      const files = collectImagesFromFolder(folderPath, true);
      const items = [];
      for (const f of files) {
        const item = await importPhotoFile(f, occasion);
        if (item) items.push(item);
      }
      sendJson(res, 200, items);
      return;
    }
    if (pathname === '/api/photos/import-files' && req.method === 'POST') {
      const { filePaths, occasion } = await readJsonBody<{
        filePaths: string[];
        occasion: OccasionCategory;
      }>(req);
      const items = [];
      for (const f of filePaths) {
        const item = await importPhotoFile(f, occasion);
        if (item) items.push(item);
      }
      sendJson(res, 200, items);
      return;
    }

    // Templates
    if (pathname === '/api/templates' && req.method === 'GET') {
      sendJson(res, 200, await listAllTemplates());
      return;
    }
    if (pathname === '/api/templates/inspect-psd' && req.method === 'POST') {
      const { psdPath } = await readJsonBody<{ psdPath: string }>(req);
      sendJson(res, 200, await inspectMarketPsd(psdPath));
      return;
    }
    if (pathname === '/api/templates/import-market-psd' && req.method === 'POST') {
      const body = await readJsonBody<any>(req);
      sendJson(res, 200, await importMarketPsdTemplate(body));
      return;
    }
    if (pathname === '/api/templates/import-progress' && req.method === 'GET') {
      sendJson(res, 200, latestPsdImportProgress);
      return;
    }
    if (pathname === '/api/templates/import-market-psd-folder' && req.method === 'POST') {
      const { folderPath, defaultOccasion } = await readJsonBody<{
        folderPath: string;
        defaultOccasion?: OccasionCategory;
      }>(req);
      latestPsdImportProgress = null;
      try {
        const resBatch = await batchImportMarketPsdFolder(folderPath, defaultOccasion, (p) => {
          latestPsdImportProgress = p;
        });
        sendJson(res, 200, resBatch);
      } finally {
        latestPsdImportProgress = null;
        // Clean up temporary browser upload folder after PSDs are copied to templates/<id>/source.psd
        const uploadsRoot = path.resolve(getUploadsDir());
        const resolvedFolder = path.resolve(folderPath);
        if (
          resolvedFolder.startsWith(`${uploadsRoot}${path.sep}`) &&
          fs.existsSync(resolvedFolder)
        ) {
          fs.rmSync(resolvedFolder, { recursive: true, force: true });
        }
      }
      return;
    }
    if (pathname === '/api/templates/delete' && req.method === 'POST') {
      const { templateId } = await readJsonBody<{ templateId: string }>(req);
      sendJson(res, 200, { ok: deleteTemplateById(templateId) });
      return;
    }
    if (pathname === '/api/templates/update' && req.method === 'POST') {
      const body = await readJsonBody<{
        templateId: string;
        name?: string;
        categoryLabel?: string;
        occasion?: OccasionCategory;
      }>(req);
      sendJson(res, 200, updateTemplateMeta(body));
      return;
    }
    if (pathname === '/api/templates/inspect-existing' && req.method === 'POST') {
      const { templateId } = await readJsonBody<{ templateId: string }>(req);
      const inspected = await inspectExistingTemplatePsd(templateId);
      sendJson(res, 200, inspected);
      return;
    }
    if (pathname === '/api/templates/redetect-slots' && req.method === 'POST') {
      const { templateId, overrideSelectedLayerIds, customRects, overrideHiddenLayerIds } =
        await readJsonBody<{
          templateId: string;
          overrideSelectedLayerIds?: string[];
          customRects?: CustomSlotRect[];
          overrideHiddenLayerIds?: string[];
        }>(req);
      const updated = await redetectTemplateSlotsInPlace(
        templateId,
        overrideSelectedLayerIds,
        customRects,
        overrideHiddenLayerIds
      );
      sendJson(res, 200, updated);
      return;
    }
    if (pathname === '/api/templates/hide-watermark-batch' && req.method === 'POST') {
      const { templateId, layerId } = await readJsonBody<{
        templateId: string;
        layerId: string;
      }>(req);
      const resData = await hideLayerAcrossMatchingPsds(templateId, layerId);
      sendJson(res, 200, resData);
      return;
    }
    if (pathname === '/api/templates/unpack-elements' && req.method === 'POST') {
      const { templateId } = await readJsonBody<{ templateId: string }>(req);
      const updated = await unpackTemplateDesignElements(templateId);
      sendJson(res, 200, updated);
      return;
    }
    if (pathname === '/api/templates/apply-sheet-fixes' && req.method === 'POST') {
      const { templateId, sheet } = await readJsonBody<{
        templateId: string;
        sheet: import('../shared/types').AlbumSheet;
      }>(req);
      const result = await applySheetFixesToTemplate(templateId, sheet);
      sendJson(res, 200, result);
      return;
    }
    if (pathname === '/api/templates/deduplicate' && req.method === 'POST') {
      const summary = await findAndRemoveDuplicatePsds();
      sendJson(res, 200, summary);
      return;
    }
    if (pathname === '/api/templates/redetect-all' && req.method === 'POST') {
      const summary = await redetectAllMarketPsds();
      sendJson(res, 200, summary);
      return;
    }
    if (pathname === '/api/fonts' && req.method === 'GET') {
      sendJson(res, 200, registerAllCustomFonts());
      return;
    }
    if (pathname === '/api/fonts/install' && req.method === 'POST') {
      const { filePaths } = await readJsonBody<{ filePaths: string[] }>(req);
      sendJson(res, 200, installCustomFontFiles(filePaths || []));
      return;
    }
    if (pathname === '/api/fonts/delete' && req.method === 'POST') {
      const { fileName } = await readJsonBody<{ fileName: string }>(req);
      sendJson(res, 200, { ok: deleteCustomFont(fileName) });
      return;
    }
    if (pathname === '/api/templates/save-from-sheet' && req.method === 'POST') {
      const body = await readJsonBody<any>(req);
      sendJson(res, 200, await saveSheetAsTemplate(body));
      return;
    }

    // Projects
    if (pathname === '/api/projects' && req.method === 'GET') {
      sendJson(res, 200, listProjects());
      return;
    }
    if (pathname === '/api/projects/save' && req.method === 'POST') {
      const body = await readJsonBody<any>(req);
      sendJson(res, 200, saveProject(body));
      return;
    }
    if (pathname === '/api/projects/delete' && req.method === 'POST') {
      const { projectId } = await readJsonBody<{ projectId: string }>(req);
      sendJson(res, 200, { ok: deleteProject(projectId) });
      return;
    }

    // Export
    if (pathname === '/api/export/progress' && req.method === 'GET') {
      sendJson(res, 200, latestExportProgress);
      return;
    }
    if (pathname === '/api/export/batch' && req.method === 'POST') {
      const body = await readJsonBody<any>(req);
      const templates = await listAllTemplates();
      const byId = new Map<string, AlbumTemplate>(templates.map((t) => [t.id, t]));
      latestExportProgress = null;
      const results = await batchExportSheets(body, byId, (progress) => {
        latestExportProgress = progress;
      });
      sendJson(res, 200, results);
      return;
    }

    // Shell / Photoshop actions (localhost desktop only; blocked on remote connections)
    if (pathname === '/api/shell/open' || pathname.startsWith('/api/photoshop/')) {
      if (remoteReq) {
        sendJson(res, 403, { ok: false, error: 'Local OS & Photoshop bridge is disabled in remote online mode.' });
        return;
      }
    }
    if (pathname === '/api/shell/open' && req.method === 'POST') {
      const { targetPath } = await readJsonBody<{ targetPath: string }>(req);
      if (fs.existsSync(targetPath)) {
        spawn('explorer.exe', [targetPath], { detached: true, stdio: 'ignore' }).unref();
        sendJson(res, 200, { ok: true });
      } else {
        sendJson(res, 200, { ok: false });
      }
      return;
    }
    if (pathname === '/api/photoshop/open' && req.method === 'POST') {
      const { filePath } = await readJsonBody<{ filePath: string }>(req);
      if (!fs.existsSync(filePath)) {
        sendJson(res, 200, { ok: false, error: 'File does not exist.' });
        return;
      }
      const settings = loadSettings();
      const exe = settings.photoshopExePath || detectPhotoshopExecutable();
      if (exe && fs.existsSync(exe)) {
        spawn(exe, [filePath], { detached: true, stdio: 'ignore' }).unref();
        sendJson(res, 200, { ok: true, method: 'photoshop-exe' });
      } else {
        spawn('cmd.exe', ['/c', 'start', '', filePath], {
          detached: true,
          stdio: 'ignore',
        }).unref();
        sendJson(res, 200, { ok: true, method: 'os-default' });
      }
      return;
    }

    if (pathname === '/api/photoshop/align' && req.method === 'POST') {
      const { topHeightPx, screenWidthPx } = await readJsonBody<{
        topHeightPx?: number;
        screenWidthPx?: number;
      }>(req);
      sendJson(
        res,
        200,
        await alignPhotoshopWindowTopHalf(topHeightPx || 620, screenWidthPx || 1920, 0, 0)
      );
      return;
    }
    if (pathname === '/api/photoshop/send-template' && req.method === 'POST') {
      const { template, photoPaths } = await readJsonBody<{
        template: AlbumTemplate;
        photoPaths: string[];
      }>(req);
      sendJson(res, 200, await sendTemplateAndPhotosToPhotoshop({ template, photoPaths }));
      return;
    }
    if (pathname === '/api/photoshop/place-photo' && req.method === 'POST') {
      const { photoPath, slotNameHint } = await readJsonBody<{
        photoPath: string;
        slotNameHint?: string;
      }>(req);
      sendJson(res, 200, await placePhotoIntoActivePhotoshopFrame(photoPath, slotNameHint));
      return;
    }
    if (pathname === '/api/photoshop/ai-correction' && req.method === 'POST') {
      const body = await readJsonBody<any>(req);
      sendJson(res, 200, await runAiCorrectionInPhotoshop(body));
      return;
    }
    if (pathname === '/api/photoshop/save-sheet' && req.method === 'POST') {
      const body = await readJsonBody<any>(req);
      sendJson(res, 200, await saveActivePhotoshopDocumentAsJpegAndPsd(body));
      return;
    }

    // Serve built React app from dist/
    let relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    let staticFile = path.join(DIST_DIR, relPath);
    if (!fs.existsSync(staticFile) || fs.statSync(staticFile).isDirectory()) {
      staticFile = path.join(DIST_DIR, 'index.html');
    }
    const ext = path.extname(staticFile).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(staticFile).pipe(res);
  } catch (err) {
    console.error('Server error:', err);
    sendJson(res, 500, { error: err instanceof Error ? err.message : 'Internal server error' });
  }
});

ensureAppDirs();
ensureBuiltinTemplates()
  .then((list) => console.log(`Ready templates loaded: ${list.length}`))
  .catch((err) => console.error('Failed to pre-warm built-in templates:', err));
server.requestTimeout = 600000;
server.headersTimeout = 600000;
const onListening = () => {
  console.log(`EasyAlbum Studio running on http://localhost:${PORT}`);
};
if (HOST) {
  server.listen(PORT, HOST, onListening);
} else {
  server.listen(PORT, onListening);
}
