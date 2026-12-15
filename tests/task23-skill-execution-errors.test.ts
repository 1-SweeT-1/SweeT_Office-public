import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { MAX_TOOL_FAILURES, executeStep, type EngineHost } from '../src/main/engine';
import { buildAllowlistedScriptEnv } from '../src/main/security';
import { scriptRuntime } from '../src/main/skills';

let fakeSendImpl: (params: any, callIndex: number) => Promise<any>;
let sendCallCount = 0;

vi.mock('../src/main/store', () => ({
  readJson: vi.fn(),
  writeJson: vi.fn().mockResolvedValue(undefined),
  getDataDir: vi.fn().mockReturnValue(tmpdir()),
}));

vi.mock('../src/main/health', () => ({
  isInCooldown: vi.fn().mockReturnValue(false),
  recordFailureKind: vi.fn().mockResolvedValue(undefined),
  recordSuccess: vi.fn().mockResolvedValue(undefined),
  getFailuresCount: vi.fn().mockReturnValue(0),
}));

vi.mock('../src/main/router', () => ({
  chooseModel: vi.fn().mockResolvedValue({ providerId: 'openai', model: 'gpt-4o' }),
  recordTask: vi.fn().mockResolvedValue(undefined),
  recordReview: vi.fn().mockResolvedValue(undefined),
  recordFailure: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../src/main/runs', () => ({
  saveRun: vi.fn().mockResolvedValue(undefined),
  getRun: vi.fn().mockResolvedValue(null),
  listRuns: vi.fn().mockResolvedValue([]),
  deleteRun: vi.fn().mockResolvedValue(true),
}));

vi.mock('../src/main/providers/index.ts', () => ({
  adapterFor: vi.fn(() => ({
    testConnection: vi.fn().mockResolvedValue(undefined),
    listModels: vi.fn().mockResolvedValue(['gpt-4o']),
    createConversation: vi.fn(() => ({
      send: async (params: any) => {
        const idx = sendCallCount++;
        return fakeSendImpl(params, idx);
      },
    })),
    toAppError: vi.fn((e: Error) => e.message),
  })),
  PRESETS: [],
  presetById: vi.fn(),
}));

describe('Task 23: Honest Tool Failure Reporting, Consecutive Reset & Windows Script Env', () => {
  let workspaceDir: string;

  beforeEach(() => {
    sendCallCount = 0;
    workspaceDir = mkdtempSync(join(tmpdir(), 'sweet-task23-'));
    mkdirSync(workspaceDir, { recursive: true });
    writeFileSync(join(workspaceDir, 'note.txt'), 'hello', 'utf8');
  });

  afterEach(() => {
    rmSync(workspaceDir, { recursive: true, force: true });
  });

  function makeState() {
    return {
      companies: [{ id: 'co1', name: { ar: 'شركة', en: 'Co' }, departments: ['d1'] }],
      agents: [
        {
          id: 'ceo',
          name: 'المدير التنفيذي',
          roleId: 'ceo',
          providerId: 'openai',
          model: 'gpt-4o',
          tools: ['list_files', 'get_datetime'],
        },
      ],
      providers: [
        {
          id: 'openai',
          kind: 'openai',
          name: 'OpenAI',
          defaultModel: 'gpt-4o',
          isEnabled: true,
        },
      ],
      settings: { language: 'ar', workspaceDir, maxToolIterations: 10 },
    };
  }

  it('appends an explicit failure diagnostic instead of leaving only Turn 1 promise when MAX_TOOL_FAILURES aborts the loop', async () => {
    const toolEvents: any[] = [];
    fakeSendImpl = async (_params, idx) => {
      if (idx === 0) {
        return {
          text: 'حاضر، خليني أعمل الفيديو.',
          usage: { input: 20, output: 10 },
          toolCalls: [{ id: 'c1', type: 'function', function: { name: 'missing_tool_a', arguments: '{}' } }],
        };
      }
      return {
        text: '',
        usage: { input: 20, output: 10 },
        toolCalls: [{ id: `c-${idx + 1}`, type: 'function', function: { name: 'missing_tool_b', arguments: '{}' } }],
      };
    };

    const state = makeState();
    const host: EngineHost = {
      emit: (evt, data) => {
        if (evt === 'tool_start') toolEvents.push(data);
      },
      getState: () => state,
    };

    const res = await executeStep(
      { runId: 'run-fail-report', companyId: 'co1', state, host, _emit: host.emit },
      {
        agent: state.agents[0],
        turns: [{ id: 'u1', role: 'user', content: 'اعمل فيديو', createdAt: new Date().toISOString() }],
      }
    );

    expect(sendCallCount).toBe(MAX_TOOL_FAILURES);
    expect(toolEvents.some((e) => e.tool === 'missing_tool_a')).toBe(true);
    expect(res.output).toContain('حاضر، خليني أعمل الفيديو.');
    expect(res.output).toContain('missing_tool');
    expect(res.output).toMatch(/توقف|أخطاء/);
  });

  it('resets consecutive failure counter on tool success and across new executeStep followUps on the same runId', async () => {
    fakeSendImpl = async (_params, idx) => {
      if (idx === 0) {
        return {
          text: '',
          usage: { input: 10, output: 10 },
          toolCalls: [{ id: 'f1', type: 'function', function: { name: 'bad_tool_1', arguments: '{}' } }],
        };
      }
      if (idx === 1) {
        return {
          text: '',
          usage: { input: 10, output: 10 },
          toolCalls: [{ id: 'f2', type: 'function', function: { name: 'bad_tool_2', arguments: '{}' } }],
        };
      }
      if (idx === 2) {
        // Success resets consecutive failures back to 0!
        return {
          text: '',
          usage: { input: 10, output: 10 },
          toolCalls: [{ id: 'ok1', type: 'function', function: { name: 'get_datetime', arguments: '{}' } }],
        };
      }
      if (idx === 3) {
        // Another failure (1st consecutive, NOT 3rd!) must still reach next turn
        return {
          text: '',
          usage: { input: 10, output: 10 },
          toolCalls: [{ id: 'f3', type: 'function', function: { name: 'bad_tool_3', arguments: '{}' } }],
        };
      }
      return {
        text: 'تم التنفيذ بنجاح بعد استعادة المسار.',
        usage: { input: 10, output: 10 },
        toolCalls: [],
      };
    };

    const state = makeState();
    const host: EngineHost = { emit: () => {}, getState: () => state };
    const res = await executeStep(
      { runId: 'run-reset', companyId: 'co1', state, host, _emit: host.emit },
      {
        agent: state.agents[0],
        turns: [{ id: 'u1', role: 'user', content: 'نفذ', createdAt: new Date().toISOString() }],
      }
    );

    expect(res.output).toBe('تم التنفيذ بنجاح بعد استعادة المسار.');
  });

  it('preserves Windows app/runtime dirs (LOCALAPPDATA, APPDATA, ProgramFiles) and sets PYTHONDONTWRITEBYTECODE=1 while dropping secrets', () => {
    const rt = scriptRuntime();
    expect(rt.env.PYTHONDONTWRITEBYTECODE).toBe('1');

    const env = buildAllowlistedScriptEnv(
      {
        LOCALAPPDATA: 'C:\\Users\\Test\\AppData\\Local',
        APPDATA: 'C:\\Users\\Test\\AppData\\Roaming',
        ProgramFiles: 'C:\\Program Files',
        'ProgramFiles(x86)': 'C:\\Program Files (x86)',
        OPENAI_API_KEY: 'sk-secret',
        PLANTED_VAR_XYZ: 'blocked',
      },
      rt.env
    );

    expect(env.LOCALAPPDATA).toBe('C:\\Users\\Test\\AppData\\Local');
    expect(env.APPDATA).toBe('C:\\Users\\Test\\AppData\\Roaming');
    expect(env.ProgramFiles).toBe('C:\\Program Files');
    expect(env['ProgramFiles(x86)']).toBe('C:\\Program Files (x86)');
    expect(env.PYTHONDONTWRITEBYTECODE).toBe('1');
    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(env.PLANTED_VAR_XYZ).toBeUndefined();
  });
});
