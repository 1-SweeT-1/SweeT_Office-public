// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { readFileSync } from 'fs';
import { join } from 'path';
import { useAppStore } from '../src/renderer/src/store/appStore';
import { useRunStore } from '../src/renderer/src/store/runStore';
import OfficePage from '../src/renderer/src/pages/OfficePage';
import SkillsPage from '../src/renderer/src/pages/SkillsPage';

describe('Task 22: Fix Recent-Chats Overlap, Show All 13 Agents, Gate DevTools, and Categorize SkillsPage', () => {
  beforeEach(() => {
    const agents = Array.from({ length: 13 }, (_, i) => ({
      id: i === 10 ? 'video' : i === 11 ? 'blender_3d' : i === 12 ? 'image_creator' : `agent-${i}`,
      name: i === 10 ? 'مهندس الفيديو والمونتاج' : i === 11 ? 'فنان 3D و Blender' : `وكيل ${i}`,
      role: i === 0 ? 'lead' : 'specialist',
      roleId: i === 10 ? 'video' : `agent-${i}`,
      enabled: true,
      createdAt: '',
      updatedAt: ''
    }));
    useAppStore.setState({
      agents: agents as any,
      activeCompany: { id: 'main', name: { ar: 'شركة سويت' }, departments: [] } as any,
      lang: 'ar',
      settings: { skillsDir: 'N:\\team\\SweeT_Office-data\\skills', language: 'ar' } as any
    });
    useRunStore.setState({
      activeRun: null,
      isRunning: false,
      runHistory: [
        {
          id: 'r-long-1',
          companyId: 'main',
          mode: 'chat',
          prompt: 'احنا بنبني مشروع SweeT Office عشان يشغل 221 مهارة بذكاء ويكون منظم بالكامل',
          status: 'completed',
          steps: [{ id: 's1', agentId: 'agent-0', status: 'completed', turns: [] }],
          createdAt: '',
          updatedAt: ''
        } as any
      ]
    });
  });

  it('OfficePage exposes all 13 agents (beyond 10) and renders recent chat cards as single-line ellipsis rows instead of fixed-height .chip', async () => {
    render(React.createElement(OfficePage));
    await act(async () => {});

    // 11th & 12th specialist agents must be selectable
    fireEvent.click(screen.getByTestId('agent-picker-btn'));
    expect(screen.getAllByText('مهندس الفيديو والمونتاج').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('فنان 3D و Blender').length).toBeGreaterThanOrEqual(1);

    // Recent chat item must use row ellipsis instead of .chip
    const recentBtn = screen.getByTestId('recent-chat-item-r-long-1');
    expect(recentBtn.className).not.toContain('chip');
    expect(recentBtn.innerHTML).toContain('text-overflow: ellipsis');
  });

  it('SkillsPage provides clean domain category filter buttons and filters skills accurately', async () => {
    (window as any).api = {
      refreshSkills: async () => ({
        ok: true,
        value: [
          { name: 'ffmpeg-skill', description: 'Video editing and ffmpeg exports' },
          { name: 'impeccable', description: 'UI anti-slop polish' },
          { name: 'brainstorming', description: 'Planning and specs' },
          { name: 'blender-director', description: '3D camera and scene staging' }
        ]
      }),
      checkRuntime: async () => ({ ok: true, value: { node: 'node.exe', python: 'python.exe' } })
    };

    render(React.createElement(SkillsPage));
    await act(async () => {});

    const videoCat = screen.getByRole('button', { name: /الفيديو والمونتاج|Video/i });
    expect(videoCat).toBeTruthy();

    fireEvent.click(videoCat);
    expect(screen.getByText('ffmpeg-skill')).toBeTruthy();
    expect(screen.queryByText('impeccable')).toBeNull();
  });

  it('gates auto-opening DevTools in src/main/index.ts behind SWEET_DEVTOOLS === "1"', () => {
    const mainSrc = readFileSync(join(__dirname, '..', 'src', 'main', 'index.ts'), 'utf8');
    expect(mainSrc).not.toContain("if (isDev) {\n      mainWindow.webContents.openDevTools();\n    }");
    expect(mainSrc).toContain('SWEET_DEVTOOLS');
  });
});
