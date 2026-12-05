import { existsSync, mkdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const rootDir = resolve(import.meta.dirname, '..');
const exePath = join(rootDir, 'release', 'win-unpacked', 'SweeT Office.exe');
const outDir = join(rootDir, 'release', 'screenshots');

if (!existsSync(exePath)) {
  console.error(`Packaged executable not found: ${exePath}`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });

const proc = spawnSync(exePath, [`--capture-screenshots=${outDir}`], {
  timeout: 45000,
  encoding: 'utf8',
  windowsHide: true,
  env: { ...process.env, SWEET_TEST_HOOKS: '1' },
});

if (proc.status !== 0) {
  console.error(`Screenshot capture failed with exit code ${proc.status}`);
  if (proc.stderr) console.error(proc.stderr);
  process.exit(proc.status || 1);
}

const expected = [
  'companies-dark.png',
  'companies-light.png',
  'departments-dark.png',
  'departments-light.png',
  'approval-dark.png',
  'approval-light.png',
  'skills-dark.png',
  'skills-light.png',
];

const summary = expected.map((name) => {
  const full = join(outDir, name);
  const ok = existsSync(full) && statSync(full).size > 1000;
  return { file: name, status: ok ? 'PASS' : 'FAIL', bytes: existsSync(full) ? statSync(full).size : 0 };
});

console.table(summary);
if (summary.some((s) => s.status === 'FAIL')) {
  process.exit(1);
}
console.log(`Saved 6 RTL 1366x768 screenshots to ${outDir}`);
