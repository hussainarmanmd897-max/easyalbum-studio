export type OccasionCategory =
  | 'Wedding'
  | 'Haldi'
  | 'Mehendi'
  | 'Sangeet'
  | 'Engagement'
  | 'Reception'
  | 'Pre-Wedding'
  | 'Birthday'
  | 'Anniversary'
  | 'General';

export const OCCASION_CATEGORIES: OccasionCategory[] = [
  'Wedding',
  'Haldi',
  'Mehendi',
  'Sangeet',
  'Engagement',
  'Reception',
  'Pre-Wedding',
  'Birthday',
  'Anniversary',
  'General',
];

export interface AlbumSizePreset {
  id: string;
  label: string;
  widthIn: number;
  heightIn: number;
  dpi: number;
  widthPx: number;
  heightPx: number;
  isSpread: boolean;
  description: string;
}

export interface TemplateSlot {
  id: string;
  name: string;
  /** Index path into the original PSD children tree (e.g. [0, 2]) */
  layerPath: number[];
  /** Indices of clipped demo-photo layers in the original PSD right above this slot */
  clippedLayerPaths?: number[][];
  x: number;
  y: number;
  width: number;
  height: number;
  aspectRatio: number;
  orientation: 'landscape' | 'portrait' | 'square';
  borderRadius?: number;
  rotation?: number;
  borderColor?: string;
  borderWidth?: number;
  shadow?: boolean;
  /** Optional relative path to PNG alpha mask extracted from irregular PSD shape/mask */
  maskFile?: string;
  /** Optional relative path to full-sheet PNG border/rim sitting directly under this slot (above earlier slots) */
  backdropFile?: string;
  /** Optional soft edge feather percentage for custom cover frames */
  /** Optional soft edge feather percentage for custom cover frames */
  featherPct?: number;
  fitMode: 'cover' | 'contain';
}

export interface CustomSlotRect {
  name?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  featherPct?: number;
}

export type ElementBlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'soft-light';

export type DesignShapeType =
  | 'rect'
  | 'rounded-rect'
  | 'circle'
  | 'diamond'
  | 'heart'
  | 'line'
  | 'gold-frame';

export interface DesignElement {
  id: string;
  name: string;
  kind: 'psd-layer' | 'shape';
  /** Original PSD layer path when unpacked from a PSD template */
  psdLayerPath?: number[];
  /** Cropped PNG filename relative to template directory (for 'psd-layer') */
  imageFile?: string;
  /** Canva-style vector shape settings (when kind === 'shape') */
  shapeType?: DesignShapeType;
  fillColor?: string;
  fillGradientEnd?: string;
  gradientAngle?: number;
  strokeColor?: string;
  strokeWidth?: number;
  cornerRadius?: number;
  /** Normalized 0..1 coordinates on sheet */
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  flipH?: boolean;
  flipV?: boolean;
  blendMode?: ElementBlendMode;
  placementLayer: 'below-slots' | 'above-slots';
  zOrder: number;
  shadowBlur?: number;
  hidden?: boolean;
  /** Original extracted geometry for 1-click Reset */
  origX?: number;
  origY?: number;
  origWidth?: number;
  origHeight?: number;
}

export interface SlotTransformOverride {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotation?: number;
  hidden?: boolean;
  zOrder?: number;
  name?: string;
}

export interface AlbumTemplate {
  id: string;
  name: string;
  source: 'builtin' | 'market-psd';
  occasion: OccasionCategory;
  /** Optional custom folder/ceremony tag (e.g. "005 HALDI", "006 SUBHAVIVAHA") */
  categoryLabel?: string;
  sizePresetId: string;
  widthPx: number;
  heightPx: number;
  dpi: number;
  psdFilePath: string;
  previewPath: string;
  /** Flattened static layers below photo slots (for fast editor canvas) */
  backgroundLayerPath?: string;
  /** Flattened static layers above photo slots (for fast editor canvas) */
  overlayLayerPath?: string;
  /** Optional per-slot static layer rendering for complex interleaved market PSDs */
  backgroundColor?: string;
  /** Editable text layers extracted from imported PSD */
  textLayers?: TextOverlay[];
  /** Sync version so existing Market PSDs auto-extract text layers cleanly */
  textLayersSynced?: number;
  /** Individual editable PSD design components (artwork, shapes, borders, flourishes, cards) */
  designElements?: DesignElement[];
  /** Sync version so existing Market PSDs can unpack editable elements cleanly */
  elementsSynced?: number;
  /** Original source PSD size, SHA-256 content hash, and filename (for exact duplicate detection even across renames) */
  sourceFileSize?: number;
  sourceFileHash?: string;
  sourceFileName?: string;
  /** Optional PSD layer IDs hidden/removed by the user (e.g., pack watermarks / promo cards) */
  hiddenLayerIds?: string[];
  /** Optional saved whole-sheet color grade & gradient preset (when saved via Save as Template) */
  defaultSheetGrade?: SheetColorGrade;
  /** Optional saved per-slot photo filter/brightness adjustments & frame graphics */
  defaultSlotStyles?: Record<string, Partial<SlotPlacement>>;
  slots: TemplateSlot[];
  createdAt: string;
}

export interface ParsedPsdLayerInfo {
  id: string;
  path: number[];
  name: string;
  depth: number;
  isGroup: boolean;
  hidden: boolean;
  clipping: boolean;
  hasClippedAbove: boolean;
  left: number;
  top: number;
  width: number;
  height: number;
  opacity: number;
  blendMode: string;
  autoDetectedSlot: boolean;
  isDemoClippedPhoto: boolean;
  isPhotographic?: boolean;
  /** Small data URL preview of this individual layer */
  thumbnailDataUrl?: string;
}

export interface ParsedPsdInspection {
  sourcePsdPath: string;
  fileName: string;
  widthPx: number;
  heightPx: number;
  dpi: number;
  suggestedSizePresetId: string;
  previewDataUrl: string;
  layers: ParsedPsdLayerInfo[];
  detectedSlotLayerIds: string[];
  currentlyActiveLayerIds?: string[];
  currentlyHiddenLayerIds?: string[];
  existingCustomRects?: CustomSlotRect[];
  duplicateOf?: { id: string; name: string; categoryLabel?: string };
}

export interface PhotoItem {
  id: string;
  filePath: string;
  fileName: string;
  occasion: OccasionCategory;
  width: number;
  height: number;
  orientation: 'landscape' | 'portrait' | 'square';
  thumbnailPath: string;
  /** Screen-resolution (~1400px) cached JPEG for instant 60 FPS canvas editing */
  previewPath?: string;
}

export type ColorPreset =
  | 'none'
  | 'iphone-vivid'
  | 'iphone-vivid-warm'
  | 'iphone-vivid-cool'
  | 'iphone-dramatic'
  | 'iphone-dramatic-warm'
  | 'iphone-silvertone'
  | 'iphone-noir'
  | 'warm'
  | 'cinematic-gold'
  | 'royal-warm'
  | 'pastel-airy'
  | 'moody'
  | 'matte-film'
  | 'bw'
  | 'sepia'
  | 'vivid';

export type SkinSmoothLevel = 'none' | 'light' | 'medium' | 'heavy';

export type HslColorChannel =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'aqua'
  | 'blue'
  | 'purple'
  | 'magenta';

export interface HslChannelAdjust {
  h?: number; // -100 to 100
  s?: number; // -100 to 100
  l?: number; // -100 to 100
}

export interface ToneCurveAdjust {
  highlights?: number; // -100 to 100
  lights?: number;     // -100 to 100
  darks?: number;      // -100 to 100
  shadows?: number;    // -100 to 100
  fade?: number;       // 0 to 100
}

export interface ColorWheelAdjust {
  h: number;  // 0 to 360
  s: number;  // 0 to 100
  l?: number; // -50 to 50
}

export interface ColorGradeAdjust {
  shadows?: ColorWheelAdjust;
  midtones?: ColorWheelAdjust;
  highlights?: ColorWheelAdjust;
  balance?: number; // -100 to 100
}

export interface PhotoAdjustments {
  brightness: number; // -50 to 50
  contrast: number;   // -50 to 50
  saturation: number; // -50 to 50
  warmth: number;     // -50 to 50
  highlights?: number; // -50 to 50
  shadows?: number;    // -50 to 50
  whites?: number;     // -50 to 50
  blacks?: number;     // -50 to 50
  dehaze?: number;     // -50 to 100
  clarity?: number;    // -50 to 100
  vibrance?: number;   // -50 to 50
  tint?: number;       // -50 to 50
  sharpness?: number;  // 0 to 100
  vignette?: number;   // 0 to 100
  grain?: number;      // 0 to 100
  curve?: ToneCurveAdjust;
  hsl?: Partial<Record<HslColorChannel, HslChannelAdjust>>;
  colorGrade?: ColorGradeAdjust;
  preset: ColorPreset;
  skinSmooth?: SkinSmoothLevel;
  autoColor?: boolean;
}

export interface SpotHealPoint {
  /** Normalized photo coordinate (0..1 of oriented image width/height) */
  x: number;
  y: number;
  /** Normalized brush radius relative to min(width, height) (e.g. 0.012) */
  radius: number;
}

export interface CustomFontItem {
  family: string;
  fileName: string;
  filePath: string;
  format: 'truetype' | 'opentype' | 'woff' | 'woff2';
}

export interface SlotPlacement {
  slotId: string;
  photoId: string | null;
  zoom: number;    // 1.0 = cover fit
  panX: number;    // -1 to 1
  panY: number;    // -1 to 1
  rotation: number; // degrees
  flipH: boolean;
  flipV?: boolean;
  /** Per-slot frame graphics (editable directly inside EasyAlbum) */
  borderWidth?: number; // px at 300 DPI reference (0..40)
  borderColor?: string;
  cornerRadius?: number; // px at 300 DPI reference (0..300)
  shadowBlur?: number; // 0..60
  opacity?: number; // 0.1..1
  /** Optional blemish / pimple removal spots mapped to oriented photo pixels */
  spotHeals?: SpotHealPoint[];
  adjustments: PhotoAdjustments;
}

export interface TextOverlay {
  id: string;
  text: string;
  /** Normalized 0..1 coordinates on sheet */
  x: number;
  y: number;
  fontSize: number; // px at 300 DPI reference
  fontFamily: string;
  color: string;
  align: 'left' | 'center' | 'right';
  bold: boolean;
  italic: boolean;
  /** Original PSD layer path if extracted from an imported Market PSD */
  psdLayerPath?: number[];
  /** Rasterized Photoshop text PNG relative to template dir (pixel-identical when !edited) */
  imageFile?: string;
  /** Exact normalized PSD layer bounding box (0..1) */
  boxX?: number;
  boxY?: number;
  boxWidth?: number;
  boxHeight?: number;
  originalText?: string;
  edited?: boolean;
  /** Optional opaque patch color behind text to cover baked/rasterized client names or dates */
  coverBgColor?: string;
}

export interface SheetColorGrade {
  contrast: number;   // -40 to 40
  brightness: number; // -40 to 40
  saturation: number; // -40 to 40
  warmth: number;     // -40 to 40
  gradientEnabled: boolean;
  gradientColorA: string;
  gradientColorB: string;
  gradientAngle: number;   // 0..360 degrees
  gradientOpacity: number; // 0..0.75
  gradientBlend: 'soft-light' | 'overlay' | 'screen' | 'multiply' | 'normal';
}

export interface AlbumSheet {
  id: string;
  sheetNumber: number;
  title: string;
  occasion: OccasionCategory;
  templateId: string;
  placements: Record<string, SlotPlacement>;
  textOverlays: TextOverlay[];
  psdTextSynced?: boolean;
  /** Per-sheet layout overrides for template photo slots (move, resize, rotate, hide, zOrder) */
  slotOverrides?: Record<string, SlotTransformOverride>;
  /** Extra Canva-style photo slots added directly on this sheet */
  extraSlots?: TemplateSlot[];
  /** Editable PSD artwork layers & custom Canva shapes/decorations on this sheet */
  elements?: DesignElement[];
  /** True once template's unpacked PSD artwork elements were cloned onto this sheet */
  elementsSynced?: boolean;
  /** Optional custom sheet background tint/color override */
  customBgColor?: string;
  customBgOpacity?: number;
  /** Whole-sheet color contrast & gradient tone overlay (works on built-in & Market PSDs) */
  sheetGrade?: SheetColorGrade;
}

export interface AlbumProject {
  id: string;
  name: string;
  clientName: string;
  occasion: OccasionCategory;
  eventDate?: string;
  clientPhone?: string;
  notes?: string;
  sizePreset: AlbumSizePreset;
  photos: PhotoItem[];
  sheets: AlbumSheet[];
  /** Tracks photos placed directly into live Adobe Photoshop sheets (supports multi-use counts) */
  photoshopUsedCounts?: Record<string, number>;
  createdAt: string;
  updatedAt: string;
}

export interface ExportRequest {
  project: AlbumProject;
  sheetIds: string[];
  outputDir: string;
  exportJpeg: boolean;
  exportPsd: boolean;
  jpegQuality: number; // 75..100
  exportDpi: number;   // e.g. 300
  generatePhotoshopJsx: boolean;
  exportProofPdf?: boolean;
  createZipBundle?: boolean;
}

export interface ExportResultItem {
  sheetId: string;
  sheetNumber: number;
  jpegPath?: string;
  psdPath?: string;
  jsxPath?: string;
  proofPdfPath?: string;
  zipPath?: string;
}

export interface ExportProgressEvent {
  current: number;
  total: number;
  sheetTitle: string;
  stage: 'rendering' | 'writing-jpeg' | 'writing-psd' | 'done';
}

export interface BatchPsdImportProgress {
  current: number;
  total: number;
  fileName: string;
}

export interface AppSettings {
  photoshopExePath: string;
  defaultExportDir: string;
  defaultDpi: number;
  customCategories?: string[];
}

export type AccessUserStatus = 'pending' | 'active' | 'rejected' | 'revoked';

export interface AccessUserPublic {
  id: string;
  name: string;
  role: 'admin' | 'member';
  status: AccessUserStatus;
  note?: string;
  createdAt: string;
  lastLoginAt?: string;
}

export interface AuthStatus {
  authRequired: boolean;
  isRemoteRequest: boolean;
  adminConfigured: boolean;
  authenticated: boolean;
  role: 'admin' | 'member' | null;
  userName: string | null;
  pendingCount: number;
  requireOnLocalhost: boolean;
}
