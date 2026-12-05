/**
 * Provider Adapters Index
 */
import * as anthropicAdapter from './anthropic';
import * as openaiCompatAdapter from './openaiCompat';

export { PRESETS, presetById } from './catalog';

export type ProviderKind = 'anthropic' | 'openai-compat';

export interface ProviderAdapter {
  testConnection(cfg: import('./types').ProviderConfig): Promise<void>;
  listModels(cfg: import('./types').ProviderConfig): Promise<string[]>;
  createConversation(opts: {
    cfg: import('./types').ProviderConfig;
    systemPrompt?: string;
    maxTokens?: number;
    temperature?: number;
    stream: boolean;
  }): {
    send: (params: { user: string; images?: string[]; tools?: Record<string, import('./openaiCompat').ToolDefinition> }) => Promise<import('./types').ConversationResult>;
  };
  toAppError(err: Error, secretsToRedact?: string[]): string;
}

export type { ProviderConfig, ConversationResult } from './types';

export function adapterFor(kind: ProviderKind): ProviderAdapter {
  switch (kind) {
    case 'anthropic':
      return anthropicAdapter as unknown as ProviderAdapter;
    case 'openai-compat':
      return openaiCompatAdapter as unknown as ProviderAdapter;
    default:
      throw new Error(`Unknown provider kind: ${kind}`);
  }
}
