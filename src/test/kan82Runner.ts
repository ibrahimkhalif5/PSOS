import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { basename, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { Script } from 'node:vm';
import type request from 'supertest';
import { expect } from 'vitest';
import { prepareKan82 } from './kan82Fixtures.js';

interface Item {
  name: string;
  event: { listen: string; script: { exec: string[] } }[];
  protocolProfileBehavior?: { disableCookies?: boolean };
  request: {
    method: string;
    url: string;
    header: { key: string; value: string }[];
    body?: { mode: string; formdata: { key: string; type: string; value: string; src: string; contentType: string }[] };
  };
}

// Execute only our checked-in tests against the injected loopback server. No Postman credentials,
// external requests or real scanner. This is a compatibility check, not the Postman runtime.
export async function runUploadCollection(root: string, owner: ReturnType<typeof request>,
  guest: ReturnType<typeof request>) {
  const first = await runOnce(root, owner, guest);
  // Keep the second batch outside the previous upload burst on the same household.
  await delay(16_000);
  const second = await runOnce(root, owner, guest);
  expect(second.run).not.toBe(first.run);
  expect(second.pdf).not.toBe(first.pdf);
  expect(second.xlsx).not.toBe(first.xlsx);
}

async function runOnce(root: string, owner: ReturnType<typeof request>, guest: ReturnType<typeof request>) {
  const { collectionPath, run } = await prepareKan82(root);
  const collection = JSON.parse(await readFile(collectionPath, 'utf8'));
  expect(collection.item).toHaveLength(1);
  expect(JSON.stringify(collection)).not.toContain('iterationData');
  const items: Item[] = collection.item.find((f: { name: string }) =>
    f.name === 'KAN-82 - Secure Household File Uploads').item;
  expect(items).toHaveLength(22);
  const vars = new Map<string, string>(collection.variable.map(
    ({ key, value }: { key: string; value: string }) => [key, value]
  ));
  expect(vars.get('kan82Run')).toBe(run);
  const replaceIn = (text: string) => text.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const value = vars.get(key);
    if (value === undefined) throw new Error('Undefined collection variable ' + key);
    return value;
  });
  let passed = 0;
  for (const item of items) {
    if (passed) await delay(4000);
    const execute = async (phase: string, response?: request.Response) => {
      const pm = {
        expect,
        variables: { get: (key: string) => vars.get(key), replaceIn },
        collectionVariables: {
          get: (key: string) => vars.get(key), unset: (key: string) => vars.delete(key),
          set: (key: string, value: string) => vars.set(key, value)
        },
        test(_name: string, check: () => void) { check(); passed++; },
        response: response && {
          to: { have: { status: (status: number) => expect(response.status, item.name).toBe(status) } },
          headers: { get: (name: string) => response.headers[name.toLowerCase()] },
          json: () => response.body,
          text: () => Buffer.isBuffer(response.body) ? response.body.toString('utf8') : response.text
        }
      };
      for (const event of item.event.filter(event => event.listen === phase)) {
        const script = new Script('(async () => {\n' + event.script.exec.join('\n') + '\n})()', { filename: item.name });
        await script.runInNewContext({ pm, TextEncoder, crypto: globalThis.crypto }, { timeout: 2000 });
      }
    };
    await execute('prerequest');
    const api = item.protocolProfileBehavior?.disableCookies ? guest : owner;
    const spec = item.request;
    const url = new URL(replaceIn(spec.url));
    expect(url.origin).toBe(vars.get('baseUrl'));
    const path = url.pathname + url.search;
    const call = spec.method === 'GET' ? api.get(path) : api.post(path);
    for (const header of spec.header) call.set(header.key, replaceIn(header.value));
    if (spec.body) {
      expect(spec.body.mode).toBe('formdata');
      for (const field of spec.body.formdata) {
        if (field.type === 'file') {
          expect(field.src).toMatch(/^parentsos-kan82\/[a-z]+\.[a-z]+$/);
          // Prepare bytes before sending. Early auth rejection can close the connection
          // while a file-backed Supertest request is still opening its stream.
          call.attach(field.key, await readFile(join(root, field.src)), {
            filename: basename(field.src), contentType: field.contentType
          });
        } else call.field(field.key, replaceIn(field.value));
      }
    }
    const before = passed;
    const response = await call.catch((error: NodeJS.ErrnoException) => {
      throw new Error(item.name + ' transport error ' + error.code);
    });
    await execute('test', response);
    expect(passed, item.name).toBeGreaterThan(before);
  }
  expect(passed).toBe(23);
  const xlsx = await readFile(join(root, 'parentsos-kan82', 'rehearsals.xlsx'));
  return { run, pdf: vars.get('kan82PdfSha256'), xlsx: createHash('sha256').update(xlsx).digest('hex') };
}
