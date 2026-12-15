// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import * as net from '../src/main/tools/net';
import * as store from '../src/main/store';
import { starwireFetch, searchRepos, inspectRepo } from '../src/main/starwire';
import Sidebar from '../src/renderer/src/components/Sidebar';
import SkillsPage from '../src/renderer/src/pages/SkillsPage';
import RunsPage from '../src/renderer/src/pages/RunsPage';
import ModelsPage from '../src/renderer/src/pages/ModelsPage';
import SettingsPage from '../src/renderer/src/pages/SettingsPage';
import OfficePage from '../src/renderer/src/pages/OfficePage';
import { useAppStore } from '../src/renderer/src/store/appStore';
import { useRunStore } from '../src/renderer/src/store/runStore';

describe('Task 14: Major UI & Starwire upgrades', () => {
  let tempDataDir: string | null = null;

  beforeEach(() => {
    (globalThis as any).window = Object.assign((globalThis as any).window || {}, {
      api: {
        listRuns: vi.fn(async () => ({ ok: true, value: [] })),
        getRun: vi.fn(async () => ({ ok: true, value: null })),
        listDeliverables: vi.fn(async () => ({ ok: true, value: [] })),
        refreshSkills: vi.fn(async () => ({ ok: true, value: [] })),
        checkRuntime: vi.fn(async () => ({ ok: true, value: {} })),
        searchRepos: vi.fn(async () => ({ ok: true, value: [] })),
        followUp: vi.fn(async () => ({ ok: true })),
        startRun: vi.fn(async () => ({ ok: true, value: { runId: 'r-new' } })),
        updateSettings: vi.fn(async () => ({ ok: true })),
      },
    });
    useAppStore.setState({
      activePage: 'office',
      lang: 'ar',
      providers: [],
      agents: [{ id: 'assistant', name: { ar: 'المساعد العام', en: 'General' }, departmentId: 'general' } as any],
      activeCompany: { id: 'main', name: { ar: 'الرئيسية', en: 'Main' }, departments: [] } as any,
      companies: [{ id: 'main', name: { ar: 'الرئيسية', en: 'Main' }, departments: [] } as any],
      settings: { language: 'ar', theme: 'dark', modelPolicy: 'smart' } as any,
      skills: [],
    } as any);
    useRunStore.setState({
      activeRun: null,
      isRunning: false,
      runHistory: [],
      pendingApprovals: [],
    } as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (tempDataDir) {
      rmSync(tempDataDir, { recursive: true, force: true });
      tempDataDir = null;
    }
  });

  it('1. starwireFetch parses top-level array repos.json and ignores empty cached starwire.json', async () => {
    tempDataDir = mkdtempSync(join(tmpdir(), 'sweet-starwire-'));
    writeFileSync(join(tempDataDir, 'starwire.json'), JSON.stringify({ repos: [], categories: {} }), 'utf-8');
    vi.spyOn(store, 'getDataDir').mockReturnValue(tempDataDir);

    const sampleArray = [
      { repo: 'vercel-labs/agent-skills', category: 'Agent skills and MCP', line: 'Agent skills catalog', stars: 1200, topics: ['skills'] },
      { repo: 'acme/small-tool', category: 'Developer tools', line: 'Helper CLI', stars: 50, topics: ['cli'] },
    ];
    vi.spyOn(net, 'safeFetch').mockResolvedValue(
      new Response(JSON.stringify(sampleArray), { status: 200, headers: { 'content-type': 'application/json' } }) as any
    );

    const raw = await starwireFetch('https://raw.githubusercontent.com/boffti/starwire/main/data/repos.json', 300000);
    const parsed = JSON.parse(raw);
    expect(parsed.repos.length).toBe(2);
    expect(parsed.repos[0].repo).toBe('vercel-labs/agent-skills');
    expect(parsed.repos[0].stars).toBe(1200);

    const found = await searchRepos({ q: 'skills', limit: 10 });
    expect(found.length).toBeGreaterThanOrEqual(1);
    expect(found[0].repo).toBe('vercel-labs/agent-skills');
  });

  it('2. SkillsPage removes duplicate browser tab and Sidebar fixes مكتب العمل label', async () => {
    render(<Sidebar />);
    expect(screen.getByText('مكتب العمل')).toBeTruthy();

    render(<SkillsPage />);
    await act(async () => {});
    const tabs = Array.from(document.querySelectorAll('.tabs button')).map((b) => b.textContent || '');
    expect(tabs.some((txt) => txt.includes('المتصفح') || txt.toLowerCase().includes('browser'))).toBe(false);
  });

  it('3. RunsPage shows token usage and lets user open a run in OfficePage to continue chat', async () => {
    const sampleRun = {
      id: 'run-chat-123',
      companyId: 'main',
      mode: 'chat' as const,
      prompt: 'اشرحلي الكود',
      status: 'completed' as const,
      createdAt: '2026-12-14T14:00:00.000Z',
      updatedAt: '2026-12-14T14:01:00.000Z',
      steps: [
        {
          id: 'step-1',
          agentId: 'assistant',
          status: 'completed' as const,
          turns: [
            { id: 't1', role: 'user' as const, content: 'اشرحلي الكود', createdAt: '2026-12-14T14:00:00.000Z' },
            { id: 't2', role: 'assistant' as const, content: 'ده شرح مختصر', createdAt: '2026-12-14T14:01:00.000Z' },
          ],
          diagnostics: { inputTokens: 120, outputTokens: 80, totalTokens: 200 },
        },
      ],
    };
    useRunStore.setState({ runHistory: [sampleRun as any] });
    render(<RunsPage />);
    await act(async () => {});

    expect(screen.getAllByText(/200/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText('اشرحلي الكود'));
    await act(async () => {});

    const continueBtn = screen.getByRole('button', { name: /استكمال في المكتب|متابعة المحادثة|Continue in Office/i });
    fireEvent.click(continueBtn);

    expect(useAppStore.getState().activePage).toBe('office');
    expect(useRunStore.getState().activeRun?.id).toBe('run-chat-123');
  });

  it('4. ModelsPage collapses optional tool keys section by default', () => {
    render(<ModelsPage />);
    expect(screen.queryByPlaceholderText('API Key')).toBeNull();
    const toggleBtn = screen.getByRole('button', { name: /مفاتيح الأدوات والبحث|Tool & Search Keys/i });
    fireEvent.click(toggleBtn);
    expect(screen.getAllByPlaceholderText('API Key').length).toBeGreaterThan(0);
  });

  it('5. SettingsPage groups settings into clean tabs', () => {
    render(<SettingsPage />);
    const tabBtns = Array.from(document.querySelectorAll('.tabs button'));
    expect(tabBtns.length).toBeGreaterThanOrEqual(4);
  });

  it('6. OfficePage shows tokens/date on activeRun and supports followUp & starting a new chat', async () => {
    const activeRun = {
      id: 'run-live-1',
      companyId: 'main',
      mode: 'chat' as const,
      prompt: 'مرحبا',
      status: 'completed' as const,
      createdAt: '2026-12-14T14:00:00.000Z',
      updatedAt: '2026-12-14T14:01:00.000Z',
      steps: [
        {
          id: 'step-1',
          agentId: 'assistant',
          status: 'completed' as const,
          completedAt: '2026-12-14T14:01:00.000Z',
          turns: [{ id: 't1', role: 'assistant' as const, content: 'أهلاً بك', createdAt: '2026-12-14T14:01:00.000Z' }],
          diagnostics: { totalTokens: 345, actualModel: 'gpt-test' },
        },
      ],
    };
    useRunStore.setState({ activeRun: activeRun as any, runHistory: [activeRun as any] });
    render(<OfficePage />);
    await act(async () => {});

    expect(screen.getByText(/345 tok/)).toBeTruthy();
    expect(screen.getAllByText('gpt-test').length).toBeGreaterThan(0);

    const textarea = screen.getByPlaceholderText('اكتب رسالتك هنا...');
    fireEvent.change(textarea, { target: { value: 'كمل من هنا' } });
    fireEvent.click(screen.getByRole('button', { name: /بدء التنفيذ/ }));
    await act(async () => {});
    expect((window.api.followUp as any)).toHaveBeenCalledWith('run-live-1', 'كمل من هنا');

    const newChatBtn = screen.getByRole('button', { name: /محادثة جديدة/ });
    fireEvent.click(newChatBtn);
    expect(useRunStore.getState().activeRun).toBeNull();
  });

  it('7. searchRepos falls back to live GitHub search and inspectRepo returns SKILL.md preview', async () => {
    tempDataDir = mkdtempSync(join(tmpdir(), 'sweet-gh-fallback-'));
    writeFileSync(
      join(tempDataDir, 'starwire.json'),
      JSON.stringify({ repos: [{ repo: 'acme/unrelated', line: 'other', stars: 5 }], categories: {} }),
      'utf-8'
    );
    vi.spyOn(store, 'getDataDir').mockReturnValue(tempDataDir);

    vi.spyOn(net, 'safeFetch').mockImplementation(async (url: any) => {
      const u = String(url);
      if (u.includes('api.github.com/search/repositories')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                full_name: 'vercel-labs/find-skills',
                name: 'find-skills',
                description: 'Discover agent skills',
                html_url: 'https://github.com/vercel-labs/find-skills',
                stargazers_count: 999,
                forks_count: 10,
                topics: ['skills'],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        ) as any;
      }
      if (u === 'https://api.github.com/repos/vercel-labs/find-skills') {
        return new Response(
          JSON.stringify({ name: 'find-skills', stargazers_count: 999, forks_count: 10 }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        ) as any;
      }
      if (u === 'https://api.github.com/repos/vercel-labs/find-skills/contents') {
        return new Response(
          JSON.stringify([
            { name: 'SKILL.md', path: 'SKILL.md', type: 'file', size: 120, download_url: 'https://raw.githubusercontent.com/vercel-labs/find-skills/main/SKILL.md' },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        ) as any;
      }
      if (u.endsWith('/SKILL.md')) {
        return new Response('# Find Skills\nSample skill preview', { status: 200 }) as any;
      }
      return new Response('{}', { status: 404 }) as any;
    });

    const repos = await searchRepos({ q: 'find-skills', limit: 10 });
    expect(repos.some((r) => r.repo === 'vercel-labs/find-skills')).toBe(true);

    const inspected = await inspectRepo('vercel-labs/find-skills');
    expect(inspected.skillPreview).toContain('# Find Skills');
    expect(inspected.files?.[0]?.path).toBe('SKILL.md');
  });
});
