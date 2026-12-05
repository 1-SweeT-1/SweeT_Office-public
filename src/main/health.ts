/**
 * Health & Cooldown Tracker for providers and models
 */
import { readJson, writeJson } from './store';

export interface HealthRecord {
  lastFailure?: string; // ISO timestamp
  failureKind?: 'rate_limit' | 'auth' | 'overloaded' | 'out_of_credit' | 'context_overflow' | 'other';
  cooldownUntil?: string; // ISO timestamp
  failuresCount?: number;
  successCount?: number;
}

export interface HealthStore {
  providers: Record<string, HealthRecord>;
  models: Record<string, Record<string, HealthRecord>>; // providerId -> model -> HealthRecord
}

const DEFAULT_HEALTH: HealthStore = {
  providers: {},
  models: {},
};

const COOLDOWN_DURATION = {
  rate_limit: 60_000, // 1 minute
  auth: 0, // No cooldown for auth errors - immediate failure
  overloaded: 30_000, // 30 seconds
  out_of_credit: 300_000, // 5 minutes
  context_overflow: 0, // No cooldown - client error
  other: 60_000, // 1 minute
};

function getHealth(): HealthStore {
  return readJson<HealthStore>('health.json', DEFAULT_HEALTH);
}

async function saveHealth(health: HealthStore): Promise<void> {
  await writeJson('health.json', health);
}

/**
 * Get remaining time until cooldown expires for a provider/model
 */
export function restOf(providerId: string, model?: string): number {
  const health = getHealth();
  const now = Date.now();

  if (model) {
    const modelRecord = health.models[providerId]?.[model];
    if (modelRecord?.cooldownUntil) {
      const cooldownEnd = new Date(modelRecord.cooldownUntil).getTime();
      return Math.max(0, cooldownEnd - now);
    }
  } else {
    const providerRecord = health.providers[providerId];
    if (providerRecord?.cooldownUntil) {
      const cooldownEnd = new Date(providerRecord.cooldownUntil).getTime();
      return Math.max(0, cooldownEnd - now);
    }
  }

  return 0;
}

/**
 * Check if a provider/model is in cooldown
 */
export function isInCooldown(providerId: string, model?: string): boolean {
  return restOf(providerId, model) > 0;
}

/**
 * Record a failure for the given provider/model
 */
export async function recordFailureKind(
  provider: string,
  model: string,
  error: Error | string
): Promise<void> {
  const health = getHealth();
  const now = new Date().toISOString();
  const errorMsg = typeof error === 'string' ? error : error.message;

  // Determine failure kind
  let failureKind: HealthStore['providers'][string]['failureKind'] = 'other';

  if (errorMsg.includes('429') || errorMsg.includes('rate limit') || errorMsg.includes('Rate limit')) {
    failureKind = 'rate_limit';
  } else if (errorMsg.includes('401') || errorMsg.includes('403') || errorMsg.includes('Unauthorized') || errorMsg.includes('Forbidden')) {
    failureKind = 'auth';
  } else if (errorMsg.includes('503') || errorMsg.includes('502') || errorMsg.includes('500') || errorMsg.includes('overloaded')) {
    failureKind = 'overloaded';
  } else if (errorMsg.includes('out of credit') || errorMsg.includes('credit')) {
    failureKind = 'out_of_credit';
  } else if (errorMsg.includes('context') || errorMsg.includes('tokens') && errorMsg.includes('exceed')) {
    failureKind = 'context_overflow';
  }

  // Update model record
  if (!health.models[provider]) {
    health.models[provider] = {};
  }
  if (!health.models[provider][model]) {
    health.models[provider][model] = {};
  }

  const modelRecord = health.models[provider][model];
  modelRecord.lastFailure = now;
  modelRecord.failureKind = failureKind;
  modelRecord.failuresCount = (modelRecord.failuresCount || 0) + 1;

  // Set cooldown if applicable
  if (failureKind !== 'auth' && failureKind !== 'context_overflow') {
    const cooldownMs = COOLDOWN_DURATION[failureKind] || 60_000;
    const cooldownEnd = new Date(Date.now() + cooldownMs).toISOString();
    modelRecord.cooldownUntil = cooldownEnd;
  }

  await saveHealth(health);
}

/**
 * Record a success for the given provider/model
 */
export async function recordSuccess(providerId: string, model: string): Promise<void> {
  const health = getHealth();

  // Update model record
  if (!health.models[providerId]) {
    health.models[providerId] = {};
  }
  if (!health.models[providerId][model]) {
    health.models[providerId][model] = {};
  }

  const modelRecord = health.models[providerId][model];
  modelRecord.successCount = (modelRecord.successCount || 0) + 1;

  // Clear cooldown on success
  modelRecord.cooldownUntil = undefined;
  modelRecord.lastFailure = undefined;

  await saveHealth(health);
}

/**
 * Clear all cooldown records for a provider
 */
export async function clearProvider(providerId: string): Promise<void> {
  const health = getHealth();

  delete health.providers[providerId];
  if (health.models[providerId]) {
    // Clear cooldowns but keep failure counts
    for (const model of Object.keys(health.models[providerId])) {
      delete health.models[providerId][model].cooldownUntil;
      delete health.models[providerId][model].lastFailure;
    }
  }

  await saveHealth(health);
}

/**
 * Get failure kind for a provider/model
 */
export function getFailureKind(providerId: string, model: string): HealthStore['providers'][string]['failureKind'] | undefined {
  const health = getHealth();
  return health.models[providerId]?.[model]?.failureKind;
}

/**
 * Get failures count for a provider/model
 */
export function getFailuresCount(providerId: string, model: string): number {
  const health = getHealth();
  return health.models[providerId]?.[model]?.failuresCount || 0;
}