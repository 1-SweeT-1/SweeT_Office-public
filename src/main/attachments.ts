/**
 * Attachment handling for SweeT Office
 * File selection dialogs and metadata extraction
 */
import { dialog, BrowserWindow } from 'electron';
import { statSync } from 'fs';
import { extname } from 'path';

export interface AttachmentMeta {
  name: string;
  path: string;
  size: number;
  kind: 'file' | 'image' | 'text' | 'binary';
}

// MIME types for common file types
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.bmp', '.ico']);
const TEXT_EXTENSIONS = new Set(['.txt', '.md', '.json', '.csv', '.xml', '.yaml', '.yml', '.html', '.css', '.js', '.ts', '.py']);

// Max file size for attachments (50MB)
const MAX_ATTACHMENT_SIZE = 50 * 1024 * 1024;

/**
 * Pick attachments using Electron dialog
 * @param win - The BrowserWindow to parent the dialog to
 * @param options - Dialog options
 * @returns Array of attachment metadata
 */
export async function pickAttachments(
  win: BrowserWindow | null,
  options?: {
    multiple?: boolean;
    accept?: string[]; // File type filters
    maxSize?: number; // Max file size in bytes
  }
): Promise<{ ok: boolean; attachments?: AttachmentMeta[]; error?: string }> {
  try {
    const dialogOptions: Electron.OpenDialogOptions = {
      properties: options?.multiple ? ['openFile', 'multiSelections'] : ['openFile'],
      title: 'اختر المرفقات',
      message: 'حدد الملفات التي تريد إرفاقها',
      securityScopedBookmarks: true
    };

    // Set file type filters
    if (options?.accept && options.accept.length > 0) {
      dialogOptions.filters = options.accept.map(t => {
        const ext = t.startsWith('.') ? t : `.${t}`;
        return {
          name: t.replace('.', ' '),
          extensions: [ext.slice(1)]
        };
      });
    } else {
      // Default: allow common file types
      dialogOptions.filters = [
        { name: 'جميع الملفات', extensions: ['*'] },
        { name: 'الصور', extensions: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'] },
        { name: 'النصوص', extensions: ['txt', 'md', 'json', 'csv', 'xml', 'yaml', 'yml'] },
        { name: 'وثائق', extensions: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'] },
        { name: 'كود', extensions: ['js', 'ts', 'py', 'java', 'cpp', 'c', 'h', 'rs'] }
      ];
    }

    const result = await dialog.showOpenDialog(win || BrowserWindow.getAllWindows()[0] || null, dialogOptions);

    if (result.canceled) {
      return { ok: true, attachments: [] };
    }

    // Process selected files
    const maxSize = options?.maxSize ?? MAX_ATTACHMENT_SIZE;
    const attachments: AttachmentMeta[] = [];

    for (const filePath of result.filePaths) {
      try {
        const stats = statSync(filePath);

        // Check file size
        if (stats.size > maxSize) {
          return {
            ok: false,
            error: `حجم الملف كبير جداً: ${filePath}. الحد الأقصى هو ${formatBytes(maxSize)}`
          };
        }

        const ext = extname(filePath).toLowerCase();
        const kind = determineKind(ext, stats.size);

        attachments.push({
          name: filePath.split(/[/\\]/).pop() || filePath,
          path: filePath,
          size: stats.size,
          kind
        });
      } catch (e) {
        // Skip files that can't be accessed
        continue;
      }
    }

    return { ok: true, attachments };

  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'فشل في اختيار الملفات'
    };
  }
}

/**
 * Determine file kind based on extension
 */
function determineKind(ext: string, size: number): AttachmentMeta['kind'] {
  if (IMAGE_EXTENSIONS.has(ext)) {
    return 'image';
  }

  if (TEXT_EXTENSIONS.has(ext)) {
    return 'text';
  }

  // Check if small file is likely text
  if (size < 1024 * 1024) { // 1MB
    return 'text';
  }

  return 'binary';
}

/**
 * Format bytes to human readable string
 */
function formatBytes(bytes: number): string {
  const units = ['بايت', 'كيلوبايت', 'ميجابايت', 'جيجابايت'];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) {
    bytes /= 1024;
    i++;
  }
  return `${bytes.toFixed(1)} ${units[i]}`;
}

/**
 * Validate a file path for security
 * Checks for path traversal and other attacks
 */
export function validateFilePath(filePath: string): { ok: boolean; error?: string } {
  // Check for null bytes
  if (filePath.includes('\0')) {
    return { ok: false, error: 'المسار غير صالح' };
  }

  // Check for path traversal
  if (filePath.includes('..') || filePath.startsWith('/') || filePath.match(/^[A-Za-z]:/)) {
    return { ok: false, error: 'المسار يخرج عن السماح' };
  }

  return { ok: true };
}

/**
 * Get file extension with MIME type detection
 */
export function getFileInfo(filePath: string): { ext: string; mime: string } | null {
  try {
    const ext = extname(filePath).toLowerCase();

    const mimeMap: Record<string, string> = {
      // Images
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.svg': 'image/svg+xml',
      '.webp': 'image/webp',

      // Documents
      '.pdf': 'application/pdf',
      '.doc': 'application/msword',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.xls': 'application/vnd.ms-excel',
      '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',

      // Text
      '.txt': 'text/plain',
      '.md': 'text/markdown',
      '.json': 'application/json',
      '.csv': 'text/csv',
      '.xml': 'application/xml',
      '.yaml': 'application/x-yaml',
      '.yml': 'application/x-yaml',

      // Code
      '.js': 'application/javascript',
      '.ts': 'application/typescript',
      '.py': 'text/x-python',
      '.java': 'text/x-java-source',
      '.cpp': 'text/x-c++src',
      '.c': 'text/x-c',
      '.h': 'text/x-c',
      '.rs': 'text/x-rust'
    };

    return {
      ext,
      mime: mimeMap[ext] || 'application/octet-stream'
    };
  } catch {
    return null;
  }
}