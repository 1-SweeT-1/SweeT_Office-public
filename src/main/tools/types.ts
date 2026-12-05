/**
 * Tool types for SweeT Office
 */
export type ToolCategory = 'web' | 'files' | 'net' | 'repos' | 'media' | 'stock' | 'kie' | 'skills';

export interface ToolDefinition {
  id: string;
  name: string;
  description: string;
  category: ToolCategory;
  inputSchema: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  required?: string[];
  optional?: string[];
  hidden?: boolean;
  readonly?: boolean;
  async?: boolean;
  timeout?: number;
  retry?: number;
  enabled?: boolean;
  untrusted?: boolean;
  risk?: 'safe' | 'medium' | 'high';
}

export interface ToolKey {
  id: string;
  providerId: string;
  apiKey: string;
  active: boolean;
  lastUsed?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ToolResult {
  success: boolean;
  data?: unknown;
  error?: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
  duration?: number;
  timestamp: string;
}

export interface ToolRegistry {
  [key: string]: ToolDefinition;
}

export interface ToolStore {
  [key: string]: {
    keyId: string;
    lastUsed: string;
    requestCount: number;
  };
}