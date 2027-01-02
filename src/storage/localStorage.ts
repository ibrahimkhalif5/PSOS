import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath, unlink } from 'node:fs/promises';
import { join, parse, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import {
  checkedRead, fileLimit, locationId, StorageCollision, storageTimeout, validateFile, validateRef, verifyBytes,
  type FileStorageService, type ObjectRef, type StoredFile
} from './fileStorage.js';

const project = fileURLToPath(new URL('../../', import.meta.url));
const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

async function privateDirectory(directory: string, create: boolean) {
  const root = parse(directory).root;
  const parts = directory.slice(root.length).split(sep);
  const fromProject = relative(await realpath(project), directory);
  if (!root || !parts.at(-1) || directory !== resolve(directory) ||
      (!fromProject.startsWith('..' + sep) && !parse(fromProject).root) ||
      parts.some(part => /^(public|static|wwwroot|htdocs|www)$/i.test(part)) ||
      (process.platform === 'win32' && (!/^[a-z]:\\$/i.test(root) ||
        parts.some(part => /[:. ]$|:/.test(part))))) {
    throw new Error('Unsafe private storage directory.');
  }
  let path = root;
  for (const part of parts) {
    path = join(path, part);
    if (create && path === directory) {
      await mkdir(path, { mode: 0o700 }).catch(error => {
        if (error.code !== 'EEXIST') throw error;
      });
    }
    const info = await lstat(path);
    if (!info.isDirectory() || info.isSymbolicLink() ||
        (path === directory && process.platform !== 'win32' &&
          ((info.mode & 0o077) !== 0 || info.uid !== process.getuid?.()))) {
      throw new Error('Storage requires a private, link-free directory.');
    }
  }
  if (relative(directory, await realpath(directory))) throw new Error('Unsafe storage alias.');
}

export class LocalStorage implements FileStorageService {
  readonly provider = 'local';
  readonly location: string;

  private constructor(private readonly directory: string) {
    this.location = locationId(directory);
  }

  static async create(directory: string) {
    await privateDirectory(directory, true);
    return new LocalStorage(directory);
  }

  private async path(ref: ObjectRef) {
    validateRef(ref);
    if (ref.version !== undefined) throw new Error('Unexpected local version.');
    await privateDirectory(this.directory, false);
    return join(this.directory, ref.key + '-' + ref.claim);
  }

  async put(ref: StoredFile, body: Readable) {
    validateFile(ref);
    const path = await this.path(ref);
    const handle = await open(path, 'wx', 0o600).catch(error => {
      if (error.code === 'EEXIST') throw new StorageCollision('Storage object already exists.');
      throw error;
    });
    try {
      await pipeline(body, verifyBytes(ref), handle.createWriteStream(),
        { signal: AbortSignal.timeout(storageTimeout) });
      return ref;
    } catch (error) {
      await handle.close();
      await unlink(path).catch(() => undefined); // The pending record also covers process crashes.
      throw error;
    }
  }

  private async safeOpen(ref: ObjectRef) {
    const path = await this.path(ref);
    const info = await lstat(path, { bigint: true }).catch(error => {
      if (!missing(error)) throw error;
    });
    if (!info) return null;
    if (!info.isFile() || info.nlink !== 1n || info.size > fileLimit) {
      throw new Error('Unsafe storage object.');
    }
    const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const current = await handle.stat({ bigint: true });
      // Windows lstat reports dev=0 even when the handle has a volume serial number.
      if (!current.isFile() || (process.platform !== 'win32' && current.dev !== info.dev) ||
          current.ino !== info.ino || current.nlink !== 1n || current.size !== info.size) {
        throw new Error('Storage object changed.');
      }
      return { handle, size: Number(info.size), path };
    } catch (error) {
      await handle.close();
      throw error;
    }
  }

  async stat(ref: ObjectRef) {
    const file = await this.safeOpen(ref);
    if (!file) return null;
    const hash = createHash('sha256');
    for await (const chunk of file.handle.createReadStream({ end: fileLimit })) hash.update(chunk);
    return { key: ref.key, claim: ref.claim, size: file.size, sha256: hash.digest('hex') };
  }

  async read(ref: StoredFile) {
    validateFile(ref);
    const file = await this.safeOpen(ref);
    if (!file) throw new Error('Missing storage object.');
    return checkedRead(file.handle.createReadStream(), ref);
  }

  async delete(ref: ObjectRef) {
    const file = await this.safeOpen(ref);
    if (!file) return;
    await file.handle.close();
    try {
      await unlink(file.path);
    } catch (error) {
      if (!missing(error)) throw error;
    }
  }
}
