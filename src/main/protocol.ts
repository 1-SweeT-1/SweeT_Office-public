import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';

export const APP_SCHEME = 'app';
export const APP_HOST = 'sweet';
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;

export const STRICT_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'";

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
};

export function isAppUrl(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    return url.protocol === `${APP_SCHEME}:` && url.hostname === APP_HOST;
  } catch {
    return false;
  }
}

export function isTrustedRendererUrl(
  rawUrl: string,
  opts: { isPackaged: boolean; devRendererUrl?: string }
): boolean {
  if (isAppUrl(rawUrl)) return true;
  if (opts.isPackaged || !opts.devRendererUrl) return false;
  try {
    const url = new URL(rawUrl);
    const devUrl = new URL(opts.devRendererUrl);
    if (devUrl.protocol !== 'http:' && devUrl.protocol !== 'https:') return false;
    return url.origin === devUrl.origin;
  } catch {
    return false;
  }
}

export type ResolvedAsset =
  | { ok: true; filePath: string; contentType: string }
  | { ok: false; status: 403 | 404 };

export function resolveRendererAssetPath(rendererRoot: string, requestUrl: string): ResolvedAsset {
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return { ok: false, status: 403 };
  }

  if (url.protocol !== `${APP_SCHEME}:` || url.hostname !== APP_HOST) {
    return { ok: false, status: 403 };
  }

  // Reject raw backslashes or encoded traversal before normalization
  if (/[\\]/.test(requestUrl) || /%2e%2e|%5c|%00/i.test(url.pathname)) {
    return { ok: false, status: 403 };
  }

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(url.pathname);
  } catch {
    return { ok: false, status: 403 };
  }

  if (decodedPath.includes('\0') || decodedPath.includes('\\')) {
    return { ok: false, status: 403 };
  }

  const trimmed = decodedPath.replace(/^\/+/, '');
  const relPath = trimmed === '' ? 'index.html' : trimmed;

  // Reject Windows drive paths or explicit .. segments
  if (/^[a-zA-Z]:/.test(relPath) || relPath.split('/').some((seg) => seg === '..' || seg === '.')) {
    return { ok: false, status: 403 };
  }

  if (!existsSync(rendererRoot)) {
    return { ok: false, status: 404 };
  }

  const realRoot = realpathSync(rendererRoot);
  const candidate = resolve(realRoot, relPath);

  if (!candidate.startsWith(realRoot + sep) && candidate !== realRoot) {
    return { ok: false, status: 403 };
  }

  if (!existsSync(candidate)) {
    return { ok: false, status: 404 };
  }

  const realTarget = realpathSync(candidate);
  if (!realTarget.startsWith(realRoot + sep) && realTarget !== realRoot) {
    return { ok: false, status: 403 };
  }

  if (!statSync(realTarget).isFile()) {
    return { ok: false, status: 404 };
  }

  const ext = extname(realTarget).toLowerCase();
  return {
    ok: true,
    filePath: realTarget,
    contentType: CONTENT_TYPES[ext] || 'application/octet-stream',
  };
}

export function createRendererProtocolHandler(rendererRoot: string) {
  return async (request: Request): Promise<Response> => {
    const resolved = resolveRendererAssetPath(rendererRoot, request.url);
    if (!resolved.ok) {
      return new Response(resolved.status === 403 ? 'Forbidden' : 'Not Found', {
        status: resolved.status,
        headers: { 'Content-Security-Policy': STRICT_CSP },
      });
    }
    const data = readFileSync(resolved.filePath);
    return new Response(data, {
      status: 200,
      headers: {
        'Content-Type': resolved.contentType,
        'Content-Security-Policy': STRICT_CSP,
      },
    });
  };
}
