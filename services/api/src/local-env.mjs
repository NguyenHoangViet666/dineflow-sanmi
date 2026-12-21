import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function loadLocalEnv() {
  const localEnv = fileURLToPath(new URL('../.env.local', import.meta.url));
  if (existsSync(localEnv)) process.loadEnvFile(localEnv);
}
