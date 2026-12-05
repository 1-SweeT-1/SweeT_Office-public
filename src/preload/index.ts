import { contextBridge, ipcRenderer } from 'electron';
import { CHANNELS, EVENT_RUN, EVENT_APPROVAL, EVENT_APPROVAL_DISMISS, EVENT_BROWSER } from '../shared/types';
import type { IpcResult, Config } from '../shared/types';

type IpcApi = {
  [K in typeof CHANNELS[number]]: (
    ...args: unknown[]
  ) => Promise<IpcResult<unknown>>;
};

type EventCallback<T = unknown> = (data: T) => void;

const eventHandlers = new Map<(data: unknown) => void, string>();

// Build the API object with all channels
const api: IpcApi = {} as IpcApi;

for (const channel of CHANNELS) {
  api[channel] = (...args: unknown[]): Promise<IpcResult<unknown>> => {
    return ipcRenderer.invoke(channel, ...args);
  };
}

// Exposure of window.api over contextBridge
contextBridge.exposeInMainWorld('api', {
  ...api,

  // Get full application state
  getState: (): Promise<IpcResult<Config>> => {
    return ipcRenderer.invoke('getState');
  },

  // Browser bounds reporting
  browserBounds: (bounds: { x: number; y: number; width: number; height: number }): Promise<IpcResult<void>> => {
    return ipcRenderer.invoke('browserBounds', bounds);
  },

  // Check if a run is currently active in main process
  isRunActive: (args: { runId: string } | string): Promise<IpcResult<boolean>> => {
    return ipcRenderer.invoke('isRunActive', args);
  },

  // Event subscribers
  onRunEvent: (callback: EventCallback): () => void => {
    const handler = (_event: Electron.IpcRendererEvent, data: unknown) => {
      callback(data);
    };
    ipcRenderer.on(EVENT_RUN, handler);
    eventHandlers.set(callback, EVENT_RUN);
    return () => {
      ipcRenderer.off(EVENT_RUN, handler);
      eventHandlers.delete(callback);
    };
  },

  onApproval: (callback: EventCallback): () => void => {
    const handler = (_event: Electron.IpcRendererEvent, data: unknown) => {
      callback(data);
    };
    ipcRenderer.on(EVENT_APPROVAL, handler);
    eventHandlers.set(callback, EVENT_APPROVAL);
    return () => {
      ipcRenderer.off(EVENT_APPROVAL, handler);
      eventHandlers.delete(callback);
    };
  },

  onApprovalDismiss: (callback: EventCallback): () => void => {
    const handler = (_event: Electron.IpcRendererEvent, data: unknown) => {
      callback(data);
    };
    ipcRenderer.on(EVENT_APPROVAL_DISMISS, handler);
    eventHandlers.set(callback, EVENT_APPROVAL_DISMISS);
    return () => {
      ipcRenderer.off(EVENT_APPROVAL_DISMISS, handler);
      eventHandlers.delete(callback);
    };
  },

  onBrowserState: (callback: EventCallback): () => void => {
    const handler = (_event: Electron.IpcRendererEvent, data: unknown) => {
      callback(data);
    };
    ipcRenderer.on(EVENT_BROWSER, handler);
    eventHandlers.set(callback, EVENT_BROWSER);
    return () => {
      ipcRenderer.off(EVENT_BROWSER, handler);
      eventHandlers.delete(callback);
    };
  },
});

// Type declaration for window.api
declare global {
  interface Window {
    api: typeof api & {
      getState: () => Promise<IpcResult<Config>>;
      browserBounds: (bounds: { x: number; y: number; width: number; height: number }) => Promise<IpcResult<void>>;
      isRunActive: (args: { runId: string } | string) => Promise<IpcResult<boolean>>;
      onRunEvent: (callback: EventCallback) => () => void;
      onApproval: (callback: EventCallback) => () => void;
      onApprovalDismiss: (callback: EventCallback) => () => void;
      onBrowserState: (callback: EventCallback) => () => void;
    };
  }
}