import { Worker } from 'node:worker_threads';
import sharp from 'sharp';
import { validateManualSource, manualSourceLimits, type ManualSourceInput } from './source.js';

export const formats = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
} as const;

const failures = {
  VALIDATION_ERROR: [400, 'Invalid upload fields.'],
  APPROVAL_REQUIRED: [400, 'Approve the submission before uploading.'],
  PAYLOAD_TOO_LARGE: [413, 'Upload size or file count exceeds the limit.'],
  UNSUPPORTED_FILE_TYPE: [415, 'Use PDF, JPEG, PNG or XLSX with a matching file type.'],
  FILE_UNREADABLE: [422, 'File is empty, damaged or unreadable. Try manual entry.'],
  FILE_PASSWORD_PROTECTED: [422, 'Provide an unencrypted file or use manual entry.'],
  FILE_UNSAFE: [422, 'File failed safety checks. Use manual entry.'],
  SCANNER_UNAVAILABLE: [503, 'Scanning could not complete. Retry later or use manual entry.'],
  STORAGE_UNAVAILABLE: [503, 'File storage unavailable. Retry later.'],
  UPLOAD_TIMEOUT: [408, 'Upload timed out. Please retry.'],
  UPLOAD_LIMIT: [429, 'Too many requests. Retry later.']
} as const;

export class UploadError extends Error {
  constructor(readonly code: keyof typeof failures, readonly details?: Record<string, string>) {
    super(failures[code][1]);
  }
  get status() { return failures[this.code][0]; }
}

export type UploadContext = ManualSourceInput | { kind: 'file'; title?: string; submissionApproved: true };

export function uploadContext(fields: Record<string, string>): UploadContext {
  if (fields.submissionApproved !== 'true') throw new UploadError('APPROVAL_REQUIRED');
  const { kind, text, title } = fields;
  if (kind === 'file') {
    if (text !== undefined || (title !== undefined && (!title.trim() ||
        Array.from(title).length > manualSourceLimits.title || /\p{Surrogate}/u.test(title)))) {
      throw new UploadError('VALIDATION_ERROR');
    }
    return { kind, title, submissionApproved: true };
  }
  const result = validateManualSource({ kind, text, title, submissionApproved: true });
  if (!result.success) throw new UploadError('VALIDATION_ERROR', result.errors);
  return result.value;
}

export interface UploadFile { bytes: Buffer; displayName: string; contentType: string }

async function validateDocument(bytes: Buffer, format: 'pdf' | 'xlsx') {
  const dev = import.meta.url.endsWith('.ts');
  const worker = new Worker(new URL(dev ? './documentWorker.ts' : './documentWorker.js', import.meta.url), {
    workerData: { bytes: new Uint8Array(bytes), format }, env: {},
    execArgv: dev ? ['--experimental-strip-types', '--no-warnings'] : [],
    stdout: true, stderr: true, resourceLimits: { maxOldGenerationSizeMb: 128, stackSizeMb: 4 }
  });
  worker.stdout.resume();
  worker.stderr.resume();
  let timer: NodeJS.Timeout | undefined;
  try {
    const verdict = await new Promise<unknown>(resolve => {
      timer = setTimeout(() => resolve('unsafe'), 8000);
      worker.once('message', resolve);
      worker.once('error', () => resolve('invalid'));
      worker.once('exit', () => resolve('invalid'));
    });
    if (verdict === 'encrypted') throw new UploadError('FILE_PASSWORD_PROTECTED');
    if (verdict === 'unsafe') throw new UploadError('FILE_UNSAFE');
    if (verdict !== 'valid') throw new UploadError('FILE_UNREADABLE');
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}

export async function validateUpload({ bytes, displayName, contentType }: UploadFile) {
  if (!bytes.length) throw new UploadError('FILE_UNREADABLE');
  const ext = /\.([a-z0-9]+)$/i.exec(displayName)?.[1].toLowerCase();
  if (!ext || !Object.hasOwn(formats, ext) || formats[ext as keyof typeof formats] !== contentType) {
    throw new UploadError('UNSUPPORTED_FILE_TYPE');
  }
  if (displayName.length > 180 || /[\\/:*?"<>|\p{C}]/u.test(displayName) ||
      /^(\.| |(?:con|aux|prn|nul|com\d|lpt\d)\.)/i.test(displayName)) {
    throw new UploadError('VALIDATION_ERROR');
  }
  if (ext === 'pdf' || ext === 'xlsx') return validateDocument(bytes, ext);
  const png = ext === 'png';
  const signature = png
    ? bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
      bytes.subarray(-12).toString('hex') === '0000000049454e44ae426082'
    : bytes.subarray(0, 3).toString('hex') === 'ffd8ff' && bytes.subarray(-2).toString('hex') === 'ffd9';
  if (!signature) throw new UploadError('FILE_UNREADABLE');
  try {
    const image = sharp(bytes, { limitInputPixels: 20_000_000, failOn: 'warning' }).timeout({ seconds: 6 });
    const meta = await image.metadata();
    if (meta.format !== (png ? 'png' : 'jpeg') || (meta.pages ?? 1) !== 1) throw new Error();
    await image.stats();
  } catch {
    throw new UploadError('FILE_UNREADABLE');
  }
}
