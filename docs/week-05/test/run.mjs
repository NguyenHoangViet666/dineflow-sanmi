// Run from npm at the repository root. Every invocation creates a new QA directory.
// Android device actions are separate from the exported Android bundle checks.
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mysqlOptions } from '../../../services/api/src/database.mjs';

const npm = process.env.npm_execpath;
if (!npm) throw Error('Chạy npm run test:week5 từ thư mục gốc.');
if (process.env.SANMI_QA_ENV) process.loadEnvFile(process.env.SANMI_QA_ENV);
const db = mysqlOptions(process.env.SANMI_MYSQL_TEST_URL);
if (!/^sanmi_test[a-z0-9_]{0,27}$/.test(db.database)) throw Error('Cần tiền tố sanmi_test riêng cho QA.');
createRequire(import.meta.url).resolve('playwright-core');

const root = process.cwd();
const week7 = process.argv.includes('--week7');
const week6 = week7 || process.argv.includes('--week6');
const dir = mkdtempSync(join(tmpdir(), week7 ? 'sanmi-week7-' : week6 ? 'sanmi-week6-' : 'sanmi-week5-'));
const evidence = join(dir,'evidence');
mkdirSync(evidence);
console.log('QA ' + dir);
const env = {
  ...process.env, CI:'1', EXPO_OFFLINE:'1', EXPO_NO_DOTENV:'1',
  PLAYWRIGHT_PACKAGE:'playwright-core', SANMI_BROWSER:'msedge', SANMI_EVIDENCE:evidence,
  STAFF_WEB:join(dir,'staff-web'), CUSTOMER_WEB:join(dir,'customer-web'), WAITER_WEB:join(dir,'waiter-web'),
};
if (!env.CHROME_PATH && process.platform === 'win32') {
  const chrome = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA]
    .filter(Boolean).map(root => join(root, 'Google', 'Chrome', 'Application', 'chrome.exe')).find(existsSync);
  if (chrome) env.CHROME_PATH = chrome;
}
delete env.SANMI_MYSQL_URL;
delete env.SANMI_DEMO_PASSWORD;
const builds = ['Node.js ' + process.version + ' · ' + process.platform + ' · ' + process.arch];
function run(label, args, { cwd = root, extra = {}, log, expected } = {}) {
  console.log('> ' + label);
  const start = Date.now();
  const result = spawnSync(process.execPath, args, { cwd, env:{ ...env, ...extra },
    windowsHide:true, encoding:'utf8', maxBuffer:16*1024*1024 });
  const clean = s => (s || '').replaceAll(root, '<repo>').replaceAll(dir,'<qa>')
    .replaceAll(root.replaceAll('\\','/'),'<repo>').replaceAll(dir.replaceAll('\\','/'),'<qa>')
    .replaceAll(relative(join(root,'apps','staff-web'),dir).replaceAll('\\','/'),'<qa>')
    .replace(/\x1b\[[0-9;]*m/g,'');
  const stdout = clean(result.stdout);
  writeFileSync(join(dir,label+'.txt'),stdout + clean(result.stderr));
  if (result.error || result.status !== 0) {
    console.error((stdout + clean(result.stderr)).slice(-2000));
    throw (result.error || Error(label + ' exit ' + result.status));
  }
  if (expected !== undefined) {
    const groups = stdout.split(/\r?\n/).filter(line => /\bPASS (?!\d+\/)/.test(line)).length;
    if (groups !== expected) throw Error(label + ' • chạy ' + groups + '/' + expected + ' nhóm');
  }
  if (log) writeFileSync(join(evidence,log + '.txt'),stdout);
  else {
    builds.push('PASS ' + label + ' · ' + (Date.now() - start) + ' ms');
    builds.push(...stdout.split(/\r?\n/).filter(line => /bundled |index-.*\.js|built in|\.hbc |errors? and |warnings? and |\.bundle\./i.test(line)).slice(-4));
  }
}
run('test-state',[npm,'run','test:state'],{log:'state-tests'});
run('test-mysql',[npm,'run','test:smoke'],{log:'automated-tests'});
for (const name of ['customer','waiter']) {
  run(name+'-typecheck',[npm,'run','typecheck','--workspace','@sanmi/'+name+'-mobile']);
}
run('staff-lint',[npm,'run','lint','--workspace','@sanmi/staff-web']);
run('staff-web',[npm,'run','build','--workspace','@sanmi/staff-web','--','--outDir',env.STAFF_WEB],
  {extra:{ VITE_API_BASE_URL:'http://127.0.0.1:5001' }});
for (const [name,port] of [['customer',5003],['waiter',5002]]) {
  for (const platform of ['web','android']) {
    const label = name+'-'+platform;
    const base = platform === 'web' ? 'http://127.0.0.1:'+port : 'http://127.0.0.1:5005';
    run(label,[join(root,'node_modules/expo/bin/cli'),'export','--platform',platform,'--max-workers','1','--output-dir',join(dir,label)],
      {cwd:join(root,'apps',name+'-mobile'),extra:{ EXPO_PUBLIC_API_URL:base }});
  }
}
writeFileSync(join(evidence,'build-results.txt'),builds.join('\n')+'\n');
const cases = [
  ['customer-results',['docs/week-05/test/qa.mjs','customer'],10],
  ['waiter-results',['docs/week-05/test/qa.mjs','waiter'],7],
  ['staff-results',['--test','apps/staff-web/test/week4.browser.mjs'],6],
  ['guest-state',['docs/week-05/test/browser.mjs','guest'],9],
  ['staff-state',['docs/week-05/test/browser.mjs','staff'],7],
  ['tablet-state',['docs/week-05/test/browser.mjs','tablet'],10],
];
if (week6) cases.push(['integration',['docs/week-06/flow.mjs'],7]);
if (week7) cases.push(['live',['docs/week-07/live.mjs'],5]);
for (const [label,args,expected] of cases) run(label,args,{log:label,expected});
console.log('PASS ' + cases.reduce((n,[,,count])=>n+count,0) + ' nhóm trình duyệt. Minh chứng tại ' + evidence);
