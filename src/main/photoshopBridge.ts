import { execFile, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { AlbumTemplate, SkinSmoothLevel } from '../shared/types';
import { getDataRoot, loadSettings } from './paths';

export interface PsBridgeResult {
  ok: boolean;
  message: string;
  jsxPath?: string;
  outputPsdPath?: string;
  outputJpegPath?: string;
}

function getBridgeScriptsDir(): string {
  const dir = path.join(getDataRoot(), 'ps-bridge');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function escapeJsxString(val: string): string {
  return val.replace(/\\/g, '/').replace(/"/g, '\\"');
}

/**
 * Executes a generated .jsx ExtendScript inside a live Adobe Photoshop instance on Windows.
 * Prefers Windows COM (Photoshop.Application.DoJavaScriptFile) so commands run immediately
 * in the already-open Photoshop window, and falls back to launching Photoshop.exe with the .jsx.
 */
export async function runJsxInPhotoshop(
  jsxContent: string,
  scriptName: string
): Promise<PsBridgeResult> {
  const scriptsDir = getBridgeScriptsDir();
  const jsxPath = path.join(scriptsDir, scriptName);
  fs.writeFileSync(jsxPath, jsxContent, 'utf-8');

  const settings = loadSettings();
  const psExe = settings.photoshopExePath;

  // Try Windows COM Automation first (runs directly in open Photoshop window without opening a duplicate process)
  const comResult = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
    const psScript = `
      try {
        $ps = [Runtime.InteropServices.Marshal]::GetActiveObject("Photoshop.Application")
      } catch {
        try {
          $ps = New-Object -ComObject Photoshop.Application
        } catch {
          Write-Output "NO_COM"
          exit 1
        }
      }
      $ps.Visible = $true
      $res = $ps.DoJavaScriptFile("${jsxPath.replace(/\\/g, '\\\\')}")
      Write-Output "OK:$res"
    `;
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      { timeout: 30000 },
      (err, stdout, stderr) => {
        if (err || stdout.includes('NO_COM')) {
          resolve({ ok: false, error: stderr || stdout || err?.message });
        } else {
          resolve({ ok: true });
        }
      }
    );
  });

  if (comResult.ok) {
    return {
      ok: true,
      message: 'Executed directly in live Adobe Photoshop.',
      jsxPath,
    };
  }

  // Fallback: launch Photoshop.exe directly with the .jsx file
  if (psExe && fs.existsSync(psExe)) {
    const child = spawn(psExe, [jsxPath], { detached: true, stdio: 'ignore' });
    child.unref();
    return {
      ok: true,
      message: 'Launched script in Adobe Photoshop.',
      jsxPath,
    };
  }

  return {
    ok: false,
    jsxPath,
    message:
      'Adobe Photoshop was not detected running on this PC. Script saved for manual execution (File > Scripts > Browse in Photoshop), or set Photoshop.exe in Settings.',
  };
}

/**
 * Positions Adobe Photoshop in the upper 58% of the primary monitor on Windows.
 */
export async function alignPhotoshopWindowTopHalf(
  topHeightPx: number,
  screenWidthPx: number,
  originX = 0,
  originY = 0
): Promise<{ ok: boolean; message: string }> {
  const psScript = `
    Add-Type @"
      using System;
      using System.Runtime.InteropServices;
      public class Win32PsAlign {
        [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
        [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);
      }
"@
    $procs = Get-Process -Name "Photoshop" -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 }
    if ($procs) {
      $hwnd = $procs[0].MainWindowHandle
      [Win32PsAlign]::ShowWindow($hwnd, 9) | Out-Null
      [Win32PsAlign]::MoveWindow($hwnd, ${Math.round(originX)}, ${Math.round(originY)}, ${Math.round(screenWidthPx)}, ${Math.round(topHeightPx)}, $true) | Out-Null
      Write-Output "ALIGNED"
    } else {
      Write-Output "NOT_RUNNING"
    }
  `;

  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      { timeout: 8000 },
      (err, stdout) => {
        if (!err && stdout.includes('ALIGNED')) {
          resolve({ ok: true, message: 'Photoshop aligned to upper half of screen.' });
        } else {
          resolve({
            ok: false,
            message: 'EasyAlbum docked to bottom half. Open Adobe Photoshop to align it on top.',
          });
        }
      }
    );
  });
}

/**
 * Generates an ExtendScript (.jsx) that opens the template PSD in Adobe Photoshop and places
 * each selected photo as an editable Smart Object clipped (`grouped = true`) to its frame layer!
 * Designer can then manually edit every layer, mask, graphic, text, and photo in Photoshop.
 */
export async function sendTemplateAndPhotosToPhotoshop(params: {
  template: AlbumTemplate;
  photoPaths: string[];
}): Promise<PsBridgeResult> {
  const { template, photoPaths } = params;
  const slotNames = template.slots.map((s) => escapeJsxString(s.name));
  const clippedDemoNames = template.slots.flatMap((s) =>
    (s.clippedLayerPaths || []).map(() => '')
  );
  void clippedDemoNames;

  const escapedPsd = escapeJsxString(template.psdFilePath);
  const escapedPhotos = photoPaths.map((p) => `"${escapeJsxString(p)}"`).join(', ');

  const jsx = `// EasyAlbum Studio -> Adobe Photoshop Live Sheet Builder
#target photoshop
app.displayDialogs = DialogModes.NO;
var origUnits = app.preferences.rulerUnits;
app.preferences.rulerUnits = Units.PIXELS;

function findLayerByName(container, targetName) {
  for (var i = 0; i < container.layers.length; i++) {
    var lyr = container.layers[i];
    if (lyr.name === targetName) return lyr;
    if (lyr.typename === "LayerSet") {
      var found = findLayerByName(lyr, targetName);
      if (found) return found;
    }
  }
  return null;
}

function removeOldClippedAbove(baseLayer) {
  var parent = baseLayer.parent;
  var siblings = parent.layers;
  var baseIdx = -1;
  for (var i = 0; i < siblings.length; i++) {
    if (siblings[i] === baseLayer) { baseIdx = i; break; }
  }
  if (baseIdx <= 0) return;
  for (var j = baseIdx - 1; j >= 0; j--) {
    var above = siblings[j];
    if (above.grouped) {
      above.remove();
    } else {
      break;
    }
  }
}

function placePhotoClippedToLayer(doc, baseLayer, photoFile) {
  removeOldClippedAbove(baseLayer);
  doc.activeLayer = baseLayer;
  var bounds = baseLayer.bounds;
  var fLeft = bounds[0].as("px");
  var fTop = bounds[1].as("px");
  var fRight = bounds[2].as("px");
  var fBottom = bounds[3].as("px");
  var fW = Math.max(1, fRight - fLeft);
  var fH = Math.max(1, fBottom - fTop);

  // Place photo as Smart Object via Place Embedded ActionDescriptor
  var idPlc = charIDToTypeID("Plc ");
  var desc = new ActionDescriptor();
  desc.putPath(charIDToTypeID("null"), photoFile);
  desc.putEnumerated(charIDToTypeID("FTcs"), charIDToTypeID("QCSt"), charIDToTypeID("Qcsa"));
  executeAction(idPlc, desc, DialogModes.NO);

  var placed = doc.activeLayer;
  placed.grouped = true; // Native Ctrl+Alt+G Clipping Mask!

  var pBounds = placed.bounds;
  var pW = Math.max(1, pBounds[2].as("px") - pBounds[0].as("px"));
  var pH = Math.max(1, pBounds[3].as("px") - pBounds[1].as("px"));
  var scalePct = Math.max((fW / pW) * 100, (fH / pH) * 100);
  placed.resize(scalePct, scalePct, AnchorPosition.MIDDLECENTER);

  var newBounds = placed.bounds;
  var curCx = (newBounds[0].as("px") + newBounds[2].as("px")) / 2;
  var curCy = (newBounds[1].as("px") + newBounds[3].as("px")) / 2;
  var targetCx = fLeft + fW / 2;
  var targetCy = fTop + fH / 2;
  placed.translate(targetCx - curCx, targetCy - curCy);
}

var psdFile = new File("${escapedPsd}");
if (psdFile.exists) {
  var doc = app.open(psdFile);
  var slotNames = [${slotNames.map((n) => `"${n}"`).join(', ')}];
  var photoPaths = [${escapedPhotos}];

  for (var s = 0; s < slotNames.length && s < photoPaths.length; s++) {
    var target = findLayerByName(doc, slotNames[s]);
    if (!target) {
      target = findLayerByName(doc, "Frame " + (s + 1));
    }
    var pFile = new File(photoPaths[s]);
    if (target && pFile.exists) {
      placePhotoClippedToLayer(doc, target, pFile);
    }
  }
}
app.preferences.rulerUnits = origUnits;
`;

  return runJsxInPhotoshop(jsx, 'open_template_with_photos.jsx');
}

/**
 * Places a single photo directly into the currently selected frame layer inside the active Photoshop document.
 */
export async function placePhotoIntoActivePhotoshopFrame(
  photoPath: string,
  slotNameHint?: string
): Promise<PsBridgeResult> {
  const escapedPhoto = escapeJsxString(photoPath);
  const escapedHint = escapeJsxString(slotNameHint || '');

  const jsx = `// EasyAlbum Studio -> Place Photo into Active Photoshop Frame
#target photoshop
app.displayDialogs = DialogModes.NO;
if (app.documents.length > 0) {
  var origUnits = app.preferences.rulerUnits;
  app.preferences.rulerUnits = Units.PIXELS;
  var doc = app.activeDocument;
  var target = doc.activeLayer;

  // If user is currently on a clipped photo layer, step down to its base frame layer
  if (target.grouped) {
    var parent = target.parent;
    var sibs = parent.layers;
    for (var i = 0; i < sibs.length; i++) {
      if (sibs[i] === target && i + 1 < sibs.length) {
        target = sibs[i + 1];
        break;
      }
    }
  }

  // Optional slot name hint if user clicked a frame button in EasyAlbum
  var hint = "${escapedHint}";
  if (hint.length > 0) {
    for (var k = 0; k < doc.layers.length; k++) {
      if (doc.layers[k].name === hint) { target = doc.layers[k]; break; }
    }
  }

  doc.activeLayer = target;
  var b = target.bounds;
  var fW = Math.max(1, b[2].as("px") - b[0].as("px"));
  var fH = Math.max(1, b[3].as("px") - b[1].as("px"));
  var fCx = (b[0].as("px") + b[2].as("px")) / 2;
  var fCy = (b[1].as("px") + b[3].as("px")) / 2;

  var idPlc = charIDToTypeID("Plc ");
  var desc = new ActionDescriptor();
  desc.putPath(charIDToTypeID("null"), new File("${escapedPhoto}"));
  desc.putEnumerated(charIDToTypeID("FTcs"), charIDToTypeID("QCSt"), charIDToTypeID("Qcsa"));
  executeAction(idPlc, desc, DialogModes.NO);

  var placed = doc.activeLayer;
  placed.grouped = true;
  var pb = placed.bounds;
  var pW = Math.max(1, pb[2].as("px") - pb[0].as("px"));
  var pH = Math.max(1, pb[3].as("px") - pb[1].as("px"));
  var scalePct = Math.max((fW / pW) * 100, (fH / pH) * 100);
  placed.resize(scalePct, scalePct, AnchorPosition.MIDDLECENTER);
  var nb = placed.bounds;
  placed.translate(fCx - (nb[0].as("px") + nb[2].as("px")) / 2, fCy - (nb[1].as("px") + nb[3].as("px")) / 2);

  app.preferences.rulerUnits = origUnits;
}
`;
  return runJsxInPhotoshop(jsx, 'place_single_photo.jsx');
}

/**
 * Runs Auto Color + Skin Smooth directly on the active layer inside Adobe Photoshop.
 */
export async function runAiCorrectionInPhotoshop(params: {
  skinSmooth: SkinSmoothLevel;
  autoColor: boolean;
}): Promise<PsBridgeResult> {
  const radius =
    params.skinSmooth === 'heavy' ? 14 : params.skinSmooth === 'medium' ? 9 : 5;
  const opacity =
    params.skinSmooth === 'heavy' ? 58 : params.skinSmooth === 'medium' ? 40 : 24;

  const jsx = `// EasyAlbum Studio -> AI Correction & Skin Smooth in Photoshop
#target photoshop
app.displayDialogs = DialogModes.NO;
if (app.documents.length > 0) {
  var doc = app.activeDocument;
  var lyr = doc.activeLayer;
  ${
    params.autoColor
      ? `try { lyr.autoLevels(); } catch(e) {}
         try { lyr.autoContrast(); } catch(e) {}`
      : ''
  }
  ${
    params.skinSmooth !== 'none'
      ? `
  var dup = lyr.duplicate();
  dup.name = lyr.name + " (Skin Smooth)";
  dup.grouped = lyr.grouped;
  doc.activeLayer = dup;
  try { dup.applyGaussianBlur(${radius}); } catch(e) {}
  dup.opacity = ${opacity};
  `
      : ''
  }
}
`;
  return runJsxInPhotoshop(jsx, 'ai_correction_ps.jsx');
}

/**
 * Saves the currently edited active Adobe Photoshop document as BOTH .PSD and print-ready .JPG.
 */
export async function saveActivePhotoshopDocumentAsJpegAndPsd(params: {
  outputDir: string;
  baseName: string;
  jpegQuality?: number;
}): Promise<PsBridgeResult> {
  const { outputDir, baseName, jpegQuality = 12 } = params;
  const psdDir = path.join(outputDir, 'PSD');
  const jpgDir = path.join(outputDir, 'JPEG');
  fs.mkdirSync(psdDir, { recursive: true });
  fs.mkdirSync(jpgDir, { recursive: true });

  const psdOut = path.join(psdDir, `${baseName}.psd`);
  const jpgOut = path.join(jpgDir, `${baseName}.jpg`);

  const jsx = `// EasyAlbum Studio -> Save Active Photoshop Sheet as PSD + JPEG
#target photoshop
app.displayDialogs = DialogModes.NO;
if (app.documents.length > 0) {
  var doc = app.activeDocument;

  var psdOpts = new PhotoshopSaveOptions();
  psdOpts.layers = true;
  psdOpts.embedColorProfile = true;
  psdOpts.maximizeCompatibility = true;
  doc.saveAs(new File("${escapeJsxString(psdOut)}"), psdOpts, true, Extension.LOWERCASE);

  var jpgOpts = new JPEGSaveOptions();
  jpgOpts.quality = ${Math.max(1, Math.min(12, jpegQuality))};
  jpgOpts.embedColorProfile = true;
  jpgOpts.formatOptions = FormatOptions.STANDARDBASELINE;
  doc.saveAs(new File("${escapeJsxString(jpgOut)}"), jpgOpts, true, Extension.LOWERCASE);
}
`;

  const res = await runJsxInPhotoshop(jsx, 'save_active_sheet.jsx');
  return {
    ...res,
    outputPsdPath: psdOut,
    outputJpegPath: jpgOut,
  };
}
