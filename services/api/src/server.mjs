import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.mjs';
import { createCustomerFiles } from './customer-files.mjs';
import { createReservationService } from './reservations.mjs';

const port = Number(process.env.PORT ?? 5000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('Invalid PORT');
}

const host = process.env.SANMI_BIND_HOST || '0.0.0.0';
const configuredPath = process.env.SANMI_RESERVATIONS_DB;
const databasePath = configuredPath
  ? configuredPath === ':memory:' ? configuredPath : resolve(configuredPath)
  : fileURLToPath(new URL('../.local/reservations.sqlite', import.meta.url));
const customerRoot = fileURLToPath(new URL('../../../apps/customer-web/public/home/', import.meta.url));
const customerFiles = createCustomerFiles(customerRoot);
if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true });

const reservations = createReservationService({ databasePath });
const app = createApp({ reservations, customerFiles });
app.once('close', () => reservations.close());

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => app.close());
}

app.listen(port, host, () => {
  const displayHost = host === '0.0.0.0' ? '127.0.0.1' : host;
  console.log('DineFlow API listening on port ' + port);
  console.log('SANMI customer web: http://' + displayHost + ':' + port + '/home/');
});
