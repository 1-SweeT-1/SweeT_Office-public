/**
 * Security utilities for SweeT Office
 * Hardening functions for secrets scrubbing, untrusted output fencing, and environment sanitization
 */
import { resolve } from 'path';
import { randomUUID } from 'crypto';
import { safeFetch as netSafeFetch } from './tools/net';
import { ALLOWED_SETTINGS_KEY_SET, formatToolOutputFence } from '../shared/contracts';

/**
 * Safely fetch content from a URL with SSRF guards, timeout, and validation
 * @param url - The URL to fetch
 * @param timeout - Timeout in milliseconds (default: 30 seconds)
 * @returns The response as text
 */
export async function safeFetch(
  url: string,
  timeout = 30000
): Promise<string> {
  // Validate URL is external/safe
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error('URL غير صالح');
  }

  // Only allow http/https protocols
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error(`البروتوكول غير مسموح: ${parsedUrl.protocol}`);
  }

  const response = await netSafeFetch(parsedUrl.toString(), {
    method: 'GET',
    headers: {
      'User-Agent': 'SweeT-Office/1.0',
      'Accept': '*/*',
      'Accept-Encoding': 'gzip, deflate'
    },
    timeout
  });

  if (!response.ok) {
    throw new Error(`فشل في جلب المحتوى: ${response.status}`);
  }

  const contentType = response.headers.get('content-type') || '';

  // Only allow text content
  if (!contentType.includes('text/') && !contentType.includes('application/json')) {
    throw new Error(`نوع المحتوى غير مدعوم: ${contentType}`);
  }

  return await response.text();
}

/**
 * Redacts known secrets and matches secret patterns from text
 * @param text - The text to scrub
 * @param knownSecrets - Array of known secret values to redact
 * @returns Text with secrets replaced by [key] placeholders
 */
export function scrubSecrets(text: string, knownSecrets: string[] = []): string {
  let result = text;

  // Redact known secrets by exact match
  for (const secret of knownSecrets) {
    if (secret && secret.length > 0) {
      // Escape special regex characters for literal matching
      const escaped = secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped.replace(/\\\[/g, '[').replace(/\\\]/g, ']'), 'g');
      result = result.replace(regex, '[key]');
    }
  }

  // Regex patterns for common API key formats - replace entire match with [key]
  const patterns: RegExp[] = [
    // OpenAI-style keys (sk-...) - match sk- followed by at least 20 chars
    /(sk-[a-zA-Z0-9]{10,})/g,
    // Google-style keys (gsk_...)
    /(gsk_[a-zA-Z0-9]{10,})/g,
    // xAI-style keys (xai-...) - format: xai-1234567890abcdef-1234-5678-90ab-cdef12345678
    /(xai-[a-zA-Z0-9_-]{10,})/g,
    // Perplexity-style keys (pplx-...)
    /(pplx-[a-zA-Z0-9]{10,})/g,
    // HuggingFace-style tokens (hf_...)
    /(hf_[a-zA-Z0-9]{10,})/g,
    // Tonic AI-style tokens (tvly-...)
    /(tvly-[a-zA-Z0-9_-]{10,})/g,
    // Google API keys (AIza...) - 39 chars total including AIza prefix
    /(AIza[a-zA-Z0-9_-]{31,})/g,
    // Bearer tokens - match "Bearer " followed by the token (JWT or other)
    /Bearer\s+[a-zA-Z0-9_.-]+/g,
  ];

  for (const pattern of patterns) {
    result = result.replace(pattern, '[key]');
  }

  return result;
}

/**
 * Wraps untrusted tool output in a CDATA-like fence with a random ID
 * @param toolName - Name of the tool that produced the output
 * @param content - The content to fence
 * @returns Fenced content with tool name and random ID
 */
export function fenceUntrusted(toolName: string, content: string): string {
  // Generate cryptographically random 8-char ID so tool content cannot close the fence early
  const id = randomUUID().slice(0, 8);
  return formatToolOutputFence(toolName, id, content);
}

export const SCRIPT_ENV_ALLOWLIST = new Set([
  'PATH',
  'Path',
  'PATHEXT',
  'SystemRoot',
  'WINDIR',
  'COMSPEC',
  'TEMP',
  'TMP',
  'HOME',
  'USERPROFILE',
  'HOMEDRIVE',
  'HOMEPATH',
  'LOCALAPPDATA',
  'APPDATA',
  'ProgramData',
  'ProgramFiles',
  'ProgramFiles(x86)',
  'CHROME_PATH',
  'PUPPETEER_PATH',
  'LANG',
  'LC_ALL',
  'TERM',
  'NODE_NO_WARNINGS',
  'PYTHONIOENCODING',
  'PYTHONUTF8',
  'PYTHONDONTWRITEBYTECODE',
  'FFMPEG_PATH',
  'FFPROBE_PATH',
]);

const SCRIPT_ENV_ALLOWLIST_LOWER = new Set(Array.from(SCRIPT_ENV_ALLOWLIST, (k) => k.toLowerCase()));

const SENSITIVE_ENV_KEY_RE = /(KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|ANTHROPIC|OPENAI|AUTH|^ELECTRON_|^SWEET_)/i;

/**
 * Sanitizes environment variables by removing potentially sensitive ones
 * @param env - Environment variables object
 * @returns Sanitized environment with sensitive keys removed
 */
export function sanitizeScriptEnv(env: Record<string, string | undefined>): Record<string, string> {
  const result: Record<string, string> = {};

  for (const [key, value] of Object.entries(env)) {
    if (SENSITIVE_ENV_KEY_RE.test(key)) {
      continue;
    }
    if (value !== undefined && value !== null) {
      result[key] = String(value);
    }
  }

  return result;
}

export const RUNTIME_EXTRA_ENV_ALLOWLIST = new Set([
  'NODE_PATH',
  'PYTHONPATH',
  'PATH',
  'Path',
  'FFMPEG_PATH',
  'FFPROBE_PATH',
  'LANG',
  'LC_ALL',
  'TERM',
  'PYTHONIOENCODING',
  'PYTHONUTF8',
  'PYTHONDONTWRITEBYTECODE',
  'NODE_NO_WARNINGS',
  'JOBS',
]);

/**
 * Builds an explicit allowlisted environment for child skill scripts (no full process.env spread).
 * Extras may only override an explicit small set of runtime/locale keys; everything else is dropped.
 */
export function buildAllowlistedScriptEnv(
  baseEnv: Record<string, string | undefined>,
  ...extraEnvs: Array<Record<string, string | undefined> | undefined>
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(baseEnv)) {
    if (value === undefined || value === null) continue;
    if (SENSITIVE_ENV_KEY_RE.test(key)) continue;
    if (SCRIPT_ENV_ALLOWLIST.has(key) || SCRIPT_ENV_ALLOWLIST_LOWER.has(key.toLowerCase())) {
      result[key] = String(value);
    }
  }
  for (const extra of extraEnvs) {
    if (!extra) continue;
    for (const [key, value] of Object.entries(sanitizeScriptEnv(extra))) {
      if (RUNTIME_EXTRA_ENV_ALLOWLIST.has(key)) {
        result[key] = value;
      }
    }
  }
  return result;
}

/**
 * Set of allowed settings keys (from shared contracts)
 */
export const ALLOWED_SETTINGS_KEYS = ALLOWED_SETTINGS_KEY_SET;

/**
 * Picks only allowed settings from a patch object
 * @param patch - Partial settings object to filter
 * @returns Object containing only allowed keys
 */
export function pickAllowedSettings<T extends Record<string, any>>(patch: T): Partial<T> {
  const result: Partial<T> = {} as Partial<T>;

  for (const [key, value] of Object.entries(patch)) {
    if (ALLOWED_SETTINGS_KEYS.has(key)) {
      (result as Record<string, any>)[key] = value;
    }
  }

  return result;
}

/**
 * Validate an openWorkspace argument against an explicit allowlist.
 * Never constructs a filesystem path from untrusted input.
 */
export function resolveAllowedOpenTarget(
  arg: string,
  opts: { workspaceRoot: string; logsDir: string; companyIds?: string[] }
): { ok: true; targetDir: string } | { ok: false; error: string } {
  if (typeof arg !== 'string' || !arg.trim()) {
    return { ok: false, error: 'Target identifier is required' };
  }
  const trimmed = arg.trim();
  if (
    trimmed.includes('..') ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes(':') ||
    trimmed.includes('\0')
  ) {
    return { ok: false, error: 'Invalid workspace target identifier' };
  }
  if (trimmed === '__logs__') {
    return { ok: true, targetDir: resolve(opts.logsDir) };
  }
  const allowedCompanies = new Set(opts.companyIds || []);
  if (trimmed === 'default' || allowedCompanies.has(trimmed)) {
    return { ok: true, targetDir: resolve(opts.workspaceRoot) };
  }
  return { ok: false, error: `Unknown workspace target: ${trimmed}` };
}