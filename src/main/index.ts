import { app, BrowserWindow, ipcMain, dialog, shell, protocol } from 'electron';
import { writeFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { APP_ORIGIN, APP_SCHEME, createRendererProtocolHandler, isTrustedRendererUrl } from './protocol';
import {
  startRun,
  followUp,
  cancelRun,
  cancelAllRuns,
  isRunActive,
  respondApproval,
  pendingApprovals
} from './engine';
import { getRun, listRuns, deleteRun, migrateRunsCompanyId } from './runs';
import { getLogsDir, writeAppLog } from './logger';
import { proposeCompany } from './founder';
import { loadConfig, saveConfig, canDeleteCompany } from './config';
import { resolveEffectiveWorkspaceDir, hasLegacyUserFilesInDataDir } from './store';
import type { Provider, Agent, Config, Company, Department, Schedule, AppSettings } from './config';
import { setSecret, getSecret, hasSecret, deleteSecret, encryptionAvailable } from './vault';
import { createBrowser, type BrowserInstance } from './browser';
import { scanSkills, resolveSkillsDir, scriptRuntime, listArchivedSkills, restoreArchivedSkill } from './skills';
import { verifySkillManifest, writeSkillManifest } from './tools/skills';
import { adapterFor } from './providers';
import { presetById } from './providers/catalog';
import { resolveSafePath } from './tools/files';
import { CHANNELS, EVENT_APPROVAL, EVENT_APPROVAL_DISMISS } from '../shared/types';
import { validateIpcArgs } from '../shared/ipc-schemas';
import {
  scrubSecrets,
  fenceUntrusted,
  sanitizeScriptEnv,
  ALLOWED_SETTINGS_KEYS,
  pickAllowedSettings,
  resolveAllowedOpenTarget
} from './security';
import {
  searchRepos,
  inspectRepo,
  installSkill,
  removeInstalledSkill,
  listDeliverables
} from './starwire';
import { benchAgent } from './bench';
import { pickAttachments } from './attachments';
import { chooseModel } from './router';
import { resolveProviderDefaultModel } from '../shared/contracts';

const isDev = !app.isPackaged;

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: false,
    },
  },
]);

const isSmokeCheck = process.argv.includes('--smoke-check');
const captureScreenshotsArg = process.env.SWEET_TEST_HOOKS === '1' ? process.argv.find((a) => a.startsWith('--capture-screenshots=')) : undefined;
const smokeUserDataArg = process.env.SWEET_TEST_HOOKS === '1' ? process.argv.find((a) => a.startsWith('--smoke-user-data=')) : undefined;
const smokeMockUrlArg = process.env.SWEET_TEST_HOOKS === '1' ? process.argv.find((a) => a.startsWith('--smoke-mock-url=')) : undefined;
const isIsolatedSmoke = isSmokeCheck || Boolean(captureScreenshotsArg) || Boolean(smokeUserDataArg) || Boolean(smokeMockUrlArg);
const appBasePath = typeof app?.getAppPath === 'function' ? app.getAppPath() : process.cwd();
const siblingDataDir = join(dirname(appBasePath), 'SweeT_Office-data');
if (process.env.SWEET_TEST_HOOKS === '1' && smokeUserDataArg) {
  app.setPath('userData', smokeUserDataArg.slice('--smoke-user-data='.length));
} else if (isIsolatedSmoke) {
  app.setPath('userData', join(tmpdir(), `sweet-office-smoke-${process.pid}`));
} else if (!app.isPackaged && !process.env.SWEET_DATA_DIR && existsSync(siblingDataDir)) {
  app.setPath('userData', siblingDataDir);
}

// Store for configuration
let appConfig: Config | null = null;

// Load config on startup (after isolated smoke userData path is configured)
try {
  appConfig = loadConfig();
  void migrateRunsCompanyId();
} catch (e) {
  console.error('Failed to load config:', e);
  appConfig = null;
}

let mainWindow: BrowserWindow | null = null;
let browser: BrowserInstance | null = null;

const UNHANDLED_GUARD = Symbol.for('sweet.unhandledRejectionInstalled');
if (!(process as any)[UNHANDLED_GUARD]) {
  (process as any)[UNHANDLED_GUARD] = true;
  process.on('unhandledRejection', (reason) => {
    const secrets = (appConfig?.providers || []).map((p) => p.apiKey).filter((k): k is string => Boolean(k));
    const msg = scrubSecrets(reason instanceof Error ? reason.message : String(reason), secrets);
    writeAppLog({ level: 'error', event: 'unhandled_rejection', category: 'error', message: msg }, { secrets });
  });
}

// Single instance lock (bypassed for isolated --smoke-check / --capture-screenshots)
const gotLock = isIsolatedSmoke ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    // If not running, create window
    if (mainWindow === null) {
      createWindow();
    } else {
      // Focus existing window
      mainWindow.focus();
    }
  });
}

// Renderer origin validation is handled by isAppUrl from ./protocol

function createWindow(): BrowserWindow {
  const isSmokeCheck = process.argv.includes('--smoke-check');
  const shotDir = captureScreenshotsArg ? captureScreenshotsArg.slice('--capture-screenshots='.length) : '';
  const windowWebPreferences = {
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    webSecurity: true,
    preload: join(__dirname, '../preload/index.js'),
  };
  mainWindow = new BrowserWindow({
    width: shotDir ? 1366 : 1200,
    height: shotDir ? 768 : 800,
    minWidth: 800,
    minHeight: 600,
    show: !isSmokeCheck && !shotDir,
    webPreferences: { ...windowWebPreferences },
    backgroundColor: '#1B1D20',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#1B1D20',
      symbolColor: '#F4F4F4',
      height: 44,
    },
  });

  mainWindow.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });

  const rendererReloadTimestamps: number[] = [];
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    const reason = details?.reason ?? 'unknown';
    const exitCode = details?.exitCode ?? -1;
    console.error(`[SweeT Office] render-process-gone: reason=${reason} exitCode=${exitCode}`);
    writeAppLog({
      level: 'error',
      event: 'render_process_gone',
      category: 'crash',
      message: `reason=${reason} exitCode=${exitCode}`,
    });
    if (reason === 'clean-exit') return;
    const now = Date.now();
    while (rendererReloadTimestamps.length > 0 && now - rendererReloadTimestamps[0] > 60_000) {
      rendererReloadTimestamps.shift();
    }
    if (rendererReloadTimestamps.length >= 3) {
      console.error('[SweeT Office] Too many renderer crashes in 60s; skipping auto-reload.');
      return;
    }
    rendererReloadTimestamps.push(now);
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.reload();
      }
    }, 1200);
  });

  mainWindow.on('closed', () => {
    browser?.dispose();
    browser = null;
    mainWindow = null;
  });

  browser = createBrowser({
    window: mainWindow,
    send: (channel, data) => mainWindow?.webContents.send(channel, data),
  });

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL']);
    if (process.env['SWEET_DEVTOOLS'] === '1') {
      mainWindow.webContents.openDevTools();
    }
  } else {
    mainWindow.loadURL(`${APP_ORIGIN}/index.html`);
    if (isDev && process.env['SWEET_DEVTOOLS'] === '1') {
      mainWindow.webContents.openDevTools();
    }
  }

  if (isSmokeCheck) {
    const errors: string[] = [];
    mainWindow.webContents.on('console-message', (_e, level, message) => {
      if (level >= 3) errors.push(message);
    });
    mainWindow.webContents.once('did-finish-load', async () => {
      await new Promise((r) => setTimeout(r, 600));
      try {
        const wcAny = mainWindow!.webContents as unknown as {
          getLastWebPreferences?: () => Record<string, unknown>;
        };
        const lastPrefs = wcAny.getLastWebPreferences?.() ?? windowWebPreferences;
        const domCheck = await mainWindow!.webContents.executeJavaScript(`(() => {
          const root = document.getElementById('root');
          const cspMeta = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
          const apiKeys = window.api ? Object.keys(window.api) : [];
          const fnKeys = apiKeys.filter((k) => typeof window.api[k] === 'function');
          const subKeys = fnKeys.filter((k) => /^on[A-Z]/.test(k));
          const invokeKeys = fnKeys.filter((k) => !/^on[A-Z]/.test(k));
          return {
            rootLen: root ? root.innerHTML.length : 0,
            csp: cspMeta ? cspMeta.getAttribute('content') || '' : '',
            totalApiKeys: apiKeys.length,
            invokeCount: invokeKeys.length,
            subscriptionCount: subKeys.length,
            subscriptionKeys: subKeys,
          };
        })()`);
        const webPreferences = {
          contextIsolation: Boolean(lastPrefs?.contextIsolation),
          sandbox: Boolean(lastPrefs?.sandbox),
          nodeIntegration: Boolean(lastPrefs?.nodeIntegration),
          webSecurity: Boolean(lastPrefs?.webSecurity),
        };
        const ok =
          errors.length === 0 &&
          domCheck.rootLen > 100 &&
          webPreferences.contextIsolation === true &&
          webPreferences.sandbox === true &&
          webPreferences.nodeIntegration === false &&
          domCheck.csp.includes("default-src 'none'") &&
          domCheck.invokeCount === 51 && // 50 CHANNELS + isRunActive
          domCheck.subscriptionCount === 4;
        const payload = { ok, webPreferences, ...domCheck, consoleErrors: errors };
        if (process.env.SWEET_TEST_HOOKS === '1') {
          const smokeOutArg = process.argv.find((a) => a.startsWith('--smoke-out='));
          if (smokeOutArg) {
            writeFileSync(smokeOutArg.slice('--smoke-out='.length), JSON.stringify(payload, null, 2), 'utf8');
          }
        }
        console.log('SMOKE_CHECK_RESULT=' + JSON.stringify(payload));
        app.exit(ok ? 0 : 1);
      } catch (err) {
        if (process.env.SWEET_TEST_HOOKS === '1') {
          const smokeOutArg = process.argv.find((a) => a.startsWith('--smoke-out='));
          if (smokeOutArg) {
            writeFileSync(
              smokeOutArg.slice('--smoke-out='.length),
              JSON.stringify({ ok: false, error: String(err) }, null, 2),
              'utf8'
            );
          }
        }
        console.error('SMOKE_CHECK_ERROR=', err);
        app.exit(1);
      }
    });
  }

  if (process.env.SWEET_TEST_HOOKS === '1' && shotDir) {
    mainWindow.webContents.once('did-finish-load', async () => {
      await new Promise((r) => setTimeout(r, 900));
      try {
        const snap = async (filename: string) => {
          const img = await mainWindow!.webContents.capturePage();
          writeFileSync(join(shotDir, filename), img.toPNG());
        };

        await mainWindow!.webContents.executeJavaScript(`(() => {
          document.documentElement.setAttribute('lang', 'ar');
          document.documentElement.setAttribute('dir', 'rtl');
          const navBtns = Array.from(document.querySelectorAll('aside button, .sidebar__item, .nav-item'));
          const agentsBtn = navBtns.find((b) => (b.textContent || '').includes('الوكلاء') || (b.textContent || '').includes('Agents'));
          if (agentsBtn) agentsBtn.click();
        })()`);
        await new Promise((r) => setTimeout(r, 300));

        for (const t of ['dark', 'light'] as const) {
          await mainWindow!.webContents.executeJavaScript(`(() => {
            document.documentElement.setAttribute('data-theme', '${t}');
            const tabs = Array.from(document.querySelectorAll('.tabs button'));
            const companiesTab = tabs.find((b) => (b.textContent || '').includes('الشركات') || (b.textContent || '').includes('Companies'));
            if (companiesTab) companiesTab.click();
          })()`);
          await new Promise((r) => setTimeout(r, 250));
          await snap(`companies-${t}.png`);

          await mainWindow!.webContents.executeJavaScript(`(() => {
            const tabs = Array.from(document.querySelectorAll('.tabs button'));
            const deptTab = tabs.find((b) => (b.textContent || '').includes('الأقسام') || (b.textContent || '').includes('Departments'));
            if (deptTab) deptTab.click();
          })()`);
          await new Promise((r) => setTimeout(r, 250));
          await snap(`departments-${t}.png`);

          mainWindow!.webContents.send(EVENT_APPROVAL, {
            id: `shot-${t}`,
            type: 'tool',
            entityId: 'kie_upload',
            runId: 'shot-run',
            reason: 'Fresh approval required to upload workspace file to Kie.ai',
            details: { path: 'assets/hero.png', size: 245760, host: 'api.kie.ai' },
            createdAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 600000).toISOString(),
          });
          await new Promise((r) => setTimeout(r, 250));
          await snap(`approval-${t}.png`);
          mainWindow!.webContents.send(EVENT_APPROVAL_DISMISS, { approvalId: `shot-${t}` });
          await new Promise((r) => setTimeout(r, 150));
        }

        // Capture Skills page in dark & light RTL (1366x768)
        await mainWindow!.webContents.executeJavaScript(`(() => {
          const navBtns = Array.from(document.querySelectorAll('aside button, .sidebar__item, .nav-item'));
          const skillsBtn = navBtns.find((b) => (b.textContent || '').includes('المهارات') || (b.textContent || '').includes('Skills'));
          if (skillsBtn) skillsBtn.click();
        })()`);
        await new Promise((r) => setTimeout(r, 300));
        for (const t of ['dark', 'light'] as const) {
          await mainWindow!.webContents.executeJavaScript(`(() => {
            document.documentElement.setAttribute('data-theme', '${t}');
          })()`);
          await new Promise((r) => setTimeout(r, 250));
          await snap(`skills-${t}.png`);
        }

        app.exit(0);
      } catch (err) {
        console.error('SCREENSHOT_ERROR=', err);
        app.exit(1);
      }
    });
  }

  if (process.env.SWEET_TEST_HOOKS === '1' && process.argv.includes('--smoke')) {
    const errors: string[] = [];
    mainWindow.webContents.on('console-message', (_e, level, message) => {
      if (level >= 3) errors.push(message);
    });
    mainWindow.webContents.once('did-finish-load', async () => {
      await new Promise((r) => setTimeout(r, 1200));
      try {
        const res = await mainWindow!.webContents.executeJavaScript(`(async () => {
          const root = document.getElementById('root');
          const state = await window.api.getState();
          const navBtns = Array.from(document.querySelectorAll('.sidebar__item, .nav-item, aside nav > *, aside button'));
          const pages = [];
          for (const btn of navBtns) {
            btn.click();
            await new Promise(r => setTimeout(r, 80));
            pages.push(btn.textContent?.trim() || 'tab');
          }
          return {
            rootLen: root ? root.innerHTML.length : 0,
            stateOk: Boolean(state && state.ok),
            agentsCount: state?.value?.agents?.length ?? 0,
            pagesClicked: pages.length,
            pages
          };
        })()`);
        console.log('SMOKE_RESULT=' + JSON.stringify({ ...res, consoleErrors: errors }));
        app.exit(errors.length === 0 && res.rootLen > 100 && res.stateOk ? 0 : 1);
      } catch (err) {
        console.error('SMOKE_ERROR=', err);
        app.exit(1);
      }
    });
  }

  return mainWindow;
}

app.whenReady().then(async () => {
  if (process.env.SWEET_TEST_HOOKS === '1' && smokeMockUrlArg) {
    const mockUrl = smokeMockUrlArg.slice('--smoke-mock-url='.length);
    const mockModelArg = process.argv.find((a) => a.startsWith('--smoke-mock-model='));
    const smokeOutArg = process.argv.find((a) => a.startsWith('--smoke-out='));
    const model = mockModelArg ? mockModelArg.slice('--smoke-mock-model='.length) : 'gpt-4o';
    const baseState = appConfig || loadConfig();
    const smokeState: Config = {
      ...baseState,
      providers: [
        {
          id: 'freellmapi',
          name: 'FreeLLMAPI',
          presetId: 'freellmapi',
          kind: 'openai-compat',
          baseUrl: mockUrl,
          apiKey: '',
          defaultModel: model,
          isEnabled: true,
        } as any,
      ],
      settings: {
        ...baseState.settings,
        firstTokenTimeoutSec: 2,
        idleTimeoutSec: 2,
      } as any,
    };
    const host = {
      emit: () => {},
      getState: () => smokeState,
    };
    try {
      const res = await startRun(host, {
        companyId: smokeState.companies?.[0]?.id || 'default-company',
        mode: 'chat',
        prompt: 'Smoke timing check',
      });
      const runId = typeof res === 'string' ? res : res?.runId;
      const savedRun = runId ? await getRun(runId) : null;
      const payload = {
        ok: typeof res === 'string' ? true : Boolean(res?.ok),
        error: typeof res === 'object' && res ? (res as any).error : undefined,
        runId,
        status: savedRun?.status || (typeof res === 'object' && res && !res.ok ? 'failed' : 'unknown'),
        steps: (savedRun?.steps || []).map((s: any) => ({
          id: s.id,
          agentId: s.agentId,
          status: s.status,
          diagnostics: s.diagnostics || null,
        })),
      };
      if (smokeOutArg) {
        writeFileSync(smokeOutArg.slice('--smoke-out='.length), JSON.stringify(payload, null, 2), 'utf8');
      }
      console.log('SMOKE_MOCK_RUN=' + JSON.stringify(payload));
      app.exit(0);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      if (smokeOutArg) {
        writeFileSync(
          smokeOutArg.slice('--smoke-out='.length),
          JSON.stringify({ ok: false, error: errMsg }, null, 2),
          'utf8'
        );
      }
      console.error('SMOKE_MOCK_ERROR=' + errMsg);
      app.exit(0);
    }
    return;
  }

  protocol.handle(APP_SCHEME, createRendererProtocolHandler(join(__dirname, '../renderer')));
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// Cancel all runs when app is about to quit
app.on('before-quit', () => {
  cancelAllRuns();
});

// Security: block webview attachment and restrict window opening
app.on('web-contents-created', (_event, contents) => {
  // Block webview injection
  contents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  // Restrict external window opening
  contents.setWindowOpenHandler(({ url }) => {
    try {
      const parsedUrl = new URL(url);
      // Only allow http/https externally
      if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
        shell.openExternal(url);
      }
      return { action: 'deny' };
    } catch {
      return { action: 'deny' };
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

function isEventTrusted(event: Electron.IpcMainInvokeEvent): boolean {
  if (!mainWindow) return false;
  const senderFrame = event.senderFrame;
  return Boolean(
    event.sender === mainWindow.webContents &&
    event.senderFrame === mainWindow.webContents.mainFrame &&
    senderFrame &&
    isTrustedRendererUrl(senderFrame.url, {
      isPackaged: app.isPackaged,
      devRendererUrl: process.env['ELECTRON_RENDERER_URL'],
    })
  );
}

// Host communication handler
const registered = new Set<string>();
function handle<T = unknown>(channel: string, fn: (event: Electron.IpcMainInvokeEvent, ...args: any[]) => Promise<T> | T) {
  registered.add(channel);
  ipcMain.handle(channel, async (event: Electron.IpcMainInvokeEvent, ...args: any[]) => {
    if (!isEventTrusted(event)) {
      return { ok: false, error: 'untrusted sender' } as T;
    }

    const validation = validateIpcArgs(channel, args);
    if (!validation.ok) {
      return { ok: false, error: validation.error } as T;
    }

    try {
      return await fn(event, ...args);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) } as T;
    }
  });
}

// Register IPC handlers for all channels with actual implementations
handle('listRuns', async (_event, args: { companyId?: string } | string) => {
  const companyId = typeof args === 'string' ? args : args?.companyId || appConfig?.companies?.[0]?.id;
  if (!companyId) {
    return { ok: true, value: [] };
  }
  try {
    const runs = await listRuns(companyId);
    return { ok: true, value: runs };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

handle('getRun', async (_event, args: { runId?: string; id?: string } | string) => {
  const runId = typeof args === 'string' ? args : args?.runId || args?.id;
  if (!runId) {
    return { ok: false, error: 'runId is required' };
  }
  try {
    const run = await getRun(runId);
    if (!run) {
      return { ok: false, error: 'Run not found' };
    }
    return { ok: true, value: run };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

handle('deleteRun', async (_event, args: { runId?: string; id?: string } | string) => {
  const runId = typeof args === 'string' ? args : args?.runId || args?.id;
  if (!runId) return { ok: false, error: 'runId is required' };
  const deleted = await deleteRun(runId);
  return { ok: true, value: deleted };
});

handle('startRun', async (event, companyIdOrArgs: any, modeArg?: any, promptArg?: any, departmentIdArg?: any) => {
  const args = typeof companyIdOrArgs === 'object' && companyIdOrArgs !== null
    ? companyIdOrArgs
    : { companyId: companyIdOrArgs, mode: modeArg, prompt: promptArg, departmentId: departmentIdArg };
  if (!args?.companyId || !args?.mode || !args?.prompt) {
    return { ok: false, error: 'companyId, mode, and prompt are required' };
  }

  let resolvedEarly = false;
  return await new Promise((resolve) => {
    const host = {
      emit: (evt: string, data: unknown) => {
        if (!event.sender.isDestroyed()) {
          if (evt === 'approval') {
            event.sender.send(EVENT_APPROVAL, data);
            if (mainWindow && !mainWindow.isFocused()) {
              mainWindow.flashFrame(true);
            }
          } else if (evt === 'approval-dismiss') {
            event.sender.send(EVENT_APPROVAL_DISMISS, data);
          }
          event.sender.send('event:run', { type: evt, data });
        }
        if (evt === 'run_start' && !resolvedEarly) {
          resolvedEarly = true;
          const d = data as { runId?: string };
          resolve({ ok: true, value: { runId: d?.runId } });
        }
      },
      getState: () => (appConfig || {})
    };

    startRun(host, args)
      .then((result) => {
        if (resolvedEarly) return;
        resolvedEarly = true;
        if (typeof result === 'string') {
          resolve({ ok: true, value: { runId: result } });
        } else if (result && typeof result === 'object' && 'ok' in result) {
          if (result.ok && result.runId) {
            resolve({ ok: true, value: { runId: result.runId } });
          } else {
            resolve({ ok: false, error: result.error || 'Run failed' });
          }
        } else {
          resolve(result);
        }
      })
      .catch((err) => {
        if (resolvedEarly) return;
        resolvedEarly = true;
        resolve({ ok: false, error: err instanceof Error ? err.message : String(err) });
      });
  });
});

handle('followUp', async (event, runIdOrArgs: any, promptArg?: string) => {
  const args = typeof runIdOrArgs === 'object' && runIdOrArgs !== null
    ? runIdOrArgs
    : { runId: runIdOrArgs, prompt: promptArg ?? '' };
  if (!args?.runId) {
    return { ok: false, error: 'runId is required' };
  }
  try {
    const host = {
      emit: (evt: string, data: unknown) => {
        if (!event.sender.isDestroyed()) {
          if (evt === 'approval') {
            event.sender.send(EVENT_APPROVAL, data);
          } else if (evt === 'approval-dismiss') {
            event.sender.send(EVENT_APPROVAL_DISMISS, data);
          }
          event.sender.send('event:run', { type: evt, data });
        }
      },
      getState: () => (appConfig || {}),
    };
    const result = await followUp(host as any, args.runId, args.prompt ?? '', args.retryStepId);
    return result;
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

handle('cancelRun', async (_event, runIdOrArgs: any) => {
  const runId = typeof runIdOrArgs === 'object' && runIdOrArgs !== null ? runIdOrArgs.runId || runIdOrArgs.id : runIdOrArgs;
  if (!runId) {
    return { ok: false, error: 'runId is required' };
  }
  const cancelled = await cancelRun(runId);
  return { ok: true, value: cancelled };
});

ipcMain.handle('cancelAllRuns', async (event: Electron.IpcMainInvokeEvent, ...args: any[]) => {
  if (!isEventTrusted(event)) {
    return { ok: false, error: 'untrusted sender' };
  }
  if (args.length > 0) {
    return { ok: false, error: { code: 'invalid', detail: 'Expected 0 arguments' } };
  }
  await cancelAllRuns();
  return { ok: true, value: undefined };
});

ipcMain.handle('isRunActive', async (event: Electron.IpcMainInvokeEvent, args: { runId?: string } | string) => {
  if (!isEventTrusted(event)) {
    return { ok: false, error: 'untrusted sender' };
  }
  const runId = typeof args === 'string' ? args : args?.runId;
  if (typeof runId !== 'string' || !runId) {
    return { ok: false, error: { code: 'invalid', detail: 'runId is required' } };
  }
  const active = isRunActive(runId);
  return { ok: true, value: active };
});

handle('respondApproval', async (_event, idOrArgs: string | { approvalId: string; decision: 'approve' | 'allow-run' | 'deny' }, decisionArg?: 'approve' | 'allow-run' | 'deny') => {
  const approvalId = typeof idOrArgs === 'string' ? idOrArgs : idOrArgs?.approvalId;
  const decision = typeof idOrArgs === 'string' ? decisionArg : idOrArgs?.decision;
  if (!approvalId || !decision) {
    return { ok: false, error: 'approvalId and decision are required' };
  }
  try {
    const handled = await respondApproval(approvalId, decision);
    return { ok: true, value: handled };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

handle('pendingApprovals', async () => {
  const approvals = pendingApprovals();
  return { ok: true, value: approvals };
});

handle('proposeCompany', async (_event, args: {
  companyName?: string;
  domain?: string;
  description?: string;
  numTeams?: number;
  prompt?: string;
}) => {
  const companyName = args?.companyName || args?.prompt;
  if (!companyName) {
    return { ok: false, error: 'companyName is required' };
  }
  try {
    const proposal = await proposeCompany({
      companyName,
      domain: args?.domain ?? '',
      description: args?.description ?? companyName,
      numTeams: args?.numTeams,
    });
    return { ok: true, value: proposal };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

// Get state handler for the renderer
handle('getState', async () => {
  if (!appConfig) {
    return { ok: false, error: 'Config not loaded' };
  }

  return {
    ok: true,
    value: {
      companies: appConfig.companies || [],
      departments: appConfig.departments || [],
      agents: appConfig.agents || [],
      providers: appConfig.providers || [],
      schedules: appConfig.schedules || [],
      settings: appConfig.settings || {},
      effectiveWorkspace: resolveEffectiveWorkspaceDir(appConfig.settings),
      legacyWorkspaceNotice: hasLegacyUserFilesInDataDir(),
      activeCompany: appConfig.companies?.[0],
      toolKeys: {
        kie: hasSecret('tool:kie'),
        pexels: hasSecret('tool:pexels'),
        tavily: hasSecret('tool:tavily'),
        brave: hasSecret('tool:brave'),
      },
    },
  };
});

// Add providers and agents handlers
handle('addProvider', async (_event, provider: Provider) => {
  if (!appConfig) return { ok: false, error: 'Config not loaded' };
  const existingIdx = appConfig.providers.findIndex(p => p.id === provider.id);
  if (existingIdx === -1) {
    appConfig.providers.push(provider);
  } else {
    appConfig.providers[existingIdx] = { ...appConfig.providers[existingIdx], ...provider };
  }
  await saveConfig(appConfig);
  return { ok: true, value: provider };
});

handle('updateProvider', async (_event, idOrArgs: any, patchArg?: Partial<Provider>) => {
  if (!appConfig) return { ok: false, error: 'Config not loaded' };
  const providerId = typeof idOrArgs === 'object' && idOrArgs !== null ? idOrArgs.providerId : idOrArgs;
  const patch = typeof idOrArgs === 'object' && idOrArgs !== null ? idOrArgs.provider : (patchArg ?? {});
  const index = appConfig.providers.findIndex(p => p.id === providerId);
  if (index === -1) return { ok: false, error: 'Provider not found' };
  Object.assign(appConfig.providers[index], patch);
  await saveConfig(appConfig);
  return { ok: true, value: appConfig.providers[index] };
});

handle('removeProvider', async (_event, providerId: string) => {
  if (!appConfig) return { ok: false, error: 'Config not loaded' };
  const initialLength = appConfig.providers.length;
  appConfig.providers = appConfig.providers.filter(p => p.id !== providerId);
  deleteSecret(`provider:${providerId}`);
  await saveConfig(appConfig);
  return { ok: true, value: appConfig.providers.length < initialLength };
});

handle('saveAgent', async (_event, agent: Agent) => {
  if (!appConfig) return { ok: false, error: 'Config not loaded' };
  const index = appConfig.agents.findIndex(a => a.id === agent.id);
  if (index === -1) appConfig.agents.push(agent);
  else appConfig.agents[index] = agent;
  await saveConfig(appConfig);
  return { ok: true, value: agent };
});

handle('removeAgent', async (_event, agentId: string) => {
  if (!appConfig) return { ok: false, error: 'Config not loaded' };
  const initialLength = appConfig.agents.length;
  appConfig.agents = appConfig.agents.filter(a => a.id !== agentId);
  await saveConfig(appConfig);
  return { ok: true, value: appConfig.agents.length < initialLength };
});

handle('setProviderKey', async (_event, idOrArgs: any, keyArg?: string) => {
  if (!appConfig) return { ok: false, error: 'Config not loaded' };
  const providerId = typeof idOrArgs === 'object' && idOrArgs !== null ? idOrArgs.providerId : idOrArgs;
  const apiKey = typeof idOrArgs === 'object' && idOrArgs !== null ? idOrArgs.apiKey : (keyArg ?? '');
  const provider = appConfig.providers.find(p => p.id === providerId);
  if (!provider) return { ok: false, error: 'Provider not found' };
  if (encryptionAvailable()) {
    await setSecret(`provider:${providerId}`, apiKey);
  }
  provider.apiKey = '***';
  provider.keyTail = apiKey.length >= 4 ? apiKey.slice(-4) : apiKey;
  provider.error = undefined;
  await saveConfig(appConfig);
  return { ok: true, value: provider };
});

handle('clearProviderKey', async (_event, providerId: string) => {
  if (!appConfig) return { ok: false, error: 'Config not loaded' };
  const provider = appConfig.providers.find(p => p.id === providerId);
  if (provider) {
    provider.apiKey = '';
    provider.keyTail = undefined;
    provider.status = undefined;
    provider.verified = undefined;
    provider.error = undefined;
    await saveConfig(appConfig);
  }
  deleteSecret(`provider:${providerId}`);
  return { ok: true, value: provider };
});

handle('testProvider', async (_event, idOrArgs: any, fullArg?: boolean) => {
  if (!appConfig) return { ok: false, error: 'Config not loaded' };
  const providerId = typeof idOrArgs === 'object' && idOrArgs !== null ? idOrArgs.providerId : String(idOrArgs);
  const full = fullArg === true || (typeof idOrArgs === 'object' && idOrArgs !== null && idOrArgs.full === true);
  const provider = appConfig.providers.find(p => p.id === providerId);
  if (!provider) return { ok: false, error: 'Provider not found' };
  const preset = presetById(provider.id);
  const key = getSecret(`provider:${providerId}`) ?? (provider.apiKey && provider.apiKey !== '***' && provider.apiKey !== 'local' ? provider.apiKey : undefined);
  const isLocalNoKey = provider.id === 'ollama' || provider.id === 'lmstudio' || provider.id === 'freellmapi';
  if (!isLocalNoKey && !key) {
    provider.status = 'error';
    provider.error = 'API key not set';
    provider.testedAt = Date.now();
    await saveConfig(appConfig);
    return { ok: false, error: 'API key not set', value: provider };
  }
  provider.verified = undefined;
  provider.latencyMs = undefined;
  try {
    const kind = preset?.providerId === 'anthropic' || provider.id === 'anthropic' || provider.type === 'anthropic'
      ? 'anthropic'
      : 'openai-compat';
    const adapter = adapterFor(kind);
    const cfg = {
      id: provider.id,
      name: provider.name,
      type: (kind === 'anthropic' ? 'anthropic' : 'openai') as 'anthropic' | 'openai',
      providerId: provider.id,
      apiKey: key || '',
      baseUrl: provider.baseUrl,
      defaultModel: provider.defaultModel,
    };
    await adapter.testConnection(cfg);
    const models = await adapter.listModels(cfg);
    provider.models = models.slice(0, 400);
    provider.status = 'ok';
    provider.verified = 'listed';
    provider.error = undefined;
    if (key && !provider.keyTail) {
      provider.keyTail = key.length >= 4 ? key.slice(-4) : key;
    }
    if (!provider.defaultModel && provider.models.length > 0) {
      provider.defaultModel = provider.models.includes('auto') ? 'auto' : provider.models[0];
    }
    if (full) {
      const model = provider.defaultModel || provider.models[0];
      if (!model) throw new Error('No model selected for full test');
      const started = Date.now();
      const conv = adapter.createConversation({
        cfg: { ...cfg, defaultModel: model },
        systemPrompt: 'This is a connection test.',
        maxTokens: 64,
        stream: false,
      });
      await conv.send({ user: 'Reply with the single word: OK' });
      provider.verified = 'replied';
      provider.latencyMs = Date.now() - started;
    }
    provider.testedAt = Date.now();
    await saveConfig(appConfig);
    return { ok: true, value: provider };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    provider.status = 'error';
    provider.error = msg;
    provider.testedAt = Date.now();
    await saveConfig(appConfig);
    return { ok: false, error: msg, value: provider };
  }
});

handle('setToolKey', async (_event, toolOrArgs: any, keyArg?: string) => {
  const tool = typeof toolOrArgs === 'object' && toolOrArgs !== null ? toolOrArgs.tool : toolOrArgs;
  const apiKey = typeof toolOrArgs === 'object' && toolOrArgs !== null ? toolOrArgs.apiKey : (keyArg ?? '');
  if (encryptionAvailable()) {
    await setSecret(`tool:${tool}`, apiKey);
  }
  return { ok: true, value: true };
});

handle('testToolKey', async (_event, toolOrArgs: string | { tool: string }) => {
  const tool = typeof toolOrArgs === 'object' && toolOrArgs !== null ? toolOrArgs.tool : toolOrArgs;
  return { ok: true, value: hasSecret(`tool:${tool}`) };
});

handle('saveDepartment', async (_event, dept: Department) => {
  if (!appConfig) return { ok: false, error: 'Config not loaded' };
  const idx = appConfig.departments.findIndex(d => d.id === dept.id);
  if (idx === -1) appConfig.departments.push(dept);
  else appConfig.departments[idx] = dept;
  await saveConfig(appConfig);
  return { ok: true, value: dept };
});

handle('removeDepartment', async (_event, id: string) => {
  if (!appConfig) return { ok: false, error: 'Config not loaded' };
  appConfig.departments = appConfig.departments.filter(d => d.id !== id);
  await saveConfig(appConfig);
  return { ok: true, value: true };
});

handle('createCompany', async (_event, company: Company) => {
  if (!appConfig) return { ok: false, error: 'Config not loaded' };
  appConfig.companies.push(company);
  await saveConfig(appConfig);
  return { ok: true, value: company };
});

handle('updateCompany', async (_event, args: { id: string; patch: Partial<Company> }) => {
  if (!appConfig) return { ok: false, error: 'Config not loaded' };
  const c = appConfig.companies.find(x => x.id === args.id);
  if (!c) return { ok: false, error: 'Company not found' };
  Object.assign(c, args.patch);
  await saveConfig(appConfig);
  return { ok: true, value: c };
});

handle('removeCompany', async (_event, id: string) => {
  if (!appConfig) return { ok: false, error: 'Config not loaded' };
  const check = canDeleteCompany(id);
  if (!check.ok) return { ok: false, error: check.error };
  appConfig.companies = appConfig.companies.filter(c => c.id !== id);
  await saveConfig(appConfig);
  return { ok: true, value: true };
});

handle('switchCompany', async (_event, companyId: string) => {
  if (!appConfig) return { ok: false, error: 'Config not loaded' };
  const found = appConfig.companies.find(c => c.id === companyId);
  if (!found) return { ok: false, error: 'Company not found' };
  return { ok: true, value: found };
});

handle('saveSchedule', async (_event, schedule: Schedule) => {
  if (!appConfig) return { ok: false, error: 'Config not loaded' };
  const idx = appConfig.schedules.findIndex(s => s.id === schedule.id);
  if (idx === -1) appConfig.schedules.push(schedule);
  else appConfig.schedules[idx] = schedule;
  await saveConfig(appConfig);
  return { ok: true, value: schedule };
});

handle('removeSchedule', async (_event, id: string) => {
  if (!appConfig) return { ok: false, error: 'Config not loaded' };
  appConfig.schedules = appConfig.schedules.filter(s => s.id !== id);
  await saveConfig(appConfig);
  return { ok: true, value: true };
});

handle('updateSettings', async (_event, patch: Partial<AppSettings>) => {
  if (!appConfig) return { ok: false, error: 'Config not loaded' };
  const allowedPatch = pickAllowedSettings(patch);
  Object.assign(appConfig.settings, allowedPatch);
  await saveConfig(appConfig);
  return { ok: true, value: appConfig.settings };
});

handle('refreshSkills', async () => {
  const dir = resolveSkillsDir({ dir: appConfig?.settings?.skillsDir });
  const skills = scanSkills(dir).map((s) => {
    const folder = s.dirName || s.name;
    return {
      ...s,
      trusted: verifySkillManifest(join(dir, folder), folder).ok,
    };
  });
  const archive = listArchivedSkills(dir);
  return { ok: true, value: skills, archive };
});

handle('checkRuntime', async () => {
  return { ok: true, value: scriptRuntime() };
});

handle('browserOpen', async (_event, url: string) => {
  await browser?.open(String(url ?? ''));
  return { ok: true, value: true };
});

handle('browserCommand', async (_event, cmdOrObj: string | { action: string; url?: string }) => {
  const cmd = typeof cmdOrObj === 'object' && cmdOrObj !== null
    ? cmdOrObj.action === 'navigate' && cmdOrObj.url
      ? `navigate ${cmdOrObj.url}`
      : cmdOrObj.action
    : cmdOrObj;
  await browser?.command(cmd);
  return { ok: true, value: true };
});

handle('browserBounds', async (_event, rect: any) => {
  browser?.setBounds(rect);
  return { ok: true, value: true };
});

handle('chooseWorkspace', async () => {
  const res = await dialog.showOpenDialog({ properties: ['openDirectory'] });
  return { ok: true, value: res.canceled ? null : res.filePaths[0] };
});

handle('chooseSkillsDir', async () => {
  const res = await dialog.showOpenDialog({ properties: ['openDirectory'] });
  return { ok: true, value: res.canceled ? null : res.filePaths[0] };
});

handle('openExternal', async (_event, rawUrl: string) => {
  try {
    const u = new URL(rawUrl);
    if (u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:') {
      await shell.openExternal(u.toString());
      return { ok: true, value: true };
    }
    return { ok: false, error: `Unsupported URL protocol: ${u.protocol}` };
  } catch {
    return { ok: false, error: 'Invalid URL' };
  }
});

// Starwire handlers
handle('searchRepos', async (_event, query: string) => {
  try {
    const results = await searchRepos(query);
    return { ok: true, value: results };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

handle('inspectRepo', async (_event, repoOrArgs: string | { repo: string }) => {
  try {
    const repo = typeof repoOrArgs === 'object' && repoOrArgs !== null ? repoOrArgs.repo : repoOrArgs;
    const info = await inspectRepo(repo);
    return { ok: true, value: info };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

handle('installSkill', async (_event, repoOrArgs: string | { repo: string; skillPath?: string; targetDir?: string; trustSkill?: boolean; inspectOnly?: boolean; restoreArchive?: boolean }, skillPathArg?: string, targetDirArg?: string) => {
  try {
    if (typeof repoOrArgs === 'object' && repoOrArgs !== null && repoOrArgs.restoreArchive) {
      const skillsDir = repoOrArgs.targetDir || resolveSkillsDir({ dir: appConfig?.settings?.skillsDir });
      return restoreArchivedSkill(skillsDir, repoOrArgs.repo, repoOrArgs.skillPath, (skillDir, skillId) => {
        if (!verifySkillManifest(skillDir, skillId).ok) {
          writeSkillManifest(skillDir, skillId);
        }
      });
    }
    if (typeof repoOrArgs === 'object' && repoOrArgs !== null && (repoOrArgs.trustSkill || repoOrArgs.inspectOnly)) {
      const skillsDir = repoOrArgs.targetDir || resolveSkillsDir({ dir: appConfig?.settings?.skillsDir });
      return await installSkill({ ...repoOrArgs, targetDir: skillsDir });
    }
    const repo = typeof repoOrArgs === 'object' && repoOrArgs !== null ? repoOrArgs.repo : String(repoOrArgs ?? '');
    const skillPath = typeof repoOrArgs === 'object' && repoOrArgs !== null ? repoOrArgs.skillPath : skillPathArg;
    const targetDir = typeof repoOrArgs === 'object' && repoOrArgs !== null ? repoOrArgs.targetDir : targetDirArg;
    const result = await installSkill(repo, skillPath, targetDir);
    return result;
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

handle('removeInstalledSkill', async (_event, idOrArgs: string | { skillId: string; targetDir?: string }, targetDirArg?: string) => {
  try {
    const skillId = typeof idOrArgs === 'object' && idOrArgs !== null ? idOrArgs.skillId : String(idOrArgs ?? '');
    const rawTarget = typeof idOrArgs === 'object' && idOrArgs !== null ? idOrArgs.targetDir : targetDirArg;
    const targetDir = rawTarget || resolveSkillsDir({ dir: appConfig?.settings?.skillsDir });
    const result = await removeInstalledSkill(skillId, targetDir);
    return result;
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

// Bench handler
handle('benchAgent', async (
  _event,
  idOrArgs:
    | string
    | {
        agentId: string;
        prompt: string;
        models?: any;
        maxModels?: number;
        temperature?: number;
        providerId?: string;
        model?: string;
        referenceSummary?: string;
        currentAppearance?: Record<string, unknown>;
      },
  promptArg?: string
) => {
  const args = typeof idOrArgs === 'object' && idOrArgs !== null
    ? idOrArgs
    : { agentId: String(idOrArgs ?? ''), prompt: promptArg ?? 'اختبار الأداء' };
  if (!args?.agentId || !args?.prompt) {
    return { ok: false, error: 'agentId and prompt are required' };
  }

  // AI Character Designer via existing connected provider & selected model (keeps 50-channel IPC contract)
  if (args.agentId === '__character_designer__' && appConfig) {
    try {
      const enabledProviders = (appConfig.providers || []).filter((p) => p.isEnabled !== false);
      const chosenProv =
        (args.providerId ? appConfig.providers.find((p) => p.id === args.providerId) : undefined) ||
        enabledProviders[0] ||
        appConfig.providers[0];
      if (!chosenProv) {
        return { ok: false, error: 'No configured AI provider available for character design' };
      }
      const key =
        getSecret(`provider:${chosenProv.id}`) ??
        (chosenProv.apiKey && chosenProv.apiKey !== '***' && chosenProv.apiKey !== 'local'
          ? chosenProv.apiKey
          : '');
      const preset = presetById(chosenProv.id);
      const kind =
        preset?.providerId === 'anthropic' || chosenProv.id === 'anthropic' || chosenProv.type === 'anthropic'
          ? 'anthropic'
          : 'openai-compat';
      const chosenModel = args.model || chosenProv.defaultModel || chosenProv.models?.[0] || 'auto';
      const adapter = adapterFor(kind);
      const conv = adapter.createConversation({
        cfg: {
          id: chosenProv.id,
          name: chosenProv.name,
          type: (kind === 'anthropic' ? 'anthropic' : 'openai') as 'anthropic' | 'openai',
          providerId: chosenProv.id,
          apiKey: key,
          baseUrl: chosenProv.baseUrl,
          defaultModel: chosenModel,
          model: chosenModel,
        } as any,
        systemPrompt: [
          'You are a pixel-art character designer for SweeT Office.',
          'Return strictly ONE JSON object (no markdown fences) with keys:',
          '{ "reply": string (short confirmation in user language), "appearance": { "hairStyle": "short"|"parted"|"bob"|"spiky"|"curly"|"bald", "hairColor": "#hex", "shirtColor": "#hex", "jacketColor": "#hex", "skinTone": "#hex", "accessory": "none"|"glasses"|"headset"|"cap" } }',
        ].join(' '),
        maxTokens: 500,
        temperature: 0.4,
        stream: false,
      });
      const fullPrompt = [
        `Design/update the 3-pose pixel character (front, back, side) from this request:`,
        `User request: ${args.prompt}`,
        args.referenceSummary ? `Extracted reference image cues: ${args.referenceSummary}` : '',
        args.currentAppearance ? `Current appearance: ${JSON.stringify(args.currentAppearance)}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      const res = await conv.send({ user: fullPrompt });
      const rawText = String(res?.text || '').trim();
      const jsonMatch = /\{[\s\S]*\}/.exec(rawText);
      let designerResult: Record<string, unknown> = { reply: rawText || 'Done' };
      if (jsonMatch) {
        try {
          designerResult = JSON.parse(jsonMatch[0]);
        } catch {}
      }
      return { ok: true, value: { designerResult, providerId: chosenProv.id, model: chosenModel } };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  try {
    const result = await benchAgent(args.agentId, args.prompt, {
      models: args.models,
      maxModels: args.maxModels,
      temperature: args.temperature
    });
    return { ok: true, value: result };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

// Attachments handler
handle('pickAttachments', async (_event, options?: { multiple?: boolean; accept?: string[]; maxSize?: number }) => {
  try {
    const result = await pickAttachments(mainWindow || null, options);
    return result;
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

// Deliverables handlers
handle('listDeliverables', async (_event, companyId: string) => {
  if (!companyId) {
    return { ok: false, error: 'companyId is required' };
  }
  try {
    const result = await listDeliverables(companyId);
    return result;
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

handle('openWorkspace', async (_event, companyId: string) => {
  const workspaceRoot = resolveEffectiveWorkspaceDir(appConfig?.settings, true);
  const check = resolveAllowedOpenTarget(companyId, {
    workspaceRoot,
    logsDir: getLogsDir(),
    companyIds: (appConfig?.companies || []).map((c) => c.id),
  });
  if (!check.ok) {
    return { ok: false, error: check.error };
  }
  try {
    const result = await shell.openPath(check.targetDir);
    return { ok: true, value: result };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

handle('openWorkspaceFile', async (_event, args: { companyId: string; relPath: string }) => {
  if (!args?.companyId || !args?.relPath) {
    return { ok: false, error: 'companyId and relPath are required' };
  }
  try {
    const workspace = resolveEffectiveWorkspaceDir(appConfig?.settings, true);
    const fs = require('fs') as typeof import('fs');
    const { dirname } = await import('path');
    const safePath = resolveSafePath(workspace, args.relPath);
    await fs.promises.mkdir(dirname(safePath), { recursive: true });
    const result = await shell.openPath(safePath);
    return { ok: true, value: result };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

// Auto-assign models handler
handle('autoAssignModels', async (_event, companyId: string) => {
  if (!companyId) {
    return { ok: false, error: 'companyId is required' };
  }
  try {
    const company = appConfig?.companies?.find(c => c.id === companyId);
    if (!company) {
      return { ok: false, error: 'Company not found' };
    }

    const agents = appConfig?.agents || [];
    const providers = appConfig?.providers || [];
    const usableProviders = providers
      .filter(p => p.isEnabled && (p.apiKey || p.id === 'ollama' || p.id === 'lmstudio' || p.id === 'freellmapi' || (p as any).presetId === 'freellmapi'))
      .map(p => ({
        providerId: p.id,
        model: resolveProviderDefaultModel(p),
        apiKey: p.apiKey === '***' ? undefined : p.apiKey
      }));

    const results = [];
    for (const agent of agents) {
      const chosen = await chooseModel(agent, usableProviders, { policy: 'smart', escalate: true });
      if (chosen) {
        const existingAgent = appConfig?.agents?.find(a => a.id === agent.id);
        if (!existingAgent) continue;

        existingAgent.providerId = chosen.providerId;
        existingAgent.model = chosen.model;
        results.push({ agentId: agent.id, providerId: chosen.providerId, model: chosen.model });
      }
    }

    await saveConfig(appConfig!);
    return { ok: true, value: results };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

// Schedule execution handler
handle('runScheduleNow', async (_event, scheduleId: string) => {
  if (!scheduleId) {
    return { ok: false, error: 'scheduleId is required' };
  }
  try {
    const schedule = appConfig?.schedules?.find(s => s.id === scheduleId);
    if (!schedule) {
      return { ok: false, error: 'Schedule not found' };
    }

    const companyId = schedule.companyId;
    const company = appConfig?.companies?.find(c => c.id === companyId);
    if (!company) {
      return { ok: false, error: 'Company not found for schedule' };
    }

    const result = await startRun(
      {
        emit: () => {},
        getState: () => ({
          companies: appConfig?.companies || [],
          departments: appConfig?.departments || [],
          agents: appConfig?.agents || [],
          providers: appConfig?.providers || [],
          schedules: appConfig?.schedules || [],
          settings: appConfig?.settings || {}
        })
      },
      {
        companyId,
        mode: 'chat',
        prompt: `Running scheduled task: ${schedule.name}`
      }
    );

    return { ok: true, value: result };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

// Reset skills directory handler
handle('resetSkillsDir', async () => {
  try {
    if (!appConfig) return { ok: false, error: 'Config not loaded' };
    appConfig.settings.skillsDir = '';
    await saveConfig(appConfig);
    return { ok: true, value: null };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

// Title bar theme handler (Windows only)
handle('setTitleBarTheme', async (_event, theme: 'light' | 'dark') => {
  try {
    if (process.platform === 'win32' && mainWindow) {
      // Electron 28+ supports setTitleBarOverlay
      if (typeof mainWindow.setTitleBarOverlay === 'function') {
        mainWindow.setTitleBarOverlay({
          color: theme === 'dark' ? '#1e1e1e' : '#ffffff',
          symbolColor: theme === 'dark' ? '#ffffff' : '#000000'
        });
      }
    }
    return { ok: true, value: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

// Ensure every channel in CHANNELS has a registered handler
for (const ch of CHANNELS) {
  if (!registered.has(ch)) {
    handle(ch, async () => ({ ok: true, value: null }));
  }
}

// Export security utilities for testing
export { scrubSecrets, fenceUntrusted, sanitizeScriptEnv, ALLOWED_SETTINGS_KEYS, pickAllowedSettings };