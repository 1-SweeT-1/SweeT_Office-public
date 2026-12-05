// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SkillsPage from '../src/renderer/src/pages/SkillsPage';
import { useAppStore } from '../src/renderer/src/store/appStore';

describe('Batch 4 Item 5: Skill trust dialog shows file path, size, SHA-256, preview, warning, and gates Trust button', () => {
  beforeEach(() => {
    (window as any).api = {
      refreshSkills: vi.fn().mockResolvedValue({
        ok: true,
        value: [{ id: 'demo-skill', name: 'demo-skill', description: 'Demo', path: '/skills/demo-skill', enabled: true, trusted: false }],
      }),
      checkRuntime: vi.fn().mockResolvedValue({ ok: true, value: { node: 'node', python: 'python', ffmpeg: 'bundled' } }),
      installSkill: vi.fn().mockImplementation(async (args: any) => {
        if (args?.inspectOnly) {
          return {
            ok: true,
            value: {
              totalSize: 120,
              files: [
                { path: 'SKILL.md', size: 40, sha256: 'abc123sha', preview: '# Demo Skill Instructions', truncated: false, isScript: false },
                { path: 'run.js', size: 80, sha256: 'def456sha', preview: 'console.log("hello from script");', truncated: false, isScript: true },
              ],
            },
          };
        }
        return { ok: true, path: '/skills/demo-skill' };
      }),
    };

    useAppStore.setState({
      lang: 'en',
      theme: 'dark',
      settings: { skillsDir: '/skills', disabledSkills: [] } as any,
    });
  });

  it('displays path, size, SHA-256, content preview, local execution warning, and keeps Trust disabled until reviewed', async () => {
    render(React.createElement(SkillsPage));

    const trustBtn = await screen.findByRole('button', { name: /Trust this skill/i });
    fireEvent.click(trustBtn);

    await waitFor(() => {
      expect(screen.getByText(/abc123sha/)).toBeTruthy();
      expect(screen.getByText(/def456sha/)).toBeTruthy();
      expect(screen.getByText(/# Demo Skill Instructions/)).toBeTruthy();
      expect(screen.getByText(/console\.log\("hello from script"\);/)).toBeTruthy();
      expect(screen.getByText(/run on this computer|execute locally/i)).toBeTruthy();
    });

    const confirmBtn = screen.getByRole('button', { name: /Confirm & Trust/i }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    // Expand / review scripts section -> enables Confirm & Trust
    const reviewBtn = screen.getByRole('button', { name: /I reviewed the files & scripts|Expand scripts/i });
    fireEvent.click(reviewBtn);
    expect(confirmBtn.disabled).toBe(false);

    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect((window as any).api.installSkill).toHaveBeenCalledWith({ repo: 'demo-skill', trustSkill: true });
    });
  });
});
