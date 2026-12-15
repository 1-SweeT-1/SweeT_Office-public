/**
 * Skills runtime tools for SweeT Office
 */
import { join, relative, basename, dirname } from 'path';
import { createHash } from 'crypto';
import { statSync, readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'fs';
import { spawn, spawnSync } from 'child_process';
import { ToolDefinition, ToolResult } from './types';
import { resolveSkillsDir, resolveResourcePaths, scriptRuntime, detectScriptType, getInterpreter, missingNodeError, missingPythonError, scanSkills } from '../skills';
import { sanitizeScriptEnv, buildAllowlistedScriptEnv } from '../security';
import { getDataDir } from '../store';
import { resolveSafePath } from './files';

export const SKILL_SCRIPT_TIMEOUT_MS = 30 * 60 * 1000; // 1,800,000 ms (30 minutes)

/**
 * Read skill file tool
 */
export const readSkillTool: ToolDefinition = {
  id: 'read_skill',
  name: 'قراءة مهارة',
  description: 'قراءة محتوى ملف من داخل مهارة مُثبتة',
  category: 'skills',
  inputSchema: {
    type: 'object',
    properties: {
      skillName: {
        type: 'string',
        description: 'اسم المهارة'
      },
      filePath: {
        type: 'string',
        description: 'المسار النسبي داخل المهارة (الافتراضي: SKILL.md)'
      }
    },
    required: ['skillName']
  }
};

/**
 * Copy skill file tool
 */
export const copySkillFileTool: ToolDefinition = {
  id: 'copy_skill_file',
  name: 'نسخ ملف مهارة',
  description: 'نسخ ملف من مهارة إلى مساحة العمل',
  category: 'skills',
  inputSchema: {
    type: 'object',
    properties: {
      skillName: {
        type: 'string',
        description: 'اسم المهارة'
      },
      sourcePath: {
        type: 'string',
        description: 'المسار النسبي داخل المهارة'
      },
      destPath: {
        type: 'string',
        description: 'المسار الوجهة في مساحة العمل'
      }
    },
    required: ['skillName', 'sourcePath', 'destPath']
  }
};

/**
 * Run skill script tool - requires approval
 */
export const runSkillScriptTool: ToolDefinition = {
  id: 'run_skill_script',
  name: 'تنفيذ سكربت مهارة',
  description: 'تنفيذ سكربت داخل المهارة مع الحصول على موافقة',
  category: 'skills',
  untrusted: true,
  risk: 'high',
  inputSchema: {
    type: 'object',
    properties: {
      skillName: {
        type: 'string',
        description: 'اسم المهارة'
      },
      scriptName: {
        type: 'string',
        description: 'اسم السكربت (مثل: main.py, script.js)'
      },
      args: {
        type: 'array',
        description: 'مصفوفة الوسائط للسكربت',
        items: { type: 'string' }
      },
      cwd: {
        type: 'string',
        description: 'مجلد العمل النسبي داخل مساحة العمل (اختياري)'
      },
      env: {
        type: 'object',
        description: 'متغيرات البيئة الإضافية'
      },
      timeout: {
        type: 'integer',
        description: 'مدة الانتظار بالملي ثانية',
        default: 60000
      }
    },
    required: ['skillName', 'scriptName'],
    risk: 'ask',
    preload: join(resolveResourcePaths().runtimeDir, 'hide.cjs')
  }
};

export function getSkillManifestPath(skillId: string): string {
  return join(getDataDir(), 'skill-manifests', `${basename(skillId)}.json`);
}

function collectSkillFiles(dir: string, root: string = dir): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '__pycache__' || entry.name === '.DS_Store') continue;
    if (entry.isFile() && (/\.pyc$/i.test(entry.name) || /\.bak(?:-|$)/i.test(entry.name))) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSkillFiles(full, root));
    } else if (entry.isFile()) {
      results.push(relative(root, full).replace(/\\/g, '/'));
    }
  }
  return results.sort();
}

export function sha256File(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

export function inspectSkillFiles(skillDir: string): {
  files: Array<{ path: string; size: number; sha256: string; preview: string; truncated: boolean; isScript: boolean }>;
  totalSize: number;
} {
  const rels = collectSkillFiles(skillDir);
  let totalSize = 0;
  const files = rels.map((rel) => {
    const full = join(skillDir, rel);
    const raw = readFileSync(full);
    const size = raw.length;
    totalSize += size;
    const isScript = /\.(js|mjs|cjs|py|sh|ps1|bat|cmd)$/i.test(rel);
    const isSkillMd = basename(rel).toLowerCase() === 'skill.md';
    const limit = isScript || isSkillMd ? 20 * 1024 : 4 * 1024;
    const truncated = size > limit;
    const preview = raw.subarray(0, limit).toString('utf8');
    const sha256 = createHash('sha256').update(raw).digest('hex');
    return { path: rel, size, sha256, preview, truncated, isScript };
  });
  return { files, totalSize };
}

export function writeSkillManifest(
  skillDir: string,
  skillId?: string
): { version: number; files: Record<string, string> } {
  const id = skillId || basename(skillDir);
  const files: Record<string, string> = {};
  for (const rel of collectSkillFiles(skillDir)) {
    files[rel] = sha256File(join(skillDir, rel));
  }
  const manifest = { version: 1, files };
  const manifestPath = getSkillManifestPath(id);
  mkdirSync(dirname(manifestPath), { recursive: true });
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8');
  return manifest;
}

export function verifySkillManifest(
  skillDir: string,
  skillId?: string
): { ok: true } | { ok: false; error: string } {
  const id = skillId || basename(skillDir);
  const manifestPath = getSkillManifestPath(id);
  if (!existsSync(manifestPath)) {
    return { ok: false, error: `Skill integrity check failed: missing manifest for ${id}` };
  }
  let manifest: { version?: number; files?: Record<string, string> };
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf-8'));
  } catch {
    return { ok: false, error: 'Skill integrity check failed: invalid manifest JSON' };
  }
  const expected = manifest?.files;
  if (!expected || typeof expected !== 'object') {
    return { ok: false, error: 'Skill integrity check failed: malformed manifest files map' };
  }
  for (const [rel, expectedHash] of Object.entries(expected)) {
    const full = join(skillDir, rel);
    if (!existsSync(full)) {
      return { ok: false, error: `Skill integrity check failed: missing file ${rel}` };
    }
    const actualHash = sha256File(full);
    if (actualHash !== expectedHash) {
      return { ok: false, error: `Skill integrity check failed: SHA-256 mismatch for ${rel}` };
    }
  }
  const actualFiles = collectSkillFiles(skillDir);
  for (const rel of actualFiles) {
    if (!(rel in expected)) {
      return { ok: false, error: `Skill integrity check failed: extra unexpected file ${rel}` };
    }
  }
  return { ok: true };
}

// Tool implementations

const SAFE_SKILL_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;

function listExecutableScripts(skillDir: string): string[] {
  try {
    return collectSkillFiles(skillDir).filter((rel) =>
      /\.(?:py|js|mjs|cjs|ts|sh|ps1|bat|cmd)$/i.test(rel)
    );
  } catch {
    return [];
  }
}

const MAX_SKILL_SCRIPT_STREAM_CHARS = 64_000;
function appendCapped(current: string, chunk: string): string {
  const combined = current + chunk;
  if (combined.length <= MAX_SKILL_SCRIPT_STREAM_CHARS) return combined;
  const half = Math.floor(MAX_SKILL_SCRIPT_STREAM_CHARS / 2) - 40;
  return `${combined.slice(0, half)}\n...[truncated]...\n${combined.slice(-half)}`;
}

export function resolveSkillDirSafe(skillsDir: string, skillName: string): { skillDir: string; resolvedId: string } {
  const safeSkillsRoot = resolveSafePath(skillsDir, '.', { allowDataSubdir: 'skills' });
  if (SAFE_SKILL_NAME_RE.test(skillName) && !skillName.includes('..')) {
    const direct = resolveSafePath(safeSkillsRoot, skillName, { allowDataSubdir: 'skills' });
    if (existsSync(direct)) {
      return { skillDir: direct, resolvedId: skillName };
    }
  }
  const normalized = skillName.trim().toLowerCase();
  const matched = scanSkills(safeSkillsRoot).find(
    (s) => s.dirName?.toLowerCase() === normalized || s.name.trim().toLowerCase() === normalized
  );
  if (matched?.dirName && SAFE_SKILL_NAME_RE.test(matched.dirName) && !matched.dirName.includes('..')) {
    return {
      skillDir: resolveSafePath(safeSkillsRoot, matched.dirName, { allowDataSubdir: 'skills' }),
      resolvedId: matched.dirName,
    };
  }
  if (!SAFE_SKILL_NAME_RE.test(skillName) || skillName.includes('..')) {
    throw new Error(`Invalid skill name: ${skillName}`);
  }
  return {
    skillDir: resolveSafePath(safeSkillsRoot, skillName, { allowDataSubdir: 'skills' }),
    resolvedId: skillName,
  };
}

export async function readSkill(
  input: { skillName?: string; skill?: string; filePath?: string },
  _workspaceDir: string,
  skillsDirOverride?: string
): Promise<ToolResult> {
  try {
    const requestedSkill = String(input.skillName || input.skill || '').trim();
    if (!requestedSkill) {
      return { success: false, error: 'skillName is required', timestamp: new Date().toISOString() };
    }
    const skillsDir = skillsDirOverride || resolveSkillsDir({});
    const { skillDir: skillPath, resolvedId } = resolveSkillDirSafe(skillsDir, requestedSkill);
    const check = verifySkillManifest(skillPath, resolvedId);
    if (!check.ok) {
      return {
        success: false,
        error: check.error,
        timestamp: new Date().toISOString()
      };
    }
    const targetRelPath = input.filePath || 'SKILL.md';
    const filePath = resolveSafePath(skillPath, targetRelPath, { allowDataSubdir: 'skills' });

    // Check if file exists
    statSync(filePath);
    const content = readFileSync(filePath, 'utf-8');

    return {
      success: true,
      data: {
        skillName: requestedSkill,
        filePath: targetRelPath,
        content,
        size: content.length
      },
      timestamp: new Date().toISOString()
    };
  } catch (error) {
    if ((error as any).code === 'ENOENT') {
      return {
        success: false,
        error: 'الملف غير موجود',
        timestamp: new Date().toISOString()
      };
    }
    return {
      success: false,
      error: error instanceof Error ? error.message : 'خطأ غير معروف',
      timestamp: new Date().toISOString()
    };
  }
}

export async function copySkillFile(
  input: { skillName: string; sourcePath: string; destPath: string },
  workspaceDir: string,
  skillsDirOverride?: string
): Promise<ToolResult> {
  try {
    const skillsDir = skillsDirOverride || resolveSkillsDir({});
    const { skillDir: skillPath, resolvedId } = resolveSkillDirSafe(skillsDir, input.skillName);
    const check = verifySkillManifest(skillPath, resolvedId);
    if (!check.ok) {
      return {
        success: false,
        error: check.error,
        timestamp: new Date().toISOString()
      };
    }
    const sourceFile = resolveSafePath(skillPath, input.sourcePath, { allowDataSubdir: 'skills' });

    // Check if source exists
    statSync(sourceFile);
    const content = readFileSync(sourceFile);

    const safeDest = resolveSafePath(workspaceDir, input.destPath);
    const destDir = dirname(safeDest);
    mkdirSync(destDir, { recursive: true });

    // Write file
    writeFileSync(safeDest, content);

    return {
      success: true,
      data: {
        skillName: input.skillName,
        sourcePath: input.sourcePath,
        destPath: input.destPath
      },
      timestamp: new Date().toISOString()
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'خطأ غير معروف',
      timestamp: new Date().toISOString()
    };
  }
}

export async function runSkillScript(
  input: {
    skillName?: string;
    skill?: string;
    scriptName?: string;
    script?: string;
    args?: string[];
    cwd?: string;
    env?: Record<string, string>;
    timeout?: number;
  },
  _workspaceDir: string,
  skillsDirOverride?: string
): Promise<ToolResult> {
  return new Promise((resolve) => {
    try {
      const requestedSkill = String(input.skillName || input.skill || '').trim();
      const requestedScript = String(input.scriptName || input.script || '').trim();
      if (!requestedSkill || !requestedScript) {
        resolve({
          success: false,
          error: 'skillName and scriptName are required',
          timestamp: new Date().toISOString()
        });
        return;
      }
      const skillsDir = skillsDirOverride || resolveSkillsDir({});
      const { skillDir: skillPath, resolvedId } = resolveSkillDirSafe(skillsDir, requestedSkill);
      const check = verifySkillManifest(skillPath, resolvedId);
      if (!check.ok) {
        resolve({
          success: false,
          error: check.error,
          timestamp: new Date().toISOString()
        });
        return;
      }
      const scriptPath = resolveSafePath(skillPath, requestedScript, { allowDataSubdir: 'skills' });
      const safeCwd = _workspaceDir
        ? input.cwd && input.cwd.trim()
          ? resolveSafePath(_workspaceDir, input.cwd.trim(), { allowDataSubdir: 'workspace' })
          : resolveSafePath(_workspaceDir, '.', { allowDataSubdir: 'workspace' })
        : skillPath;
      if (input.cwd && input.cwd.trim() && !statSync(safeCwd).isDirectory()) {
        resolve({
          success: false,
          error: `Working directory does not exist: ${input.cwd}`,
          timestamp: new Date().toISOString()
        });
        return;
      }

      // Check if script exists — if missing, list real available scripts so agents don't loop on ENOENT
      if (!existsSync(scriptPath)) {
        const available = listExecutableScripts(skillPath);
        const hint =
          available.length > 0
            ? `Available scripts in "${resolvedId}": ${available.slice(0, 20).join(', ')}${available.length > 20 ? ` (+${available.length - 20} more)` : ''}.`
            : `Skill "${resolvedId}" has NO executable scripts on disk (0 scripts found). Do NOT retry run_skill_script on "${resolvedId}" — use another skill with scripts (e.g., goharyai-stock or hyperframes) or run_command instead.`;
        resolve({
          success: false,
          error: `ENOENT: script "${requestedScript}" not found in skill "${resolvedId}". ${hint}`,
          timestamp: new Date().toISOString()
        });
        return;
      }
      statSync(scriptPath);

      // Get runtime configuration
      const runtime = scriptRuntime();
      const scriptType = detectScriptType(scriptPath);

      if (!scriptType) {
        resolve({
          success: false,
          error: 'نوع السكربت غير دعم',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const interpreter = getInterpreter(scriptType);
      if (scriptType === 'node' && !interpreter) {
        resolve({
          success: false,
          error: missingNodeError(),
          timestamp: new Date().toISOString()
        });
        return;
      }
      if (scriptType === 'python' && !interpreter) {
        resolve({
          success: false,
          error: missingPythonError(),
          timestamp: new Date().toISOString()
        });
        return;
      }
      const timeoutMs = input.timeout || SKILL_SCRIPT_TIMEOUT_MS;

      // Build spawn options with explicit allowlisted environment
      const spawnOptions = {
        cwd: safeCwd,
        env: buildAllowlistedScriptEnv(
          process.env,
          { PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1', JOBS: '1' },
          sanitizeScriptEnv(runtime.env),
          input.env ? sanitizeScriptEnv(input.env) : undefined
        ),
        stdio: ['pipe', 'pipe', 'pipe'] as const,
        windowsHide: true
      };

      // Build arguments
      let args: string[] = [];
      let command: string;

      if (scriptType === 'python') {
        command = interpreter;
        args = [scriptPath, ...(input.args || [])];
      } else if (scriptType === 'node') {
        command = interpreter;
        args = [scriptPath, ...(input.args || [])];
      } else {
        command = interpreter;
        args = [scriptPath, ...(input.args || [])];
      }

      // Spawn process
      const child = spawn(command, args, spawnOptions as any);

      let stdout = '';
      let stderr = '';

      child.stdout?.on('data', (data) => {
        stdout = appendCapped(stdout, data.toString());
      });

      child.stderr?.on('data', (data) => {
        stderr = appendCapped(stderr, data.toString());
      });

      // Timeout handler (kill full process tree on Windows so ffmpeg/python children don't linger)
      const timeoutId = setTimeout(() => {
        try {
          if (process.platform === 'win32' && child.pid) {
            spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 5000 });
            try { child.kill('SIGKILL'); } catch { /* ignore */ }
          } else {
            child.kill('SIGKILL');
          }
        } catch {
          try { child.kill(); } catch { /* ignore */ }
        }
        resolve({
          success: false,
          error: `انتهت مدة الانتظار (${timeoutMs}ms)`,
          timestamp: new Date().toISOString()
        });
      }, timeoutMs);

      // Process completion
      child.on('close', (code) => {
        clearTimeout(timeoutId);
        const rawErr = (stderr.trim() || stdout.trim());
        const detail = rawErr.length > 600 ? rawErr.slice(-600) : rawErr;
        const errorMsg =
          code === 0
            ? undefined
            : `Script "${requestedScript}" exited with code ${code ?? 'unknown'}${detail ? `: ${detail}` : ''}`;

        resolve({
          success: code === 0,
          error: errorMsg,
          data: {
            skillName: requestedSkill,
            scriptName: requestedScript,
            exitCode: code,
            stdout,
            stderr
          },
          timestamp: new Date().toISOString()
        });
      });

      child.on('error', (err: NodeJS.ErrnoException) => {
        clearTimeout(timeoutId);
        const msg = err.code === 'ENOENT'
          ? (scriptType === 'node' ? missingNodeError() : scriptType === 'python' ? missingPythonError() : err.message)
          : err.message;
        resolve({
          success: false,
          error: msg,
          timestamp: new Date().toISOString()
        });
      });
    } catch (error) {
      resolve({
        success: false,
        error: error instanceof Error ? error.message : 'خطأ غير معروف',
        timestamp: new Date().toISOString()
      });
    }
  });
}

export const skillsTools: ToolDefinition[] = [
  readSkillTool,
  copySkillFileTool,
  runSkillScriptTool
];

export type { ToolDefinition, ToolResult };