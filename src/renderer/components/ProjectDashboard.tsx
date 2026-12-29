import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  FolderOpen,
  LogOut,
  Pencil,
  Phone,
  Plus,
  Shield,
  Sparkles,
  Trash2,
  Layers,
  Image as ImageIcon,
  Maximize2,
  X,
} from 'lucide-react';
import { ALBUM_SIZE_PRESETS, createCustomPreset } from '../../shared/presets';
import {
  AlbumProject,
  AlbumSizePreset,
  AuthStatus,
  OCCASION_CATEGORIES,
  OccasionCategory,
} from '../../shared/types';

interface ProjectDashboardProps {
  projects: AlbumProject[];
  onOpenProject: (project: AlbumProject) => void;
  onCreateProject: (params: {
    name: string;
    clientName: string;
    occasion: OccasionCategory;
    sizePreset: AlbumSizePreset;
  }) => void;
  onDeleteProject: (projectId: string) => void;
  onUpdateProjectInfo?: (
    projectId: string,
    patch: {
      name: string;
      clientName: string;
      occasion: OccasionCategory;
      eventDate?: string;
      clientPhone?: string;
      notes?: string;
    }
  ) => void;
  onOpenManual?: () => void;
  authStatus?: AuthStatus | null;
  onOpenAccessControl?: () => void;
  onLogout?: () => void;
}

export const ProjectDashboard: React.FC<ProjectDashboardProps> = ({
  projects,
  onOpenProject,
  onCreateProject,
  onDeleteProject,
  onUpdateProjectInfo,
  onOpenManual,
  authStatus,
  onOpenAccessControl,
  onLogout,
}) => {
  const [name, setName] = useState('Royal Wedding Album');
  const [clientName, setClientName] = useState('');
  const [occasion, setOccasion] = useState<OccasionCategory>('Wedding');
  const [presetId, setPresetId] = useState<string>('12x36');
  const [customWidthIn, setCustomWidthIn] = useState(36);
  const [customHeightIn, setCustomHeightIn] = useState(12);
  const [customDpi, setCustomDpi] = useState(300);
  const [customSpread, setCustomSpread] = useState(true);
  const [pendingDeleteProject, setPendingDeleteProject] = useState<AlbumProject | null>(null);
  const [editingProject, setEditingProject] = useState<AlbumProject | null>(null);
  const [editDraft, setEditDraft] = useState<{
    name: string;
    clientName: string;
    occasion: OccasionCategory;
    eventDate: string;
    clientPhone: string;
    notes: string;
  }>({
    name: '',
    clientName: '',
    occasion: 'Wedding',
    eventDate: '',
    clientPhone: '',
    notes: '',
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenPreset =
      presetId === 'custom'
        ? createCustomPreset(customWidthIn, customHeightIn, customDpi, customSpread)
        : ALBUM_SIZE_PRESETS.find((p) => p.id === presetId) || ALBUM_SIZE_PRESETS[0];

    onCreateProject({
      name: name.trim() || 'Untitled Album',
      clientName: clientName.trim() || 'Client',
      occasion,
      sizePreset: chosenPreset,
    });
  };

  return (
    <div className="h-full overflow-y-auto bg-zinc-950 p-4 sm:p-8">
      <div className="mx-auto max-w-6xl space-y-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-6">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
                  EasyAlbum Studio
                </h1>
                <p className="text-xs text-zinc-400">
                  Offline Wedding &amp; Occasion Album Sheet Designer • Market PSD &amp; Photoshop Aligned
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {authStatus?.role === 'admin' && onOpenAccessControl && (
              <button
                type="button"
                onClick={onOpenAccessControl}
                className="relative flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25"
                title="Manage online passwords & approve/revoke visitors"
              >
                <Shield className="h-3.5 w-3.5 text-sky-400" />
                Online Access
                {authStatus.pendingCount > 0 && (
                  <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[9px] font-bold text-white">
                    {authStatus.pendingCount} pending
                  </span>
                )}
              </button>
            )}
            {onOpenManual && (
              <button
                type="button"
                onClick={onOpenManual}
                className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
              >
                <BookOpen className="h-3.5 w-3.5 text-amber-400" />
                User Manual
              </button>
            )}
            {authStatus?.authRequired && onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs text-zinc-300 hover:text-red-300"
                title={`Signed in as ${authStatus.userName || 'User'}`}
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            )}
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              {authStatus?.isRemoteRequest
                ? `Online Protected (${authStatus.userName || 'Approved'})`
                : '100% Offline Mode • 300 DPI JPEG & Layered PSD Export'}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Create New Album Project */}
          <form
            onSubmit={handleSubmit}
            className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 lg:col-span-5"
          >
            <div className="flex items-center gap-2 text-base font-semibold text-amber-300">
              <Plus className="h-5 w-5" />
              Create New Event / Album Project
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-400">
                  Album / Event Title
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Aarav & Meera Wedding Album"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-400">
                    Client / Couple Name
                  </label>
                  <input
                    type="text"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="e.g. Sharma Family"
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-400">
                    Primary Occasion
                  </label>
                  <select
                    value={occasion}
                    onChange={(e) => setOccasion(e.target.value as OccasionCategory)}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-500"
                  >
                    {OCCASION_CATEGORIES.map((occ) => (
                      <option key={occ} value={occ}>
                        {occ}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-400">
                  Album Sheet Size (300 DPI Print Standard)
                </label>
                <select
                  value={presetId}
                  onChange={(e) => setPresetId(e.target.value)}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-500"
                >
                  {ALBUM_SIZE_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} — {p.widthPx}×{p.heightPx}px
                    </option>
                  ))}
                  <option value="custom">Custom Size (Inches &amp; DPI)...</option>
                </select>
              </div>

              {presetId === 'custom' && (
                <div className="grid grid-cols-3 gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                  <div>
                    <label className="mb-1 block text-[11px] text-zinc-400">Width (in)</label>
                    <input
                      type="number"
                      min={4}
                      max={60}
                      value={customWidthIn}
                      onChange={(e) => setCustomWidthIn(Number(e.target.value) || 36)}
                      className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-zinc-400">Height (in)</label>
                    <input
                      type="number"
                      min={4}
                      max={40}
                      value={customHeightIn}
                      onChange={(e) => setCustomHeightIn(Number(e.target.value) || 12)}
                      className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-zinc-400">DPI</label>
                    <input
                      type="number"
                      min={72}
                      max={600}
                      value={customDpi}
                      onChange={(e) => setCustomDpi(Number(e.target.value) || 300)}
                      className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs"
                    />
                  </div>
                  <label className="col-span-3 mt-1 flex items-center gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={customSpread}
                      onChange={(e) => setCustomSpread(e.target.checked)}
                      className="accent-amber-500"
                    />
                    Double-page spread (show center fold guide)
                  </label>
                </div>
              )}
            </div>

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
            >
              <Plus className="h-4 w-4" />
              Create &amp; Open Studio
            </button>
          </form>

          {/* Existing Projects */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-zinc-200">
                Saved Album Projects ({projects.length})
              </h2>
            </div>

            {projects.length === 0 ? (
              <div className="flex h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/30 p-8 text-center">
                <FolderOpen className="mb-3 h-10 w-10 text-zinc-600" />
                <p className="text-sm font-medium text-zinc-300">No saved projects yet</p>
                <p className="mt-1 max-w-sm text-xs text-zinc-500">
                  Create your first wedding or occasion album on the left, import event photos &amp;
                  market PSD templates, and export print-ready JPEGs &amp; Photoshop PSDs.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {projects.map((p) => (
                  <div
                    key={p.id}
                    className="group flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 transition hover:border-amber-500/50 hover:bg-zinc-900"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="inline-block rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                            {p.occasion}
                          </span>
                          <h3 className="mt-1.5 text-sm font-semibold text-zinc-100">
                            {p.name}
                          </h3>
                          <p className="text-xs text-zinc-400">{p.clientName}</p>
                          {(p.eventDate || p.clientPhone) && (
                            <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-zinc-500">
                              {p.eventDate && (
                                <span className="flex items-center gap-1">
                                  <Calendar className="h-3 w-3" /> {p.eventDate}
                                </span>
                              )}
                              {p.clientPhone && (
                                <span className="flex items-center gap-1">
                                  <Phone className="h-3 w-3" /> {p.clientPhone}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-0.5">
                          {onUpdateProjectInfo && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProject(p);
                                setEditDraft({
                                  name: p.name,
                                  clientName: p.clientName,
                                  occasion: p.occasion,
                                  eventDate: p.eventDate || '',
                                  clientPhone: p.clientPhone || '',
                                  notes: p.notes || '',
                                });
                              }}
                              title="Edit client name, couple name & details"
                              className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-amber-500/15 hover:text-amber-300 sm:opacity-0 sm:group-hover:opacity-100"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPendingDeleteProject(p)}
                            title="Delete client folder / project"
                            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-red-500/15 hover:text-red-400 sm:opacity-0 sm:group-hover:opacity-100"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap gap-3 text-[11px] text-zinc-400">
                        <span className="flex items-center gap-1">
                          <Maximize2 className="h-3.5 w-3.5 text-zinc-500" />
                          {p.sizePreset.heightIn}×{p.sizePreset.widthIn} in
                        </span>
                        <span className="flex items-center gap-1">
                          <Layers className="h-3.5 w-3.5 text-zinc-500" />
                          {p.sheets.length} sheets
                        </span>
                        <span className="flex items-center gap-1">
                          <ImageIcon className="h-3.5 w-3.5 text-zinc-500" />
                          {p.photos.length} photos
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenProject(p)}
                      className="mt-4 w-full rounded-lg border border-zinc-700 bg-zinc-800/80 py-1.5 text-xs font-medium text-zinc-100 transition hover:border-amber-500 hover:bg-amber-500 hover:text-zinc-950"
                    >
                      Open Project
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Confirmation Modal Before Deleting a Client Project / Folder */}
      {pendingDeleteProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-red-500/40 bg-zinc-900 p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-zinc-100">
                    Delete Client Folder / Project?
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Please confirm before removing this client album.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingDeleteProject(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-1.5 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 text-xs">
              <div className="font-semibold text-zinc-100">{pendingDeleteProject.name}</div>
              <div className="text-zinc-400">
                Client: <span className="text-zinc-200">{pendingDeleteProject.clientName}</span> •{' '}
                {pendingDeleteProject.occasion}
              </div>
              <div className="text-[11px] text-zinc-500">
                {pendingDeleteProject.sheets.length} sheet(s) • {pendingDeleteProject.photos.length}{' '}
                imported photo(s)
              </div>
            </div>

            <p className="mt-3 text-[11px] leading-relaxed text-zinc-400">
              This will permanently remove the saved project and all designed sheets from EasyAlbum.
              Original photo files on your computer will stay untouched.
            </p>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingDeleteProject(null)}
                className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const idToDelete = pendingDeleteProject.id;
                  setPendingDeleteProject(null);
                  onDeleteProject(idToDelete);
                }}
                className="flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-500"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Yes, Delete Client Folder
              </button>
            </div>
          </div>
        </div>
      )}

      {editingProject && onUpdateProjectInfo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setEditingProject(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!editDraft.name.trim()) return;
              onUpdateProjectInfo(editingProject.id, {
                name: editDraft.name.trim(),
                clientName: editDraft.clientName.trim() || 'Client',
                occasion: editDraft.occasion,
                eventDate: editDraft.eventDate.trim() || undefined,
                clientPhone: editDraft.clientPhone.trim() || undefined,
                notes: editDraft.notes.trim() || undefined,
              });
              setEditingProject(null);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-2xl border border-zinc-700 bg-zinc-900 p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-100">Edit Client &amp; Album Info</h3>
              <button
                type="button"
                onClick={() => setEditingProject(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                Album / Folder Name
              </label>
              <input
                type="text"
                required
                value={editDraft.name}
                onChange={(e) => setEditDraft((d) => ({ ...d, name: e.target.value }))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                Couple / Client Name
              </label>
              <input
                type="text"
                value={editDraft.clientName}
                onChange={(e) => setEditDraft((d) => ({ ...d, clientName: e.target.value }))}
                placeholder="e.g., Sagir & Muskan"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                  Occasion
                </label>
                <select
                  value={editDraft.occasion}
                  onChange={(e) =>
                    setEditDraft((d) => ({ ...d, occasion: e.target.value as OccasionCategory }))
                  }
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-100"
                >
                  {OCCASION_CATEGORIES.map((occ) => (
                    <option key={occ} value={occ}>
                      {occ}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                  Event Date
                </label>
                <input
                  type="text"
                  value={editDraft.eventDate}
                  onChange={(e) => setEditDraft((d) => ({ ...d, eventDate: e.target.value }))}
                  placeholder="e.g., 24 Dec 2026"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                Phone / WhatsApp
              </label>
              <input
                type="text"
                value={editDraft.clientPhone}
                onChange={(e) => setEditDraft((d) => ({ ...d, clientPhone: e.target.value }))}
                placeholder="e.g., +91 98765 43210"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                Notes (sheet count, cover style, etc.)
              </label>
              <textarea
                rows={2}
                value={editDraft.notes}
                onChange={(e) => setEditDraft((d) => ({ ...d, notes: e.target.value }))}
                placeholder="Optional client instructions..."
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingProject(null)}
                className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400"
              >
                Save Client Info
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
