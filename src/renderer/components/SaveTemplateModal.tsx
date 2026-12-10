import React, { useState } from 'react';
import { BookmarkPlus, Loader2, X } from 'lucide-react';
import { OCCASION_CATEGORIES, OccasionCategory } from '../../shared/types';

interface SaveTemplateModalProps {
  isOpen: boolean;
  defaultName: string;
  defaultOccasion: OccasionCategory;
  onSave: (name: string, occasion: OccasionCategory) => Promise<void>;
  onClose: () => void;
}

export const SaveTemplateModal: React.FC<SaveTemplateModalProps> = ({
  isOpen,
  defaultName,
  defaultOccasion,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState(defaultName);
  const [occasion, setOccasion] = useState<OccasionCategory>(defaultOccasion);
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(name.trim() || defaultName, occasion);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <BookmarkPlus className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-zinc-100">Save Sheet as Template</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-zinc-400">Template Name</label>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-zinc-100 outline-none focus:border-amber-500"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-zinc-400">Occasion Category</label>
            <select
              value={occasion}
              onChange={(e) => setOccasion(e.target.value as OccasionCategory)}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-zinc-100 outline-none focus:border-amber-500"
            >
              {OCCASION_CATEGORIES.map((occ) => (
                <option key={occ} value={occ}>
                  {occ}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-zinc-800 px-5 py-3.5 text-xs">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-700 px-3.5 py-1.5 text-zinc-300 hover:bg-zinc-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-1.5 font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save Template
          </button>
        </div>
      </form>
    </div>
  );
};
