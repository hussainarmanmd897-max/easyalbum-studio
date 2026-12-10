import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

// Standard IEEE 802.3 CRC-32 lookup table
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Pure Node PKZIP writer (Deflate via built-in zlib) so all exported JPEGs, PSDs,
 * Proofing PDF, and Photoshop JSX can be downloaded in 1 click without extra dependencies.
 */
export function createZipArchive(
  entries: Array<{ archivePath: string; filePath: string }>,
  outputZipPath: string
): string {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;
  let count = 0;

  for (const entry of entries) {
    if (!fs.existsSync(entry.filePath)) continue;
    const raw = fs.readFileSync(entry.filePath);
    const nameBuf = Buffer.from(entry.archivePath.replace(/\\/g, '/'), 'utf-8');
    const crc = crc32(raw);

    // JPEG/PDF already compressed -> store (method 0) is faster; PSD/JSX -> deflate (method 8)
    const ext = path.extname(entry.filePath).toLowerCase();
    const useDeflate = ext !== '.jpg' && ext !== '.jpeg' && ext !== '.pdf';
    const dataBuf = useDeflate ? zlib.deflateRawSync(raw) : raw;
    const method = useDeflate ? 8 : 0;

    // Local file header (30 bytes + name)
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4); // version needed
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(0, 10);
    lfh.writeUInt16LE(0, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(dataBuf.length, 18);
    lfh.writeUInt32LE(raw.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localChunks.push(lfh, nameBuf, dataBuf);

    // Central directory header (46 bytes + name)
    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0x0800, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(0, 12);
    cdh.writeUInt16LE(0, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(dataBuf.length, 20);
    cdh.writeUInt32LE(raw.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    cdh.writeUInt32LE(0, 38);
    cdh.writeUInt32LE(offset, 42);

    centralChunks.push(cdh, nameBuf);
    offset += 30 + nameBuf.length + dataBuf.length;
    count++;
  }

  const centralBuf = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(count, 8);
  eocd.writeUInt16LE(count, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  fs.writeFileSync(outputZipPath, Buffer.concat([...localChunks, centralBuf, eocd]));
  return outputZipPath;
}

/**
 * Pure Node PDF 1.4 writer embedding JPEG spread pages directly (/Filter /DCTDecode)
 * for instant Client Proofing PDF export.
 */
export function createProofingPdf(
  pages: Array<{ jpegBuffer: Buffer; width: number; height: number }>,
  outputPdfPath: string
): string {
  const objects: Array<{ id: number; body: Buffer }> = [];
  const pageIds: number[] = [];

  // Object 1: Catalog, Object 2: Pages
  let nextId = 3;

  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    // Scale page points cleanly (~842pt wide landscape spread)
    const ptW = 842;
    const ptH = Math.max(100, Math.round((p.height / Math.max(1, p.width)) * ptW));

    const imgId = nextId++;
    const contentId = nextId++;
    const pageId = nextId++;
    pageIds.push(pageId);

    // Image XObject
    const imgHeader = Buffer.from(
      `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBuffer.length} >>\nstream\n`,
      'ascii'
    );
    const imgFooter = Buffer.from('\nendstream', 'ascii');
    objects.push({
      id: imgId,
      body: Buffer.concat([imgHeader, p.jpegBuffer, imgFooter]),
    });

    // Content stream drawing image full-page
    const contentStr = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im0 Do\nQ\n`;
    const contentBuf = Buffer.from(
      `<< /Length ${contentStr.length} >>\nstream\n${contentStr}endstream`,
      'ascii'
    );
    objects.push({ id: contentId, body: contentBuf });

    // Page object
    const pageBuf = Buffer.from(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`,
      'ascii'
    );
    objects.push({ id: pageId, body: pageBuf });
  }

  const catalogObj = {
    id: 1,
    body: Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'ascii'),
  };
  const pagesObj = {
    id: 2,
    body: Buffer.from(
      `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`,
      'ascii'
    ),
  };

  const allObjs = [catalogObj, pagesObj, ...objects].sort((a, b) => a.id - b.id);
  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary')];
  const offsets: number[] = [0];
  let cursor = chunks[0].length;

  for (const obj of allObjs) {
    offsets[obj.id] = cursor;
    const head = Buffer.from(`${obj.id} 0 obj\n`, 'ascii');
    const tail = Buffer.from('\nendobj\n', 'ascii');
    chunks.push(head, obj.body, tail);
    cursor += head.length + obj.body.length + tail.length;
  }

  const xrefStart = cursor;
  const xrefLines = [`xref\n0 ${allObjs.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i <= allObjs.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${allObjs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  chunks.push(Buffer.from(xrefLines.join('') + trailer, 'ascii'));

  fs.writeFileSync(outputPdfPath, Buffer.concat(chunks));
  return outputPdfPath;
}
