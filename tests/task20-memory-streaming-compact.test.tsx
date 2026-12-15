import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createConversation } from '../src/main/providers/openaiCompat';
import { buildSystemPrompt, followUp, executeStep } from '../src/main/engine';
import { saveRun } from '../src/main/runs';

describe('Task 20: Persistent Chat/Project Memory, Live Streaming, Tool Continuation & Compact Chat', () => {
  let tempRoot: string;
  let server: Server | null = null;
  let prevDataDir: string | undefined;

  beforeEach(() => {
    prevDataDir = process.env.SWEET_DATA_DIR;
    tempRoot = mkdtempSync(join(tmpdir(), 'sweet-task20-'));
    process.env.SWEET_DATA_DIR = tempRoot;
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    if (prevDataDir === undefined) delete process.env.SWEET_DATA_DIR;
    else process.env.SWEET_DATA_DIR = prevDataDir;
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it('openaiCompat: includes role=system in messages even for gemini-* models, streams incremental onDelta, and sends role=tool + tool_calls', async () => {
    const capturedBodies: any[] = [];
    let callNum = 0;

    server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', async () => {
        const body = raw ? JSON.parse(raw) : {};
        capturedBodies.push(body);
        callNum += 1;

        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        if (callNum === 1) {
          res.write(`data: ${JSON.stringify({ model: 'gemini-3.5-flash-lite', choices: [{ delta: { content: 'Part1 ' } }] })}\n\n`);
          await new Promise((r) => setTimeout(r, 80));
          res.write(`data: ${JSON.stringify({ model: 'gemini-3.5-flash-lite', choices: [{ delta: { content: 'Part2', tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'read_skill', arguments: '{"skillName":"ponytail"}' } }] }, finish_reason: 'tool_calls' }] })}\n\n`);
        } else {
          res.write(`data: ${JSON.stringify({ model: 'gemini-3.5-flash-lite', choices: [{ delta: { content: 'Final answer' }, finish_reason: 'stop' }], usage: { prompt_tokens: 15, completion_tokens: 5 } })}\n\n`);
        }
        res.write('data: [DONE]\n\n');
        res.end();
      });
    });

    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as any).port;

    const deltas: string[] = [];
    const conv = createConversation({
      cfg: {
        id: 'p1',
        name: 'FreeLLMAPI',
        type: 'openai',
        apiKey: 'sk-test',
        baseUrl: `http://127.0.0.1:${port}/v1`,
        defaultModel: 'gemini-3.5-flash-lite'
      },
      systemPrompt: 'SYSTEM_RULES_MUST_BE_IN_MESSAGES',
      stream: true,
      onDelta: (partial: string) => deltas.push(partial)
    } as any);

    const r1 = await (conv.send as any)({
      user: 'Read ponytail',
      tools: { read_skill: { type: 'function', function: { name: 'read_skill', description: 'read skill', parameters: { type: 'object', properties: {} } } } }
    });

    // Must have streamed Part1 before completion & put system prompt inside messages
    expect(capturedBodies[0].messages[0]).toEqual({
      role: 'system',
      content: 'SYSTEM_RULES_MUST_BE_IN_MESSAGES'
    });
    expect(deltas.length).toBeGreaterThanOrEqual(2);
    expect(deltas[0]).toContain('Part1');

    // Submit structured tool result cleanly
    const r2 = await (conv.send as any)({
      user: '',
      toolResults: [{ toolCallId: r1.toolCalls![0].id, name: 'read_skill', content: 'Skill contents' }]
    });

    expect(r2.text).toBe('Final answer');
    const msgs2 = capturedBodies[1].messages;
    const assistantMsg = msgs2.find((m: any) => m.role === 'assistant');
    const toolMsg = msgs2.find((m: any) => m.role === 'tool');
    expect(assistantMsg?.tool_calls?.[0]?.id).toBe('call_1');
    expect(toolMsg?.tool_call_id).toBe('call_1');
  });

  it('followUp() sends FULL prior conversation turns to the model instead of dropping everything before the last prompt', async () => {
    const capturedBodies: any[] = [];
    server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const body = raw ? JSON.parse(raw) : {};
        capturedBodies.push(body);
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ model: 'mock-model', choices: [{ delta: { content: 'أكيد، نكمل خطة الفيديو.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 20, completion_tokens: 8 } })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      });
    });
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as any).port;

    const runId = 'run-followup-mem-1';
    await saveRun({
      id: runId,
      companyId: 'main',
      mode: 'chat',
      prompt: 'عاوز اعمل فيديو عن الذكاء الاصطناعي',
      status: 'completed',
      steps: [
        {
          id: 'step-1',
          agentId: 'ceo',
          status: 'completed',
          turns: [
            { id: 't1', role: 'user', content: 'عاوز اعمل فيديو عن الذكاء الاصطناعي', createdAt: '2026-12-14T10:00:00Z' },
            { id: 't2', role: 'assistant', content: 'ممتاز، تحب نعمله 5 دقايق يوتيوب ولا ريل 60 ثانية؟', createdAt: '2026-12-14T10:00:05Z' }
          ],
          createdAt: '2026-12-14T10:00:00Z'
        }
      ],
      createdAt: '2026-12-14T10:00:00Z',
      updatedAt: '2026-12-14T10:00:05Z'
    } as any);

    const state = {
      agents: [{ id: 'ceo', name: 'المدير التنفيذي', role: 'lead', roleId: 'ceo', systemPrompt: 'Lead', tools: [] }],
      companies: [{ id: 'main', name: { ar: 'سويت' } }],
      providers: [{ id: 'p1', name: 'Mock', type: 'openai', apiKey: 'sk-test', baseUrl: `http://127.0.0.1:${port}/v1`, defaultModel: 'mock-model', isEnabled: true }],
      settings: { skillsDir: join(tempRoot, 'empty-skills') }
    };

    const res = await followUp({ emit: () => {}, getState: () => state }, runId, 'ماشي');
    expect(res.ok).toBe(true);

    const sentMsgs = capturedBodies[0].messages;
    const flatText = JSON.stringify(sentMsgs);
    expect(flatText).toContain('عاوز اعمل فيديو عن الذكاء الاصطناعي');
    expect(flatText).toContain('تحب نعمله 5 دقايق يوتيوب ولا ريل 60 ثانية؟');
    expect(flatText).toContain('ماشي');
  });

  it('executeStep() triggers a closing text turn when post-tool turn returns empty text instead of keeping pre-tool filler', async () => {
    const skillsDir = join(tempRoot, 'skills');
    mkdirSync(join(skillsDir, 'demo'), { recursive: true });
    writeFileSync(join(skillsDir, 'demo', 'SKILL.md'), '---\nname: demo\ndescription: demo skill\n---\nREAL CONTENT', 'utf8');

    let turnNum = 0;
    server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        turnNum += 1;
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        if (turnNum === 1) {
          res.write(`data: ${JSON.stringify({ model: 'mock', choices: [{ delta: { content: 'خليني أقرأ المهارة الأول...', tool_calls: [{ index: 0, id: 'tc1', type: 'function', function: { name: 'list_files', arguments: '{"path":"."}' } }] }, finish_reason: 'tool_calls' }] })}\n\n`);
        } else if (turnNum === 2) {
          // Empty content after tool call!
          res.write(`data: ${JSON.stringify({ model: 'mock', choices: [{ delta: { content: '' }, finish_reason: 'stop' }] })}\n\n`);
        } else {
          res.write(`data: ${JSON.stringify({ model: 'mock', choices: [{ delta: { content: 'الملخص النهائي بعد قراءة الملفات.' }, finish_reason: 'stop' }] })}\n\n`);
        }
        res.write('data: [DONE]\n\n');
        res.end();
      });
    });
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as any).port;

    const state = {
      agents: [{ id: 'a1', name: 'Agent', role: 'specialist', systemPrompt: 'Spec', tools: ['list_files'] }],
      companies: [{ id: 'main', name: { en: 'Co' } }],
      providers: [{ id: 'p1', name: 'Mock', type: 'openai', apiKey: 'sk-test', baseUrl: `http://127.0.0.1:${port}/v1`, defaultModel: 'mock', isEnabled: true }],
      settings: { skillsDir }
    };

    const stepRes = await executeStep(
      { runId: 'r-close-1', companyId: 'main', state, _emit: () => {} },
      { agent: state.agents[0], turns: [{ id: 'u1', role: 'user', content: 'افحص الملفات', createdAt: '' }] }
    );

    expect(stepRes.output).toBe('الملخص النهائي بعد قراءة الملفات.');
  });

  it('buildSystemPrompt() injects workspace project memory (PROJECT_STATE.md + files) and categorized skills with no-question rule', async () => {
    const wsDir = join(tempRoot, 'companies', 'main');
    mkdirSync(wsDir, { recursive: true });
    writeFileSync(join(wsDir, 'PROJECT_STATE.md'), '# Video App Project\nStatus: Building reels exporter with FFmpeg.', 'utf8');
    writeFileSync(join(wsDir, 'render.py'), 'print("ok")', 'utf8');

    const skillsDir = join(tempRoot, 'skills');
    mkdirSync(join(skillsDir, 'ffmpeg-skill'), { recursive: true });
    writeFileSync(join(skillsDir, 'ffmpeg-skill', 'SKILL.md'), '---\nname: ffmpeg-skill\ndescription: Video editing with ffmpeg\n---\nBody', 'utf8');
    mkdirSync(join(skillsDir, 'impeccable'), { recursive: true });
    writeFileSync(join(skillsDir, 'impeccable', 'SKILL.md'), '---\nname: impeccable\ndescription: UI design polish\n---\nBody', 'utf8');

    await saveRun({
      id: 'prev-run-1',
      companyId: 'main',
      mode: 'chat',
      prompt: 'بناء موقع تطبيق الآن بار',
      status: 'completed',
      steps: [{ id: 's1', agentId: 'ceo', status: 'completed', turns: [{ id: 'u1', role: 'user', content: 'بناء موقع تطبيق الآن بار', createdAt: '' }, { id: 'a1', role: 'assistant', content: 'تم تصميم الهيكل', createdAt: '' }], createdAt: '' }],
      createdAt: '2026-12-14T09:00:00Z',
      updatedAt: '2026-12-14T09:00:00Z'
    } as any);

    const prompt = buildSystemPrompt(
      { id: 'assistant', roleId: 'assistant', role: 'specialist', systemPrompt: 'Assist', tools: ['read_skill', 'list_files', 'read_file'] },
      { companies: [{ id: 'main', name: { en: 'SweeT' } }], settings: { skillsDir, workspaceDir: wsDir } },
      'main',
      'كمل شغل المشروع'
    );

    expect(prompt).toContain('Video App Project');
    expect(prompt).toContain('render.py');
    expect(prompt).toContain('بناء موقع تطبيق الآن بار');
    expect(prompt).toMatch(/never ask the user what a skill does/i);
  });
});
