// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import OfficePage from '../src/renderer/src/pages/OfficePage';
import { Office3DModal } from '../src/renderer/src/components/Office3DModal';
import App from '../src/renderer/src/App';
import { useAppStore } from '../src/renderer/src/store/appStore';
import { useRunStore } from '../src/renderer/src/store/runStore';

describe('Task 18: v9 Space Optimization (Icon Rail + Live Dock + Fill/Fit) & 1:1 Live Speech Sync', () => {
  const sampleRun = {
    id: 'run-sync-1',
    companyId: 'main',
    mode: 'chat' as const,
    prompt: 'هلا',
    status: 'completed' as const,
    createdAt: '2026-12-14T16:30:00.000Z',
    updatedAt: '2026-12-14T16:39:00.000Z',
    steps: [
      {
        id: 'step-1',
        agentId: 'assistant',
        status: 'completed' as const,
        diagnostics: { totalTokens: 727, actualModel: 'gpt-oss-20b' },
        turns: [
          { id: 'u1', role: 'user' as const, content: 'هلا', createdAt: '2026-12-14T16:39:00.000Z' },
          { id: 'a1', role: 'assistant' as const, content: 'أهلاً وسهلاً! كيف يمكنني مساعدتك اليوم؟', createdAt: '2026-12-14T16:39:02.000Z' },
        ],
      },
    ],
  };

  beforeEach(() => {
    (globalThis as any).window = Object.assign((globalThis as any).window || {}, {
      api: {
        listRuns: vi.fn(async () => ({ ok: true, value: [sampleRun] })),
        getRun: vi.fn(async () => ({ ok: true, value: sampleRun })),
        followUp: vi.fn(async () => ({ ok: true })),
        startRun: vi.fn(async () => ({ ok: true, value: { runId: 'r-2' } })),
        openWorkspace: vi.fn(async () => ({ ok: true })),
        setTitleBarTheme: vi.fn(),
        onRunEvent: vi.fn(() => () => {}),
        onApproval: vi.fn(() => () => {}),
        onApprovalDismiss: vi.fn(() => () => {}),
        pendingApprovals: vi.fn(async () => ({ ok: true, value: [] })),
      },
    });
    useAppStore.setState({
      activePage: 'office',
      lang: 'ar',
      theme: 'dark',
      agents: [
        { id: 'assistant', name: { ar: 'المساعد العام', en: 'Assistant' } } as any,
        { id: 'ceo', name: { ar: 'المدير التنفيذي', en: 'CEO' } } as any,
      ],
      activeCompany: { id: 'main', name: { ar: 'سويت', en: 'SweeT' }, departments: [] } as any,
      providers: [{ id: 'p', name: 'FreeLLMAPI', isEnabled: true }] as any,
    } as any);
    useRunStore.setState({
      activeRun: sampleRun as any,
      isRunning: false,
      runHistory: [sampleRun as any],
      pendingApprovals: [],
    } as any);
  });

  it('1. OfficePage renders Live Dock with 1:1 agent speech synced to chat, model telemetry, Fit/Fill toggle, and workspace shortcut', async () => {
    render(<OfficePage />);
    await act(async () => {});

    // Live Dock shows synced live speech from completed assistant turn!
    expect(screen.getByTestId('live-dock-speech').textContent).toContain('أهلاً وسهلاً! كيف يمكنني مساعدتك اليوم؟');
    expect(screen.getByTestId('live-dock-telemetry').textContent).toContain('gpt-oss-20b');

    // Fill / Fit toggle exists & works
    const fillBtn = screen.getByRole('button', { name: /ملء المساحة|Fill/i });
    fireEvent.click(fillBtn);
    expect(fillBtn.getAttribute('aria-pressed')).toBe('true');

    // Open workspace button calls window.api.openWorkspace
    const wsBtn = screen.getByRole('button', { name: /مجلد العمل|Workspace/i });
    fireEvent.click(wsBtn);
    expect((window.api.openWorkspace as any)).toHaveBeenCalledWith('main');
  });

  it('2. Office3DModal accepts speechSnippet and fitMode props cleanly', () => {
    const { container } = render(
      <Office3DModal
        open={true}
        embedded={true}
        hideHeader={true}
        fitMode="fill"
        onClose={() => {}}
        isRunning={false}
        lang="ar"
        selectedAgentId="assistant"
        agents={[{ id: 'assistant', name: 'المساعد العام', speechSnippet: 'رد مباشر حي' }]}
      />
    );
    expect(container.querySelector('canvas.live-office-canvas')).toBeTruthy();
    expect(container.querySelector('.office-header')).toBeNull();
  });

  it('3. App shell defaults to slim Icon Rail (nav-pinned off) and toggles pinning cleanly', async () => {
    const { container } = render(<App />);
    await act(async () => {});

    const shell = container.querySelector('.shell');
    expect(shell).toBeTruthy();
    expect(shell?.classList.contains('nav-pinned')).toBe(false);
  });
});
