/**
 * Network tools for SweeT Office
 */
import ipaddr from 'ipaddr.js';
import dns from 'dns';
import { fetch } from 'undici';
import { ToolDefinition, ToolResult } from './types';

/**
 * Check if an IP address is private, loopback, link-local, multicast, or otherwise blocked
 * @param ip - The IP address to check (can be IPv4 or IPv6 string)
 * @returns true if the IP should be blocked
 */
export function isPrivateOrBlockedIp(ip: string): boolean {
  try {
    const parsed = ipaddr.parse(ip);

    if (parsed instanceof ipaddr.IPv4) {
      // Check for loopback (127.0.0.0/8)
      if (parsed.octets[0] === 127) return true;
      // Check for link-local (169.254.0.0/16)
      if (parsed.octets[0] === 169 && parsed.octets[1] === 254) return true;
      // Check for private Class A (10.0.0.0/8)
      if (parsed.octets[0] === 10) return true;
      // Check for private Class B (172.16.0.0/12)
      if (parsed.octets[0] === 172 && parsed.octets[1] >= 16 && parsed.octets[1] <= 31) return true;
      // Check for private Class C (192.168.0.0/16)
      if (parsed.octets[0] === 192 && parsed.octets[1] === 168) return true;
      // Check for multicast (224.0.0.0/4)
      if (parsed.octets[0] >= 224 && parsed.octets[0] < 240) return true;
      // Check for unspecified (0.0.0.0)
      if (parsed.octets.every(o => o === 0)) return true;
      return false;
    } else if (parsed instanceof ipaddr.IPv6) {
      const parts = parsed.parts;

      // Check for loopback (::1)
      if (parts[7] === 1 && parts.slice(0, 7).every(p => p === 0)) return true;
      // Check for link-local (fe80::/10) - first 10 bits are 1111111010
      if ((parts[0] & 0xffc0) === 0xfe80) return true;
      // Check for ULA (fc00::/7) - first 7 bits are 1111110
      if ((parts[0] & 0xfe00) === 0xfc00) return true;
      // Check for multicast (ff00::/8) - first 8 bits are 11111111
      if ((parts[0] & 0xff00) === 0xff00) return true;
      // Check for unspecified (::)
      if (parts.every(p => p === 0)) return true;
      return false;
    }

    return false;
  } catch {
    // If we can't parse the IP, consider it blocked
    return true;
  }
}

/**
 * Resolve IP addresses for a hostname and check if any are blocked
 */
async function resolveAndCheckHostname(hostname: string): Promise<boolean> {
  return new Promise((resolve) => {
    dns.lookup(hostname, { all: true }, (err, addresses) => {
      if (err || !addresses || addresses.length === 0) {
        resolve(true);
        return;
      }

      for (const addr of addresses) {
        const ip = typeof addr === 'string' ? addr : addr.address;
        if (isPrivateOrBlockedIp(ip)) {
          resolve(true);
          return;
        }
      }

      resolve(false);
    });
  });
}

/**
 * Validate and resolve a URL, ensuring it's safe to access
 * @param rawUrl - The raw URL string to validate
 * @param allowLocal - Whether to allow localhost/private IPs (default: false)
 * @returns The resolved URL object
 * @throws Error if the URL is invalid or points to a blocked resource
 */
export async function assertSafeUrl(rawUrl: string, allowLocal: boolean = false): Promise<URL> {
  let url: URL;

  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('URL غير صالح');
  }

  // Only allow http and https schemes
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`البروتوكول غير مسموح: ${url.protocol}. فقط http وhttps مسمواحة.`);
  }

  if (!allowLocal) {
    const hostname = url.hostname;

    // Check if hostname is an IP address
    try {
      if (isPrivateOrBlockedIp(hostname)) {
        throw new Error('العنوان IP غير مسموح');
      }
    } catch {
      // Not an IP address or parsing failed - check via DNS
      const hasBlockedAddress = await resolveAndCheckHostname(hostname);
      if (hasBlockedAddress) {
        throw new Error('العنوان IP غير مسموح عبر DNS');
      }
    }
  }

  return url;
}

/**
 * Safe fetch wrapper with guards
 * @param url - The URL to fetch
 * @param options - Fetch options
 */
export async function safeFetch(
  url: string | URL,
  options: RequestInit & { allowLocal?: boolean; maxSize?: number; timeout?: number } = {}
): Promise<Response> {
  const urlStr = url.toString();

  // Validate URL
  const validatedUrl = await assertSafeUrl(urlStr, options.allowLocal);

  // Set reasonable defaults
  const timeout = options.timeout || 30000; // 30 seconds

  // Build fetch options compatible with undici
  const fetchOptions: RequestInit = {
    ...options,
    redirect: 'manual', // Handle redirects manually for security
  };

  // Use undici fetch with timeout
  const controller = new AbortController();
  fetchOptions.signal = controller.signal;

  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(validatedUrl.toString(), fetchOptions as any);
    return response as any;
  } finally {
    clearTimeout(timeoutId);
  }
}

// Network tool definitions
export const httpGetTool: ToolDefinition = {
  id: 'http-get',
  name: 'HTTP GET',
  description: 'جلب محتوى من عنوان URL بأمان',
  category: 'net',
  inputSchema: {
    type: 'object',
    properties: {
      url: {
        type: 'string',
        description: 'الرابط HTTP/HTTPS'
      },
      maxSize: {
        type: 'integer',
        description: 'الحد الأقصى لحجم المحتوى بالبايتات',
        default: 10485760
      },
      timeout: {
        type: 'integer',
        description: 'مدة الانتظار بالملي ثانية',
        default: 30000
      }
    },
    required: ['url']
  }
};

export const dnsLookupTool: ToolDefinition = {
  id: 'dns-lookup',
  name: 'DNS Lookup',
  description: 'البحث عن عنوان IP لنطاق ما',
  category: 'net',
  inputSchema: {
    type: 'object',
    properties: {
      hostname: {
        type: 'string',
        description: 'اسم النطاق للبحث عنه'
      }
    },
    required: ['hostname']
  }
};

/**
 * Tool implementations
 */

export async function httpGet(input: { url: string; maxSize?: number; timeout?: number }, _workspaceDir: string): Promise<ToolResult> {
  try {
    const response = await safeFetch(input.url, {
      maxSize: input.maxSize,
      timeout: input.timeout
    });

    const res = response as any;
    if (!res.ok) {
      return {
        success: false,
        error: `فشل الطلب: ${res.status} ${res.statusText}`,
        timestamp: new Date().toISOString()
      };
    }

    const contentType = res.headers.get('content-type') || 'text/plain';
    let content: string;

    if (contentType.includes('application/json')) {
      content = JSON.stringify(await res.json(), null, 2);
    } else if (contentType.startsWith('text/')) {
      content = await res.text();
    } else {
      const buffer = await res.arrayBuffer();
      content = Buffer.from(buffer).toString('base64');
    }

    return {
      success: true,
      data: {
        status: res.status,
        contentType,
        content,
        headers: Object.fromEntries(res.headers.entries())
      },
      timestamp: new Date().toISOString()
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('abort')) {
      return {
        success: false,
        error: 'انتهت مدة الانتظار',
        timestamp: new Date().toISOString()
      };
    }

    return {
      success: false,
      error: error instanceof Error ? error.message : 'خطأ غير معروف',
      timestamp: new Date().toISOString()
    };
  }
}

export async function dnsLookup(input: { hostname: string }, _workspaceDir: string): Promise<ToolResult> {
  return new Promise((resolve) => {
    dns.lookup(input.hostname, { all: true }, (err, addresses) => {
      if (err) {
        resolve({
          success: false,
          error: err.message,
          timestamp: new Date().toISOString()
        });
        return;
      }

      resolve({
        success: true,
        data: {
          hostname: input.hostname,
          addresses: addresses?.map((a: any) => typeof a === 'string' ? a : a.address) || []
        },
        timestamp: new Date().toISOString()
      });
    });
  });
}

// Export all network tool definitions
export const netTools = [
  httpGetTool,
  dnsLookupTool
];