import { spawnSync } from 'node:child_process';
import { existsSync, cpSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const windows = process.platform === 'win32';
const npx = windows ? 'npx.cmd' : 'npx';
const npm = windows ? 'npm.cmd' : 'npm';

function run(cmd, args) {
  console.log(`> ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: windows });
  if (r.status !== 0) throw new Error(`Command failed (exit ${r.status}): ${cmd}`);
}

function namePackage(dir, name) {
  const jsonPath = join(root, dir, 'package.json');
  const pkg = JSON.parse(readFileSync(jsonPath, 'utf8'));
  pkg.name = name;
  pkg.private = true;
  writeFileSync(jsonPath, JSON.stringify(pkg, null, 2) + '\n');
}

const mobile = 'apps/waiter-mobile';
if (!existsSync(join(root, mobile, 'package.json'))) {
  console.log('Create official Expo blank TypeScript scaffold...');
  run(npx, ['--yes', 'create-expo-app@latest', mobile, '--template', 'blank-typescript', '--no-install']);
  cpSync(join(root, 'templates/waiter/App.tsx'), join(root, mobile, 'App.tsx'));
  cpSync(join(root, 'templates/waiter/.env.example'), join(root, mobile, '.env.example'));
} else {
  console.log('Expo project already exists, preserving existing source.');
}
namePackage(mobile, '@sanmi/waiter-mobile');

for (const [name, template] of [['customer-web', 'customer-App.tsx'], ['staff-web', 'staff-App.tsx']]) {
  const dir = `apps/${name}`;
  if (!existsSync(join(root, dir, 'package.json'))) {
    console.log(`Create official Vite React TS scaffold: ${name}`);
    run(npm, ['create', 'vite@latest', dir, '--', '--template', 'react-ts']);
    cpSync(join(root, 'templates/web', template), join(root, dir, 'src', 'App.tsx'));
    cpSync(join(root, 'templates/web/index.css'), join(root, dir, 'src', 'index.css'));
    cpSync(join(root, 'templates/web/.env.example'), join(root, dir, '.env.example'));
  } else {
    console.log(`${name} already exists, preserving source.`);
  }
  namePackage(dir, `@sanmi/${name}`);
}

console.log('Installing workspace dependencies (requires internet)...');
run(npm, ['install']);
console.log('\nBootstrap completed. Start API, web apps, and mobile in separate terminals.');
