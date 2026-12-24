import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { createCanvas } from '@napi-rs/canvas';
import { readPsd, writePsdBuffer, Psd } from 'ag-psd';
import sharp from 'sharp';
import { autoGenerateSheets, createEmptyPlacements } from '../src/shared/autoFill';
import { computeIphoneAutoAdjustments } from '../src/shared/photoEnhance';
import { ALBUM_SIZE_PRESETS, DEFAULT_ADJUSTMENTS } from '../src/shared/presets';
import { applySpotHealsToImageData } from '../src/shared/spotHeal';
import { AlbumProject, AlbumTemplate } from '../src/shared/types';
import {
  PRESET_ACCESS_PASSWORD,
  createApprovedMember,
  loginWithCredentials,
  updateMemberStatus,
  verifySessionToken,
} from '../src/main/authStore';
import { registerAllCustomFonts } from '../src/main/fontEngine';
import { importPhotoFile } from '../src/main/photoEngine';
import {
  batchImportMarketPsdFolder,
  deleteTemplateById,
  ensureBuiltinTemplates,
  findAndRemoveDuplicatePsds,
  hideLayerAcrossMatchingPsds,
  importMarketPsdTemplate,
  initAgPsdCanvas,
  inspectExistingTemplatePsd,
  inspectMarketPsd,
  redetectTemplateSlotsInPlace,
  saveSheetAsTemplate,
  unpackTemplateDesignElements,
  updateTemplateMeta,
} from '../src/main/psdEngine';
import { batchExportSheets } from '../src/main/exportEngine';

async function main() {
  initAgPsdCanvas();
  const tmpDir = path.join(process.cwd(), '.test-artifacts');
  if (fs.existsSync(tmpDir)) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  fs.mkdirSync(tmpDir, { recursive: true });
  process.env.EASYALBUM_DATA_DIR = path.join(tmpDir, 'data');

  console.log('1) Generating & verifying built-in layered PSD templates...');
  const builtins = await ensureBuiltinTemplates();
  assert(builtins.length >= 10, `Expected >= 10 built-in templates, got ${builtins.length}`);
  assert(fs.existsSync(builtins[0].psdFilePath), 'Built-in template source.psd should exist');
  console.log(`   OK: ${builtins.length} built-in templates ready.`);

  console.log('2) Creating synthetic 12x36 market PSD with clipping-mask slots...');
  const mW = 3600;
  const mH = 1200;
  const bg = createCanvas(mW, mH);
  const bgCtx = bg.getContext('2d');
  bgCtx.fillStyle = '#2a1a1f';
  bgCtx.fillRect(0, 0, mW, mH);

  // Rounded-feel shape frame 1
  const f1 = createCanvas(1500, 960);
  const f1c = f1.getContext('2d');
  f1c.fillStyle = '#ffffff';
  f1c.fillRect(0, 0, 1500, 960);

  const demo1 = createCanvas(1500, 960);
  demo1.getContext('2d').fillStyle = '#999999';
  demo1.getContext('2d').fillRect(0, 0, 1500, 960);

  const f2 = createCanvas(1500, 960);
  f2.getContext('2d').fillStyle = '#ffffff';
  f2.getContext('2d').fillRect(0, 0, 1500, 960);

  const demo2 = createCanvas(1500, 960);
  demo2.getContext('2d').fillStyle = '#777777';
  demo2.getContext('2d').fillRect(0, 0, 1500, 960);

  const decor = createCanvas(mW, mH);
  const dCtx = decor.getContext('2d');
  dCtx.strokeStyle = '#d4af37';
  dCtx.lineWidth = 8;
  dCtx.strokeRect(40, 40, mW - 80, mH - 80);

  const glow = createCanvas(600, 600);
  const gCtx = glow.getContext('2d');
  gCtx.fillStyle = '#000000';
  gCtx.fillRect(0, 0, 600, 600);
  gCtx.fillStyle = '#ffd166';
  gCtx.beginPath();
  gCtx.arc(300, 300, 180, 0, Math.PI * 2);
  gCtx.fill();

  const glowMask = createCanvas(600, 600);
  const gmCtx = glowMask.getContext('2d');
  gmCtx.fillStyle = '#000000';
  gmCtx.fillRect(0, 0, 600, 600);
  gmCtx.fillStyle = '#ffffff';
  gmCtx.beginPath();
  gmCtx.arc(300, 300, 220, 0, Math.PI * 2);
  gmCtx.fill();

  const marketPsd: Psd = {
    width: mW,
    height: mH,
    channels: 3,
    bitsPerChannel: 8,
    imageResources: {
      resolutionInfo: {
        horizontalResolution: 300,
        horizontalResolutionUnit: 'PPI',
        widthUnit: 'Inches',
        verticalResolution: 300,
        verticalResolutionUnit: 'PPI',
        heightUnit: 'Inches',
      },
    },
    children: [
      { name: 'BG', left: 0, top: 0, canvas: bg as unknown as HTMLCanvasElement },
      { name: 'Frame 1', left: 150, top: 120, canvas: f1 as unknown as HTMLCanvasElement },
      { name: 'Demo Photo 1', left: 150, top: 120, clipping: true, canvas: demo1 as unknown as HTMLCanvasElement },
      { name: 'Frame 2', left: 1950, top: 120, canvas: f2 as unknown as HTMLCanvasElement },
      { name: 'Demo Photo 2', left: 1950, top: 120, clipping: true, canvas: demo2 as unknown as HTMLCanvasElement },
      {
        name: 'Warm Bokeh Glow',
        left: 1500,
        top: 300,
        blendMode: 'screen',
        canvas: glow as unknown as HTMLCanvasElement,
        mask: { left: 1500, top: 300, right: 2100, bottom: 900, canvas: glowMask as unknown as HTMLCanvasElement },
      },
      { name: 'Gold Frame Overlay', left: 0, top: 0, canvas: decor as unknown as HTMLCanvasElement },
      {
        name: 'Shubh Vivah Title',
        left: 1400,
        top: 60,
        right: 2200,
        bottom: 140,
        text: { text: 'Shubh Vivah', style: { fontSize: 64, fillColor: { r: 245, g: 225, b: 164 } } },
      },
    ],
  };

  const marketPsdFolder = path.join(tmpDir, 'psd_pack', '005 HALDI');
  fs.mkdirSync(marketPsdFolder, { recursive: true });
  const marketPsdPath = path.join(marketPsdFolder, 'market_wedding_12x36.psd');
  fs.writeFileSync(marketPsdPath, writePsdBuffer(marketPsd));

  console.log('3) Inspecting market PSD & batch-scanning Market PSD folder...');
  const inspection = await inspectMarketPsd(marketPsdPath);
  assert.strictEqual(
    inspection.detectedSlotLayerIds.length,
    2,
    `Expected 2 auto-detected clipping slots, got ${inspection.detectedSlotLayerIds.length}`
  );
  const batchRes = await batchImportMarketPsdFolder(path.join(tmpDir, 'psd_pack'), 'Wedding');
  assert.strictEqual(batchRes.imported.length, 1, 'Batch folder import should import 1 PSD');
  assert.strictEqual(batchRes.imported[0].occasion, 'Haldi', 'Should infer Haldi from 005 HALDI folder');
  assert.strictEqual(batchRes.imported[0].categoryLabel, '005 HALDI');
  const importedMarketTpl = batchRes.imported[0];
  assert.strictEqual(importedMarketTpl.slots.length, 2);
  assert(
    importedMarketTpl.backgroundLayerPath && fs.existsSync(importedMarketTpl.backgroundLayerPath),
    'Market PSD backgroundLayerPath should exist'
  );
  assert(
    importedMarketTpl.overlayLayerPath && fs.existsSync(importedMarketTpl.overlayLayerPath),
    'Market PSD overlayLayerPath (with screen glow & mask) should exist'
  );
  assert(
    importedMarketTpl.previewPath && fs.existsSync(importedMarketTpl.previewPath),
    'Market PSD preview.png should exist'
  );
  assert(
    importedMarketTpl.textLayers && importedMarketTpl.textLayers.length === 1 && importedMarketTpl.textLayers[0].text === 'Shubh Vivah',
    'Market PSD editable text layer should be extracted'
  );
  const renamedTpl = updateTemplateMeta({
    templateId: importedMarketTpl.id,
    name: 'Royal Haldi Rename',
    categoryLabel: 'INSTAGRAM POST',
  });
  assert.strictEqual(renamedTpl?.name, 'Royal Haldi Rename');
  assert.strictEqual(renamedTpl?.categoryLabel, 'INSTAGRAM POST');
  // Verify portrait Instagram PSD (1080x1350) detects as portrait 4x5-ig preset instead of 12x36 landscape
  const igC = createCanvas(1080, 1350);
  igC.getContext('2d').fillRect(0, 0, 1080, 1350);
  const igFrame = createCanvas(900, 1100);
  igFrame.getContext('2d').fillRect(0, 0, 900, 1100);
  const igPsdPath = path.join(tmpDir, 'insta_portrait.psd');
  fs.writeFileSync(
    igPsdPath,
    writePsdBuffer({
      width: 1080,
      height: 1350,
      channels: 3,
      bitsPerChannel: 8,
      children: [
        { name: 'BG', left: 0, top: 0, canvas: igC as unknown as HTMLCanvasElement },
        { name: 'Insta Frame', left: 90, top: 125, canvas: igFrame as unknown as HTMLCanvasElement },
        { name: 'Sample', left: 90, top: 125, clipping: true, canvas: igFrame as unknown as HTMLCanvasElement },
      ],
    })
  );
  const igInfo = await inspectMarketPsd(igPsdPath);
  assert.strictEqual(igInfo.suggestedSizePresetId, '4x5-ig', 'Portrait 1080x1350 PSD must match 4x5-ig portrait preset');
  console.log('   OK: Batch Market PSD folder imported with 005 HALDI category, screen+mask overlay, extracted PSD text, portrait detection & 2 clipping-mask slots.');

  console.log('4) Generating sample wedding photos & running Auto-Design...');
  const photos = [];
  const colors = ['#b45309', '#be185d', '#047857', '#1d4ed8', '#7c2d12'];
  for (let i = 0; i < colors.length; i++) {
    const isPortrait = i % 2 === 1;
    const pw = isPortrait ? 1200 : 1800;
    const ph = isPortrait ? 1800 : 1200;
    const pc = createCanvas(pw, ph);
    const pctx = pc.getContext('2d');
    pctx.fillStyle = colors[i];
    pctx.fillRect(0, 0, pw, ph);
    pctx.fillStyle = '#ffffff';
    pctx.font = 'bold 90px sans-serif';
    pctx.fillText(`WEDDING ${i + 1}`, 100, 200);
    const jpgPath = path.join(tmpDir, `photo_${i + 1}.jpg`);
    await sharp(pc.toBuffer('image/png')).jpeg({ quality: 92 }).toFile(jpgPath);
    const item = await importPhotoFile(jpgPath, 'Wedding');
    assert(item, 'Photo import should succeed');
    photos.push(item!);
  }

  // Verify EXIF Orientation 6/8 portrait photos report post-rotation width/height & portrait orientation
  const exifPortraitCanvas = createCanvas(1600, 1000);
  exifPortraitCanvas.getContext('2d').fillStyle = '#0ea5e9';
  exifPortraitCanvas.getContext('2d').fillRect(0, 0, 1600, 1000);
  const exifJpgPath = path.join(tmpDir, 'exif_rotated_portrait.jpg');
  await sharp(exifPortraitCanvas.toBuffer('image/png'))
    .jpeg({ quality: 90 })
    .withMetadata({ orientation: 6 })
    .toFile(exifJpgPath);
  const exifItem = await importPhotoFile(exifJpgPath, 'Wedding');
  assert(exifItem, 'EXIF rotated photo import should succeed');
  assert.strictEqual(exifItem!.width, 1000, 'EXIF rotated width must be post-rotation (1000)');
  assert.strictEqual(exifItem!.height, 1600, 'EXIF rotated height must be post-rotation (1600)');
  assert.strictEqual(exifItem!.orientation, 'portrait', 'EXIF rotated photo must detect as portrait');
  const exifPreviewMeta = await sharp(exifItem!.previewPath!).metadata();
  assert(
    (exifPreviewMeta.width || 0) < (exifPreviewMeta.height || 0),
    'EXIF rotated preview image must be physically portrait'
  );

  const sheets = autoGenerateSheets({
    photos,
    templates: [importedMarketTpl, builtins[0]],
    occasion: 'Wedding',
    startingSheetNumber: 1,
  });
  assert(sheets.length >= 2, `Expected >= 2 auto-generated sheets, got ${sheets.length}`);
  // Test Skin Smooth + AI Auto Color + Camera Raw grading + Frame Graphics + Bg Tint on first sheet
  const firstSlotKey = Object.keys(sheets[0].placements)[0];
  sheets[0].placements[firstSlotKey].adjustments.skinSmooth = 'medium';
  sheets[0].placements[firstSlotKey].adjustments.autoColor = true;
  sheets[0].placements[firstSlotKey].adjustments.preset = 'cinematic-gold';
  sheets[0].placements[firstSlotKey].adjustments.highlights = 15;
  sheets[0].placements[firstSlotKey].adjustments.shadows = 20;
  sheets[0].placements[firstSlotKey].adjustments.vibrance = 18;
  sheets[0].placements[firstSlotKey].adjustments.vignette = 25;
  sheets[0].placements[firstSlotKey].borderWidth = 8;
  sheets[0].placements[firstSlotKey].borderColor = '#f5e1a4';
  sheets[0].placements[firstSlotKey].cornerRadius = 40;
  sheets[0].placements[firstSlotKey].shadowBlur = 18;
  sheets[0].customBgColor = '#2a1810';
  sheets[0].customBgOpacity = 0.25;
  sheets[0].sheetGrade = {
    contrast: 15,
    brightness: 5,
    saturation: 8,
    warmth: 10,
    gradientEnabled: true,
    gradientColorA: '#fbbf24',
    gradientColorB: '#78350f',
    gradientAngle: 135,
    gradientOpacity: 0.22,
    gradientBlend: 'soft-light',
  };
  // Verify editing extracted PSD text + adding a cover patch overlay updates PSD & JPEG exports
  const marketIdx = sheets.findIndex((s) => s.templateId === importedMarketTpl.id);
  assert(marketIdx >= 0, 'At least one auto-generated sheet must use imported Market PSD');
  const marketSheet = sheets[marketIdx];
  assert(marketSheet.textOverlays.length >= 1, 'Market PSD sheet should inherit textOverlays');
  marketSheet.textOverlays[0].text = 'Aarav & Meera\n24 Dec 2026';
  marketSheet.textOverlays[0].edited = true;
  marketSheet.textOverlays.push({
    id: 'txt-cover-1',
    text: 'New Couple Date',
    x: 0.5,
    y: 0.85,
    boxWidth: 0.25,
    boxHeight: 0.08,
    fontSize: 42,
    fontFamily: 'Georgia',
    color: '#18181b',
    align: 'center',
    bold: true,
    italic: false,
    coverBgColor: '#ffffff',
    edited: true,
  });
  console.log(`   OK: Auto-generated ${sheets.length} album sheets (with Pro Photo, Sheet Gradient, Editable PSD Text & Cover Patch).`);

  console.log('5) Exporting sheets to 300 DPI JPEG & Photoshop-aligned layered PSD...');
  const project: AlbumProject = {
    id: 'test-proj',
    name: 'Test Wedding Album',
    clientName: 'Test Couple',
    occasion: 'Wedding',
    sizePreset: ALBUM_SIZE_PRESETS[0], // 12x36 @ 300 DPI
    photos,
    sheets,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const outDir = path.join(tmpDir, 'exports');
  const tMap = new Map<string, AlbumTemplate>([
    [importedMarketTpl.id, importedMarketTpl],
    ...builtins.map((b) => [b.id, b] as const),
  ]);

  const results = await batchExportSheets(
    {
      project,
      sheetIds: sheets.map((s) => s.id),
      outputDir: outDir,
      exportJpeg: true,
      exportPsd: true,
      jpegQuality: 95,
      exportDpi: 150, // verify scalable DPI -> 5400x1800 for 12x36 @ 150 DPI (fast test!)
      generatePhotoshopJsx: true,
      exportProofPdf: true,
      createZipBundle: true,
    },
    tMap
  );

  assert.strictEqual(results.length, sheets.length);
  for (let idx = 0; idx < results.length; idx++) {
    const r = results[idx];
    assert(r.jpegPath && fs.existsSync(r.jpegPath), 'JPEG export file missing');
    assert(r.psdPath && fs.existsSync(r.psdPath), 'PSD export file missing');

    const jpgMeta = await sharp(r.jpegPath).metadata();
    assert.strictEqual(jpgMeta.width, 5400);
    assert.strictEqual(jpgMeta.height, 1800);
    assert.strictEqual(jpgMeta.density, 150);

    const parsedExportedPsd = readPsd(fs.readFileSync(r.psdPath), {
      skipCompositeImageData: true,
      skipLayerImageData: true,
    });
    assert.strictEqual(parsedExportedPsd.width, 5400);
    assert.strictEqual(parsedExportedPsd.height, 1800);
    assert.strictEqual(
      parsedExportedPsd.imageResources?.resolutionInfo?.horizontalResolution,
      150
    );
    const hasClippedUserPhoto = (parsedExportedPsd.children || []).some(
      (l) => l.clipping === true && (l.name || '').includes('photo_')
    );
    assert(hasClippedUserPhoto, 'Exported PSD must contain clipping: true user photo layer');
    if (idx === 0) {
      const names = (parsedExportedPsd.children || []).map((l) => l.name);
      assert(names.includes('Custom Background Tint'), 'PSD must include Custom Background Tint');
      assert(names.includes('Custom Frame Borders'), 'PSD must include Custom Frame Borders');
    }
    if (idx === marketIdx) {
      const names = (parsedExportedPsd.children || []).map((l) => l.name);
      assert(names.includes('Custom Sheet Titles'), 'PSD must include Custom Sheet Titles for edited PSD text');
      const origTitleLayer = (parsedExportedPsd.children || []).find((l) => l.name === 'Shubh Vivah Title');
      assert(origTitleLayer?.hidden === true, 'Edited original PSD text layer must be hidden in exported PSD');
    }
  }
  assert(results[0].jsxPath && fs.existsSync(results[0].jsxPath), 'JSX script missing');
  assert(results[0].proofPdfPath && fs.existsSync(results[0].proofPdfPath), 'Proof PDF missing');
  assert(
    fs.readFileSync(results[0].proofPdfPath).subarray(0, 8).toString('ascii').startsWith('%PDF-1.4'),
    'Invalid PDF header'
  );
  assert(results[0].zipPath && fs.existsSync(results[0].zipPath), 'ZIP bundle missing');
  assert.strictEqual(fs.readFileSync(results[0].zipPath).subarray(0, 2).toString('ascii'), 'PK');

  console.log('6) Saving customized sheet as reusable template...');
  const customTpl = await saveSheetAsTemplate({
    sheet: sheets[0],
    baseTemplate: importedMarketTpl,
    name: 'Saved Gold Custom Template',
    occasion: 'Wedding',
    sizePresetId: '12x36',
  });
  assert(fs.existsSync(customTpl.psdFilePath), 'Saved template source.psd missing');
  assert.strictEqual(customTpl.slots.length, importedMarketTpl.slots.length);
  assert.strictEqual(customTpl.defaultSheetGrade?.gradientEnabled, true, 'Saved template must preserve sheet gradient');
  assert.strictEqual(
    customTpl.defaultSlotStyles?.[firstSlotKey]?.adjustments?.preset,
    'cinematic-gold',
    'Saved template must preserve photo edits/preset'
  );
  const reusedPlacements = createEmptyPlacements(customTpl);
  assert.strictEqual(reusedPlacements[firstSlotKey].adjustments.preset, 'cinematic-gold');
  assert.strictEqual(reusedPlacements[firstSlotKey].borderWidth, 8);
  const savedCustomPsd = readPsd(fs.readFileSync(customTpl.psdFilePath), {
    skipCompositeImageData: true,
    skipLayerImageData: true,
  });
  assert(
    (savedCustomPsd.children || []).some((c) => c.name === 'Sheet Gradient Color Overlay'),
    'Saved template PSD must retain Sheet Gradient Color Overlay'
  );
  console.log('   OK: Saved sheet as reusable template.');

  console.log('7) Verifying Pimple Spot Heal, Batch Deduplication, Safe Delete & Font Registry...');
  const skinCanvas = createCanvas(100, 100);
  const sctx = skinCanvas.getContext('2d');
  sctx.fillStyle = '#e0ac8b';
  sctx.fillRect(0, 0, 100, 100);
  sctx.fillStyle = '#7f1d1d'; // dark red blemish in center
  sctx.fillRect(46, 46, 8, 8);
  const skinData = sctx.getImageData(0, 0, 100, 100);
  applySpotHealsToImageData(skinData.data, 100, 100, [{ x: 0.5, y: 0.5, radius: 0.08 }]);
  const centerIdx = (50 * 100 + 50) * 4;
  assert(
    skinData.data[centerIdx] > 190 && skinData.data[centerIdx + 1] > 140,
    `Expected center pimple pixel to heal toward warm skin tone, got rgb(${skinData.data[centerIdx]},${skinData.data[centerIdx + 1]},${skinData.data[centerIdx + 2]})`
  );

  let progressEvents = 0;
  const dupRes = await batchImportMarketPsdFolder(path.join(tmpDir, 'psd_pack'), 'Wedding', () => {
    progressEvents++;
  });
  assert(progressEvents >= 1, 'Batch PSD scan must report progress');
  assert.strictEqual(dupRes.imported.length, 0, 'Re-scanning identical PSD folder should skip duplicates');
  assert.strictEqual(deleteTemplateById('../escape'), false, 'Path traversal delete must be rejected');
  assert.strictEqual(deleteTemplateById(customTpl.id), true, 'Valid custom template deletion must succeed');
  const installedFonts = registerAllCustomFonts();
  assert(Array.isArray(installedFonts), 'Custom font registry should return array');
  console.log('   OK: Spot Heal, Batch Deduplication, Safe Delete & Font Registry verified.');

  console.log('8) Verifying Pre-Set Online Password Auth & Instant Session Revocation...');
  const wrongTry = loginWithCredentials('', 'wrong-pass-123');
  assert.strictEqual(wrongTry.ok, false, 'Wrong password must be rejected');
  const presetTry = loginWithCredentials('', PRESET_ACCESS_PASSWORD);
  assert(presetTry.ok && presetTry.token, 'Pre-set master password login should succeed automatically');
  assert.strictEqual(verifySessionToken(presetTry.token)?.role, 'admin');

  const addedUser = createApprovedMember({ name: 'Client Ravi', password: 'ravi1234', note: 'Wedding' });
  assert(addedUser.ok && addedUser.user, 'Owner pre-approved user creation should succeed');
  const approvedTry = loginWithCredentials('Client Ravi', 'ravi1234');
  assert(approvedTry.ok && approvedTry.token, 'Pre-approved user must be able to log in');
  assert.strictEqual(verifySessionToken(approvedTry.token)?.role, 'member');
  updateMemberStatus(addedUser.user!.id, 'revoked');
  assert.strictEqual(
    verifySessionToken(approvedTry.token),
    null,
    'Revoking user must immediately invalidate existing session cookie'
  );
  console.log('   OK: Pre-Set Password Auth & Instant Revocation verified.');

  console.log('9) Verifying Hybrid Overlapping Market PSD Detection (clipped + masked couple + masked group + Re-Scan)...');
  const hW = 1800;
  const hH = 600;
  const hComp = createCanvas(hW, hH);
  hComp.getContext('2d').fillStyle = '#241824';
  hComp.getContext('2d').fillRect(0, 0, hW, hH);

  const hBg = createCanvas(hW, hH);
  hBg.getContext('2d').fillStyle = '#241824';
  hBg.getContext('2d').fillRect(0, 0, hW, hH);

  const heart1Base = createCanvas(360, 360);
  heart1Base.getContext('2d').fillStyle = '#ffffff';
  heart1Base.getContext('2d').fillRect(0, 0, 360, 360);
  const heart1Demo = createCanvas(360, 360);
  heart1Demo.getContext('2d').fillStyle = '#60a5fa';
  heart1Demo.getContext('2d').fillRect(0, 0, 360, 360);

  const heart2Base = createCanvas(360, 360);
  heart2Base.getContext('2d').fillStyle = '#ffffff';
  heart2Base.getContext('2d').fillRect(0, 0, 360, 360);
  const heart2Demo = createCanvas(360, 360);
  heart2Demo.getContext('2d').fillStyle = '#f472b6';
  heart2Demo.getContext('2d').fillRect(0, 0, 360, 360);

  // Masked Group photo slot (no clipping: true)
  const brideChild = createCanvas(360, 500);
  brideChild.getContext('2d').fillStyle = '#e11d48';
  brideChild.getContext('2d').fillRect(0, 0, 360, 500);
  const brideGroupMask = createCanvas(360, 500);
  const bmg = brideGroupMask.getContext('2d');
  bmg.fillStyle = '#ffffff';
  bmg.beginPath();
  bmg.arc(180, 250, 160, 0, Math.PI * 2);
  bmg.fill();

  // Unclipped Masked Couple hero portrait on right half (overlapping decor & accent)
  const couplePhoto = createCanvas(780, 560);
  couplePhoto.getContext('2d').fillStyle = '#f59e0b';
  couplePhoto.getContext('2d').fillRect(0, 0, 780, 560);
  const coupleMask = createCanvas(780, 560);
  coupleMask.getContext('2d').fillStyle = '#ffffff';
  coupleMask.getContext('2d').fillRect(20, 10, 740, 540);

  // Overlapping non-slot graphic layers (cyan accent block + bokeh + top floral)
  const accentRect = createCanvas(160, 220);
  accentRect.getContext('2d').fillStyle = '#06b6d4';
  accentRect.getContext('2d').fillRect(0, 0, 160, 220);

  const bokehOverlay = createCanvas(500, 400);
  bokehOverlay.getContext('2d').fillStyle = 'rgba(255, 220, 130, 0.35)';
  bokehOverlay.getContext('2d').fillRect(0, 0, 500, 400);

  const hybridPsd: Psd = {
    width: hW,
    height: hH,
    channels: 3,
    bitsPerChannel: 8,
    colorMode: 3,
    canvas: hComp as unknown as HTMLCanvasElement,
    children: [
      { name: 'Background', left: 0, top: 0, right: hW, bottom: hH, canvas: hBg as unknown as HTMLCanvasElement },
      { name: 'Heart 1', left: 80, top: 80, right: 440, bottom: 440, canvas: heart1Base as unknown as HTMLCanvasElement },
      { name: 'Sample 1', left: 80, top: 80, right: 440, bottom: 440, clipping: true, canvas: heart1Demo as unknown as HTMLCanvasElement },
      { name: 'Heart 2', left: 240, top: 180, right: 600, bottom: 540, canvas: heart2Base as unknown as HTMLCanvasElement },
      { name: 'Sample 2', left: 240, top: 180, right: 600, bottom: 540, clipping: true, canvas: heart2Demo as unknown as HTMLCanvasElement },
      {
        name: 'Bride Cutout Group',
        mask: { left: 540, top: 40, right: 900, bottom: 540, defaultColor: 0, canvas: brideGroupMask as unknown as HTMLCanvasElement },
        children: [
          { name: 'DSC_8842', left: 540, top: 40, right: 900, bottom: 540, canvas: brideChild as unknown as HTMLCanvasElement },
        ],
      },
      {
        name: 'Layer 12',
        left: 940,
        top: 20,
        right: 1720,
        bottom: 580,
        canvas: couplePhoto as unknown as HTMLCanvasElement,
        mask: { left: 940, top: 20, right: 1720, bottom: 580, defaultColor: 0, canvas: coupleMask as unknown as HTMLCanvasElement },
      },
      {
        name: 'Accent Block',
        left: 900,
        top: 120,
        right: 1060,
        bottom: 340,
        vectorFill: { type: 'color', color: { r: 6, g: 182, b: 212 } },
        canvas: accentRect as unknown as HTMLCanvasElement,
      },
      {
        name: 'Bokeh Glow',
        left: 980,
        top: 50,
        right: 1480,
        bottom: 450,
        blendMode: 'screen',
        canvas: bokehOverlay as unknown as HTMLCanvasElement,
      },
      {
        name: '1 Days to go',
        left: 840,
        top: 40,
        right: 1120,
        bottom: 120,
        text: { text: '1 Days to go' },
      },
    ],
  };

  const hybridPsdPath = path.join(tmpDir, 'hybrid_12x36.psd');
  fs.writeFileSync(hybridPsdPath, Buffer.from(writePsdBuffer(hybridPsd)));

  const hybridInspection = await inspectMarketPsd(hybridPsdPath);
  const autoHybridNames = hybridInspection.layers
    .filter((l) => l.autoDetectedSlot)
    .map((l) => l.name);
  assert(autoHybridNames.includes('Heart 1'), `Missing Heart 1 in ${autoHybridNames.join(', ')}`);
  assert(autoHybridNames.includes('Heart 2'), `Missing Heart 2 in ${autoHybridNames.join(', ')}`);
  assert(autoHybridNames.includes('Bride Cutout Group'), `Missing Bride Cutout Group in ${autoHybridNames.join(', ')}`);
  assert(autoHybridNames.includes('Layer 12'), `Missing unclipped masked Couple layer (Layer 12) in ${autoHybridNames.join(', ')}`);
  assert(!autoHybridNames.includes('Background'), 'Must NOT detect Background as slot');
  assert(!autoHybridNames.includes('Accent Block'), 'Must NOT detect solid vectorFill Accent Block as slot');
  assert(!autoHybridNames.includes('Bokeh Glow'), 'Must NOT detect screen Bokeh Glow overlay as slot');
  assert(!autoHybridNames.includes('1 Days to go'), 'Must NOT detect Text layer as slot');

  // Import with only 2 slots initially (simulating older buggy import), then test redetectTemplateSlotsInPlace
  const partialImported = await importMarketPsdTemplate({
    sourcePsdPath: hybridPsdPath,
    name: 'Template 3',
    occasion: 'Wedding',
    sizePresetId: '12x36',
    selectedSlotLayerIds: hybridInspection.layers
      .filter((l) => l.name === 'Heart 1' || l.name === 'Heart 2')
      .map((l) => l.id),
  });
  assert.strictEqual(partialImported.slots.length, 2);

  const rescanned = await redetectTemplateSlotsInPlace(partialImported.id);
  assert(rescanned !== null, 'redetectTemplateSlotsInPlace should return updated template');
  assert.strictEqual(
    rescanned!.slots.length,
    4,
    `Expected Re-Scan to find all 4 hybrid slots, got ${rescanned!.slots.length}: ${rescanned!.slots.map((s) => s.name).join(', ')}`
  );
  const groupMaskFile = rescanned!.slots.find((s) => s.name === 'Bride Cutout Group')?.maskFile;
  assert(groupMaskFile && fs.existsSync(path.join(path.dirname(rescanned!.psdFilePath), groupMaskFile)), 'Group slot must generate mask-slot PNG');
  console.log('   OK: Hybrid Overlapping Market PSD Detection & Re-Scan verified (4/4 slots detected).');

  console.log('10) Verifying Full-Canvas Masked Couple Bounds Shrinking & Baked Photo Cover Frame...');
  const fcW = 1800;
  const fcH = 600;
  const fcComp = createCanvas(fcW, fcH);
  fcComp.getContext('2d').fillStyle = '#09090b';
  fcComp.getContext('2d').fillRect(0, 0, fcW, fcH);
  const fcBg = createCanvas(fcW, fcH);
  fcBg.getContext('2d').fillStyle = '#09090b';
  fcBg.getContext('2d').fillRect(0, 0, fcW, fcH);

  // Designer placed full-canvas couple photo (0..1800) with black mask on left half (0..820)
  // and named it "BG Couple" — previously failed BOTH visAreaRatio & nonSlotName checks!
  const fcCouple = createCanvas(fcW, fcH);
  fcCouple.getContext('2d').fillStyle = '#fb923c';
  fcCouple.getContext('2d').fillRect(0, 0, fcW, fcH);
  const fcMask = createCanvas(fcW, fcH);
  const fmCtx = fcMask.getContext('2d');
  fmCtx.fillStyle = '#000000';
  fmCtx.fillRect(0, 0, fcW, fcH);
  fmCtx.fillStyle = '#ffffff';
  fmCtx.fillRect(820, 0, fcW - 820, fcH);

  const fcPsd: Psd = {
    width: fcW,
    height: fcH,
    channels: 3,
    bitsPerChannel: 8,
    colorMode: 3,
    canvas: fcComp as unknown as HTMLCanvasElement,
    children: [
      { name: 'Background', left: 0, top: 0, right: fcW, bottom: fcH, canvas: fcBg as unknown as HTMLCanvasElement },
      { name: 'Frame 1', left: 80, top: 100, right: 380, bottom: 480, canvas: heart1Base as unknown as HTMLCanvasElement },
      { name: 'Demo 1', left: 80, top: 100, right: 380, bottom: 480, clipping: true, canvas: heart1Demo as unknown as HTMLCanvasElement },
      {
        name: 'BG Couple',
        left: 0,
        top: 0,
        right: fcW,
        bottom: fcH,
        canvas: fcCouple as unknown as HTMLCanvasElement,
        mask: { left: 0, top: 0, right: fcW, bottom: fcH, defaultColor: 0, canvas: fcMask as unknown as HTMLCanvasElement },
      },
    ],
  };

  const fcPsdPath = path.join(tmpDir, 'full_canvas_masked_couple.psd');
  fs.writeFileSync(fcPsdPath, Buffer.from(writePsdBuffer(fcPsd)));
  const fcInspection = await inspectMarketPsd(fcPsdPath);
  const bgCoupleLayer = fcInspection.layers.find((l) => l.name === 'BG Couple');
  assert(bgCoupleLayer, 'BG Couple layer must exist in inspection');
  assert(
    bgCoupleLayer!.autoDetectedSlot === true,
    'Full-canvas masked BG Couple must be autoDetectedSlot=true'
  );
  assert(
    bgCoupleLayer!.left >= 800 && bgCoupleLayer!.width <= 1020,
    `Expected tight mask bounds around right half (>=800, <=1020px), got left=${bgCoupleLayer!.left}, width=${bgCoupleLayer!.width}`
  );

  // Test inspectExistingTemplatePsd + custom feathered cover frame for baked photos
  const customUpdated = await redetectTemplateSlotsInPlace(
    partialImported.id,
    rescanned!.slots.map((s) => `L-${s.layerPath.join('.')}`),
    [{ name: 'Right Baked Couple', x: 800, y: 0, width: 1000, height: 600, featherPct: 16 }]
  );
  assert(customUpdated !== null && customUpdated.slots.length === 5, 'Should include 4 PSD slots + 1 custom cover frame');
  const existingInsp = await inspectExistingTemplatePsd(partialImported.id);
  assert(existingInsp !== null);
  assert.strictEqual(existingInsp!.currentlyActiveLayerIds?.length, 4);
  assert.strictEqual(existingInsp!.existingCustomRects?.length, 1);
  console.log('   OK: Tight mask bounds shrinking & baked-photo Cover Frame verified.');

  console.log('11) Verifying Brush-Masked Photographic Portrait Detection (Template 5 style)...');
  // Create a synthetic 1800x600 sheet where:
  // - Frame 1 on left (clipping: true)
  // - Solid blue brush splash in middle (low color variance -> must NOT become a slot)
  // - Rich photographic Bride portrait on right (literally named "Yellow Brush Overlay", lighten blend, overlapping edge)
  const t5W = 1800;
  const t5H = 600;
  const t5Comp = createCanvas(t5W, t5H);
  t5Comp.getContext('2d').fillStyle = '#09090b';
  t5Comp.getContext('2d').fillRect(0, 0, t5W, t5H);
  const t5Bg = createCanvas(t5W, t5H);
  t5Bg.getContext('2d').fillStyle = '#09090b';
  t5Bg.getContext('2d').fillRect(0, 0, t5W, t5H);

  const solidBlueSplash = createCanvas(500, 500);
  solidBlueSplash.getContext('2d').fillStyle = '#0f3a60';
  solidBlueSplash.getContext('2d').fillRect(0, 0, 500, 500);

  // Rich multi-tone portrait pixels spanning x=600..1760 (overlapping Frame 1 area slightly)
  const richBride = createCanvas(1160, 580);
  const rbCtx = richBride.getContext('2d');
  for (let y = 0; y < 580; y += 20) {
    for (let x = 0; x < 1160; x += 20) {
      const r = 60 + ((x * 3 + y) % 190);
      const g = 30 + ((x + y * 5) % 180);
      const b = 20 + ((x * 7 + y * 2) % 210);
      rbCtx.fillStyle = `rgb(${r},${g},${b})`;
      rbCtx.fillRect(x, y, 20, 20);
    }
  }

  const t5Psd: Psd = {
    width: t5W,
    height: t5H,
    channels: 3,
    bitsPerChannel: 8,
    colorMode: 3,
    canvas: t5Comp as unknown as HTMLCanvasElement,
    children: [
      { name: 'Background', left: 0, top: 0, right: t5W, bottom: t5H, canvas: t5Bg as unknown as HTMLCanvasElement },
      {
        name: 'Yellow Brush Overlay',
        left: 600,
        top: 10,
        right: 1760,
        bottom: 590,
        blendMode: 'normal',
        canvas: richBride as unknown as HTMLCanvasElement,
      },
      { name: 'Blue Brush Left', left: 60, top: 40, right: 860, bottom: 560, canvas: heart1Base as unknown as HTMLCanvasElement },
      { name: 'Groom Demo', left: 60, top: 40, right: 860, bottom: 560, clipping: true, canvas: heart1Demo as unknown as HTMLCanvasElement },
      { name: 'Center Blue Splash', left: 620, top: 50, right: 1120, bottom: 550, canvas: solidBlueSplash as unknown as HTMLCanvasElement },
    ],
  };

  const t5PsdPath = path.join(tmpDir, 'template_5_brush_photo.psd');
  fs.writeFileSync(t5PsdPath, Buffer.from(writePsdBuffer(t5Psd)));
  const t5Inspection = await inspectMarketPsd(t5PsdPath);
  const t5AutoNames = t5Inspection.layers.filter((l) => l.autoDetectedSlot).map((l) => l.name);
  assert(t5AutoNames.includes('Blue Brush Left'), `Missing Blue Brush Left in ${t5AutoNames.join(', ')}`);
  assert(
    t5AutoNames.includes('Yellow Brush Overlay'),
    `Missing photographic right portrait ("Yellow Brush Overlay") in ${t5AutoNames.join(', ')}`
  );
  assert(!t5AutoNames.includes('Center Blue Splash'), 'Solid color Center Blue Splash must NOT be detected as slot');
  assert(!t5AutoNames.includes('Background'), 'Full Background must NOT be detected as slot');
  // Verify photo clipped onto 100% full-canvas Background + edge-preserving right-cover mask
  const clippedBgPsd: Psd = {
    width: t5W,
    height: t5H,
    channels: 3,
    bitsPerChannel: 8,
    colorMode: 3,
    canvas: t5Comp as unknown as HTMLCanvasElement,
    children: [
      { name: 'Full Base', left: 0, top: 0, right: t5W, bottom: t5H, canvas: t5Bg as unknown as HTMLCanvasElement },
      { name: 'Girl Clipped To Full', left: 780, top: 0, right: 1780, bottom: 590, clipping: true, canvas: richBride as unknown as HTMLCanvasElement },
    ],
  };
  const clippedBgPath = path.join(tmpDir, 'clipped_to_full_bg.psd');
  fs.writeFileSync(clippedBgPath, Buffer.from(writePsdBuffer(clippedBgPsd)));
  const clippedBgInsp = await inspectMarketPsd(clippedBgPath);
  const clippedGirlAuto = clippedBgInsp.layers.filter((l) => l.autoDetectedSlot).map((l) => l.name);
  assert(
    clippedGirlAuto.includes('Girl Clipped To Full'),
    `Photo clipped onto full-canvas Background must be auto-detected, got: ${clippedGirlAuto.join(', ')}`
  );

  // Check right-half cover frame keeps right/top/bottom trim opaque while feathering interior left seam
  const rightCoverMaskName = customUpdated!.slots[customUpdated!.slots.length - 1].maskFile!;
  const rightCoverMaskMeta = await sharp(path.join(path.dirname(customUpdated!.psdFilePath), rightCoverMaskName))
    .raw()
    .toBuffer({ resolveWithObject: true });
  const mw = rightCoverMaskMeta.info.width;
  const mh = rightCoverMaskMeta.info.height;
  const rightEdgeAlpha = rightCoverMaskMeta.data[(Math.floor(mh / 2) * mw + (mw - 2)) * 4 + 3];
  const leftSeamAlpha = rightCoverMaskMeta.data[(Math.floor(mh / 2) * mw + 2) * 4 + 3];
  assert(rightEdgeAlpha >= 250, `Expected solid outer right edge alpha >=250, got ${rightEdgeAlpha}`);
  assert(leftSeamAlpha < 60, `Expected feathered interior left edge alpha <60, got ${leftSeamAlpha}`);
  console.log('   OK: Brush-Masked, Full-Base-Clipped & Edge-Smart Cover Masks verified.');

  console.log('12) Verifying Interleaved White Diamond/Circle Rims (backdropFile, NOT overlay), Tiny Inset Circles & No Fake Beige Paper Slots...');
  const pW = 1800;
  const pH = 1200;
  const pComp = createCanvas(pW, pH);
  pComp.getContext('2d').fillStyle = '#e7e5e4';
  pComp.getContext('2d').fillRect(0, 0, pW, pH);
  const pBg = createCanvas(pW, pH);
  pBg.getContext('2d').fillStyle = '#e7e5e4';
  pBg.getContext('2d').fillRect(0, 0, pW, pH);

  // Slot 1: large right frame (x: 420..1800)
  const rightBase = createCanvas(1380, 1200);
  rightBase.getContext('2d').fillStyle = '#ffffff';
  rightBase.getContext('2d').fillRect(0, 0, 1380, 1200);
  const rightDemo = createCanvas(1380, 1200);
  rightDemo.getContext('2d').fillStyle = '#ef4444';
  rightDemo.getContext('2d').fillRect(0, 0, 1380, 1200);

  // Masked white/beige textured background panel behind text ("Rectangle 1") -> must NOT be a slot!
  const beigePanel = createCanvas(600, 1100);
  beigePanel.getContext('2d').fillStyle = '#d6d3d1';
  beigePanel.getContext('2d').fillRect(0, 0, 600, 1100);
  const beigeMask = createCanvas(600, 1100);
  beigeMask.getContext('2d').fillStyle = '#ffffff';
  beigeMask.getContext('2d').fillRect(0, 0, 600, 1100);

  // White circle backing plate sitting ABOVE Slot 1 (overlaps 420..820) and directly BELOW Slot 2!
  const circleRimPlate = createCanvas(700, 700);
  circleRimPlate.getContext('2d').fillStyle = '#ffffff';
  circleRimPlate.getContext('2d').fillRect(0, 0, 700, 700);

  // Slot 2: Left/middle circle frame inside that white rim (x: 170..770)
  const circleSlotBase = createCanvas(600, 600);
  circleSlotBase.getContext('2d').fillStyle = '#ffffff';
  circleSlotBase.getContext('2d').fillRect(0, 0, 600, 600);
  const circleSlotDemo = createCanvas(600, 600);
  circleSlotDemo.getContext('2d').fillStyle = '#2563eb';
  circleSlotDemo.getContext('2d').fillRect(0, 0, 600, 600);

  // Slot 3: Tiny inset circle (84x84 on 1800x1200 => areaRatio ~ 0.0032 < 0.01)
  const tinyCircleBase = createCanvas(84, 84);
  tinyCircleBase.getContext('2d').fillStyle = '#ffffff';
  tinyCircleBase.getContext('2d').fillRect(0, 0, 84, 84);
  const tinyCircleDemo = createCanvas(84, 84);
  tinyCircleDemo.getContext('2d').fillStyle = '#16a34a';
  tinyCircleDemo.getContext('2d').fillRect(0, 0, 84, 84);

  const pPsd: Psd = {
    width: pW,
    height: pH,
    channels: 3,
    bitsPerChannel: 8,
    colorMode: 3,
    canvas: pComp as unknown as HTMLCanvasElement,
    children: [
      { name: 'Background', left: 0, top: 0, right: pW, bottom: pH, canvas: pBg as unknown as HTMLCanvasElement },
      { name: 'Right Base', left: 420, top: 0, right: 1800, bottom: 1200, canvas: rightBase as unknown as HTMLCanvasElement },
      { name: 'Right Demo', left: 420, top: 0, right: 1800, bottom: 1200, clipping: true, canvas: rightDemo as unknown as HTMLCanvasElement },
      {
        name: 'Rectangle 1',
        left: 1180,
        top: 50,
        right: 1780,
        bottom: 1150,
        canvas: beigePanel as unknown as HTMLCanvasElement,
        mask: { left: 1180, top: 50, right: 1780, bottom: 1150, defaultColor: 0, canvas: beigeMask as unknown as HTMLCanvasElement },
      },
      { name: 'White Circle Rim', left: 120, top: 250, right: 820, bottom: 950, canvas: circleRimPlate as unknown as HTMLCanvasElement },
      { name: 'Circle Frame', left: 170, top: 300, right: 770, bottom: 900, canvas: circleSlotBase as unknown as HTMLCanvasElement },
      { name: 'Circle Demo', left: 170, top: 300, right: 770, bottom: 900, clipping: true, canvas: circleSlotDemo as unknown as HTMLCanvasElement },
      { name: 'Tiny Circle Frame', left: 950, top: 900, right: 1034, bottom: 984, canvas: tinyCircleBase as unknown as HTMLCanvasElement },
      { name: 'Tiny Demo', left: 950, top: 900, right: 1034, bottom: 984, clipping: true, canvas: tinyCircleDemo as unknown as HTMLCanvasElement },
    ],
  };

  const pPsdPath = path.join(tmpDir, 'interleaved_diamond_circle.psd');
  fs.writeFileSync(pPsdPath, Buffer.from(writePsdBuffer(pPsd)));
  const pInspection = await inspectMarketPsd(pPsdPath);
  const pAutoNames = pInspection.layers.filter((l) => l.autoDetectedSlot).map((l) => l.name);
  assert(pAutoNames.includes('Right Base'), 'Missing Right Base');
  assert(pAutoNames.includes('Circle Frame'), 'Missing Circle Frame');
  assert(pAutoNames.includes('Tiny Circle Frame'), `Missing tiny inset clipped circle (<1% area) in ${pAutoNames.join(', ')}`);
  assert(!pAutoNames.includes('Rectangle 1'), 'Masked solid beige Rectangle 1 must NOT be detected as photo slot');
  assert(!pAutoNames.includes('White Circle Rim'), 'White Circle Rim must NOT be detected as photo slot');

  const pImported = await importMarketPsdTemplate({
    sourcePsdPath: pPsdPath,
    name: 'Interleaved Rim Test',
    occasion: 'Wedding',
    sizePresetId: '12x36',
    selectedSlotLayerIds: pInspection.detectedSlotLayerIds,
  });
  assert.strictEqual(pImported.slots.length, 3);
  const circleSlot = pImported.slots.find((s) => s.name === 'Circle Frame')!;
  assert(
    circleSlot.backdropFile && fs.existsSync(path.join(path.dirname(pImported.psdFilePath), circleSlot.backdropFile)),
    'Circle Frame must preserve its intermediate White Circle Rim in backdropFile'
  );

  // Verify overlay.png has ZERO white opaque pixels blocking Circle Frame center!
  const ovRaw = await sharp(pImported.overlayLayerPath!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const ovCx = Math.floor(ovRaw.info.width * (470 / pW));
  const ovCy = Math.floor(ovRaw.info.height * (600 / pH));
  const ovCenterAlpha = ovRaw.data[(ovCy * ovRaw.info.width + ovCx) * 4 + 3];
  assert.strictEqual(
    ovCenterAlpha,
    0,
    `overlay.png center of Circle Frame must be transparent (alpha=0), got ${ovCenterAlpha}`
  );
  console.log('   OK: Interleaved rims moved to slot.backdropFile, overlay clear, tiny circle detected, beige paper skipped.');

  console.log('13) Verifying Photoshop Effects (Color Overlay + Slot Stroke Outline) & AlbumDL Layer Preservation...');
  const fxW = 1200;
  const fxH = 600;
  const fxComp = createCanvas(fxW, fxH);
  fxComp.getContext('2d').fillStyle = '#ffffff';
  fxComp.getContext('2d').fillRect(0, 0, fxW, fxH);
  const fxBg = createCanvas(fxW, fxH);
  fxBg.getContext('2d').fillStyle = '#ffffff';
  fxBg.getContext('2d').fillRect(0, 0, fxW, fxH);

  const albumDlShape = createCanvas(400, 400);
  albumDlShape.getContext('2d').fillStyle = '#000000';
  albumDlShape.getContext('2d').fillRect(0, 0, 400, 400);
  const filledAlbumDl = createCanvas(400, 400);
  filledAlbumDl.getContext('2d').fillStyle = '#f97316';
  filledAlbumDl.getContext('2d').fillRect(0, 0, 400, 400);

  // Black shape tinted #166534 via Photoshop Effects -> Color Overlay (like Layer 5 in sample)
  const fxOverlayShape = createCanvas(200, 120);
  fxOverlayShape.getContext('2d').fillStyle = '#000000';
  fxOverlayShape.getContext('2d').fillRect(0, 0, 200, 120);

  const fxPsd: Psd = {
    width: fxW,
    height: fxH,
    channels: 3,
    bitsPerChannel: 8,
    colorMode: 3,
    canvas: fxComp as unknown as HTMLCanvasElement,
    children: [
      { name: 'Background', left: 0, top: 0, right: fxW, bottom: fxH, canvas: fxBg as unknown as HTMLCanvasElement },
      {
        name: 'AlbumDL1',
        left: 100,
        top: 100,
        right: 500,
        bottom: 500,
        canvas: albumDlShape as unknown as HTMLCanvasElement,
        effects: {
          stroke: [
            {
              enabled: true,
              present: true,
              position: 'outside',
              size: { value: 14, units: 'Pixels' },
              color: { r: 220, g: 38, b: 38 },
              opacity: 1,
            },
          ],
        },
      },
      { name: 'Filled_AlbumDL1', left: 100, top: 100, right: 500, bottom: 500, clipping: true, canvas: filledAlbumDl as unknown as HTMLCanvasElement },
      {
        name: 'Accent Bar',
        left: 700,
        top: 200,
        right: 900,
        bottom: 320,
        canvas: fxOverlayShape as unknown as HTMLCanvasElement,
        effects: {
          solidFill: [
            {
              enabled: true,
              present: true,
              color: { r: 22, g: 163, b: 74 },
              opacity: 1,
            },
          ],
        },
      },
    ],
  };

  const fxPsdPath = path.join(tmpDir, 'effects_albumdl.psd');
  fs.writeFileSync(fxPsdPath, Buffer.from(writePsdBuffer(fxPsd)));
  const fxInsp = await inspectMarketPsd(fxPsdPath);
  const fxImported = await importMarketPsdTemplate({
    sourcePsdPath: fxPsdPath,
    name: 'Effects AlbumDL Test',
    occasion: 'Wedding',
    sizePresetId: '12x36',
    selectedSlotLayerIds: fxInsp.detectedSlotLayerIds,
  });
  assert.strictEqual(fxImported.slots.length, 1);
  const fxSlot = fxImported.slots[0];
  assert(
    fxSlot.backdropFile && fs.existsSync(path.join(path.dirname(fxImported.psdFilePath), fxSlot.backdropFile)),
    'Slot outer Photoshop Stroke Effect must generate backdrop-slot-1.png'
  );
  // Check Accent Bar in overlay.png got green Color Overlay (#16a34a) instead of black (#000000)
  const fxOvRaw = await sharp(fxImported.overlayLayerPath!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const fxX = Math.floor(fxOvRaw.info.width * (800 / fxW));
  const fxY = Math.floor(fxOvRaw.info.height * (260 / fxH));
  const fxIdx = (fxY * fxOvRaw.info.width + fxX) * 4;
  assert(
    fxOvRaw.data[fxIdx + 1] > 130 && fxOvRaw.data[fxIdx] < 60,
    `Expected green Color Overlay pixel, got rgb(${fxOvRaw.data[fxIdx]},${fxOvRaw.data[fxIdx + 1]},${fxOvRaw.data[fxIdx + 2]})`
  );
  console.log('   OK: Photoshop Color Overlay, Slot Stroke Backdrop & AlbumDL pattern verified.');

  // 14. Test Watermark / Promo Card Hiding (Single + Batch Across Matching PSDs)
  console.log('14. Testing watermark card removal across matching Market PSDs...');
  const wmW = 720;
  const wmH = 450;
  const makeWmPsd = (wmLayerName: string): Psd => {
    const bg = createCanvas(wmW, wmH);
    bg.getContext('2d').fillStyle = '#ffffff';
    bg.getContext('2d').fillRect(0, 0, wmW, wmH);

    const slot = createCanvas(270, 340);
    slot.getContext('2d').fillStyle = '#111827';
    slot.getContext('2d').fillRect(0, 0, 270, 340);

    const clipImg = createCanvas(270, 340);
    clipImg.getContext('2d').fillStyle = '#2563eb';
    clipImg.getContext('2d').fillRect(0, 0, 270, 340);

    const wmCard = createCanvas(222, 296);
    wmCard.getContext('2d').fillStyle = '#dc2626';
    wmCard.getContext('2d').fillRect(0, 0, 222, 296);

    const comp = createCanvas(wmW, wmH);
    const cctx = comp.getContext('2d');
    cctx.fillStyle = '#ffffff';
    cctx.fillRect(0, 0, wmW, wmH);
    cctx.fillStyle = '#2563eb';
    cctx.fillRect(30, 40, 270, 340);
    cctx.fillStyle = '#dc2626';
    cctx.fillRect(248, 76, 222, 296);

    return {
      width: wmW,
      height: wmH,
      channels: 3,
      bitsPerChannel: 8,
      colorMode: 3,
      canvas: comp as unknown as HTMLCanvasElement,
      children: [
        { name: 'Background', left: 0, top: 0, right: wmW, bottom: wmH, canvas: bg as unknown as HTMLCanvasElement },
        { name: 'Shape 1', left: 30, top: 40, right: 300, bottom: 380, canvas: slot as unknown as HTMLCanvasElement },
        { name: 'Sample', left: 30, top: 40, right: 300, bottom: 380, clipping: true, canvas: clipImg as unknown as HTMLCanvasElement },
        { name: wmLayerName, left: 248, top: 76, right: 470, bottom: 372, canvas: wmCard as unknown as HTMLCanvasElement },
      ],
    };
  };

  const wmPsdPath1 = path.join(tmpDir, 'wm_one.psd');
  const wmPsdPath2 = path.join(tmpDir, 'wm_two.psd');
  fs.writeFileSync(wmPsdPath1, Buffer.from(writePsdBuffer(makeWmPsd('Layer 6'))));
  fs.writeFileSync(wmPsdPath2, Buffer.from(writePsdBuffer(makeWmPsd('Layer 10'))));

  const wmInsp1 = await inspectMarketPsd(wmPsdPath1);
  const wmInsp2 = await inspectMarketPsd(wmPsdPath2);
  const wmTarget1 = wmInsp1.layers.find((l) => l.name === 'Layer 6');
  const wmTarget2 = wmInsp2.layers.find((l) => l.name === 'Layer 10');
  assert(wmTarget1 && wmTarget2, 'Expected watermark layers in test PSDs');

  const wmTpl1 = await importMarketPsdTemplate({
    sourcePsdPath: wmPsdPath1,
    name: 'WM Sheet 028',
    occasion: 'Wedding',
    sizePresetId: '12x36',
    selectedSlotLayerIds: wmInsp1.detectedSlotLayerIds,
  });
  const wmTpl2 = await importMarketPsdTemplate({
    sourcePsdPath: wmPsdPath2,
    name: 'WM Sheet 029',
    occasion: 'Wedding',
    sizePresetId: '12x36',
    selectedSlotLayerIds: wmInsp2.detectedSlotLayerIds,
  });

  // Confirm watermark card initially exists in overlay
  const beforeOv = await sharp(wmTpl1.overlayLayerPath!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const wmSampleIdx = (Math.floor(beforeOv.info.height * 0.5) * beforeOv.info.width + Math.floor(beforeOv.info.width * 0.5)) * 4;
  assert(beforeOv.data[wmSampleIdx + 3] > 200, 'Expected watermark overlay opaque before hiding');

  const batchHideRes = await hideLayerAcrossMatchingPsds(wmTpl1.id, wmTarget1.id);
  assert(batchHideRes.updatedCount >= 2, `Expected at least 2 templates updated, got ${batchHideRes.updatedCount}`);
  const updIds = new Set(batchHideRes.updatedTemplates.map((t) => t.id));
  assert(updIds.has(wmTpl1.id) && updIds.has(wmTpl2.id), 'Both matching PSDs must be updated by bounds match');

  const afterOv1 = await sharp(wmTpl1.overlayLayerPath!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const afterOv2 = await sharp(wmTpl2.overlayLayerPath!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const idx1 = (Math.floor(afterOv1.info.height * 0.5) * afterOv1.info.width + Math.floor(afterOv1.info.width * 0.5)) * 4;
  const idx2 = (Math.floor(afterOv2.info.height * 0.5) * afterOv2.info.width + Math.floor(afterOv2.info.width * 0.5)) * 4;
  assert(afterOv1.data[idx1 + 3] < 20, 'Watermark center must be transparent in template 1 overlay after hiding');
  assert(afterOv2.data[idx2 + 3] < 20, 'Watermark center must be transparent in template 2 overlay after batch hiding');

  const postInsp1 = await inspectExistingTemplatePsd(wmTpl1.id);
  const postInsp2 = await inspectExistingTemplatePsd(wmTpl2.id);
  assert(postInsp1?.currentlyHiddenLayerIds?.includes(wmTarget1.id), 'Template 1 inspection must record hidden layer ID');
  assert(postInsp2?.currentlyHiddenLayerIds?.includes(wmTarget2.id), 'Template 2 inspection must record hidden layer ID');

  // Verify layered PSD export skips hidden watermark layer
  const wmOutDir = path.join(tmpDir, 'wm-export');
  const wmUpdated1 = batchHideRes.updatedTemplates.find((t) => t.id === wmTpl1.id)!;
  const wmSheets = autoGenerateSheets({
    photos: [photos[0]],
    templates: [wmUpdated1],
    occasion: 'Wedding',
    startingSheetNumber: 1,
  });
  const wmProject: AlbumProject = {
    id: 'wm-proj',
    name: 'WM Test Album',
    clientName: 'WM Couple',
    occasion: 'Wedding',
    sizePreset: ALBUM_SIZE_PRESETS[0],
    photos: [photos[0]],
    sheets: wmSheets,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const wmResults = await batchExportSheets(
    {
      project: wmProject,
      sheetIds: wmSheets.map((s) => s.id),
      outputDir: wmOutDir,
      exportJpeg: true,
      exportPsd: true,
      jpegQuality: 90,
      exportDpi: 150,
    },
    new Map<string, AlbumTemplate>([[wmUpdated1.id, wmUpdated1]])
  );
  const wmExportedPsd = wmResults[0]?.psdPath;
  assert(wmExportedPsd && fs.existsSync(wmExportedPsd), 'Expected layered PSD export for watermark test');
  const parsedWmOutPsd = readPsd(fs.readFileSync(wmExportedPsd), {
    skipCompositeImageData: true,
    skipLayerImageData: true,
  });
  assert(
    !(parsedWmOutPsd.children || []).some((c) => c.name === 'Layer 6'),
    'Exported layered PSD must skip hidden watermark Layer 6'
  );

  // Clean up Step 13 + 14 temp templates from user data templates dir so local catalog stays clean
  await deleteTemplateById(fxImported.id);
  await deleteTemplateById(wmTpl1.id);
  await deleteTemplateById(wmTpl2.id);
  console.log('   OK: Single & batch watermark removal + clean layered PSD export verified.');

  // 15. Test Unlocked PSD Design Elements + Move/Resize Slots + Canva Shapes + Export Sync
  console.log('15. Testing unlocked PSD design components, Canva shapes & slot overrides...');
  const unlockW = 720;
  const unlockH = 450;
  const ulBg = createCanvas(unlockW, unlockH);
  ulBg.getContext('2d').fillStyle = '#fef3c7';
  ulBg.getContext('2d').fillRect(0, 0, unlockW, unlockH);
  const ulSlot = createCanvas(200, 250);
  ulSlot.getContext('2d').fillStyle = '#111827';
  ulSlot.getContext('2d').fillRect(0, 0, 200, 250);
  const ulSample = createCanvas(200, 250);
  ulSample.getContext('2d').fillStyle = '#2563eb';
  ulSample.getContext('2d').fillRect(0, 0, 200, 250);
  const ulFlourish = createCanvas(120, 120);
  ulFlourish.getContext('2d').fillStyle = '#16a34a';
  ulFlourish.getContext('2d').fillRect(0, 0, 120, 120);

  const ulComp = createCanvas(unlockW, unlockH);
  ulComp.getContext('2d').fillStyle = '#fef3c7';
  ulComp.getContext('2d').fillRect(0, 0, unlockW, unlockH);

  const ulPsd: Psd = {
    width: unlockW,
    height: unlockH,
    channels: 3,
    bitsPerChannel: 8,
    colorMode: 3,
    canvas: ulComp as unknown as HTMLCanvasElement,
    children: [
      { name: 'Paper BG', left: 0, top: 0, right: unlockW, bottom: unlockH, canvas: ulBg as unknown as HTMLCanvasElement },
      { name: 'Slot Base', left: 60, top: 100, right: 260, bottom: 350, canvas: ulSlot as unknown as HTMLCanvasElement },
      { name: 'Sample Clip', left: 60, top: 100, right: 260, bottom: 350, clipping: true, canvas: ulSample as unknown as HTMLCanvasElement },
      { name: 'Green Flourish', left: 480, top: 80, right: 600, bottom: 200, canvas: ulFlourish as unknown as HTMLCanvasElement },
    ],
  };
  const ulPsdPath = path.join(tmpDir, 'unlock_design.psd');
  fs.writeFileSync(ulPsdPath, Buffer.from(writePsdBuffer(ulPsd)));
  const ulInsp = await inspectMarketPsd(ulPsdPath);
  const ulTpl = await importMarketPsdTemplate({
    sourcePsdPath: ulPsdPath,
    name: 'Unlock Design Test',
    occasion: 'Wedding',
    sizePresetId: '12x36',
    selectedSlotLayerIds: ulInsp.detectedSlotLayerIds,
  });
  assert(
    ulTpl.elementsSynced === 1 && (ulTpl.designElements?.length || 0) >= 2,
    'Market PSD import must extract editable designElements'
  );
  const flourishEl = ulTpl.designElements!.find((e) => e.name === 'Green Flourish');
  assert(flourishEl && flourishEl.imageFile, 'Expected unpacked Green Flourish element PNG');

  // Verify idempotent unpackTemplateDesignElements on already-unpacked template
  const unpackedAgain = await unpackTemplateDesignElements(ulTpl.id);
  assert(unpackedAgain?.designElements?.length === ulTpl.designElements?.length);

  // Move Green Flourish to bottom-left, move/resize Slot 1, and add a magenta Canva circle shape
  const ulSheets = autoGenerateSheets({
    photos: [photos[0]],
    templates: [ulTpl],
    occasion: 'Wedding',
    startingSheetNumber: 1,
  });
  const ulSheet = ulSheets[0];
  ulSheet.elements = [
    ...(ulSheet.elements || []).map((e) =>
      e.id === flourishEl!.id
        ? { ...e, x: 0.05, y: 0.72, width: 0.18, height: 0.24 }
        : e
    ),
    {
      id: 'shape-canva-1',
      name: 'Magenta Badge',
      kind: 'shape',
      shapeType: 'circle',
      fillColor: '#db2777',
      x: 0.7,
      y: 0.6,
      width: 0.15,
      height: 0.25,
      rotation: 0,
      opacity: 1,
      blendMode: 'normal',
      placementLayer: 'above-slots',
      zOrder: 99,
    },
  ];
  ulSheet.slotOverrides = {
    [ulTpl.slots[0].id]: { x: 260, y: 80, width: 220, height: 260 },
  };

  const ulProj: AlbumProject = {
    id: 'ul-proj',
    name: 'Unlock Export Test',
    clientName: 'Couple',
    occasion: 'Wedding',
    sizePreset: ALBUM_SIZE_PRESETS[0],
    photos: [photos[0]],
    sheets: [ulSheet],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const ulOutDir = path.join(tmpDir, 'ul-export');
  const ulResults = await batchExportSheets(
    {
      project: ulProj,
      sheetIds: [ulSheet.id],
      outputDir: ulOutDir,
      exportJpeg: true,
      exportPsd: true,
      jpegQuality: 92,
      exportDpi: 150,
    },
    new Map<string, AlbumTemplate>([[ulTpl.id, ulTpl]])
  );
  const ulJpg = ulResults[0]?.jpegPath;
  const ulExportedPsd = ulResults[0]?.psdPath;
  assert(ulJpg && fs.existsSync(ulJpg), 'Expected JPEG export with unlocked edits');
  assert(ulExportedPsd && fs.existsSync(ulExportedPsd), 'Expected PSD export with unlocked edits');

  // Verify magenta Canva circle & moved green flourish appear in exported JPEG at their new spots
  const ulRaw = await sharp(ulJpg).raw().toBuffer({ resolveWithObject: true });
  const gX = Math.floor(ulRaw.info.width * 0.12);
  const gY = Math.floor(ulRaw.info.height * 0.82);
  const gIdx = (gY * ulRaw.info.width + gX) * 3;
  assert(
    ulRaw.data[gIdx + 1] > 120 && ulRaw.data[gIdx] < 80,
    `Moved Green Flourish must appear at bottom-left, got rgb(${ulRaw.data[gIdx]},${ulRaw.data[gIdx + 1]},${ulRaw.data[gIdx + 2]})`
  );
  const mX = Math.floor(ulRaw.info.width * 0.77);
  const mY = Math.floor(ulRaw.info.height * 0.72);
  const mIdx = (mY * ulRaw.info.width + mX) * 3;
  assert(
    ulRaw.data[mIdx] > 160 && ulRaw.data[mIdx + 2] > 80 && ulRaw.data[mIdx + 1] < 80,
    `Canva Magenta Circle must appear at (77%, 72%), got rgb(${ulRaw.data[mIdx]},${ulRaw.data[mIdx + 1]},${ulRaw.data[mIdx + 2]})`
  );

  // Verify layered PSD export carries Custom Design Elements & moved Green Flourish coordinates
  const parsedUlPsd = readPsd(fs.readFileSync(ulExportedPsd), {
    skipCompositeImageData: true,
    skipLayerImageData: true,
  });
  assert(
    (parsedUlPsd.children || []).some((c) => c.name === 'Custom Design Elements'),
    'Exported layered PSD must include Custom Design Elements layer'
  );
  const exportedGreen = (parsedUlPsd.children || []).find((c) => c.name === 'Green Flourish');
  assert(
    exportedGreen && (exportedGreen.left ?? 9999) < Math.round(parsedUlPsd.width * 0.15),
    'Moved Green Flourish must also move in exported layered PSD'
  );
  await deleteTemplateById(ulTpl.id);
  console.log('   OK: Unlocked PSD artwork, Canva shapes, slot overrides & exports verified.');

  // 16. Test SHA-256 Content-Based PSD Deduplication (Same Name != Same Content; Renamed Copy == Duplicate)
  console.log('16. Testing content-hash PSD deduplication across matching filenames & renamed copies...');
  const dupPack1 = path.join(tmpDir, 'dup_pack_1');
  const dupPack2 = path.join(tmpDir, 'dup_pack_2');
  fs.mkdirSync(dupPack1, { recursive: true });
  fs.mkdirSync(dupPack2, { recursive: true });

  const makeSimpleSlotPsd = (slotFillHex: string): Buffer => {
    const bg = createCanvas(720, 450);
    bg.getContext('2d').fillStyle = '#ffffff';
    bg.getContext('2d').fillRect(0, 0, 720, 450);
    const sh = createCanvas(300, 300);
    sh.getContext('2d').fillStyle = slotFillHex;
    sh.getContext('2d').fillRect(0, 0, 300, 300);
    const sm = createCanvas(300, 300);
    sm.getContext('2d').fillStyle = '#f59e0b';
    sm.getContext('2d').fillRect(0, 0, 300, 300);
    return Buffer.from(
      writePsdBuffer({
        width: 720,
        height: 450,
        channels: 3,
        bitsPerChannel: 8,
        colorMode: 3,
        children: [
          { name: 'BG', left: 0, top: 0, right: 720, bottom: 450, canvas: bg as unknown as HTMLCanvasElement },
          { name: 'Slot A', left: 40, top: 75, right: 340, bottom: 375, canvas: sh as unknown as HTMLCanvasElement },
          { name: 'Photo A', left: 40, top: 75, right: 340, bottom: 375, clipping: true, canvas: sm as unknown as HTMLCanvasElement },
        ],
      })
    );
  };

  // Same filename "001.psd" in two different packs with DIFFERENT content
  const p1Path = path.join(dupPack1, '001.psd');
  const p2SameNamePath = path.join(dupPack2, '001.psd');
  fs.writeFileSync(p1Path, makeSimpleSlotPsd('#111827'));
  fs.writeFileSync(p2SameNamePath, makeSimpleSlotPsd('#065f46'));
  // Exact byte copy of pack1/001.psd under a DIFFERENT filename
  const p2RenamedCopyPath = path.join(dupPack2, 'renamed_copy_001.psd');
  fs.copyFileSync(p1Path, p2RenamedCopyPath);

  const pack1Res = await batchImportMarketPsdFolder(dupPack1, 'Wedding');
  assert.strictEqual(pack1Res.imported.length, 1, 'Expected pack1/001.psd to import');
  const keptId = pack1Res.imported[0].id;

  // inspectMarketPsd must flag renamed_copy_001.psd as duplicateOf keptId, while 001.psd (green) is NOT a duplicate
  const copyInsp = await inspectMarketPsd(p2RenamedCopyPath);
  const diffSameNameInsp = await inspectMarketPsd(p2SameNamePath);
  assert.strictEqual(copyInsp.duplicateOf?.id, keptId, 'Renamed identical copy must detect duplicateOf by SHA-256');
  assert.strictEqual(diffSameNameInsp.duplicateOf, undefined, 'Different PSD sharing filename "001.psd" must NOT be flagged as duplicate');

  // batchImportMarketPsdFolder on pack2 should import 001.psd (unique) and skip renamed_copy_001.psd (duplicate)
  const pack2Res = await batchImportMarketPsdFolder(dupPack2, 'Haldi');
  assert.strictEqual(pack2Res.imported.length, 1, 'Expected pack2/001.psd (different design, same name) to import');
  assert(
    pack2Res.skipped.some((s) => s.file === 'renamed_copy_001.psd'),
    'Expected renamed_copy_001.psd to be skipped as content duplicate'
  );

  // Force-import an intentional extra copy, then test findAndRemoveDuplicatePsds cleanup
  const forcedCopy = await importMarketPsdTemplate({
    sourcePsdPath: p2RenamedCopyPath,
    name: 'Accidental Second Copy',
    occasion: 'Wedding',
    sizePresetId: '12x36',
    selectedSlotLayerIds: copyInsp.detectedSlotLayerIds,
  });
  const dedupRes = await findAndRemoveDuplicatePsds();
  assert(dedupRes.removedCount >= 1, 'Expected duplicate copy to be removed by content hash');
  assert(dedupRes.remappedIds[forcedCopy.id] === keptId, 'Expected duplicate ID to remap to original keeper ID');

  await deleteTemplateById(keptId);
  await deleteTemplateById(pack2Res.imported[0].id);
  console.log('   OK: Content-hash PSD deduplication verified (unique names kept, renamed duplicates cleaned).');

  // 17. Test iPhone Auto Enhance + Brightness/Preset Fidelity in Both JPEG & Layered PSD Exports
  console.log('17. Testing iPhone Auto Enhance & Brightness/Preset export accuracy (JPEG + PSD)...');
  const darkSample = new Uint8ClampedArray(64 * 4);
  for (let i = 0; i < darkSample.length; i += 4) {
    darkSample[i] = 52;
    darkSample[i + 1] = 48;
    darkSample[i + 2] = 44;
    darkSample[i + 3] = 255;
  }
  const iphoneAuto = computeIphoneAutoAdjustments(darkSample);
  assert(
    iphoneAuto.autoColor === true && (iphoneAuto.brightness || 0) > 0 && (iphoneAuto.shadows || 0) > 0,
    'Expected iPhone Auto Enhance to lift exposure & shadows on dark portrait pixels'
  );

  const darkJpgPath = path.join(tmpDir, 'dark_portrait.jpg');
  const darkCan = createCanvas(600, 600);
  darkCan.getContext('2d').fillStyle = '#3c3632';
  darkCan.getContext('2d').fillRect(0, 0, 600, 600);
  await sharp(darkCan.toBuffer('image/png')).jpeg({ quality: 95 }).toFile(darkJpgPath);
  const darkPhoto = await importPhotoFile(darkJpgPath, 'Wedding');
  assert(darkPhoto, 'Expected dark test photo import');

  const brBaseTpl = builtins[0];
  const makeBrProject = (brightnessVal: number, presetVal: typeof DEFAULT_ADJUSTMENTS.preset): AlbumProject => {
    const sh = autoGenerateSheets({
      photos: [darkPhoto!],
      templates: [brBaseTpl],
      occasion: 'Wedding',
      startingSheetNumber: 1,
    })[0];
    const firstKey = Object.keys(sh.placements)[0];
    sh.placements[firstKey].adjustments = {
      ...DEFAULT_ADJUSTMENTS,
      brightness: brightnessVal,
      preset: presetVal,
    };
    return {
      id: `br-${brightnessVal}`,
      name: 'Brightness Test',
      clientName: 'Couple',
      occasion: 'Wedding',
      sizePreset: ALBUM_SIZE_PRESETS[0],
      photos: [darkPhoto!],
      sheets: [sh],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  };

  const pBase = makeBrProject(0, 'none');
  const brOutBase = await batchExportSheets(
    {
      project: pBase,
      sheetIds: pBase.sheets.map((s) => s.id),
      outputDir: path.join(tmpDir, 'br-0'),
      exportJpeg: true,
      exportPsd: true,
      jpegQuality: 95,
      exportDpi: 100,
    },
    new Map<string, AlbumTemplate>([[brBaseTpl.id, brBaseTpl]])
  );
  const pEdit = makeBrProject(45, 'iphone-vivid-warm');
  const brOutEdit = await batchExportSheets(
    {
      project: pEdit,
      sheetIds: pEdit.sheets.map((s) => s.id),
      outputDir: path.join(tmpDir, 'br-45'),
      exportJpeg: true,
      exportPsd: true,
      jpegQuality: 95,
      exportDpi: 100,
    },
    new Map<string, AlbumTemplate>([[brBaseTpl.id, brBaseTpl]])
  );

  // Sample slot 1 center in both exported JPEGs
  const brSlot = brBaseTpl.slots[0];
  const sampleCenter = async (jpgFile: string) => {
    const raw = await sharp(jpgFile).raw().toBuffer({ resolveWithObject: true });
    const px = Math.floor(((brSlot.x + brSlot.width * 0.5) / brBaseTpl.widthPx) * raw.info.width);
    const py = Math.floor(((brSlot.y + brSlot.height * 0.5) / brBaseTpl.heightPx) * raw.info.height);
    const idx = (py * raw.info.width + px) * 3;
    return [raw.data[idx], raw.data[idx + 1], raw.data[idx + 2]];
  };
  const rgb0 = await sampleCenter(brOutBase[0].jpegPath!);
  const rgb45 = await sampleCenter(brOutEdit[0].jpegPath!);
  assert(
    rgb45[0] > rgb0[0] + 20 && rgb45[0] > rgb45[2],
    `Expected exported JPEG with +45 brightness & Vivid Warm to be brighter & warmer: base=${rgb0} edited=${rgb45}`
  );

  // Verify exported PSD clipped photo layer ALSO got brighter/warmer
  const psd0 = readPsd(fs.readFileSync(brOutBase[0].psdPath!), { skipCompositeImageData: true });
  const psd45 = readPsd(fs.readFileSync(brOutEdit[0].psdPath!), { skipCompositeImageData: true });
  const findFirstPhotoLayer = (layers: typeof psd0.children) =>
    (layers || []).find((l) => l.clipping && l.canvas);
  const pl0 = findFirstPhotoLayer(psd0.children);
  const pl45 = findFirstPhotoLayer(psd45.children);
  assert(pl0?.canvas && pl45?.canvas, 'Expected clipped photo layer in exported PSD');
  const d0 = (pl0!.canvas as unknown as ReturnType<typeof createCanvas>).data();
  const d45 = (pl45!.canvas as unknown as ReturnType<typeof createCanvas>).data();
  const midOff = Math.floor((d0.length / 8)) * 4;
  assert(
    d45[midOff] > d0[midOff] + 20,
    `Expected exported PSD layer to preserve brightness edit: baseR=${d0[midOff]} editedR=${d45[midOff]}`
  );
  console.log('   OK: iPhone Auto Enhance & Brightness/Preset export accuracy verified.');

  // Clean up temp test folder
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('ALL ENGINE TESTS PASSED SUCCESSFULLY!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
