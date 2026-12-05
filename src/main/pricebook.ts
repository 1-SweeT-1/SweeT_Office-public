/**
 * Pricing utilities for providers and models
 */
import type { ProviderPreset } from './providers/types';
import { presetById } from './providers/catalog';

/**
 * Published list prices in USD per million tokens, [input, output].
 * Ported from the original main bundle (as of 2026-11).
 */
export const PRICES: Record<string, [number, number]> = {
  'claude-fable-5-2': [8, 40],
  'claude-fable-5-1': [10, 50],
  'claude-fable-5': [10, 50],
  'claude-opus-5-5': [4, 20],
  'claude-opus-5': [5, 25],
  'claude-opus-4-8': [5, 25],
  'claude-opus-4-7': [5, 25],
  'claude-opus-4-6': [5, 25],
  'claude-sonnet-5-5': [2, 10],
  'claude-sonnet-5': [2, 10],
  'claude-sonnet-4-6': [3, 15],
  'claude-haiku-5-5': [0.1, 0.5],
  'claude-haiku-4-5': [1, 5],
};

/** Cache-read price per million tokens where published; otherwise a tenth of the input price. */
export const CACHE_READ_PRICES: Record<string, number> = {
  'claude-fable-5-2': 0.2,
  'claude-opus-5-5': 0.2,
  'claude-sonnet-5-5': 0.1,
};

/** Preferred default model per preset, first match that the account lists wins. */
export const PREFERRED_MODELS: Record<string, string[]> = {
  anthropic: [
    'claude-opus-5-5',
    'claude-sonnet-5-5',
    'claude-opus-5',
    'claude-sonnet-5',
  ],
};

/** Preferred economy model per preset. */
export const PREFERRED_FAST_MODELS: Record<string, string[]> = {
  anthropic: [
    'claude-sonnet-5-5',
    'claude-haiku-5-5',
    'claude-sonnet-5',
  ],
};

// Pricing data (USD per 1M tokens)
// Source: https://pricing.cohere.com/, https://openai.com/pricing, etc.
const PRICE_DB: Record<string, { input: number; output: number }> = {
  // Anthropic
  'anthropic:claude-3-opus-20240229': { input: 15.0, output: 75.0 },
  'anthropic:claude-3-sonnet-20240229': { input: 3.0, output: 15.0 },
  'anthropic:claude-3-haiku-20240307': { input: 0.25, output: 1.25 },
  'anthropic:claude-3.5-sonnet-20241022': { input: 3.0, output: 15.0 },
  'anthropic:claude-3-5-opus-20241022': { input: 15.0, output: 75.0 },

  // OpenAI
  'openai:gpt-4o': { input: 2.5, output: 10.0 },
  'openai:gpt-4o-mini': { input: 0.15, output: 0.6 },
  'openai:gpt-4-turbo': { input: 10.0, output: 30.0 },
  'openai:gpt-4': { input: 30.0, output: 60.0 },
  'openai:gpt-3.5-turbo': { input: 0.5, output: 1.5 },

  // Google Gemini (OpenAI compat pricing)
  'openai:google/gemini-pro': { input: 0.0005, output: 0.0005 }, // Gemini uses $0.0005/1K
  'openai:google/gemini-1.5-pro': { input: 0.007, output: 0.0285 }, // ~$7/$15 per 1M

  // Groq
  'openai:llama-3.1-70b-versatile': { input: 0.0, output: 0.0 }, // Free
  'openai:llama-3.1-8b-versatile': { input: 0.0, output: 0.0 }, // Free

  // Cerebras
  'openai:llama-3.1-70b': { input: 0.0, output: 0.0 }, // Free tier

  // OpenRouter
  'openai:qwen/qwen-2.5-coder-32b-72b-instruct': { input: 0.0, output: 0.0 },

  // Mistral
  'openai:mistral-large-latest': { input: 0.0, output: 0.0 },

  // SamSage/Nebius
  'openai:meta-llama-3.1-405b': { input: 0.15, output: 0.3 },

  // DeepSeek
  'openai:deepseek-coder-v2-lite': { input: 0.0, output: 0.0 },

  // xAI
  'openai:xai-robot-v1': { input: 1.5, output: 6.0 },

  // Together
  'openai:meta-llama/Llama-3.1-405B-FP8-Turbo': { input: 0.0, output: 0.0 },

  // Local models - free
  'openai:llama3:latest': { input: 0.0, output: 0.0 },
  'openai:meta-llama-3.1-8b-instruct': { input: 0.0, output: 0.0 },
};

// Price categories for ranking
enum PriceCategory {
  FREE = 0,
  CHEAP = 1,
  MODERATE = 2,
  EXPENSIVE = 3,
  VERY_EXPENSIVE = 4,
}

/**
 * Get price per 1M tokens for a provider/model
 */
export function priceOf(provider: string, model: string): { input: number; output: number } {
  const key = `${provider}:${model}`;

  // Check direct match
  if (PRICE_DB[key]) {
    return PRICE_DB[key]!;
  }

  // Check for partial matches (e.g., just model name)
  const modelKey = Object.keys(PRICE_DB).find(k => k.endsWith(`:${model}`) || k.includes(`/${model}`));
  if (modelKey && PRICE_DB[modelKey]) {
    return PRICE_DB[modelKey]!;
  }

  // Default to moderate pricing if unknown
  return { input: 0.5, output: 1.5 };
}

/**
 * Get price rank for a provider/model
 * Local/free models = 0
 * Otherwise weighted 3:1 input/output ratio
 */
export function priceRank(provider: string, model: string): number {
  const key = `${provider}:${model}`;

  // Local models are always rank 0
  const preset = presetById(key);
  if (preset?.local) {
    return 0;
  }

  const price = priceOf(provider, model);
  const weightedPrice = price.input * 3 + price.output;

  if (weightedPrice === 0) {
    return 0; // Free model
  }

  if (weightedPrice < 1) {
    return PriceCategory.CHEAP;
  }
  if (weightedPrice < 5) {
    return PriceCategory.MODERATE;
  }
  if (weightedPrice < 50) {
    return PriceCategory.EXPENSIVE;
  }

  return PriceCategory.VERY_EXPENSIVE;
}

/**
 * Get strength score for a provider/model
 * Based on context window, features, and reputation
 * Returns 0-100 score
 */
export function strengthOf(provider: string, model: string): number {
  const key = `${provider}:${model}`;
  const preset = presetById(key);

  if (!preset) {
    return 0;
  }

  // Base strength from known models
  const strengthMap: Record<string, number> = {
    'anthropic:claude-3-opus-20240229': 90,
    'anthropic:claude-3.5-opus-20241022': 95,
    'openai:gpt-4o': 88,
    'openai:gpt-4': 85,
    'openai:gpt-4o-mini': 75,
    'anthropic:claude-3-sonnet-20240229': 82,
    'anthropic:claude-3.5-sonnet-20241022': 85,
    'google:gemini-pro': 80,
    'google:gemini-1.5-pro': 80,
    'openrouter:qwen/qwen-2.5-coder-32b-72b-instruct': 78,
    'anthropic:claude-3-haiku-20240307': 65,
    'openai:gpt-3.5-turbo': 60,
  };

  // Also support alternate model name formats (e.g., claude-3-5 vs claude-3.5)
  const normalizedMap: Record<string, number> = {};
  for (const [k, v] of Object.entries(strengthMap)) {
    // Add alternate key with dots replaced by dashes (claude-3.5 -> claude-3-5)
    const normalized = k.replace(/(\d)\.(\d)/g, '$1-$2');
    if (normalized !== k) {
      normalizedMap[normalized] = v;
    }
  }
  const combinedMap = { ...strengthMap, ...normalizedMap };

  // Check for local models
  if (preset.local) {
    return 60; // Local models have moderate strength
  }

  // Look up in strength map and normalized map
  const mappedKey = Object.keys(combinedMap).find(k => k === key || k.includes(model));
  if (mappedKey) {
    return combinedMap[mappedKey]!;
  }

  // Check if preset has reasoning support (indicates higher capability)
  let baseStrength = 70;
  if (preset.supportsReasoning) {
    baseStrength += 5;
  }
  if (preset.supportsTools) {
    baseStrength += 3;
  }
  if (preset.contextWindow && preset.contextWindow > 100000) {
    baseStrength += 5;
  }
  if (preset.contextWindow && preset.contextWindow > 200000) {
    baseStrength += 3;
  }

  return Math.min(100, baseStrength);
}

/**
 * Estimate cost given usage and price (supports Anthropic cacheRead & cacheWrite)
 */
export function estimateCost(
  presetId: string,
  model: string,
  usage: { input: number; output: number; cacheRead?: number; cacheWrite?: number },
  price?: { input: number; output: number }
): number {
  if (presetId === 'ollama' || presetId === 'lmstudio') return 0;

  if (presetId === 'anthropic' && PRICES[model]) {
    const [inPrice, outPrice] = PRICES[model];
    const readPrice = CACHE_READ_PRICES[model] ?? inPrice * 0.1;
    const raw =
      (usage.input * inPrice +
        (usage.cacheWrite ?? 0) * inPrice * 1.25 +
        (usage.cacheRead ?? 0) * readPrice +
        usage.output * outPrice) /
      1_000_000;
    return Math.round(raw * 1_000_000) / 1_000_000;
  }

  const preset = presetById(presetId) || ({ providerId: 'openai' } as ProviderPreset);
  const p = price || priceOf(preset.providerId || 'openai', model);
  const readPrice = p.input * 0.1;
  const cost =
    (usage.input * p.input +
      (usage.cacheWrite ?? 0) * p.input * 1.25 +
      (usage.cacheRead ?? 0) * readPrice +
      usage.output * p.output) /
    1_000_000;

  return Math.round(cost * 1_000_000) / 1_000_000;
}