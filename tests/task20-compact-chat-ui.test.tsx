// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, act } from '@testing-library/react';
import { useRunStore } from '../src/renderer/src/store/runStore';
import { useAppStore } from '../src/renderer/src/store/appStore';
import OfficePage from '../src/renderer/src/pages/OfficePage';

vi.mock('../src/renderer/src/components/Office3DModal', () => ({
  Office3DModal: () => React.createElement('div', { 'data-testid': 'office-3d-mock' }, 'OfficeMock')
}));

describe('Task 20 UI: runStore turn preservation and compact OfficePage chat layout', () => {
  it('runStore preserves user turns during delta/step_complete and OfficePage uses compact chat width (splitPct >= 78)', async () => {
    useRunStore.setState({
      activeRun: {
        id: 'r-ui-1',
        companyId: 'main',
        mode: 'chat',
        prompt: 'هلا',
        status: 'running',
        steps: [{ id: 'st-1', agentId: 'ceo', status: 'running', turns: [{ id: 'u1', role: 'user', content: 'رسالة المستخدم', createdAt: '' }], createdAt: '' }],
        createdAt: '',
        updatedAt: ''
      } as any,
      isRunning: true
    });

    useRunStore.getState().onRunEvent({
      type: 'delta',
      data: { runId: 'r-ui-1', agentId: 'ceo', text: 'رد حي' }
    });
    const afterDeltaTurns = useRunStore.getState().activeRun!.steps[0].turns;
    expect(afterDeltaTurns.some((t) => t.role === 'user' && t.content === 'رسالة المستخدم')).toBe(true);
    expect(afterDeltaTurns.some((t) => t.role === 'assistant' && t.content === 'رد حي')).toBe(true);

    useRunStore.getState().onRunEvent({
      type: 'step_complete',
      data: { runId: 'r-ui-1', stepId: 'st-1', agentId: 'ceo', output: 'الرد النهائي' }
    });
    const afterCompleteTurns = useRunStore.getState().activeRun!.steps[0].turns;
    expect(afterCompleteTurns.some((t) => t.role === 'user' && t.content === 'رسالة المستخدم')).toBe(true);

    useAppStore.setState({
      agents: [{ id: 'ceo', name: 'المدير التنفيذي', role: 'lead', roleId: 'ceo', enabled: true, createdAt: '', updatedAt: '' }] as any,
      activeCompany: { id: 'main', name: { ar: 'شركة' }, departments: [] } as any,
      lang: 'ar'
    });
    const { container } = render(React.createElement(OfficePage));
    await act(async () => {});
    const grid = container.querySelector('.hq-content') as HTMLElement;
    expect(grid.style.gridTemplateColumns).toContain('clamp(290px, 32%, 440px)');
    expect(screen.getByRole('button', { name: /طي الشات|توسيع المكتب/i })).toBeTruthy();
  });
});
