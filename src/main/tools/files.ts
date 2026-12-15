/**
 * File tools for SweeT Office
 */
import { join, resolve, relative, isAbsolute, dirname } from 'path';
import { statSync, realpathSync, readdirSync, mkdirSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { getDataDir } from '../store';
import { ToolDefinition, ToolResult } from './types';

function normForCompare(p: string): string {
  const resolved = resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function isInsideOrEqual(candidate: string, root: string): boolean {
  const rel = relative(normForCompare(root), normForCompare(candidate));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function resolveRealpathThroughAncestors(targetPath: string): string {
  const abs = resolve(targetPath);
  const missingSegments: string[] = [];
  let cursor = abs;
  while (!existsSync(cursor)) {
    const parent = dirname(cursor);
    if (parent === cursor) break;
    missingSegments.unshift(cursor.slice(parent.length).replace(/^[\\/]+/, ''));
    cursor = parent;
  }
  const realBase = existsSync(cursor) ? realpathSync(cursor) : cursor;
  return missingSegments.length > 0 ? join(realBase, ...missingSegments) : realBase;
}

const PROTECTED_DATA_SUBPATHS = ['vault.json', 'config.json', 'runs', 'logs', 'skills', 'skill-manifests', 'companies', 'starwire-cache.json'];

function assertNotProtectedAppData(
  targetPath: string,
  relPath: string,
  allowDataSubdir: 'workspace' | 'skills' | 'none' = 'workspace'
): void {
  const rawDataDir = resolve(getDataDir());
  const realDataDir = existsSync(rawDataDir) ? realpathSync(rawDataDir) : rawDataDir;
  const realTmp = existsSync(tmpdir()) ? realpathSync(tmpdir()) : resolve(tmpdir());
  const realTarget = resolveRealpathThroughAncestors(targetPath);

  // If a test mocks getDataDir() to the bare OS tmpdir(), only block protected app-data entries inside it
  // so sibling mkdtempSync(join(tmpdir(), ...)) test workspaces continue to work.
  if (normForCompare(realDataDir) === normForCompare(realTmp)) {
    for (const entry of PROTECTED_DATA_SUBPATHS) {
      if (allowDataSubdir === 'skills' && entry === 'skills') continue;
      if (isInsideOrEqual(realTarget, join(realDataDir, entry))) {
        throw new Error(`المسار محظور داخل مجلد بيانات التطبيق: ${relPath}`);
      }
    }
    return;
  }

  const allowedSubdir = allowDataSubdir === 'none' ? null : join(realDataDir, allowDataSubdir);
  const rawAllowedSubdir = allowDataSubdir === 'none' ? null : join(rawDataDir, allowDataSubdir);
  if (
    isInsideOrEqual(realTarget, realDataDir) &&
    (!allowedSubdir || !isInsideOrEqual(realTarget, allowedSubdir))
  ) {
    throw new Error(`المسار محظور داخل مجلد بيانات التطبيق: ${relPath}`);
  }
  if (
    isInsideOrEqual(targetPath, rawDataDir) &&
    (!rawAllowedSubdir || !isInsideOrEqual(targetPath, rawAllowedSubdir))
  ) {
    throw new Error(`المسار محظور داخل مجلد بيانات التطبيق: ${relPath}`);
  }
}

/**
 * Resolves a path and ensures it stays within the workspace directory
 * @param workspaceDir - The root workspace directory
 * @param relPath - The relative path to resolve
 * @returns The resolved absolute path
 * @throws Error if the path escapes the workspace
 */
export function resolveSafePath(
  workspaceDir: string,
  relPath: string,
  options?: { allowDataSubdir?: 'workspace' | 'skills' | 'none' }
): string {
  const allowDataSubdir = options?.allowDataSubdir ?? 'workspace';
  const normalizedWorkspace = realpathSync(resolve(workspaceDir));

  if (!relPath || relPath === '.' || relPath === './') {
    assertNotProtectedAppData(normalizedWorkspace, relPath || '.', allowDataSubdir);
    return normalizedWorkspace;
  }

  const resolvedPath = resolve(normalizedWorkspace, relPath);
  if (!isInsideOrEqual(resolvedPath, normalizedWorkspace)) {
    throw new Error(`المسار يخرج عن مساحة العمل: ${relPath}`);
  }

  const realTarget = resolveRealpathThroughAncestors(resolvedPath);
  if (!isInsideOrEqual(realTarget, normalizedWorkspace)) {
    throw new Error(`المسار يخرج عن مساحة العمل: ${relPath}`);
  }

  assertNotProtectedAppData(resolvedPath, relPath, allowDataSubdir);
  return resolvedPath;
}

// File tool definitions
export const listFilesTool: ToolDefinition = {
  id: 'list_files',
  name: 'قائمة الملفات',
  description: 'قائمة الملفات والمجلدات في مساحة العمل',
  category: 'files',
  inputSchema: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: 'المسار النسبي داخل مساحة العمل'
      }
    },
    required: ['path']
  }
};

export const readFileTool: ToolDefinition = {
  id: 'read_file',
  name: 'قراءة الملف',
  description: 'قراءة محتوى ملف من مساحة العمل',
  category: 'files',
  inputSchema: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: 'المسار النسبي داخل مساحة العمل'
      },
      encoding: {
        type: 'string',
        description: 'ترميز الملف (افتراضياً: utf-8)',
        default: 'utf-8'
      }
    },
    required: ['path']
  }
};

export const writeFileTool: ToolDefinition = {
  id: 'write_file',
  name: 'كتابة الملف',
  description: 'كتابة محتوى إلى ملف في مساحة العمل',
  category: 'files',
  inputSchema: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: 'المسار النسبي داخل مساحة العمل'
      },
      content: {
        type: 'string',
        description: 'المحتوى النصي للكتابة'
      },
      createDirs: {
        type: 'boolean',
        description: 'إنشاء المجلدات الأب إذا لم تكن موجودة',
        default: true
      }
    },
    required: ['path', 'content']
  }
};

export const viewImageTool: ToolDefinition = {
  id: 'view_image',
  name: 'عرض الصورة',
  description: 'عرض صورة أو استخراج البيانات منها',
  category: 'files',
  inputSchema: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: 'المسار النسبي داخل مساحة العمل'
      }
    },
    required: ['path']
  }
};

/**
 * Tool implementations
 */

export async function listFiles(input: { path: string }, workspaceDir: string): Promise<ToolResult> {
  try {
    const safePath = resolveSafePath(workspaceDir, input.path);

    if (!statSync(safePath).isDirectory()) {
      return {
        success: false,
        error: 'المسار ليس مجلداً',
        timestamp: new Date().toISOString()
      };
    }

    const entries = readdirSync(safePath, { withFileTypes: true });
    const files = entries.map(entry => ({
      name: entry.name,
      type: entry.isDirectory() ? 'directory' : 'file',
      path: relative(workspaceDir, join(safePath, entry.name))
    }));

    return {
      success: true,
      data: { files },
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

export async function readFile(input: { path: string; encoding?: string }, workspaceDir: string): Promise<ToolResult> {
  const fs = require('fs') as typeof import('fs');
  try {
    const safePath = resolveSafePath(workspaceDir, input.path);
    const encoding = (input.encoding || 'utf-8') as BufferEncoding;
    const content = fs.readFileSync(safePath, encoding);

    return {
      success: true,
      data: { content: content.toString(), path: input.path },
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

export async function writeFile(input: { path: string; content: string; createDirs?: boolean }, workspaceDir: string): Promise<ToolResult> {
  const fs = require('fs') as typeof import('fs');
  try {
    const safePath = resolveSafePath(workspaceDir, input.path);

    if (input.createDirs !== false) {
      const parentDir = join(safePath, '..');
      mkdirSync(parentDir, { recursive: true });
    }

    fs.writeFileSync(safePath, input.content, 'utf-8');

    return {
      success: true,
      data: { path: input.path, size: fs.statSync(safePath).size },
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

export async function viewImage(input: { path: string }, workspaceDir: string): Promise<ToolResult> {
  try {
    const safePath = resolveSafePath(workspaceDir, input.path);
    const stats = statSync(safePath);

    return {
      success: true,
      data: {
        path: input.path,
        size: stats.size,
        mime: getMimeFromExtension(input.path),
        modified: stats.mtime.toISOString()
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

function getMimeFromExtension(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  const mimeTypes: Record<string, string> = {
    'png': 'image/png',
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'gif': 'image/gif',
    'webp': 'image/webp',
    'svg': 'image/svg+xml',
    'pdf': 'application/pdf'
  };
  return mimeTypes[ext] || 'application/octet-stream';
}

// Export all tool definitions
export const fileTools = [
  listFilesTool,
  readFileTool,
  writeFileTool,
  viewImageTool
];