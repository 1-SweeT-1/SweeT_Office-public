// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { useAppStore } from '../src/renderer/src/store/appStore';
import { useRunStore } from '../src/renderer/src/store/runStore';
import OfficePage from '../src/renderer/src/pages/OfficePage';

describe('Task 23 UI: Active Tool Progress Indicator in OfficePage & runStore', () => {
  beforeEach(() => {
    useAppStore.setState({
      agents: [
        { id: 'ceo', name: 'المدير التنفيذي', role: 'lead', roleId: 'ceo', enabled: true, createdAt: '', updatedAt: '' },
      ] as any,
      activeCompany: { id: 'main', name: { ar: 'شركة سويت' }, departments: [] } as any,
      lang: 'ar',
      settings: { skillsDir: 'N:\\team\\SweeT_Office-data\\skills', language: 'ar' } as any,
    });
    useRunStore.setState({
      activeRun: {
        id: 'run-live-tool',
        companyId: 'main',
        mode: 'chat',
        prompt: 'اعمل فيديو',
        status: 'running',
        steps: [
          {
            id: 's1',
            agentId: 'ceo',
            status: 'running',
            turns: [
              { id: 'u1', role: 'user', content: 'اعمل فيديو', createdAt: '2026-12-15T01:00:00Z' },
              { id: 'live', role: 'assistant', content: 'حاضر، خليني أعمل الفيديو.', createdAt: '2026-12-15T01:00:02Z' },
            ],
            createdAt: '2026-12-15T01:00:00Z',
          } as any,
        ],
        createdAt: '2026-12-15T01:00:00Z',
        updatedAt: '2026-12-15T01:00:02Z',
      } as any,
      isRunning: true,
      pendingApprovals: [],
    });
  });

  it('tracks activeTool on running tool events and renders a live working indicator in OfficePage even after initial reply streamed', () => {
    render(<OfficePage />);

    act(() => {
      useRunStore.getState().onRunEvent({
        type: 'tool_start',
        data: { runId: 'run-live-tool', agentId: 'ceo', tool: 'run_skill_script' },
      });
    });

    expect(screen.getByTestId('active-tool-indicator').textContent).toContain('run_skill_script');

    act(() => {
      useRunStore.getState().onRunEvent({
        type: 'tool',
        data: { runId: 'run-live-tool', agentId: 'ceo', tool: 'run_skill_script', ok: true },
      });
    });

    expect(screen.queryByTestId('active-tool-indicator')).toBeNull();
  });
});
