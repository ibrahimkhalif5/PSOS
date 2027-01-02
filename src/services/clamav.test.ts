import { createServer } from 'node:net';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { expect, it } from 'vitest';
import { ClamAvScanner } from './clamav.js';
import { getClamAvPort } from '../config/uploads.js';

const data = Buffer.from('test');
const metadata = { size: data.length, sha256: createHash('sha256').update(data).digest('hex') };

it.each([
  ['stream: OK\0', 'clean'], ['stream: Example FOUND\0', 'rejected'],
  ['stream: Heuristics.Limits.Exceeded.MaxFileSize FOUND\0', 'error'],
  ['INSTREAM size limit exceeded. ERROR\0', 'error'], ['stream: OK', 'error'],
  ['stream: UNKNOWN\0', 'error'], ['', 'error']
])('requires a complete clamd verdict %#', async (reply, verdict) => {
  let received = Buffer.alloc(0);
  const server = createServer(socket => {
    socket.on('error', () => socket.destroy());
    socket.on('data', chunk => {
      received = Buffer.concat([received, Buffer.from(chunk)]);
      if (received.length >= 22 && reply) socket.end(reply);
    });
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No test port');
  try {
    const scanner = new ClamAvScanner(address.port, reply ? 2000 : 200);
    expect(await scanner.scan(Readable.from(data), metadata)).toBe(verdict);
    expect(received).toEqual(Buffer.concat([
      Buffer.from('zINSTREAM\0'), Buffer.from([0, 0, 0, 4]), data, Buffer.alloc(4)
    ]));
  } finally {
    server.close();
  }
});

it('validates the configured loopback scanner port', () => {
  expect(getClamAvPort({})).toBe(3310);
  expect(() => getClamAvPort({ CLAMAV_PORT: '0' })).toThrow();
  expect(() => getClamAvPort({ CLAMAV_PORT: '65536' })).toThrow();
});
