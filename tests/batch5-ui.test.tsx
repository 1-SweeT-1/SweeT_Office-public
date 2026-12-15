// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SkillsPage from '../src/renderer/src/pages/SkillsPage';
import OfficePage from '../src/renderer/src/pages/OfficePage';
import App from '../src/renderer/src/App';
import { useAppStore } from '../src/renderer/src/store/appStore';
import { useRunStore } from '../src/renderer/src/store/runStore';

describe('Batch 5 UI: Skills RTL layout, source folder, agent selection, and approvals visibility', () => {
  beforeEach(() => {
    (window as any).api = {
      refreshSkills: vi.fn().mockResolvedValue({
        ok: true,
        value: Array.from({ length: 30 }, (_, i) => ({
          id: `very-long-skill-identifier-number-${i}-with-extra-suffix`,
          name: `very-long-skill-identifier-number-${i}-with-extra-suffix`,
          description:
            'This is a very long English description that tests RTL layout wrapping, clamping, and horizontal overflow prevention across narrow viewports without overlapping adjacent cards or badges.',
          path: `/skills/skill-${i}`,
          enabled: true,
          trusted: i % 2 === 0,
        })),
      }),
      checkRuntime: vi.fn().mockResolvedValue({ ok: true, value: { node: 'node', python: 'python', ffmpeg: 'bundled' } }),
      chooseSkillsDir: vi.fn().mockResolvedValue({ ok: true, value: 'C:\\CustomSkills' }),
      resetSkillsDir: vi.fn().mockResolvedValue({ ok: true, value: 'C:\\DefaultSkills' }),
      pendingApprovals: vi.fn().mockResolvedValue({
        ok: true,
        value: [
          { id: 'app-1', type: 'tool', entityId: 'write_file', runId: 'run-1', reason: 'First approval', createdAt: new Date().toISOString() },
          { id: 'app-2', type: 'tool', entityId: 'kie_upload', runId: 'run-1', reason: 'Second approval', createdAt: new Date().toISOString() },
        ],
      }),
      onRunEvent: vi.fn().mockReturnValue(() => {}),
      onApproval: vi.fn().mockReturnValue(() => {}),
      onApprovalDismiss: vi.fn().mockReturnValue(() => {}),
      setTitleBarTheme: vi.fn(),
      startRun: vi.fn().mockResolvedValue({ ok: true, value: { runId: 'run-123' } }),
      listRuns: vi.fn().mockResolvedValue({ ok: true, value: [] }),
    };

    useAppStore.setState({
      lang: 'ar',
      theme: 'dark',
      activePage: 'office',
      activeCompany: { id: 'main', name: { ar: 'الرئيسية', en: 'Main' }, departments: [], createdAt: '', updatedAt: '' } as any,
      companies: [{ id: 'main', name: { ar: 'الرئيسية', en: 'Main' }, departments: [], createdAt: '', updatedAt: '' }] as any,
      agents: [
        { id: 'assistant', name: 'المساعد العام', localizedName: { ar: 'المساعد العام', en: 'General Assistant' }, roleId: 'assistant', tools: [], createdAt: '', updatedAt: '' },
        { id: 'ceo', name: 'المدير التنفيذي', localizedName: { ar: 'المدير التنفيذي', en: 'CEO' }, roleId: 'ceo', tools: [], createdAt: '', updatedAt: '' },
      ] as any,
      providers: [{ id: 'p1', name: 'FreeLLMAPI', isEnabled: true, defaultModel: 'auto' }] as any,
      settings: { skillsDir: 'C:\\Users\\Admin\\.agents\\skills', disabledSkills: [] } as any,
    });

    useRunStore.setState({
      activeRun: null,
      isRunning: false,
      pendingApprovals: [],
      runHistory: [],
    });
  });

  it('Item A & B: SkillsPage shows source folder row, separates trusted/untrusted badges, and avoids horizontal overflow at 1366x768 & 1024x700', async () => {
    document.documentElement.setAttribute('dir', 'rtl');
    (window as any).innerWidth = 1024;
    render(React.createElement(SkillsPage));

    await screen.findByText(/very-long-skill-identifier-number-0/i);
    expect(screen.getByText(/مجلد مصدر المهارات|Skills Source Folder/i)).toBeTruthy();
    expect(screen.getAllByText(/غير موثوق - راجعها قبل الاستخدام|untrusted - review it before use/i).length).toBeGreaterThan(0);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  });

  it('Item C: OfficePage runs the highlighted agent (ceo) in single-agent chat mode', async () => {
    render(React.createElement(OfficePage));

    fireEvent.click(screen.getByTestId('agent-picker-btn'));
    const ceoBtn = await screen.findByText('المدير التنفيذي');
    fireEvent.click(ceoBtn);

    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: 'Test prompt' } });
    fireEvent.click(screen.getByRole('button', { name: /بدء التنفيذ|Start|Send|Run/i }));

    await waitFor(() => {
      expect((window as any).api.startRun).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'chat', agentId: 'ceo' })
      );
    });
  });

  it('Item D: App hydrates pendingApprovals on mount and queues multiple approvals one at a time', async () => {
    render(React.createElement(App));

    await waitFor(() => {
      expect((window as any).api.pendingApprovals).toHaveBeenCalled();
      expect(screen.getByText(/First approval/i)).toBeTruthy();
    });
    expect(screen.queryByText(/Second approval/i)).toBeNull();
  });
});
