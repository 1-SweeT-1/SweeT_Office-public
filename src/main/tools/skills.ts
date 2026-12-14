/**
 * Skills runtime tools for SweeT Office
 */
import { join, relative, basename, dirname } from 'path';
import { createHash } from 'crypto';
import { statSync, readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'fs';
import { spawn } from 'child_process';
import { ToolDefinition, ToolResult } from './types';
import { resolveSkillsDir, resolveResourcePaths, scriptRuntime, detectScriptType, getInterpreter, missingNodeError, missingPythonError } from '../skills';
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
        description: 'المسار النسبي داخل المهارة'
      }
    },
    required: ['skillName', 'filePath']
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

function resolveSkillDirSafe(skillsDir: string, skillName: string): string {
  if (!SAFE_SKILL_NAME_RE.test(skillName) || skillName.includes('..')) {
    throw new Error(`Invalid skill name: ${skillName}`);
  }
  // Ensure skillsDir itself is not inside a protected appData folder (only skills/ inside appData is allowed)
  const safeSkillsRoot = resolveSafePath(skillsDir, '.', { allowDataSubdir: 'skills' });
  return resolveSafePath(safeSkillsRoot, skillName, { allowDataSubdir: 'skills' });
}

export async function readSkill(
  input: { skillName: string; filePath: string },
  _workspaceDir: string,
  skillsDirOverride?: string
): Promise<ToolResult> {
  try {
    const skillsDir = skillsDirOverride || resolveSkillsDir({});
    const skillPath = resolveSkillDirSafe(skillsDir, input.skillName);
    const check = verifySkillManifest(skillPath, input.skillName);
    if (!check.ok) {
      return {
        success: false,
        error: check.error,
        timestamp: new Date().toISOString()
      };
    }
    const filePath = resolveSafePath(skillPath, input.filePath, { allowDataSubdir: 'skills' });

    // Check if file exists
    statSync(filePath);
    const content = readFileSync(filePath, 'utf-8');

    return {
      success: true,
      data: {
        skillName: input.skillName,
        filePath: input.filePath,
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
    const skillPath = resolveSkillDirSafe(skillsDir, input.skillName);
    const check = verifySkillManifest(skillPath, input.skillName);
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
    skillName: string;
    scriptName: string;
    args?: string[];
    env?: Record<string, string>;
    timeout?: number;
  },
  _workspaceDir: string,
  skillsDirOverride?: string
): Promise<ToolResult> {
  return new Promise((resolve) => {
    try {
      const skillsDir = skillsDirOverride || resolveSkillsDir({});
      const skillPath = resolveSkillDirSafe(skillsDir, input.skillName);
      const check = verifySkillManifest(skillPath, input.skillName);
      if (!check.ok) {
        resolve({
          success: false,
          error: check.error,
          timestamp: new Date().toISOString()
        });
        return;
      }
      const scriptPath = resolveSafePath(skillPath, input.scriptName, { allowDataSubdir: 'skills' });
      const safeCwd = _workspaceDir ? resolveSafePath(_workspaceDir, '.', { allowDataSubdir: 'workspace' }) : skillPath;

      // Check if script exists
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
        stdout += data.toString();
      });

      child.stderr?.on('data', (data) => {
        stderr += data.toString();
      });

      // Timeout handler
      const timeoutId = setTimeout(() => {
        child.kill();
        resolve({
          success: false,
          error: `انتهت مدة الانتظار (${timeoutMs}ms)`,
          timestamp: new Date().toISOString()
        });
      }, timeoutMs);

      // Process completion
      child.on('close', (code) => {
        clearTimeout(timeoutId);

        resolve({
          success: code === 0,
          data: {
            skillName: input.skillName,
            scriptName: input.scriptName,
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