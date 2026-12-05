import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { CHANNELS, EVENT_RUN, EVENT_APPROVAL, EVENT_APPROVAL_DISMISS, EVENT_BROWSER } from '../src/shared/types';
import { validateIpcArgs } from '../src/shared/ipc-schemas';

describe('Task 2: IPC schema vs handler vs UI payload parity and sender trust', () => {
  let tempDir: string;
  let prevDataDir: string | undefined;
  const handlers = new Map<string, (...args: any[]) => any>();
  let readyCb: (() => void) | null = null;
  let createdWindow: any = null;

  beforeEach(async () => {
    prevDataDir = process.env.SWEET_DATA_DIR;
    tempDir = mkdtempSync(join(tmpdir(), 'sweet-task2-'));
    process.env.SWEET_DATA_DIR = tempDir;
    handlers.clear();
    readyCb = null;
    createdWindow = null;
    vi.resetModules();

    vi.doMock('electron', () => {
      class MockBrowserWindow {
        webContents: any;
        constructor() {
          const mainFrame = { url: 'app://sweet/index.html' };
          this.webContents = {
            mainFrame,
            send: vi.fn(),
            setWindowOpenHandler: vi.fn(),
            on: vi.fn(),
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
            isPackaged: true,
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
  });

  afterEach(() => {
    vi.doUnmock('electron');
    if (prevDataDir === undefined) delete process.env.SWEET_DATA_DIR;
    else process.env.SWEET_DATA_DIR = prevDataDir;
    rmSync(tempDir, { recursive: true, force: true });
  });

  function trustedEvent() {
    return {
      sender: createdWindow.webContents,
      senderFrame: createdWindow.webContents.mainFrame,
    };
  }

  function untrustedEvent() {
    return {
      sender: { mainFrame: { url: 'https://evil.example/' } },
      senderFrame: { url: 'https://evil.example/' },
    };
  }

  it('keeps exactly 50 invoke channels and 4 event channels', () => {
    expect(CHANNELS.length).toBe(50);
    expect([EVENT_RUN, EVENT_APPROVAL, EVENT_APPROVAL_DISMISS, EVENT_BROWSER].length).toBe(4);
  });

  it('rejects IPC calls when mainWindow is not yet created', async () => {
    const h = handlers.get('getState')!;
    const res = await h({ sender: {}, senderFrame: { url: 'app://sweet-office/index.html' } });
    expect(res.ok).toBe(false);
  });

  it('rejects untrusted senders on cancelAllRuns and isRunActive', async () => {
    readyCb?.();
    await new Promise((r) => setTimeout(r, 20));

    const cancelAll = handlers.get('cancelAllRuns')!;
    const res1 = await cancelAll(untrustedEvent());
    expect(res1.ok).toBe(false);

    const isActive = handlers.get('isRunActive')!;
    const res2 = await isActive(untrustedEvent(), { runId: 'r1' });
    expect(res2.ok).toBe(false);
  });

  it('validates and executes UI-shaped payloads through real handle() for proposeCompany, browserCommand, respondApproval, getRun, cancelRun, deleteRun', async () => {
    readyCb?.();
    await new Promise((r) => setTimeout(r, 20));
    const ev = trustedEvent();

    // 1. proposeCompany as called by AgentsPage.tsx
    const vPropose = validateIpcArgs('proposeCompany', [
      { companyName: 'Acme', domain: 'Tech', description: 'AI tools', numTeams: 2 },
    ]);
    expect(vPropose.ok).toBe(true);

    // 2. browserCommand as called by BrowserPage.tsx
    const vBrowser = validateIpcArgs('browserCommand', ['go-back']);
    expect(vBrowser.ok).toBe(true);

    // 3. respondApproval as called by ApprovalModal.tsx (2 positional args)
    const resApproval = await handlers.get('respondApproval')!(ev, 'nonexistent-approval', 'approve');
    expect(resApproval.error).not.toBe('approvalId and decision are required');
    expect(String(resApproval.error ?? '')).not.toMatch(/Missing schema|invalid/i);

    // 4. getRun / cancelRun / deleteRun with { runId }
    expect(validateIpcArgs('getRun', [{ runId: 'r1' }]).ok).toBe(true);
    expect(validateIpcArgs('cancelRun', [{ runId: 'r1' }]).ok).toBe(true);
    expect(validateIpcArgs('deleteRun', [{ runId: 'r1' }]).ok).toBe(true);

    // 5. getRun / cancelRun / deleteRun with { id }
    const resGetById = await handlers.get('getRun')!(ev, { id: 'missing-run' });
    expect(resGetById.error).toBe('Run not found');
    const resCancelById = await handlers.get('cancelRun')!(ev, { id: 'missing-run' });
    expect(resCancelById.ok).toBe(true);
    const resDeleteById = await handlers.get('deleteRun')!(ev, { id: 'missing-run' });
    expect(resDeleteById.ok).toBe(true);

    // 6. inspectRepo as called by SkillsPage.tsx:747 ({ repo })
    expect(validateIpcArgs('inspectRepo', [{ repo: 'owner/repo' }]).ok).toBe(true);

    // 7. testToolKey as called by ModelsPage.tsx:359 ({ tool })
    expect(validateIpcArgs('testToolKey', [{ tool: 'kie' }]).ok).toBe(true);
    const resToolKey = await handlers.get('testToolKey')!(ev, { tool: 'kie' });
    expect(resToolKey.ok).toBe(true);
    expect(typeof resToolKey.value).toBe('boolean');
  });
});
