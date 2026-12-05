/**
 * Provider types for SweeT Office
 */
export type ProviderType = 'openai' | 'anthropic' | 'custom';

export interface ToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface ProviderConfig {
  id: string;
  name: string;
  type: ProviderType;
  providerId?: string;
  baseUrl?: string;
  apiKey?: string;
  defaultHeaders?: Record<string, string>;
  defaultModel?: string;
  contextWindow?: number;
  supportsStreaming?: boolean;
  supportsImages?: boolean;
  supportsTools?: boolean;
  supportsReasoning?: boolean;
  local?: boolean;
  requiresKey?: boolean;
}

export interface ConversationResult {
  text: string;
  usage: {
    input: number;
    output: number;
    cacheRead?: number;
    cacheWrite?: number;
  };
  toolCalls?: ToolCall[];
  actualModel?: string;
  ttftMs?: number;
  durationMs?: number;
}

export interface ProviderInstance {
  id: string;
  name: string;
  type: ProviderType;
  baseUrl?: string;
  apiKey: string;
  isEnabled: boolean;
  lastUsed?: string;
  config?: ProviderConfig;
}

export interface ProviderPreset {
  id: string;
  name: string;
  providerId: string;
  model: string;
  contextWindow?: number;
  temperature?: number;
  maxTokens?: number;
  supportsStreaming?: boolean;
  supportsImages?: boolean;
  supportsTools?: boolean;
  supportsReasoning?: boolean;
  reasoningEstimate?: number;
  local?: boolean;
  requiresKey?: boolean;
  baseUrl?: string;
  editableBaseUrl?: boolean;
}