import { describe, it, expect, vi, afterEach } from 'vitest';
import * as net from '../src/main/tools/net';
import * as vault from '../src/main/vault';
import { stockFootage } from '../src/main/tools/media';
import { Browser } from '../src/main/browser';

describe('Task 12: P2 & Security Stage B', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Stage B: Browser.open rejects non-http/https URLs without loading them', async () => {
    const send = vi.fn();
    const browser = new Browser({ window: {} as any, send });
    const loadURL = vi.fn();
    (browser as any).view = { webContents: {} };
    (browser as any)._webContents = { loadURL };

    await browser.open('file:///C:/Windows/win.ini');
    await browser.open('javascript:alert(1)');

    expect(loadURL).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledWith(
      'browser-error',
      expect.objectContaining({ error: expect.stringMatching(/http|protocol/i) })
    );
  });

  it('Stage B: vault.encryptionAvailable respects safeStorage.isEncryptionAvailable()', () => {
    const electron = require('electron');
    if (electron?.safeStorage) {
      const orig = electron.safeStorage.isEncryptionAvailable;
      electron.safeStorage.isEncryptionAvailable = () => false;
      try {
        expect(vault.encryptionAvailable()).toBe(false);
      } finally {
        electron.safeStorage.isEncryptionAvailable = orig;
      }
    }
  });

  it('P2: stockFootage parses Pexels photos response for type=image', async () => {
    vi.spyOn(vault, 'getSecret').mockReturnValue('pexels-key');
    vi.spyOn(net, 'safeFetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          photos: [
            {
              id: 42,
              alt: 'Cute cat',
              url: 'https://www.pexels.com/photo/42/',
              src: { medium: 'https://images.pexels.com/42-med.jpg', original: 'https://images.pexels.com/42.jpg' },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      ) as any
    );

    const res = await stockFootage({ query: 'cat', type: 'image', limit: 1 }, process.cwd());
    expect(res.success).toBe(true);
    expect((res.data as any)?.results).toEqual([
      {
        id: 42,
        title: 'Cute cat',
        url: 'https://www.pexels.com/photo/42/',
        thumbnail: 'https://images.pexels.com/42-med.jpg',
      },
    ]);
  });

  it('P2: stockFootage parses Pexels video response cleanly without thUMBNAIL typo', async () => {
    vi.spyOn(vault, 'getSecret').mockReturnValue('pexels-key');
    vi.spyOn(net, 'safeFetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          videos: [
            {
              id: 7,
              url: 'https://www.pexels.com/video/7/',
              image: 'https://images.pexels.com/video-7.jpg',
              duration: 12,
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      ) as any
    );

    const res = await stockFootage({ query: 'ocean', type: 'video', limit: 1 }, process.cwd());
    expect(res.success).toBe(true);
    expect((res.data as any)?.results).toEqual([
      {
        id: 7,
        title: 'ocean',
        url: 'https://www.pexels.com/video/7/',
        thumbnail: 'https://images.pexels.com/video-7.jpg',
        duration: 12,
      },
    ]);
  });
});
