import { createApp } from './app.mjs';

const port = Number(process.env.PORT ?? 5000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('Invalid PORT');
}
const app = createApp();
app.listen(port, '0.0.0.0', () => {
  console.log(`DineFlow skeleton API listening on port ${port}`);
  console.log(`Health: http://localhost:${port}/healthz`);
});
