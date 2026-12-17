import React, { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Download,
  FileCode2,
  Sparkles,
  Type,
  X,
} from 'lucide-react';

interface UserManualModalProps {
  onClose: () => void;
  showStartupToggle?: boolean;
}

const TABS = [
  { id: 'start', label: 'Quick Start' },
  { id: 'psd', label: 'Market PSDs & Large Packs' },
  { id: 'retouch', label: 'Retouch, Pimples & Crop' },
  { id: 'text', label: 'Client Names, Dates & Fonts' },
  { id: 'export', label: 'Export & Print Guide' },
] as const;

export const UserManualModal: React.FC<UserManualModalProps> = ({
  onClose,
  showStartupToggle = true,
}) => {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('start');
  const [dontShowAgain, setDontShowAgain] = useState<boolean>(
    () => typeof window !== 'undefined' && window.localStorage.getItem('easyalbum_hide_manual') === '1'
  );

  const handleClose = () => {
    if (typeof window !== 'undefined') {
      if (dontShowAgain) {
        window.localStorage.setItem('easyalbum_hide_manual', '1');
      } else {
        window.localStorage.removeItem('easyalbum_hide_manual');
      }
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-zinc-100">
                EasyAlbum Studio — Quick User Manual
              </h2>
              <p className="text-[11px] text-zinc-400">
                Complete step-by-step guide to designing wedding albums, Market PSDs &amp; Instagram layouts
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-1 overflow-x-auto border-b border-zinc-800 bg-zinc-950/60 px-4 py-2 text-[11px] font-semibold">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 transition ${
                tab === t.id
                  ? 'bg-amber-500 text-zinc-950'
                  : 'text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto p-5 text-xs leading-relaxed text-zinc-300">
          {tab === 'start' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200">
                <strong>5-Step Album Workflow:</strong> Create Project → Add Photos → Pick or Import
                Market PSD → Edit Crop, Skin &amp; Client Names → Export 300 DPI JPEG / Layered PSD.
              </div>
              <ol className="space-y-2.5 pl-4 list-decimal">
                <li>
                  <strong className="text-zinc-100">Create / Open Project:</strong> Choose album size
                  (<code>12×36</code>, <code>12×30</code>, <code>4:5 Instagram Portrait</code>,{' '}
                  <code>9:16 Story</code>, etc.). Market PSDs automatically preserve their native portrait
                  or landscape orientation.
                </li>
                <li>
                  <strong className="text-zinc-100">Import Event Photos:</strong> Click{' '}
                  <strong>Add Folder</strong> or <strong>Add Photos</strong> at the bottom tray (works
                  with PC folders and mobile phone galleries).
                </li>
                <li>
                  <strong className="text-zinc-100">Fill Frames Automatically or Manually:</strong>{' '}
                  Drag any photo into a frame, click an empty frame, or select photos + templates and
                  click <strong>Auto-Design Sheets</strong>.
                </li>
                <li>
                  <strong className="text-zinc-100">Edit Photos, Text &amp; Sheet Colors:</strong> Pan,
                  zoom, smooth skin, remove pimples, replace client names/dates, or apply whole-sheet
                  contrast &amp; color gradients.
                </li>
                <li>
                  <strong className="text-zinc-100">Export for Lab Printing:</strong> Click{' '}
                  <strong>Export</strong> to output 300 DPI JPEGs, Photoshop-aligned layered PSDs,
                  Proof PDFs, and ZIP bundles.
                </li>
              </ol>
            </div>
          )}

          {tab === 'psd' && (
            <div className="space-y-3">
              <div className="flex items-start gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-sky-200">
                <FileCode2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <strong>Use 8-bit RGB Photoshop Files:</strong> For Market PSDs created in CMYK or
                  16-bit, open in Photoshop → <em>Image &gt; Mode &gt; RGB Color &amp; 8 Bits/Channel</em>{' '}
                  and save before importing.
                </div>
              </div>
              <ul className="space-y-2 pl-4 list-disc">
                <li>
                  <strong>Instant 1-Click Auto-Import:</strong> Click <strong>+ Import PSD</strong>,
                  drop your `.psd`, and EasyAlbum auto-detects clipping-mask frames while locking all
                  decorative artwork.
                </li>
                <li>
                  <strong>Scanning Large PSD Folders (50–300+ PSDs):</strong> Use{' '}
                  <strong>Scan Folder</strong> on the desktop app (`Launch EasyAlbum Studio.bat`) or
                  local PC (`localhost:5173`). It scans subfolders recursively, infers occasion names
                  (<em>Haldi, Mehendi, Sangeet, Wedding</em>), deduplicates already-imported PSDs, and
                  clears memory between files.
                </li>
                <li>
                  <strong>Removing Unwanted PSDs:</strong> Click the Trash icon on any Market PSD card in
                  either <strong>1. Photos &amp; PSDs</strong> or the left <strong>Templates</strong>{' '}
                  panel, or select checkboxes and click <strong>Remove PSDs</strong> to delete batches.
                </li>
              </ul>
            </div>
          )}

          {tab === 'retouch' && (
            <div className="space-y-3">
              <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-200">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <strong>1:1 WYSIWYG Framing &amp; Pro Face Retouch:</strong> What you see inside every
                  slot matches your 300 DPI JPEG &amp; PSD exports pixel-for-pixel.
                </div>
              </div>
              <ul className="space-y-2 pl-4 list-disc">
                <li>
                  <strong>Pan, Zoom &amp; Fit/Fill:</strong> Drag any photo inside its frame to align
                  faces, scroll mouse wheel (or use the bottom slider) to zoom, click <strong>Crop</strong>{' '}
                  to preview hidden overflow, or click <strong>Fit</strong> / <strong>Fill</strong>.
                </li>
                <li>
                  <strong>Skin Smoothing &amp; AI Auto Color:</strong> In the right{' '}
                  <strong>Photo Edit</strong> tab, toggle <strong>AI Auto Color</strong> or pick{' '}
                  <strong>Skin Smooth</strong> (<em>Light / Medium / Heavy</em>) to preserve eyes and
                  hair edges while softening skin texture.
                </li>
                <li>
                  <strong>Pimple &amp; Blemish Remover:</strong> Click{' '}
                  <strong>Remove Pimples / Spots</strong> in <strong>Photo Edit</strong>, zoom in up to{' '}
                  <code>3.5×</code>, choose brush size (<em>Tiny to Large</em>), and tap blemishes to
                  blend clean surrounding skin tone at full print resolution.
                </li>
              </ul>
            </div>
          )}

          {tab === 'text' && (
            <div className="space-y-3">
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200">
                <Type className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <strong>Replace Previous Clients&apos; Names &amp; Dates Easily</strong>
                </div>
              </div>
              <ul className="space-y-2 pl-4 list-disc">
                <li>
                  <strong>Editable PSD Type Layers:</strong> Click or double-click any text directly on
                  the sheet canvas to edit, drag, resize, change color, or click Trash to remove old names
                  and dates. Untouched PSD typography renders pixel-identical to Photoshop.
                </li>
                <li>
                  <strong>Cover &amp; Replace Baked/Rasterized Names:</strong> If a Market PSD flattened
                  an old client&apos;s name into pixels, click <strong>Replace Baked</strong> (in{' '}
                  <strong>Sheet &amp; Text</strong>) or enable <strong>Cover Old</strong> on the text
                  bar. Use <strong>Pick Bg</strong> (eyedropper) to match the exact sheet color, resize
                  with the bottom-right corner handle, and type your client&apos;s new name &amp; date.
                </li>
                <li>
                  <strong>Custom Studio Fonts (`.ttf` / `.otf` / `.woff2`):</strong> In{' '}
                  <strong>Sheet &amp; Text</strong>, click <strong>+ Upload Font</strong> to install
                  wedding script or regional fonts for both live preview and 300 DPI export.
                </li>
              </ul>
            </div>
          )}

          {tab === 'export' && (
            <div className="space-y-3">
              <div className="flex items-start gap-2 rounded-xl border border-zinc-700 bg-zinc-950 p-3">
                <Download className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div>
                  <strong>Keyboard Shortcuts:</strong> <code>Ctrl+Z</code> Undo •{' '}
                  <code>Ctrl+Y</code> Redo • <code>Alt+Drag</code> Swap two photo slots •{' '}
                  <code>Delete</code> Clear selected photo slot.
                </div>
              </div>
              <ul className="space-y-2 pl-4 list-disc">
                <li>
                  <strong>Desktop vs. Cloud Storage:</strong> For heavy daily studio use (20–150 MB PSDs,
                  huge photo folders, Adobe Photoshop split-screen bridge), run on your local Windows PC
                  (`Launch EasyAlbum Studio.bat` or `npm run localhost`) where files persist permanently in{' '}
                  <code>%APPDATA%\EasyAlbumStudioData</code>.
                </li>
                <li>
                  <strong>Cloud Free Tier Note:</strong> The Render free cloud deployment stores files
                  in temporary `/tmp` storage (cleared on restart/sleep) and has a 512 MB RAM cap; use it
                  for quick previews or mobile demos rather than permanent client archives.
                </li>
              </ul>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 px-5 py-3 text-xs">
          {showStartupToggle ? (
            <label className="flex cursor-pointer items-center gap-2 text-zinc-400">
              <input
                type="checkbox"
                checked={dontShowAgain}
                onChange={(e) => setDontShowAgain(e.target.checked)}
                className="accent-amber-500"
              />
              Don&apos;t show automatically on startup
            </label>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={handleClose}
            className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-1.5 font-bold text-zinc-950 hover:bg-amber-400"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Got It — Start Designing
          </button>
        </div>
      </div>
    </div>
  );
};
