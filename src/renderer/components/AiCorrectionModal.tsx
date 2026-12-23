import React, { useEffect, useState } from 'react';
import { ExternalLink, Sparkles, Wand2, X } from 'lucide-react';
import { IPHONE_PRESET_CARDS } from '../../shared/photoEnhance';
import { ColorPreset, PhotoAdjustments, SkinSmoothLevel } from '../../shared/types';
import { albumApi } from '../api';

interface AiCorrectionModalProps {
  isOpen: boolean;
  initial: PhotoAdjustments;
  hasSelectedSlot: boolean;
  onApplyToSlot: (adj: PhotoAdjustments) => void;
  onApplyToSheet: (adj: PhotoAdjustments) => void;
  onApplyToAlbum: (adj: PhotoAdjustments) => void;
  onClose: () => void;
}

export const AiCorrectionModal: React.FC<AiCorrectionModalProps> = ({
  isOpen,
  initial,
  hasSelectedSlot,
  onApplyToSlot,
  onApplyToSheet,
  onApplyToAlbum,
  onClose,
}) => {
  const [adj, setAdj] = useState<PhotoAdjustments>(initial);

  useEffect(() => {
    if (isOpen) {
      setAdj(initial);
    }
  }, [isOpen, initial]);

  if (!isOpen) return null;

  const skinLevels: Array<{ id: SkinSmoothLevel; label: string }> = [
    { id: 'none', label: 'Off' },
    { id: 'light', label: 'Light' },
    { id: 'medium', label: 'Medium' },
    { id: 'heavy', label: 'Heavy' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Wand2 className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-zinc-100">
              AI Correction &amp; Skin Smooth (PT Bridge Style)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          {/* Skin Smooth matching EasyAlbum PT Bridge panel */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
            <div className="mb-2 font-semibold text-zinc-200">Skin Smooth</div>
            <div className="grid grid-cols-4 gap-2">
              {skinLevels.map((lvl) => {
                const active = (adj.skinSmooth || 'none') === lvl.id;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => setAdj((a) => ({ ...a, skinSmooth: lvl.id }))}
                    className={`rounded-lg py-1.5 font-semibold transition ${
                      active
                        ? 'bg-sky-600 text-white shadow'
                        : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                    }`}
                  >
                    {lvl.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-zinc-500">
              Applied softly to skin tones while keeping eyes, jewelry, and edges sharp during
              JPEG &amp; PSD export.
            </p>
          </div>

          {/* Auto Color Correction */}
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/70 px-3.5 py-2.5">
            <div>
              <div className="font-semibold text-zinc-200">AI Auto Color &amp; Exposure</div>
              <div className="text-[11px] text-zinc-500">
                Automatically balances highlights, shadows, and tonal range
              </div>
            </div>
            <input
              type="checkbox"
              checked={!!adj.autoColor}
              onChange={(e) => setAdj((a) => ({ ...a, autoColor: e.target.checked }))}
              className="h-4 w-4 accent-sky-500"
            />
          </label>

          {/* Tone & iPhone Auto Presets */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-zinc-300">iPhone &amp; Color Presets</span>
              <button
                type="button"
                onClick={() =>
                  setAdj((a) => ({
                    ...a,
                    autoColor: true,
                    brightness: 8,
                    contrast: 12,
                    shadows: 14,
                    highlights: -10,
                    vibrance: 16,
                    sharpness: 15,
                  }))
                }
                className="rounded bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-zinc-950 hover:bg-amber-400"
              >
                + iPhone Auto Enhance
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {IPHONE_PRESET_CARDS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setAdj((a) => ({ ...a, preset: p.id }))}
                  className={`rounded-lg px-1.5 py-1.5 text-[10.5px] ${
                    adj.preset === p.id
                      ? 'bg-amber-500 font-semibold text-zinc-950'
                      : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Fine Sliders */}
          <div className="space-y-2">
            {(
              [
                ['brightness', 'Brightness'],
                ['contrast', 'Contrast'],
                ['saturation', 'Saturation'],
                ['warmth', 'Warmth'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>{label}</span>
                  <span>{adj[key]}</span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  value={adj[key]}
                  onChange={(e) =>
                    setAdj((a) => ({ ...a, [key]: Number(e.target.value) }))
                  }
                  className="w-full accent-sky-500"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap justify-between gap-2 border-t border-zinc-800 px-5 py-3.5 text-xs">
          <button
            type="button"
            onClick={async () => {
              await albumApi.psAiCorrection({
                skinSmooth: adj.skinSmooth || 'none',
                autoColor: !!adj.autoColor,
              });
              onClose();
            }}
            className="flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-600/20 px-3 py-1.5 font-semibold text-sky-200 hover:bg-sky-600/35"
            title="Apply Skin Smooth / Auto Tone directly to active layer in Adobe Photoshop"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Run in Photoshop
          </button>

          <div className="flex flex-wrap justify-end gap-2">
            {hasSelectedSlot && (
              <button
                type="button"
                onClick={() => {
                  onApplyToSlot(adj);
                  onClose();
                }}
                className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 font-medium text-zinc-100 hover:bg-zinc-700"
              >
                Apply to Slot
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onApplyToSheet(adj);
                onClose();
              }}
              className="rounded-lg bg-sky-600 px-3 py-1.5 font-semibold text-white hover:bg-sky-500"
            >
              Apply to Sheet
            </button>
            <button
              type="button"
              onClick={() => {
                onApplyToAlbum(adj);
                onClose();
              }}
              className="flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-zinc-950 hover:bg-amber-400"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Apply to All Sheets
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
