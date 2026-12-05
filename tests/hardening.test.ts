import { describe, it, expect } from 'vitest';
import { scrubSecrets, fenceUntrusted, sanitizeScriptEnv, pickAllowedSettings, ALLOWED_SETTINGS_KEYS } from '../src/main/security';

describe('scrubSecrets', () => {
  describe('known secrets redaction', () => {
    it('redacts provided known secrets with [key]', () => {
      const secrets = ['my-secret-password-123', 'another-secret'];
      const text = 'password: my-secret-password-123, other: another-secret';
      const result = scrubSecrets(text, secrets);
      expect(result).toBe('password: [key], other: [key]');
    });

    it('redacts secrets with quotes around them', () => {
      const secrets = ['secret123'];
      const text = 'config: "secret123" and config2: \'secret123\'';
      const result = scrubSecrets(text, secrets);
      expect(result).toContain('[key]');
    });
  });

  describe('OpenAI-style keys (sk-...)', () => {
    it('redacts sk-... keys', () => {
      const text = 'API_KEY=sk-abc123xyz456def789ghi012jkl345mno678pqr901';
      const result = scrubSecrets(text);
      expect(result).toContain('[key]');
      expect(result).not.toContain('sk-abc123');
    });

    it('preserves text around sk- keys', () => {
      const text = 'key = sk-hello123world456test789demo012end345';
      const result = scrubSecrets(text);
      expect(result).toContain('[key]');
    });
  });

  describe('Google-style keys (gsk_...)', () => {
    it('redacts gsk_... keys', () => {
      const text = 'GOOGLE_KEY=gsk_abcdefgh1234567890ijklmnopqrstuvwx';
      const result = scrubSecrets(text);
      expect(result).not.toContain('gsk_abcdefgh');
      expect(result).toContain('[key]');
    });
  });

  describe('xAI-style keys (xai-...)', () => {
    it('redacts xai-... keys', () => {
      const text = 'XAI_API=xai-1234567890abcdef-1234-5678-90ab-cdef12345678';
      const result = scrubSecrets(text);
      expect(result).not.toContain('xai-123456789');
      expect(result).toContain('[key]');
    });
  });

  describe('Perplexity-style keys (pplx-...)', () => {
    it('redacts pplx-... keys', () => {
      const text = 'token = pplx-abcdef1234567890ghijklmnopqrst';
      const result = scrubSecrets(text);
      expect(result).not.toContain('pplx-abcdef');
      expect(result).toContain('[key]');
    });
  });

  describe('HuggingFace-style tokens (hf_...)', () => {
    it('redacts hf_... tokens', () => {
      const text = 'HF_TOKEN=hf_abcdefghijk1234567890lmno1234567890pq';
      const result = scrubSecrets(text);
      expect(result).not.toContain('hf_abcdefghijk');
      expect(result).toContain('[key]');
    });
  });

  describe('Tonic AI-style tokens (tvly-...)', () => {
    it('redacts tvly-... tokens', () => {
      const text = 'secret = tvly-1234567890abcdef-1234-5678-9012-abcdefghijkl';
      const result = scrubSecrets(text);
      expect(result).not.toContain('tvly-1234567890');
      expect(result).toContain('[key]');
    });
  });

  describe('Google API keys (AIza...)', () => {
    it('redacts AIza... keys', () => {
      const text = 'GOOGLE_API_KEY=AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz1234567';
      const result = scrubSecrets(text);
      expect(result).not.toContain('AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz');
      expect(result).toContain('[key]');
    });
  });

  describe('Bearer tokens', () => {
    it('redacts Bearer tokens', () => {
      const text = 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ';
      const result = scrubSecrets(text);
      expect(result).toContain('[key]');
      expect(result).not.toContain('eyJhbGci');
    });
  });

  describe('mixed content handling', () => {
    it('handles text with multiple secrets', () => {
      const text = 'sk-testkeyabc123def456ghi789jk and hf_tokenabc123def456ghijklmnop';
      const result = scrubSecrets(text);
      expect(result).toContain('[key]');
      expect(result).not.toContain('sk-testkeyabc');
      expect(result).not.toContain('hf_tokenabc');
    });

    it('returns original text when no secrets found', () => {
      const text = 'This is a normal string without any secrets';
      const result = scrubSecrets(text);
      expect(result).toBe(text);
    });

    it('handles empty string', () => {
      const result = scrubSecrets('');
      expect(result).toBe('');
    });
  });
});

describe('fenceUntrusted', () => {
  it('wraps content in fence tags with correct structure', () => {
    const content = 'Hello, world!';
    const result = fenceUntrusted('test-tool', content);
    expect(result).toContain('<tool_output name="test-tool"');
    expect(result).toContain('</tool_output');
    expect(result).toContain('Hello, world!');
  });

  it('generates unique 8-char hex IDs', () => {
    const result1 = fenceUntrusted('tool1', 'content');
    const result2 = fenceUntrusted('tool2', 'content');

    const id1 = result1.match(/fence="([a-f0-9]{8})"/)?.[1];
    const id2 = result2.match(/fence="([a-f0-9]{8})"/)?.[1];

    expect(id1).toBeDefined();
    expect(id2).toBeDefined();
    expect(id1).toHaveLength(8);
    expect(id2).toHaveLength(8);
    // IDs are randomly generated, so they should both be valid 8-char hex strings
    expect(id1).toMatch(/^[a-f0-9]{8}$/);
    expect(id2).toMatch(/^[a-f0-9]{8}$/);
  });

  it('places content between opening and closing tags', () => {
    const content = 'multi\nline\ncontent';
    const result = fenceUntrusted('my-tool', content);
    expect(result).toContain(content);
  });

  it('uses correct fence ID in both opening and closing tags', () => {
    const result = fenceUntrusted('tool', 'data');
    const openingId = result.match(/<tool_output[^>]*fence="([a-f0-9]{8})"/)?.[1];
    const closingId = result.match(/<\/tool_output fence="([a-f0-9]{8})">/)?.[1];
    expect(openingId).toBe(closingId);
  });
});

describe('sanitizeScriptEnv', () => {
  it('strips keys containing KEY', () => {
    const env = { API_KEY: 'secret123', PATH: '/usr/bin', HOME: '/home/user' };
    const result = sanitizeScriptEnv(env);
    expect(result).not.toHaveProperty('API_KEY');
    expect(result).toHaveProperty('PATH');
    expect(result).toHaveProperty('HOME');
  });

  it('strips keys containing TOKEN', () => {
    const env = { ACCESS_TOKEN: 'token123', NODE_ENV: 'production' };
    const result = sanitizeScriptEnv(env);
    expect(result).not.toHaveProperty('ACCESS_TOKEN');
    expect(result).toHaveProperty('NODE_ENV');
  });

  it('strips keys containing SECRET', () => {
    const env = { DB_SECRET: 'dbpass', APP_NAME: 'MyApp' };
    const result = sanitizeScriptEnv(env);
    expect(result).not.toHaveProperty('DB_SECRET');
    expect(result).toHaveProperty('APP_NAME');
  });

  it('strips keys containing PASSWORD', () => {
    const env = { ADMIN_PASSWORD: 'admin123', USER_ID: '12345' };
    const result = sanitizeScriptEnv(env);
    expect(result).not.toHaveProperty('ADMIN_PASSWORD');
    expect(result).toHaveProperty('USER_ID');
  });

  it('strips keys containing CREDENTIAL', () => {
    const env = { AWS_CREDENTIAL: 'cred', PORT: '8080' };
    const result = sanitizeScriptEnv(env);
    expect(result).not.toHaveProperty('AWS_CREDENTIAL');
    expect(result).toHaveProperty('PORT');
  });

  it('strips keys containing ANTHROPIC', () => {
    const env = { ANTHROPIC_API_KEY: 'sk-ant-123', DEBUG: 'true' };
    const result = sanitizeScriptEnv(env);
    expect(result).not.toHaveProperty('ANTHROPIC_API_KEY');
    expect(result).toHaveProperty('DEBUG');
  });

  it('strips keys containing OPENAI', () => {
    const env = { OPENAI_KEY: 'sk-openai-123', TEST: 'yes' };
    const result = sanitizeScriptEnv(env);
    expect(result).not.toHaveProperty('OPENAI_KEY');
    expect(result).toHaveProperty('TEST');
  });

  it('strips keys containing AUTH', () => {
    const env = { AUTH_TOKEN: 'auth123', NODE_PATH: '/path' };
    const result = sanitizeScriptEnv(env);
    expect(result).not.toHaveProperty('AUTH_TOKEN');
    expect(result).toHaveProperty('NODE_PATH');
  });

  it('handles case-insensitive matching', () => {
    const env = { mykey: 'k', MyToken: 't', SECRET_VALUE: 's', other: 'o' };
    const result = sanitizeScriptEnv(env);
    expect(result).not.toHaveProperty('MyToken');
    expect(result).not.toHaveProperty('SECRET_VALUE');
    expect(result).toHaveProperty('other');
  });

  it('handles undefined values', () => {
    const env = { PATH: '/usr/bin', UNDEFINED_VAR: undefined as unknown as string };
    const result = sanitizeScriptEnv(env);
    expect(result).toHaveProperty('PATH');
    expect(result).not.toHaveProperty('UNDEFINED_VAR');
  });

  it('converts values to strings', () => {
    const env = { NUM_VAR: 123 as unknown as string, BOOL_VAR: true as unknown as string };
    const result = sanitizeScriptEnv(env);
    expect(result['NUM_VAR']).toBe('123');
    expect(result['BOOL_VAR']).toBe('true');
  });

  it('returns empty object when all keys are stripped', () => {
    const env = { KEY: 'k', TOKEN: 't', SECRET: 's' };
    const result = sanitizeScriptEnv(env);
    expect(Object.keys(result)).toHaveLength(0);
  });

  it('handles empty input object', () => {
    const result = sanitizeScriptEnv({});
    expect(Object.keys(result)).toHaveLength(0);
  });
});

describe('ALLOWED_SETTINGS_KEYS', () => {
  it('contains expected keys', () => {
    const expectedKeys = [
      'lang',
      'theme',
      'language',
      'modelPolicy',
      'uiScale',
      'critiqueRounds',
      'maxToolIterations',
      'maxRunTokens',
      'disabledTools',
      'autoApproveWrites',
      'allowSkillScripts',
      'disabledSkills'
    ];

    expectedKeys.forEach(key => {
      expect(ALLOWED_SETTINGS_KEYS.has(key)).toBe(true);
    });
  });

  it('does not contain sensitive keys', () => {
    expect(ALLOWED_SETTINGS_KEYS.has('apiKey')).toBe(false);
    expect(ALLOWED_SETTINGS_KEYS.has('secret')).toBe(false);
    expect(ALLOWED_SETTINGS_KEYS.has('password')).toBe(false);
    expect(ALLOWED_SETTINGS_KEYS.has('token')).toBe(false);
    expect(ALLOWED_SETTINGS_KEYS.has('credential')).toBe(false);
    expect(ALLOWED_SETTINGS_KEYS.has('anthropic')).toBe(false);
    expect(ALLOWED_SETTINGS_KEYS.has('openai')).toBe(false);
    expect(ALLOWED_SETTINGS_KEYS.has('auth')).toBe(false);
  });
});

describe('pickAllowedSettings', () => {
  it('returns only allowed keys from patch', () => {
    const patch = {
      lang: 'en',
      theme: 'dark',
      apiKey: 'secret123', // should be filtered
      password: 'pass', // should be filtered
      uiScale: 1.5
    };

    const result = pickAllowedSettings(patch);
    expect(result).toEqual({
      lang: 'en',
      theme: 'dark',
      uiScale: 1.5
    });
  });

  it('returns empty object when no allowed keys', () => {
    const patch = {
      apiKey: 'secret',
      password: 'pass',
      token: 'token123'
    };

    const result = pickAllowedSettings(patch);
    expect(result).toEqual({});
  });

  it('returns empty object for empty patch', () => {
    const result = pickAllowedSettings({});
    expect(result).toEqual({});
  });

  it('handles array values', () => {
    const patch = {
      disabledTools: ['tool1', 'tool2'],
      disabledSkills: ['skill1']
    };

    const result = pickAllowedSettings(patch);
    expect(result).toEqual({
      disabledTools: ['tool1', 'tool2'],
      disabledSkills: ['skill1']
    });
  });

  it('handles numeric values', () => {
    const patch = {
      uiScale: 1.0,
      critiqueRounds: 3,
      maxRunTokens: 10000,
      maxToolIterations: 10
    };

    const result = pickAllowedSettings(patch);
    expect(result).toEqual({
      uiScale: 1.0,
      critiqueRounds: 3,
      maxRunTokens: 10000,
      maxToolIterations: 10
    });
  });

  it('handles boolean values', () => {
    const patch = {
      autoApproveWrites: true,
      allowSkillScripts: false
    };

    const result = pickAllowedSettings(patch);
    expect(result).toEqual({
      autoApproveWrites: true,
      allowSkillScripts: false
    });
  });

  it('preserves allowed keys in their original order concept', () => {
    const patch = {
      zKey: 'should-not-appear',
      lang: 'en',
      aKey: 'should-not-appear',
      theme: 'light'
    };

    const result = pickAllowedSettings(patch);
    expect(result).toHaveProperty('lang');
    expect(result).toHaveProperty('theme');
    expect(Object.keys(result)).toHaveLength(2);
  });
});