// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import { readFileSync } from 'fs';
import { join } from 'path';
import MarkdownView from '../src/renderer/src/components/MarkdownView';
import * as net from '../src/main/tools/net';
import * as vault from '../src/main/vault';
import { stockFootage, kieGenerate } from '../src/main/tools/media';
import { safeFetch as securitySafeFetch } from '../src/main/security';
import { starwireFetch } from '../src/main/starwire';

describe('Task 11 P0 & P1 fixes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('P0-1: MarkdownView neutralizes raw HTML XSS and javascript: URLs while preserving markdown', () => {
    const payload = [
      'Hello **world**',
      '<script>window.__xss = true</script>',
      '<img src="x" onerror="window.__xss=true" />',
      '[click](javascript:alert(1))',
      '[safe](https://example.com)',
    ].join('\n\n');

    const { container } = render(<MarkdownView content={payload} />);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();

    const links = Array.from(container.querySelectorAll('a'));
    const hrefs = links.map((a) => a.getAttribute('href') || '');
    expect(hrefs.some((h) => h.toLowerCase().startsWith('javascript:'))).toBe(false);
    expect(hrefs).toContain('https://example.com');
    expect(container.querySelector('strong')?.textContent).toBe('world');
  });

  it('P0-2: starwire.ts uses safeFetch from net.ts (no raw fetch calls) and blocks loopback URLs', async () => {
    const src = readFileSync(join(process.cwd(), 'src/main/starwire.ts'), 'utf-8');
    expect(src).not.toMatch(/\bawait fetch\(/);
    await expect(
      starwireFetch('http://127.0.0.1:9999/index.json', 0)
    ).rejects.toThrow(/غير مسموح|خاص|محظور|محلي|private|blocked|local|forbidden/i);
  });

  it('P0-3: security.safeFetch blocks private/loopback IPs (SSRF guard)', async () => {
    await expect(securitySafeFetch('http://127.0.0.1:8080/secret')).rejects.toThrow(/غير مسموح|خاص|محظور|محلي|private|blocked|local|forbidden/i);
    await expect(securitySafeFetch('http://169.254.169.254/latest/meta-data')).rejects.toThrow(/غير مسموح|خاص|محظور|محلي|private|blocked|local|forbidden/i);
  });

  it('P1-1: stockFootage uses Pexels photos endpoint for image type and reads vault secret', async () => {
    vi.spyOn(vault, 'getSecret').mockImplementation((k: string) =>
      k === 'tool:pexels' ? 'vault-pexels-key' : null
    );
    const fetchSpy = vi.spyOn(net, 'safeFetch').mockResolvedValue(
      new Response(JSON.stringify({ photos: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }) as any
    );

    const res = await stockFootage({ query: 'cats', type: 'image', limit: 3 }, process.cwd());
    expect(res.success).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl, calledOpts] = fetchSpy.mock.calls[0];
    expect(String(calledUrl)).toContain('https://api.pexels.com/v1/search?');
    expect((calledOpts?.headers as Record<string, string>)?.Authorization).toBe('vault-pexels-key');
  });

  it('P1-2: kie reads vault secret tool:kie instead of duplicated env fallback', async () => {
    vi.spyOn(vault, 'getSecret').mockImplementation((k: string) =>
      k === 'tool:kie' ? 'vault-kie-key' : null
    );
    const fetchSpy = vi.spyOn(net, 'safeFetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'task-1' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }) as any
    );

    const res = await kieGenerate({ prompt: 'test prompt' }, process.cwd());
    expect(res.success).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body || '{}'));
    expect(body.apiKey).toBe('vault-kie-key');
  });
});
