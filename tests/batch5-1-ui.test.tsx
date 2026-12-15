// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import OfficePage from '../src/renderer/src/pages/OfficePage';
import App from '../src/renderer/src/App';
import { useAppStore } from '../src/renderer/src/store/appStore';
import { useRunStore } from '../src/renderer/src/store/runStore';

describe('Batch 5.1 UI: Run controls, step retry, waiting state, and approval queue', () => {
  beforeEach(() => {
    (window as any).api = {
      refreshSkills: vi.fn().mockResolvedValue({ ok: true, value: [] }),
      checkRuntime: vi.fn().mockResolvedValue({ ok: true, value: { node: 'node', python: 'python', ffmpeg: 'bundled' } }),
      pendingApprovals: vi.fn().mockResolvedValue({ ok: true, value: [] }),
      respondApproval: vi.fn().mockResolvedValue({ ok: true, value: true }),
      onRunEvent: vi.fn().mockReturnValue(() => {}),
      onApproval: vi.fn().mockReturnValue(() => {}),
      onApprovalDismiss: vi.fn().mockReturnValue(() => {}),
      setTitleBarTheme: vi.fn(),
      startRun: vi.fn().mockResolvedValue({ ok: true, value: { runId: 'run-123' } }),
      followUp: vi.fn().mockResolvedValue({ ok: true, value: true }),
      cancelRun: vi.fn().mockResolvedValue({ ok: true, value: true }),
      listRuns: vi.fn().mockResolvedValue({ ok: true, value: [] }),
      getConfig: vi.fn().mockResolvedValue({ ok: true, value: {} }),
    };

    useAppStore.setState({
      lang: 'en',
      theme: 'dark',
      activePage: 'office',
      activeCompany: { id: 'main', name: { ar: 'الرئيسية', en: 'Main' }, departments: [], createdAt: '', updatedAt: '' } as any,
      companies: [{ id: 'main', name: { ar: 'الرئيسية', en: 'Main' }, departments: [], createdAt: '', updatedAt: '' }] as any,
      agents: [
        { id: 'assistant', name: 'General Assistant', localizedName: { ar: 'المساعد العام', en: 'General Assistant' }, roleId: 'assistant', tools: [], createdAt: '', updatedAt: '' },
        { id: 'ceo', name: 'CEO', localizedName: { ar: 'المدير التنفيذي', en: 'CEO' }, roleId: 'ceo', tools: [], createdAt: '', updatedAt: '' },
      ] as any,
      providers: [{ id: 'p1', name: 'FreeLLMAPI', isEnabled: true, defaultModel: 'auto' }] as any,
      settings: { skillsDir: '', disabledSkills: [] } as any,
    });

    useRunStore.setState({
      activeRun: null,
      isRunning: false,
      pendingApprovals: [],
      runHistory: [],
    });
  });

  it('Item 4(a): an approval requested before the renderer subscribes still appears after load', async () => {
    (window as any).api.pendingApprovals.mockResolvedValueOnce({
      ok: true,
      value: [
        {
          id: 'pre-app-1',
          type: 'tool',
          entityId: 'write_file',
          runId: 'run-pre',
          reason: 'Pre-subscription approval request',
          createdAt: new Date().toISOString(),
        },
      ],
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Pre-subscription approval request')).toBeTruthy();
    });
  });

  it('Item 4(b): two approvals queue and show one at a time', async () => {
    (window as any).api.pendingApprovals.mockResolvedValueOnce({
      ok: true,
      value: [
        { id: 'q-1', type: 'tool', entityId: 'write_file', runId: 'run-q', reason: 'First queued approval', createdAt: new Date().toISOString() },
        { id: 'q-2', type: 'tool', entityId: 'kie_upload', runId: 'run-q', reason: 'Second queued approval', createdAt: new Date().toISOString() },
      ],
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('First queued approval')).toBeTruthy();
    });
    expect(screen.queryByText('Second queued approval')).toBeNull();

    // Approve first -> second appears
    const approveBtn = screen.getByRole('button', { name: /approve/i });
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(screen.getByText('Second queued approval')).toBeTruthy();
    });
  });

  it('Item 4(c): in single-agent chat mode the highlighted agent is the one that runs, for first and non-first agent', async () => {
    render(<OfficePage />);

    const textarea = screen.getByRole('textbox');
    const startBtn = screen.getByRole('button', { name: /start run/i });

    // First agent is highlighted by default
    fireEvent.change(textarea, { target: { value: 'Hello first' } });
    fireEvent.click(startBtn);

    await waitFor(() => {
      expect((window as any).api.startRun).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'chat', agentId: 'assistant', prompt: 'Hello first' })
      );
    });

    // Clear running state & select non-first agent (CEO)
    useRunStore.setState({ isRunning: false });
    fireEvent.click(screen.getByTestId('agent-picker-btn'));
    fireEvent.click(screen.getByRole('button', { name: /CEO/i }));
    fireEvent.change(textarea, { target: { value: 'Hello CEO' } });
    fireEvent.click(screen.getByRole('button', { name: /start run/i }));

    await waitFor(() => {
      expect((window as any).api.startRun).toHaveBeenLastCalledWith(
        expect.objectContaining({ mode: 'chat', agentId: 'ceo', prompt: 'Hello CEO' })
      );
    });
  });

  it('Item 2(a)(b)(c) & Item 4(d): Cancel button cancels active run, failed step has per-step Retry, and awaiting step shows "waiting for your approval" (not plain running) with Reopen button', async () => {
    useRunStore.setState({
      isRunning: true,
      pendingApprovals: [
        { id: 'app-step-1', type: 'tool', entityId: 'write_file', runId: 'run-live', stepId: 'step-await', reason: 'Needs write permission', createdAt: new Date().toISOString() },
      ],
      activeRun: {
        id: 'run-live',
        companyId: 'main',
        mode: 'chat',
        prompt: 'Do work',
        status: 'awaiting',
        steps: [
          { id: 'step-await', agentId: 'assistant', status: 'awaiting', turns: [], createdAt: '' },
          { id: 'step-fail', agentId: 'ceo', status: 'failed', turns: [{ id: 't1', role: 'assistant', content: 'Timed out', createdAt: '' }], createdAt: '' },
        ],
        createdAt: '',
        updatedAt: '',
      } as any,
    });

    const openListener = vi.fn();
    window.addEventListener('sweet:open-approval', openListener);

    render(<OfficePage />);

    // 2(c) & 4(d) Awaiting step shows "waiting for your approval" and NOT plain "running"
    expect(screen.getAllByText(/waiting for your approval/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/^running$/i)).toBeNull();

    // Button on the awaiting step reopens approval dialog
    const reopenBtns = screen.getAllByRole('button', { name: /open approval/i });
    expect(reopenBtns.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(reopenBtns[reopenBtns.length - 1]);
    expect(openListener).toHaveBeenCalled();

    // 2(a) Cancel button
    const cancelBtn = screen.getByRole('button', { name: /cancel/i });
    fireEvent.click(cancelBtn);
    expect((window as any).api.cancelRun).toHaveBeenCalledWith('run-live');
    await waitFor(() => {
      expect(useRunStore.getState().activeRun).toBeNull();
    });

    // 2(b) Retry action on the failed step re-runs that step only (when not running)
    useRunStore.setState({
      isRunning: false,
      activeRun: {
        id: 'run-live',
        companyId: 'main',
        mode: 'chat',
        prompt: 'Do work',
        status: 'failed',
        steps: [
          { id: 'step-fail', agentId: 'ceo', status: 'failed', turns: [{ id: 't1', role: 'assistant', content: 'Timed out', createdAt: '' }], createdAt: '' },
        ],
        createdAt: '',
        updatedAt: '',
      } as any,
    });
    const retryStepBtn = await screen.findByRole('button', { name: /retry step/i });
    fireEvent.click(retryStepBtn);
    await waitFor(() => {
      expect((window as any).api.followUp).toHaveBeenCalledWith(
        expect.objectContaining({ runId: 'run-live', retryStepId: 'step-fail' })
      );
    });

    window.removeEventListener('sweet:open-approval', openListener);
  });
});
