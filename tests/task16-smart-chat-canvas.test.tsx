// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { Office3DModal } from '../src/renderer/src/components/Office3DModal';
import OfficePage from '../src/renderer/src/pages/OfficePage';
import { useAppStore } from '../src/renderer/src/store/appStore';
import { useRunStore } from '../src/renderer/src/store/runStore';

describe('Task 16: Smart Agent Threading & 60fps Canvas Office', () => {
  const assistantRun = {
    id: 'run-assist-1',
    companyId: 'main',
    mode: 'chat' as const,
    prompt: 'مساعدة عامة',
    status: 'completed' as const,
    createdAt: '2026-12-14T14:00:00.000Z',
    updatedAt: '2026-12-14T14:01:00.000Z',
    steps: [
      {
        id: 's1',
        agentId: 'assistant',
        status: 'completed' as const,
        turns: [{ id: 't1', role: 'assistant' as const, content: 'رد المساعد العام', createdAt: '2026-12-14T14:01:00.000Z' }],
      },
    ],
  };

  const ceoRun = {
    id: 'run-ceo-1',
    companyId: 'main',
    mode: 'chat' as const,
    prompt: 'خطة الشركة',
    status: 'completed' as const,
    createdAt: '2026-12-14T15:00:00.000Z',
    updatedAt: '2026-12-14T15:01:00.000Z',
    steps: [
      {
        id: 's2',
        agentId: 'ceo',
        status: 'completed' as const,
        turns: [{ id: 't2', role: 'assistant' as const, content: 'رد المدير التنفيذي الحصري', createdAt: '2026-12-14T15:01:00.000Z' }],
      },
    ],
  };

  beforeEach(() => {
    (globalThis as any).window = Object.assign((globalThis as any).window || {}, {
      api: {
        listRuns: vi.fn(async () => ({ ok: true, value: [ceoRun, assistantRun] })),
        getRun: vi.fn(async () => ({ ok: true, value: null })),
        followUp: vi.fn(async () => ({ ok: true })),
        startRun: vi.fn(async () => ({ ok: true, value: { runId: 'r-new' } })),
      },
    });
    useAppStore.setState({
      activePage: 'office',
      lang: 'ar',
      agents: [
        { id: 'assistant', name: { ar: 'المساعد العام', en: 'General' } } as any,
        { id: 'ceo', name: { ar: 'المدير التنفيذي', en: 'CEO' } } as any,
        { id: 'analyst', name: { ar: 'المحلل', en: 'Analyst' } } as any,
      ],
      activeCompany: { id: 'main', name: { ar: 'الرئيسية', en: 'Main' }, departments: [] } as any,
      providers: [{ id: 'p', name: 'Mock', isEnabled: true }] as any,
    } as any);
    useRunStore.setState({
      activeRun: assistantRun as any,
      isRunning: false,
      runHistory: [ceoRun as any, assistantRun as any],
      pendingApprovals: [],
    } as any);
  });

  it('1. Office3DModal renders 60fps HTML5 canvas.live-office-canvas with live telemetry', () => {
    const { container } = render(
      <Office3DModal
        open={true}
        embedded={true}
        onClose={() => {}}
        isRunning={true}
        lang="ar"
        mode="company"
        activePrompt="بناء خطة إطلاق"
        totalTokens={450}
        agents={[
          { id: 'assistant', name: 'المساعد العام', active: true },
          { id: 'ceo', name: 'المدير التنفيذي', active: false },
        ]}
      />
    );
    expect(container.querySelector('canvas.live-office-canvas')).toBeTruthy();
    expect(container.querySelector('[data-agent-id="ceo"]')).toBeTruthy();
  });

  it('2. Clicking an agent in OfficePage loads their latest conversation (or fresh chat if none)', async () => {
    render(<OfficePage />);
    await act(async () => {});

    expect(screen.getByText('رد المساعد العام')).toBeTruthy();

    // Click CEO -> automatically switches to CEO's latest conversation
    fireEvent.click(screen.getByTestId('agent-picker-btn'));
    fireEvent.click(screen.getByRole('button', { name: /المدير التنفيذي/ }));
    expect(useRunStore.getState().activeRun?.id).toBe('run-ceo-1');
    expect(screen.getByText('رد المدير التنفيذي الحصري')).toBeTruthy();

    // Click Analyst (no prior runs) -> clears activeRun to start fresh with Analyst
    fireEvent.click(screen.getByTestId('agent-picker-btn'));
    fireEvent.click(screen.getByRole('button', { name: /المحلل/ }));
    expect(useRunStore.getState().activeRun).toBeNull();
  });

  it('3. OfficePage has compact chat column (splitPct >= 60 for scene) and smart Conversations popover', async () => {
    const { container } = render(<OfficePage />);
    await act(async () => {});

    const grid = container.querySelector('.hq-content') as HTMLElement;
    expect(grid.style.gridTemplateColumns).toContain('clamp(290px, 32%, 440px)');

    const convBtn = screen.getByRole('button', { name: /المحادثات|Recent Runs|المهام الأخيرة/i });
    fireEvent.click(convBtn);
    expect(screen.getByPlaceholderText(/ابحث في محادثات/i)).toBeTruthy();
  });
});
