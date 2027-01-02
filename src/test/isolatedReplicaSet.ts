import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import mongoose from 'mongoose';
import { afterAll, beforeAll } from 'vitest';

// Only a spawned, verified loopback replica set. Never use an application database URI.
export function useIsolatedReplicaSet() {
  let root: string;
  let child: ChildProcess;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'parentsos-replica-'));
    const server = createServer().listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No test port.');
    await new Promise<void>(resolve => server.close(() => resolve()));
    const name = 'test' + randomUUID().replaceAll('-', '');
    const host = '127.0.0.1:' + address.port;
    child = spawn(process.env.PARENTSOS_TEST_MONGOD!, [
      '--bind_ip', '127.0.0.1', '--port', String(address.port), '--dbpath', root,
      '--replSet', name, '--oplogSize', '50', '--logpath', join(root, 'test.log')
    ], { windowsHide: true, stdio: 'ignore' });
    await once(child, 'spawn');
    const uri = 'mongodb://' + host + '/isolated';
    const client = new mongoose.mongo.MongoClient(uri, { directConnection: true, serverSelectionTimeoutMS: 12000 });
    try {
      const admin = client.db('admin');
      const args = await admin.command({ getCmdLineOpts: 1 });
      if (!args.argv.includes(name) || !args.argv.includes(root)) throw new Error('Unexpected test server.');
      await admin.command({ replSetInitiate: { _id: name, members: [{ _id: 0, host }] } });
    } finally {
      await client.close();
    }
    await mongoose.connect(uri, { replicaSet: name, serverSelectionTimeoutMS: 12000 });
  }, 35000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (child?.pid && child.exitCode === null && !child.signalCode) {
      const stopped = once(child, 'exit');
      child.kill();
      await stopped;
    }
    if (root) await rm(root, { recursive: true, force: true, maxRetries: 5 });
  }, 15000);

  return () => root;
}
