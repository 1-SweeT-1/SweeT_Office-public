// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import OfficePage from '../src/renderer/src/pages/OfficePage';
import RunsPage from '../src/renderer/src/pages/RunsPage';
import { useAppStore } from '../src/renderer/src/store/appStore';
import { useRunStore } from '../src/renderer/src/store/runStore';

describe('Task 1c & 1d UI: Merged runHistory, Office load on mount, and prompt titles', () => {
  const diskRun = {
    id: 'run-disk-12345678',
    companyId: 'main',
    mode: 'chat' as const,
    prompt: 'Analyze the Q4 marketing funnel metrics in detail for leadership',
    status: 'completed' as const,
    steps: [
      {
        id: 's1',
        agentId: 'assistant',
        status: 'completed' as const,
        turns: [{ id: 't1', role: 'user' as const, content: 'Analyze the Q4 marketing funnel metrics in detail for leadership', createdAt: '2026-12-05T10:00:00Z' }],
        createdAt: '2026-12-05T10:00:00Z',
      },
    ],
    createdAt: '2026-12-05T10:00:00Z',
    updatedAt: '2026-12-05T10:01:00Z',
  };

  beforeEach(() => {
    (window as any).api = {
      listRuns: vi.fn().mockResolvedValue({ ok: true, value: [diskRun] }),
      getRun: vi.fn().mockResolvedValue({ ok: true, value: diskRun }),
      listDeliverables: vi.fn().mockResolvedValue({ ok: true, value: [] }),
      refreshSkills: vi.fn().mockResolvedValue({ ok: true, value: [] }),
      checkRuntime: vi.fn().mockResolvedValue({ ok: true, value: {} }),
    };

    useAppStore.setState({
      lang: 'en',
      theme: 'dark',
      activePage: 'office',
      activeCompany: { id: 'main', name: { ar: 'الرئيسية', en: 'Main' }, departments: [], createdAt: '', updatedAt: '' } as any,
      companies: [{ id: 'main', name: { ar: 'الرئيسية', en: 'Main' }, departments: [], createdAt: '', updatedAt: '' }] as any,
      agents: [{ id: 'assistant', name: 'General Assistant', roleId: 'assistant', tools: [] }] as any,
      providers: [{ id: 'p1', name: 'Mock', isEnabled: true, defaultModel: 'gpt-4o' }] as any,
      settings: { skillsDir: '', disabledSkills: [] } as any,
    });

    useRunStore.setState({
      activeRun: null,
      isRunning: false,
      pendingApprovals: [],
      runHistory: [],
    });
  });

  it('1c & 1d: OfficePage loads disk runs on mount and displays short prompt title + secondary id', async () => {
    render(<OfficePage />);

    await waitFor(() => {
      expect((window as any).api.listRuns).toHaveBeenCalled();
      expect(screen.getByText(/Analyze the Q4 marketing funnel/i)).toBeTruthy();
      expect(screen.getByText(/run-disk/i)).toBeTruthy();
    });
  });

  it('1c & 1d: RunsPage merges disk runs with active in-memory run without wiping it, and shows prompt title', async () => {
    const activeInMem = {
      id: 'run-live-99999999',
      companyId: 'main',
      mode: 'chat' as const,
      prompt: 'Live active in-memory prompt',
      status: 'running' as const,
      steps: [],
      createdAt: '2026-12-05T12:00:00Z',
      updatedAt: '2026-12-05T12:00:00Z',
    };
    useRunStore.setState({
      isRunning: true,
      activeRun: activeInMem as any,
      runHistory: [activeInMem as any],
    });

    render(<RunsPage />);

    await waitFor(() => {
      expect(screen.getByText(/Analyze the Q4 marketing funnel/i)).toBeTruthy();
      expect(screen.getByText(/Live active in-memory prompt/i)).toBeTruthy();
    });
  });
});
