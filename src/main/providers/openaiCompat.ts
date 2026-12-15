/**
 * OpenAI-Compatible Provider Adapter
 * Used for: OpenAI, Google Gemini (via OpenAI compat), Groq, Cerebras, OpenRouter, Mistral, SamSage, DeepSeek, xAI, Together, Ollama, LM Studio
 */
import type { ProviderConfig, ConversationResult, ToolCall } from './types';

export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export function classifyProviderError(
  err: unknown,
  status?: number,
  retryAfter?: string | null,
  baseUrl?: string,
  timeoutSec?: number,
  phase?: 'first_token' | 'idle' | 'connect'
): Error {
  const hostPort = (() => {
    try {
      const u = new URL(baseUrl || 'https://api.openai.com/v1');
      return u.host || u.hostname;
    } catch {
      return baseUrl || 'provider';
    }
  })();

  if (status !== undefined) {
    if (status === 401 || status === 403) {
      return new Error(`Authentication failed (HTTP ${status}) — check your API key`);
    }
    if (status === 404) {
      return new Error(`Endpoint not found (HTTP 404) — check the base URL path (e.g. /v1)`);
    }
    if (status === 429) {
      const ra = retryAfter ? ` (Retry-After: ${retryAfter}s)` : '';
      return new Error(`Rate limited (HTTP 429)${ra}`);
    }
    if (status >= 500) {
      return new Error(`Provider server error (HTTP ${status})`);
    }
    return new Error(`HTTP ${status}`);
  }

  const msg = err instanceof Error ? err.message : String(err || '');
  const causeAny = (err as any)?.cause;
  const causeCode =
    causeAny?.code ||
    (err as any)?.code ||
    (Array.isArray(causeAny?.errors) ? causeAny.errors.map((e: any) => e?.code).join(',') : '');
  if (/ECONNREFUSED/i.test(causeCode) || /ECONNREFUSED|fetch failed/i.test(msg)) {
    return new Error(`Cannot reach ${hostPort}, is the server running?`);
  }
  if (causeCode === 'ENOTFOUND' || /ENOTFOUND/i.test(msg)) {
    return new Error(`Cannot resolve host ${hostPort}`);
  }
  if ((err as any)?.name === 'AbortError' || /abort|timed out|timeout/i.test(msg)) {
    if (phase === 'idle') {
      return new Error(`Stream stalled (no token for ${timeoutSec ?? 120}s)`);
    }
    if (phase === 'first_token') {
      return new Error(`No response in ${timeoutSec ?? 90}s`);
    }
    return new Error(`Connection timed out after ${timeoutSec ?? 10}s`);
  }
  return err instanceof Error ? err : new Error(msg || 'Unknown provider error');
}

export async function testConnection(cfg: ProviderConfig, timeoutMs = 10000): Promise<void> {
  const baseUrl = (cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (cfg.apiKey) {
    headers['Authorization'] = `Bearer ${cfg.apiKey}`;
  }

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const response = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      headers,
      signal: ac.signal,
    });

    if (!response.ok) {
      throw classifyProviderError(null, response.status, response.headers.get('retry-after'), baseUrl);
    }
  } catch (err) {
    if (err instanceof Error && /^(Authentication|Endpoint|Rate limited|Provider server|HTTP \d+)/.test(err.message)) {
      throw err;
    }
    throw classifyProviderError(err, undefined, null, baseUrl, Math.round(timeoutMs / 1000), 'connect');
  } finally {
    clearTimeout(timer);
  }
}

function normalizeModelId(modelId: string, baseUrl?: string): string {
  const trimmed = String(modelId || '').trim();
  if (!trimmed) return trimmed;
  if (baseUrl && /generativelanguage\.googleapis\.com/i.test(baseUrl)) {
    return trimmed.replace(/^models\//i, '');
  }
  return trimmed;
}

export async function listModels(cfg: ProviderConfig): Promise<string[]> {
  const baseUrl = cfg.baseUrl || 'https://api.openai.com/v1';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (cfg.apiKey) {
    headers['Authorization'] = `Bearer ${cfg.apiKey}`;
  }

  try {
    const response = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      headers,
    });

    if (!response.ok) {
      throw new Error(`Failed to list models: ${response.status}`);
    }

    const data = await response.json();
    return (data.data || []).map((m: { id: string }) => normalizeModelId(m.id, baseUrl));
  } catch {
    // Return default models if the endpoint fails
    return getFallbackModels(cfg.providerId || 'openai');
  }
}

function getFallbackModels(providerId: string): string[] {
  const fallback: Record<string, string[]> = {
    openai: [
      'gpt-4o',
      'gpt-4o-mini',
      'gpt-4-turbo',
      'gpt-4',
      'gpt-3.5-turbo',
    ],
    google: [
      'google/gemini-pro',
      'google/gemini-1.5-pro',
      'google/gemini-1.5-flash',
    ],
    groq: [
      'llama-3.1-70b-versatile',
      'llama-3.1-8b-versatile',
      'mixtral-8x7b-32b-instruct',
    ],
    ollama: ['llama3:latest', 'phi:latest', 'mistral:latest'],
    lmstudio: [],
  };

  if (providerId === 'ollama') {
    return ['llama3:latest', 'phi:latest', 'mistral:latest'];
  }

  if (providerId === 'lmstudio') {
    return [];
  }

  return fallback[providerId] || fallback.openai;
}

export function createConversation(opts: {
  cfg: ProviderConfig;
  systemPrompt?: string;
  maxTokens?: number;
  temperature?: number;
  stream: boolean;
  firstTokenTimeoutMs?: number;
  idleTimeoutMs?: number;
  initialMessages?: Array<{ role: 'user' | 'assistant'; content: string }>;
  onDelta?: (partialText: string) => void;
}): {
  send: (params: {
    user: string;
    images?: string[];
    tools?: Record<string, ToolDefinition>;
    toolResults?: Array<{ toolCallId: string; name?: string; content: string }>;
    signal?: AbortSignal;
  }) => Promise<ConversationResult>;
} {
  const { cfg, systemPrompt, maxTokens, temperature, stream, onDelta } = opts;
  const baseUrl = (cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');

  const seedMessages: Array<{
    role: 'user' | 'assistant' | 'system' | 'tool';
    content: string | Array<{ type: string; text?: string; image_url?: { url: string } }>;
    tool_calls?: ToolCall[];
    tool_call_id?: string;
    name?: string;
  }> = [];

  if (Array.isArray(opts.initialMessages)) {
    for (const m of opts.initialMessages) {
      if (!m?.content) continue;
      seedMessages.push({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content),
      });
    }
  }

  const conversation: {
    id: string;
    messages: typeof seedMessages;
    toolDefinitions: Record<string, ToolDefinition>;
    toolCalls: ToolCall[];
    toolResults: Array<{ id: string; content: string; error?: string }>;
  } = {
    id: `conv_${Date.now()}`,
    messages: seedMessages,
    toolDefinitions: {},
    toolCalls: [],
    toolResults: [],
  };

  return {
    send: async (params: {
      user: string;
      images?: string[];
      tools?: Record<string, ToolDefinition>;
      toolResults?: Array<{ toolCallId: string; name?: string; content: string }>;
      signal?: AbortSignal;
    }): Promise<ConversationResult> => {
      const { user, images, tools, toolResults, signal: callerSignal } = params;

      if (Array.isArray(toolResults) && toolResults.length > 0) {
        for (const tr of toolResults) {
          conversation.messages.push({
            role: 'tool',
            tool_call_id: tr.toolCallId,
            ...(tr.name ? { name: tr.name } : {}),
            content: tr.content,
          });
        }
      } else {
        // Build user message content
        const content: Array<{ type: string; text?: string; image_url?: { url: string } }> = [];

        if (images && images.length > 0) {
          for (const img of images) {
            content.push({
              type: 'image_url',
              image_url: { url: `data:image/jpeg;base64,${img}` },
            });
          }
        }
        content.push({ type: 'text', text: user });
        conversation.messages.push({ role: 'user', content });
      }

      // Store or clear tools provided for this turn
      if (tools) {
        conversation.toolDefinitions = tools;
      } else if ('tools' in params) {
        conversation.toolDefinitions = {};
      }

      // Build request body
      const requestBody: Record<string, unknown> = {};

      // Add system prompt once into messages for consistent OpenAI-compatible behavior across all models
      const modelName = normalizeModelId(cfg.defaultModel || 'gpt-4o', baseUrl);

      if (cfg.local && !systemPrompt) {
        // Local models often don't need system prompt
      } else if (systemPrompt && !conversation.messages.some(m => m.role === 'system')) {
        conversation.messages.unshift({ role: 'system', content: systemPrompt });
      }

      requestBody.model = modelName;
      requestBody.max_tokens = maxTokens || 4096;
      requestBody.temperature = temperature ?? 0.7;
      requestBody.messages = conversation.messages;
      requestBody.stream = stream;
      if (/^https?:\/\/(127\.0\.0\.1|localhost|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(baseUrl)) {
        requestBody.presence_penalty = 0.45;
        requestBody.repeat_penalty = 1.10;
        requestBody.repeat_last_n = 96;
      }

      // Include tools if defined
      if (Object.keys(conversation.toolDefinitions).length > 0) {
        requestBody.tools = Object.values(conversation.toolDefinitions);
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };

      if (cfg.apiKey) {
        headers['Authorization'] = `Bearer ${cfg.apiKey}`;
      }

      const startedAt = Date.now();
      const isExtendedModel = modelName === 'auto' || modelName === 'fusion' || Boolean(cfg.local);
      const firstTokenTimeoutMs = opts.firstTokenTimeoutMs ?? (isExtendedModel ? 300_000 : 90_000);
      const idleTimeoutMs = opts.idleTimeoutMs ?? 120_000;

      const reqController = new AbortController();
      let timeoutPhase: 'first_token' | 'idle' | null = null;
      let cancelledByCaller = Boolean(callerSignal?.aborted);

      const onCallerAbort = () => {
        cancelledByCaller = true;
        reqController.abort();
      };
      if (callerSignal) {
        if (callerSignal.aborted) {
          throw new Error('Run cancelled');
        }
        callerSignal.addEventListener('abort', onCallerAbort, { once: true });
      }

      let activeTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
        timeoutPhase = 'first_token';
        reqController.abort();
      }, firstTokenTimeoutMs);

      const resetIdleTimer = () => {
        if (activeTimer) clearTimeout(activeTimer);
        activeTimer = setTimeout(() => {
          timeoutPhase = 'idle';
          reqController.abort();
        }, idleTimeoutMs);
      };

      try {
        const MAX_TRANSIENT_RETRIES = 2;
        let response!: Response;
        for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt++) {
          try {
            response = await fetch(`${baseUrl}/chat/completions`, {
              method: 'POST',
              headers,
              body: JSON.stringify(requestBody),
              signal: reqController.signal,
            });
          } catch (err) {
            if (cancelledByCaller) throw new Error('Run cancelled');
            throw classifyProviderError(
              err,
              undefined,
              null,
              baseUrl,
              Math.round((timeoutPhase === 'idle' ? idleTimeoutMs : firstTokenTimeoutMs) / 1000),
              timeoutPhase || 'first_token'
            );
          }

          if (!response.ok) {
            if ((response.status === 502 || response.status === 503) && attempt < MAX_TRANSIENT_RETRIES) {
              const delayMs = 500 * (attempt + 1);
              await new Promise<void>((resolve, reject) => {
                const t = setTimeout(resolve, delayMs);
                reqController.signal.addEventListener(
                  'abort',
                  () => {
                    clearTimeout(t);
                    reject(new Error('Run cancelled'));
                  },
                  { once: true }
                );
              });
              continue;
            }
            throw classifyProviderError(
              null,
              response.status,
              response.headers.get('retry-after'),
              baseUrl
            );
          }
          break;
        }

        if (stream && response.body) {
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let sseBuffer = '';
          let fullText = '';
          const toolCallsByIndex = new Map<number, ToolCall>();
          let actualModel: string | undefined;
          let firstTokenAt: number | undefined;
          let sawDone = false;
          let usageInput = 0;
          let usageOutput = 0;

          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;

              if (firstTokenAt === undefined) {
                firstTokenAt = Date.now();
              }
              resetIdleTimer();

              sseBuffer += decoder.decode(value, { stream: true });
              const rawLines = sseBuffer.split('\n');
              sseBuffer = rawLines.pop() ?? '';
              const lines = rawLines.filter(l => l.trim().startsWith('data: '));

              for (const line of lines) {
                const data = line.slice(6).trim();
                if (data === '[DONE]') {
                  sawDone = true;
                  continue;
                }

                let parsed: any;
                try {
                  parsed = JSON.parse(data);
                } catch {
                  throw new Error('Malformed stream chunk from provider');
                }

                if (typeof parsed.model === 'string' && parsed.model) {
                  actualModel = parsed.model;
                }
                if (parsed.usage) {
                  if (typeof parsed.usage.prompt_tokens === 'number') usageInput = parsed.usage.prompt_tokens;
                  if (typeof parsed.usage.completion_tokens === 'number') usageOutput = parsed.usage.completion_tokens;
                }

                const delta = parsed.choices?.[0]?.delta;
                if (delta?.content) {
                  fullText += delta.content;
                  if (onDelta) {
                    onDelta(fullText);
                  }
                }

                if (delta?.tool_calls) {
                  for (const tc of delta.tool_calls) {
                    const idx = typeof tc.index === 'number' ? tc.index : 0;
                    let entry = toolCallsByIndex.get(idx);
                    if (!entry) {
                      entry = {
                        id: tc.id || `call_${idx}`,
                        type: 'function',
                        function: { name: '', arguments: '' },
                      };
                      toolCallsByIndex.set(idx, entry);
                    }
                    if (tc.id) entry.id = tc.id;
                    if (tc.function?.name) entry.function.name += tc.function.name;
                    if (tc.function?.arguments) entry.function.arguments += tc.function.arguments;
                  }
                }
              }
            }
          } catch (err) {
            try {
              await reader.cancel();
            } catch {
              // ignore
            }
            if (cancelledByCaller) throw new Error('Run cancelled');
            if (timeoutPhase) {
              const ms = timeoutPhase === 'idle' ? idleTimeoutMs : firstTokenTimeoutMs;
              throw classifyProviderError(err, undefined, null, baseUrl, Math.round(ms / 1000), timeoutPhase);
            }
            throw err;
          }

          const turnToolCalls: ToolCall[] = Array.from(toolCallsByIndex.entries())
            .sort(([a], [b]) => a - b)
            .map(([idx, tc]) => ({
              ...tc,
              id: tc.id || `call_${idx}`,
            }))
            .filter((tc) => Boolean(tc.function.name));

          conversation.toolCalls = turnToolCalls;

          if (!sawDone && fullText === '' && turnToolCalls.length === 0) {
            throw new Error('Provider closed stream early with empty response');
          }

          conversation.messages.push({
            role: 'assistant',
            content: fullText,
            ...(turnToolCalls.length > 0 ? { tool_calls: turnToolCalls } : {}),
          });
          const durationMs = Date.now() - startedAt;
          const ttftMs = firstTokenAt !== undefined ? firstTokenAt - startedAt : durationMs;

          return {
            text: fullText,
            usage: { input: usageInput, output: usageOutput || fullText.length },
            toolCalls: turnToolCalls.length > 0 ? turnToolCalls : undefined,
            actualModel,
            ttftMs,
            durationMs,
          };
        } else {
          const data = await response.json();
          const durationMs = Date.now() - startedAt;
          const message = data.choices?.[0]?.message || {};

          let text = '';
          if (typeof message.content === 'string') {
            text = message.content;
          } else if (Array.isArray(message.content)) {
            text = message.content.map((c: { type: string; text?: string }) => c.text || '').join('');
          }

          const toolCalls: ToolCall[] = [];
          if (message.tool_calls) {
            for (const tc of message.tool_calls) {
              toolCalls.push({
                id: tc.id || `call_${Date.now()}`,
                type: 'function',
                function: {
                  name: tc.function.name,
                  arguments: tc.function.arguments,
                },
              });
            }
          }
          conversation.toolCalls = toolCalls;
          conversation.messages.push({
            role: 'assistant',
            content: text || '',
            ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
          });

          return {
            text,
            usage: {
              input: data.usage?.prompt_tokens || 0,
              output: data.usage?.completion_tokens || text.length,
            },
            toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
            actualModel: typeof data.model === 'string' ? data.model : undefined,
            ttftMs: durationMs,
            durationMs,
          };
        }
      } finally {
        if (activeTimer) clearTimeout(activeTimer);
        if (callerSignal) {
          callerSignal.removeEventListener('abort', onCallerAbort);
        }
      }
    },
  };
}

export async function sendToolResults(
  cfg: ProviderConfig,
  _conversationId: string,
  toolCallId: string,
  toolName: string,
  result: string,
  opts: { systemPrompt?: string; maxTokens?: number; temperature?: number; stream: boolean; toolDefinitions?: Record<string, ToolDefinition> }
): Promise<ConversationResult> {
  const baseUrl = cfg.baseUrl || 'https://api.openai.com/v1';

  const requestBody: Record<string, unknown> = {};

  if (opts.systemPrompt) {
    requestBody.messages = [
      { role: 'system', content: opts.systemPrompt },
      { role: 'tool', content: `[${toolName}] ${result}`, name: toolName, tool_call_id: toolCallId },
    ];
  } else {
    requestBody.messages = [
      { role: 'tool', content: `[${toolName}] ${result}`, name: toolName, tool_call_id: toolCallId },
    ];
  }

  const modelName = normalizeModelId(cfg.defaultModel || 'gpt-4o', baseUrl);

  requestBody.model = modelName;
  requestBody.max_tokens = opts.maxTokens || 4096;
  requestBody.temperature = opts.temperature ?? 0.7;
  requestBody.stream = opts.stream;
  if (/^https?:\/\/(127\.0\.0\.1|localhost|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(baseUrl)) {
    requestBody.presence_penalty = 0.45;
    requestBody.repeat_penalty = 1.10;
    requestBody.repeat_last_n = 96;
  }

  // Include tools if defined
  if (opts.toolDefinitions && Object.keys(opts.toolDefinitions).length > 0) {
    requestBody.tools = Object.values(opts.toolDefinitions);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (cfg.apiKey) {
    headers['Authorization'] = `Bearer ${cfg.apiKey}`;
  }

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`API error: ${response.status} ${errText}`);
  }

  const data = await response.json();
  const message = data.choices?.[0]?.message || {};
  const text = typeof message.content === 'string' ? message.content : '';

  return {
    text,
    usage: {
      input: data.usage?.prompt_tokens || 0,
      output: data.usage?.completion_tokens || text.length,
    },
  };
}

export function toAppError(err: Error, _secretsToRedact: string[] = []): string {
  const msg = err.message;

  // Redact API keys
  let safeMsg = msg;
  for (const secret of _secretsToRedact) {
    if (secret) {
      safeMsg = safeMsg.replace(secret, '[REDACTED]');
    }
  }

  // Generic error messages
  if (msg.includes('401') || msg.includes('Unauthorized')) {
    return 'Authentication failed - please check your API key';
  }
  if (msg.includes('403') || msg.includes('Forbidden')) {
    return 'Access denied - insufficient permissions';
  }
  if (msg.includes('429') || msg.includes('rate limit')) {
    return 'Rate limit exceeded - please try again later';
  }
  if (msg.includes('400')) {
    return 'Invalid request - check your parameters';
  }

  return safeMsg;
}