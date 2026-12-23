import React, { useEffect, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  ExternalLink,
  FileImage,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
  X,
} from 'lucide-react';
import { albumApi } from '../api';
import {
  AlbumProject,
  ExportProgressEvent,
  ExportResultItem,
} from '../../shared/types';

interface ExportModalProps {
  isOpen: boolean;
  project: AlbumProject;
  activeSheetId: string | null;
  onBeforeExport?: () => Promise<AlbumProject | void>;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  project,
  activeSheetId,
  onBeforeExport,
  onClose,
}) => {
  const [scope, setScope] = useState<'all' | 'current'>('all');
  const [exportJpeg, setExportJpeg] = useState(true);
  const [exportPsd, setExportPsd] = useState(true);
  const [generateJsx, setGenerateJsx] = useState(true);
  const [exportProofPdf, setExportProofPdf] = useState(true);
  const [createZipBundle, setCreateZipBundle] = useState(true);
  const [jpegQuality, setJpegQuality] = useState(100);
  const [exportDpi, setExportDpi] = useState(project.sizePreset.dpi || 300);
  const [outputDir, setOutputDir] = useState('');
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgressEvent | null>(null);
  const [results, setResults] = useState<ExportResultItem[] | null>(null);
  const [exportStamp, setExportStamp] = useState<number>(() => Date.now());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setResults(null);
    setProgress(null);
    setError(null);
    albumApi.getSettings().then((s) => {
      const cleanName = project.name.replace(/[^a-z0-9 _-]/gi, '').trim() || 'Album';
      const sep = s.defaultExportDir.includes('\\') ? '\\' : '/';
      setOutputDir(`${s.defaultExportDir}${sep}${cleanName}`);
      setExportDpi(project.sizePreset.dpi || s.defaultDpi || 300);
    });
  }, [isOpen, project.name, project.sizePreset.dpi]);

  useEffect(() => {
    const unsub = albumApi.onExportProgress((ev) => setProgress(ev));
    return unsub;
  }, []);

  if (!isOpen) return null;

  const isRemoteBrowser =
    typeof window !== 'undefined' &&
    !window.albumApi &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1';

  const handleBrowseFolder = async () => {
    const dir = await albumApi.pickFolder('Select Output Folder for JPEG & PSD');
    if (dir) setOutputDir(dir);
  };

  const handleStartExport = async () => {
    if (!exportJpeg && !exportPsd) {
      setError('Select at least one export format (JPEG or PSD).');
      return;
    }
    const sheetIds =
      scope === 'current' && activeSheetId
        ? [activeSheetId]
        : project.sheets.map((s) => s.id);

    if (sheetIds.length === 0) {
      setError('No album sheets to export.');
      return;
    }

    setExporting(true);
    setError(null);
    setResults(null);

    try {
      const freshProj = (await onBeforeExport?.()) || project;
      const res = await albumApi.batchExport({
        project: freshProj,
        sheetIds,
        outputDir,
        exportJpeg,
        exportPsd,
        jpegQuality,
        exportDpi,
        generatePhotoshopJsx: generateJsx,
        exportProofPdf,
        createZipBundle,
      });
      setExportStamp(Date.now());
      setResults(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const firstPsd = results?.find((r) => r.psdPath)?.psdPath;
  const proofPdfPath = results?.[0]?.proofPdfPath;
  const zipPath = results?.[0]?.zipPath;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-zinc-800 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-center gap-2.5">
            <Download className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-base font-semibold text-zinc-100">
                Export Album Sheets (JPEG &amp; Photoshop PSD)
              </h2>
              <p className="text-xs text-zinc-400">
                {project.sizePreset.heightIn}×{project.sizePreset.widthIn} in •{' '}
                {Math.round(project.sizePreset.widthIn * exportDpi)}×
                {Math.round(project.sizePreset.heightIn * exportDpi)} px @ {exportDpi} DPI
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs sm:p-6">
          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-red-300">
              {error}
            </div>
          )}

          {/* Sheet Scope */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`rounded-xl border p-3 text-left transition ${
                scope === 'all'
                  ? 'border-amber-500 bg-amber-500/10 text-amber-100'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700'
              }`}
            >
              <div className="font-semibold">All Album Sheets</div>
              <div className="mt-0.5 text-[11px] opacity-80">
                Export all {project.sheets.length} sheets
              </div>
            </button>
            <button
              type="button"
              disabled={!activeSheetId}
              onClick={() => setScope('current')}
              className={`rounded-xl border p-3 text-left transition ${
                scope === 'current'
                  ? 'border-amber-500 bg-amber-500/10 text-amber-100'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700'
              } disabled:opacity-40`}
            >
              <div className="font-semibold">Current Sheet Only</div>
              <div className="mt-0.5 text-[11px] opacity-80">Quick single-sheet export</div>
            </button>
          </div>

          {/* Output Formats */}
          <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={exportJpeg}
                onChange={(e) => setExportJpeg(e.target.checked)}
                className="mt-0.5 accent-amber-500"
              />
              <div className="flex-1">
                <div className="flex items-center gap-1.5 font-semibold text-zinc-100">
                  <FileImage className="h-4 w-4 text-emerald-400" />
                  Print-Ready JPEG (.jpg)
                </div>
                <p className="text-[11px] text-zinc-400">
                  Flattened high-resolution sheet with embedded {exportDpi} DPI metadata for photo labs.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 pt-2 border-t border-zinc-800/80 cursor-pointer">
              <input
                type="checkbox"
                checked={exportPsd}
                onChange={(e) => setExportPsd(e.target.checked)}
                className="mt-0.5 accent-amber-500"
              />
              <div className="flex-1">
                <div className="flex items-center gap-1.5 font-semibold text-zinc-100">
                  <Layers className="h-4 w-4 text-sky-400" />
                  Photoshop Layered PSD (.psd)
                </div>
                <p className="text-[11px] text-zinc-400">
                  Preserves template layers &amp; places every photo as a native Clipping Mask layer
                  (Ctrl+Alt+G) aligned with Adobe Photoshop.
                </p>
              </div>
            </label>

            {exportPsd && (
              <label className="flex items-center gap-3 pl-6 pt-1 text-[11px] text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generateJsx}
                  onChange={(e) => setGenerateJsx(e.target.checked)}
                  className="accent-amber-500"
                />
                Include Photoshop batch script (Open_All_In_Photoshop.jsx)
              </label>
            )}

            <label className="flex items-start gap-3 pt-2 border-t border-zinc-800/80 cursor-pointer">
              <input
                type="checkbox"
                checked={exportProofPdf}
                onChange={(e) => setExportProofPdf(e.target.checked)}
                className="mt-0.5 accent-amber-500"
              />
              <div className="flex-1">
                <div className="flex items-center gap-1.5 font-semibold text-zinc-100">
                  <FileText className="h-4 w-4 text-amber-400" />
                  Client Proofing PDF (Client_Proof_Album.pdf)
                </div>
                <p className="text-[11px] text-zinc-400">
                  Lightweight multi-page PDF spread flipbook for WhatsApp / client approval.
                </p>
              </div>
            </label>

            <label className="flex items-center gap-3 pt-1 text-[11px] text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={createZipBundle}
                onChange={(e) => setCreateZipBundle(e.target.checked)}
                className="accent-amber-500"
              />
              <Archive className="h-3.5 w-3.5 text-amber-300" />
              Package everything into 1-click ZIP (EasyAlbum_Export.zip)
            </label>
          </div>

          {/* Quality & DPI */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Print Resolution (DPI)</label>
              <select
                value={exportDpi}
                onChange={(e) => setExportDpi(Number(e.target.value))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-zinc-100"
              >
                <option value={300}>300 DPI (Lab Print Standard)</option>
                <option value={200}>200 DPI (Faster / Smaller Files)</option>
                <option value={150}>150 DPI (Client Proofing)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-400">
                JPEG Quality: {jpegQuality}%
              </label>
              <input
                type="range"
                min={75}
                max={100}
                value={jpegQuality}
                onChange={(e) => setJpegQuality(Number(e.target.value))}
                className="mt-2 w-full accent-amber-500"
              />
            </div>
          </div>

          {/* Output Directory (local desktop/localhost only) */}
          {!isRemoteBrowser && (
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Output Folder</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={outputDir}
                  onChange={(e) => setOutputDir(e.target.value)}
                  className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-zinc-100"
                />
                <button
                  type="button"
                  onClick={handleBrowseFolder}
                  className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-zinc-200 hover:bg-zinc-700"
                >
                  Browse
                </button>
              </div>
            </div>
          )}

          {/* Progress or Completion */}
          {exporting && progress && (
            <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5">
              <div className="flex items-center justify-between text-amber-200">
                <span className="flex items-center gap-2 font-medium">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Exporting {progress.sheetTitle} ({progress.stage})...
                </span>
                <span>
                  {progress.current}/{progress.total}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  style={{ width: `${(progress.current / Math.max(1, progress.total)) * 100}%` }}
                  className="h-full bg-amber-400 transition-all"
                />
              </div>
            </div>
          )}

          {results && (
            <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <div className="flex items-center gap-2 font-semibold text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                Export Complete — {results.length} sheet(s) saved!
              </div>
              {!isRemoteBrowser && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => albumApi.openPath(outputDir)}
                    className="flex items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
                  >
                    <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
                    Open Output Folder
                  </button>
                  {firstPsd && (
                    <button
                      type="button"
                      onClick={() => albumApi.openInPhotoshop(firstPsd)}
                      className="flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open First PSD in Photoshop
                    </button>
                  )}
                </div>
              )}

              {typeof window !== 'undefined' && !window.albumApi && (
                <div className="space-y-2 border-t border-emerald-500/20 pt-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {zipPath && (
                      <a
                        href={`/api/download?path=${encodeURIComponent(zipPath)}&v=${exportStamp}`}
                        download
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-400"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        Download All (.ZIP)
                      </a>
                    )}
                    {proofPdfPath && (
                      <a
                        href={`/api/download?path=${encodeURIComponent(proofPdfPath)}&v=${exportStamp}`}
                        download
                        className="inline-flex items-center gap-1.5 rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-400"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Download Proof (.PDF)
                      </a>
                    )}
                  </div>
                  <div className="text-[11px] font-medium text-emerald-200">
                    Individual Sheet Downloads:
                  </div>
                  <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                    {results.map((r) => (
                      <React.Fragment key={r.sheetId}>
                        {r.jpegPath && (
                          <a
                            href={`/api/download?path=${encodeURIComponent(r.jpegPath)}&v=${exportStamp}`}
                            download
                            className="inline-flex items-center gap-1 rounded bg-emerald-500 px-2.5 py-1 text-[10px] font-bold text-zinc-950 hover:bg-emerald-400"
                          >
                            <Download className="h-3 w-3" /> Sheet {r.sheetNumber} .JPG
                          </a>
                        )}
                        {r.psdPath && (
                          <a
                            href={`/api/download?path=${encodeURIComponent(r.psdPath)}&v=${exportStamp}`}
                            download
                            className="inline-flex items-center gap-1 rounded bg-sky-500 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-sky-400"
                          >
                            <Download className="h-3 w-3" /> Sheet {r.sheetNumber} .PSD
                          </a>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2.5 border-t border-zinc-800 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-zinc-700 px-4 py-2 text-xs text-zinc-300 hover:bg-zinc-800"
          >
            Close
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleStartExport}
            className="flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Export Now
          </button>
        </div>
      </div>
    </div>
  );
};
