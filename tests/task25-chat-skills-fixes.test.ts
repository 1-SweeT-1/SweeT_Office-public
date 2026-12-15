import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { startRun, followUp, executeToolCallForTest } from '../src/main/engine';
import { getRun } from '../src/main/runs';
import { runSkillScript, writeSkillManifest } from '../src/main/tools/skills';
import { getStarterData } from '../src/main/config';
import { useRunStore } from '../src/renderer/src/store/runStore';

describe('Task 25: Chat followUp non-duplication, run_skill_script diagnostics/cwd, & manifest resolution', () => {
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

  it('followUp stores only the new user+assistant turn pair on the new step while sending prior history to the model', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sweet-task25-followup-'));
    tempDirs.push(dir);
    process.env.SWEET_DATA_DIR = dir;

    const starter = getStarterData();
    const state = {
      ...starter,
      providers: [
        {
          id: 'mock-prov',
          name: 'Mock Provider',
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
        workspaceDir: join(dir, 'workspace'),
        skillsDir: join(dir, 'skills'),
      },
    };

    responder = (_body, i) => ({ text: i === 0 ? 'Reply 1' : i === 1 ? 'Reply 2' : 'Reply 3' });

    const host = { emit: () => {}, getState: () => state };
    const started = await startRun(host as any, {
      companyId: 'main',
      mode: 'chat',
      prompt: 'Prompt 1',
      agentId: 'ceo',
    });
    expect(started.ok).toBe(true);
    const runId = started.runId!;

    await new Promise((r) => setTimeout(r, 150));

    const f1 = await followUp(host as any, runId, 'Prompt 2');
    expect(f1.ok).toBe(true);
    const f2 = await followUp(host as any, runId, 'Prompt 3');
    expect(f2.ok).toBe(true);

    const saved = await getRun(runId);
    expect(saved?.steps.length).toBe(3);
    expect(saved?.steps[0].turns.map((t) => t.content)).toEqual(['Prompt 1', 'Reply 1']);
    expect(saved?.steps[1].turns.map((t) => t.content)).toEqual(['Prompt 2', 'Reply 2']);
    expect(saved?.steps[2].turns.map((t) => t.content)).toEqual(['Prompt 3', 'Reply 3']);
    expect((saved?.steps[0] as any).diagnostics).toBeDefined();

    // Model on the 3rd turn must receive prior turns + Prompt 3
    const lastMsgs = capturedRequests[2].body.messages.map((m: any) =>
      Array.isArray(m.content) ? m.content.map((p: any) => p.text || '').join('') : m.content
    );
    expect(lastMsgs).toContain('Prompt 1');
    expect(lastMsgs).toContain('Reply 1');
    expect(lastMsgs).toContain('Prompt 2');
    expect(lastMsgs).toContain('Reply 2');
    expect(lastMsgs[lastMsgs.length - 1]).toBe('Prompt 3');
  });

  it('runStore.followUp appends a pending running step instead of mutating previous completed step', async () => {
    const prevWin = (globalThis as any).window;
    let resolveFollowUp!: (v: { ok: boolean }) => void;
    const mockRunAfter = {
      id: 'run-1',
      companyId: 'main',
      mode: 'chat' as const,
      prompt: 'First',
      status: 'completed' as const,
      createdAt: '2026-12-15T01:00:00.000Z',
      updatedAt: '2026-12-15T01:01:00.000Z',
      steps: [
        {
          id: 'step-0',
          agentId: 'ceo',
          status: 'completed' as const,
          createdAt: '2026-12-15T01:00:00.000Z',
          turns: [
            { id: 'u0', role: 'user' as const, content: 'First', createdAt: '2026-12-15T01:00:00.000Z' },
            { id: 'a0', role: 'assistant' as const, content: 'Answer 1', createdAt: '2026-12-15T01:00:05.000Z' },
          ],
          diagnostics: { inputTokens: 4523, outputTokens: 100 },
        },
        {
          id: 'step-1',
          agentId: 'ceo',
          status: 'completed' as const,
          createdAt: '2026-12-15T01:01:00.000Z',
          turns: [
            { id: 'u1', role: 'user' as const, content: 'Second', createdAt: '2026-12-15T01:01:00.000Z' },
            { id: 'a1', role: 'assistant' as const, content: 'Answer 2', createdAt: '2026-12-15T01:01:05.000Z' },
          ],
        },
      ],
    };

    (globalThis as any).window = {
      api: {
        followUp: () =>
          new Promise<{ ok: boolean }>((res) => {
            resolveFollowUp = res;
          }),
        getRun: async () => ({ ok: true, value: mockRunAfter }),
      },
    };

    try {
      useRunStore.setState({
        activeRun: {
          ...mockRunAfter,
          steps: [mockRunAfter.steps[0]],
        },
        runHistory: [],
        isRunning: false,
      });

      const pending = useRunStore.getState().followUp('run-1', 'Second');
      const midState = useRunStore.getState().activeRun!;
      expect(midState.steps.length).toBe(2);
      expect(midState.steps[0].status).toBe('completed');
      expect(midState.steps[0].turns.length).toBe(2);
      expect(midState.steps[1].status).toBe('running');
      expect(midState.steps[1].turns.map((t) => t.content)).toEqual(['Second']);

      // step_start replaces pending step without creating duplicate running steps
      useRunStore.getState().onRunEvent({
        type: 'step_start',
        data: { runId: 'run-1', step: { id: 'step-1', agentId: 'ceo', status: 'running', turns: [] } },
      });
      useRunStore.getState().onRunEvent({
        type: 'tool_start',
        data: { runId: 'run-1', agentId: 'ceo', tool: 'run_skill_script' },
      });
      const afterToolStart = useRunStore.getState().activeRun!;
      expect(afterToolStart.steps.length).toBe(2);
      expect(afterToolStart.steps[0].status).toBe('completed');
      expect((afterToolStart.steps[0] as any).activeTool).toBeUndefined();
      expect((afterToolStart.steps[1] as any).activeTool).toBe('run_skill_script');

      resolveFollowUp({ ok: true });
      await pending;
    } finally {
      (globalThis as any).window = prevWin;
    }
  });

  it('runSkillScript returns stderr/exitCode details in error on failure and supports cwd + skill/script aliases', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sweet-task25-script-'));
    tempDirs.push(dir);
    process.env.SWEET_DATA_DIR = dir;

    const wsDir = join(dir, 'workspace');
    const subDir = join(wsDir, 'subproj');
    const skillsDir = join(dir, 'skills');
    const skillDir = join(skillsDir, 'custom-dir');
    mkdirSync(subDir, { recursive: true });
    mkdirSync(join(skillDir, 'scripts'), { recursive: true });
    writeFileSync(
      join(skillDir, 'SKILL.md'),
      '---\nname: Alias Skill Name\ndescription: Custom test skill\n---\n',
      'utf-8'
    );
    writeFileSync(
      join(skillDir, 'scripts', 'check.js'),
      [
        "const fs = require('fs');",
        "if (process.argv[2] === 'fail') { console.error('Missing hyperframes composition in cwd'); process.exit(2); }",
        "console.log(JSON.stringify({ ok: true, cwd: process.cwd() }));",
      ].join('\n'),
      'utf-8'
    );
    writeSkillManifest(skillDir, 'custom-dir');

    // 1. Failing script includes real stderr + exit code instead of generic failure
    const failRes = await runSkillScript(
      { skillName: 'Alias Skill Name', scriptName: 'scripts/check.js', args: ['fail'] },
      wsDir,
      skillsDir
    );
    expect(failRes.success).toBe(false);
    expect(failRes.error).toContain('Missing hyperframes composition in cwd');
    expect(failRes.error).toContain('2');

    // 2. cwd scopes cleanly inside workspaceDir & skill/script aliases resolve in executeToolCall
    const okRes = await runSkillScript(
      { skillName: 'custom-dir', scriptName: 'scripts/check.js', cwd: 'subproj' } as any,
      wsDir,
      skillsDir
    );
    expect(okRes.success).toBe(true);
    expect(JSON.parse((okRes.data as any).stdout).cwd.toLowerCase()).toBe(subDir.toLowerCase());

    const execOut = await executeToolCallForTest(
      {
        id: 'tc1',
        type: 'function',
        function: {
          name: 'run_skill_script',
          arguments: JSON.stringify({
            skill: 'Alias Skill Name',
            script: 'scripts/check.js',
            args: ['fail'],
          }),
        },
      },
      {
        runId: 'r-exec',
        agentId: 'ceo',
        companyId: 'main',
        state: { settings: { skillsDir, workspaceDir: wsDir, autoApproveTrustedSkills: true } },
        secrets: [],
      }
    );
    expect(execOut.ok).toBe(false);
    expect(execOut.output).toContain('Missing hyperframes composition in cwd');
    expect(execOut.output).not.toContain('Tool execution failed');
  });
});
