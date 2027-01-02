import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { fileLimit } from '../storage/fileStorage.js';
import { samplePdf, sampleWorkbook } from './uploadFixtures.js';

function poster(run: string, flyer: boolean) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="500">
    <rect width="900" height="500" fill="${flyer ? '#442567' : '#104054'}"/>
    <g fill="white" font-family="sans-serif">
      <text x="52" y="86" font-size="26">NORTHSTAR SCHOOL  /  FICTIONAL NOTICE</text>
      <text x="52" y="201" font-size="54">${flyer ? 'Dance club open house' : 'School library day'}</text>
      <text x="52" y="281" font-size="34">${flyer ? 'Tuesday at 4 PM in Studio A' : 'Friday at noon in the library'}</text>
      <text x="52" y="430" font-size="18">Synthetic fixture ${run}</text>
    </g></svg>`;
  const image = sharp(Buffer.from(svg));
  return (flyer ? image.png() : image.jpeg()).toBuffer();
}

function schedule(run: string) {
  const rows = [
    ['Team', 'Day', 'Time', 'Room'],
    ['Full-Time Junior', 'Tuesday', '4:00 PM', 'Studio A'],
    ['Senior', 'Wednesday', '5:00 PM', 'Studio B'],
    ['Full-Time Junior', 'Saturday', '9:00 AM', 'Studio B'],
    ['Beginner', 'Saturday', '1:00 PM', 'Studio A'],
    ['Synthetic run', run]
  ];
  const xml = rows.map((row, i) => '<row r="' + (i + 1) + '">' +
    row.map((value, j) => '<c r="' + 'ABCD'[j] + (i + 1) +
      '" t="inlineStr"><is><t>' + value + '</t></is></c>').join('') + '</row>').join('');
  return sampleWorkbook({
    'xl/worksheets/sheet1.xml': '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<cols><col min="1" max="4" width="24" customWidth="1"/></cols><sheetData>' + xml + '</sheetData></worksheet>'
  });
}

const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const folderName = 'KAN-82 - Secure Household File Uploads';

async function localCollection(run: string, pdf: Buffer) {
  const master = JSON.parse(await readFile('postman/ParentSOS.postman_collection.json', 'utf8'));
  const folder = master.item.find((item: { name: string }) => item.name === folderName);
  if (!folder) throw new Error('Missing KAN-82 collection folder.');
  // Only copy the public folder. Never copy global scripts, auth or environment values.
  const variables = {
    baseUrl: 'http://localhost:4000', frontendOrigin: 'http://localhost:5173',
    kan82Run: run, kan82PdfSha256: sha256(pdf), kan82PdfSize: String(pdf.length)
  };
  return JSON.stringify({
    info: { name: 'ParentSOS KAN-82 - ' + run.slice(0, 8), schema: master.info.schema },
    variable: Object.entries(variables).map(([key, value]) => ({ key, value, type: 'string' })),
    item: [folder]
  }, null, 2) + '\n';
}

export async function prepareKan82(workingDirectory: string) {
  const directory = join(workingDirectory, 'parentsos-kan82');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  if (!(await lstat(directory)).isDirectory()) throw new Error('A real fixture directory is required.');
  const run = randomUUID();
  const pdf = samplePdf(run);
  const files: Record<string, Buffer> = {
    'permission.pdf': pdf,
    'notice.jpg': await poster(run, false),
    'flyer.png': await poster(run, true),
    'rehearsals.xlsx': schedule(run),
    'unsupported.txt': Buffer.from('Synthetic text fixture'),
    'corrupt.png': Buffer.from('89504e470d0a1a0a0000', 'hex'),
    'oversized.pdf': Buffer.concat([pdf, Buffer.alloc(fileLimit + 1 - pdf.length, 32)])
  };
  const hashes = Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, sha256(bytes)]));
  const collectionPath = join(directory, 'KAN-82.postman_collection.json');
  const collection = await localCollection(run, pdf);
  // Keep the original generator receipt for safe refreshes, including pre-Free fixtures.
  // Neither Postman nor the HTTP harness reads it.
  const manifest = join(directory, 'run.json');
  const existing = await lstat(manifest).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  const safe = (info: Awaited<ReturnType<typeof lstat>>) => info.isFile() && info.nlink === 1;
  const priorCollection = await lstat(collectionPath).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (priorCollection && (!existing || !safe(priorCollection))) throw new Error('Unsafe local collection.');
  if (existing) {
    if (!safe(existing)) throw new Error('Unsafe fixture manifest.');
    const [previous] = JSON.parse(await readFile(manifest, 'utf8'));
    if (priorCollection && previous.collectionHash !== sha256(await readFile(collectionPath))) {
      throw new Error('Preserve the edited local collection before generating a new one.');
    }
    for (const name of Object.keys(files)) {
      const path = join(directory, name);
      if (!safe(await lstat(path)) || previous.kan82Hashes?.[name] !== sha256(await readFile(path))) {
        throw new Error('Fixture directory has changed. Preserve it and use a fresh directory.');
      }
    }
  }
  const options = { flag: existing ? 'w' : 'wx', mode: 0o600 };
  for (const [name, bytes] of Object.entries(files)) await writeFile(join(directory, name), bytes, options);
  await writeFile(collectionPath, collection, { flag: priorCollection ? 'w' : 'wx', mode: 0o600 });
  const data = { kan82Run: run, kan82Hashes: hashes, collectionHash: sha256(Buffer.from(collection)) };
  await writeFile(manifest, JSON.stringify([data], null, 2) + '\n', options);
  return { collectionPath, run };
}
