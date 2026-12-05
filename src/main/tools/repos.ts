/**
 * Repository tools for SweeT Office
 * GitHub and other repo search/read functionality
 */
import { safeFetch } from './net';
import { searchRepos } from '../starwire';
import { ToolDefinition, ToolResult } from './types';

/**
 * GitHub search tool
 */
export const githubSearchTool: ToolDefinition = {
  id: 'github_search',
  name: 'بحث GitHub',
  description: 'البحث في مستودعات GitHub باستخدام GitHub API',
  category: 'repos',
  untrusted: true,
  risk: 'safe',
  inputSchema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'استعلام البحث (مثال: language:typescript stars:>100)'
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
 * GitHub read tool
 */
export const githubReadTool: ToolDefinition = {
  id: 'github_read',
  name: 'قراءة GitHub',
  description: 'قراءة ملف أو محتوى من مستودع GitHub',
  category: 'repos',
  untrusted: true,
  risk: 'safe',
  inputSchema: {
    type: 'object',
    properties: {
      owner: {
        type: 'string',
        description: 'مالك المستودع'
      },
      repo: {
        type: 'string',
        description: 'اسم المستودع'
      },
      path: {
        type: 'string',
        description: 'المسار داخل المستودع'
      },
      ref: {
        type: 'string',
        description: 'الفرع أو الإصدار (اختياري)'
      }
    },
    required: ['owner', 'repo', 'path']
  }
};

/**
 * Tool implementations
 */

export async function githubSearch(
  input: { query: string; limit?: number },
  _workspaceDir: string
): Promise<ToolResult> {
  try {
    const limit = input.limit || 10;
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(input.query)}&per_page=${limit}`;

    const response = await safeFetch(url, {
      maxSize: 5 * 1024 * 1024,
      timeout: 15000
    });

    if (!response.ok) {
      if (response.status === 403) {
        return {
          success: false,
          error: 'تم تجاوز حد الاستخدام لـ GitHub API',
          timestamp: new Date().toISOString()
        };
      }
      return {
        success: false,
        error: `فشل البحث في GitHub: ${response.status}`,
        timestamp: new Date().toISOString()
      };
    }

    const data = await response.json() as any;
    const items = data.items || [];

    const results = items.map((item: any) => ({
      name: item.full_name,
      description: item.description,
      url: item.html_url,
      stars: item.stargazers_count,
      forks: item.forks_count,
      language: item.language,
      owner: item.owner?.login,
      repo: item.name
    }));

    return {
      success: true,
      data: { results, query: input.query, totalCount: data.total_count },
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

export async function githubRead(
  input: { owner: string; repo: string; path: string; ref?: string },
  _workspaceDir: string
): Promise<ToolResult> {
  try {
    const ref = input.ref || 'main';
    const url = `https://api.github.com/repos/${input.owner}/${input.repo}/contents/${input.path}?ref=${ref}`;

    const response = await safeFetch(url, {
      maxSize: 10 * 1024 * 1024,
      timeout: 15000
    });

    if (!response.ok) {
      if (response.status === 404) {
        return {
          success: false,
          error: 'الملف غير موجود',
          timestamp: new Date().toISOString()
        };
      }
      return {
        success: false,
        error: `فشل قراءة الملف: ${response.status}`,
        timestamp: new Date().toISOString()
      };
    }

    const data = await response.json() as any;

    if (data.encoding === 'base64' && data.content) {
      const content = Buffer.from(data.content, 'base64').toString('utf-8');

      return {
        success: true,
        data: {
          path: input.path,
          owner: input.owner,
          repo: input.repo,
          ref,
          content,
          size: data.size,
          type: data.type
        },
        timestamp: new Date().toISOString()
      };
    }

    return {
      success: false,
      error: 'نوع المحتوى غير دعم',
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

export const findReposTool: ToolDefinition = {
  id: 'find_repos',
  name: 'مستكشف الريبوهات',
  description: 'يبحث في فهرس منتقى من آلاف المستودعات المفتوحة عن ما يناسب المهمة',
  category: 'repos',
  untrusted: true,
  risk: 'safe',
  inputSchema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'Keywords, e.g. "video captions" or "seo skill".'
      },
      skills_only: {
        type: 'boolean',
        description: 'Only repos that look like agent skills.'
      },
      count: {
        type: 'integer',
        description: 'Number of results, 1-15. Default 8.'
      }
    },
    required: ['query'],
    additionalProperties: false
  }
};

export async function findRepos(
  input: { query?: string; topic?: string; skills_only?: boolean; count?: number; limit?: number },
  _workspaceDir: string
): Promise<ToolResult> {
  try {
    const q = typeof input.query === 'string' ? input.query : typeof input.topic === 'string' ? input.topic : '';
    const rawCount = typeof input.count === 'number' ? input.count : input.limit;
    const count = typeof rawCount === 'number' ? Math.min(15, Math.max(1, Math.trunc(rawCount))) : 8;

    const hits = await searchRepos({
      q,
      skillsOnly: input.skills_only === true,
      limit: count
    });

    const results = hits.map((hit: any) => ({
      repo: hit.repo,
      name: hit.repo || hit.name,
      line: hit.line || hit.description || '',
      stars: hit.stars,
      language: hit.language,
      license: hit.license,
      url: hit.url || `https://github.com/${hit.repo}`,
    }));

    return {
      success: true,
      data: { query: q, total: results.length, results },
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

export const reposTools = [
  githubSearchTool,
  githubReadTool,
  findReposTool
];