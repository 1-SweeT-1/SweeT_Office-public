/**
 * Token usage information
 */
export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  reasoningTokens?: number;
  totalTokens: number;
}

/**
 * Model pricing information
 */
export interface ModelPrice {
  inputPerToken: number;
  outputPerToken: number;
  reasoningPerToken?: number;
  currency: string;
}

/**
 * Token usage with pricing
 */
export interface TokenCost {
  usage: TokenUsage;
  prices: ModelPrice;
  totalCost: number;
}

/**
 * Calculate cost from usage and prices
 */
export function calculateCost(usage: TokenUsage, prices: ModelPrice): number {
  let cost = usage.inputTokens * prices.inputPerToken;
  cost += usage.outputTokens * prices.outputPerToken;
  if (usage.reasoningTokens && prices.reasoningPerToken) {
    cost += usage.reasoningTokens * prices.reasoningPerToken;
  }
  return cost;
}

/**
 * Get total tokens from usage
 */
export function getTotalTokens(usage: TokenUsage): number {
  return usage.totalTokens ?? usage.inputTokens + usage.outputTokens;
}