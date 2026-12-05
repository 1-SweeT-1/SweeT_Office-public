import { describe, it, expect, vi } from 'vitest';
import { Browser } from '../src/main/browser';

describe('Task 6: Browser command allowlist and navigate URL validation', () => {
  function makeBrowser() {
    const mockWebContents: any = {
      goBack: vi.fn(),
      goForward: vi.fn(),
      reload: vi.fn(),
      stop: vi.fn(),
      loadURL: vi.fn(async () => {}),
    };
    const b = new Browser({
      window: {} as any,
      send: vi.fn(),
    });
    (b as any)._webContents = mockWebContents;
    (b as any).view = { setBounds: vi.fn() };
    return { b, mockWebContents };
  }

  it('allows back, forward, reload, stop, and navigate with valid http/https URL', async () => {
    const { b, mockWebContents } = makeBrowser();
    await b.command('back');
    await b.command('forward');
    await b.command('reload');
    await b.command('stop');
    await b.command('navigate https://example.com/docs');

    expect(mockWebContents.goBack).toHaveBeenCalledTimes(1);
    expect(mockWebContents.goForward).toHaveBeenCalledTimes(1);
    expect(mockWebContents.reload).toHaveBeenCalledTimes(1);
    expect(mockWebContents.stop).toHaveBeenCalledTimes(1);
    expect(mockWebContents.loadURL).toHaveBeenCalledWith('https://example.com/docs');
  });

  it('rejects unknown commands and unsafe navigate URLs', async () => {
    const { b } = makeBrowser();
    await expect(b.command('eval alert(1)')).rejects.toThrow();
    await expect(b.command('unknown-cmd')).rejects.toThrow();
    await expect(b.command('navigate javascript:alert(1)')).rejects.toThrow();
    await expect(b.command('navigate file:///C:/Windows/win.ini')).rejects.toThrow();
  });
});
