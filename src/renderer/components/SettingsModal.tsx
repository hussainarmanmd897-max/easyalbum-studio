import React, { useEffect, useState } from 'react';
import { FolderSearch, RefreshCw, Save, Settings, X } from 'lucide-react';
import { AppSettings } from '../../shared/types';
import { albumApi } from '../api';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose }) => {
  const [settings, setSettings] = useState<AppSettings>({
    photoshopExePath: '',
    defaultExportDir: '',
    defaultDpi: 300,
  });
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    if (isOpen) {
      albumApi.getSettings().then(setSettings);
      setSavedBanner(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleBrowsePhotoshop = async () => {
    const files = await albumApi.pickFiles({
      title: 'Locate Adobe Photoshop (Photoshop.exe)',
      filters: [{ name: 'Executable', extensions: ['exe'] }],
      multi: false,
    });
    if (files.length > 0) {
      setSettings((s) => ({ ...s, photoshopExePath: files[0] }));
    }
  };

  const handleAutoDetect = async () => {
    const found = await albumApi.detectPhotoshop();
    if (found) {
      setSettings((s) => ({ ...s, photoshopExePath: found }));
    }
  };

  const handlePickExportDir = async () => {
    const dir = await albumApi.pickFolder('Default Export Folder');
    if (dir) {
      setSettings((s) => ({ ...s, defaultExportDir: dir }));
    }
  };

  const handleSave = async () => {
    const updated = await albumApi.saveSettings(settings);
    setSettings(updated);
    setSavedBanner(true);
    setTimeout(() => onClose(), 600);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-amber-400" />
            <h2 className="text-base font-semibold text-zinc-100">
              Photoshop &amp; Studio Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-zinc-300">
              Adobe Photoshop Executable (for &ldquo;Open in Photoshop&rdquo;)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={settings.photoshopExePath}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, photoshopExePath: e.target.value }))
                }
                placeholder="C:\Program Files\Adobe\Adobe Photoshop 2024\Photoshop.exe"
                className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-zinc-100"
              />
              <button
                type="button"
                onClick={handleBrowsePhotoshop}
                className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-zinc-200 hover:bg-zinc-700"
                title="Browse Photoshop.exe"
              >
                <FolderSearch className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleAutoDetect}
                className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-zinc-200 hover:bg-zinc-700"
                title="Auto-detect Photoshop"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-[11px] text-zinc-500">
              If Photoshop isn&apos;t installed on this PC, exported .PSD files still work cleanly on any
              PC with Photoshop.
            </p>
          </div>

          <div>
            <label className="mb-1 block font-medium text-zinc-300">Default Export Folder</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={settings.defaultExportDir}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, defaultExportDir: e.target.value }))
                }
                className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-zinc-100"
              />
              <button
                type="button"
                onClick={handlePickExportDir}
                className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-zinc-200 hover:bg-zinc-700"
              >
                Browse
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-zinc-300">Default Print DPI</label>
            <select
              value={settings.defaultDpi}
              onChange={(e) =>
                setSettings((s) => ({ ...s, defaultDpi: Number(e.target.value) }))
              }
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-zinc-100"
            >
              <option value={300}>300 DPI (Standard Print Lab Quality)</option>
              <option value={200}>200 DPI (Fast Draft / Large Print)</option>
              <option value={150}>150 DPI (Quick Proof)</option>
            </select>
          </div>

          {savedBanner && (
            <div className="rounded-lg bg-emerald-500/15 px-3 py-2 text-emerald-300">
              Settings saved!
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-zinc-800 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-700 px-4 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
          >
            <Save className="h-3.5 w-3.5" />
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
};
