import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../src/app.mjs';

async function withServer(check) {
  const server = createApp();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await check(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  }
}

test('health endpoint reports skeleton mode', async () => {
  await withServer(async (base) => {
    const r = await fetch(base + '/healthz');
    assert.equal(r.status, 200);
    assert.equal((await r.json()).mode, 'week1-skeleton');
  });
});

test('info route identifies SANMI; unknown route returns 404', async () => {
  await withServer(async (base) => {
    const info = await fetch(base + '/api/v1/info');
    assert.equal((await info.json()).restaurant, 'SANMI');
    const missing = await fetch(base + '/api/v1/not-implemented');
    assert.equal(missing.status, 404);
  });
});

test('allows Expo web on loopback without opening CORS to arbitrary origins', async () => {
  await withServer(async (base) => {
    for (const origin of ['http://localhost:8081', 'http://127.0.0.1:8081']) {
      const response = await fetch(base + '/healthz', { headers: { origin } });
      assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
    }
    const external = await fetch(base + '/healthz', {
      headers: { origin: 'http://example.com:8081' }
    });
    assert.equal(external.headers.get('Access-Control-Allow-Origin'), null);
  });
});
