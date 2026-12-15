/**
 * Skills runtime and discovery for SweeT Office
 */
import { join, resolve } from 'path';
import { readdirSync, readFileSync, existsSync, renameSync, mkdirSync, cpSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
import type { ArchivedSkillGroup, ArchivedSkillItem } from '../shared/contracts';

// Parse YAML frontmatter including single-line and multi-line folded/literal block scalars
function parseFrontmatter(content: string): Record<string, string> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content);
  if (!match) return {};
  const data: Record<string, string> = {};
  const lines = match[1].split(/\r?\n/);
  let currentKey = '';
  let blockMode: '' | '|' | '>' = '';
  let buffer: string[] = [];

  const flush = () => {
    if (!currentKey) return;
    const joined = blockMode === '|'
      ? buffer.join('\n')
      : buffer.map((l) => l.trim()).filter(Boolean).join(' ');
    data[currentKey] = joined.trim().replace(/^["']|["']$/g, '');
    currentKey = '';
    blockMode = '';
    buffer = [];
  };

  for (const line of lines) {
    if (currentKey && (/^\s+/.test(line) || line.trim() === '')) {
      buffer.push(line.replace(/^\s+/, ''));
      continue;
    }
    const keyMatch = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!keyMatch) continue;
    flush();
    const key = keyMatch[1].trim();
    const rest = keyMatch[2].trim();
    if (rest === '|' || rest === '|-' || rest === '>' || rest === '>-') {
      currentKey = key;
      blockMode = rest.startsWith('|') ? '|' : '>';
      buffer = [];
    } else if (rest === '') {
      currentKey = key;
      blockMode = '>';
      buffer = [];
    } else {
      data[key] = rest.replace(/^["']|["']$/g, '');
    }
  }
  flush();
  return data;
}

/**
 * Settings interface for skills configuration
 */
export interface SkillsSettings {
  dir?: string;
  enabled?: boolean;
  autoApprove?: boolean;
}

/**
 * Skill information extracted from SKILL.md frontmatter
 */
export interface SkillInfo {
  name: string;
  dirName?: string;
  description: string;
  version?: string;
  author?: string;
  enabled?: boolean;
  risk?: 'auto' | 'ask' | 'deny';
  [key: string]: unknown;
}

/**
 * Resolve the skills directory from settings
 * @param setting - The skills settings object
 * @returns The resolved path to the skills directory
 */
function isPackagedApp(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { app } = require('electron');
    return Boolean(app?.isPackaged);
  } catch {
    return false;
  }
}

export function resolveResourcePaths(
  isPackaged: boolean = isPackagedApp(),
  resourcesPath: string | undefined = process.resourcesPath,
  devRoot: string = process.cwd()
): {
  binDir: string;
  ffmpegPath: string;
  ffprobePath: string;
  skillsDir: string;
  runtimeDir: string;
} {
  const base = isPackaged && resourcesPath ? resourcesPath : join(devRoot, 'resources');
  const binDir = join(base, 'bin');
  const skillsDir = join(base, 'skills');
  const runtimeDir = join(skillsDir, '_runtime');
  const ext = process.platform === 'win32' ? '.exe' : '';
  return {
    binDir,
    ffmpegPath: join(binDir, `ffmpeg${ext}`),
    ffprobePath: join(binDir, `ffprobe${ext}`),
    skillsDir,
    runtimeDir,
  };
}

export function resolveSkillsDir(setting: SkillsSettings): string {
  if (setting?.dir && existsSync(setting.dir)) {
    const entries = readdirSync(setting.dir, { withFileTypes: true }).filter((e) => e.isDirectory());
    if (entries.length > 0) return resolve(setting.dir);
  }
  return resolveResourcePaths().skillsDir;
}

/**
 * Scan a skills directory and read SKILL.md frontmatter
 * @param dir - The directory to scan for skills
 * @returns Array of skill information objects
 */
export function scanSkills(dir: string): SkillInfo[] {
  try {
    const entries = readdirSync(dir, { withFileTypes: true });
    const skills: SkillInfo[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('_') || entry.name.startsWith('.')) continue;

      const skillDir = join(dir, entry.name);
      const skillMdPath = join(skillDir, 'SKILL.md');

      try {
        const content = readFileSync(skillMdPath, 'utf-8');
        const data = parseFrontmatter(content);

        if (data.name && data.description) {
          skills.push({
            ...data,
            name: data.name,
            dirName: entry.name,
            description: data.description,
            version: data.version,
            author: data.author,
            enabled: data.enabled !== 'false',
            risk: (data.risk as SkillInfo['risk']) || 'ask',
          });
        }
      } catch {
        // Skip if SKILL.md is missing or invalid
        continue;
      }
    }

    return skills;
  } catch {
    return [];
  }
}

const SAFE_ARCHIVE_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;

function readArchivedSkillItem(skillDir: string, dirName: string, group: string): ArchivedSkillItem {
  const skillMdPath = join(skillDir, 'SKILL.md');
  let name = dirName;
  let description = '';
  let version = '1.0.0';
  try {
    if (existsSync(skillMdPath)) {
      const data = parseFrontmatter(readFileSync(skillMdPath, 'utf-8'));
      if (data.name) name = data.name;
      if (data.description) description = data.description;
      if (data.version) version = data.version;
    }
  } catch {
    // Keep folder fallback metadata
  }
  return { id: dirName, dirName, name, description, version, group };
}

/**
 * List skills organized under `<skillsDir>/_archive` (grouped or direct).
 */
export function listArchivedSkills(skillsDir: string): ArchivedSkillGroup[] {
  try {
    const archiveRoot = join(resolve(skillsDir), '_archive');
    if (!existsSync(archiveRoot)) return [];
    const groups = new Map<string, ArchivedSkillItem[]>();

    for (const entry of readdirSync(archiveRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const entryPath = join(archiveRoot, entry.name);
      if (existsSync(join(entryPath, 'SKILL.md'))) {
        const list = groups.get('ungrouped') || [];
        list.push(readArchivedSkillItem(entryPath, entry.name, 'ungrouped'));
        groups.set('ungrouped', list);
        continue;
      }
      const items: ArchivedSkillItem[] = [];
      for (const child of readdirSync(entryPath, { withFileTypes: true })) {
        if (!child.isDirectory() || child.name.startsWith('.')) continue;
        items.push(readArchivedSkillItem(join(entryPath, child.name), child.name, entry.name));
      }
      if (items.length > 0) {
        items.sort((a, b) => a.name.localeCompare(b.name));
        groups.set(entry.name, items);
      }
    }

    return Array.from(groups.entries())
      .map(([group, skills]) => ({ group, skills }))
      .sort((a, b) => a.group.localeCompare(b.group));
  } catch {
    return [];
  }
}

function moveDirSafe(src: string, dest: string): void {
  try {
    renameSync(src, dest);
  } catch {
    cpSync(src, dest, { recursive: true });
    rmSync(src, { recursive: true, force: true });
  }
}

/**
 * Restore a single archived skill or an entire group from `<skillsDir>/_archive` back to `<skillsDir>`.
 */
export function restoreArchivedSkill(
  skillsDir: string,
  target: string,
  group?: string,
  onRestored?: (skillDir: string, skillId: string) => void
): { ok: boolean; restored: string[]; error?: string } {
  const cleanTarget = String(target || '').trim();
  const cleanGroup = String(group || '').trim();
  if (!SAFE_ARCHIVE_NAME_RE.test(cleanTarget) || cleanTarget.includes('..')) {
    return { ok: false, restored: [], error: `Invalid archived skill/group name: ${target}` };
  }
  if (cleanGroup && cleanGroup !== '__group__' && cleanGroup !== 'ungrouped' && (!SAFE_ARCHIVE_NAME_RE.test(cleanGroup) || cleanGroup.includes('..'))) {
    return { ok: false, restored: [], error: `Invalid archive group: ${group}` };
  }

  const root = resolve(skillsDir);
  const archiveRoot = join(root, '_archive');
  const restored: string[] = [];

  if (cleanGroup === '__group__') {
    const groupDir = join(archiveRoot, cleanTarget);
    if (!existsSync(groupDir)) {
      return { ok: false, restored: [], error: `Archive group not found: ${cleanTarget}` };
    }
    for (const child of readdirSync(groupDir, { withFileTypes: true })) {
      if (!child.isDirectory() || !SAFE_ARCHIVE_NAME_RE.test(child.name)) continue;
      const dest = join(root, child.name);
      if (existsSync(dest)) continue;
      moveDirSafe(join(groupDir, child.name), dest);
      onRestored?.(dest, child.name);
      restored.push(child.name);
    }
    return restored.length > 0
      ? { ok: true, restored }
      : { ok: false, restored: [], error: `No restorable skills found in ${cleanTarget}` };
  }

  const src =
    cleanGroup && cleanGroup !== 'ungrouped'
      ? join(archiveRoot, cleanGroup, cleanTarget)
      : join(archiveRoot, cleanTarget);
  if (!existsSync(src)) {
    return { ok: false, restored: [], error: `Archived skill not found: ${cleanTarget}` };
  }
  const dest = join(root, cleanTarget);
  if (existsSync(dest)) {
    return { ok: false, restored: [], error: `Skill already active: ${cleanTarget}` };
  }
  mkdirSync(root, { recursive: true });
  moveDirSafe(src, dest);
  onRestored?.(dest, cleanTarget);
  return { ok: true, restored: [cleanTarget] };
}

export function findSystemNode(): string | null {
  try {
    const cmd = process.platform === 'win32' ? 'where' : 'which';
    const out = execFileSync(cmd, ['node'], { encoding: 'utf-8', timeout: 3000, windowsHide: true });
    const first = out.split(/\r?\n/).map((s) => s.trim()).find((s) => s && existsSync(s));
    if (first) return first;
  } catch {
    // Fall back to standard install locations
  }
  const candidates =
    process.platform === 'win32'
      ? ['C:\\Program Files\\nodejs\\node.exe', 'C:\\Program Files (x86)\\nodejs\\node.exe']
      : ['/usr/local/bin/node', '/usr/bin/node', '/opt/homebrew/bin/node'];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return null;
}

export function missingNodeError(): string {
  return 'Node.js is required to run JavaScript skill scripts. Please install Node.js from https://nodejs.org/ and ensure it is in PATH.';
}

export function findSystemBinary(candidates: string[]): string | null {
  const pathDirs = (process.env.PATH || '').split(process.platform === 'win32' ? ';' : ':').filter(Boolean);
  for (const dir of pathDirs) {
    for (const exe of candidates) {
      const candidate = join(dir, exe);
      if (existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

export function findSystemPython(): string | null {
  const candidates = process.platform === 'win32'
    ? ['python.exe', 'python3.exe']
    : ['python3', 'python'];
  return findSystemBinary(candidates);
}

export function missingPythonError(): string {
  return 'Python is required to run Python skill scripts. Please install Python from https://www.python.org/ and ensure it is in PATH.';
}

/**
 * Get the script runtime for executing skill scripts using system binaries (never Electron RunAsNode)
 */
export function missingFfmpegError(binDir = resolveResourcePaths().binDir): string {
  return `FFmpeg is missing from ${binDir}. Download an FFmpeg build (e.g. from https://www.gyan.dev/ffmpeg/builds/) and place ffmpeg.exe, ffprobe.exe, and its DLLs in resources/bin. See resources/bin/README.md.`;
}

export function scriptRuntime(): {
  execPath: string | null;
  node: string | null;
  python: string | null;
  ffmpeg: string | null;
  ffprobe: string | null;
  systemFfmpeg: string | null;
  systemFfprobe: string | null;
  runtimeDir: string;
  env: NodeJS.ProcessEnv;
  stdio: 'inherit' | 'pipe' | 'ignore';
} {
  const paths = resolveResourcePaths();
  const nodePath = findSystemNode();
  const pythonPath = findSystemPython();
  const sep = process.platform === 'win32' ? ';' : ':';
  const extraPath = `${paths.binDir}${sep}${paths.runtimeDir}`;
  const exeExt = process.platform === 'win32' ? '.exe' : '';
  const bundledFfmpeg = existsSync(paths.ffmpegPath) ? paths.ffmpegPath : null;
  const bundledFfprobe = existsSync(paths.ffprobePath) ? paths.ffprobePath : null;

  return {
    execPath: nodePath,
    node: nodePath,
    python: pythonPath,
    ffmpeg: bundledFfmpeg,
    ffprobe: bundledFfprobe,
    systemFfmpeg: bundledFfmpeg || findSystemBinary([`ffmpeg${exeExt}`]),
    systemFfprobe: bundledFfprobe || findSystemBinary([`ffprobe${exeExt}`]),
    runtimeDir: paths.runtimeDir,
    env: {
      NODE_PATH: paths.runtimeDir,
      PYTHONPATH: paths.runtimeDir,
      PYTHONDONTWRITEBYTECODE: '1',
      PATH: process.env.PATH ? `${extraPath}${sep}${process.env.PATH}` : extraPath,
    },
    stdio: 'pipe',
  };
}

/**
 * Detect if a script is a Python/Node/Bash script and return appropriate interpreter type
 */
export function detectScriptType(scriptPath: string): 'python' | 'node' | 'bash' | null {
  if (scriptPath.endsWith('.py')) {
    return 'python';
  } else if (scriptPath.endsWith('.js') || scriptPath.endsWith('.cjs') || scriptPath.endsWith('.mjs')) {
    return 'node';
  } else if (scriptPath.endsWith('.sh')) {
    return 'bash';
  }
  return null;
}

/**
 * Get the interpreter for a given script type (never uses Electron executable)
 */
export function getInterpreter(scriptType: 'python' | 'node' | 'bash'): string {
  if (scriptType === 'python') {
    return findSystemPython() || '';
  } else if (scriptType === 'node') {
    return findSystemNode() || '';
  } else if (scriptType === 'bash') {
    return process.platform === 'win32' ? 'bash' : '/bin/bash';
  }
  return '';
}