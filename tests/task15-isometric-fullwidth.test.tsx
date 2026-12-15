// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { Office3DModal } from '../src/renderer/src/components/Office3DModal';
import OfficePage from '../src/renderer/src/pages/OfficePage';
import { useAppStore } from '../src/renderer/src/store/appStore';
import { useRunStore } from '../src/renderer/src/store/runStore';
import { readFileSync } from 'fs';
import { join } from 'path';

describe('Task 15: Live Isometric 2D Office, Full-Width Split & Chat Deduplication', () => {
  beforeEach(() => {
    (globalThis as any).window = Object.assign((globalThis as any).window || {}, {
      api: {
        listRuns: vi.fn(async () => ({ ok: true, value: [] })),
        getRun: vi.fn(async () => ({ ok: true, value: null })),
        followUp: vi.fn(async () => ({ ok: true })),
        startRun: vi.fn(async () => ({ ok: true, value: { runId: 'r-1' } })),
      },
    });
    useAppStore.setState({
      activePage: 'office',
      lang: 'ar',
      agents: [
        { id: 'assistant', name: { ar: 'المساعد العام', en: 'General' } } as any,
        { id: 'ceo', name: { ar: 'المدير التنفيذي', en: 'CEO' } } as any,
      ],
      activeCompany: { id: 'main', name: { ar: 'الرئيسية', en: 'Main' }, departments: [] } as any,
      providers: [{ id: 'p', name: 'Mock', isEnabled: true }] as any,
    } as any);
    useRunStore.setState({ activeRun: null, isRunning: false, runHistory: [], pendingApprovals: [] } as any);
  });

  it('1. Office3DModal renders Live Isometric 2D SVG scene without three.js and supports clicking agents', () => {
    const onSelect = vi.fn();
    const { container } = render(
      <Office3DModal
        open={true}
        embedded={true}
        onClose={() => {}}
        isRunning={true}
        lang="ar"
        selectedAgentId="assistant"
        onSelectAgent={onSelect}
        agents={[
          { id: 'assistant', name: 'المساعد العام', active: true },
          { id: 'ceo', name: 'المدير التنفيذي', active: false },
        ]}
      />
    );
    expect(container.querySelector('.isometric-office svg')).toBeTruthy();
    const agentEl = container.querySelector('[data-agent-id="ceo"]') as Element;
    expect(agentEl).toBeTruthy();
    fireEvent.click(agentEl);
    expect(onSelect).toHaveBeenCalledWith('ceo');

    const src = readFileSync(join(process.cwd(), 'src/renderer/src/components/Office3DModal.tsx'), 'utf-8');
    expect(src).not.toContain("from 'three'");
  });

  it('2. OfficePage deduplicates repeated followUp priorTurns across steps and renders split resizer', async () => {
    const runWithFollowUp = {
      id: 'run-dedup-1',
      companyId: 'main',
      mode: 'chat' as const,
      prompt: 'هلا',
      status: 'completed' as const,
      createdAt: '2026-12-14T15:00:00.000Z',
      updatedAt: '2026-12-14T15:02:00.000Z',
      steps: [
        {
          id: 'step-1',
          agentId: 'assistant',
          status: 'completed' as const,
          turns: [
            { id: 't1', role: 'user' as const, content: 'هلا', createdAt: '2026-12-14T15:00:00.000Z' },
            { id: 't2', role: 'assistant' as const, content: 'أهلاً بك يا صديقي', createdAt: '2026-12-14T15:00:05.000Z' },
          ],
          diagnostics: { totalTokens: 50 },
        },
        {
          id: 'step-2',
          agentId: 'assistant',
          status: 'completed' as const,
          turns: [
            { id: 't1-copy', role: 'user' as const, content: 'هلا', createdAt: '2026-12-14T15:00:00.000Z' },
            { id: 't2-copy', role: 'assistant' as const, content: 'أهلاً بك يا صديقي', createdAt: '2026-12-14T15:00:05.000Z' },
            { id: 't3', role: 'user' as const, content: 'ما اسمك؟', createdAt: '2026-12-14T15:01:00.000Z' },
            { id: 't4', role: 'assistant' as const, content: 'أنا المساعد العام', createdAt: '2026-12-14T15:01:05.000Z' },
          ],
          diagnostics: { totalTokens: 120 },
        },
      ],
    };
    useRunStore.setState({ activeRun: runWithFollowUp as any, runHistory: [runWithFollowUp as any] });
    render(<OfficePage />);
    await act(async () => {});

    expect(screen.getAllByText('هلا').length).toBe(1);
    expect(screen.getAllByText('أهلاً بك يا صديقي').length).toBe(1);
    expect(screen.getByText('ما اسمك؟')).toBeTruthy();
    expect(screen.getByText('أنا المساعد العام')).toBeTruthy();
    expect(screen.getByRole('separator')).toBeTruthy();
  });
});
