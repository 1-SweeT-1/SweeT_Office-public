/**
 * Workspace-confined terminal command execution tool for SweeT Office
 */
import { statSync } from 'fs';
import { execFile, spawn, type ChildProcess } from 'child_process';
import type { ToolDefinition, ToolResult } from './types';
import { resolveSafePath } from './files';
import { buildAllowlistedScriptEnv } from '../security';
import {
  RUN_COMMAND_DEFAULT_TIMEOUT_MS,
  RUN_COMMAND_MAX_OUTPUT_CHARS,
  RUN_COMMAND_MAX_TIMEOUT_MS,
} from '../../shared/contracts';

export type CommandRiskLevel = 'blocked' | 'safe' | 'approval';

export const runCommandTool: ToolDefinition = {
  id: 'run_command',
  name: 'تشغيل أمر طرفي',
  description: 'تنفيذ أمر سطر أوامر داخل مجلد مساحة العمل فقط (مثل الاختبارات والتحقق والبناء) مع قيود أمان ومهلة زمنية',
  category: 'files',
  untrusted: false,
  risk: 'high',
  inputSchema: {
    type: 'object',
    properties: {
      command: {
        type: 'string',
        description: 'الأمر المراد تنفيذه داخل مساحة العمل',
      },
      cwd: {
        type: 'string',
        description: 'المجلد الفرعي النسبي داخل مساحة العمل (اختياري)',
      },
      timeoutMs: {
        type: 'integer',
        description: 'الحد الأقصى للمهلة بالملي ثانية (الافتراضي 90000 والحد الأقصى 180000)',
      },
    },
    required: ['command'],
  },
};

const HARD_BLOCKED_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  { re: /\b(format(?:\.com)?|diskpart|bcdedit|mkfs(?:\.\w+)?|fdisk|parted)\b/i, reason: 'Disk/partition/boot commands are blocked' },
  { re: /\b(shutdown|reboot|halt|poweroff|vssadmin\s+delete|wbadmin\s+delete)\b/i, reason: 'System power/shadow-copy commands are blocked' },
  { re: /\bcipher\s+\/w\b/i, reason: 'Disk wipe commands are blocked' },
  { re: /\b(reg(?:\.exe)?\s+(?:add|delete|import|restore)|regedit)\b/i, reason: 'Registry modifications are blocked' },
  { re: /\b(hklm|hkcu|hkey_local_machine|hkey_current_user)\b/i, reason: 'Registry hive access is blocked' },
  { re: /(?:[a-z]:\\windows\\system32|[a-z]:\\windows\b|[a-z]:\\program files\b|\/etc\/(?:passwd|shadow)|\/usr\/bin\/|\/bin\/rm\b)/i, reason: 'System directory access is blocked' },
  { re: /\brm\s+-[a-z]*[rf][a-z]*\s+(?:\/(?:\s|$|\*)|[a-z]:\\|\.\.)/i, reason: 'Recursive root or parent deletion is blocked' },
  { re: /\b(?:del|erase|rmdir|rd)\b[^\r\n]*(?:\/s|\/q)[^\r\n]*(?:\.\.|[a-z]:\\|\*\.|\s\\)/i, reason: 'Recursive/drive deletion is blocked' },
  { re: /\bRemove-Item\b[^\r\n]*(?:-Recurse|-Force)[^\r\n]*(?:\.\.|[a-z]:\\|\s\/)/i, reason: 'Recursive root/parent Remove-Item is blocked' },
  { re: /:\(\)\s*\{/, reason: 'Fork bombs are blocked' },
  { re: /(?:^|[\s"'=])\.\.(?:[\\/]\.\.)?(?:[\\/]|$)/, reason: 'Parent directory traversal in command arguments is blocked' },
];

const SHELL_METACHAR_RE = /(&&|\|\||[;|><`]|[$][(]|\r|\n)/;

const SAFE_COMMAND_PATTERNS: RegExp[] = [
  /^npm\s+(?:test|run\s+(?:typecheck|build|lint|test|test:e2e|check)|--version|-v)(?:\s+--(?:\s+[\w./=:-]+)*|\s+[\w./=:-]+)*$/i,
  /^(?:npx\s+)?vitest(?:\s+(?:run|list|--version))?(?:\s+[\w./=:-]+)*$/i,
  /^(?:npx\s+)?tsc(?:\s+--noEmit|\s+--version)(?:\s+[\w./=:-]+)*$/i,
  /^(?:python|python3|py)\s+(?:-m\s+(?:pytest|unittest|py_compile)(?:\s+[\w./=:-]+)*|--version|-V)$/i,
  /^pytest(?:\s+[\w./=:-]+)*$/i,
  /^git\s+(?:status|diff|log|show|rev-parse|--version)(?:\s+[\w./=@^~:-]+)*$/i,
  /^git\s+branch(?:\s+(?:--list|-a|-r|--show-current))*$/i,
  /^node\s+(?:--check|--version|-v)(?:\s+[\w./=:-]+)*$/i,
  /^(?:dir|ls|pwd|where|which)(?:\s+[\w./-]+)*$/i,
  /^(?:ffmpeg|ffprobe)\s+(?:-version|--version|-h|-help)$/i,
];

/**
 * Classify a terminal command into blocked, safe (verification/read-only), or approval-required.
 */
export function classifyRunCommandRisk(command: string): { risk: CommandRiskLevel; reason?: string } {
  const trimmed = String(command || '').trim();
  if (!trimmed) {
    return { risk: 'blocked', reason: 'Command is required' };
  }

  for (const rule of HARD_BLOCKED_PATTERNS) {
    if (rule.re.test(trimmed)) {
      return { risk: 'blocked', reason: rule.reason };
    }
  }

  if (SHELL_METACHAR_RE.test(trimmed)) {
    return { risk: 'approval', reason: 'Command uses shell operators/redirection' };
  }

  for (const re of SAFE_COMMAND_PATTERNS) {
    if (re.test(trimmed)) {
      return { risk: 'safe' };
    }
  }

  return { risk: 'approval', reason: 'Mutating, install, network, or general shell command requires approval' };
}

/**
 * Cap combined command output preserving head and tail so trailing errors stay visible.
 */
export function capCommandOutput(raw: string, maxChars: number = RUN_COMMAND_MAX_OUTPUT_CHARS): string {
  if (raw.length <= maxChars) return raw;
  const headBudget = Math.floor(maxChars * 0.4);
  const tailBudget = Math.max(0, maxChars - headBudget - 96);
  const omitted = raw.length - headBudget - tailBudget;
  const marker = `\n\n... [TRUNCATED ${omitted} chars — showing head + tail] ...\n\n`;
  const availTail = Math.max(0, maxChars - headBudget - marker.length);
  return `${raw.slice(0, headBudget)}${marker}${raw.slice(raw.length - availTail)}`;
}

function terminateProcessTree(child: ChildProcess): void {
  const pid = child.pid;
  if (process.platform === 'win32' && pid) {
    execFile('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true }, () => {
      try {
        child.kill();
      } catch {
        // already exited
      }
    });
    return;
  }
  try {
    child.kill('SIGKILL');
  } catch {
    // already exited
  }
}

/**
 * Execute a workspace-confined terminal command with hard security guardrails and timeout/output caps.
 */
export async function runCommand(
  input: { command: string; cwd?: string; timeoutMs?: number },
  workspaceDir: string,
  opts?: { signal?: AbortSignal }
): Promise<ToolResult> {
  const command = String(input?.command || '').trim();
  const riskInfo = classifyRunCommandRisk(command);
  if (riskInfo.risk === 'blocked') {
    return {
      success: false,
      error: `Blocked unsafe command: ${riskInfo.reason || 'Disallowed command'}`,
      timestamp: new Date().toISOString(),
    };
  }

  let safeCwd: string;
  try {
    const root = resolveSafePath(workspaceDir, '.', { allowDataSubdir: 'workspace' });
    safeCwd = input?.cwd && input.cwd.trim()
      ? resolveSafePath(root, input.cwd.trim(), { allowDataSubdir: 'workspace' })
      : root;
    if (!statSync(safeCwd).isDirectory()) {
      return {
        success: false,
        error: `Working directory does not exist: ${input.cwd}`,
        timestamp: new Date().toISOString(),
      };
    }
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Invalid workspace cwd',
      timestamp: new Date().toISOString(),
    };
  }

  const rawTimeout = Number(input?.timeoutMs);
  const timeoutMs =
    Number.isFinite(rawTimeout) && rawTimeout > 0
      ? Math.min(Math.max(Math.floor(rawTimeout), 1000), RUN_COMMAND_MAX_TIMEOUT_MS)
      : RUN_COMMAND_DEFAULT_TIMEOUT_MS;

  return new Promise((resolve) => {
    const env = buildAllowlistedScriptEnv(process.env, { LANG: process.env.LANG || 'en_US.UTF-8', PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', JOBS: '1' });

    const child = spawn(command, {
      cwd: safeCwd,
      env,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    const MAX_CAPTURE = RUN_COMMAND_MAX_OUTPUT_CHARS * 4;
    let combined = '';
    let timedOut = false;
    let settled = false;

    const appendChunk = (chunk: Buffer | string) => {
      combined += chunk.toString();
      if (combined.length > MAX_CAPTURE) {
        combined = `${combined.slice(0, Math.floor(MAX_CAPTURE * 0.4))}\n...[buffer capped]...\n${combined.slice(-Math.floor(MAX_CAPTURE * 0.5))}`;
      }
    };

    child.stdout?.on('data', appendChunk);
    child.stderr?.on('data', appendChunk);

    const onAbort = () => {
      if (!settled) {
        terminateProcessTree(child);
      }
    };
    opts?.signal?.addEventListener('abort', onAbort, { once: true });

    const timer = setTimeout(() => {
      timedOut = true;
      terminateProcessTree(child);
    }, timeoutMs);

    const finish = (res: ToolResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      opts?.signal?.removeEventListener('abort', onAbort);
      resolve(res);
    };

    child.on('close', (code) => {
      const cappedOutput = capCommandOutput(combined.trim());
      if (timedOut) {
        finish({
          success: false,
          error: `Command timed out after ${timeoutMs}ms${cappedOutput ? `\n${cappedOutput}` : ''}`,
          data: { command, cwd: safeCwd, exitCode: code, timedOut: true, output: cappedOutput },
          timestamp: new Date().toISOString(),
        });
        return;
      }
      if (opts?.signal?.aborted) {
        finish({
          success: false,
          error: 'Run cancelled',
          data: { command, cwd: safeCwd, exitCode: code, cancelled: true, output: cappedOutput },
          timestamp: new Date().toISOString(),
        });
        return;
      }
      finish({
        success: code === 0,
        error: code === 0 ? undefined : `Command exited with code ${code ?? 'unknown'}${cappedOutput ? `: ${cappedOutput.slice(-600)}` : ''}`,
        data: { command, cwd: safeCwd, exitCode: code, timedOut: false, output: cappedOutput },
        timestamp: new Date().toISOString(),
      });
    });

    child.on('error', (err) => {
      finish({
        success: false,
        error: err instanceof Error ? err.message : String(err),
        timestamp: new Date().toISOString(),
      });
    });
  });
}
