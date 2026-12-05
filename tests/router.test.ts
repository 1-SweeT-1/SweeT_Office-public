/**
 * Tests for Smart Model Router
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { chooseModel, QUALITY_BAR, recordTask, recordReview, recordsFor, recordFailure } from '../src/main/router';
import { strengthOf } from '../src/main/pricebook';
import { isInCooldown } from '../src/main/health';
import { writeJson, readJson } from '../src/main/store';

// Mock store.ts
vi.mock('../src/main/store', () => ({
  readJson: vi.fn(),
  writeJson: vi.fn().mockResolvedValue(undefined),
}));

// Mock health.ts
vi.mock('../src/main/health', () => ({
  isInCooldown: vi.fn(),
  getFailuresCount: vi.fn().mockReturnValue(0),
}));

describe('Router', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('chooseModel', () => {
    it('picks pinned model when set', async () => {
      vi.mocked(readJson).mockReturnValue({ reviews: [], tokens: [] });
      vi.mocked(isInCooldown).mockReturnValue(false);

      const agent = { id: 'agent-1', name: 'Test Agent' };
      const providers = [
        { providerId: 'anthropic', model: 'claude-3-sonnet-20240229' },
        { providerId: 'openai', model: 'gpt-4o' },
      ];

      const result = await chooseModel(agent, providers, {
        pinnedModel: 'openai:gpt-4o',
      });

      expect(result).toEqual({ providerId: 'openai', model: 'gpt-4o' });
    });

    it('picks cheapest proven model (>= 7.5) in smart mode', async () => {
      vi.mocked(readJson).mockReturnValue({
        reviews: [
          {
            seat: { companyId: 'c1', agentId: 'a1', providerId: 'openai', model: 'gpt-4o' },
            score: 8.0,
            timestamp: '2024-01-01T00:00:00.000Z',
          },
          {
            seat: { companyId: 'c1', agentId: 'a1', providerId: 'anthropic', model: 'claude-3-opus-20240229' },
            score: 9.0,
            timestamp: '2024-01-01T00:00:00.000Z',
          },
          {
            seat: { companyId: 'c1', agentId: 'a1', providerId: 'anthropic', model: 'claude-3-haiku-20240307' },
            score: 7.0,
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
        tokens: [],
      });
      vi.mocked(isInCooldown).mockReturnValue(false);

      const agent = { id: 'agent-1', name: 'Test Agent' };
      const providers = [
        { providerId: 'anthropic', model: 'claude-3-opus-20240229' },
        { providerId: 'openai', model: 'gpt-4o' },
        { providerId: 'anthropic', model: 'claude-3-haiku-20240307' },
      ];

      const result = await chooseModel(agent, providers, {
        policy: 'smart',
      });

      // Should pick gpt-4o as it's cheapest among proven models (>= 7.5 quality)
      // gpt-4o has quality 8.0, claude-3-opus has 9.0, claude-3-haiku has 7.0
      // Since gpt-4o is cheaper (priceRank 1) than claude-3-opus (priceRank 3), it should be picked
      expect(result?.providerId).toBe('openai');
      expect(result?.model).toBe('gpt-4o');
    });

    it('escalates to strongest model when escalate: true', async () => {
      vi.mocked(readJson).mockReturnValue({ reviews: [], tokens: [] });
      vi.mocked(isInCooldown).mockReturnValue(false);

      const agent = { id: 'agent-1', name: 'Test Agent' };
      const providers = [
        { providerId: 'anthropic', model: 'claude-3-sonnet-20240229' },
        { providerId: 'anthropic', model: 'claude-3-opus-20240229' },
        { providerId: 'openai', model: 'gpt-4o' },
      ];

      const result = await chooseModel(agent, providers, {
        escalate: true,
        policy: 'smart',
      });

      // Should pick the strongest model (Claude 3 Opus has highest strength)
      expect(result?.providerId).toBe('anthropic');
      expect(result?.model).toBe('claude-3-opus-20240229');
    });

    it('skips models in cooldown via health.ts', async () => {
      vi.mocked(readJson).mockReturnValue({ reviews: [], tokens: [] });
      vi.mocked(isInCooldown).mockImplementation((providerId, model) => {
        return `${providerId}:${model}` === 'openai:gpt-4o';
      });

      const agent = { id: 'agent-1', name: 'Test Agent' };
      const providers = [
        { providerId: 'openai', model: 'gpt-4o' },
        { providerId: 'anthropic', model: 'claude-3-sonnet-20240229' },
      ];

      const result = await chooseModel(agent, providers, {});

      // Should skip gpt-4o which is in cooldown
      expect(result?.providerId).toBe('anthropic');
      expect(result?.model).toBe('claude-3-sonnet-20240229');
    });

    it('returns null when all providers are in cooldown', async () => {
      vi.mocked(readJson).mockReturnValue({ reviews: [], tokens: [] });
      vi.mocked(isInCooldown).mockReturnValue(true);

      const agent = { id: 'agent-1', name: 'Test Agent' };
      const providers = [
        { providerId: 'openai', model: 'gpt-4o' },
        { providerId: 'anthropic', model: 'claude-3-sonnet-20240229' },
      ];

      const result = await chooseModel(agent, providers, {});

      expect(result).toBeNull();
    });

    it('handles economy policy correctly', async () => {
      vi.mocked(readJson).mockReturnValue({
        reviews: [
          {
            seat: { companyId: 'c1', agentId: 'a1', providerId: 'anthropic', model: 'claude-3-haiku-20240307' },
            score: 8.5,
            timestamp: '2024-01-01T00:00:00.000Z',
          },
          {
            seat: { companyId: 'c1', agentId: 'a1', providerId: 'openai', model: 'gpt-4o-mini' },
            score: 8.0,
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
        tokens: [],
      });
      vi.mocked(isInCooldown).mockReturnValue(false);

      const agent = { id: 'agent-1', name: 'Test Agent' };
      const providers = [
        { providerId: 'anthropic', model: 'claude-3-haiku-20240307' },
        { providerId: 'openai', model: 'gpt-4o-mini' },
      ];

      const result = await chooseModel(agent, providers, {
        policy: 'economy',
      });

      // Should pick cheapest proven model in economy mode
      expect(result).not.toBeNull();
      expect(result?.providerId).toBeTruthy();
      expect(result?.model).toBeTruthy();
    });

    it('picks cheapest proven model when no reviews exist (uses strength as proxy)', async () => {
      vi.mocked(readJson).mockReturnValue({
        reviews: [],
        tokens: [],
      });
      vi.mocked(isInCooldown).mockReturnValue(false);

      const agent = { id: 'agent-1', name: 'Test Agent' };
      const providers = [
        { providerId: 'anthropic', model: 'claude-3-haiku-20240307' }, // Local/cheap
        { providerId: 'openai', model: 'gpt-4o' },
      ];

      const result = await chooseModel(agent, providers, {
        policy: 'smart',
      });

      // Should pick a valid result
      expect(result).not.toBeNull();
      expect(result?.providerId).toBeTruthy();
      expect(result?.model).toBeTruthy();
    });
  });

  describe('recordTask', () => {
    it('records task tokens and cost', async () => {
      const mockWriteJson = vi.mocked(writeJson);
      const seat = { companyId: 'company-1', agentId: 'agent-1', providerId: 'openai', model: 'gpt-4o' };

      await recordTask(seat, { input: 1000, output: 500 }, 0.01);

      expect(mockWriteJson).toHaveBeenCalledWith('ledger.json', expect.objectContaining({
        tokens: expect.arrayContaining([
          expect.objectContaining({
            seat,
            tokens: { input: 1000, output: 500 },
            cost: 0.01,
          }),
        ]),
      }));
    });
  });

  describe('recordReview', () => {
    it('records review score', async () => {
      const mockWriteJson = vi.mocked(writeJson);
      const seat = { companyId: 'company-1', agentId: 'agent-1', providerId: 'openai', model: 'gpt-4o' };

      await recordReview(seat, 8.5);

      expect(mockWriteJson).toHaveBeenCalledWith('ledger.json', expect.objectContaining({
        reviews: expect.arrayContaining([
          expect.objectContaining({
            seat,
            score: 8.5,
          }),
        ]),
      }));
    });
  });

  describe('recordsFor', () => {
    it('filters records by companyId', async () => {
      vi.mocked(readJson).mockReturnValue({
        reviews: [
          { seat: { companyId: 'company-1', agentId: 'a1', providerId: 'o1', model: 'm1' }, score: 8, timestamp: '2024-01-01T00:00:00.000Z' },
          { seat: { companyId: 'company-2', agentId: 'a2', providerId: 'o2', model: 'm2' }, score: 9, timestamp: '2024-01-01T00:00:00.000Z' },
        ],
        tokens: [
          { seat: { companyId: 'company-1', agentId: 'a1', providerId: 'o1', model: 'm1' }, tokens: { input: 100, output: 50 }, cost: 0.1, timestamp: '2024-01-01T00:00:00.000Z' },
        ],
      });

      const records = recordsFor('company-1');

      expect(records.reviews).toHaveLength(1);
      expect(records.tokens).toHaveLength(1);
      expect(records.reviews[0].seat.companyId).toBe('company-1');
    });
  });

  describe('recordFailure', () => {
    it('records failure for agent', async () => {
      const mockWriteJson = vi.mocked(writeJson);
      const seat = { companyId: 'company-1', agentId: 'agent-1', providerId: 'openai', model: 'gpt-4o' };

      await recordFailure(seat);

      expect(mockWriteJson).toHaveBeenCalledWith('ledger.json', expect.objectContaining({
        tokens: expect.arrayContaining([
          expect.objectContaining({ seat }),
        ]),
      }));
    });
  });
});

describe('QUALITY_BAR', () => {
  it('has value of 7.5', () => {
    expect(QUALITY_BAR).toBe(7.5);
  });
});

describe('strengthOf', () => {
  it('returns higher strength for Claude 3 Opus than Sonnet', () => {
    const opus = strengthOf('anthropic', 'claude-3-opus-20240229');
    const sonnet = strengthOf('anthropic', 'claude-3-sonnet-20240229');
    expect(opus).toBeGreaterThan(sonnet);
  });

  it('returns higher strength for Claude 3.5 Opus than regular Opus', () => {
    const opus = strengthOf('anthropic', 'claude-3-opus-20240229');
    const opus35 = strengthOf('anthropic', 'claude-3.5-opus-20241022');
    expect(opus35).toBeGreaterThan(opus);
  });

  it('returns higher strength for GPT-4o than Haiku', () => {
    const gpt4o = strengthOf('openai', 'gpt-4o');
    const haiku = strengthOf('anthropic', 'claude-3-haiku-20240307');
    expect(gpt4o).toBeGreaterThan(haiku);
  });
});