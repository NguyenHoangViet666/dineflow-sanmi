import { createCatalog } from './catalog.mjs';
import { createDiningRoutes } from './dining.mjs';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.mjs';
import { createCustomerFiles } from './customer-files.mjs';
import { openDatabase } from './database.mjs';
import { loadLocalEnv } from './local-env.mjs';
import { createMenuCatalog } from './menu.mjs';
import { createOperationsService } from './operations.mjs';
import { createReservationService } from './reservations.mjs';

loadLocalEnv();
const port = Number(process.env.PORT ?? 5000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('Invalid PORT');
}

const host = process.env.SANMI_BIND_HOST || '0.0.0.0';
const customerRoot = fileURLToPath(new URL('../../../apps/customer-web/public/home/', import.meta.url));
const customerFiles = createCustomerFiles(customerRoot);
const menu = createMenuCatalog(customerRoot);
const database = await openDatabase(process.env.SANMI_MYSQL_URL);
try {
  const reservations = createReservationService({ database });
  const operations = await createOperationsService({ database, demoPassword: process.env.SANMI_DEMO_PASSWORD });
  const catalog = await createCatalog(database, menu);
  const dining = createDiningRoutes(database, catalog);
  const app = createApp({ reservations, customerFiles, operations, dining, menu: catalog.publicMenu });
  app.listen(port, host);
  await once(app, 'listening');
  const displayHost = host === '0.0.0.0' ? '127.0.0.1' : host;
  console.log('DineFlow API with MySQL listening on port ' + port);
  console.log('SANMI customer web: http://' + displayHost + ':' + port + '/home/');
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => app.close());
  }
  await once(app, 'close');
} finally {
  await database.close();
}
