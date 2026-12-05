import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { getCurrentFuseWire, FuseV1Options, FuseState } = require('@electron/fuses');

const STRICT_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'";

const rootDir = resolve(import.meta.dirname, '..');
const releaseDir = join(rootDir, 'release');
const unpackedDir = join(releaseDir, 'win-unpacked');
const resourcesDir = join(unpackedDir, 'resources');
const exePath = join(unpackedDir, 'SweeT Office.exe');
const asarPath = join(resourcesDir, 'app.asar');
const appDirPath = join(resourcesDir, 'app');
const portableExePath = join(releaseDir, 'SweeT Office 1.0.0.exe');
const nsisExePath = join(releaseDir, 'SweeT Office Setup 1.0.0.exe');

const results = [];
function record(check, pass, detail) {
  results.push({ check, status: pass ? 'PASS' : 'FAIL', detail });
}

function listAsarEntries(file) {
  const asar = require('@electron/asar');
  return asar.listPackage(file);
}

function walkDisk(dir, base = '') {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    out.push(rel);
    if (entry.isDirectory()) {
      out.push(...walkDisk(join(dir, entry.name), rel));
    }
  }
  return out;
}

function runSmoke(targetExe) {
  const proc = spawnSync(targetExe, ['--smoke-check'], {
    timeout: 45000,
    encoding: 'utf8',
    windowsHide: true,
  });
  let smoke = null;
  const line = (proc.stdout || '')
    .split(/\r?\n/)
    .find((l) => l.startsWith('SMOKE_CHECK_RESULT='));
  if (line) {
    try {
      smoke = JSON.parse(line.slice('SMOKE_CHECK_RESULT='.length));
    } catch {
      smoke = null;
    }
  }
  return { proc, smoke };
}

// (a) app.asar exists, resources/app does not
record('unpacked-dir', existsSync(unpackedDir) && existsSync(exePath), exePath);
record('asar-exists', existsSync(asarPath) && !existsSync(appDirPath), `app.asar=${existsSync(asarPath)}, appDir=${existsSync(appDirPath)}`);

// (b) Fuses check (all 9 fuses)
const expectedFuses = [
  ['RunAsNode', FuseV1Options.RunAsNode, FuseState.DISABLE],
  ['EnableCookieEncryption', FuseV1Options.EnableCookieEncryption, FuseState.ENABLE],
  ['EnableNodeOptionsEnvironmentVariable', FuseV1Options.EnableNodeOptionsEnvironmentVariable, FuseState.DISABLE],
  ['EnableNodeCliInspectArguments', FuseV1Options.EnableNodeCliInspectArguments, FuseState.DISABLE],
  ['EnableEmbeddedAsarIntegrityValidation', FuseV1Options.EnableEmbeddedAsarIntegrityValidation, FuseState.ENABLE],
  ['OnlyLoadAppFromAsar', FuseV1Options.OnlyLoadAppFromAsar, FuseState.ENABLE],
  ['GrantFileProtocolExtraPrivileges', FuseV1Options.GrantFileProtocolExtraPrivileges, FuseState.DISABLE],
  ['LoadBrowserProcessSpecificV8Snapshot', FuseV1Options.LoadBrowserProcessSpecificV8Snapshot, FuseState.DISABLE],
  ['WasmTrapHandlers', FuseV1Options.WasmTrapHandlers, FuseState.ENABLE],
];

if (existsSync(exePath)) {
  const wire = await getCurrentFuseWire(exePath);
  for (const [name, opt, expected] of expectedFuses) {
    const actual = wire[opt];
    record(`fuse:${name}`, actual === expected, `expected=${expected}, actual=${actual}`);
  }
} else {
  for (const [name] of expectedFuses) {
    record(`fuse:${name}`, false, 'exe missing');
  }
}

// (c) Required external resources
const requiredResources = [
  ['res:ffmpeg.exe', join(resourcesDir, 'bin', 'ffmpeg.exe')],
  ['res:ffprobe.exe', join(resourcesDir, 'bin', 'ffprobe.exe')],
  ['res:FFMPEG-LICENSE.txt', join(resourcesDir, 'bin', 'FFMPEG-LICENSE.txt')],
  ['res:_runtime/hide.cjs', join(resourcesDir, 'skills', '_runtime', 'hide.cjs')],
];
for (const [name, p] of requiredResources) {
  record(name, existsSync(p), p);
}

// (d) No .map, src/, or tests/ inside app.asar or resources
if (existsSync(asarPath)) {
  const asarEntries = listAsarEntries(asarPath);
  const mapFiles = asarEntries.filter((e) => e.endsWith('.map'));
  const srcOrTests = asarEntries.filter((e) => /(^|\/)(src|tests)(\/|$)/.test(e));
  record('asar:no-sourcemaps', mapFiles.length === 0, `count=${mapFiles.length}`);
  record('asar:no-src-tests', srcOrTests.length === 0, `count=${srcOrTests.length}`);
} else {
  record('asar:no-sourcemaps', false, 'app.asar missing');
  record('asar:no-src-tests', false, 'app.asar missing');
}

const diskFiles = walkDisk(resourcesDir);
const diskMaps = diskFiles.filter((e) => e.endsWith('.map'));
record('resources:no-sourcemaps', diskMaps.length === 0, `count=${diskMaps.length}`);

// (e) ASAR integrity tamper test on a temp copy
if (existsSync(unpackedDir) && existsSync(asarPath)) {
  const tamperDir = mkdtempSync(join(tmpdir(), 'sweet-tamper-'));
  try {
    cpSync(unpackedDir, tamperDir, { recursive: true });
    const tamperAsar = join(tamperDir, 'resources', 'app.asar');
    const tamperExe = join(tamperDir, 'SweeT Office.exe');
    const buf = readFileSync(tamperAsar);
    const flipIdx = Math.max(32, buf.length - 128);
    buf[flipIdx] = buf[flipIdx] ^ 0xff;
    writeFileSync(tamperAsar, buf);

    const { proc, smoke } = runSmoke(tamperExe);
    const refused = proc.status !== 0 || smoke === null || smoke.ok !== true;
    record(
      'asar:tamper-refused',
      refused,
      `exit=${proc.status}, hasSmoke=${smoke !== null}, smokeOk=${smoke?.ok ?? null}`
    );
  } finally {
    rmSync(tamperDir, { recursive: true, force: true });
  }
} else {
  record('asar:tamper-refused', false, 'unpacked build missing');
}

// (f) Launch untouched packaged exe with --smoke-check
if (existsSync(exePath)) {
  const { proc, smoke } = runSmoke(exePath);
  const wp = smoke?.webPreferences || {};
  record(
    'smoke:exit-0',
    proc.status === 0 && smoke !== null && smoke.ok === true,
    `exit=${proc.status}, hasResult=${smoke !== null}, ok=${smoke?.ok}`
  );
  record(
    'smoke:webPreferences',
    wp.contextIsolation === true && wp.sandbox === true && wp.nodeIntegration === false,
    `contextIsolation=${wp.contextIsolation}, sandbox=${wp.sandbox}, nodeIntegration=${wp.nodeIntegration}`
  );
  record('smoke:csp', smoke?.csp === STRICT_CSP, smoke?.csp || 'missing');
  record(
    'smoke:window.api',
    smoke?.invokeCount === 50 && smoke?.subscriptionCount === 4,
    `invoke=${smoke?.invokeCount}, subscriptions=${smoke?.subscriptionCount}`
  );
} else {
  record('smoke:exit-0', false, 'exe missing');
  record('smoke:webPreferences', false, 'exe missing');
  record('smoke:csp', false, 'exe missing');
  record('smoke:window.api', false, 'exe missing');
}

// (g) Portable & NSIS checks
if (existsSync(portableExePath)) {
  const { proc, smoke } = runSmoke(portableExePath);
  record(
    'portable:smoke',
    proc.status === 0 && (smoke === null || smoke.ok === true),
    `size=${statSync(portableExePath).size}, exit=${proc.status}, ok=${smoke?.ok ?? 'exit-0'}`
  );
} else {
  record('portable:smoke', false, 'portable exe missing');
}

if (existsSync(nsisExePath)) {
  record('nsis:produced', true, `size=${statSync(nsisExePath).size} bytes (${nsisExePath})`);
} else {
  record('nsis:produced', false, 'nsis installer missing');
}

console.table(results);
const failed = results.filter((r) => r.status === 'FAIL');
if (failed.length > 0) {
  console.error(`\nPackage verification FAILED (${failed.length} failed checks).`);
  process.exit(1);
}
console.log(`\nPackage verification PASSED (${results.length} checks).`);
