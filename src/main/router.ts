/**
 * Smart Model Router for SweeT Office
 */
import { readJson, writeJson } from './store';
import { presetById, PRESETS } from './providers/catalog';
import { strengthOf, priceRank } from './pricebook';
import { isInCooldown, getFailuresCount } from './health';
import type { ProviderPreset } from './providers/types';

export const QUALITY_BAR = 7.5;

export interface Seat {
  companyId: string;
  agentId: string;
  providerId: string;
  model: string;
}

export interface LedgerEntry {
  seat: Seat;
  tokens: { input: number; output: number };
  cost: number;
  score?: number;
  timestamp: string;
}

export interface ReviewEntry {
  seat: Seat;
  score: number;
  timestamp: string;
}

export interface LedgerStore {
  reviews: ReviewEntry[];
  tokens: LedgerEntry[];
}

const DEFAULT_LEDGER: LedgerStore = {
  reviews: [],
  tokens: [],
};

function getLedger(): LedgerStore {
  const raw = readJson<Partial<LedgerStore>>('ledger.json', DEFAULT_LEDGER);
  return {
    reviews: Array.isArray(raw?.reviews) ? raw.reviews : [],
    tokens: Array.isArray(raw?.tokens) ? raw.tokens : [],
  };
}

async function saveLedger(ledger: LedgerStore): Promise<void> {
  await writeJson('ledger.json', ledger);
}

/**
 * Record a task execution (tokens and cost)
 */
export async function recordTask(seat: Seat, tokens: { input: number; output: number }, cost: number): Promise<void> {
  const ledger = getLedger();
  const entry: LedgerEntry = {
    seat,
    tokens,
    cost,
    timestamp: new Date().toISOString(),
  };
  ledger.tokens.push(entry);
  await saveLedger(ledger);
}

/**
 * Record a review/score for an agent's output
 */
export async function recordReview(seat: Seat, score: number): Promise<void> {
  const ledger = getLedger();
  const entry: ReviewEntry = {
    seat,
    score,
    timestamp: new Date().toISOString(),
  };
  ledger.reviews.push(entry);
  await saveLedger(ledger);
}

/**
 * Record a failure for an agent
 */
export async function recordFailure(seat: Seat): Promise<void> {
  // Increment failure count in health
  const ledger = getLedger();
  const entry: LedgerEntry = {
    seat,
    tokens: { input: 0, output: 0 },
    cost: 0,
    timestamp: new Date().toISOString(),
  };
  ledger.tokens.push(entry);
  await saveLedger(ledger);
}

/**
 * Get all records for a company
 */
export function recordsFor(companyId: string): LedgerStore {
  const ledger = getLedger();
  return {
    reviews: ledger.reviews.filter(r => r.seat.companyId === companyId),
    tokens: ledger.tokens.filter(t => t.seat.companyId === companyId),
  };
}

/**
 * Calculate average quality score for a provider/model
 */
function avgQuality(seat: Seat): number {
  const ledger = getLedger();
  const reviews = ledger.reviews.filter(r => r.seat.providerId === seat.providerId && r.seat.model === seat.model);

  if (reviews.length === 0) {
    return 0;
  }

  const sum = reviews.reduce((acc, r) => acc + r.score, 0);
  return sum / reviews.length;
}

/**
 * Choose a model based on policy and available providers
 */
export async function chooseModel(
  agent: { id: string; name?: string; roleId?: string; providerId?: string; model?: string },
  usableProviders: Array<{ providerId: string; model: string; apiKey?: string; baseUrl?: string }>,
  options: {
    pinnedModel?: string;
    policy?: 'quality' | 'economy' | 'smart';
    escalate?: boolean;
  } = {}
): Promise<{ providerId: string; model: string } | null> {
  const { pinnedModel, policy = 'smart', escalate } = options;

  // 1. If pinned model is set, use it
  if (pinnedModel) {
    const [pinnedProviderId, pinnedModelName] = pinnedModel.split(':');
    const isAvailable = usableProviders.some(p => p.providerId === pinnedProviderId && p.model === pinnedModelName);
    if (isAvailable) {
      return { providerId: pinnedProviderId, model: pinnedModelName };
    }
  }

  // Filter out models in cooldown
  const availableProviders = usableProviders.filter(p => !isInCooldown(p.providerId, p.model));

  if (availableProviders.length === 0) {
    return null;
  }

  // Build list of candidates with their metrics
  const candidates = availableProviders.map(p => {
    const preset = presetById(`${p.providerId}:${p.model}`);
    const strength = strengthOf(p.providerId, p.model);
    const quality = avgQuality({ companyId: 'current', agentId: agent.id, providerId: p.providerId, model: p.model });
    const priceRankValue = priceRank(p.providerId, p.model);

    return {
      providerId: p.providerId,
      model: p.model,
      preset,
      strength,
      // Only use strength as proxy if quality is exactly 0 (no reviews yet)
      quality: quality > 0 ? quality : 0,
      priceRank: priceRankValue,
      failures: getFailuresCount(p.providerId, p.model),
    };
  });

  // Sort by policy
  let sorted = candidates;

  if (policy === 'quality') {
    // Quality-first: highest quality score, then cheapest
    sorted = candidates.sort((a, b) => {
      if (b.quality !== a.quality) return b.quality - a.quality;
      return a.priceRank - b.priceRank;
    });
  } else if (policy === 'economy') {
    // Economy-first: cheapest that meets quality bar
    const meetsBar = candidates.filter(c => (c.quality >= QUALITY_BAR || c.quality === 0));
    sorted = [...meetsBar, ...candidates.filter(c => !meetsBar.includes(c))].sort((a, b) => a.priceRank - b.priceRank);
  } else if (policy === 'smart') {
    // Smart: cheapest proven model >= QUALITY_BAR, or escalate if needed
    const provenGood = candidates.filter(c => c.quality >= QUALITY_BAR);
    const provenCheap = [...provenGood].sort((a, b) => a.priceRank - b.priceRank);

    if (escalate) {
      // Escalate to strongest proven model when escalate flag is set
      if (provenCheap.length > 0) {
        sorted = [...provenGood].sort((a, b) => b.strength - a.strength);
      } else {
        // No proven models, escalate to strongest available
        sorted = candidates.sort((a, b) => b.strength - a.strength);
      }
    } else if (provenCheap.length > 0) {
      sorted = provenCheap;
    } else {
      // Fall back to most balanced
      sorted = candidates.sort((a, b) => {
        const diff = a.quality - b.quality;
        if (Math.abs(diff) > 0.5) return -diff;
        return a.priceRank - b.priceRank;
      });
    }
  }

  if (sorted.length === 0) {
    return null;
  }

  const chosen = sorted[0];
  return { providerId: chosen.providerId, model: chosen.model };
}

/**
 * Get all available presets
 */
export function allPresets(): ProviderPreset[] {
  return PRESETS;
}

/**
 * Get proven models (those with quality >= QUALITY_BAR)
 */
export function provenModels(): Array<{ providerId: string; model: string; quality: number }> {
  const ledger = getLedger();
  const modelScores = new Map<string, number>();

  // Calculate average quality per model from reviews
  ledger.reviews.forEach(r => {
    const key = `${r.seat.providerId}:${r.seat.model}`;
    const current = modelScores.get(key) || 0;
    modelScores.set(key, (current + r.score) / 2);
  });

  const proven: Array<{ providerId: string; model: string; quality: number }> = [];

  for (const preset of PRESETS) {
    const key = `${preset.providerId}:${preset.model}`;
    const quality = modelScores.get(key) || 0;
    if (quality >= QUALITY_BAR) {
      proven.push({ providerId: preset.providerId, model: preset.model, quality });
    }
  }

  return proven;
}