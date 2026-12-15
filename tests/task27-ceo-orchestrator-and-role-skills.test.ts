import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  buildToolDefinitions,
  filterSkillsForRole,
  selectRelevantSkills,
  startRun,
} from '../src/main/engine';
import { getStarterData, loadConfig, saveConfig } from '../src/main/config';
import { getRun } from '../src/main/runs';
import { useRunStore } from '../src/renderer/src/store/runStore';

const CATALOG_25 = [
  'goharyai-core',
  'goharyai-motion',
  'goharyai-clips',
  'goharyai-3d',
  'goharyai-clone',
  'goharyai-covers',
  'goharyai-hook-ads',
  'goharyai-post',
  'goharyai-reel',
  'goharyai-stock',
  'goharyai-whiteboard',
  'ffmpeg-skill',
  'hyperframes',
  'kie-media',
  'impeccable',
  'craft',
  'mobile-app-ui-design',
  'ui-styling',
  'banner-design',
  'slides',
  'verification-before-completion',
  'playwright-best-practices',
  'agent-browser',
  'last30days',
  'doc-coauthoring',
].map((name) => ({ name, description: `${name} skill` }));

describe('Task 27: Orchestrator-only CEO, Role-Scoped Skills & Chat Delegation Visibility', () => {
  const tempDirs: string[] = [];
  let server: Server | null = null;
  let baseUrl = '';
  let prevDataDir: string | undefined;
  let capturedRequests: Array<{ body: any }> = [];
  let responder: (reqBody: any, callIndex: number) => { text?: string; toolCalls?: any[] } = () => ({ text: 'OK' });

  beforeEach(async () => {
    prevDataDir = process.env.SWEET_DATA_DIR;
    capturedRequests = [];
    let callIdx = 0;
    server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const body = raw ? JSON.parse(raw) : {};
        capturedRequests.push({ body });
        const reply = responder(body, callIdx++);

        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        if (reply.toolCalls && reply.toolCalls.length > 0) {
          for (let i = 0; i < reply.toolCalls.length; i++) {
            const tc = reply.toolCalls[i];
            res.write(
              `data: ${JSON.stringify({
                model: body.model || 'mock-model',
                choices: [
                  {
                    delta: {
                      tool_calls: [
                        {
                          index: i,
                          id: tc.id || `call_${i}`,
                          type: 'function',
                          function: { name: tc.name, arguments: JSON.stringify(tc.args || {}) },
                        },
                      ],
                    },
                  },
                ],
                usage: { prompt_tokens: 45, completion_tokens: 20 },
              })}\n\n`
            );
          }
        } else {
          res.write(
            `data: ${JSON.stringify({
              model: body.model || 'mock-model',
              choices: [{ delta: { content: reply.text ?? 'OK' } }],
              usage: { prompt_tokens: 45, completion_tokens: 20 },
            })}\n\n`
          );
        }
        res.write('data: [DONE]\n\n');
        res.end();
      });
    });

    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => {
        const addr = server!.address() as any;
        baseUrl = `http://127.0.0.1:${addr.port}/v1`;
        resolve();
      });
    });
  });

  afterEach(async () => {
    if (prevDataDir === undefined) delete process.env.SWEET_DATA_DIR;
    else process.env.SWEET_DATA_DIR = prevDataDir;
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    for (const d of tempDirs) {
      rmSync(d, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it('restricts CEO strictly to orchestrator tools (no direct write/script/command/media tools) even across legacy config', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sweet-ceo-tools-'));
    tempDirs.push(root);
    process.env.SWEET_DATA_DIR = root;

    const starter = getStarterData();
    const ceo = starter.agents.find((a) => a.id === 'ceo')!;
    const ceoToolNames = Object.keys(buildToolDefinitions(ceo, { settings: {} })).sort();
    expect(ceoToolNames).toEqual(['delegate_task', 'list_files', 'read_file', 'read_skill']);

    // Even if a legacy config gave ceo write_file/run_skill_script/run_command, engine + loadConfig strip them
    const pollutedDefs = buildToolDefinitions(
      { id: 'ceo', role: 'lead', tools: ['write_file', 'run_skill_script', 'run_command', 'kie_generate', 'read_file'] },
      { settings: {} }
    );
    expect(Object.keys(pollutedDefs).sort()).toEqual(['delegate_task', 'read_file']);

    const legacyCfg = {
      ...starter,
      agents: starter.agents.map((a) =>
        a.id === 'ceo' ? { ...a, tools: ['write_file', 'run_skill_script', 'kie_generate', 'read_file'] } : a
      ),
    };
    await saveConfig(legacyCfg as any);
    const migrated = await loadConfig();
    const migratedCeo = migrated.agents.find((a) => a.id === 'ceo')!;
    expect(migratedCeo.tools).toEqual(['delegate_task', 'list_files', 'read_file', 'read_skill']);
  });

  it('scopes active 25 skills cleanly per specialist role', () => {
    const videoSkills = filterSkillsForRole(CATALOG_25, { id: 'video', roleId: 'video' }).map((s) => s.name);
    expect(videoSkills).toContain('hyperframes');
    expect(videoSkills).toContain('goharyai-core');
    expect(videoSkills).toContain('ffmpeg-skill');
    expect(videoSkills).not.toContain('impeccable');
    expect(videoSkills).not.toContain('playwright-best-practices');

    const designerSkills = selectRelevantSkills(CATALOG_25, { id: 'designer', roleId: 'designer' }, 'design UI').map((s) => s.name);
    expect(designerSkills).toContain('impeccable');
    expect(designerSkills).toContain('ui-styling');
    expect(designerSkills).not.toContain('hyperframes');
    expect(designerSkills).not.toContain('ffmpeg-skill');

    const engineerSkills = selectRelevantSkills(CATALOG_25, { id: 'engineer', roleId: 'engineer' }, 'fix bug').map((s) => s.name);
    expect(engineerSkills).toContain('verification-before-completion');
    expect(engineerSkills).toContain('playwright-best-practices');
    expect(engineerSkills).not.toContain('goharyai-core');
    expect(engineerSkills).not.toContain('hyperframes');

    const researchSkills = selectRelevantSkills(CATALOG_25, { id: 'researcher', roleId: 'researcher' }, 'research').map((s) => s.name);
    expect(researchSkills).toContain('last30days');
    expect(researchSkills).toContain('doc-coauthoring');
    expect(researchSkills).not.toContain('goharyai-core');
    expect(researchSkills).not.toContain('impeccable');
  });

  it('CEO receives only orchestrator tools, delegates video creation to specialist, and persists clear specialist + wrap-up steps', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sweet-ceo-delegate-'));
    tempDirs.push(root);
    process.env.SWEET_DATA_DIR = root;
    const ws = join(root, 'workspace');
    mkdirSync(ws, { recursive: true });

    const starter = getStarterData();
    const state = {
      ...starter,
      agents: [
        ...starter.agents,
        {
          id: 'video',
          companyId: 'main',
          name: 'مهندس الفيديو',
          localizedName: { ar: 'مهندس الفيديو', en: 'Video Producer' },
          departmentId: 'design',
          role: 'specialist',
          roleId: 'video',
          systemPrompt: 'You produce videos.',
          tools: ['list_files', 'read_file', 'write_file', 'read_skill', 'run_skill_script'],
          enabled: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      providers: [
        {
          id: 'mock-prov',
          name: 'Mock',
          kind: 'openai_compat',
          baseUrl,
          apiKey: 'test-key',
          defaultModel: 'mock-model',
          isEnabled: true,
        },
      ],
      settings: {
        ...starter.settings,
        language: 'ar',
        autoApproveWrites: true,
        workspaceDir: ws,
        skillsDir: join(root, 'skills'),
      },
    };

    responder = (_body, i) => {
      if (i === 0) {
        return {
          toolCalls: [{ id: 'tc_del', name: 'delegate_task', args: { agentId: 'video', task: 'Create anime.mp4' } }],
        };
      }
      if (i === 1) {
        return {
          toolCalls: [{ id: 'tc_write', name: 'write_file', args: { path: 'anime.txt', content: 'script ready' } }],
        };
      }
      if (i === 2) {
        return { text: 'تم تجهيز الفيديو المطلوب في anime.txt.' };
      }
      return { text: 'تم تكليف مهندس الفيديو وإنجاز المهمة بنجاح.' };
    };

    const events: Array<{ type: string; data: any }> = [];
    const host = {
      emit: (type: string, data: any) => events.push({ type, data }),
      getState: () => state,
    };

    const started = await startRun(host as any, {
      companyId: 'main',
      mode: 'chat',
      prompt: 'عاوز اعمل فيديو عن الانمي',
      agentId: 'ceo',
    });
    expect(started.ok).toBe(true);
    await new Promise((r) => setTimeout(r, 250));

    // Check first LLM call (CEO) has ONLY orchestrator tools and no production tools
    const ceoReqTools = (capturedRequests[0].body.tools || []).map((t: any) => t.function.name).sort();
    expect(ceoReqTools).toEqual(['delegate_task', 'list_files', 'read_file', 'read_skill']);
    expect(ceoReqTools).not.toContain('write_file');
    expect(ceoReqTools).not.toContain('run_skill_script');

    // Persisted run preserves User prompt -> Specialist step (with label + toolsUsed) -> CEO final wrap-up
    const saved = await getRun(started.runId!);
    expect(saved?.steps.length).toBe(3);
    expect(saved?.steps[0].turns.map((t) => t.content)).toEqual(['عاوز اعمل فيديو عن الانمي']);
    expect(saved?.steps[1].agentId).toBe('video');
    expect(saved?.steps[1].label).toContain('مفوّض');
    expect(saved?.steps[1].toolsUsed).toContain('write_file');
    expect(saved?.steps[2].agentId).toBe('ceo');
    expect(saved?.steps[2].label).toBe('الخلاصة النهائية');
    expect(saved?.steps[2].turns[0].content).toContain('مهندس الفيديو');

    // Verify live runStore also surfaces delegated specialist step before CEO wrap-up
    useRunStore.setState({ activeRun: null, runHistory: [], isRunning: false });
    for (const ev of events) {
      useRunStore.getState().onRunEvent(ev);
    }
    const liveRun = useRunStore.getState().activeRun!;
    expect(liveRun.steps.some((s) => s.agentId === 'video' && (s.toolsUsed || []).includes('write_file'))).toBe(true);
    expect(liveRun.steps[liveRun.steps.length - 1].agentId).toBe('ceo');
  });
});
