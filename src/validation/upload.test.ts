import { expect, it } from 'vitest';
import sharp from 'sharp';
import { samplePdf, sampleWorkbook } from '../test/uploadFixtures.js';
import { formats, uploadContext, validateUpload } from './upload.js';

function check(ext: keyof typeof formats, bytes: Buffer) {
  return validateUpload({ displayName: 'schedule.' + ext, bytes, contentType: formats[ext] });
}

it('accepts a structured PDF and rejects damaged trailers', async () => {
  await check('pdf', samplePdf());
  await expect(check('pdf', samplePdf().subarray(0, -10))).rejects.toMatchObject({ code: 'FILE_UNREADABLE' });
}, 15000);

it('accepts a spreadsheet package with connected workbook and sheet', async () => {
  await check('xlsx', sampleWorkbook());
});

it('rejects unsafe, malformed and encrypted spreadsheets', async () => {
  const invalid: Record<string, string>[] = [{ 'xl/vbaProject.bin': 'test' }, { '../outside': 'test' },
    { 'xl/workbook.xml': '<invalid>' }, { 'xl/_rels/workbook.xml.rels': '<broken/>' }];
  for (const extra of invalid) {
    await expect(check('xlsx', sampleWorkbook(extra))).rejects.toThrow();
  }
  const encrypted = Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.from('EncryptedPackage', 'utf16le')]);
  await expect(check('xlsx', encrypted)).rejects.toMatchObject({ code: 'FILE_PASSWORD_PROTECTED' });
});

it('decodes JPEG and PNG, rejecting empty, truncated or mismatched files', async () => {
  const image = sharp({ create: { width: 16, height: 12, channels: 3, background: 'blue' } });
  const png = await image.png().toBuffer();
  const jpeg = await image.jpeg().toBuffer();
  await check('png', png);
  await check('jpg', jpeg);
  await check('jpeg', jpeg);
  for (const bytes of [Buffer.alloc(0), png.subarray(0, 30), jpeg]) {
    await expect(check('png', bytes)).rejects.toMatchObject({ code: 'FILE_UNREADABLE' });
  }
  await expect(check('jpg', jpeg.subarray(0, -30))).rejects.toThrow();
  await expect(validateUpload({ bytes: png, displayName: 'unsafe.png', contentType: 'image/jpeg' }))
    .rejects.toMatchObject({ code: 'UNSUPPORTED_FILE_TYPE' });
});

it('enforces approval, note and title boundaries and file-only context', () => {
  const base = { kind: 'file', submissionApproved: 'true' };
  expect(uploadContext({ ...base, title: 'x'.repeat(200) }).kind).toBe('file');
  expect(() => uploadContext({ ...base, title: 'x'.repeat(201) })).toThrow();
  expect(() => uploadContext({ ...base, text: 'extra' })).toThrow();
  expect(() => uploadContext({ ...base, submissionApproved: 'True' })).toThrow();
  expect(() => uploadContext({ ...base, kind: 'note', text: 'x'.repeat(5001) })).toThrow();
});
