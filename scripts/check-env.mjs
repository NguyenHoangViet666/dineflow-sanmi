import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const windows = process.platform === 'win32';
const options = { encoding: 'utf8', timeout: 8000, windowsHide: true };

function probe(command, args) {
  const result = windows && command.endsWith('.cmd')
    ? spawnSync(process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', command, ...args], options)
    : spawnSync(command, args, options);
  const stdout = (result.stdout ?? '').trim();
  const detail = (stdout || result.stderr?.trim() || '').split(/\r?\n/, 1)[0];
  return { ok: result.status === 0, stdout, detail };
}

function report(label, check, unavailable) {
  console.log(`${label}: ${check.ok ? `OK ${check.detail}` : unavailable}`);
}

const [nodeMajor, nodeMinor] = process.versions.node.split('.').map(Number);
const nodeOk = nodeMajor > 22 || (nodeMajor === 22 && nodeMinor >= 12);
const npm = probe(windows ? 'npm.cmd' : 'npm', ['--version']);
const git = probe('git', ['--version']);
const code = probe(windows ? 'code.cmd' : 'code', ['--version']);

console.log('DineFlow / SANMI - Environment check');
console.log('Platform:', process.platform, process.arch);
console.log('\nRequired to develop locally');
report('Node.js', { ok: nodeOk, detail: process.version }, `${process.version} (requires >=22.12.0)`);
report('npm', npm, 'NOT AVAILABLE');
report('Git', git, 'NOT AVAILABLE');

console.log('\nEditor');
report('Visual Studio Code (stable)', code, 'code CLI not available on PATH');

const defaultSdk = windows
  ? process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Android', 'Sdk')
  : process.platform === 'darwin'
    ? join(homedir(), 'Library', 'Android', 'sdk')
    : join(homedir(), 'Android', 'Sdk');
const sdk = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, defaultSdk]
  .find(candidate => candidate && existsSync(candidate));
const studioRoots = windows
  ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)']]
      .filter(Boolean)
      .map(base => join(base, 'Android', 'Android Studio', 'bin', 'studio64.exe'))
  : ['/Applications/Android Studio.app', '/opt/android-studio/bin/studio.sh', '/snap/bin/android-studio'];
const hasStudio = studioRoots.some(candidate => existsSync(candidate));
const suffix = windows ? '.exe' : '';
const adbInSdk = sdk && join(sdk, 'platform-tools', `adb${suffix}`);
const emulatorInSdk = sdk && join(sdk, 'emulator', `emulator${suffix}`);
const adbCommand = adbInSdk && existsSync(adbInSdk) ? adbInSdk : 'adb';
const emulatorCommand = emulatorInSdk && existsSync(emulatorInSdk) ? emulatorInSdk : 'emulator';

console.log('\nOptional Android tooling (Expo Go on a real device can run over Wi-Fi)');
console.log(`Android SDK: ${sdk ? 'FOUND' : 'not detected'}`);
console.log(`Android Studio: ${hasStudio ? 'FOUND' : 'not detected at standard locations'}`);
report('Java', probe('java', ['-version']), 'not available');

const avds = probe(emulatorCommand, ['-list-avds']);
if (avds.ok) {
  const count = avds.stdout ? avds.stdout.split(/\r?\n/).length : 0;
  console.log(`Android Emulator: FOUND; ${count} AVD(s) configured`);
} else {
  console.log('Android Emulator: could not list AVDs');
}

const adb = probe(adbCommand, ['version']);
report('ADB', adb, 'not available');
if (adb.ok) {
  const devices = probe(adbCommand, ['devices', '-l']);
  if (devices.ok) {
    const states = devices.stdout.split(/\r?\n/).slice(1).filter(Boolean);
    const ready = states.filter(line => /^\S+\s+device\b/.test(line)).length;
    console.log(`ADB devices: ${ready} ready, ${states.length - ready} not ready`);
  } else {
    console.log('ADB devices: could not list devices');
  }
}

if (!nodeOk || !npm.ok || !git.ok) process.exitCode = 1;
