// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SettingsPage from '../src/renderer/src/pages/SettingsPage';
import { useAppStore } from '../src/renderer/src/store/appStore';

describe('Task 9 UI: SettingsPage workspace placeholder, open-folder button, and legacy notice', () => {
  const openWorkspaceMock = vi.fn(async () => ({ ok: true, value: '' }));

  beforeEach(() => {
    openWorkspaceMock.mockClear();
    localStorage.clear();
    (globalThis as any).window = Object.assign((globalThis as any).window || {}, {
      api: {
        openWorkspace: openWorkspaceMock,
        chooseWorkspace: vi.fn(async () => ({ ok: true, value: '' })),
        updateSettings: vi.fn(async () => ({ ok: true, value: {} })),
      },
    });
    useAppStore.setState({
      activeCompany: { id: 'main', name: { ar: 'الرئيسية', en: 'Main' }, departments: [] } as any,
      settings: { defaultWorkspace: '' } as any,
      effectiveWorkspace: 'C:\\Users\\Test\\AppData\\Roaming\\sweet-office\\workspace',
      legacyWorkspaceNotice: true,
      lang: 'en',
      theme: 'dark',
    } as any);
  });

  it('shows effectiveWorkspace as placeholder, opens folder when empty, and shows dismissible one-time legacy notice', () => {
    render(React.createElement(SettingsPage));

    const input = screen.getByPlaceholderText('C:\\Users\\Test\\AppData\\Roaming\\sweet-office\\workspace');
    expect(input).toBeTruthy();

    const openBtn = screen.getByTitle(/Open Workspace/i);
    fireEvent.click(openBtn);
    expect(openWorkspaceMock).toHaveBeenCalledWith('main');

    const notice = screen.getByText(/dedicated workspace subfolder/i);
    expect(notice).toBeTruthy();

    const dismissBtn = screen.getByRole('button', { name: /Dismiss/i });
    fireEvent.click(dismissBtn);
    expect(screen.queryByText(/dedicated workspace subfolder/i)).toBeNull();
  });
});
