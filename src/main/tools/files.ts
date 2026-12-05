/**
 * File tools for SweeT Office
 */
import { join, resolve, relative, isAbsolute } from 'path';
import { statSync, realpathSync, readdirSync, mkdirSync } from 'fs';
import { ToolDefinition, ToolResult } from './types';

/**
 * Resolves a path and ensures it stays within the workspace directory
 * @param workspaceDir - The root workspace directory
 * @param relPath - The relative path to resolve
 * @returns The resolved absolute path
 * @throws Error if the path escapes the workspace
 */
export function resolveSafePath(workspaceDir: string, relPath: string): string {
  // Normalize the workspace directory - must exist
  const normalizedWorkspace = realpathSync(resolve(workspaceDir));

  // Handle empty or current directory
  if (!relPath || relPath === '.' || relPath === './') {
    return normalizedWorkspace;
  }

  // Resolve the target path (may not exist yet - e.g., when creating a new file)
  const resolvedPath = resolve(normalizedWorkspace, relPath);

  // Check if the resolved path is within the workspace
  // We use the normalized workspace for the relative check, not the target's realpath
  // This allows validating paths that don't exist yet
  const relativePath = relative(normalizedWorkspace, resolvedPath);

  // If relative path starts with '..', it's outside workspace
  if (relativePath.startsWith('..') || isAbsolute(relativePath)) {
    throw new Error(`المسار يخرج عن مساحة العمل: ${relPath}`);
  }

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

    if (input.createDirs) {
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