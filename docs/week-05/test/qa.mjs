// Dedicated disposable MySQL schema per browser suite. Never seed the demo or production database.
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { createTestDatabase } from '../../../services/api/test/mysql-fixture.mjs';
import { createOperationsService } from '../../../services/api/src/operations.mjs';
import { createReservationService } from '../../../services/api/src/reservations.mjs';
import { createApp } from '../../../services/api/src/app.mjs';
import { createCustomerFiles } from '../../../services/api/src/customer-files.mjs';
import { createMenuCatalog } from '../../../services/api/src/menu.mjs';
import { createCatalog } from '../../../services/api/src/catalog.mjs';
import { createDiningRoutes } from '../../../services/api/src/dining.mjs';

export const evidence = process.env.SANMI_EVIDENCE || fileURLToPath(new URL('../evidence/', import.meta.url));
export const host = '127.0.0.1';
export const site = 'http://' + host + ':5173';

export async function withQA(port, webRoot, task, { clock, mobileRoot, waiterRoot } = {}) {
  const cleanup = [];
  const fixture = { after(fn) { cleanup.unshift(fn); } };
  const serve = async (server, port) => {
    server.listen(port, host);
    await once(server,'listening');
    fixture.after(() => new Promise(done => {
      server.close(done);
      server.closeAllConnections();
    }));
  };
  try {
    await mkdir(evidence, { recursive: true });
    const { database } = await createTestDatabase(fixture);
    const password = randomUUID();
    const root = fileURLToPath(new URL('../../../apps/customer-web/public/home/', import.meta.url));
    const operations = await createOperationsService({ database, clock, demoPassword: password });
    const reservations = createReservationService({ database, clock });
    const catalog = await createCatalog(database, createMenuCatalog(root));
    const dining = createDiningRoutes(database, catalog, clock);
    const app = () => createApp({ reservations, operations, dining, menu: catalog.publicMenu,
      customerFiles: createCustomerFiles(root) });
    await serve(app(), port);
    if (mobileRoot) await serve(app(), 5003);
    if (waiterRoot) await serve(app(), 5002);
    for (const [folder, webPort] of [[webRoot, 5173], [mobileRoot, 8082], [waiterRoot, 8081]]) {
      if (!folder) continue;
      const files = createCustomerFiles(resolve(folder));
      await serve(createServer(async (req,res) => {
        if (!await files(req, res, '/home' + new URL(req.url, site).pathname)) res.writeHead(404).end();
      }), webPort);
    }
    const api = 'http://' + host + ':' + port;
    const tokens = {};
    const call = async (role, path, body, method = body ? 'POST' : 'GET') => {
      if (role && !tokens[role]) tokens[role] = (await call(null, '/auth/login', { username:role, password })).token;
      const response = await fetch(api + '/api/v1' + path, {
        method, body: body ? JSON.stringify(body) : undefined,
        headers: { ...(role ? { Authorization: 'Bearer ' + tokens[role] } : {}),
          ...(body ? { 'Content-Type':'application/json', 'Idempotency-Key':randomUUID() } : {}) },
      });
      if (!response.ok) throw new Error(path + ' returned ' + response.status);
      return response.status === 204 ? null : response.json();
    };
    await task({ api, call, database, password, site, evidence });
  } finally {
    for (const action of cleanup) await action();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const waiter = process.argv[2] === 'waiter';
  if (!waiter && process.argv[2] !== 'customer') throw Error('Use waiter or customer');
  const filename = waiter ? 'apps/waiter-mobile/test/week-04.cjs' : 'docs/week-04/customer-qa.cjs';
  const webRoot = waiter ? process.env.WAITER_WEB : process.env.CUSTOMER_WEB;
  if (!webRoot) throw Error('Set WAITER_WEB or CUSTOMER_WEB to an exported app');
  await withQA(waiter ? 5002 : 5003, waiter ? null : webRoot, async ({ api, password }) => {
    const child = spawn(process.execPath, [filename], { windowsHide: true, stdio:'inherit', env:{
      ...process.env, SANMI_DEMO_PASSWORD:password, SANMI_QA:'1', WAITER_EVIDENCE:evidence,
      WAITER_WEB_PORT:'5173', SANMI_GUEST_QA:'1', SANMI_GUEST_QA_API:api, SANMI_GUEST_QA_MOBILE:site,
      SANMI_EVIDENCE:evidence,
    }});
    const [status] = await once(child, 'exit');
    if (status !== 0) throw Error('Browser suite failed');
  });
}
