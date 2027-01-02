import { createHash } from 'node:crypto';
import { connect } from 'node:net';
import type { Readable } from 'node:stream';
import { fileLimit, type FileMetadata } from '../storage/fileStorage.js';
import type { MalwareScanner } from './attachmentLifecycle.js';

export class ClamAvScanner implements MalwareScanner {
  constructor(private readonly port: number, private readonly timeoutMs = 20_000) {}

  async scan(stream: Readable, metadata: FileMetadata): ReturnType<MalwareScanner['scan']> {
    const socket = connect({ host: '127.0.0.1', port: this.port });
    const timeout = setTimeout(() => socket.destroy(new Error('Scan timed out')), this.timeoutMs);
    const write = (data: Buffer) => new Promise<void>((resolve, reject) => {
      socket.write(data, error => error ? reject(error) : resolve());
    });
    let complete = false;
    let reply = '';
    const result = new Promise<'clean' | 'rejected' | 'error'>(resolve => {
      socket.on('error', () => resolve('error'));
      socket.on('close', () => resolve('error'));
      socket.on('data', data => {
        reply += data.toString('latin1');
        if (!complete || reply.length > 1024) return resolve('error');
        if (!reply.includes('\0')) return;
        if (reply === 'stream: OK\0') return resolve('clean');
        if (/^stream: [^\0\r\n]+ FOUND\0$/.test(reply) && !/Limits\.Exceeded/i.test(reply)) {
          return resolve('rejected');
        }
        resolve('error');
      });
    });
    async function send() {
      await write(Buffer.from('zINSTREAM\0'));
      let size = 0;
      const hash = createHash('sha256');
      for await (const chunk of stream) {
        size += chunk.length;
        if (size > metadata.size || size > fileLimit) throw new Error('Invalid scan length.');
        hash.update(chunk);
        for (let i = 0; i < chunk.length; i += 65536) {
          const part = chunk.subarray(i, i + 65536);
          const header = Buffer.alloc(4);
          header.writeUInt32BE(part.length);
          await write(Buffer.concat([header, part]));
        }
      }
      if (!size || size !== metadata.size || hash.digest('hex') !== metadata.sha256) {
        throw new Error('Incomplete scan input.');
      }
      complete = true;
      await write(Buffer.alloc(4));
      return result;
    }
    try {
      return await Promise.race([send(), result]);
    } catch {
      return 'error';
    } finally {
      clearTimeout(timeout);
      socket.destroy();
      stream.destroy();
    }
  }
}
