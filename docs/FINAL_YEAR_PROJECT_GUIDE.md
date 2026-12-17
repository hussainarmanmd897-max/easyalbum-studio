# EasyAlbum Studio — Complete Code Architecture, Execution Flow & Final Year Project Viva Guide

---

## 1. Project Overview & Problem Statement

**EasyAlbum Studio** is an offline-first Wedding & Occasion Album Sheet Designer, Market `.PSD` Template Engine, Face Retouch Editor, and Print-Ready (`300 DPI JPEG` + `Layered Photoshop .PSD`) Production Suite.

### Real-World Problem Solved
Commercial photography studios buy packs of 50–500 layered Market `.PSD` wedding/Instagram designs (`12×36` spreads, `1080×1350` portrait posts). Manually opening every PSD in Adobe Photoshop, replacing clipped demo photos one-by-one, manually panning portrait crops, erasing previous client names/dates, applying skin retouching, and saving 300 DPI print JPEGs takes hours per album. **EasyAlbum Studio automates this entire pipeline** while remaining compatible with Photoshop `.psd` files.

---

## 2. High-Level System Architecture

The application uses a **Dual-Runtime Hybrid Architecture** where a single React UI and a single TypeScript core engine run in **two modes without duplicating business logic**:

```text
+-------------------------------------------------------------------+
|                     React 19 + TypeScript UI                       |
|   App.tsx | SheetCanvas.tsx | PhotoEditorInspector.tsx | Modals    |
+------------------------------+------------------------------------+
                               |
                  albumApi abstraction (src/renderer/api.ts)
                               |
          +--------------------+--------------------+
          | Desktop Mode                            | Browser / Mobile Mode
          v (Electron IPC)                          v (HTTP + Chunked Upload)
+--------------------------+              +--------------------------+
| src/preload/preload.ts   |              | src/server/localServer.ts|
| src/main/main.ts         |              | Node HTTP Server (:5173) |
+------------+-------------+              +-------------+------------+
             |                                          |
             +--------------------+---------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|                        Shared Core Engines                         |
|  - src/main/psdEngine.ts     (ag-psd parser, masks, batch scan)    |
|  - src/main/photoEngine.ts   (Sharp EXIF orientation & thumbnails) |
|  - src/main/exportEngine.ts  (300 DPI JPEG, layered PSD, gradients)|
|  - src/main/fontEngine.ts    (GlobalFonts custom TTF/OTF registry) |
|  - src/main/bundleExport.ts  (PDF proofing sheet & ZIP archive)    |
|  - src/main/photoshopBridge.ts (Windows JSX/COM Photoshop link)    |
|  - src/shared/spotHeal.ts    (Radial skin blemish/pimple healing)  |
|  - src/shared/autoFill.ts    (Orientation matching & auto sheets)  |
+-------------------------------------------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|              Local Storage (%APPDATA%\EasyAlbumStudioData)         |
|  projects/*.json | templates/<id>/ | thumbnails/ | fonts/          |
+-------------------------------------------------------------------+
```

---

## 3. Codebase Map & File-by-File Internal Walkthrough

### A. Shared Types & Pure Algorithms (`src/shared/`)
1. **`src/shared/types.ts`**
   - Defines strongly-typed data structures shared across frontend, backend, and Electron IPC:
     - `AlbumProject`, `AlbumSheet`, `AlbumTemplate`, `TemplateSlot`, `SlotPlacement`, `PhotoItem`, `PhotoAdjustments`, `SpotHealPoint`, `TextOverlay`, `SheetColorGrade`, `CustomFontItem`, `ExportRequest`, `ExportProgressEvent`, `BatchPsdImportProgress`.
2. **`src/shared/presets.ts`**
   - Defines print/social canvas presets (`12×36`, `12×30`, `14×40`, `4:5 Instagram Portrait`, `9:16 Story`, `12×18 Portrait`, etc.), occasion categories, and `getOrientation` / `matchNearestSizePreset`.
3. **`src/shared/autoFill.ts`**
   - **`fillTemplateWithPhotos()`**: Matches photo orientation (`landscape`, `portrait`, `square`) and closest aspect ratio to template slots.
   - **`computeInitialPanY()`**: Automatically computes an upper-third vertical pan (`panY`) whenever a tall portrait photo fills a wider horizontal slot so heads/faces are not cut off by default.
   - **`autoGenerateSheets()`**: Greedily distributes remaining photos across selected templates by closest slot-count match.
   - **`cloneTemplateTextOverlays()`**: Clones template PSD text layers onto new sheets while preserving original IDs (`psdtxt-1`) and `psdLayerPath` links.
4. **`src/shared/spotHeal.ts`**
   - **`applySpotHealsToImageData()`**: Executes client-side (retouch modal + live canvas) and server-side (full camera-resolution JPEG/PSD export) blemish/pimple removal using radial surround-ring sampling (see Section 5D).

### B. Backend Core Engines (`src/main/`)
1. **`src/main/paths.ts`**
   - Resolves persistent studio data directory (`EASYALBUM_DATA_DIR` or `%APPDATA%\EasyAlbumStudioData`) and sub-folders (`projects/`, `templates/`, `thumbnails/`, `uploads/`, `fonts/`), plus Photoshop executable auto-detection on Windows.
2. **`src/main/photoEngine.ts`**
   - **`importPhotoFile()`**: Uses `sharp(filePath).rotate()` to honor EXIF rotation, extracts `meta.orientation` (swapping `width` and `height` when EXIF `orientation` is `5–8` so portrait photos are never mislabeled landscape), and writes a `420px` thumbnail (`<hash>.jpg`) and a `1400px` fast screen preview (`<hash>_ed.jpg`).
3. **`src/main/psdEngine.ts`**
   - Uses `ag-psd` (`readPsd`, `writePsdBuffer`) backed by `@napi-rs/canvas` (`createCanvas`).
   - **`inspectMarketPsd()`**: Low-RAM metadata pass (`skipLayerImageData: true`) detects clipping-mask photo frame stacks (`clipping: true` stacked above a base frame shape) and generates a 960px gallery preview.
   - **`importMarketPsdTemplate()`**:
     - Copies source `.psd` to `templates/<id>/source.psd`.
     - Runs **`extractPsdTextAndSplitExclusions()`** to split non-slot layers into `background.png` (layers below overlapping slots) and `overlay.png` (decor/borders above slots), while mapping PSD blend modes (`mapPsdBlendMode`) and grayscale layer masks (`getMaskedLayerCanvas`).
     - Extracts visible Photoshop text layers (`node.layer.text`), saving pixel-exact unedited PNGs (`txt-N.png`) alongside editable font/color/bounding-box metadata.
     - Saves alpha masks (`mask-slot-N.png`) for rounded, circular, arched, or torn-edge Market PSD shapes.
   - **`syncLegacyMarketTemplateText()`**: Automatically upgrades older imported PSDs missing `textLayersSynced === 2`.
   - **`batchImportMarketPsdFolder()`**: Recursively scans nested PSD packs, infers occasion category from folder names (`005 HALDI` → `Haldi`), deduplicates via `(name, sourceFileSize)`, reports live progress, clears `lastParsedPsdCache`, and yields to the Node event loop (`setImmediate` + periodic `global.gc?.()`) to process large PSD folders without freezing or running out of memory.
   - **`deleteTemplateById()`**: Validates template ID against path traversal (`path.basename` + `path.resolve` prefix guard) before removing the folder.
4. **`src/main/fontEngine.ts`**
   - Manages custom `.ttf`, `.otf`, `.woff`, `.woff2` font files in `fonts/` and registers them with `@napi-rs/canvas` **`GlobalFonts.registerFromPath()`** so exported JPEGs and layered PSDs render the exact custom studio fonts.
5. **`src/main/exportEngine.ts`**
   - **`exportSheetToJpeg()`**: Renders `targetW × targetH` canvas (`10800×3600` at `300 DPI` for `12×36`, or native portrait dimensions for Market Instagram PSDs), draws `background.png`, decodes full-res photos via **`loadOrientedPhotoSource()`** (EXIF rotate + normalize + sharpen + **`applySpotHealsToImageData()`**), applies **Skin Smooth** (Gaussian blur blended only onto skin-hue pixels while preserving eye/eyebrow edges), applies Camera Raw tone curves + LUT presets, clips via `destination-in` mask PNGs, draws `overlay.png`, draws **`drawTextOverlaysOnCanvas()`** (optional `coverBgColor` patch + wrapped multi-line text or `txt-N.png`), applies **`applySheetColorGradeToCanvas()`** (whole-sheet gradient blend + tone), and encodes raw RGBA directly via `sharp(..., { raw })` with `300 DPI` JPEG metadata.
   - **`exportSheetToPsd()`**: Reads the original `source.psd`, removes demo clipped layers, injects user full-bleed rotated photo layers with `clipping: true`, hides original text layers when edited or removed, appends `'Custom Sheet Titles'` and `'Sheet Gradient Grade'` layers, sets Photoshop `resolutionInfo`, and writes a genuine `.psd` binary buffer.
6. **`src/main/projectStore.ts`, `bundleExport.ts`, `photoshopBridge.ts`**
   - Stores projects as JSON, generates zero-dependency multi-page PDF proofing contact sheets (`%PDF-1.4`) and ZIP bundles (`PK`), and spawns Photoshop ExtendScript (`.jsx`) / PowerShell Win32 split-screen alignment on local Windows.

### C. Transport & Server Layer
1. **`src/main/main.ts` & `src/preload/preload.ts`**
   - Launches Electron `BrowserWindow`, registers `media://` local file protocol, and safely exposes `window.albumApi` via `contextBridge.exposeInMainWorld`.
2. **`src/server/localServer.ts`**
   - Pure Node `http` server serving `dist/` static assets plus REST endpoints (`/api/templates`, `/api/projects`, `/api/upload`, `/api/media`, `/api/export/batch`, `/api/fonts`, etc.).
   - Supports **4 MB chunked resumable file uploads** (`uploadId`, `chunkIndex`, `totalChunks`) with retry tolerance, `ETag`/`304` media caching with `?w=` Sharp resize caching, automatic temporary upload cleanup after PSD folder import, and `NODE_OPTIONS="--max-old-space-size=360"` protection in cloud Docker containers.

### D. Frontend React UI (`src/renderer/`)
1. **`src/renderer/api.ts`**: Unified adapter that calls `window.albumApi` in Electron OR `/api/*` HTTP endpoints + chunked XHR uploads in any desktop/mobile browser.
2. **`src/renderer/App.tsx`**: Central workspace state, 30-step Undo/Redo stack (`Ctrl+Z`/`Ctrl+Y`), 420ms debounced auto-save, dynamic `@font-face` stylesheet injection, responsive mobile 4-tab layout.
3. **`src/renderer/components/SheetCanvas.tsx`**: Live interactive sheet renderer — EXIF `naturalWidth`/`naturalHeight` WYSIWYG crop scaling, visual overflow ghost preview, drag-to-pan, wheel/slider zoom, `Fit`/`Fill`, directly clickable/draggable/resizable PSD text boxes, baked-text Cover Patch + Eyedropper color sampler (`Pick Bg`), and live healed preview for spot-removed photos.
4. **`src/renderer/components/SpotRetouchModal.tsx`**: Interactive `1×–3.5×` zoomable Face Retouch & Pimple Remover studio using `applySpotHealsToImageData()`.
5. **`src/renderer/components/PhotoEditorInspector.tsx`**: Color grading, skin smooth + retouch launcher, frame borders/opacity, whole-sheet gradient contrast, custom font uploader, and text overlay manager.
6. **`src/renderer/components/UserManualModal.tsx`**: Startup & on-demand multi-tab User Manual.

---

## 4. End-to-End Execution Lifecycle (How Data Flows)

1. **Startup**: `localServer.ts` (or `main.ts`) creates `EasyAlbumStudioData` directories, generates/verifies 16 built-in `.psd` templates, registers custom fonts into `GlobalFonts`, and serves React `dist/` (`App.tsx`).
2. **Importing Market PSD**: User drops `.psd` → (Browser chunks to `/api/upload`) → `inspectMarketPsd()` detects clipping-mask slots → `importMarketPsdTemplate()` splits `background.png`, `overlay.png`, `mask-slot-N.png`, `txt-N.png`, and `preview.png` → updates `template.json`.
3. **Editing on Sheet**: `SheetCanvas` aligns CSS pixel scaling identically to `exportEngine` (`coverScale * zoom`, `(effDim - slotDim) / slotDim` pan bounds). Edits update React state + 420ms debounced `saveProject()`.
4. **Exporting Print Output**: `exportSheetToJpeg()` / `exportSheetToPsd()` reads original full-resolution camera images (`photo.filePath`), applies EXIF rotation, spot healing, selective skin smoothing, LUT color grading, clipping masks, cover patches, custom fonts, and sheet gradients, then writes `300 DPI` JPEG & `.psd` files.

---

## 5. Key Algorithms & Technical Internals

### A. Clipping Mask Photo-Slot Detection & Layer Splitting
In Photoshop PSDs, a clipped photo frame consists of a base shape layer (`clipping: false`) followed immediately by one or more clipped demo layers (`clipping: true`). `psdEngine.ts` detects these stacks cleanly, discards demo photo pixels, and classifies remaining artwork into `background.png` or `overlay.png` by checking spatial bounding-box overlap (`overlapsRect`) against slot Z-order indices.

### B. EXIF Orientation Consistency Between Canvas & Print Export
Camera/phone portrait JPEGs often store raw sensor width > height (`6000×4000`) with EXIF `Orientation: 6`. Calling `sharp(file).rotate().metadata()` returns pre-rotation metadata! EasyAlbum checks `meta.orientation >= 5 && meta.orientation <= 8` in `photoEngine.ts` to swap `width`/`height` on import, AND `SheetCanvas.tsx` self-heals via `<img onLoad>` `naturalWidth`/`naturalHeight` so canvas cropping matches 300 DPI export 1:1.

### C. Selective Edge-Preserving Skin Smoothing
Naive Gaussian blur destroys eyelashes and hair. `exportEngine.ts` (`applySkinSmoothBlend`) uses a skin-hue heuristic (`r > 75 && g > 35 && b > 20 && r > g && r > b && max - min > 15 && |r - g| > 12`) AND computes an edge-preservation factor `edgeFade = max(0, 1 - meanAbsDiff / 38)`, blending smoothness onto flat skin while leaving sharp facial features crisp.

### D. Radial Surround-Ring Blemish / Pimple Healing (`spotHeal.ts`)
For each normalized spot `(x, y, radius)`, `applySpotHealsToImageData()` samples clean skin pixels from two concentric rings (`1.38r` and `1.85r`) across 20 directions outside the pimple, adds subtle pseudo-random grain pairing to avoid plastic smoothness, and blends inward using a smooth cubic Hermite feather weight `1 - (3t² - 2t³)`.

---

## 6. Final Year Project Viva Questions & Model Answers

1. **Q: Why does EasyAlbum Studio use a dual Electron + HTTP (`localServer.ts`) architecture?**
   **A:** Sharing one React frontend via the `albumApi` interface (`src/renderer/api.ts`) lets the software run both as an offline Windows desktop app (Electron IPC + direct filesystem + Adobe Photoshop COM/ExtendScript bridge) and as a cross-device responsive web app accessible from mobile phones and cloud servers (`localServer.ts`).

2. **Q: How do you parse and modify Adobe `.psd` files without requiring Photoshop to be installed?**
   **A:** We use `ag-psd` (`readPsd` / `writePsdBuffer`) paired with `@napi-rs/canvas` (Skia C++ bindings) to decode PSD layer trees, blend modes, vector/raster masks, text metadata, and clipping-mask structures natively in Node.js, and reconstruct valid layered `.psd` binaries on export.

3. **Q: What happens when a Market PSD uses 16-bit color or CMYK mode?**
   **A:** `readPsdSafe()` in `src/main/psdEngine.ts` catches parser errors for CMYK or 16/32-bit bit depth and presents an actionable user error instructing conversion to `RGB Color (8 Bits/Channel)`, preventing unhandled crashes.

4. **Q: How do you prevent out-of-memory (OOM) crashes on large 100+ PSD folders or `12×36 @ 300 DPI` spreads?**
   **A:** Three techniques: (1) `inspectMarketPsd()` sets `skipLayerImageData: true` first to read structure without decoding heavy pixels; (2) `exportEngine.ts` passes `canvas.data()` raw RGBA buffers directly to `sharp(..., { raw })` instead of creating huge intermediate PNG buffers; (3) `batchImportMarketPsdFolder()` processes files sequentially, deduplicates by `(name, size)`, nulls `psd` references immediately, yields via `setImmediate`, and trims browser uploads afterwards.

5. **Q: Why did portrait camera photos originally crop differently in preview vs. print export, and how did you fix it?**
   **A:** `sharp().rotate().metadata()` reads un-rotated sensor headers (e.g., `6000×4000`) for `Orientation: 6/8` JPEGs while `.rotate()` outputs portrait pixels (`4000×6000`). We fixed `importPhotoFile()` to swap dimensions on EXIF `5–8`, added `naturalWidth`/`naturalHeight` self-healing in `SheetCanvas.tsx`, and widened pan clamping to `(effDim - slotDim) / slotDim`.

6. **Q: How does your Skin Smoothing avoid making eyes and eyebrows blurry?**
   **A:** `applySkinSmoothBlend()` applies both a skin-hue gate and a local edge-difference attenuation (`edgeFade`), so high-contrast pixel transitions (eyes, lashes, eyebrows, jewelry) fall back toward 100% sharp pixels while smooth cheek/forehead skin receives the blur blend.

7. **Q: Explain the math and algorithm behind your Pimple / Blemish Remover tool.**
   **A:** Implemented in `src/shared/spotHeal.ts`, each click stores normalized `(x, y, radius)` coordinates relative to the oriented image. Both the browser `<canvas>` tool and the full-res backend exporter sample pixels from two outer concentric rings (`1.38r` and `1.85r`), mix opposite-side clean skin tones with deterministic skin-grain jitter, and feather inward using `1 - (3t² - 2t³)` so repaired skin blends invisibly.

8. **Q: How do you handle Photoshop typography when the exact font is not installed on the server or phone?**
   **A:** When PSD text layers are untouched, `psdEngine.ts` saves their exact Photoshop raster (`txt-N.png`) and draws them pixel-identically. If the user edits text, EasyAlbum switches to live wrapped text (`drawTextOverlaysOnCanvas`) and also supports uploading custom `.ttf`/`.otf`/`.woff2` fonts registered into both browser CSS (`@font-face`) and `@napi-rs/canvas` (`GlobalFonts`).

9. **Q: How can a user remove an old client's name if a Market PSD flattened/rasterized the text into pixels?**
   **A:** EasyAlbum provides a **Cover Patch (`coverBgColor`)** overlay (`Replace Baked`) rendered above both `background.png` and `overlay.png`, complete with a canvas resize handle and an offscreen-canvas **Eyedropper (`Pick Bg`)** that samples exact background RGB hex values directly from the sheet.

10. **Q: Why does a `36×12` spread export as `10800×3600` px while an Instagram portrait Market PSD exports as `1080×1350` px?**
    **A:** `resolveExportDimensions()` in `exportEngine.ts` compares template and project aspect ratios (`>15%` difference triggers native `market-psd` `widthPx × heightPx` preservation) and `SheetCanvas.tsx` mirrors the exact rule (`useTemplateDims`), preventing portrait/square Market PSDs from being stretched into landscape spreads.

11. **Q: How does chunked file upload work in browser mode, and why is it needed?**
    **A:** Large 50–150 MB PSDs often fail single HTTP POST timeouts or proxy body limits. `uploadBrowserFileWithProgress()` (`src/renderer/api.ts`) slices files via `File.slice()` into 4 MB chunks with `uploadId`, `chunkIndex`, `totalChunks`, and up to 3 automatic retries per chunk; `localServer.ts` writes `.part.<index>` files and streams them sequentially into the destination file on the final chunk.

12. **Q: What security considerations are addressed in template & font file management?**
    **A:** Filenames are sanitized (`/[^a-zA-Z0-9._-]/g`), and `deleteTemplateById()`, `deleteCustomFont()`, and `/api/media` validate normalized `path.basename` / `path.resolve` prefixes (`startsWith(root + path.sep)`) to prevent directory traversal (`../`) deletion or leakage.

13. **Q: What makes the current Render free-tier deployment unsuitable for multi-user studio production, and what is your scaling roadmap?**
    **A:** Render's free tier uses ephemeral `/tmp` storage (data lost on restart), a 512 MB RAM ceiling, and no user authentication. Moving to production scale requires persistent S3/R2 object storage + database, user authentication/RBAC (disabling local OS/Photoshop shell endpoints in cloud mode), worker queues on ≥2 GB RAM containers, and ZIP project archive backup/restore.

14. **Q: How do Undo/Redo and Debounced Saving work in `App.tsx`?**
    **A:** `persistProject()` snapshots the previous `AlbumProject` onto a 30-entry `historyPast` stack grouped by a 500 ms timer (so continuous slider drags collapse into one Undo step), while disk writes debounce by 420 ms (`flushSave`) to keep dragging smooth at 60 FPS.

15. **Q: How does the Photoshop Live Bridge (`photoshopBridge.ts`) communicate with Adobe Photoshop?**
    **A:** On Windows, it generates dynamic ExtendScript (`.jsx`) scripts (`app.open`, `paste()`, `grouped = true` clipping mask, Gaussian surface blur) and invokes Photoshop via executable spawn or PowerShell/Win32 `SetWindowPos` for split-screen alignment.
