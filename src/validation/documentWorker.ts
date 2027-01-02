import { parentPort, workerData } from 'node:worker_threads';
import { crc32 } from 'node:zlib';
import { posix } from 'node:path';
import { fromBufferPromise } from 'yauzl';
import { parser } from 'sax';

// Run one bounded job per worker. Never forward parser messages, filenames or file contents.
type Verdict = 'valid' | 'invalid' | 'unsafe' | 'encrypted';
const bytes = Buffer.from(workerData.bytes.buffer);
const sheetNs = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageNs = 'http://schemas.openxmlformats.org/package/2006/';
const workbookType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml';
const sheetType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml';

async function pdf(): Promise<Verdict> {
  if (!/^%PDF-\d\.\d/.test(bytes.subarray(0, 10).toString('latin1'))) return 'invalid';
  const trailer = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(bytes.subarray(-1024).toString('latin1'));
  if (!trailer || Number(trailer[1]) >= bytes.length ||
      !/^(xref\b|\d+\s+\d+\s+obj\b)/.test(bytes.subarray(+trailer[1], +trailer[1] + 48).toString('latin1'))) {
    return 'invalid';
  }
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({
    data: new Uint8Array(bytes), verbosity: 0, useWasm: false, disableFontFace: true,
    stopAtErrors: true, enableXfa: false, useSystemFonts: false, isOffscreenCanvasSupported: false
  });
  try {
    const doc = await task.promise;
    const { info } = await doc.getMetadata();
    if ((info as { EncryptFilterName?: string }).EncryptFilterName) return 'encrypted';
    if (!doc.numPages || doc.numPages > 500 || await doc.hasJSActions()) return 'unsafe';
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      if (page.view.length !== 4) return 'invalid';
      page.cleanup();
    }
    return 'valid';
  } catch (error) {
    return error instanceof Error && error.name === 'PasswordException' ? 'encrypted' : 'invalid';
  } finally {
    await task.destroy();
  }
}

function unsafe(): never { throw new Error('unsafe'); }

async function spreadsheet(): Promise<Verdict> {
  if (bytes.subarray(0, 8).toString('hex') === 'd0cf11e0a1b11ae1') {
    return bytes.includes(Buffer.from('EncryptedPackage', 'utf16le')) ? 'encrypted' : 'invalid';
  }
  if (bytes.readUInt32LE(0) !== 0x04034b50) return 'invalid';
  const zip = await fromBufferPromise(bytes, { lazyEntries: true, strictFileNames: true, validateEntrySizes: true });
  const seen = new Set<string>();
  const types = new Map<string, string>();
  const sheets = new Set<string>();
  const targets = new Map<string, string>();
  const ids = new Set<string>();
  let total = 0;
  let elements = 0;
  let rootLink = false;
  let workbook = false;
  try {
    if (zip.entryCount > 256) return 'unsafe';
    for await (const entry of zip.eachEntry()) {
      const name = entry.fileName;
      if (entry.isEncrypted() || entry.generalPurposeBitFlag & 0x40) return 'encrypted';
      if (seen.has(name.toLowerCase()) || name.length > 240 || /[\\:%\p{C}]|(^|\/)\.{1,2}(\/|$)/u.test(name) ||
          /^(\/)|\/\//.test(name) || (entry.externalFileAttributes >>> 28) === 10 ||
          ![0, 8].includes(entry.compressionMethod)) return 'unsafe';
      seen.add(name.toLowerCase());
      const local = await zip.readLocalFileHeaderPromise(entry);
      if (!local.fileName.equals(entry.fileNameRaw) || name !== local.fileName.toString('utf8') ||
          local.generalPurposeBitFlag !== entry.generalPurposeBitFlag ||
          local.compressionMethod !== entry.compressionMethod) return 'unsafe';
      if (name.endsWith('/') && !entry.uncompressedSize) continue;
      // Restrict the first release to XML-only schedule workbooks.
      if (!/^(?:\[Content_Types\]\.xml|_rels\/\.rels|docProps\/(?:app|core|custom)\.xml|xl\/(?:workbook|styles|sharedStrings|calcChain|theme\/theme\d+|worksheets\/sheet\d+|tables\/table\d+)\.xml|xl\/(?:_rels\/workbook|worksheets\/_rels\/sheet\d+)\.xml\.rels)$/.test(name)) {
        return 'unsafe';
      }
      total += entry.uncompressedSize;
      if (total > 32 * 1024 * 1024 || entry.uncompressedSize > 16 * 1024 * 1024) return 'unsafe';
      const xml = parser(true, { xmlns: true, strictEntities: true });
      let depth = 0;
      let root = '';
      xml.ondoctype = unsafe;
      xml.onopentag = tag => {
        if (++depth > 64 || ++elements > 400_000) unsafe();
        const attr = (key: string) => tag.attributes[key]?.value ?? '';
        if (depth === 1) {
          if (root) unsafe();
          root = tag.local;
          if (name === '[Content_Types].xml' && (root !== 'Types' || tag.uri !== packageNs + 'content-types')) unsafe();
          if (name.endsWith('.rels') && (root !== 'Relationships' || tag.uri !== packageNs + 'relationships')) unsafe();
          if (name === 'xl/workbook.xml') workbook = root === 'workbook' && tag.uri === sheetNs;
          if (/^xl\/worksheets\/sheet\d+\.xml$/.test(name) && root === 'worksheet' && tag.uri === sheetNs) {
            sheets.add(name);
          }
        }
        if (/^(?:oleObject|control|externalReference|ddeLink|webPublishItem|embeddedObject)$/i.test(tag.local) ||
            /macro|activeX|oleObject|vba|externalLink|javascript/i.test(attr('ContentType') + attr('Type'))) unsafe();
        if (name === '[Content_Types].xml' && tag.local === 'Override') {
          if (types.has(attr('PartName'))) unsafe();
          types.set(attr('PartName'), attr('ContentType'));
        }
        if (name.endsWith('.rels') && tag.local === 'Relationship') {
          const target = attr('Target');
          if (!target || /[:\\%]|^\/\//.test(target) || !['', 'Internal'].includes(attr('TargetMode'))) unsafe();
          if (name === '_rels/.rels' && attr('Type') === office + '/officeDocument' &&
              target.replace(/^\//, '') === 'xl/workbook.xml') rootLink = true;
          if (name === 'xl/_rels/workbook.xml.rels' && attr('Type') === office + '/worksheet') {
            if (!attr('Id') || targets.has(attr('Id'))) unsafe();
            targets.set(attr('Id'), posix.resolve('/xl', target).slice(1));
          }
        }
        if (name === 'xl/workbook.xml' && tag.local === 'sheet' && tag.uri === sheetNs) {
          const id = Object.values(tag.attributes).find(a => a.uri === office && a.local === 'id')?.value;
          if (!id || ids.has(id)) unsafe();
          ids.add(id);
        }
      };
      xml.onclosetag = () => { depth--; };
      const stream = await zip.openReadStreamPromise(entry);
      const decoder = new TextDecoder('utf-8', { fatal: true });
      let length = 0;
      let crc = 0;
      for await (const chunk of stream) {
        length += chunk.length;
        if (length > entry.uncompressedSize) unsafe();
        crc = crc32(chunk, crc);
        xml.write(decoder.decode(chunk, { stream: true }));
      }
      xml.write(decoder.decode()).close();
      if (!root || depth || length !== entry.uncompressedSize || crc !== entry.crc32) return 'invalid';
    }
    if (!workbook || !rootLink || types.get('/xl/workbook.xml') !== workbookType ||
        !ids.size || ids.size !== sheets.size) return 'invalid';
    for (const id of ids) {
      const name = targets.get(id);
      if (!name || !sheets.delete(name) || types.get('/' + name) !== sheetType) return 'invalid';
    }
    return 'valid';
  } finally {
    zip.close();
  }
}

try {
  parentPort?.postMessage(await (workerData.format === 'pdf' ? pdf() : spreadsheet()));
} catch (error) {
  parentPort?.postMessage(error instanceof Error && error.message === 'unsafe' ? 'unsafe' : 'invalid');
}
