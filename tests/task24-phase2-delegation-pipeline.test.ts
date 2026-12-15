import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  buildToolDefinitions,
  executeStep,
  runCompany,
  sessionContext,
  parsePlanJson,
} from '../src/main/engine';
import { getStarterData } from '../src/main/config';

describe('Task 24 Phase 2: CEO delegation, Dependency-Ordered Company Pipeline & Memory', () => {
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
                usage: { prompt_tokens: 40, completion_tokens: 15 },
              })}\n\n`
            );
          }
        } else {
          res.write(
            `data: ${JSON.stringify({
              model: body.model || 'mock-model',
              choices: [{ delta: { content: reply.text ?? 'OK' } }],
              usage: { prompt_tokens: 40, completion_tokens: 15 },
            })}\n\n`
          );
        }
        res.write('data: [DONE]\n\n');
        res.end();
      });
    });
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}/v1`;
  });

  afterEach(async () => {
    if (prevDataDir === undefined) delete process.env.SWEET_DATA_DIR;
    else process.env.SWEET_DATA_DIR = prevDataDir;
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    for (const d of tempDirs.splice(0)) {
      rmSync(d, { recursive: true, force: true });
    }
  });

  function makeState(agents: any[]) {
    const dataRoot = mkdtempSync(join(tmpdir(), 'sweet-t24-p2-'));
    const ws = join(dataRoot, 'workspace');
    tempDirs.push(dataRoot);
    process.env.SWEET_DATA_DIR = dataRoot;
    return {
      companies: [{ id: 'main', name: { ar: 'شركة سويت', en: 'SweeT' }, departments: ['executive', 'design', 'quality'] }],
      agents,
      providers: [
        {
          id: 'mock',
          name: 'Mock',
          kind: 'openai-compat',
          baseUrl,
          apiKey: 'test-key',
          defaultModel: 'gpt-4o',
          isEnabled: true,
        },
      ],
      settings: {
        language: 'ar',
        workspaceDir: ws,
        defaultWorkspace: ws,
        autoApproveWrites: true,
        critiqueRounds: 0,
        maxToolIterations: 6,
      },
    };
  }

  it('equips ceo, critic, and factchecker with expected tools while preserving 17 base wildcard tools', () => {
    const starter = getStarterData();
    const ceo = starter.agents.find((a) => a.id === 'ceo')!;
    const critic = starter.agents.find((a) => a.id === 'critic')!;
    const factchecker = starter.agents.find((a) => a.id === 'factchecker')!;

    expect(ceo.role).toBe('lead');
    expect(critic.tools).toContain('view_image');
    expect(factchecker.tools).toEqual(expect.arrayContaining(['list_files', 'read_file']));

    const wildcardTools = Object.keys(buildToolDefinitions({ id: 'plain', tools: [] }, { settings: {} }));
    expect(wildcardTools.length).toBe(17);

    const ceoDefs = buildToolDefinitions(ceo, { settings: {} });
    expect(ceoDefs['delegate_task']).toBeDefined();
  });

  it('CEO delegates work via delegate_task to video specialist and gets specialist output + created file paths', async () => {
    const agents = [
      { id: 'ceo', name: 'المدير التنفيذي', role: 'lead', roleId: 'ceo', systemPrompt: 'Lead', tools: ['delegate_task', 'read_file'] },
      { id: 'video', name: 'مهندس الفيديو', role: 'specialist', roleId: 'video', systemPrompt: 'Video maker', tools: ['write_file'] },
    ];
    const state = makeState(agents);
    const stepStarts: string[] = [];
    const host = {
      emit: (evt: string, data: any) => {
        if (evt === 'step_start' && data?.step?.agentId) stepStarts.push(data.step.agentId);
      },
      getState: () => state,
    };

    let stage = 0;
    responder = (body) => {
      stage += 1;
      const msgStr = JSON.stringify(body.messages);
      if (stage === 1) {
        return {
          toolCalls: [
            { id: 'd1', name: 'delegate_task', args: { agentId: 'video', task: 'اكتب ملف work/anime.txt' } },
          ],
        };
      }
      if (msgStr.includes('Video maker')) {
        if (body.messages[body.messages.length - 1]?.role !== 'tool') {
          return {
            toolCalls: [{ id: 'w1', name: 'write_file', args: { path: 'work/anime.txt', content: 'قصة الأنمي' } }],
          };
        }
        expect(body.messages[body.messages.length - 1].content).toContain('"path":"work/anime.txt"');
        return { text: 'تم إنشاء work/anime.txt بنجاح.' };
      }
      return { text: `تم التنفيذ عبر مهندس الفيديو: work/anime.txt` };
    };

    const res = await executeStep(
      { runId: 'run-del-1', companyId: 'main', state, _emit: host.emit, host },
      { agent: agents[0], turns: [{ id: 'u1', role: 'user', content: 'عاوز فيديو عن الأنمي', createdAt: '' }] }
    );

    expect(stepStarts).toEqual(['ceo', 'video']);
    expect(res.output).toContain('work/anime.txt');
    expect(res.createdFiles).toContain('work/anime.txt');
  });

  it('runCompany executes dependency waves in order, marks internal prompts, and sessionContext reads run.steps', async () => {
    const agents = [
      { id: 'ceo', name: 'CEO', role: 'lead', systemPrompt: 'Lead', tools: ['delegate_task', 'read_file', 'list_files'] },
      { id: 'writer', name: 'Writer', role: 'specialist', systemPrompt: 'Writer', tools: ['write_file'] },
      { id: 'video', name: 'Video', role: 'specialist', systemPrompt: 'Video', tools: ['write_file'] },
    ];
    const state = makeState(agents);
    const host = { emit: () => {}, getState: () => state };
    const run: any = { id: 'run-waves', companyId: 'main', mode: 'company', prompt: 'Make anime video', status: 'running', steps: [], createdAt: '', updatedAt: '' };

    const planParsed = parsePlanJson(
      JSON.stringify({
        brief: 'Brief',
        assignments: [
          { agent: 'writer', task: 'Write script' },
          { agent: 'video', task: 'Render video', dependsOn: ['writer'] },
        ],
      }),
      agents
    );
    expect(planParsed.dependencies.get('video')).toEqual(['writer']);

    const execOrder: string[] = [];
    responder = (body) => {
      const s = JSON.stringify(body.messages);
      if (s.includes('Plan the work.')) {
        return {
          text: JSON.stringify({
            brief: 'Anime video pipeline',
            assignments: [
              { agent: 'writer', task: 'TASK_WRITER' },
              { agent: 'video', task: 'TASK_VIDEO', dependsOn: ['writer'] },
            ],
          }),
        };
      }
      if (s.includes('TASK_WRITER')) {
        execOrder.push('writer');
        return { text: 'SCRIPT_READY_TOKEN' };
      }
      if (s.includes('TASK_VIDEO')) {
        execOrder.push('video');
        expect(s).toContain('SCRIPT_READY_TOKEN');
        return { text: 'VIDEO_MP4_READY' };
      }
      return { text: 'FINAL_SYNTHESIS_OK' };
    };

    await runCompany(host, run, 'Make anime video');
    expect(execOrder).toEqual(['writer', 'video']);
    expect(run.steps.every((st: any) => st.turns[0]?.internal === true)).toBe(true);

    const ctx = sessionContext(run);
    expect(ctx).toContain('Earlier in this session:');
    expect(ctx).toContain('FINAL_SYNTHESIS_OK');
  });
});
