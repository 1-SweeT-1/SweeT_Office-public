/**
 * Media tools for SweeT Office
 * Stock footage and AI generation tools
 */
import { readFileSync, statSync } from 'fs';
import { extname } from 'path';
import { safeFetch } from './net';
import { resolveSafePath } from './files';
import { getSecret } from '../vault';
import { ToolDefinition, ToolResult } from './types';

export const KIE_API_BASE = 'https://api.kie.ai';
export const MAX_KIE_UPLOAD_BYTES = 10485760; // 10 MB

export const KIE_UPLOAD_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
};

/**
 * Stock footage tool - Pexels API integration
 */
export const stockFootageTool: ToolDefinition = {
  id: 'stock_footage',
  name: 'مؤثرات مشتركة',
  description: 'البحث عن مؤثرات فيديو وصور مجانية من Pexels',
  category: 'stock',
  untrusted: true,
  risk: 'safe',
  inputSchema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'النتيجة البحثية'
      },
      type: {
        type: 'string',
        description: 'نوع المحتوى: video أو image',
        default: 'video'
      },
      limit: {
        type: 'integer',
        description: 'حد عدد النتائج',
        default: 10
      }
    },
    required: ['query']
  }
};

/**
 * Kie.ai generation tool
 */
export const kieGenerateTool: ToolDefinition = {
  id: 'kie_generate',
  name: 'توليد Kie.ai',
  description: 'إنشاء محتوى AI عبر Kie.ai',
  category: 'kie',
  untrusted: true,
  risk: 'medium',
  inputSchema: {
    type: 'object',
    properties: {
      prompt: {
        type: 'string',
        description: 'النص المطلوب توليده'
      },
      taskType: {
        type: 'string',
        description: 'نوع المهمة: text, image, code',
        default: 'text'
      },
      model: {
        type: 'string',
        description: 'النموذج المطلوب استخدامه'
      }
    },
    required: ['prompt']
  }
};

/**
 * Tool implementations
 */

export async function stockFootage(
  input: { query: string; type?: string; limit?: number },
  _workspaceDir: string
): Promise<ToolResult> {
  try {
    const limit = input.limit || 10;
    const mediaType = input.type || 'video';
    const url = `https://api.pexels.com/videos/search?query=${encodeURIComponent(input.query)}&per_page=${limit}`;

    const headers: HeadersInit = {
      'Authorization': process.env.PEXELS_API_KEY || process.env.PEXELS_API_KEY || ''
    };

    const endpoint = mediaType === 'image'
      ? `https://api.pexels.com/videos/search?query=${encodeURIComponent(input.query)}&per_page=${limit}`
      : url;

    const response = await safeFetch(endpoint, {
      maxSize: 5 * 1024 * 1024,
      timeout: 15000,
      headers
    });

    if (!response.ok) {
      if (response.status === 401) {
        return {
          success: false,
          error: 'مفتاح API غير مُهيأ لـ Pexels',
          timestamp: new Date().toISOString()
        };
      }
      return {
        success: false,
        error: `فشل البحث في Pexels: ${response.status}`,
        timestamp: new Date().toISOString()
      };
    }

    const data = await response.json() as any;
    const results: Array<{
      id: number;
      title: string;
      url: string;
      thumbnail: string;
      duration?: number;
    }> = [];

    if (mediaType === 'image') {
      for (const video of (data.video_results || [])) {
        if (video.video_preview) {
          results.push({
            id: video.id,
            title: video.video_tags?.map((t: any) => t?.tag)?.join(', ') || input.query,
            url: video.url,
            thumbnail: video.video_preview,
            duration: video.duration
          });
        }
      }
    } else {
      for (const video of data.results || []) {
        results.push({
          id: video.id,
          title: video.title || input.query,
          url: video.url,
          thumbnail: video.thUMBNAIL || video.thumbnail,
          duration: video.duration
        });
      }
    }

    return {
      success: true,
      data: { results, query: input.query, type: mediaType },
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

export async function kieGenerate(
  input: { prompt: string; taskType?: string; model?: string },
  _workspaceDir: string
): Promise<ToolResult> {
  try {
    const taskType = input.taskType || 'text';
    const url = 'https://api.kie.ai/v1/tasks';

    const body = {
      prompt: input.prompt,
      type: taskType,
      model: input.model || 'gpt-4',
      apiKey: process.env.KIE_API_KEY || process.env.KIE_API_KEY
    };

    const response = await safeFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body),
      maxSize: 10 * 1024 * 1024,
      timeout: 60000
    });

    if (!response.ok) {
      if (response.status === 401) {
        return {
          success: false,
          error: 'مفتاح API غير مُهيأ لـ Kie.ai',
          timestamp: new Date().toISOString()
        };
      }
      return {
        success: false,
        error: `فشل توليد المحتوى: ${response.status}`,
        timestamp: new Date().toISOString()
      };
    }

    const data = await response.json() as any;

    return {
      success: true,
      data: {
        prompt: input.prompt,
        result: data.result || data.response || data.output,
        usage: data.usage,
        model: data.model || input.model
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

export const kieUploadTool: ToolDefinition = {
  id: 'kie_upload',
  name: 'رفع إلى Kie.ai',
  description: 'رفع ملف من مساحة عمل الشركة إلى خدمة Kie.ai وإرجاع رابط الاستضافة',
  category: 'kie',
  untrusted: true,
  risk: 'medium',
  inputSchema: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: 'المسار النسبي للملف داخل مساحة العمل'
      }
    },
    required: ['path']
  }
};

export async function kieUpload(
  input: { path: string },
  workspaceDir: string,
  options?: { apiUrl?: string; apiKey?: string; maxBytes?: number; allowLocal?: boolean }
): Promise<ToolResult> {
  try {
    const safePath = resolveSafePath(workspaceDir, input.path);
    const st = statSync(safePath);
    if (!st.isFile()) {
      return {
        success: false,
        error: 'المسار المحدد ليس ملفاً',
        timestamp: new Date().toISOString()
      };
    }

    const maxBytes = options?.maxBytes ?? MAX_KIE_UPLOAD_BYTES;
    if (st.size > maxBytes) {
      return {
        success: false,
        error: `حجم الملف يتجاوز الحد الأقصى (${maxBytes} bytes)`,
        timestamp: new Date().toISOString()
      };
    }

    const ext = extname(safePath).toLowerCase();
    const mime = KIE_UPLOAD_MIME[ext];
    if (!mime) {
      return {
        success: false,
        error: 'only images (png, jpg, webp), audio (mp3, wav, m4a, aac, ogg) and mp4 can be uploaded',
        timestamp: new Date().toISOString()
      };
    }

    const uploadUrl = options?.apiUrl || `${KIE_API_BASE}/api/file-base64-upload`;
    const parsedUrl = new URL(uploadUrl);
    if (parsedUrl.hostname !== 'api.kie.ai' && !options?.allowLocal) {
      return {
        success: false,
        error: `Refused to send Kie.ai key to untrusted host: ${parsedUrl.hostname}`,
        timestamp: new Date().toISOString()
      };
    }

    const apiKey = options?.apiKey ?? getSecret('tool:kie') ?? process.env.KIE_API_KEY ?? '';
    if (!apiKey) {
      return {
        success: false,
        error: 'مفتاح API غير مُهيأ لـ Kie.ai',
        timestamp: new Date().toISOString()
      };
    }

    const fileBytes = readFileSync(safePath);
    const response = await safeFetch(uploadUrl, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
        accept: 'application/json'
      },
      body: JSON.stringify({
        base64Data: `data:${mime};base64,${fileBytes.toString('base64')}`,
        uploadPath: 'sweet-office',
        fileName: `${Date.now()}${ext}`
      }),
      maxSize: 5 * 1024 * 1024,
      timeout: 120000,
      allowLocal: options?.allowLocal
    });

    const data = (await response.json()) as any;
    const url = data?.data?.downloadUrl || '';
    if (!response.ok || data?.code !== 200 || !url) {
      if (response.status === 401 || response.status === 403 || data?.code === 401) {
        return {
          success: false,
          error: 'فشل المصادقة مع Kie.ai (مفتاح غير صالح)',
          timestamp: new Date().toISOString()
        };
      }
      return {
        success: false,
        error: `فشل رفع الملف إلى Kie.ai: ${data?.code ?? response.status}`,
        timestamp: new Date().toISOString()
      };
    }

    return {
      success: true,
      data: { url, path: input.path, size: st.size },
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

export const mediaTools = [
  stockFootageTool,
  kieGenerateTool,
  kieUploadTool
];

export type { ToolDefinition, ToolResult };