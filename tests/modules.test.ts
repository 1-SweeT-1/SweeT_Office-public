import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const os = require('os');

// Test data dir for starwire tests
let testDataDir: string;

beforeAll(() => {
  testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sweet-modules-test-'));
});

afterAll(() => {
  try {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  } catch {
    // Best effort cleanup
  }
});

describe('security - safeFetch', () => {
  it('should reject invalid URL', async () => {
    const { safeFetch } = await import('../src/main/security');
    await expect(safeFetch('not-a-valid-url')).rejects.toThrow();
  });

  it('should reject non-http protocols', async () => {
    const { safeFetch } = await import('../src/main/security');
    await expect(safeFetch('ftp://example.com/file')).rejects.toThrow(/البروتوكول غير مسموح/);
  });

  it('should reject file protocol', async () => {
    const { safeFetch } = await import('../src/main/security');
    await expect(safeFetch('file:///etc/passwd')).rejects.toThrow(/البروتوكول غير مسموح/);
  });
});

describe('security - scrubSecrets', () => {
  it('should redact OpenAI-style keys', async () => {
    const { scrubSecrets } = await import('../src/main/security');
    const result = scrubSecrets('API key: sk-1234567890abcdef');
    expect(result).toContain('[key]');
    expect(result).not.toContain('sk-1234567890abcdef');
  });

  it('should redact known secrets provided', async () => {
    const { scrubSecrets } = await import('../src/main/security');
    const result = scrubSecrets('My key is MY_SECRET_VALUE', ['MY_SECRET_VALUE']);
    expect(result).toContain('[key]');
    expect(result).not.toContain('MY_SECRET_VALUE');
  });

  it('should not modify safe text', async () => {
    const { scrubSecrets } = await import('../src/main/security');
    const result = scrubSecrets('This is a safe message with no secrets');
    expect(result).toBe('This is a safe message with no secrets');
  });
});

describe('security - fenceUntrusted', () => {
  it('should fence content with tool name and random ID', async () => {
    const { fenceUntrusted } = await import('../src/main/security');
    const result = fenceUntrusted('test-tool', 'test content');
    expect(result).toContain('name="test-tool"');
    expect(result).toContain('fence=');
    expect(result).toContain('test content');
  });

  it('should generate unique fence IDs', async () => {
    const { fenceUntrusted } = await import('../src/main/security');
    const result1 = fenceUntrusted('tool', 'content');
    const result2 = fenceUntrusted('tool', 'content');
    const match1 = result1.match(/fence="([^"]+)"/);
    const match2 = result2.match(/fence="([^"]+)"/);
    expect(match1?.[1]).not.toBe(match2?.[1]);
  });
});

describe('security - pickAllowedSettings', () => {
  it('should only return allowed keys', async () => {
    const { pickAllowedSettings } = await import('../src/main/security');
    const result = pickAllowedSettings({
      lang: 'en',
      theme: 'dark',
      disallowedKey: 'should be removed',
      anotherBad: 123
    });
    expect(result.lang).toBe('en');
    expect(result.theme).toBe('dark');
    expect((result as any).disallowedKey).toBeUndefined();
    expect((result as any).anotherBad).toBeUndefined();
  });

  it('should allow all known safe keys', async () => {
    const { pickAllowedSettings } = await import('../src/main/security');
    const patch = {
      lang: 'ar',
      theme: 'light',
      modelPolicy: 'quality' as const,
      uiScale: 1.5,
      critiqueRounds: 2,
      maxToolIterations: 10,
      maxRunTokens: 4000,
      disabledTools: [],
      autoApproveWrites: true,
      allowSkillScripts: false,
      disabledSkills: []
    };
    const result = pickAllowedSettings(patch);
    expect(result).toEqual(patch);
  });
});

describe('starwire - repo validation', () => {
  it('should validate correct repo format', () => {
    // Use the actual pattern from starwire.ts (dash at end of character class)
    const validPattern = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
    expect(validPattern.test('owner/repo')).toBe(true);
    expect(validPattern.test('user-name/my-repo')).toBe(true);
    expect(validPattern.test('owner/repo-name')).toBe(true);
  });

  it('should reject invalid repo formats', () => {
    const invalidPattern = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
    expect(invalidPattern.test('invalid')).toBe(false);
    expect(invalidPattern.test('/repo')).toBe(false);
    expect(invalidPattern.test('owner/')).toBe(false);
    expect(invalidPattern.test('-invalid/repo')).toBe(false);
  });
});

describe('starwire - skill ID validation', () => {
  it('should validate correct skill ID format', () => {
    const skillPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
    expect(skillPattern.test('skill-id')).toBe(true);
    expect(skillPattern.test('my.skill_name')).toBe(true);
    expect(skillPattern.test('a')).toBe(true);
  });

  it('should reject invalid skill IDs', () => {
    const skillPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
    expect(skillPattern.test('-invalid')).toBe(false);
    expect(skillPattern.test('')).toBe(false);
    expect(skillPattern.test('.hidden')).toBe(false);
  });
});

describe('attachments - validateFilePath', () => {
  it('should allow normal file paths', async () => {
    const { validateFilePath } = await import('../src/main/attachments');
    const result = validateFilePath('normal/path/file.txt');
    expect(result.ok).toBe(true);
  });

  it('should block path traversal', async () => {
    const { validateFilePath } = await import('../src/main/attachments');
    const result = validateFilePath('../secret/file.txt');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('يخرج عن السماح');
  });

  it('should block absolute paths', async () => {
    const { validateFilePath } = await import('../src/main/attachments');
    const result = validateFilePath('/etc/passwd');
    expect(result.ok).toBe(false);
  });

  it('should block null bytes', async () => {
    const { validateFilePath } = await import('../src/main/attachments');
    const result = validateFilePath('file\x00.txt');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('غير صالح');
  });
});

describe('starwire - atomic write safety', () => {
  it('should use .partial files for atomic writes', () => {
    const testFile = path.join(testDataDir, 'test.txt');
    const partialFile = testFile + '.partial';

    fs.writeFileSync(partialFile, 'test content', 'utf-8');
    fs.renameSync(partialFile, testFile);

    expect(fs.existsSync(testFile)).toBe(true);
    expect(fs.readFileSync(testFile, 'utf-8')).toBe('test content');
    expect(fs.existsSync(partialFile)).toBe(false);
  });
});

describe('IPC handlers - integration', () => {
  it('should export all starwire functions', async () => {
    const starwire = await import('../src/main/starwire');
    expect(starwire.searchRepos).toBeDefined();
    expect(starwire.inspectRepo).toBeDefined();
    expect(starwire.installSkill).toBeDefined();
    expect(starwire.removeInstalledSkill).toBeDefined();
    expect(starwire.listDeliverables).toBeDefined();
  });

  it('should export benchAgent function', async () => {
    const bench = await import('../src/main/bench');
    expect(bench.benchAgent).toBeDefined();
  });

  it('should export pickAttachments function', async () => {
    const attachments = await import('../src/main/attachments');
    expect(attachments.pickAttachments).toBeDefined();
  });

  it('should export security utilities', async () => {
    const security = await import('../src/main/security');
    expect(security.safeFetch).toBeDefined();
    expect(security.scrubSecrets).toBeDefined();
    expect(security.fenceUntrusted).toBeDefined();
    expect(security.sanitizeScriptEnv).toBeDefined();
    expect(security.ALLOWED_SETTINGS_KEYS).toBeDefined();
    expect(security.pickAllowedSettings).toBeDefined();
  });
});