/**
 * Atomic JSON file read/write utilities
 */
import { readFileSync, writeFileSync, renameSync, unlinkSync, accessSync, mkdirSync, readdirSync, existsSync } from 'fs';
import { join, dirname, resolve } from 'path';

// Get the data directory - uses Electron's userData path when available, otherwise cwd
let _dataDir: string | undefined;

export function getDataDir(): string {
  if (_dataDir !== undefined) {
    return _dataDir;
  }

  // Check if Electron is available
  let isPackaged = false;
  let userDataPath = '';
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { app } = require('electron');
    isPackaged = Boolean(app?.isPackaged);
    userDataPath = app?.getPath?.('userData') || '';
  } catch {
    // Not in Electron main
  }

  if (!isPackaged && process.env.SWEET_DATA_DIR) {
    return process.env.SWEET_DATA_DIR;
  }

  _dataDir = userDataPath || process.cwd();
  return _dataDir!;
}

export function getDefaultWorkspaceDir(): string {
  return join(getDataDir(), 'workspace');
}

export function resolveEffectiveWorkspaceDir(
  settings?: { workspaceDir?: string; defaultWorkspace?: string },
  ensureExists = false
): string {
  const chosen = settings?.workspaceDir?.trim() || settings?.defaultWorkspace?.trim();
  const target = chosen ? resolve(chosen) : getDefaultWorkspaceDir();
  if (ensureExists) {
    mkdirSync(target, { recursive: true });
  }
  return target;
}

const APP_INTERNAL_ENTRIES = new Set([
  'config.json',
  'vault.json',
  'runs',
  'logs',
  'skills',
  'skill-manifests',
  'companies',
  'workspace',
  'starwire-cache.json',
]);

export function hasLegacyUserFilesInDataDir(): boolean {
  try {
    const dir = getDataDir();
    if (!existsSync(dir)) return false;
    const entries = readdirSync(dir);
    return entries.some((name) => !APP_INTERNAL_ENTRIES.has(name.toLowerCase()));
  } catch {
    return false;
  }
}

export function setDataDir(dir: string): void {
  _dataDir = dir;
}

export function readJson<T>(file: string, fallback: T): T {
  const filePath = join(getDataDir(), file);
  try {
    const content = readFileSync(filePath, 'utf-8');
    return JSON.parse(content) as T;
  } catch {
    return fallback;
  }
}

export async function writeJson<T>(file: string, data: T): Promise<void> {
  const dataDir = getDataDir();
  const filePath = join(dataDir, file);

  // Create parent directory if it doesn't exist
  const targetDir = dirname(filePath);
  try {
    accessSync(targetDir);
  } catch {
    mkdirSync(targetDir, { recursive: true });
  }

  // Write to temp file on the same filesystem to avoid EXDEV across drives
  const tempPath = `${filePath}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;

  try {
    const content = JSON.stringify(data, null, 2);
    writeFileSync(tempPath, content, 'utf-8');
    renameSync(tempPath, filePath);
  } finally {
    try {
      unlinkSync(tempPath);
    } catch {
      // Temp cleanup may fail if rename succeeded
    }
  }
}