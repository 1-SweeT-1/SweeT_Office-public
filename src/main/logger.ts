import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';
import { scrubSecrets } from './security';

export interface AppLogEntry {
  ts?: string;
  level: 'info' | 'warn' | 'error';
  event: string;
  runId?: string;
  stepId?: string;
  agentId?: string;
  tool?: string;
  provider?: string;
  requestedModel?: string;
  actualModel?: string;
  statusCode?: number;
  ttftMs?: number;
  durationMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  category?: string;
  message?: string;
}

export function getLogsDir(): string {
  try {
    return join(app.getPath('userData'), 'logs');
  } catch {
    return join(process.cwd(), 'logs');
  }
}

function stripUserPaths(text: string): string {
  return text
    .replace(/[A-Za-z]:\\Users\\[^\\/\s]+/gi, '<USER_HOME>')
    .replace(/\/(Users|home)\/[^/\s]+/g, '<USER_HOME>');
}

function rotateLogs(logDir: string, maxBytes: number, maxFiles: number): void {
  const base = join(logDir, 'app.log');
  if (!existsSync(base)) return;
  const size = statSync(base).size;
  if (size < maxBytes) return;

  for (let i = maxFiles - 1; i >= 1; i--) {
    const src = i === 1 ? base : join(logDir, `app.log.${i - 1}`);
    const dst = join(logDir, `app.log.${i}`);
    if (existsSync(dst)) rmSync(dst, { force: true });
    if (existsSync(src)) renameSync(src, dst);
  }
}

export function writeAppLog(
  entry: AppLogEntry,
  opts?: { logDir?: string; maxBytes?: number; maxFiles?: number; secrets?: string[] }
): void {
  try {
    const logDir = opts?.logDir || getLogsDir();
    const maxBytes = opts?.maxBytes ?? 1024 * 1024;
    const maxFiles = opts?.maxFiles ?? 5;
    mkdirSync(logDir, { recursive: true });
    rotateLogs(logDir, maxBytes, maxFiles);

    const rawMsg = entry.message ? stripUserPaths(scrubSecrets(entry.message, opts?.secrets || [])) : undefined;
    const safeEntry = {
      ...entry,
      ts: entry.ts || new Date().toISOString(),
      ...(rawMsg ? { message: rawMsg } : {}),
    };
    appendFileSync(join(logDir, 'app.log'), JSON.stringify(safeEntry) + '\n', 'utf8');
  } catch {
    // Never throw from logger
  }
}
