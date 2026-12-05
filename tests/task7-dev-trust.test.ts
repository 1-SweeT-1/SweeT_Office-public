import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('Task 7: Dev sender trust (ELECTRON_RENDERER_URL) vs packaged strictness and crash logging', () => {
  let tempDir: string;
  let prevDataDir: string | undefined;
  let prevRendererUrl: string | undefined;

  beforeEach(() => {
    prevDataDir = process.env.SWEET_DATA_DIR;
    prevRendererUrl = process.env.ELECTRON_RENDERER_URL;
    tempDir = mkdtempSync(join(tmpdir(), 'sweet-task7-'));
    process.env.SWEET_DATA_DIR = tempDir;
    vi.resetModules();
  });

  afterEach(() => {
    vi.doUnmock('electron');
    if (prevDataDir === undefined) delete process.env.SWEET_DATA_DIR;
    else process.env.SWEET_DATA_DIR = prevDataDir;
    if (prevRendererUrl === undefined) delete process.env.ELECTRON_RENDERER_URL;
    else process.env.ELECTRON_RENDERER_URL = prevRendererUrl;
    rmSync(tempDir, { recursive: true, force: true });
  });

  async function setupMain(opts: { isPackaged: boolean; rendererUrl?: string }) {
    if (opts.rendererUrl) process.env.ELECTRON_RENDERER_URL = opts.rendererUrl;
    else delete process.env.ELECTRON_RENDERER_URL;

    const handlers = new Map<string, (...args: any[]) => any>();
    const wcListeners = new Map<string, (...args: any[]) => any>();
    let readyCb: (() => void) | null = null;
    let createdWindow: any = null;

    vi.doMock('electron', () => {
      class MockBrowserWindow {
        webContents: any;
        constructor() {
          const frameUrl =
            !opts.isPackaged && opts.rendererUrl ? opts.rendererUrl : 'app://sweet/index.html';
          const mainFrame = { url: frameUrl };
          this.webContents = {
            mainFrame,
            send: vi.fn(),
            setWindowOpenHandler: vi.fn(),
            openDevTools: vi.fn(),
            on: (ev: string, fn: (...args: any[]) => any) => {
              wcListeners.set(ev, fn);
            },
            once: vi.fn(),
            isDestroyed: () => false,
          };
          createdWindow = this;
        }
        loadURL = vi.fn();
        loadFile = vi.fn();
        on = vi.fn();
        isDestroyed = () => false;
        setTitleBarOverlay = vi.fn();
      }
      return {
        app: {
          isPackaged: opts.isPackaged,
          getPath: () => tempDir,
          requestSingleInstanceLock: () => true,
          whenReady: () => ({ then: (fn: () => void) => { readyCb = fn; } }),
          on: vi.fn(),
          quit: vi.fn(),
          setAsDefaultProtocolClient: vi.fn(),
        },
        BrowserWindow: MockBrowserWindow,
        ipcMain: {
          handle: (ch: string, fn: (...args: any[]) => any) => {
            handlers.set(ch, fn);
          },
        },
        dialog: { showOpenDialog: vi.fn() },
        shell: { openExternal: vi.fn(), openPath: vi.fn() },
        protocol: {
          registerSchemesAsPrivileged: vi.fn(),
          handle: vi.fn(),
        },
      };
    });

    await import('../src/main/index');
    if (readyCb) (readyCb as () => void)();
    await new Promise((r) => setTimeout(r, 20));
    return { handlers, createdWindow, wcListeners };
  }

  it('accepts ELECTRON_RENDERER_URL origin in dev (app.isPackaged === false) across channels including setProviderKey and getState', async () => {
    const { handlers, createdWindow } = await setupMain({
      isPackaged: false,
      rendererUrl: 'http://localhost:5173',
    });

    const devEvent = {
      sender: createdWindow.webContents,
      senderFrame: { url: 'http://localhost:5173/index.html' },
    };
    // Make senderFrame match mainFrame reference
    createdWindow.webContents.mainFrame = devEvent.senderFrame;

    const stateRes = await handlers.get('getState')!(devEvent);
    expect(stateRes.ok).toBe(true);

    const addRes = await handlers.get('addProvider')!(devEvent, { id: 'openai', name: 'OpenAI' });
    expect(addRes.ok).toBe(true);

    const keyRes = await handlers.get('setProviderKey')!(devEvent, { providerId: 'openai', apiKey: 'sk-test-123' });
    expect(keyRes.ok).toBe(true);

    // Mismatched dev origin must still be rejected
    const wrongOriginEvent = {
      sender: createdWindow.webContents,
      senderFrame: { url: 'http://localhost:9999/index.html' },
    };
    createdWindow.webContents.mainFrame = wrongOriginEvent.senderFrame;
    const rejected = await handlers.get('getState')!(wrongOriginEvent);
    expect(rejected.ok).toBe(false);
    expect(rejected.error).toBe('untrusted sender');
  });

  it('rejects dev URLs in packaged builds (app.isPackaged === true) even if ELECTRON_RENDERER_URL is set, and accepts app://sweet', async () => {
    const { handlers, createdWindow } = await setupMain({
      isPackaged: true,
      rendererUrl: 'http://localhost:5173',
    });

    const devSpoofEvent = {
      sender: createdWindow.webContents,
      senderFrame: { url: 'http://localhost:5173/index.html' },
    };
    createdWindow.webContents.mainFrame = devSpoofEvent.senderFrame;
    const spoofRes = await handlers.get('getState')!(devSpoofEvent);
    expect(spoofRes.ok).toBe(false);
    expect(spoofRes.error).toBe('untrusted sender');

    const appEvent = {
      sender: createdWindow.webContents,
      senderFrame: { url: 'app://sweet/index.html' },
    };
    createdWindow.webContents.mainFrame = appEvent.senderFrame;
    const okRes = await handlers.get('getState')!(appEvent);
    expect(okRes.ok).toBe(true);
  });

  it('logs render-process-gone without secrets', async () => {
    const { wcListeners } = await setupMain({
      isPackaged: false,
      rendererUrl: 'http://localhost:5173',
    });
    const { getLogsDir } = await import('../src/main/logger');
    const listener = wcListeners.get('render-process-gone');
    expect(typeof listener).toBe('function');

    listener!({}, { reason: 'crashed', exitCode: 1 });
    const logText = readFileSync(join(getLogsDir(), 'app.log'), 'utf8');
    expect(logText).toContain('"event":"render_process_gone"');
  });
});
