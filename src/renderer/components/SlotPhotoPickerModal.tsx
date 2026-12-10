import React, { useMemo, useState } from 'react';
import { Check, FolderOpen, ImagePlus, Sparkles, X } from 'lucide-react';
import { PhotoItem } from '../../shared/types';
import { mediaUrl } from '../media';

interface SlotPhotoPickerModalProps {
  isOpen: boolean;
  slotName: string;
  photos: PhotoItem[];
  photoUsageCount: Map<string, number>;
  onSelectPhoto: (photoId: string) => void;
  onBrowseFromPc: () => void;
  onClose: () => void;
}

export const SlotPhotoPickerModal: React.FC<SlotPhotoPickerModalProps> = ({
  isOpen,
  slotName,
  photos,
  photoUsageCount,
  onSelectPhoto,
  onBrowseFromPc,
  onClose,
}) => {
  const [onlyUnused, setOnlyUnused] = useState(false);

  const list = useMemo(() => {
    if (!onlyUnused) return photos;
    return photos.filter((p) => (photoUsageCount.get(p.id) || 0) === 0);
  }, [photos, onlyUnused, photoUsageCount]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[82vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Put Photo into {slotName}
              </h2>
              <p className="text-[11px] text-zinc-400">
                Click any photo below — or choose a file directly from your PC — to place it in this
                frame immediately.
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

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950/60 px-5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBrowseFromPc}
              className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 font-semibold text-zinc-950 transition hover:bg-amber-400"
            >
              <FolderOpen className="h-4 w-4" />
              Browse Photo from Computer...
            </button>
            <span className="text-[11px] text-zinc-400">
              or click any loaded event photo ({list.length})
            </span>
          </div>

          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-300">
            <input
              type="checkbox"
              checked={onlyUnused}
              onChange={(e) => setOnlyUnused(e.target.checked)}
              className="accent-amber-500"
            />
            Hide already-used photos
          </label>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {list.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <ImagePlus className="mb-3 h-10 w-10 text-zinc-600" />
              <p className="text-sm font-medium text-zinc-300">No photos loaded yet</p>
              <p className="mt-1 text-xs text-zinc-500">
                Click &ldquo;Browse Photo from Computer...&rdquo; above to select a photo and snap
                it straight into this frame.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
              {list.map((p) => {
                const used = photoUsageCount.get(p.id) || 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelectPhoto(p.id);
                      onClose();
                    }}
                    className="group relative overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 text-left transition hover:border-amber-400 hover:ring-2 hover:ring-amber-400/40"
                  >
                    <div className="aspect-square w-full overflow-hidden">
                      <img
                        src={mediaUrl(p.thumbnailPath)}
                        alt={p.fileName}
                        className="h-full w-full object-cover transition group-hover:scale-105"
                      />
                    </div>
                    {used > 0 && (
                      <span className="absolute right-1.5 top-1.5 flex items-center gap-0.5 rounded bg-emerald-500/90 px-1.5 py-0.5 text-[9px] font-bold text-zinc-950">
                        <Check className="h-2.5 w-2.5" /> ×{used}
                      </span>
                    )}
                    <div className="truncate px-2 py-1 text-[10px] text-zinc-300">
                      {p.fileName}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
