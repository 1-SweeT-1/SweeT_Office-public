/**
 * Anthropic Provider Adapter
 */
import type { ProviderConfig, ConversationResult } from './types';

export async function testConnection(cfg: ProviderConfig): Promise<void> {
  const baseUrl = cfg.baseUrl || 'https://api.anthropic.com';
  const response = await fetch(`${baseUrl}/v1/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': cfg.apiKey || '',
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-3Haiku-20240307',
      max_tokens: 1,
      messages: [{ role: 'user', content: 'Hello' }],
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`testConnection failed: ${response.status} ${err}`);
  }
}

export async function listModels(_cfg: ProviderConfig): Promise<string[]> {
  // Anthropic doesn't have a models endpoint, return known models
  return [
    'claude-3-opus-20240229',
    'claude-3-sonnet-20240229',
    'claude-3-haiku-20240307',
    'claude-3.5-sonnet-20241022',
    'claude-3.5-opus-20241022',
  ];
}

export function createConversation(opts: {
  cfg: ProviderConfig;
  systemPrompt?: string;
  maxTokens?: number;
  temperature?: number;
  stream: boolean;
  initialMessages?: Array<{ role: 'user' | 'assistant'; content: string }>;
  onDelta?: (partialText: string) => void;
}): {
  send: (params: { user: string; images?: string[] }) => Promise<ConversationResult>;
} {
  const { cfg, systemPrompt, maxTokens, temperature, stream } = opts;
  const baseUrl = cfg.baseUrl || 'https://api.anthropic.com';

  let conversation: {
    id: string;
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    toolDefinitions: Record<string, unknown>;
    toolResults: Array<{ id: string; content: string; error?: string }>;
  } = {
    id: `conv_${Date.now()}`,
    messages: Array.isArray(opts.initialMessages)
      ? opts.initialMessages.filter((m) => m?.content).map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: String(m.content),
        }))
      : [],
    toolDefinitions: {},
    toolResults: [],
  };

  return {
    send: async (params: { user: string; images?: string[] }): Promise<ConversationResult> => {
      const { user, images } = params;

      // Add user message
      conversation.messages.push({ role: 'user', content: user });

      const content: Array<{ type: 'text'; text: string } | { type: 'image'; source: { type: 'base64'; data: string; media_type: string } }> = [];

      if (images && images.length > 0) {
        for (const img of images) {
          content.push({
            type: 'image',
            source: {
              type: 'base64',
              data: img,
              media_type: 'image/jpeg',
            },
          });
        }
      }
      content.push({ type: 'text', text: user });

      const requestBody: Record<string, unknown> = {
        model: cfg.defaultModel || 'claude-3-sonnet-20240229',
        max_tokens: maxTokens || 4096,
        temperature: temperature ?? 0.7,
        messages: conversation.messages,
      };

      if (systemPrompt) {
        requestBody.system = systemPrompt;
      }

      if (stream) {
        requestBody.stream = true;
      }

      const response = await fetch(`${baseUrl}/v1/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': cfg.apiKey || '',
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`API error: ${response.status} ${errText}`);
      }

      if (stream && response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          const lines = chunk.split('\n').filter(l => l.startsWith('data: '));

          for (const line of lines) {
            const data = line.slice(6).trim();
            if (data === '[DONE]') continue;

            try {
              const parsed = JSON.parse(data);
              if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
                fullText += parsed.delta.text;
              }
            } catch {
              // Ignore parse errors
            }
          }
        }

        conversation.messages.push({ role: 'assistant', content: fullText });
        return { text: fullText, usage: { input: 0, output: fullText.length } };
      } else {
        const data = await response.json();
        const text = typeof data.content === 'string' ? data.content : data.content?.[0]?.text || '';
        conversation.messages.push({ role: 'assistant', content: text });

        return {
          text,
          usage: {
            input: data.usage?.input_tokens || 0,
            output: data.usage?.output_tokens || text.length,
          },
        };
      }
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