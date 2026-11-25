import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.mjs';
import { createCustomerFiles } from '../src/customer-files.mjs';

async function withServer(check, options) {
  const server = createApp(options);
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

test('serves the customer pages on the API origin with an explicit mode', async () => {
  const root = fileURLToPath(new URL('../../../apps/customer-web/public/home/', import.meta.url));
  const customerFiles = createCustomerFiles(root);
  await withServer(async (base) => {
    const entry = await fetch(base + '/', { redirect: 'manual' });
    assert.equal(entry.status, 302);
    assert.equal(entry.headers.get('Location'), '/home/');

    const index = await fetch(base + '/home/');
    assert.equal(index.status, 200);
    assert.match(await index.text(), /<title>SANMI/);

    const booking = await fetch(base + '/home/dat-ban.html');
    assert.equal(booking.status, 200);
    const html = await booking.text();
    assert.match(html, /<meta name="sanmi-reservation-mode" content="api">/);
    assert.doesNotMatch(html, /<meta name="sanmi-reservation-mode" content="demo">/);

    const css = await fetch(base + '/home/styles.css', { method: 'HEAD' });
    assert.match(css.headers.get('Content-Type'), /^text\/css/);
    assert.equal(await css.text(), '');

    const missing = await fetch(base + '/home/reservations.sqlite');
    assert.equal(missing.status, 404);
  }, { customerFiles });
});
