/**
 * Skills runtime and discovery for SweeT Office
 */
import { join, resolve } from 'path';
import { readdirSync, readFileSync, existsSync } from 'fs';
import { execFileSync } from 'child_process';

function parseFrontmatter(content: string): Record<string, string> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content);
  if (!match) return {};
  const data: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim();
    const val = line.slice(colon + 1).trim().replace(/^["']|["']$/g, '');
    if (key) data[key] = val;
  }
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
      if (!entry.isDirectory()) continue;

      const skillDir = join(dir, entry.name);
      const skillMdPath = join(skillDir, 'SKILL.md');

      try {
        const content = readFileSync(skillMdPath, 'utf-8');
        const data = parseFrontmatter(content);

        if (data.name && data.description) {
          skills.push({
            ...data,
            name: data.name,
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

export function findSystemPython(): string | null {
  const candidates = process.platform === 'win32'
    ? ['python.exe', 'python3.exe']
    : ['python3', 'python'];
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
  runtimeDir: string;
  env: NodeJS.ProcessEnv;
  stdio: 'inherit' | 'pipe' | 'ignore';
} {
  const paths = resolveResourcePaths();
  const nodePath = findSystemNode();
  const pythonPath = findSystemPython();
  const sep = process.platform === 'win32' ? ';' : ':';
  const extraPath = `${paths.binDir}${sep}${paths.runtimeDir}`;

  return {
    execPath: nodePath,
    node: nodePath,
    python: pythonPath,
    ffmpeg: existsSync(paths.ffmpegPath) ? paths.ffmpegPath : null,
    ffprobe: existsSync(paths.ffprobePath) ? paths.ffprobePath : null,
    runtimeDir: paths.runtimeDir,
    env: {
      ...process.env,
      NODE_PATH: paths.runtimeDir,
      PYTHONPATH: paths.runtimeDir,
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