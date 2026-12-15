/**
 * Browser Pane for SweeT Office
 * Isolated WebContentsView for browsing content
 */
import { WebContentsView, WebContents, BrowserWindow, Rectangle } from 'electron';
import { EVENT_BROWSER, type BrowserStateEvent } from '../shared/types';

const ALLOWED_BROWSER_COMMANDS = new Set([
  'back',
  'go-back',
  'forward',
  'go-forward',
  'reload',
  'stop',
  'navigate',
]);

/**
 * Browser instance interface
 */
export interface BrowserInstance {
  open(url: string): Promise<void>;
  command(cmd: string): Promise<any>;
  setBounds(rect: Rectangle): void;
  owns(contents: WebContents): boolean;
  dispose(): void;
  readonly webContents: WebContents | null;
}

/**
 * Command handlers for browser
 */
interface CommandHandlers {
  [key: string]: (instance: Browser, args?: any[]) => Promise<any>;
}

/**
 * Create an isolated browser view
 * @param options - Configuration options
 * @param send - Function to send messages back to renderer
 * @returns Browser instance
 */
export function createBrowser(options: {
  window: BrowserWindow;
  send: (channel: string, data: unknown) => void;
}): BrowserInstance {
  const browser = new Browser(options);
  return browser;
}

/**
 * Browser class managing an isolated WebContentsView
 */
export class Browser {
  private view: WebContentsView | null = null;
  private _webContents: WebContents | null = null;
  private currentUrl: string = '';
  private pendingBounds: Rectangle | null = null;
  private commandHandlers: CommandHandlers = {};
  private window: BrowserWindow;
  private send: (channel: string, data: unknown) => void;

  constructor(options: { window: BrowserWindow; send: (channel: string, data: unknown) => void }) {
    this.window = options.window;
    this.send = options.send;

    // Register allowlisted command handlers
    this.registerCommand('reload', async () => {
      if (this._webContents) this._webContents.reload();
    });
    this.registerCommand('back', async () => {
      if (this._webContents) this._webContents.goBack();
    });
    this.registerCommand('go-back', async () => {
      if (this._webContents) this._webContents.goBack();
    });
    this.registerCommand('forward', async () => {
      if (this._webContents) this._webContents.goForward();
    });
    this.registerCommand('go-forward', async () => {
      if (this._webContents) this._webContents.goForward();
    });
    this.registerCommand('stop', async () => {
      if (this._webContents) this._webContents.stop();
    });
    this.registerCommand('navigate', async (_instance, args) => {
      const targetUrl = String(args?.[0] ?? '').trim();
      let parsed: URL;
      try {
        parsed = new URL(targetUrl);
      } catch {
        throw new Error('Invalid URL for navigate');
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Only http and https URLs are allowed');
      }
      await this.open(parsed.toString());
    });
  }

  /**
   * Open a URL in the browser pane
   */
  async open(url: string): Promise<void> {
    try {
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        throw new Error('Invalid URL');
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Only http and https URLs are allowed');
      }
      const safeUrl = parsed.toString();

      if (!this.view) {
        await this.initializeView();
      }

      if (this._webContents) {
        this.sendState({ url: safeUrl, loading: true });
        await this._webContents.loadURL(safeUrl);
        this.currentUrl = safeUrl;

        this.sendState({
          url: safeUrl,
          title: this._webContents.getTitle?.() || '',
          loading: false,
          timestamp: new Date().toISOString(),
        });
      }
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : 'خطأ غير معروف';
      this.sendState({
        url,
        loading: false,
        error: errMsg,
        timestamp: new Date().toISOString(),
      });
      this.send('browser-error', { url, error: errMsg });
    }
  }

  private sendState(state: BrowserStateEvent): void {
    this.send(EVENT_BROWSER, state);
  }

  /**
   * Execute a command
   */
  async command(cmd: string): Promise<any> {
    const parts = String(cmd ?? '').trim().split(/\s+/);
    const name = parts[0] || '';
    if (!ALLOWED_BROWSER_COMMANDS.has(name)) {
      throw new Error(`أمر غير معروف: ${name}`);
    }
    const handler = this.commandHandlers[name];
    if (!handler) {
      throw new Error(`أمر غير معروف: ${name}`);
    }
    return handler(this, parts.slice(1));
  }

  /**
   * Set the bounds of the browser view
   */
  setBounds(rect: Rectangle): void {
    this.pendingBounds = rect;
    if (this.view) {
      this.view.setBounds(rect);
    }
  }

  /**
   * Check if this browser owns a WebContents
   */
  owns(contents: WebContents): boolean {
    return this._webContents === contents;
  }

  /**
   * Dispose of the browser view
   */
  dispose(): void {
    if (this.view && typeof (this.view as any).destroy === 'function') {
      (this.view as any).destroy();
      this.view = null;
    }
    this._webContents = null;
    this.currentUrl = '';
  }

  /**
   * Get the current WebContents (exposed as webContents for BrowserInstance interface)
   */
  get webContents(): WebContents | null {
    return this._webContents;
  }

  /**
   * Register a command handler
   */
  registerCommand(name: string, handler: (instance: Browser, args?: any[]) => Promise<any>): void {
    this.commandHandlers[name] = handler;
  }

  /**
   * Initialize the WebContentsView with isolated partition
   */
  private async initializeView(): Promise<void> {
    // Create isolated partition for security
    const partition = 'persist:sweet-browser';

    // Create WebContentsView with strict security settings
    this.view = new WebContentsView({
      webPreferences: {
        partition,
        sandbox: true,
        nodeIntegration: false,
        contextIsolation: true,
        preload: undefined,
        webSecurity: true,
        allowRunningInsecureContent: false,
        disableBlinkFeatures: 'Auxclick, WebUSB, WebPayments, WebShare, WebHID'
      } as any
    } as any);

    this._webContents = this.view.webContents;

    // Attach to main window
    this.window.contentView.addChildView(this.view);

    // Set initial size (respect previously reported bounds)
    this.view.setBounds(this.pendingBounds || { x: 0, y: 0, width: 800, height: 600 });

    // Block downloads
    (this._webContents.session as any).on('will-download', (event: any) => {
      event.preventDefault();
    });

    // Block attaching webview tags (prevents embedding external content)
    (this._webContents.session as any).on('will-attach-webview', (event: any) => {
      event.preventDefault();
    });

    // Block redirects
    (this._webContents.session as any).on('will-redirect', (event: any) => {
      event.preventDefault();
    });

    // Restrict permissions
    this._webContents.session.setPermissionRequestHandler((_webContents, _permission, callback) => {
      callback(false);
    });

    // Strip Electron/app name from User-Agent
    const originalUserAgent = this._webContents.getUserAgent();
    const cleanedUserAgent = originalUserAgent
      .replace(/Electron\/[\d.]+/g, '')
      .replace(/SweeT[\s-]*Office/gi, 'App')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleanedUserAgent !== originalUserAgent) {
      this._webContents.setUserAgent(cleanedUserAgent);
    }

    // Set up event listeners
    this.setupEventListeners();

    // Navigate to about:blank initially
    await this._webContents.loadURL('about:blank');
  }

  /**
   * Set up event listeners on webContents
   */
  private setupEventListeners(): void {
    if (!this._webContents) return;

    const wc: any = this._webContents;

    wc.on('did-start-loading', () => {
      this.sendState({ url: this.currentUrl, loading: true });
    });

    wc.on('did-finish-load', () => {
      this.sendState({
        url: this.currentUrl,
        title: this._webContents?.getTitle?.() || '',
        loading: false,
        timestamp: new Date().toISOString()
      });
    });

    wc.on('did-navigate', (_event: any, url: string) => {
      this.currentUrl = url;
      this.sendState({
        url: this.currentUrl,
        title: this._webContents?.getTitle?.() || '',
        loading: false,
        timestamp: new Date().toISOString()
      });
    });

    // Block navigation attempts to external/untrusted URLs
    wc.on('will-navigate', (event: any, details: any) => {
      const url = details?.url || event?.url;
      // Allow navigation within the trusted browser scope
      if (url && this.isTrustedUrl(url)) {
        return;
      }
      event.preventDefault?.();
      this.sendState({ blockedUrl: url, loading: false, error: `Blocked untrusted URL: ${url}` });
    });

    // Block redirects to untrusted URLs
    wc.on('will-redirect', (event: any, details: any) => {
      const url = details?.url;
      if (url && !this.isTrustedUrl(url)) {
        event.preventDefault?.();
        this.sendState({ blockedUrl: url, loading: false, error: `Blocked untrusted redirect: ${url}` });
      }
    });

    // Block frame navigation to untrusted URLs
    wc.on('will-frame-navigate', (event: any, details: any) => {
      const url = details?.url;
      if (url && !this.isTrustedUrl(url)) {
        event.preventDefault?.();
        this.sendState({ blockedUrl: url, loading: false, error: `Blocked untrusted frame: ${url}` });
      }
    });

    wc.on('render-process-gone', () => {
      this.sendState({
        crashed: true,
        loading: false,
        error: 'Renderer process exited unexpectedly',
        timestamp: new Date().toISOString()
      });
    });
  }

  /**
   * Check if URL is trusted (could be internal or allowed domain)
   */
  private isTrustedUrl(url: string): boolean {
    try {
      if (url.startsWith('about:') || url.startsWith('chrome://')) {
        return true;
      }
      const parsedUrl = new URL(url);
      // Block file:// and other potentially dangerous protocols
      return parsedUrl.protocol !== 'file:';
    } catch {
      return false;
    }
  }

  /**
   * Emit an event
   */
  emit(event: string, arg?: any): void {
    // Forward to renderer
    this.send(`browser-event-${event}`, arg);
  }

  /**
   * Get current URL
   */
  get url(): string {
    return this.currentUrl;
  }
}

// Export type for compatibility
export type { WebContentsView, WebPreferences } from 'electron';