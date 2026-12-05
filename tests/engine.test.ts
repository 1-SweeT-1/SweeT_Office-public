/**
 * Behavioral tests for Multi-Agent Engine with fake adapters and fake timers
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import {
  MAX_PARALLEL,
  MAX_TOOL_CALLS_PER_TURN,
  MAX_TOOL_FAILURES,
  STEP_TOKEN_CAP,
  APPROVAL_TIMEOUT_MS,
  startRun,
  cancelRun,
  requestApproval,
  respondApproval,
  pendingApprovals,
  type EngineHost,
} from '../src/main/engine';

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

describe('Engine Real Behavior', () => {
  let workspaceDir: string;

  beforeEach(() => {
    sendCallCount = 0;
    workspaceDir = mkdtempSync(join(tmpdir(), 'sweet-engine-beh-'));
    fakeSendImpl = async () => ({ text: 'OK', usage: { input: 10, output: 10 }, toolCalls: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
    rmSync(workspaceDir, { recursive: true, force: true });
  });

  function makeState(agentCount = 1, extraSettings: Record<string, unknown> = {}) {
    const agents = Array.from({ length: agentCount }, (_, i) => ({
      id: `agent-${i + 1}`,
      name: `Agent ${i + 1}`,
      roleId: i === 0 ? 'critic' : 'assistant',
      providerId: 'openai',
      model: 'gpt-4o',
      tools: ['get_datetime', 'write_file'],
    }));
    return {
      companies: [{ id: 'co1', name: 'TestCo' }],
      departments: [],
      agents,
      providers: [{ id: 'openai', name: 'OpenAI', apiKey: 'sk-test', isEnabled: true }],
      schedules: [],
      settings: { workspaceDir, autoApproveWrites: true, ...extraSettings },
    };
  }

  it('enforces MAX_PARALLEL concurrency limit in council mode', async () => {
    let active = 0;
    let peak = 0;
    fakeSendImpl = async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 25));
      active--;
      return { text: 'Council answer', usage: { input: 50, output: 50 }, toolCalls: [] };
    };

    const state = makeState(6);
    const host: EngineHost = { emit: () => {}, getState: () => state };
    const res = await startRun(host, { companyId: 'co1', mode: 'council', prompt: 'Compare options' });
    expect(res.ok).toBe(true);
    expect(peak).toBeLessThanOrEqual(MAX_PARALLEL);
    expect(peak).toBeGreaterThanOrEqual(2);
  });

  it('enforces MAX_TOOL_CALLS_PER_TURN (executes at most 5, refuses excess)', async () => {
    const toolEvents: any[] = [];
    fakeSendImpl = async (_params, idx) => {
      if (idx === 0) {
        return {
          text: '',
          usage: { input: 100, output: 50 },
          toolCalls: Array.from({ length: 7 }, (_, i) => ({
            id: `tc-${i}`,
            type: 'function',
            function: { name: 'get_datetime', arguments: '{}' },
          })),
        };
      }
      return { text: 'Final answer', usage: { input: 50, output: 20 }, toolCalls: [] };
    };

    const state = makeState(1);
    const host: EngineHost = {
      emit: (evt, data) => {
        if (evt === 'tool') toolEvents.push(data);
      },
      getState: () => state,
    };
    const res = await startRun(host, { companyId: 'co1', mode: 'chat', prompt: 'Time?' });
    expect(res.ok).toBe(true);
    expect(toolEvents.length).toBe(MAX_TOOL_CALLS_PER_TURN);
  });

  it('stops tool loop after MAX_TOOL_FAILURES consecutive failures', async () => {
    let turnCount = 0;
    fakeSendImpl = async () => {
      turnCount++;
      return {
        text: '',
        usage: { input: 20, output: 20 },
        toolCalls: [
          {
            id: `bad-${turnCount}`,
            type: 'function',
            function: { name: 'nonexistent_tool', arguments: '{}' },
          },
        ],
      };
    };

    const state = makeState(1);
    const host: EngineHost = { emit: () => {}, getState: () => state };
    const res = await startRun(host, { companyId: 'co1', mode: 'chat', prompt: 'Fail tools' });
    expect(res.ok).toBe(true);
    expect(turnCount).toBe(MAX_TOOL_FAILURES);
  });

  it('stops step loop once STEP_TOKEN_CAP is reached', async () => {
    let turns = 0;
    fakeSendImpl = async () => {
      turns++;
      return {
        text: '',
        usage: { input: STEP_TOKEN_CAP, output: 100 },
        toolCalls: [{ id: `t-${turns}`, type: 'function', function: { name: 'get_datetime', arguments: '{}' } }],
      };
    };

    const state = makeState(1);
    const host: EngineHost = { emit: () => {}, getState: () => state };
    const res = await startRun(host, { companyId: 'co1', mode: 'chat', prompt: 'Cap tokens' });
    expect(res.ok).toBe(true);
    // Initial turn reaches STEP_TOKEN_CAP; loop exits after 1 extra follow-up or immediately
    expect(turns).toBeLessThanOrEqual(2);
  });

  it('approval supports allow/allow-run/deny and first decision wins', async () => {
    const emitted: any[] = [];
    const host: EngineHost = {
      emit: (evt, data) => {
        if (evt === 'approval') emitted.push(data);
      },
      getState: () => ({}),
    };

    const p1 = requestApproval(host, { type: 'tool', entityId: 'write_file', runId: 'run-a', reason: 'Test' });
    const req1 = emitted[0];
    expect(pendingApprovals().some((a) => a.id === req1.id)).toBe(true);
    expect(await respondApproval(req1.id, 'allow-run')).toBe(true);
    expect(await respondApproval(req1.id, 'deny')).toBe(false); // second decision ignored
    expect(await p1).toBe('allow-run');

    const p2 = requestApproval(host, { type: 'tool', entityId: 'write_file', runId: 'run-a', reason: 'Test 2' });
    const req2 = emitted[1];
    expect(await respondApproval(req2.id, 'deny')).toBe(true);
    expect(await p2).toBe('deny');
  });

  it('times out pending approval after 10 minutes with deny using fake timers', async () => {
    vi.useFakeTimers();
    const emitted: any[] = [];
    const host: EngineHost = {
      emit: (evt, data) => {
        if (evt === 'approval') emitted.push(data);
      },
      getState: () => ({}),
    };

    const promise = requestApproval(host, {
      type: 'tool',
      entityId: 'run_skill_script',
      runId: 'run-timeout',
      reason: 'Timeout test',
    });

    expect(pendingApprovals().length).toBe(1);
    await vi.advanceTimersByTimeAsync(APPROVAL_TIMEOUT_MS + 100);
    await expect(promise).resolves.toBe('deny');
    expect(pendingApprovals().length).toBe(0);
  });

  it('cancelRun denies all pending approvals for that run', async () => {
    const emitted: any[] = [];
    const host: EngineHost = {
      emit: (evt, data) => {
        if (evt === 'approval') emitted.push(data);
      },
      getState: () => ({}),
    };

    const p = requestApproval(host, {
      type: 'tool',
      entityId: 'write_file',
      runId: 'run-cancel-target',
      reason: 'Cancel test',
    });

    await cancelRun('run-cancel-target');
    await expect(p).resolves.toBe('deny');
    expect(pendingApprovals().some((a) => a.runId === 'run-cancel-target')).toBe(false);
  });
});

import {
  ESCALATE_BELOW,
  followUp,
  cancelAllRuns,
  isRunActive,
} from '../src/main/engine';
import { starterProposal, proposeCompany } from '../src/main/founder';

describe('Engine Restored Behavioral Coverage', () => {
  it('ESCALATE_BELOW is defined and handles provider error cleanly in startRun', async () => {
    expect(ESCALATE_BELOW).toBeGreaterThan(0);
    fakeSendImpl = async () => {
      throw new Error('429 rate limit');
    };
    const state = {
      companies: [{ id: 'co1', name: 'TestCo' }],
      departments: [],
      agents: [{ id: 'a1', name: 'A1', roleId: 'assistant', providerId: 'openai', model: 'gpt-4o', tools: [] }],
      providers: [{ id: 'openai', name: 'OpenAI', apiKey: 'sk-test', isEnabled: true }],
      schedules: [],
      settings: {},
    };
    const host: EngineHost = { emit: () => {}, getState: () => state };
    const res = await startRun(host, { companyId: 'co1', mode: 'chat', prompt: 'Hello' });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/429|rate limit/i);
  });

  it('refuses to run when no enabled provider exists', async () => {
    const state = {
      companies: [{ id: 'co1', name: 'TestCo' }],
      departments: [],
      agents: [{ id: 'a1', name: 'A1', roleId: 'assistant', providerId: 'openai', model: 'gpt-4o', tools: [] }],
      providers: [],
      schedules: [],
      settings: {},
    };
    const host: EngineHost = { emit: () => {}, getState: () => state };
    const res = await startRun(host, { companyId: 'co1', mode: 'chat', prompt: 'Hello' });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/Provider/i);
  });

  it('followUp returns error when run does not exist and cancelAllRuns clears active approvals', async () => {
    const host: EngineHost = { emit: () => {}, getState: () => ({}) };
    const fRes = await followUp(host, 'missing-run-id', 'continue');
    expect(fRes.ok).toBe(false);
    expect(fRes.error).toMatch(/not found/i);

    const p = requestApproval(host, { type: 'tool', entityId: 'write_file', runId: 'r-all', reason: 'cancelAll' });
    await cancelAllRuns();
    await expect(p).resolves.toBe('deny');
    expect(isRunActive('r-all')).toBe(false);
  });

  it('starterProposal and proposeCompany generate valid company structure', async () => {
    const starter = starterProposal();
    expect(starter.departments.length).toBeGreaterThan(0);
    expect(starter.agents.length).toBeGreaterThan(0);

    const proposed = await proposeCompany({
      companyName: 'ShopCo',
      domain: 'shop.example',
      description: 'Build an e-commerce platform',
      numTeams: 3,
    });
    expect(proposed.departments.length).toBeGreaterThan(0);
    expect(proposed.agents.length).toBeGreaterThan(0);
  });
});
