import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  BookOpen,
  BookmarkPlus,
  Check,
  ChevronDown,
  Columns2,
  Copy,
  Download,
  Eraser,
  ExternalLink,
  Eye,
  FileCode2,
  FolderPlus,
  FolderUp,
  Grid,
  ImagePlus,
  Layers,
  LayoutTemplate,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Redo2,
  RefreshCw,
  Save,
  Settings,
  Shapes,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Wand2,
  X,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import {
  autoGenerateSheets,
  cloneTemplateTextOverlays,
  computeInitialPanY,
  createEmptyPlacements,
  fillTemplateWithPhotos,
} from '../shared/autoFill';
import { cloneTemplateDesignElements } from '../shared/sheetLayout';
import { DEFAULT_ADJUSTMENTS, getOrientation } from '../shared/presets';
import {
  AlbumProject,
  AlbumSheet,
  AlbumSizePreset,
  AlbumTemplate,
  AuthStatus,
  ColorPreset,
  CustomFontItem,
  CustomSlotRect,
  DesignElement,
  DesignShapeType,
  OCCASION_CATEGORIES,
  OccasionCategory,
  PhotoAdjustments,
  PhotoItem,
  SlotPlacement,
  SlotTransformOverride,
  TemplateSlot,
  TextOverlay,
} from '../shared/types';
import { AccessControlModal } from './components/AccessControlModal';
import { AiCorrectionModal } from './components/AiCorrectionModal';
import { AuthGateScreen } from './components/AuthGateScreen';
import { EasyAlbumBrowser } from './components/EasyAlbumBrowser';
import { ExportModal } from './components/ExportModal';
import { MarketPsdModal } from './components/MarketPsdModal';
import { PhotoEditorInspector } from './components/PhotoEditorInspector';
import { ProjectDashboard } from './components/ProjectDashboard';
import { PsdLibraryStudio } from './components/PsdLibraryStudio';
import { PsdSlotFixerModal } from './components/PsdSlotFixerModal';
import { SaveTemplateModal } from './components/SaveTemplateModal';
import { SettingsModal } from './components/SettingsModal';
import { SheetCanvas } from './components/SheetCanvas';
import { SlotPhotoPickerModal } from './components/SlotPhotoPickerModal';
import { SpotRetouchModal } from './components/SpotRetouchModal';
import { UserManualModal } from './components/UserManualModal';
import { albumApi } from './api';
import { bumpMediaCache, mediaUrl } from './media';

export default function App() {
  const [projects, setProjects] = useState<AlbumProject[]>([]);
  const [activeProject, setActiveProject] = useState<AlbumProject | null>(null);
  const [templates, setTemplates] = useState<AlbumTemplate[]>([]);
  const [activeSheetId, setActiveSheetId] = useState<string | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [selectedSlotIds, setSelectedSlotIds] = useState<string[]>([]);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [designUnlocked, setDesignUnlocked] = useState<boolean>(false);
  const [unpackingElements, setUnpackingElements] = useState<boolean>(false);
  const unpackedAttemptedRef = useRef<Set<string>>(new Set());
  const [inspectorTab, setInspectorTab] = useState<'photo' | 'frame' | 'design' | 'sheet'>('photo');
  const [replaceBoxMode, setReplaceBoxMode] = useState(false);
  const [customFonts, setCustomFonts] = useState<CustomFontItem[]>([]);
  const [customCategories, setCustomCategories] = useState<string[]>([]);

  // Selections for EasyAlbum batch conversion
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(new Set());
  const [selectedTemplateIds, setSelectedTemplateIds] = useState<Set<string>>(new Set());
  const [selectedSheetIds, setSelectedSheetIds] = useState<Set<string>>(new Set());
  const [swapSourceSheetId, setSwapSourceSheetId] = useState<string | null>(null);
  const [dragOverSheetId, setDragOverSheetId] = useState<string | null>(null);
  const [pendingDeleteSheets, setPendingDeleteSheets] = useState<AlbumSheet[] | null>(null);

  // Filters & UI state
  const [workspaceMode, setWorkspaceMode] = useState<'designer' | 'browser' | 'psd-studio'>('designer');
  const [leftTab, setLeftTab] = useState<'templates' | 'sheets'>('templates');
  const [mobilePane, setMobilePane] = useState<'canvas' | 'templates' | 'edit' | 'photos'>('canvas');
  const [templateOccasionFilter, setTemplateOccasionFilter] = useState<string>('All');
  const [templateSourceFilter, setTemplateSourceFilter] = useState<'all' | 'market-psd' | 'builtin'>('all');
  const [templateSlotFilter, setTemplateSlotFilter] = useState<string>('ALL');
  const [templateUsageFilter, setTemplateUsageFilter] = useState<'all' | 'unused' | 'used'>('all');
  const [templateSearch, setTemplateSearch] = useState<string>('');
  const [visibleTemplateLimit, setVisibleTemplateLimit] = useState<number>(30);
  const [visiblePhotoLimit, setVisiblePhotoLimit] = useState<number>(40);
  const [isEditClientModalOpen, setIsEditClientModalOpen] = useState(false);
  const [clientDraft, setClientDraft] = useState<{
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
  const [photoOccasionFilter, setPhotoOccasionFilter] = useState<string>('All');
  const [showUnusedOnly, setShowUnusedOnly] = useState(false);
  const [importPhotoOccasion, setImportPhotoOccasion] = useState<OccasionCategory>('Wedding');
  const [showGuides, setShowGuides] = useState(true);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Modals
  const [isMarketPsdOpen, setIsMarketPsdOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAiCorrectionOpen, setIsAiCorrectionOpen] = useState(false);
  const [isSaveTemplateOpen, setIsSaveTemplateOpen] = useState(false);
  const [isRetouchOpen, setIsRetouchOpen] = useState(false);
  const [isManualOpen, setIsManualOpen] = useState<boolean>(
    () => typeof window !== 'undefined' && window.localStorage.getItem('easyalbum_hide_manual') !== '1'
  );
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);
  const [isPsMenuOpen, setIsPsMenuOpen] = useState(false);
  const [pickerSlotId, setPickerSlotId] = useState<string | null>(null);
  const [fixingSlotTemplate, setFixingSlotTemplate] = useState<AlbumTemplate | null>(null);
  const [copiedAdjustments, setCopiedAdjustments] = useState<PhotoAdjustments | null>(null);
  const [historyPast, setHistoryPast] = useState<AlbumProject[]>([]);
  const [historyFuture, setHistoryFuture] = useState<AlbumProject[]>([]);

  const notify = useCallback((msg: string) => {
    setStatusBanner(msg);
    setTimeout(() => {
      setStatusBanner((cur) => (cur === msg ? null : cur));
    }, 3500);
  }, []);

  const loadStudioData = useCallback(async () => {
    const [projList, tplList, fontList, settings] = await Promise.all([
      albumApi.listProjects(),
      albumApi.listTemplates(),
      albumApi.listFonts(),
      albumApi.getSettings(),
    ]);
    setProjects(projList);
    setTemplates(tplList);
    setCustomFonts(fontList);
    setCustomCategories(settings.customCategories || []);
  }, []);

  const refreshAuthAndData = useCallback(async () => {
    const st = await albumApi.getAuthStatus();
    setAuthStatus(st);
    if (!st.authRequired || st.authenticated) {
      await loadStudioData();
    } else {
      setProjects([]);
      setTemplates([]);
      setActiveProject(null);
    }
  }, [loadStudioData]);

  useEffect(() => {
    void refreshAuthAndData();
  }, [refreshAuthAndData]);

  // Periodically check pending online access requests when signed in as Admin
  useEffect(() => {
    if (!authStatus?.authenticated || authStatus.role !== 'admin') return;
    const timer = window.setInterval(() => {
      albumApi.getAuthStatus().then((st) => setAuthStatus(st)).catch(() => {});
    }, 15000);
    return () => window.clearInterval(timer);
  }, [authStatus?.authenticated, authStatus?.role]);

  useEffect(() => {
    let styleEl = document.getElementById('easyalbum-custom-fonts') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'easyalbum-custom-fonts';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = customFonts
      .map(
        (f) =>
          `@font-face { font-family: '${f.family.replace(/'/g, "\\'")}'; src: url('${mediaUrl(
            f.filePath
          )}') format('${f.format}'); font-display: swap; }`
      )
      .join('\n');
  }, [customFonts]);

  const templatesById = useMemo(
    () => new Map<string, AlbumTemplate>(templates.map((t) => [t.id, t])),
    [templates]
  );

  const activeProjectRef = useRef<AlbumProject | null>(null);
  activeProjectRef.current = activeProject;
  const saveTimerRef = useRef<number | null>(null);
  const historyArmedRef = useRef<boolean>(true);
  const historyResetTimerRef = useRef<number | null>(null);

  const persistProject = useCallback(
    async (next: AlbumProject, recordHistory = true, immediate = false) => {
      const current = activeProjectRef.current;
      if (recordHistory && current && current.id === next.id) {
        if (historyArmedRef.current) {
          setHistoryPast((prev) => [...prev.slice(-29), current]);
          setHistoryFuture([]);
          historyArmedRef.current = false;
        }
        if (historyResetTimerRef.current) window.clearTimeout(historyResetTimerRef.current);
        historyResetTimerRef.current = window.setTimeout(() => {
          historyArmedRef.current = true;
        }, 500);
      }
      activeProjectRef.current = next;
      setActiveProject(next);

      const flushSave = async (projToSave: AlbumProject) => {
        const saved = await albumApi.saveProject(projToSave);
        setProjects((prev) => {
          const idx = prev.findIndex((p) => p.id === saved.id);
          if (idx === -1) return [saved, ...prev];
          const copy = [...prev];
          copy[idx] = saved;
          return copy;
        });
      };

      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      if (immediate) {
        await flushSave(next);
      } else {
        saveTimerRef.current = window.setTimeout(() => {
          saveTimerRef.current = null;
          if (activeProjectRef.current) {
            void flushSave(activeProjectRef.current);
          }
        }, 420);
      }
    },
    []
  );

  // Ensure pending debounced edits (gradient, brightness, etc.) flush before tab close/reload
  useEffect(() => {
    const onUnload = () => {
      if (saveTimerRef.current && activeProjectRef.current && typeof navigator !== 'undefined' && navigator.sendBeacon) {
        const blob = new Blob([JSON.stringify(activeProjectRef.current)], {
          type: 'application/json',
        });
        navigator.sendBeacon('/api/projects/save', blob);
      }
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);

  const handleUndo = useCallback(async () => {
    if (!activeProject || historyPast.length === 0) return;
    const prevSnapshot = historyPast[historyPast.length - 1];
    setHistoryPast((p) => p.slice(0, -1));
    setHistoryFuture((f) => [activeProject, ...f.slice(0, 29)]);
    await persistProject(prevSnapshot, false);
    notify('Undo');
  }, [activeProject, historyPast, persistProject, notify]);

  const handleRedo = useCallback(async () => {
    if (!activeProject || historyFuture.length === 0) return;
    const nextSnapshot = historyFuture[0];
    setHistoryFuture((f) => f.slice(1));
    setHistoryPast((p) => [...p.slice(-29), activeProject]);
    await persistProject(nextSnapshot, false);
    notify('Redo');
  }, [activeProject, historyFuture, persistProject, notify]);

  const handleCreateProject = async (params: {
    name: string;
    clientName: string;
    occasion: OccasionCategory;
    sizePreset: AlbumSizePreset;
  }) => {
    let availableTemplates = templates;
    if (availableTemplates.length === 0) {
      availableTemplates = await albumApi.listTemplates();
      setTemplates(availableTemplates);
    }
    const defaultTpl =
      availableTemplates.find((t) => t.occasion === params.occasion) || availableTemplates[0];
    const firstSheet: AlbumSheet | null = defaultTpl
      ? {
          id: `sheet-${uuidv4().slice(0, 8)}`,
          sheetNumber: 1,
          title: `Sheet 01 — ${params.occasion}`,
          occasion: params.occasion,
          templateId: defaultTpl.id,
          placements: createEmptyPlacements(defaultTpl),
          textOverlays: cloneTemplateTextOverlays(defaultTpl),
          psdTextSynced: true,
        }
      : null;

    const proj: AlbumProject = {
      id: `proj-${uuidv4().slice(0, 8)}`,
      name: params.name,
      clientName: params.clientName,
      occasion: params.occasion,
      sizePreset: params.sizePreset,
      photos: [],
      sheets: firstSheet ? [firstSheet] : [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await persistProject(proj);
    setImportPhotoOccasion(params.occasion);
    setActiveSheetId(firstSheet?.id || null);
    setSelectedSlotId(defaultTpl?.slots[0]?.id || null);
    setSelectedPhotoIds(new Set());
  };

  const handleOpenProject = (proj: AlbumProject) => {
    setHistoryPast([]);
    setHistoryFuture([]);
    setVisibleTemplateLimit(30);
    setVisiblePhotoLimit(40);
    setActiveProject(proj);
    setImportPhotoOccasion(proj.occasion);
    const first = proj.sheets[0];
    setActiveSheetId(first?.id || null);
    const tpl = first ? templatesById.get(first.templateId) : undefined;
    setSelectedSlotId(tpl?.slots[0]?.id || null);
    setSelectedSlotIds([]);
    setSelectedPhotoIds(new Set());
  };

  const handleUpdateProjectInfo = async (
    projectId: string,
    patch: {
      name: string;
      clientName: string;
      occasion: OccasionCategory;
      eventDate?: string;
      clientPhone?: string;
      notes?: string;
    }
  ) => {
    const target =
      activeProject?.id === projectId
        ? activeProject
        : projects.find((p) => p.id === projectId);
    if (!target) return;
    const updated: AlbumProject = {
      ...target,
      name: patch.name,
      clientName: patch.clientName,
      occasion: patch.occasion,
      eventDate: patch.eventDate,
      clientPhone: patch.clientPhone,
      notes: patch.notes,
      updatedAt: new Date().toISOString(),
    };
    const saved = await albumApi.saveProject(updated);
    setProjects((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
    if (activeProject?.id === saved.id) {
      activeProjectRef.current = saved;
      setActiveProject(saved);
    }
    notify(`Updated client info for "${saved.name}".`);
  };

  const handleDeleteProject = async (projectId: string) => {
    const target = projects.find((p) => p.id === projectId);
    await albumApi.deleteProject(projectId);
    setProjects((prev) => prev.filter((p) => p.id !== projectId));
    if (activeProject?.id === projectId) {
      setActiveProject(null);
    }
    notify(`Deleted client project "${target?.name || projectId}".`);
  };

  // Photo Import
  const handleImportPhotoFolder = async () => {
    if (!activeProject) return;
    const folder = await albumApi.pickFolder('Select Occasion / Event Photo Folder');
    if (!folder) return;
    notify('Importing photos from folder...');
    const imported = await albumApi.importPhotoFolder(folder, importPhotoOccasion);
    if (imported.length === 0) {
      notify('No supported image files found in folder.');
      return;
    }
    const existingIds = new Set(activeProject.photos.map((p) => p.id));
    const uniqueNew = imported.filter((p) => !existingIds.has(p.id));
    await persistProject({
      ...activeProject,
      photos: [...activeProject.photos, ...uniqueNew],
    });
    notify(`Imported ${uniqueNew.length} photo(s) tagged as ${importPhotoOccasion}.`);
  };

  const handleImportPhotoFiles = async () => {
    if (!activeProject) return;
    const files = await albumApi.pickFiles({
      title: 'Select Event Photos',
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'tif', 'tiff'] }],
      multi: true,
    });
    if (!files || files.length === 0) return;
    const imported = await albumApi.importPhotoFiles(files, importPhotoOccasion);
    const existingIds = new Set(activeProject.photos.map((p) => p.id));
    const uniqueNew = imported.filter((p) => !existingIds.has(p.id));
    await persistProject({
      ...activeProject,
      photos: [...activeProject.photos, ...uniqueNew],
    });
    notify(`Added ${uniqueNew.length} photo(s).`);
  };

  const activeSheet = useMemo(
    () => activeProject?.sheets.find((s) => s.id === activeSheetId) || null,
    [activeProject, activeSheetId]
  );

  const activeTemplate = useMemo(
    () => (activeSheet ? templatesById.get(activeSheet.templateId) : undefined),
    [activeSheet, templatesById]
  );

  // Auto-load newly extracted PSD text layers & unpacked PSD artwork elements onto active sheets
  useEffect(() => {
    const proj = activeProjectRef.current;
    if (!proj || !activeSheet || !activeTemplate) return;
    if (
      !activeSheet.psdTextSynced &&
      activeTemplate.textLayers &&
      activeTemplate.textLayers.length > 0 &&
      activeSheet.textOverlays.length === 0
    ) {
      const cloned = cloneTemplateTextOverlays(activeTemplate);
      const nextSheets = proj.sheets.map((s) =>
        s.id === activeSheet.id ? { ...s, textOverlays: cloned, psdTextSynced: true } : s
      );
      void persistProject({ ...proj, sheets: nextSheets }, false);
      return;
    }

    if (
      designUnlocked &&
      activeTemplate.source === 'market-psd' &&
      !activeTemplate.elementsSynced &&
      !unpackedAttemptedRef.current.has(activeTemplate.id)
    ) {
      unpackedAttemptedRef.current.add(activeTemplate.id);
      setUnpackingElements(true);
      albumApi
        .unpackTemplateElements(activeTemplate.id)
        .then((updatedTpl) => {
          if (!updatedTpl) return;
          setTemplates((prev) => prev.map((x) => (x.id === updatedTpl.id ? updatedTpl : x)));
        })
        .catch(() => {
          // Safe fallback: flat background/overlay still render cleanly
        })
        .finally(() => setUnpackingElements(false));
      return;
    }

    if (
      activeTemplate.elementsSynced &&
      activeTemplate.designElements &&
      activeTemplate.designElements.length > 0 &&
      !activeSheet.elementsSynced
    ) {
      const customShapes = (activeSheet.elements || []).filter((e) => e.kind === 'shape');
      const nextElements = [...cloneTemplateDesignElements(activeTemplate), ...customShapes];
      const nextSheets = proj.sheets.map((s) =>
        s.id === activeSheet.id ? { ...s, elements: nextElements, elementsSynced: true } : s
      );
      void persistProject({ ...proj, sheets: nextSheets }, false);
    }
  }, [activeSheet, activeTemplate, designUnlocked, persistProject]);

  // Usage counter per photo across all sheets + live Photoshop placements (supports multi-use)
  const photoUsageCount = useMemo(() => {
    const counts = new Map<string, number>();
    if (!activeProject) return counts;
    for (const s of activeProject.sheets) {
      for (const pl of Object.values(s.placements)) {
        if (pl.photoId) {
          counts.set(pl.photoId, (counts.get(pl.photoId) || 0) + 1);
        }
      }
    }
    if (activeProject.photoshopUsedCounts) {
      for (const [pid, cnt] of Object.entries(activeProject.photoshopUsedCounts)) {
        if (cnt > 0) {
          counts.set(pid, (counts.get(pid) || 0) + cnt);
        }
      }
    }
    return counts;
  }, [activeProject]);

  // Usage tracker per PSD template across all sheets in the active client album
  const templateUsageSheets = useMemo(() => {
    const map = new Map<string, number[]>();
    if (!activeProject) return map;
    for (const s of activeProject.sheets) {
      const list = map.get(s.templateId) || [];
      list.push(s.sheetNumber);
      map.set(s.templateId, list);
    }
    return map;
  }, [activeProject]);

  const updateSheet = useCallback(
    async (sheetId: string, updater: (s: AlbumSheet) => AlbumSheet) => {
      const current = activeProjectRef.current;
      if (!current) return;
      const nextSheets = current.sheets.map((s) => (s.id === sheetId ? updater(s) : s));
      await persistProject({ ...current, sheets: nextSheets });
    },
    [persistProject]
  );

  const handleApplyTemplateToCurrentSheet = async (tpl: AlbumTemplate) => {
    if (!activeProject) return;
    if (!activeSheet) {
      // Create first sheet with this template
      const selectedPhotos = activeProject.photos.filter((p) => selectedPhotoIds.has(p.id));
      const placements =
        selectedPhotos.length > 0
          ? fillTemplateWithPhotos(tpl, selectedPhotos)
          : createEmptyPlacements(tpl);
      const newSheet: AlbumSheet = {
        id: `sheet-${uuidv4().slice(0, 8)}`,
        sheetNumber: 1,
        title: `Sheet 01 — ${tpl.occasion}`,
        occasion: tpl.occasion,
        templateId: tpl.id,
        placements,
        textOverlays: cloneTemplateTextOverlays(tpl),
        psdTextSynced: true,
        elements: cloneTemplateDesignElements(tpl),
        elementsSynced: Boolean(tpl.elementsSynced && tpl.designElements?.length),
        sheetGrade: tpl.defaultSheetGrade ? { ...tpl.defaultSheetGrade } : undefined,
      };
      await persistProject({ ...activeProject, sheets: [newSheet] });
      setActiveSheetId(newSheet.id);
      setSelectedSlotId(tpl.slots[0]?.id || null);
      return;
    }

    // Preserve currently placed photos on this sheet when switching template!
    const currentPhotoIds = Object.values(activeSheet.placements)
      .map((pl) => pl.photoId)
      .filter((id): id is string => !!id);
    const currentPhotos = currentPhotoIds
      .map((id) => activeProject.photos.find((p) => p.id === id))
      .filter((p): p is PhotoItem => !!p);

    const selectedPhotos = activeProject.photos.filter((p) => selectedPhotoIds.has(p.id));
    const photosToPlace = currentPhotos.length > 0 ? currentPhotos : selectedPhotos;

    const nextPlacements =
      photosToPlace.length > 0
        ? fillTemplateWithPhotos(tpl, photosToPlace)
        : createEmptyPlacements(tpl);

    await updateSheet(activeSheet.id, (s) => ({
      ...s,
      templateId: tpl.id,
      placements: nextPlacements,
      slotOverrides: undefined,
      extraSlots: undefined,
      textOverlays: cloneTemplateTextOverlays(tpl),
      psdTextSynced: true,
      elements: cloneTemplateDesignElements(tpl),
      elementsSynced: Boolean(tpl.elementsSynced && tpl.designElements?.length),
      sheetGrade: tpl.defaultSheetGrade ? { ...tpl.defaultSheetGrade } : undefined,
    }));
    setSelectedElementId(null);
    setSelectedSlotId(tpl.slots[0]?.id || null);
    notify(`Applied template "${tpl.name}"`);
  };

  const handleCreateSheetWithTemplate = async (tpl: AlbumTemplate) => {
    if (!activeProject) return;
    const selectedPhotos = activeProject.photos.filter((p) => selectedPhotoIds.has(p.id));
    const placements =
      selectedPhotos.length > 0
        ? fillTemplateWithPhotos(tpl, selectedPhotos)
        : createEmptyPlacements(tpl);
    const nextNo = activeProject.sheets.length + 1;
    const newSheet: AlbumSheet = {
      id: `sheet-${uuidv4().slice(0, 8)}`,
      sheetNumber: nextNo,
      title: `Sheet ${String(nextNo).padStart(2, '0')} — ${tpl.occasion}`,
      occasion: tpl.occasion,
      templateId: tpl.id,
      placements,
      textOverlays: cloneTemplateTextOverlays(tpl),
      psdTextSynced: true,
      elements: cloneTemplateDesignElements(tpl),
      elementsSynced: Boolean(tpl.elementsSynced && tpl.designElements?.length),
      sheetGrade: tpl.defaultSheetGrade ? { ...tpl.defaultSheetGrade } : undefined,
    };
    await persistProject({
      ...activeProject,
      sheets: [...activeProject.sheets, newSheet],
    });
    setActiveSheetId(newSheet.id);
    setSelectedSlotId(tpl.slots[0]?.id || null);
    notify(`Created Sheet ${nextNo} with "${tpl.name}"`);
  };

  /**
   * EasyAlbum Core Feature:
   * Takes selected photos (or all unused photos) + selected templates (or occasion-matched templates)
   * and converts them into designed album sheets automatically!
   */
  const handleAutoDesignSheets = async () => {
    if (!activeProject) return;
    let photosToUse = activeProject.photos.filter((p) => selectedPhotoIds.has(p.id));
    if (photosToUse.length === 0) {
      photosToUse = activeProject.photos.filter((p) => (photoUsageCount.get(p.id) || 0) === 0);
    }
    if (photosToUse.length === 0) {
      notify('Select photos in the bottom bin (or import new photos) first.');
      return;
    }

    let templatesToUse = templates.filter((t) => selectedTemplateIds.has(t.id));
    if (templatesToUse.length === 0) {
      // Fallback: templates matching current occasion filter or project occasion, or all
      const occMatch = templates.filter(
        (t) =>
          (photoOccasionFilter !== 'All' && t.occasion === photoOccasionFilter) ||
          t.occasion === activeProject.occasion
      );
      templatesToUse = occMatch.length > 0 ? occMatch : templates;
    }

    const generated = autoGenerateSheets({
      photos: photosToUse,
      templates: templatesToUse,
      occasion:
        photoOccasionFilter !== 'All'
          ? (photoOccasionFilter as OccasionCategory)
          : activeProject.occasion,
      startingSheetNumber: activeProject.sheets.length + 1,
    });

    if (generated.length === 0) return;

    await persistProject({
      ...activeProject,
      sheets: [...activeProject.sheets, ...generated],
    });
    setActiveSheetId(generated[0].id);
    const firstTpl = templatesById.get(generated[0].templateId);
    setSelectedSlotId(firstTpl?.slots[0]?.id || null);
    setSelectedPhotoIds(new Set());
    setLeftTab('sheets');
    notify(`Auto-designed ${generated.length} sheet(s) from ${photosToUse.length} photos!`);
  };

  const handleSyncPhotoDimensions = useCallback(
    (photoId: string, width: number, height: number) => {
      const proj = activeProjectRef.current;
      if (!proj || width <= 0 || height <= 0) return;
      const orientation = getOrientation(width, height);
      let changed = false;
      const nextPhotos = proj.photos.map((p) => {
        if (p.id === photoId && (p.width !== width || p.height !== height || p.orientation !== orientation)) {
          changed = true;
          return { ...p, width, height, orientation };
        }
        return p;
      });
      if (changed) {
        void persistProject({ ...proj, photos: nextPhotos }, false);
      }
    },
    [persistProject]
  );

  const handleAssignPhotoToSlot = async (slotId: string, photoId: string) => {
    if (!activeSheet) return;
    const photo = activeProject?.photos.find((p) => p.id === photoId);
    const slot = activeTemplate?.slots.find((s) => s.id === slotId);
    const initPanY = photo && slot ? computeInitialPanY(photo, slot) : 0;
    const tplSlotDefaults = activeTemplate?.defaultSlotStyles?.[slotId];
    await updateSheet(activeSheet.id, (s) => {
      const existing = s.placements[slotId];
      return {
        ...s,
        placements: {
          ...s.placements,
          [slotId]: {
            ...(existing || {
              slotId,
              photoId: null,
              zoom: 1,
              panX: 0,
              panY: 0,
              rotation: 0,
              flipH: false,
              borderWidth: tplSlotDefaults?.borderWidth,
              borderColor: tplSlotDefaults?.borderColor,
              cornerRadius: tplSlotDefaults?.cornerRadius,
              shadowBlur: tplSlotDefaults?.shadowBlur,
              opacity: tplSlotDefaults?.opacity,
              adjustments: tplSlotDefaults?.adjustments
                ? { ...DEFAULT_ADJUSTMENTS, ...tplSlotDefaults.adjustments }
                : { ...DEFAULT_ADJUSTMENTS },
            }),
            photoId,
            zoom: 1,
            panX: 0,
            panY: initPanY,
          },
        },
      };
    });
    setSelectedSlotId(slotId);
  };

  const handleSelectSlot = useCallback((slotId: string | null, multi = false) => {
    if (!slotId) {
      setSelectedSlotId(null);
      setSelectedSlotIds([]);
      return;
    }
    setSelectedTextId(null);
    setSelectedElementId(null);
    if (!multi) {
      setSelectedSlotId(slotId);
      setSelectedSlotIds([slotId]);
      return;
    }
    setSelectedSlotIds((prev) => {
      const base = prev.length > 0 ? prev : selectedSlotId ? [selectedSlotId] : [];
      if (base.includes(slotId)) {
        const next = base.filter((id) => id !== slotId);
        if (next.length === 0) {
          setSelectedSlotId(null);
        } else if (selectedSlotId === slotId) {
          setSelectedSlotId(next[next.length - 1]);
        }
        return next;
      }
      setSelectedSlotId(slotId);
      return [...base, slotId];
    });
  }, [selectedSlotId]);

  const handleApplyAdjustmentsPatchToSlots = async (
    slotIds: string[],
    patch: Partial<PhotoAdjustments>
  ) => {
    if (!activeSheet || slotIds.length === 0) return;
    await updateSheet(activeSheet.id, (s) => {
      const nextPlacements = { ...s.placements };
      for (const sid of slotIds) {
        const cur = nextPlacements[sid];
        if (!cur) continue;
        const base = cur.adjustments || DEFAULT_ADJUSTMENTS;
        const merged: PhotoAdjustments = { ...base, ...patch };
        // Deep-merge nested Photoshop Camera Raw structures unless explicitly reset to undefined
        if ('hsl' in patch) {
          merged.hsl =
            patch.hsl === undefined
              ? undefined
              : {
                  ...(base.hsl || {}),
                  ...patch.hsl,
                };
        }
        if ('curve' in patch) {
          merged.curve =
            patch.curve === undefined
              ? undefined
              : {
                  ...(base.curve || {}),
                  ...patch.curve,
                };
        }
        if ('colorGrade' in patch) {
          merged.colorGrade =
            patch.colorGrade === undefined
              ? undefined
              : {
                  ...(base.colorGrade || {}),
                  ...patch.colorGrade,
                };
        }
        nextPlacements[sid] = { ...cur, adjustments: merged };
      }
      return { ...s, placements: nextPlacements };
    });
  };

  const handleUpdatePlacement = async (slotId: string, patch: Partial<SlotPlacement>) => {
    if (!activeSheet) return;
    await updateSheet(activeSheet.id, (s) => {
      const cur = s.placements[slotId] || {
        slotId,
        photoId: null,
        zoom: 1,
        panX: 0,
        panY: 0,
        rotation: 0,
        flipH: false,
        adjustments: { ...DEFAULT_ADJUSTMENTS },
      };
      return {
        ...s,
        placements: {
          ...s.placements,
          [slotId]: { ...cur, ...patch },
        },
      };
    });
  };

  const handleSwapSlots = async (slotA: string, slotB: string) => {
    if (!activeSheet) return;
    await updateSheet(activeSheet.id, (s) => {
      const a = s.placements[slotA];
      const b = s.placements[slotB];
      return {
        ...s,
        placements: {
          ...s.placements,
          [slotA]: { ...(b || { slotId: slotA, photoId: null, zoom: 1, panX: 0, panY: 0, rotation: 0, flipH: false, adjustments: { ...DEFAULT_ADJUSTMENTS } }), slotId: slotA },
          [slotB]: { ...(a || { slotId: slotB, photoId: null, zoom: 1, panX: 0, panY: 0, rotation: 0, flipH: false, adjustments: { ...DEFAULT_ADJUSTMENTS } }), slotId: slotB },
        },
      };
    });
  };

  const renumberAlbumSheets = (list: AlbumSheet[]): AlbumSheet[] =>
    list.map((s, i) => {
      const nextNum = i + 1;
      const padded = String(nextNum).padStart(2, '0');
      const nextTitle = /^Sheet \d+\s+—\s+/i.test(s.title)
        ? s.title.replace(/^Sheet \d+\s+—\s+/i, `Sheet ${padded} — `)
        : s.title;
      return { ...s, sheetNumber: nextNum, title: nextTitle };
    });

  const handleDeleteSheets = async (sheetIds: string[]) => {
    if (!activeProject || sheetIds.length === 0) return;
    const removeSet = new Set(sheetIds);
    const filtered = renumberAlbumSheets(
      activeProject.sheets.filter((s) => !removeSet.has(s.id))
    );
    await persistProject({ ...activeProject, sheets: filtered }, true, true);
    if (activeSheetId && removeSet.has(activeSheetId)) {
      setActiveSheetId(filtered[0]?.id || null);
    }
    if (swapSourceSheetId && removeSet.has(swapSourceSheetId)) {
      setSwapSourceSheetId(null);
    }
    setSelectedSheetIds((prev) => {
      const next = new Set(prev);
      for (const id of sheetIds) next.delete(id);
      return next;
    });
    notify(`Deleted ${sheetIds.length} sheet(s) from album (Ctrl+Z to undo).`);
  };

  const handleMoveSheet = async (sheetId: string, dir: -1 | 1) => {
    if (!activeProject) return;
    const idx = activeProject.sheets.findIndex((s) => s.id === sheetId);
    const target = idx + dir;
    if (idx === -1 || target < 0 || target >= activeProject.sheets.length) return;
    const copy = [...activeProject.sheets];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    const renumbered = renumberAlbumSheets(copy);
    await persistProject({ ...activeProject, sheets: renumbered });
  };

  const handleSwapSheets = async (sheetAId: string, sheetBId: string) => {
    if (!activeProject || sheetAId === sheetBId) return;
    const idxA = activeProject.sheets.findIndex((s) => s.id === sheetAId);
    const idxB = activeProject.sheets.findIndex((s) => s.id === sheetBId);
    if (idxA === -1 || idxB === -1) return;
    const numA = activeProject.sheets[idxA].sheetNumber;
    const numB = activeProject.sheets[idxB].sheetNumber;
    const copy = [...activeProject.sheets];
    [copy[idxA], copy[idxB]] = [copy[idxB], copy[idxA]];
    const renumbered = renumberAlbumSheets(copy);
    await persistProject({ ...activeProject, sheets: renumbered }, true, true);
    setSwapSourceSheetId(null);
    setDragOverSheetId(null);
    notify(`Swapped Sheet #${numA} ↔ Sheet #${numB}.`);
  };

  const handleDuplicateSheet = async (sheet: AlbumSheet) => {
    if (!activeProject) return;
    const copy: AlbumSheet = {
      ...JSON.parse(JSON.stringify(sheet)),
      id: `sheet-${uuidv4().slice(0, 8)}`,
      sheetNumber: activeProject.sheets.length + 1,
      title: `${sheet.title} (Copy)`,
    };
    await persistProject({
      ...activeProject,
      sheets: [...activeProject.sheets, copy],
    });
    setActiveSheetId(copy.id);
  };

  const handleAddTextOverlay = async (presetText?: string, patch?: Partial<TextOverlay>) => {
    if (!activeSheet) return;
    const isCoverPatch = !!patch?.coverBgColor;
    const overlay: TextOverlay = {
      id: `txt-${uuidv4().slice(0, 6)}`,
      text: presetText || activeProject?.clientName || 'Wedding Memories',
      x: 0.5,
      y: isCoverPatch ? 0.5 : presetText ? 0.08 : 0.92,
      boxWidth: isCoverPatch ? 0.28 : undefined,
      boxHeight: isCoverPatch ? 0.08 : undefined,
      fontSize: 84,
      fontFamily: 'Georgia',
      color: isCoverPatch ? '#18181b' : '#f5e1a4',
      align: 'center',
      bold: true,
      italic: false,
      edited: true,
      ...patch,
    };
    await updateSheet(activeSheet.id, (s) => ({
      ...s,
      textOverlays: [...s.textOverlays, overlay],
    }));
    setSelectedSlotId(null);
    setSelectedTextId(overlay.id);
    setInspectorTab('sheet');
  };

  const handleUpdateTextOverlay = async (textId: string, patch: Partial<TextOverlay>) => {
    if (!activeSheet) return;
    await updateSheet(activeSheet.id, (s) => ({
      ...s,
      textOverlays: s.textOverlays.map((t) => (t.id === textId ? { ...t, ...patch } : t)),
    }));
  };

  const handleDeleteTextOverlay = async (textId: string) => {
    if (!activeSheet) return;
    const current = activeProjectRef.current;
    if (!current) return;
    const nextSheets = current.sheets.map((s) =>
      s.id === activeSheet.id
        ? {
            ...s,
            psdTextSynced: true,
            textOverlays: s.textOverlays.filter((t) => t.id !== textId),
          }
        : s
    );
    await persistProject({ ...current, sheets: nextSheets }, true, true);
    if (selectedTextId === textId) setSelectedTextId(null);
  };

  const handleUpdateSlotOverride = async (
    slotId: string,
    patch: Partial<SlotTransformOverride>
  ) => {
    if (!activeSheet) return;
    await updateSheet(activeSheet.id, (s) => {
      const nextMap = { ...(s.slotOverrides || {}) };
      const cur = nextMap[slotId] || {};
      const merged: SlotTransformOverride = { ...cur, ...patch };
      if (
        patch.x === undefined &&
        patch.y === undefined &&
        patch.width === undefined &&
        patch.height === undefined &&
        'x' in patch
      ) {
        delete merged.x;
        delete merged.y;
        delete merged.width;
        delete merged.height;
      }
      nextMap[slotId] = merged;
      return { ...s, slotOverrides: nextMap };
    });
  };

  const handleDeleteOrHideSlot = async (slotId: string) => {
    if (!activeSheet) return;
    await updateSheet(activeSheet.id, (s) => {
      const isExtra = (s.extraSlots || []).some((es) => es.id === slotId);
      if (isExtra) {
        const nextPls = { ...s.placements };
        delete nextPls[slotId];
        return {
          ...s,
          extraSlots: (s.extraSlots || []).filter((es) => es.id !== slotId),
          placements: nextPls,
        };
      }
      return {
        ...s,
        slotOverrides: {
          ...(s.slotOverrides || {}),
          [slotId]: { ...(s.slotOverrides?.[slotId] || {}), hidden: true },
        },
      };
    });
    if (selectedSlotId === slotId) setSelectedSlotId(null);
    notify('Removed photo frame from this sheet (Ctrl+Z to undo).');
  };

  const handleAddExtraSlot = async (shapePreset: 'rect' | 'rounded' | 'circle') => {
    if (!activeSheet || !activeTemplate) return;
    const w = activeTemplate.widthPx;
    const h = activeTemplate.heightPx;
    const fw = Math.round(shapePreset === 'circle' ? Math.min(w, h) * 0.42 : w * 0.28);
    const fh = Math.round(shapePreset === 'circle' ? fw : h * 0.48);
    const newId = `extra-slot-${uuidv4().slice(0, 6)}`;
    const newSlot: TemplateSlot = {
      id: newId,
      name:
        shapePreset === 'circle'
          ? 'Circle Photo'
          : shapePreset === 'rounded'
            ? 'Rounded Photo'
            : 'Added Photo',
      layerPath: [],
      x: Math.round((w - fw) / 2),
      y: Math.round((h - fh) / 2),
      width: fw,
      height: fh,
      aspectRatio: fw / Math.max(1, fh),
      orientation: getOrientation(fw, fh),
      fitMode: 'cover',
    };
    const nextPlacement: SlotPlacement = {
      slotId: newId,
      photoId: null,
      zoom: 1,
      panX: 0,
      panY: 0,
      rotation: 0,
      flipH: false,
      borderWidth: 6,
      borderColor: '#ffffff',
      cornerRadius: shapePreset === 'circle' ? 900 : shapePreset === 'rounded' ? 48 : 0,
      adjustments: { ...DEFAULT_ADJUSTMENTS },
    };
    await updateSheet(activeSheet.id, (s) => ({
      ...s,
      extraSlots: [...(s.extraSlots || []), newSlot],
      placements: { ...s.placements, [newId]: nextPlacement },
    }));
    setDesignUnlocked(true);
    setSelectedElementId(null);
    setSelectedTextId(null);
    setSelectedSlotId(newId);
    notify('Added new photo frame — drag Move Frame or corners to place!');
  };

  const handleAddShapeElement = async (shapeType: DesignShapeType) => {
    if (!activeSheet) return;
    const isLine = shapeType === 'line';
    const isGoldFrame = shapeType === 'gold-frame';
    const isSquare = shapeType === 'circle' || shapeType === 'diamond' || shapeType === 'heart';
    const maxZ = (activeSheet.elements || []).reduce((m, e) => Math.max(m, e.zOrder), 0);
    const el: DesignElement = {
      id: `shape-${uuidv4().slice(0, 6)}`,
      name:
        shapeType === 'gold-frame'
          ? 'Gold Frame'
          : shapeType === 'line'
            ? 'Divider Line'
            : shapeType.charAt(0).toUpperCase() + shapeType.slice(1).replace('-', ' '),
      kind: 'shape',
      shapeType,
      fillColor: isGoldFrame ? 'transparent' : shapeType === 'heart' ? '#e11d48' : '#d97706',
      strokeColor: isGoldFrame ? '#fbbf24' : '#ffffff',
      strokeWidth: isGoldFrame ? 10 : isLine ? 6 : 0,
      cornerRadius: shapeType === 'rounded-rect' || isGoldFrame ? 32 : 0,
      x: isLine ? 0.3 : 0.38,
      y: isLine ? 0.49 : 0.32,
      width: isLine ? 0.4 : isSquare ? 0.16 : 0.24,
      height: isLine ? 0.025 : isSquare ? 0.3 : 0.36,
      rotation: 0,
      opacity: 1,
      blendMode: 'normal',
      placementLayer: 'above-slots',
      zOrder: maxZ + 10,
    };
    await updateSheet(activeSheet.id, (s) => ({
      ...s,
      elements: [...(s.elements || []), el],
    }));
    setDesignUnlocked(true);
    setSelectedSlotId(null);
    setSelectedTextId(null);
    setSelectedElementId(el.id);
    setInspectorTab('design');
  };

  const handleUpdateElement = async (elId: string, patch: Partial<DesignElement>) => {
    if (!activeSheet) return;
    await updateSheet(activeSheet.id, (s) => ({
      ...s,
      elements: (s.elements || []).map((el) => (el.id === elId ? { ...el, ...patch } : el)),
    }));
  };

  const handleDuplicateElement = async (elId: string) => {
    if (!activeSheet) return;
    const src = (activeSheet.elements || []).find((e) => e.id === elId);
    if (!src) return;
    const maxZ = (activeSheet.elements || []).reduce((m, e) => Math.max(m, e.zOrder), 0);
    const copy: DesignElement = {
      ...src,
      id: `${src.kind === 'shape' ? 'shape' : 'elcopy'}-${uuidv4().slice(0, 6)}`,
      name: `${src.name} Copy`,
      kind: 'psd-layer' === src.kind ? 'psd-layer' : 'shape',
      psdLayerPath: undefined,
      x: Math.min(0.85, src.x + 0.03),
      y: Math.min(0.85, src.y + 0.03),
      origX: undefined,
      origY: undefined,
      origWidth: undefined,
      origHeight: undefined,
      zOrder: maxZ + 10,
      hidden: false,
    };
    await updateSheet(activeSheet.id, (s) => ({
      ...s,
      elements: [...(s.elements || []), copy],
    }));
    setSelectedElementId(copy.id);
  };

  const handleDeleteElement = async (elId: string) => {
    if (!activeSheet) return;
    await updateSheet(activeSheet.id, (s) => ({
      ...s,
      elements: (s.elements || [])
        .map((el) => (el.id === elId && el.kind === 'psd-layer' ? { ...el, hidden: true } : el))
        .filter((el) => !(el.id === elId && el.kind !== 'psd-layer')),
    }));
    if (selectedElementId === elId) setSelectedElementId(null);
    notify('Hidden / removed component from sheet (Ctrl+Z to undo).');
  };

  const handleHideElementAcrossAll = async (el: DesignElement) => {
    if (!activeTemplate || el.kind !== 'psd-layer') return;
    const layerId = el.id.replace(/^psdel-/, '');
    await handleHideWatermarkAcrossAll(activeTemplate, layerId);
    setSelectedElementId(null);
  };

  const handleUnpackTemplateElements = async () => {
    if (!activeTemplate || activeTemplate.source !== 'market-psd') return;
    setUnpackingElements(true);
    try {
      const updated = await albumApi.unpackTemplateElements(activeTemplate.id);
      if (updated) {
        bumpMediaCache();
        await syncProjectWithTemplates([updated]);
        notify(`Unlocked ${updated.designElements?.length || 0} editable PSD layers!`);
      }
    } finally {
      setUnpackingElements(false);
    }
  };

  const handleDeleteTemplate = async (tpl: AlbumTemplate) => {
    if (tpl.source !== 'market-psd') return;
    if (!window.confirm(`Remove imported PSD "${tpl.name}" from your library?`)) return;
    await albumApi.deleteTemplate(tpl.id);
    setTemplates((prev) => prev.filter((x) => x.id !== tpl.id));
    setSelectedTemplateIds((prev) => {
      if (!prev.has(tpl.id)) return prev;
      const next = new Set(prev);
      next.delete(tpl.id);
      return next;
    });
    notify(`Removed PSD "${tpl.name}".`);
  };

  const handleBulkDeleteSelectedPsds = async () => {
    const deletable = templates.filter(
      (t) => t.source === 'market-psd' && selectedTemplateIds.has(t.id)
    );
    if (deletable.length === 0) return;
    if (!window.confirm(`Remove ${deletable.length} selected Market PSD(s) from your library?`)) {
      return;
    }
    for (const tpl of deletable) {
      await albumApi.deleteTemplate(tpl.id);
    }
    const removedSet = new Set(deletable.map((t) => t.id));
    setTemplates((prev) => prev.filter((t) => !removedSet.has(t.id)));
    setSelectedTemplateIds((prev) => {
      const next = new Set(prev);
      for (const id of removedSet) next.delete(id);
      return next;
    });
    notify(`Removed ${deletable.length} PSD template(s).`);
  };

  const handleUploadCustomFonts = async () => {
    const files = await albumApi.pickFiles({
      title: 'Select Studio Font Files (.ttf, .otf, .woff2)',
      filters: [{ name: 'Fonts', extensions: ['ttf', 'otf', 'woff', 'woff2'] }],
      multi: true,
    });
    if (!files || files.length === 0) return;
    const updated = await albumApi.installFonts(files);
    setCustomFonts(updated);
    notify(`Installed ${files.length} custom studio font(s). Now selectable for text!`);
  };

  const handleDeleteCustomFont = async (fileName: string) => {
    if (await albumApi.deleteFont(fileName)) {
      setCustomFonts((prev) => prev.filter((f) => f.fileName !== fileName));
      notify(`Removed custom font.`);
    }
  };

  const handleImportPsdFolder = async () => {
    const folder = await albumApi.pickFolder('Select Folder Containing Market PSD Templates');
    if (!folder) return;
    notify('Scanning folder for Market PSDs...');
    const unsub = albumApi.onPsdImportProgress((p) => {
      setStatusBanner(`Importing PSD ${p.current}/${p.total}: ${p.fileName}...`);
    });
    try {
      const res = await albumApi.importMarketPsdFolder(folder, importPhotoOccasion);
      if (res.imported.length > 0) {
        setTemplates((prev) => [...res.imported, ...prev]);
        setTemplateOccasionFilter('All');
        setTemplateSourceFilter('all');
        setTemplateSlotFilter('ALL');
        setLeftTab('templates');
      }
      notify(
        res.imported.length > 0
          ? `Imported ${res.imported.length} Market PSD template(s)!` +
              (res.skipped.length > 0 ? ` (${res.skipped.length} skipped)` : '')
          : `No new usable Market PSDs found (${res.skipped[0]?.reason || 'no slots detected'}).`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to scan PSD folder.');
    } finally {
      unsub();
    }
  };

  const handleDeduplicatePsds = async () => {
    notify('Checking PSD file content fingerprints (SHA-256) for duplicates...');
    try {
      const res = await albumApi.deduplicateTemplates();
      const freshList = await albumApi.listTemplates();
      setTemplates(freshList);

      const remap = res.remappedIds || {};
      const proj = activeProjectRef.current;
      if (proj && Object.keys(remap).length > 0) {
        const nextSheets = proj.sheets.map((s) =>
          remap[s.templateId] ? { ...s, templateId: remap[s.templateId] } : s
        );
        await persistProject({ ...proj, sheets: nextSheets }, false);
      }

      if (res.removedCount > 0) {
        notify(
          `Removed ${res.removedCount} duplicate PSD copy/copies matched by file content (${res.keptCount} unique PSDs kept).`
        );
      } else {
        notify(`No duplicate PSDs found — all ${res.keptCount} Market PSD(s) have unique content.`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Duplicate scan failed.');
    }
  };

  const handlePickPhotoForSlot = async (slotId: string) => {
    if (!activeProject || !activeSheet) return;
    if (selectedPhotoIds.size > 0) {
      const firstSelectedId = Array.from(selectedPhotoIds)[0];
      await handleAssignPhotoToSlot(slotId, firstSelectedId);
      setSelectedPhotoIds((prev) => {
        const next = new Set(prev);
        next.delete(firstSelectedId);
        return next;
      });
      notify('Placed selected photo into frame! Drag to pan or wheel to zoom.');
      return;
    }
    setPickerSlotId(slotId);
  };

  const handleBrowsePhotoDirectlyForSlot = async (slotId: string) => {
    if (!activeProject || !activeSheet) return;
    const files = await albumApi.pickFiles({
      title: 'Select Photo for Frame',
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'tif', 'tiff'] }],
      multi: false,
    });
    if (!files || files.length === 0) return;
    const imported = await albumApi.importPhotoFiles(files, activeSheet.occasion);
    if (imported.length === 0) return;
    const photo = imported[0];
    const existingIds = new Set(activeProject.photos.map((p) => p.id));
    const updatedPhotos = existingIds.has(photo.id)
      ? activeProject.photos
      : [...activeProject.photos, photo];

    const slot = activeTemplate?.slots.find((s) => s.id === slotId);
    const initPanY = slot ? computeInitialPanY(photo, slot) : 0;
    const updatedSheets = activeProject.sheets.map((s) => {
      if (s.id !== activeSheet.id) return s;
      return {
        ...s,
        placements: {
          ...s.placements,
          [slotId]: {
            ...(s.placements[slotId] || {
              slotId,
              photoId: null,
              zoom: 1,
              panX: 0,
              panY: 0,
              rotation: 0,
              flipH: false,
              adjustments: { ...DEFAULT_ADJUSTMENTS },
            }),
            photoId: photo.id,
            zoom: 1,
            panX: 0,
            panY: initPanY,
          },
        },
      };
    });

    await persistProject({
      ...activeProject,
      photos: updatedPhotos,
      sheets: updatedSheets,
    });
    setSelectedSlotId(slotId);
    setPickerSlotId(null);
    notify(`Placed "${photo.fileName}" into frame! Drag to pan or wheel to zoom.`);
  };

  const handleSwapActiveSlotWithNext = async () => {
    if (!activeSheet || !activeTemplate || activeTemplate.slots.length < 2) return;
    const idx = activeTemplate.slots.findIndex((s) => s.id === selectedSlotId);
    const curIdx = idx >= 0 ? idx : 0;
    const nextIdx = (curIdx + 1) % activeTemplate.slots.length;
    await handleSwapSlots(activeTemplate.slots[curIdx].id, activeTemplate.slots[nextIdx].id);
    setSelectedSlotId(activeTemplate.slots[nextIdx].id);
    notify('Swapped photos between slots.');
  };

  const incrementPsUsedCounts = async (photoIds: string[]) => {
    if (!activeProject || photoIds.length === 0) return;
    const nextCounts = { ...(activeProject.photoshopUsedCounts || {}) };
    for (const id of photoIds) {
      nextCounts[id] = (nextCounts[id] || 0) + 1;
    }
    await persistProject({ ...activeProject, photoshopUsedCounts: nextCounts });
  };

  const handleSendTemplateToPhotoshop = async (tpl: AlbumTemplate) => {
    if (!activeProject) return;
    const selectedPhotos = activeProject.photos.filter((p) => selectedPhotoIds.has(p.id));
    const photoPaths = selectedPhotos.map((p) => p.filePath);
    notify(`Sending "${tpl.name}" + ${selectedPhotos.length} photo(s) to Adobe Photoshop...`);
    const res = await albumApi.psSendTemplateWithPhotos(tpl, photoPaths);
    if (selectedPhotos.length > 0) {
      await incrementPsUsedCounts(selectedPhotos.map((p) => p.id));
      setSelectedPhotoIds(new Set());
    }
    notify(res.message);
  };

  const handlePlacePhotoInActivePs = async (photo: PhotoItem) => {
    if (!activeProject) return;
    const res = await albumApi.psPlaceSinglePhoto(photo.filePath);
    await incrementPsUsedCounts([photo.id]);
    notify(res.ok ? `Placed "${photo.fileName}" into active Photoshop frame.` : res.message);
  };

  const handleSaveActivePsSheet = async () => {
    if (!activeProject) return;
    const settings = await albumApi.getSettings();
    const cleanName = activeProject.name.replace(/[^a-z0-9 _-]/gi, '').trim() || 'Album';
    const outDir = `${settings.defaultExportDir}\\${cleanName}`;
    const baseName = `PS_Sheet_${Date.now()}`;
    notify('Saving active Adobe Photoshop sheet as PSD + 300 DPI JPEG...');
    const res = await albumApi.psSaveActiveSheet({
      outputDir: outDir,
      baseName,
      jpegQuality: 12,
    });
    notify(res.ok ? `Saved JPEG + PSD to ${outDir}` : res.message);
  };

  const handleAlignPhotoshop = async () => {
    // 1. Align Split Screen: Upper half = Adobe Photoshop, Lower half = EasyAlbum
    const alignRes = await albumApi.alignPhotoshopSplitScreen();
    // 2. If user is in Sheet Designer with an active sheet, also export & open that sheet PSD in Photoshop
    if (activeProject && activeSheet && workspaceMode === 'designer') {
      try {
        const settings = await albumApi.getSettings();
        const cleanName = activeProject.name.replace(/[^a-z0-9 _-]/gi, '').trim() || 'Album';
        const outDir = `${settings.defaultExportDir}\\${cleanName}\\PhotoshopBridge`;
        const results = await albumApi.batchExport({
          project: activeProject,
          sheetIds: [activeSheet.id],
          outputDir: outDir,
          exportJpeg: false,
          exportPsd: true,
          jpegQuality: 96,
          exportDpi: activeProject.sizePreset.dpi || 300,
          generatePhotoshopJsx: false,
        });
        const psdPath = results[0]?.psdPath;
        if (psdPath) {
          await albumApi.openInPhotoshop(psdPath);
        }
      } catch {
        // ignore if Photoshop exe isn't configured yet
      }
    }
    notify(alignRes.message);
  };

  const handleApplyAiCorrectionToSlot = async (adj: PhotoAdjustments) => {
    if (!selectedSlotId) return;
    await handleUpdatePlacement(selectedSlotId, { adjustments: adj });
    notify('Applied AI Correction to selected slot.');
  };

  const handleApplyAiCorrectionToSheet = async (adj: PhotoAdjustments) => {
    if (!activeSheet) return;
    await updateSheet(activeSheet.id, (s) => {
      const nextPlacements = { ...s.placements };
      for (const key of Object.keys(nextPlacements)) {
        nextPlacements[key] = { ...nextPlacements[key], adjustments: { ...adj } };
      }
      return { ...s, placements: nextPlacements };
    });
    notify('Applied AI Correction to entire sheet.');
  };

  const handleApplyAiCorrectionToAlbum = async (adj: PhotoAdjustments) => {
    if (!activeProject) return;
    const nextSheets = activeProject.sheets.map((s) => {
      const nextPlacements = { ...s.placements };
      for (const key of Object.keys(nextPlacements)) {
        nextPlacements[key] = { ...nextPlacements[key], adjustments: { ...adj } };
      }
      return { ...s, placements: nextPlacements };
    });
    await persistProject({ ...activeProject, sheets: nextSheets });
    notify(`Applied AI Correction to all ${nextSheets.length} sheet(s)!`);
  };

  const handleAddCustomCategory = useCallback(
    async (categoryName: string) => {
      const clean = categoryName.trim();
      if (!clean) return;
      const exists = [...OCCASION_CATEGORIES, ...customCategories].some(
        (c) => c.toLowerCase() === clean.toLowerCase()
      );
      if (exists) return;
      const next = [...customCategories, clean];
      setCustomCategories(next);
      try {
        const curSettings = await albumApi.getSettings();
        await albumApi.saveSettings({ ...curSettings, customCategories: next });
        notify(`Added category "${clean}".`);
      } catch {
        // ignore settings save failure
      }
    },
    [customCategories, notify]
  );

  const handleRenameTemplate = useCallback(
    async (tpl: AlbumTemplate, newName: string) => {
      const updated = await albumApi.updateTemplateMeta({
        templateId: tpl.id,
        name: newName,
      });
      if (updated) {
        setTemplates((prev) => prev.map((x) => (x.id === tpl.id ? updated : x)));
        notify(`Renamed PSD to "${updated.name}".`);
      }
    },
    [notify]
  );

  const syncProjectWithTemplates = useCallback(
    async (updatedList: AlbumTemplate[]) => {
      const updatedMap = new Map(updatedList.map((t) => [t.id, t]));
      setTemplates((prev) => prev.map((x) => updatedMap.get(x.id) || x));
      const proj = activeProjectRef.current;
      if (proj && proj.sheets.some((s) => updatedMap.has(s.templateId))) {
        const nextSheets = proj.sheets.map((s) => {
          const updated = updatedMap.get(s.templateId);
          if (!updated) return s;
          const merged = createEmptyPlacements(updated);
          for (const slot of updated.slots) {
            if (s.placements[slot.id]) {
              merged[slot.id] = { ...s.placements[slot.id], slotId: slot.id };
            }
          }
          for (const es of s.extraSlots || []) {
            if (s.placements[es.id]) {
              merged[es.id] = { ...s.placements[es.id], slotId: es.id };
            }
          }
          const customShapes = (s.elements || []).filter((e) => e.kind === 'shape');
          const nextElements = updated.elementsSynced
            ? [...cloneTemplateDesignElements(updated), ...customShapes]
            : s.elements;
          return {
            ...s,
            placements: merged,
            elements: nextElements,
            elementsSynced: Boolean(updated.elementsSynced && updated.designElements?.length),
          };
        });
        await persistProject({ ...proj, sheets: nextSheets });
      }
    },
    [persistProject]
  );

  const handleRedetectTemplateSlots = useCallback(
    async (
      tpl: AlbumTemplate,
      overrideLayerIds?: string[],
      customRects?: CustomSlotRect[],
      overrideHiddenLayerIds?: string[]
    ) => {
      try {
        const updated = await albumApi.redetectTemplateSlots(
          tpl.id,
          overrideLayerIds,
          customRects,
          overrideHiddenLayerIds
        );
        if (!updated) {
          notify('Could not find original PSD file to re-scan.');
          return;
        }
        bumpMediaCache();
        await syncProjectWithTemplates([updated]);
        notify(`Updated "${updated.name}" — ${updated.slots.length} photo frame(s) ready!`);
      } catch (err) {
        notify(`Slot re-scan failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [syncProjectWithTemplates, notify]
  );

  const handleHideWatermarkAcrossAll = useCallback(
    async (tpl: AlbumTemplate, layerId: string) => {
      try {
        const res = await albumApi.hideWatermarkAcrossMatchingPsds(tpl.id, layerId);
        bumpMediaCache();
        if (res.updatedTemplates.length > 0) {
          await syncProjectWithTemplates(res.updatedTemplates);
        }
        notify(`Removed watermark card from ${res.updatedCount} PSD template(s).`);
      } catch (err) {
        notify(`Watermark removal failed: ${err instanceof Error ? err.message : String(err)}`);
        throw err;
      }
    },
    [syncProjectWithTemplates, notify]
  );

  const handleRedetectAllMarketPsds = useCallback(async () => {
    const marketTpls = templates.filter((t) => t.source === 'market-psd');
    if (marketTpls.length === 0) {
      notify('No Market PSD templates imported yet.');
      return;
    }
    const updatedMap = new Map<string, AlbumTemplate>();
    let done = 0;
    for (const tpl of marketTpls) {
      done++;
      setStatusBanner(`Re-scanning Market PSD ${done}/${marketTpls.length}: ${tpl.name}...`);
      try {
        const u = await albumApi.redetectTemplateSlots(tpl.id);
        if (u) updatedMap.set(tpl.id, u);
      } catch {
        // continue remaining PSDs
      }
    }
    bumpMediaCache();
    setTemplates((prev) => prev.map((t) => updatedMap.get(t.id) || t));
    const proj = activeProjectRef.current;
    if (proj && proj.sheets.some((s) => updatedMap.has(s.templateId))) {
      const nextSheets = proj.sheets.map((s) => {
        const u = updatedMap.get(s.templateId);
        if (!u) return s;
        const merged = createEmptyPlacements(u);
        for (const slot of u.slots) {
          if (s.placements[slot.id]) {
            merged[slot.id] = { ...s.placements[slot.id], slotId: slot.id };
          }
        }
        return { ...s, placements: merged };
      });
      await persistProject({ ...proj, sheets: nextSheets });
    }
    notify(`Re-scanned ${updatedMap.size}/${marketTpls.length} Market PSD templates!`);
  }, [templates, persistProject, notify]);

  const handleChangeTemplateCategory = useCallback(
    async (tpl: AlbumTemplate, occasion: OccasionCategory, categoryLabel: string) => {
      const updated = await albumApi.updateTemplateMeta({
        templateId: tpl.id,
        occasion,
        categoryLabel,
      });
      if (updated) {
        setTemplates((prev) => prev.map((x) => (x.id === tpl.id ? updated : x)));
        notify(`Moved "${updated.name}" to ${updated.categoryLabel || updated.occasion}.`);
      }
    },
    [notify]
  );

  const handleRenamePhoto = useCallback(
    async (photoId: string, newName: string) => {
      const proj = activeProjectRef.current;
      if (!proj || !newName.trim()) return;
      const nextPhotos = proj.photos.map((p) =>
        p.id === photoId ? { ...p, fileName: newName.trim() } : p
      );
      await persistProject({ ...proj, photos: nextPhotos });
      notify(`Renamed photo to "${newName.trim()}".`);
    },
    [persistProject, notify]
  );

  const handleUseTemplateWithText = async (
    tpl: AlbumTemplate,
    editedTexts: TextOverlay[],
    target: 'new' | 'current'
  ) => {
    if (!activeProject) return;
    const textClone = editedTexts.map((t) => ({ ...t }));
    if (target === 'current' && activeSheet) {
      await handleApplyTemplateToCurrentSheet(tpl);
      await updateSheet(activeSheet.id, (s) => ({
        ...s,
        textOverlays: textClone,
        psdTextSynced: true,
      }));
    } else {
      await handleCreateSheetWithTemplate(tpl);
      const latest = activeProjectRef.current;
      const newestSheet = latest?.sheets[latest.sheets.length - 1];
      if (newestSheet) {
        await updateSheet(newestSheet.id, (s) => ({
          ...s,
          textOverlays: textClone,
          psdTextSynced: true,
        }));
      }
    }
    setWorkspaceMode('designer');
    setMobilePane('canvas');
    notify(`Loaded "${tpl.name}" with edited text onto sheet.`);
  };

  // Filtered lists
  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    return templates.filter((t) => {
      if (templateOccasionFilter !== 'All') {
        const matchOcc = t.occasion.toLowerCase() === templateOccasionFilter.toLowerCase();
        const matchLbl = (t.categoryLabel || '').toLowerCase() === templateOccasionFilter.toLowerCase();
        if (!matchOcc && !matchLbl) return false;
      }
      if (templateSourceFilter !== 'all' && t.source !== templateSourceFilter) return false;
      if (templateSlotFilter !== 'ALL') {
        if (templateSlotFilter === '9+' ? t.slots.length < 9 : t.slots.length !== Number(templateSlotFilter)) {
          return false;
        }
      }
      if (templateUsageFilter !== 'all') {
        const usedCount = (templateUsageSheets.get(t.id) || []).length;
        if (templateUsageFilter === 'unused' && usedCount > 0) return false;
        if (templateUsageFilter === 'used' && usedCount === 0) return false;
      }
      if (q) {
        const hay = `${t.name} ${t.occasion} ${t.categoryLabel || ''} ${t.slots.length} slots ${t.sizePresetId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    templates,
    templateOccasionFilter,
    templateSourceFilter,
    templateSlotFilter,
    templateUsageFilter,
    templateUsageSheets,
    templateSearch,
  ]);

  const filteredPhotos = useMemo(() => {
    if (!activeProject) return [];
    return activeProject.photos.filter((p) => {
      if (photoOccasionFilter !== 'All' && p.occasion !== photoOccasionFilter) return false;
      if (showUnusedOnly && (photoUsageCount.get(p.id) || 0) > 0) return false;
      return true;
    });
  }, [activeProject, photoOccasionFilter, showUnusedOnly, photoUsageCount]);

  const handleSaveCurrentSheetAsTemplate = async (
    customName: string,
    customOccasion: OccasionCategory
  ) => {
    if (!activeProject || !activeSheet || !activeTemplate) return;
    notify('Saving customized sheet as reusable template...');
    try {
      const tpl = await albumApi.saveSheetAsTemplate({
        sheet: activeSheet,
        baseTemplate: activeTemplate,
        name: customName,
        occasion: customOccasion,
        sizePresetId: activeProject.sizePreset.id,
      });
      setTemplates((prev) => [tpl, ...prev]);
      notify(`Saved "${tpl.name}" to Template Library!`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save template.');
    }
  };

  const handleSaveFixToTemplate = async () => {
    if (!activeProject || !activeSheet || !activeTemplate) return;
    notify(`Saving fix permanently to "${activeTemplate.name}"...`);
    try {
      const res = await albumApi.applySheetFixesToTemplate(activeTemplate.id, activeSheet);
      if (!res.template) {
        notify('Could not update template file.');
        return;
      }
      const updatedTpl = res.template;
      const keptTextIds = new Set((updatedTpl.textLayers || []).map((t) => t.id));
      const keptUneditedMap = new Map(
        (updatedTpl.textLayers || []).filter((t) => !t.edited).map((t) => [t.id, t])
      );

      setTemplates((prev) => prev.map((t) => (t.id === updatedTpl.id ? updatedTpl : t)));

      const proj = activeProjectRef.current || activeProject;
      const nextSheets = proj.sheets.map((s) => {
        if (s.templateId !== updatedTpl.id) return s;
        const nextPlacements = createEmptyPlacements(updatedTpl);
        for (const slot of updatedTpl.slots) {
          if (s.placements[slot.id]) {
            nextPlacements[slot.id] = { ...s.placements[slot.id], slotId: slot.id };
          }
        }
        const syncedTexts = (s.textOverlays || []).reduce<TextOverlay[]>((acc, t) => {
          if (t.edited || !t.psdLayerPath) {
            acc.push(t);
            return acc;
          }
          if (!keptTextIds.has(t.id)) return acc;
          const tplVer = keptUneditedMap.get(t.id);
          acc.push(tplVer ? { ...tplVer } : t);
          return acc;
        }, []);
        return {
          ...s,
          placements: nextPlacements,
          slotOverrides: undefined,
          extraSlots: undefined,
          elements: updatedTpl.designElements
            ? updatedTpl.designElements.map((el) => ({ ...el }))
            : undefined,
          textOverlays:
            s.id === activeSheet.id
              ? activeSheet.textOverlays.map((t) => ({ ...t }))
              : syncedTexts,
          psdTextSynced: true,
        };
      });
      await persistProject({ ...proj, sheets: nextSheets }, false, true);
      bumpMediaCache();
      notify(
        `Saved fix permanently to "${updatedTpl.name}" — updated ${res.updatedSheets} sheet(s) across ${res.updatedProjects} folder(s)!`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save fix to PSD template.');
    }
  };

  const activeSheetIndex = activeProject ? activeProject.sheets.findIndex((s) => s.id === activeSheetId) : -1;

  // Keyboard shortcuts: Ctrl+Z (Undo), Ctrl+Y/Ctrl+Shift+Z (Redo), Delete (clear slot), ArrowLeft/Right (switch sheets)
  useEffect(() => {
    if (!activeProject) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedElementId && activeSheet && designUnlocked) {
        e.preventDefault();
        void handleDeleteElement(selectedElementId);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedSlotId && activeSheet) {
        e.preventDefault();
        handleUpdatePlacement(selectedSlotId, { photoId: null });
        notify('Cleared photo from frame (Ctrl+Z to undo).');
      } else if (e.key === 'Escape' && replaceBoxMode) {
        setReplaceBoxMode(false);
      } else if (e.key === 'ArrowLeft' && activeSheetIndex > 0) {
        setActiveSheetId(activeProject.sheets[activeSheetIndex - 1].id);
      } else if (e.key === 'ArrowRight' && activeSheetIndex >= 0 && activeSheetIndex < activeProject.sheets.length - 1) {
        setActiveSheetId(activeProject.sheets[activeSheetIndex + 1].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeProject, activeSheet, activeSheetIndex, selectedSlotId, handleUndo, handleRedo, notify]);

  if (!authStatus) {
    return (
      <div className="flex h-screen items-center justify-center bg-zinc-950 text-xs text-zinc-400">
        Loading EasyAlbum Studio...
      </div>
    );
  }

  if (authStatus.authRequired && !authStatus.authenticated) {
    return (
      <AuthGateScreen
        authStatus={authStatus}
        onAuthenticated={() => {
          void refreshAuthAndData();
        }}
      />
    );
  }

  if (!activeProject) {
    return (
      <>
        <ProjectDashboard
          projects={projects}
          onOpenProject={handleOpenProject}
          onCreateProject={handleCreateProject}
          onDeleteProject={handleDeleteProject}
          onUpdateProjectInfo={(id, patch) => void handleUpdateProjectInfo(id, patch)}
          onOpenManual={() => setIsManualOpen(true)}
          authStatus={authStatus}
          onOpenAccessControl={() => setIsAccessModalOpen(true)}
          onLogout={() => {
            void albumApi.logout().then(() => refreshAuthAndData());
          }}
        />
        {isAccessModalOpen && (
          <AccessControlModal
            authStatus={authStatus}
            onRefreshStatus={() => void refreshAuthAndData()}
            onClose={() => setIsAccessModalOpen(false)}
          />
        )}
        {isManualOpen && <UserManualModal onClose={() => setIsManualOpen(false)} />}
      </>
    );
  }

  const isRemoteBrowser =
    typeof window !== 'undefined' &&
    !window.albumApi &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1';

  const selectedPlacement =
    activeSheet && selectedSlotId ? activeSheet.placements[selectedSlotId] : undefined;
  const selectedPhoto =
    selectedPlacement?.photoId
      ? activeProject.photos.find((p) => p.id === selectedPlacement.photoId)
      : undefined;

  return (
    <div className="flex h-full flex-col bg-zinc-950 text-zinc-100">
      {/* Top Studio Header Bar — Clean & Uncluttered */}
      <header className="relative z-30 flex flex-wrap min-h-13 shrink-0 items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/95 px-2.5 py-1.5 sm:px-4">
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={async () => {
              const latest = activeProjectRef.current || activeProject;
              if (latest) await persistProject(latest, false, true);
              setActiveProject(null);
            }}
            className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800/70 px-2 py-1.5 text-xs text-zinc-200 transition hover:bg-zinc-700 sm:px-2.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Projects</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              const latest = activeProjectRef.current || activeProject;
              if (latest) await persistProject(latest, false, true);
              notify('Sheet & project saved!');
            }}
            className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700 sm:px-2.5"
            title="Save Album Project"
          >
            <Save className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Save</span>
          </button>

          <div className="flex items-center rounded-lg border border-zinc-700 bg-zinc-950 p-0.5">
            <button
              type="button"
              disabled={historyPast.length === 0}
              onClick={handleUndo}
              className="rounded p-1 text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-35"
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={historyFuture.length === 0}
              onClick={handleRedo}
              className="rounded p-1 text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-35"
              title="Redo (Ctrl+Y)"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="hidden xl:flex items-center gap-2 pl-1">
            <button
              type="button"
              onClick={() => {
                setClientDraft({
                  name: activeProject.name,
                  clientName: activeProject.clientName || '',
                  occasion: activeProject.occasion,
                  eventDate: activeProject.eventDate || '',
                  clientPhone: activeProject.clientPhone || '',
                  notes: activeProject.notes || '',
                });
                setIsEditClientModalOpen(true);
              }}
              title="Click to edit album name, couple/client name, date & notes"
              className="group flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 transition hover:bg-zinc-800"
            >
              <span className="max-w-44 truncate text-xs font-semibold text-zinc-100">
                {activeProject.name}
              </span>
              <Pencil className="h-3 w-3 text-zinc-500 transition group-hover:text-amber-400" />
            </button>
            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
              {activeProject.sizePreset.heightIn}×{activeProject.sizePreset.widthIn}
            </span>
          </div>
        </div>

        {/* Center Primary Workflow Switch */}
        <div className="order-3 flex w-full justify-center rounded-xl border border-zinc-700/80 bg-zinc-950 p-0.5 text-xs sm:order-none sm:w-auto">
          <button
            type="button"
            onClick={() => setWorkspaceMode('browser')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition sm:flex-initial sm:px-3.5 ${
              workspaceMode === 'browser'
                ? 'bg-amber-500 text-zinc-950 shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            1. Photos &amp; PSDs
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceMode('designer')}
            className={`flex-1 rounded-lg px-2.5 py-1 font-semibold transition sm:flex-initial sm:px-3.5 ${
              workspaceMode === 'designer'
                ? 'bg-amber-500 text-zinc-950 shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            2. Design Sheet
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceMode('psd-studio')}
            className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition sm:flex-initial sm:px-3.5 ${
              workspaceMode === 'psd-studio'
                ? 'bg-sky-500 text-zinc-950 shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
            title="Simple separate page to choose PSD categories, rename PSDs, upload font styles & edit PSD text"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            3. PSDs &amp; Text
          </button>
        </div>

        {/* Right Essential Actions + Clean Photoshop Menu */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={handleAutoDesignSheets}
            className="flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 sm:px-3"
            title="Auto-create sheets from selected or unused photos"
          >
            <Wand2 className="h-3.5 w-3.5" />
            <span className="hidden xs:inline sm:inline">Auto</span>
            <span className="hidden md:inline"> Album</span>
            {selectedPhotoIds.size > 0 && ` (${selectedPhotoIds.size})`}
          </button>

          <button
            type="button"
            onClick={() => setIsExportOpen(true)}
            className="flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400 sm:px-3.5"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setIsPsMenuOpen((o) => !o)}
              className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-700"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              Tools
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {isPsMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setIsPsMenuOpen(false)}
                />
                <div className="absolute right-0 top-10 z-40 w-60 overflow-hidden rounded-xl border border-zinc-700 bg-zinc-900 p-1.5 text-xs shadow-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      setIsPsMenuOpen(false);
                      setIsAiCorrectionOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-violet-200 hover:bg-zinc-800"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    AI Correction &amp; Skin Smooth
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsPsMenuOpen(false);
                      setIsMarketPsdOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-zinc-200 hover:bg-zinc-800"
                  >
                    <FileCode2 className="h-3.5 w-3.5 text-amber-400" />
                    Import Single Market PSD...
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsPsMenuOpen(false);
                      handleImportPsdFolder();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-zinc-200 hover:bg-zinc-800"
                  >
                    <FolderUp className="h-3.5 w-3.5 text-amber-400" />
                    Scan Market PSD Folder...
                  </button>
                  {!isRemoteBrowser && (
                    <>
                      <div className="my-1 border-t border-zinc-800 px-3 pt-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        Optional: Local Photoshop
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setIsPsMenuOpen(false);
                          handleAlignPhotoshop();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sky-200 hover:bg-zinc-800"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Align PS (Split Screen)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsPsMenuOpen(false);
                          handleSaveActivePsSheet();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-emerald-300 hover:bg-zinc-800"
                      >
                        <Save className="h-3.5 w-3.5" />
                        Save Edited PS Sheet
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowGuides((g) => !g)}
            className={`rounded-lg border p-1.5 transition ${
              showGuides
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                : 'border-zinc-700 bg-zinc-800 text-zinc-400'
            }`}
            title="Toggle center fold & safe margin guides"
          >
            <Grid className="h-4 w-4" />
          </button>

          {authStatus.role === 'admin' && (
            <button
              type="button"
              onClick={() => setIsAccessModalOpen(true)}
              className="relative rounded-lg border border-sky-500/40 bg-sky-500/15 p-1.5 text-sky-300 transition hover:bg-sky-500/25"
              title="Online Access & Passwords"
            >
              <Shield className="h-4 w-4" />
              {authStatus.pendingCount > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">
                  {authStatus.pendingCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsManualOpen(true)}
            className="rounded-lg border border-zinc-700 bg-zinc-800 p-1.5 text-amber-300 transition hover:bg-zinc-700"
            title="User Manual & Guide"
          >
            <BookOpen className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            className="rounded-lg border border-zinc-700 bg-zinc-800 p-1.5 text-zinc-300 transition hover:bg-zinc-700"
            title="Photoshop & Studio Settings"
          >
            <Settings className="h-4 w-4" />
          </button>

          {authStatus.authRequired && (
            <button
              type="button"
              onClick={() => void albumApi.logout().then(() => refreshAuthAndData())}
              className="rounded-lg border border-zinc-700 bg-zinc-800 p-1.5 text-zinc-300 transition hover:text-red-300"
              title={`Sign Out (${authStatus.userName || 'User'})`}
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {/* Status Toast */}
      {statusBanner && (
        <div className="fixed right-5 top-16 z-40 rounded-xl border border-amber-500/40 bg-zinc-900/95 px-4 py-2 text-xs font-medium text-amber-200 shadow-xl">
          {statusBanner}
        </div>
      )}

      {workspaceMode === 'browser' ? (
        <EasyAlbumBrowser
          project={activeProject}
          templates={templates}
          selectedPhotoIds={selectedPhotoIds}
          photoUsageCount={photoUsageCount}
          templateUsageSheets={templateUsageSheets}
          onTogglePhoto={(photoId) => {
            setSelectedPhotoIds((prev) => {
              const next = new Set(prev);
              if (next.has(photoId)) next.delete(photoId);
              else next.add(photoId);
              return next;
            });
          }}
          onSelectUnusedPhotos={() => {
            const unused = activeProject.photos
              .filter((p) => (photoUsageCount.get(p.id) || 0) === 0)
              .map((p) => p.id);
            setSelectedPhotoIds(new Set(unused));
          }}
          onClearPhotoSelection={() => setSelectedPhotoIds(new Set())}
          onImportPhotoFolder={handleImportPhotoFolder}
          onImportPhotoFiles={handleImportPhotoFiles}
          onCreateSheetWithTemplateAndSelected={async (tpl) => {
            await handleCreateSheetWithTemplate(tpl);
            setWorkspaceMode('designer');
          }}
          onSendTemplateToPhotoshop={handleSendTemplateToPhotoshop}
          onPlacePhotoInActivePs={handlePlacePhotoInActivePs}
          onImportPsdFolder={handleImportPsdFolder}
          onDeleteTemplate={handleDeleteTemplate}
          onRenameTemplate={handleRenameTemplate}
        />
      ) : workspaceMode === 'psd-studio' ? (
        <PsdLibraryStudio
          templates={templates}
          customCategories={customCategories}
          customFonts={customFonts}
          hasActiveSheet={!!activeSheet}
          templateUsageSheets={templateUsageSheets}
          onAddCategory={(c) => void handleAddCustomCategory(c)}
          onOpenImportPsd={() => setIsMarketPsdOpen(true)}
          onImportPsdFolder={() => void handleImportPsdFolder()}
          onUploadFonts={() => void handleUploadCustomFonts()}
          onDeleteFont={(fn) => void handleDeleteCustomFont(fn)}
          onRenameTemplate={(tpl, name) => void handleRenameTemplate(tpl, name)}
          onChangeTemplateCategory={(tpl, occ, lbl) => void handleChangeTemplateCategory(tpl, occ, lbl)}
          onRedetectSlots={(tpl) => handleRedetectTemplateSlots(tpl)}
          onRedetectAllPsds={() => handleRedetectAllMarketPsds()}
          onDeduplicatePsds={() => handleDeduplicatePsds()}
          onOpenSlotFixer={(tpl) => setFixingSlotTemplate(tpl)}
          onDeleteTemplate={(tpl) => void handleDeleteTemplate(tpl)}
          onUseTemplateWithText={(tpl, texts, target) => void handleUseTemplateWithText(tpl, texts, target)}
        />
      ) : (
        <>
      {/* Main 3-Column Studio Workspace (Tabbed cleanly on phones, 3-column on desktop) */}
      <div
        className={`min-h-0 flex-1 overflow-hidden ${
          mobilePane === 'photos' ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {/* LEFT SIDEBAR: Templates & Sheets */}
        <aside
          className={`${
            mobilePane === 'templates' ? 'flex w-full' : 'hidden'
          } shrink-0 flex-col border-r border-zinc-800 bg-zinc-900/60 lg:flex lg:w-76`}
        >
          <div className="grid grid-cols-2 border-b border-zinc-800 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setLeftTab('templates')}
              className={`flex items-center justify-center gap-1.5 py-2.5 transition ${
                leftTab === 'templates'
                  ? 'border-b-2 border-amber-400 bg-zinc-900 text-amber-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <LayoutTemplate className="h-3.5 w-3.5" />
              Templates ({templates.length})
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('sheets')}
              className={`flex items-center justify-center gap-1.5 py-2.5 transition ${
                leftTab === 'sheets'
                  ? 'border-b-2 border-amber-400 bg-zinc-900 text-amber-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Sheets ({activeProject.sheets.length})
            </button>
          </div>

          {leftTab === 'templates' ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="space-y-2 border-b border-zinc-800 p-3 text-xs">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIsMarketPsdOpen(true)}
                    className="flex items-center justify-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 py-1.5 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/25"
                  >
                    <FileCode2 className="h-3 w-3" />+ Import PSD
                  </button>
                  <button
                    type="button"
                    onClick={handleImportPsdFolder}
                    className="flex items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700"
                  >
                    <FolderUp className="h-3 w-3 text-amber-400" />
                    Scan Folder
                  </button>
                </div>
                {templates.some((t) => t.source === 'market-psd') && (
                  <button
                    type="button"
                    onClick={() => void handleDeduplicatePsds()}
                    title="Find & clean duplicate PSDs by file content hash (keeps distinct PSDs with matching names like 001.psd)"
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950/80 py-1 text-[10.5px] font-medium text-zinc-300 hover:border-sky-400/50 hover:text-sky-200"
                  >
                    <Sparkles className="h-3 w-3 text-sky-400" />
                    Clean Duplicate PSDs
                  </button>
                )}
                <input
                  type="search"
                  value={templateSearch}
                  onChange={(e) => setTemplateSearch(e.target.value)}
                  placeholder="Search templates & PSDs..."
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                />
                <div className="flex flex-wrap gap-1.5">
                  <select
                    value={templateOccasionFilter}
                    onChange={(e) => setTemplateOccasionFilter(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[11px]"
                  >
                    <option value="All">All Categories</option>
                    {Array.from(new Set([...OCCASION_CATEGORIES, ...customCategories])).map((occ) => (
                      <option key={occ} value={occ}>
                        {occ}
                      </option>
                    ))}
                  </select>
                  <select
                    value={templateSourceFilter}
                    onChange={(e) =>
                      setTemplateSourceFilter(e.target.value as 'all' | 'market-psd' | 'builtin')
                    }
                    className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[11px]"
                  >
                    <option value="all">All Sources</option>
                    <option value="market-psd">Market PSD</option>
                    <option value="builtin">Built-in</option>
                  </select>
                  <select
                    value={templateSlotFilter}
                    onChange={(e) => setTemplateSlotFilter(e.target.value)}
                    title="Filter PSD templates by number of photo slots"
                    className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[11px]"
                  >
                    <option value="ALL">All Slots</option>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <option key={n} value={String(n)}>
                        {n} {n === 1 ? 'Slot' : 'Slots'}
                      </option>
                    ))}
                    <option value="9+">9+ Slots</option>
                  </select>
                  <select
                    value={templateUsageFilter}
                    onChange={(e) =>
                      setTemplateUsageFilter(e.target.value as 'all' | 'unused' | 'used')
                    }
                    title="Filter PSD templates by whether they are already used in this album"
                    className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[11px]"
                  >
                    <option value="all">All Usage</option>
                    <option value="unused">Unused Only</option>
                    <option value="used">Used Only</option>
                  </select>
                </div>
                {selectedTemplateIds.size > 0 && (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-300">
                    <span>{selectedTemplateIds.size} selected</span>
                    <div className="flex items-center gap-2">
                      {templates.some(
                        (t) => t.source === 'market-psd' && selectedTemplateIds.has(t.id)
                      ) && (
                        <button
                          type="button"
                          onClick={() => void handleBulkDeleteSelectedPsds()}
                          className="font-semibold text-red-300 underline hover:text-red-200"
                        >
                          Remove PSDs
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedTemplateIds(new Set())}
                        className="underline"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
                {filteredTemplates.slice(0, visibleTemplateLimit).map((tpl) => {
                  const isChecked = selectedTemplateIds.has(tpl.id);
                  const isCurrent = activeSheet?.templateId === tpl.id;
                  const usedSheets = templateUsageSheets.get(tpl.id) || [];
                  const usedCount = usedSheets.length;
                  return (
                    <div
                      key={tpl.id}
                      style={{ contentVisibility: 'auto', containIntrinsicSize: '180px' }}
                      className={`group rounded-xl border p-2 transition ${
                        isCurrent
                          ? 'border-amber-500 bg-amber-500/10'
                          : usedCount > 0
                            ? 'border-rose-500/40 bg-zinc-950/70 hover:border-rose-400/70'
                            : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                      }`}
                    >
                      <div className="relative overflow-hidden rounded-lg bg-zinc-900">
                        <img
                          src={mediaUrl(tpl.previewPath)}
                          alt={tpl.name}
                          loading="lazy"
                          decoding="async"
                          className="h-24 w-full object-contain"
                        />
                        {usedCount > 0 && (
                          <span
                            title={`Used in Sheet #${usedSheets.join(', #')}`}
                            className="absolute bottom-1.5 left-1.5 rounded bg-rose-600/95 px-1.5 py-0.5 text-[9px] font-bold text-white shadow"
                          >
                            USED ×{usedCount}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedTemplateIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(tpl.id)) next.delete(tpl.id);
                              else next.add(tpl.id);
                              return next;
                            })
                          }
                          title="Select template for Auto-Design batch"
                          className={`absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded border text-xs ${
                            isChecked
                              ? 'border-amber-400 bg-amber-500 text-zinc-950'
                              : 'border-zinc-500 bg-black/60 text-transparent hover:border-amber-300'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <span
                          className={`absolute right-1.5 top-1.5 rounded px-1.5 py-0.5 text-[9px] font-bold ${
                            tpl.source === 'market-psd'
                              ? 'bg-sky-500/85 text-white'
                              : 'bg-zinc-800/90 text-zinc-300'
                          }`}
                        >
                          {tpl.source === 'market-psd' ? 'PSD' : 'Built-in'} • {tpl.slots.length} slots
                        </span>
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-1">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-zinc-100">{tpl.name}</div>
                          <div className="truncate text-[10px] text-zinc-500">
                            {tpl.categoryLabel || tpl.occasion}
                            {usedCount > 0 && (
                              <span className="ml-1.5 text-rose-300">
                                • Sheet #{usedSheets.join(', #')}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              const nextName = window.prompt('Rename PSD / Template:', tpl.name);
                              if (nextName && nextName.trim() && nextName.trim() !== tpl.name) {
                                void handleRenameTemplate(tpl, nextName.trim());
                              }
                            }}
                            className="rounded p-1 text-zinc-400 hover:bg-amber-500/15 hover:text-amber-300"
                            title={`Rename "${tpl.name}"`}
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          {tpl.source === 'market-psd' && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleRedetectTemplateSlots(tpl)}
                                className="rounded p-1 text-zinc-400 hover:bg-emerald-500/15 hover:text-emerald-300"
                                title={`Re-scan PSD photo slots in "${tpl.name}"`}
                              >
                                <RefreshCw className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteTemplate(tpl)}
                                className="rounded p-1 text-zinc-400 hover:bg-red-500/15 hover:text-red-400"
                                title={`Remove PSD "${tpl.name}"`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            void handleApplyTemplateToCurrentSheet(tpl);
                            setMobilePane('canvas');
                          }}
                          className="rounded-lg border border-zinc-700 bg-zinc-800 py-1 text-[11px] font-medium text-zinc-200 hover:border-amber-500 hover:text-amber-300"
                        >
                          Apply Here
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void handleCreateSheetWithTemplate(tpl);
                            setMobilePane('canvas');
                          }}
                          className="rounded-lg border border-zinc-700 bg-zinc-900 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800"
                        >
                          + New Sheet
                        </button>
                      </div>
                    </div>
                  );
                })}
                {filteredTemplates.length > visibleTemplateLimit && (
                  <button
                    type="button"
                    onClick={() => setVisibleTemplateLimit((n) => n + 40)}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-900 py-2 text-[11px] font-semibold text-amber-300 transition hover:border-amber-500 hover:bg-zinc-800"
                  >
                    Show More Templates ({filteredTemplates.length - visibleTemplateLimit} remaining)
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="space-y-2 border-b border-zinc-800 p-3">
                <button
                  type="button"
                  onClick={() => {
                    const tpl = activeTemplate || templates[0];
                    if (tpl) handleCreateSheetWithTemplate(tpl);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Sheet
                </button>
                {swapSourceSheetId && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-[11px] text-sky-200">
                    <span>
                      Click target sheet to swap with #
                      {activeProject.sheets.find((x) => x.id === swapSourceSheetId)?.sheetNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSwapSourceSheetId(null)}
                      className="font-semibold underline hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                )}
                {selectedSheetIds.size > 0 && (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-red-500/10 px-2.5 py-1 text-[11px] text-red-200">
                    <span>{selectedSheetIds.size} selected</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const list = activeProject.sheets.filter((x) =>
                            selectedSheetIds.has(x.id)
                          );
                          if (list.length > 0) setPendingDeleteSheets(list);
                        }}
                        className="font-semibold text-red-300 underline hover:text-red-200"
                      >
                        Delete Selected
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedSheetIds(new Set())}
                        className="text-zinc-300 underline"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto p-3">
                {activeProject.sheets.map((s, idx) => {
                  const tpl = templatesById.get(s.templateId);
                  const isActive = s.id === activeSheetId;
                  const isSwapSource = s.id === swapSourceSheetId;
                  const isSheetChecked = selectedSheetIds.has(s.id);
                  const filledCount = Object.values(s.placements).filter((p) => p.photoId).length;
                  const totalSlots = tpl?.slots.length || 0;
                  return (
                    <div
                      key={s.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/x-album-sheet', s.id);
                      }}
                      onDragOver={(e) => {
                        if (e.dataTransfer.types.includes('application/x-album-sheet')) {
                          e.preventDefault();
                          setDragOverSheetId(s.id);
                        }
                      }}
                      onDragLeave={() => {
                        if (dragOverSheetId === s.id) setDragOverSheetId(null);
                      }}
                      onDrop={(e) => {
                        const fromId = e.dataTransfer.getData('application/x-album-sheet');
                        setDragOverSheetId(null);
                        if (fromId && fromId !== s.id) {
                          e.preventDefault();
                          void handleSwapSheets(fromId, s.id);
                        }
                      }}
                      onClick={() => {
                        if (swapSourceSheetId) {
                          if (swapSourceSheetId === s.id) setSwapSourceSheetId(null);
                          else void handleSwapSheets(swapSourceSheetId, s.id);
                          return;
                        }
                        setActiveSheetId(s.id);
                        setSelectedSlotId(tpl?.slots[0]?.id || null);
                        setMobilePane('canvas');
                      }}
                      className={`cursor-pointer rounded-xl border p-2.5 transition ${
                        dragOverSheetId === s.id
                          ? 'border-sky-400 bg-sky-500/20 ring-2 ring-sky-400/50'
                          : isSwapSource
                            ? 'border-sky-400 bg-sky-500/15 ring-1 ring-sky-400'
                            : isActive
                              ? 'border-amber-500 bg-amber-500/10'
                              : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={isSheetChecked}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              setSelectedSheetIds((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(s.id);
                                else next.delete(s.id);
                                return next;
                              });
                            }}
                            title="Select sheet for batch delete"
                            className="h-3.5 w-3.5 accent-amber-500"
                          />
                          <span className="truncate text-xs font-semibold text-zinc-100">
                            #{s.sheetNumber} {s.occasion}
                          </span>
                        </div>
                        <span className="shrink-0 text-[10px] text-zinc-400">
                          {filledCount}/{totalSlots} photos
                        </span>
                      </div>
                      {tpl && (
                        <img
                          src={mediaUrl(tpl.previewPath)}
                          alt=""
                          draggable={false}
                          className="mt-1.5 h-16 w-full rounded bg-zinc-900 object-contain"
                        />
                      )}
                      <div className="mt-2 flex items-center justify-end gap-1">
                        <button
                          type="button"
                          disabled={activeProject.sheets.length < 2}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSwapSourceSheetId((cur) => (cur === s.id ? null : s.id));
                          }}
                          className={`flex items-center gap-0.5 rounded px-1.5 py-1 text-[10px] font-medium transition disabled:opacity-30 ${
                            isSwapSource
                              ? 'bg-sky-500 text-zinc-950 font-bold'
                              : 'text-sky-300 hover:bg-sky-500/15'
                          }`}
                          title="Swap this sheet with another sheet (or drag & drop sheet card)"
                        >
                          <ArrowLeftRight className="h-3 w-3" />
                          Swap
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMoveSheet(s.id, -1);
                          }}
                          title="Move sheet up"
                          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === activeProject.sheets.length - 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMoveSheet(s.id, 1);
                          }}
                          title="Move sheet down"
                          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDuplicateSheet(s);
                          }}
                          className="rounded p-1 text-zinc-400 hover:bg-zinc-800"
                          title="Duplicate sheet"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPendingDeleteSheets([s]);
                          }}
                          className="rounded p-1 text-zinc-400 hover:bg-red-500/15 hover:text-red-400"
                          title="Delete sheet"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </aside>

        {/* CENTER WORKSPACE: Sheet Navigation + Live Interactive Canvas */}
        <main
          className={`${
            mobilePane === 'canvas' ? 'flex' : 'hidden'
          } min-w-0 flex-1 flex-col bg-zinc-950 lg:flex`}
        >
          <div className="flex flex-wrap min-h-10 shrink-0 items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-900/40 px-2.5 py-1.5 text-xs sm:px-4">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                disabled={activeSheetIndex <= 0}
                onClick={() => {
                  const prev = activeProject.sheets[activeSheetIndex - 1];
                  if (prev) setActiveSheetId(prev.id);
                }}
                className="rounded border border-zinc-700 p-1 text-zinc-300 hover:bg-zinc-800 disabled:opacity-35"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <span className="max-w-44 truncate font-medium text-zinc-200 sm:max-w-none">
                {activeSheet
                  ? `Sheet ${activeSheet.sheetNumber}/${activeProject.sheets.length} — ${activeSheet.title}`
                  : 'No Sheet Selected'}
              </span>
              <button
                type="button"
                disabled={
                  activeSheetIndex === -1 || activeSheetIndex >= activeProject.sheets.length - 1
                }
                onClick={() => {
                  const next = activeProject.sheets[activeSheetIndex + 1];
                  if (next) setActiveSheetId(next.id);
                }}
                className="rounded border border-zinc-700 p-1 text-zinc-300 hover:bg-zinc-800 disabled:opacity-35"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {activeSheet && activeTemplate && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMobilePane('canvas');
                      setReplaceBoxMode((v) => !v);
                    }}
                    className={`flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-semibold transition ${
                      replaceBoxMode
                        ? 'border-sky-300 bg-sky-500 text-zinc-950'
                        : 'border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                    }`}
                    title="Click or drag a box over baked PSD text like 'THE NEW ROYALS' to cover & change it"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    {replaceBoxMode ? 'Draw Box Over Text...' : 'Replace Baked Text'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReplaceBoxMode(false);
                      setInspectorTab('sheet');
                      setMobilePane('edit');
                      if (activeSheet.textOverlays.length > 0) {
                        setSelectedSlotId(null);
                        setSelectedTextId(activeSheet.textOverlays[0].id);
                      } else {
                        setReplaceBoxMode(true);
                      }
                    }}
                    className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:border-sky-400 hover:text-sky-200"
                    title="Open extracted PSD text list"
                  >
                    <Type className="h-3.5 w-3.5 text-sky-400" />
                    {activeSheet.textOverlays.length > 0
                      ? `Edit Text (${activeSheet.textOverlays.length})`
                      : '+ Text'}
                  </button>
                  {activeTemplate.source === 'market-psd' && (
                    <button
                      type="button"
                      onClick={() => setFixingSlotTemplate(activeTemplate)}
                      className="flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                      title="Pick missed couple/portrait PSD layers or add a cover frame over a baked photo"
                    >
                      <Layers className="h-3.5 w-3.5 text-emerald-400" />
                      Fix Slots ({activeTemplate.slots.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setDesignUnlocked((v) => !v);
                      if (designUnlocked) setSelectedElementId(null);
                    }}
                    className={`flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-semibold transition ${
                      designUnlocked
                        ? 'border-sky-500/45 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                        : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                    }`}
                    title={
                      designUnlocked
                        ? 'Design unlocked — click PSD components/shapes on canvas to move or edit. Click to lock design for easy photo editing.'
                        : 'Design locked — background artwork & frames stay fixed while you add photos & edit filters. Click to unlock PSD layers.'
                    }
                  >
                    {designUnlocked ? (
                      <>
                        <Unlock className="h-3.5 w-3.5 text-sky-400" />
                        Design Unlocked
                      </>
                    ) : (
                      <>
                        <Lock className="h-3.5 w-3.5 text-emerald-400" />
                        Design Locked
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSlotId(null);
                      setSelectedTextId(null);
                      setInspectorTab('design');
                      setMobilePane('edit');
                    }}
                    className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:border-sky-400 hover:text-sky-200"
                    title="Add Canva shapes, extra photo frames, and edit individual PSD layers"
                  >
                    <Shapes className="h-3.5 w-3.5 text-sky-400" />
                    Elements
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveFixToTemplate()}
                    className="flex items-center gap-1 rounded border border-emerald-500/45 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                    title="Save this sheet's frame, layer, and text fixes permanently to the PSD template across all client folders"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save Fix to PSD
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsSaveTemplateOpen(true)}
                    className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-amber-400 hover:text-amber-300"
                    title="Save this sheet's borders, colors, and badges as a reusable template"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5 text-amber-400" />
                    Save as Template
                  </button>
                </>
              )}
              {activeSheet && activeTemplate && selectedPhotoIds.size > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    const chosen = activeProject.photos.filter((p) => selectedPhotoIds.has(p.id));
                    const filled = fillTemplateWithPhotos(activeTemplate, chosen);
                    await updateSheet(activeSheet.id, (s) => ({ ...s, placements: filled }));
                    notify(`Filled current sheet with ${chosen.length} selected photo(s).`);
                  }}
                  className="flex items-center gap-1 rounded bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/30"
                >
                  <Sparkles className="h-3 w-3" />
                  Fill This Sheet with Selected ({selectedPhotoIds.size})
                </button>
              )}
              <span className="hidden xl:inline text-[11px] text-zinc-500">
                Tip: Drag photo to pan • Wheel to zoom • Alt+Drag slot to swap
              </span>
            </div>
          </div>

          <div className="min-h-0 flex-1">
            {activeSheet ? (
              <SheetCanvas
                project={activeProject}
                sheet={activeSheet}
                template={activeTemplate}
                selectedSlotId={selectedSlotId}
                selectedSlotIds={selectedSlotIds}
                selectedTextId={selectedTextId}
                selectedElementId={selectedElementId}
                designUnlocked={designUnlocked}
                customFonts={customFonts}
                showGuides={showGuides}
                replaceBoxMode={replaceBoxMode}
                onCancelReplaceBox={() => setReplaceBoxMode(false)}
                onCreateTextAtBox={(patch) => {
                  void handleAddTextOverlay(patch.text, patch);
                }}
                onSelectSlot={handleSelectSlot}
                onSelectText={(id) => {
                  setSelectedTextId(id);
                  if (id) {
                    setSelectedSlotId(null);
                    setSelectedElementId(null);
                    setInspectorTab('sheet');
                  }
                }}
                onSelectElement={(id) => {
                  setSelectedElementId(id);
                  if (id) {
                    setSelectedSlotId(null);
                    setSelectedTextId(null);
                    setInspectorTab('design');
                  }
                }}
                onPickPhotoForSlot={handlePickPhotoForSlot}
                onUpdatePlacement={handleUpdatePlacement}
                onUpdateSlotOverride={(sid, patch) => void handleUpdateSlotOverride(sid, patch)}
                onDeleteOrHideSlot={(sid) => void handleDeleteOrHideSlot(sid)}
                onUpdateElement={(elId, patch) => void handleUpdateElement(elId, patch)}
                onDeleteElement={(elId) => void handleDeleteElement(elId)}
                onDuplicateElement={(elId) => void handleDuplicateElement(elId)}
                onHideElementAcrossAll={(el) => void handleHideElementAcrossAll(el)}
                onUpdateTextOverlay={handleUpdateTextOverlay}
                onDeleteTextOverlay={handleDeleteTextOverlay}
                onOpenTextTab={() => {
                  setInspectorTab('sheet');
                  setMobilePane('edit');
                }}
                onAssignPhotoToSlot={handleAssignPhotoToSlot}
                onSwapSlots={handleSwapSlots}
                onSyncPhotoDimensions={handleSyncPhotoDimensions}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center text-center text-zinc-500">
                <Layers className="mb-2 h-10 w-10 opacity-40" />
                <p className="text-sm font-medium text-zinc-300">Your album has no sheets yet</p>
                <p className="mt-1 text-xs">
                  Add photos below and click &ldquo;Auto-Design Sheets&rdquo;, or click &ldquo;+ New Sheet&rdquo; on any template.
                </p>
              </div>
            )}
          </div>
        </main>

        {/* RIGHT INSPECTOR: Photoshop-in-EasyAlbum Photo, Frame & Sheet Editor */}
        <PhotoEditorInspector
          activeSheet={activeSheet}
          activeTemplate={activeTemplate}
          selectedSlotId={selectedSlotId}
          selectedSlotIds={selectedSlotIds}
          selectedTextId={selectedTextId}
          selectedElementId={selectedElementId}
          selectedPlacement={selectedPlacement}
          selectedPhoto={selectedPhoto}
          copiedAdjustments={copiedAdjustments}
          onCopyAdjustments={(adj) => {
            setCopiedAdjustments({ ...adj });
            notify('Copied photo edits! Select another frame and click Paste.');
          }}
          onUpdatePlacement={handleUpdatePlacement}
          onApplyAdjustmentsPatchToSlots={(sids, patch) =>
            void handleApplyAdjustmentsPatchToSlots(sids, patch)
          }
          onToggleSlotSelection={(sid) => handleSelectSlot(sid, true)}
          onSelectAllFilledSlots={() => {
            if (!activeSheet) return;
            const filled = Object.values(activeSheet.placements)
              .filter((p) => !!p.photoId)
              .map((p) => p.slotId);
            if (filled.length > 0) {
              setSelectedSlotIds(filled);
              setSelectedSlotId(filled[0]);
            }
          }}
          onUpdateSlotOverride={(sid, patch) => void handleUpdateSlotOverride(sid, patch)}
          onDeleteOrHideSlot={(sid) => void handleDeleteOrHideSlot(sid)}
          onAddExtraSlot={(preset) => void handleAddExtraSlot(preset)}
          onSelectSlot={(id) => handleSelectSlot(id, false)}
          onSelectElement={(id) => {
            setSelectedElementId(id);
            if (id) {
              setSelectedSlotId(null);
              setSelectedTextId(null);
            }
          }}
          onAddShapeElement={(shape) => void handleAddShapeElement(shape)}
          onUpdateElement={(elId, patch) => void handleUpdateElement(elId, patch)}
          onDuplicateElement={(elId) => void handleDuplicateElement(elId)}
          onDeleteElement={(elId) => void handleDeleteElement(elId)}
          onHideElementAcrossAll={(el) => void handleHideElementAcrossAll(el)}
          onUnpackTemplateElements={() => void handleUnpackTemplateElements()}
          unpackingElements={unpackingElements}
          onApplyAdjustmentsToSheet={handleApplyAiCorrectionToSheet}
          onUpdateSheet={updateSheet}
          onAddTextOverlay={handleAddTextOverlay}
          onSelectText={(id) => {
            setSelectedTextId(id);
            if (id) {
              setSelectedSlotId(null);
              setSelectedElementId(null);
            }
          }}
          onOpenSpotRetouch={() => {
            if (selectedSlotId && selectedPhoto) setIsRetouchOpen(true);
          }}
          customFonts={customFonts}
          onUploadCustomFonts={() => void handleUploadCustomFonts()}
          onDeleteCustomFont={(fn) => void handleDeleteCustomFont(fn)}
          replaceBoxMode={replaceBoxMode}
          onStartReplaceBox={() => {
            setMobilePane('canvas');
            setReplaceBoxMode((v) => !v);
          }}
          activeTab={inspectorTab}
          onTabChange={setInspectorTab}
          isDesignLocked={!designUnlocked}
          onToggleDesignLock={() => setDesignUnlocked((v) => !v)}
          className={`${
            mobilePane === 'edit' ? 'flex w-full' : 'hidden'
          } shrink-0 flex-col border-l border-zinc-800 bg-zinc-900/70 text-xs lg:flex lg:w-76`}
        />
      </div>

      {/* BOTTOM FILMSTRIP: Occasion Photo Bin (Full-height tab on mobile, h-44 bar on desktop) */}
      <section
        className={`${
          mobilePane === 'photos' ? 'flex min-h-0 flex-1' : 'hidden'
        } shrink-0 flex-col border-t border-zinc-800 bg-zinc-900/80 lg:flex lg:h-44 lg:flex-none`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 px-4 py-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-zinc-200">
              Photos ({filteredPhotos.length}/{activeProject.photos.length})
            </span>

            <select
              value={importPhotoOccasion}
              onChange={(e) => setImportPhotoOccasion(e.target.value as OccasionCategory)}
              title="Tag for newly added photos"
              className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-[11px] text-zinc-300"
            >
              {OCCASION_CATEGORIES.map((occ) => (
                <option key={occ} value={occ}>
                  Tag: {occ}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleImportPhotoFolder}
              className="flex items-center gap-1 rounded bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-100 hover:bg-zinc-700"
            >
              <FolderPlus className="h-3 w-3 text-amber-400" />
              Add Folder
            </button>

            <button
              type="button"
              onClick={handleImportPhotoFiles}
              className="flex items-center gap-1 rounded bg-amber-500 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-950 hover:bg-amber-400"
            >
              <ImagePlus className="h-3 w-3" />
              Add Photos
            </button>

            <span className="h-3.5 w-px bg-zinc-700" />

            <select
              value={photoOccasionFilter}
              onChange={(e) => setPhotoOccasionFilter(e.target.value)}
              className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[11px]"
            >
              <option value="All">Filter: All</option>
              {OCCASION_CATEGORIES.map((occ) => (
                <option key={occ} value={occ}>
                  {occ}
                </option>
              ))}
            </select>

            <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showUnusedOnly}
                onChange={(e) => setShowUnusedOnly(e.target.checked)}
                className="accent-amber-500"
              />
              <Eye className="h-3 w-3 text-zinc-400" />
              Unused Only
            </label>
          </div>

          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => {
                const unusedIds = filteredPhotos
                  .filter((p) => (photoUsageCount.get(p.id) || 0) === 0)
                  .map((p) => p.id);
                setSelectedPhotoIds(new Set(unusedIds));
              }}
              className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-zinc-200 hover:bg-zinc-700"
            >
              Select All Unused
            </button>
            {selectedPhotoIds.size > 0 && (
              <button
                type="button"
                onClick={() => setSelectedPhotoIds(new Set())}
                className="rounded border border-zinc-700 px-2 py-0.5 text-zinc-400 hover:text-zinc-200"
              >
                Clear ({selectedPhotoIds.size})
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-1 items-center gap-2.5 overflow-x-auto px-4 py-2">
          {filteredPhotos.length === 0 ? (
            <div className="flex w-full items-center justify-center text-xs text-zinc-500">
              No photos yet — click &ldquo;Add Folder&rdquo; or &ldquo;Add Photos&rdquo; in the top bar to import
              wedding/occasion photos.
            </div>
          ) : (
            <>
            {filteredPhotos.slice(0, visiblePhotoLimit).map((photo) => {
              const isSelected = selectedPhotoIds.has(photo.id);
              const used = photoUsageCount.get(photo.id) || 0;
              return (
                <div
                  key={photo.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-album-photo', photo.id);
                  }}
                  onClick={() => {
                    if (selectedSlotId && activeSheet) {
                      handleAssignPhotoToSlot(selectedSlotId, photo.id);
                    }
                  }}
                  className={`group relative h-28 w-28 shrink-0 cursor-pointer overflow-hidden rounded-xl border transition ${
                    isSelected
                      ? 'border-amber-400 ring-2 ring-amber-400/50'
                      : 'border-zinc-700 hover:border-amber-400/70'
                  }`}
                >
                  <img
                    src={mediaUrl(photo.thumbnailPath)}
                    alt={photo.fileName}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />

                  {/* Multi-select checkbox */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedPhotoIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(photo.id)) next.delete(photo.id);
                        else next.add(photo.id);
                        return next;
                      });
                    }}
                    className={`absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded border ${
                      isSelected
                        ? 'border-amber-400 bg-amber-500 text-zinc-950'
                        : 'border-zinc-400/70 bg-black/55 text-transparent hover:border-amber-300'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>

                  {used > 0 && (
                    <span className="absolute right-1.5 top-1.5 rounded bg-red-600/90 px-1.5 py-0.5 text-[9px] font-bold text-white shadow">
                      USED ×{used}
                    </span>
                  )}

                  <div
                    className={`absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 px-1.5 py-0.5 text-[9px] font-semibold ${
                      used > 0 ? 'bg-red-950/85 text-red-300' : 'bg-black/70 text-zinc-200'
                    }`}
                  >
                    <span className="min-w-0 truncate">
                      {used > 0 ? `USED_${photo.fileName}` : photo.fileName}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const nextName = window.prompt('Rename uploaded photo:', photo.fileName);
                        if (nextName && nextName.trim() && nextName.trim() !== photo.fileName) {
                          void handleRenamePhoto(photo.id, nextName.trim());
                        }
                      }}
                      className="shrink-0 opacity-0 transition group-hover:opacity-100 hover:text-amber-300"
                      title="Rename photo"
                    >
                      <Pencil className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
              );
            })}
            {filteredPhotos.length > visiblePhotoLimit && (
              <button
                type="button"
                onClick={() => setVisiblePhotoLimit((n) => n + 60)}
                className="flex h-28 w-28 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-amber-500/50 bg-zinc-900/70 px-2 text-center text-[11px] font-semibold text-amber-300 transition hover:bg-amber-500/15"
              >
                <span>+{Math.min(60, filteredPhotos.length - visiblePhotoLimit)} More</span>
                <span className="text-[9px] font-normal text-zinc-400">
                  {filteredPhotos.length - visiblePhotoLimit} left
                </span>
              </button>
            )}
            </>
          )}
        </div>
      </section>

      {/* MOBILE NAVIGATION BAR (< 1024px phones & tablets) */}
      <nav className="grid shrink-0 grid-cols-4 border-t border-zinc-800 bg-zinc-900/95 text-[11px] font-semibold lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePane('canvas')}
          className={`flex flex-col items-center gap-0.5 py-2 transition ${
            mobilePane === 'canvas' ? 'bg-amber-500/15 text-amber-300' : 'text-zinc-400'
          }`}
        >
          <Layers className="h-4 w-4" />
          Sheet
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('templates')}
          className={`flex flex-col items-center gap-0.5 py-2 transition ${
            mobilePane === 'templates' ? 'bg-amber-500/15 text-amber-300' : 'text-zinc-400'
          }`}
        >
          <LayoutTemplate className="h-4 w-4" />
          Templates
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('edit')}
          className={`flex flex-col items-center gap-0.5 py-2 transition ${
            mobilePane === 'edit' ? 'bg-amber-500/15 text-amber-300' : 'text-zinc-400'
          }`}
        >
          <Sliders className="h-4 w-4" />
          Edit Photo
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('photos')}
          className={`flex flex-col items-center gap-0.5 py-2 transition ${
            mobilePane === 'photos' ? 'bg-amber-500/15 text-amber-300' : 'text-zinc-400'
          }`}
        >
          <ImagePlus className="h-4 w-4" />
          Photos ({activeProject.photos.length})
        </button>
      </nav>
        </>
      )}

      {/* Modals */}
      <AiCorrectionModal
        isOpen={isAiCorrectionOpen}
        initial={selectedPlacement?.adjustments || DEFAULT_ADJUSTMENTS}
        hasSelectedSlot={!!selectedSlotId && !!selectedPlacement?.photoId}
        onApplyToSlot={handleApplyAiCorrectionToSlot}
        onApplyToSheet={handleApplyAiCorrectionToSheet}
        onApplyToAlbum={handleApplyAiCorrectionToAlbum}
        onClose={() => setIsAiCorrectionOpen(false)}
      />

      <MarketPsdModal
        isOpen={isMarketPsdOpen}
        customCategories={customCategories}
        onAddCategory={(cat) => void handleAddCustomCategory(cat)}
        onClose={() => setIsMarketPsdOpen(false)}
        onImported={async (tpl, applyNow = true) => {
          setTemplates((prev) => [tpl, ...prev]);
          setTemplateOccasionFilter('All');
          setTemplateSourceFilter('all');
          setLeftTab('templates');
          if (applyNow && activeProject) {
            await handleApplyTemplateToCurrentSheet(tpl);
            setMobilePane('canvas');
            notify(`Imported "${tpl.name}" (${tpl.slots.length} frames) and applied to sheet — click any frame to place photos!`);
          } else {
            notify(`Imported "${tpl.name}" (${tpl.slots.length} frames) — now ready in Templates & PSDs!`);
          }
        }}
      />

      <ExportModal
        isOpen={isExportOpen}
        project={activeProject}
        activeSheetId={activeSheetId}
        onBeforeExport={async () => {
          const latest = activeProjectRef.current;
          if (latest) {
            await persistProject(latest, false, true);
          }
          return activeProjectRef.current || undefined;
        }}
        onClose={() => setIsExportOpen(false)}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />

      <SaveTemplateModal
        isOpen={isSaveTemplateOpen}
        defaultName={activeSheet ? `${activeSheet.occasion} Custom Layout` : 'Custom Layout'}
        defaultOccasion={activeSheet?.occasion || activeProject.occasion}
        onSave={handleSaveCurrentSheetAsTemplate}
        onClose={() => setIsSaveTemplateOpen(false)}
      />

      <PsdSlotFixerModal
        template={fixingSlotTemplate}
        onClose={() => setFixingSlotTemplate(null)}
        onSaveSlots={handleRedetectTemplateSlots}
        onHideWatermarkAcrossAll={handleHideWatermarkAcrossAll}
      />

      <SlotPhotoPickerModal
        isOpen={!!pickerSlotId}
        slotName={
          activeTemplate?.slots.find((s) => s.id === pickerSlotId)?.name || 'Frame'
        }
        photos={activeProject.photos}
        photoUsageCount={photoUsageCount}
        onSelectPhoto={(photoId) => {
          if (pickerSlotId) {
            handleAssignPhotoToSlot(pickerSlotId, photoId);
            notify('Photo placed! Drag to pan or wheel to zoom.');
          }
        }}
        onBrowseFromPc={() => {
          if (pickerSlotId) handleBrowsePhotoDirectlyForSlot(pickerSlotId);
        }}
        onClose={() => setPickerSlotId(null)}
      />

      {isRetouchOpen && selectedSlotId && selectedPhoto && selectedPlacement && (
        <SpotRetouchModal
          photo={selectedPhoto}
          initialSpots={selectedPlacement.spotHeals || []}
          initialSkinSmooth={selectedPlacement.adjustments.skinSmooth || 'none'}
          onSave={(spots, skinSmooth) => {
            void handleUpdatePlacement(selectedSlotId, {
              spotHeals: spots,
              adjustments: { ...selectedPlacement.adjustments, skinSmooth },
            });
            setIsRetouchOpen(false);
            notify(
              spots.length > 0
                ? `Applied ${spots.length} blemish heal(s) & skin smooth (${skinSmooth}).`
                : `Updated skin smooth (${skinSmooth}).`
            );
          }}
          onClose={() => setIsRetouchOpen(false)}
        />
      )}

      {isAccessModalOpen && (
        <AccessControlModal
          authStatus={authStatus}
          onRefreshStatus={() => void refreshAuthAndData()}
          onClose={() => setIsAccessModalOpen(false)}
        />
      )}

      {isManualOpen && <UserManualModal onClose={() => setIsManualOpen(false)} />}

      {/* Confirmation Modal Before Deleting Sheet(s) Inside a Client Album */}
      {pendingDeleteSheets && pendingDeleteSheets.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-red-500/40 bg-zinc-900 p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-zinc-100">
                    Delete {pendingDeleteSheets.length === 1 ? 'Sheet' : `${pendingDeleteSheets.length} Sheets`}?
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Client: {activeProject.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingDeleteSheets(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 max-h-32 space-y-1 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 text-xs">
              {pendingDeleteSheets.map((sh) => {
                const placed = Object.values(sh.placements).filter((p) => p.photoId).length;
                return (
                  <div key={sh.id} className="flex items-center justify-between text-zinc-200">
                    <span className="truncate font-medium">
                      #{sh.sheetNumber} {sh.title}
                    </span>
                    <span className="shrink-0 text-[10px] text-zinc-400">
                      {placed} photo(s)
                    </span>
                  </div>
                );
              })}
            </div>

            <p className="mt-3 text-[11px] text-zinc-400">
              Remaining sheets will automatically renumber. You can still use <strong>Ctrl+Z</strong> to undo.
            </p>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingDeleteSheets(null)}
                className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const ids = pendingDeleteSheets.map((s) => s.id);
                  setPendingDeleteSheets(null);
                  void handleDeleteSheets(ids);
                }}
                className="flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-500"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete {pendingDeleteSheets.length === 1 ? 'Sheet' : `${pendingDeleteSheets.length} Sheets`}
              </button>
            </div>
          </div>
        </div>
      )}

      {isEditClientModalOpen && activeProject && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setIsEditClientModalOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!clientDraft.name.trim()) return;
              void handleUpdateProjectInfo(activeProject.id, {
                name: clientDraft.name.trim(),
                clientName: clientDraft.clientName.trim() || 'Client',
                occasion: clientDraft.occasion,
                eventDate: clientDraft.eventDate.trim() || undefined,
                clientPhone: clientDraft.clientPhone.trim() || undefined,
                notes: clientDraft.notes.trim() || undefined,
              });
              setIsEditClientModalOpen(false);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-2xl border border-zinc-700 bg-zinc-900 p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-100">Edit Client &amp; Album Info</h3>
              <button
                type="button"
                onClick={() => setIsEditClientModalOpen(false)}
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
                value={clientDraft.name}
                onChange={(e) => setClientDraft((d) => ({ ...d, name: e.target.value }))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                Couple / Client Name
              </label>
              <input
                type="text"
                value={clientDraft.clientName}
                onChange={(e) => setClientDraft((d) => ({ ...d, clientName: e.target.value }))}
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
                  value={clientDraft.occasion}
                  onChange={(e) =>
                    setClientDraft((d) => ({ ...d, occasion: e.target.value as OccasionCategory }))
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
                  value={clientDraft.eventDate}
                  onChange={(e) => setClientDraft((d) => ({ ...d, eventDate: e.target.value }))}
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
                value={clientDraft.clientPhone}
                onChange={(e) => setClientDraft((d) => ({ ...d, clientPhone: e.target.value }))}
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
                value={clientDraft.notes}
                onChange={(e) => setClientDraft((d) => ({ ...d, notes: e.target.value }))}
                placeholder="Optional client instructions..."
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsEditClientModalOpen(false)}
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
}
