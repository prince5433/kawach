import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../app.js';

test('production serves deep QR links while preserving API and asset errors', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'kawach-deploy-test-'));
  await writeFile(path.join(directory, 'index.html'), '<!doctype html><div id="root">Kawach</div>');
  const server = createApp({ serveFrontend: true, frontendDirectory: directory }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    assert.ok(path.resolve(directory).startsWith(path.resolve(tmpdir()) + path.sep + 'kawach-deploy-test-'));
    await rm(directory, { recursive: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const route of ['/', '/login', '/print/507f1f77bcf86cd799439011']) {
    const res = await fetch(base + route);
    assert.equal(res.status, 200);
    assert.match(await res.text(), /id="root"/);
  }
  const missingAPI = await fetch(base + '/api/missing');
  assert.equal(missingAPI.status, 404);
  assert.match(missingAPI.headers.get('content-type'), /json/);
  assert.equal((await fetch(base + '/assets/missing.js')).status, 404);
});
