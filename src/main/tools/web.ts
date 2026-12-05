/**
 * Web tools for SweeT Office
 */
import { safeFetch } from './net';
import { ToolDefinition, ToolResult } from './types';
import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';

/**
 * Web search tool using DuckDuckGo HTML instant search
 */
export const webSearchTool: ToolDefinition = {
  id: 'web_search',
  name: 'بحث ويب',
  description: 'البحث في الويب باستخدام DuckDuckGo',
  category: 'web',
  untrusted: true,
  risk: 'safe',
  inputSchema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'النتيجة البحثية'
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
 * Read URL tool - fetches and extracts readable content from URLs
 */
export const readUrlTool: ToolDefinition = {
  id: 'read_url',
  name: 'قراءة URL',
  description: 'قراءة محتوى صفحة ويب أو ملف PDF',
  category: 'web',
  untrusted: true,
  risk: 'safe',
  inputSchema: {
    type: 'object',
    properties: {
      url: {
        type: 'string',
        description: 'الرابط HTTP/HTTPS'
      },
      extract: {
        type: 'boolean',
        description: 'استخراج المحتوى القابل للقراءة فقط',
        default: true
      }
    },
    required: ['url']
  }
};

/**
 * YouTube transcript tool
 */
export const youtubeTranscriptTool: ToolDefinition = {
  id: 'youtube_transcript',
  name: 'نص يوتيوب',
  description: 'استخراج النص التفسيري من فيديوهات يوتيوب',
  category: 'web',
  untrusted: true,
  risk: 'safe',
  inputSchema: {
    type: 'object',
    properties: {
      videoId: {
        type: 'string',
        description: 'معرف الفيديو على يوتيوب'
      }
    },
    required: ['videoId']
  }
};

export async function webSearch(input: { query: string; limit?: number }, _workspaceDir: string): Promise<ToolResult> {
  try {
    const query = encodeURIComponent(input.query);
    const limit = input.limit || 10;

    const url = `https://html.duckduckgo.com/html/?q=${query}`;
    const response = await safeFetch(url, {
      maxSize: 5 * 1024 * 1024,
      timeout: 15000
    });

    if (!response.ok) {
      return {
        success: false,
        error: `فشل البحث: ${response.status}`,
        timestamp: new Date().toISOString()
      };
    }

    const html = await response.text();
    const results = parseDuckDuckGoResults(html, limit);

    return {
      success: true,
      data: { results, query: input.query },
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

/**
 * Parse DuckDuckGo HTML results
 */
function parseDuckDuckGoResults(html: string, limit: number): Array<{ title: string; url: string; snippet: string }> {
  const results: Array<{ title: string; url: string; snippet: string }> = [];

  try {
    // linkedom's parseHTML returns Window, we cast to any for flexibility
    const doc: any = parseHTML(html);
    const resultRows = Array.from(doc.querySelectorAll('.result__a, .result__url')) as any[];

    for (const row of resultRows.slice(0, limit)) {
      const title = row.textContent || '';
      const url = row.getAttribute('href') || '';

      // Find snippet
      const snippetElement = row.closest('.result')?.querySelector('.result__snippet');
      const snippet = snippetElement?.textContent || '';

      if (title && url) {
        results.push({ title, url, snippet });
      }
    }
  } catch {
    // Return empty results on parse error
  }

  return results;
}

export async function readUrl(input: { url: string; extract?: boolean }, _workspaceDir: string): Promise<ToolResult> {
  try {
    const response = await safeFetch(input.url, {
      maxSize: 50 * 1024 * 1024,
      timeout: 30000
    });

    if (!response.ok) {
      return {
        success: false,
        error: `فشل جلب المحتوى: ${response.status}`,
        timestamp: new Date().toISOString()
      };
    }

    const contentType = response.headers.get('content-type') || '';

    // Handle PDF
    if (contentType.includes('application/pdf')) {
      return readPdf(response);
    }

    // Handle HTML
    if (contentType.includes('text/html')) {
      return readHtml(await response.text(), input.extract !== false);
    }

    // Handle text/plain
    if (contentType.includes('text/')) {
      const text = await response.text();
      return {
        success: true,
        data: {
          contentType,
          content: text,
          url: input.url
        },
        timestamp: new Date().toISOString()
      };
    }

    // Binary content
    const buffer = await response.arrayBuffer();
    return {
      success: true,
      data: {
        contentType,
        content: Buffer.from(buffer).toString('base64'),
        url: input.url,
        isBase64: true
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

/**
 * Extract readable content from HTML using Readability
 */
async function readHtml(html: string, extract: boolean): Promise<ToolResult> {
  try {
    if (!extract) {
      return {
        success: true,
        data: {
          contentType: 'text/html',
          content: html,
          full: true
        },
        timestamp: new Date().toISOString()
      };
    }

    // Parse with linkedom
    const doc: any = parseHTML(html);

    // Use Readability to extract article content
    const reader = new Readability(doc);
    const article = reader.parse();

    if (!article) {
      return {
        success: false,
        error: 'لم يتم استخراج محتوى قابل للقراءة',
        timestamp: new Date().toISOString()
      };
    }

    // Convert to markdown using turndown
    const TurndownService = require('turndown');
    const turndown = new TurndownService();
    const markdown = turndown.turndown(article.content);

    return {
      success: true,
      data: {
        contentType: 'text/markdown',
        title: article.title,
        excerpt: article.excerpt,
        content: markdown,
        byline: article.byline,
        siteName: article.siteName,
        publishedTime: article.publishedTime
      },
      timestamp: new Date().toISOString()
    };
  } catch (error) {
    return {
      success: false,
      error: `خطأ في استخراج المحتوى: ${error instanceof Error ? error.message : 'خطأ غير معروف'}`,
      timestamp: new Date().toISOString()
    };
  }
}

/**
 * Read PDF file using unpdf
 */
async function readPdf(response: Response): Promise<ToolResult> {
  try {
    const arrayBuffer = await response.arrayBuffer();

    // Use dynamic import for unpdf - it exports both named and default
    const unpdfModule = await import('unpdf');
    const defaultExport = (unpdfModule as unknown as { default?: Function }).default;

    if (!defaultExport) {
      return {
        success: false,
        error: 'unpdf لا يقترح دالة واحدة',
        timestamp: new Date().toISOString()
      };
    }

    const pdfNodes = await (defaultExport as (buffer: ArrayBuffer, options: { extractText: boolean }) => Promise<any>)(arrayBuffer, {
      extractText: true
    });

    const textContent = pdfNodes.pages
      .map(function(page: unknown) {
        const pageObj = page as { text?: string };
        return pageObj.text || '';
      })
      .join('\n\n');

    return {
      success: true,
      data: {
        contentType: 'application/pdf',
        content: textContent,
        pageCount: pdfNodes.numPages
      },
      timestamp: new Date().toISOString()
    };
  } catch (error) {
    return {
      success: false,
      error: `خطأ في قراءة PDF: ${error instanceof Error ? error.message : 'خطأ غير معروف'}`,
      timestamp: new Date().toISOString()
    };
  }
}

export async function youtubeTranscript(input: { videoId: string }, _workspaceDir: string): Promise<ToolResult> {
  try {
    // Use youtube-transcript library
    const yt = require('youtube-transcript');

    const transcript = await yt.getTranscript(input.videoId);

    const content = transcript
      .map(function(segment: unknown) {
        const segmentObj = segment as { text: string };
        return segmentObj.text;
      })
      .join('\n');

    return {
      success: true,
      data: {
        videoId: input.videoId,
        content,
        segments: transcript.length
      },
      timestamp: new Date().toISOString()
    };
  } catch (error) {
    return {
      success: false,
      error: `فشل استخراج النص التفسيري: ${error instanceof Error ? error.message : 'خطأ غير معروف'}`,
      timestamp: new Date().toISOString()
    };
  }
}

export const getDatetimeTool: ToolDefinition = {
  id: 'get_datetime',
  name: 'التاريخ والوقت',
  description: 'الحصول على التاريخ والوقت الحاليين',
  category: 'web',
  untrusted: false,
  risk: 'safe',
  inputSchema: {
    type: 'object',
    properties: {},
  },
};

export const webTools = [
  webSearchTool,
  readUrlTool,
  youtubeTranscriptTool,
  getDatetimeTool,
];

export type { ToolDefinition, ToolResult };