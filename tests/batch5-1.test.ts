import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { createDefaultSettings } from '../src/main/config';
import { resolveSkillsDir, scanSkills, resolveResourcePaths } from '../src/main/skills';
import { resolveAllowedOpenTarget } from '../src/main/security';
import { createConversation } from '../src/main/providers/openaiCompat';
import { createServer, type Server } from 'http';

describe('Batch 5.1: Skills folders, openWorkspace hardening, and timeouts', () => {
  const tempDirs: string[] = [];

  function makeTempDir(prefix: string): string {
    const dir = mkdtempSync(join(tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('Item 1: default settings skillsDir is empty (matching original) and resolveSkillsDir never scans external tool folders unless explicitly chosen', () => {
    const defaults = createDefaultSettings();
    expect(defaults.skillsDir).toBe('');

    const externalToolsDir = makeTempDir('fake-agents-skills-');
    const foreignSkill = join(externalToolsDir, 'foreign-skill');
    mkdirSync(foreignSkill, { recursive: true });
    writeFileSync(
      join(foreignSkill, 'SKILL.md'),
      '---\nname: foreign-skill\ndescription: Should never be scanned unless explicitly chosen\n---\n',
      'utf8'
    );

    const effectiveDefault = resolveSkillsDir({ dir: defaults.skillsDir });
    expect(effectiveDefault).toBe(resolveResourcePaths().skillsDir);
    const defaultSkillNames = scanSkills(effectiveDefault).map((s) => s.name);
    expect(defaultSkillNames).not.toContain('foreign-skill');

    const effectiveChosen = resolveSkillsDir({ dir: externalToolsDir });
    expect(effectiveChosen).toBe(externalToolsDir);
    expect(scanSkills(effectiveChosen).map((s) => s.name)).toContain('foreign-skill');
  });

  it('Item 3: resolveAllowedOpenTarget allows __logs__ and known companyIds only, rejecting "..", absolute paths, UNC, and other drives', () => {
    const workspaceRoot = 'C:\\Users\\Test\\SweeTWorkspace';
    const logsDir = 'C:\\Users\\Test\\AppData\\Roaming\\SweeT Office\\logs';
    const companyIds = ['main', 'acme-co'];

    expect(
      resolveAllowedOpenTarget('__logs__', { workspaceRoot, logsDir, companyIds })
    ).toEqual({ ok: true, targetDir: logsDir });

    expect(
      resolveAllowedOpenTarget('main', { workspaceRoot, logsDir, companyIds })
    ).toEqual({ ok: true, targetDir: workspaceRoot });

    const invalidInputs = [
      '',
      '../logs',
      '..\\..\\Windows',
      'C:\\Windows\\System32',
      'D:\\Secrets',
      '\\\\evil-server\\share',
      '//evil-server/share',
      '/etc/passwd',
      'unknown-company-id',
      'main/../../secret',
    ];

    for (const bad of invalidInputs) {
      const res = resolveAllowedOpenTarget(bad, { workspaceRoot, logsDir, companyIds });
      expect(res.ok).toBe(false);
    }
  });

  it('Item 4(e): createConversation enforces first-token timeout (just under passes, just over fails) and idle timeout', async () => {
    let server: Server | null = null;
    let mode: 'under' | 'over' | 'idle' = 'under';

    server = createServer((req, res) => {
      if (req.url === '/v1/chat/completions') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        if (mode === 'under') {
          setTimeout(() => {
            res.write(
              `data: ${JSON.stringify({ model: 'gpt-4o-mini', choices: [{ delta: { content: 'ok' } }] })}\n\n`
            );
            res.write('data: [DONE]\n\n');
            res.end();
          }, 40);
        } else if (mode === 'over') {
          setTimeout(() => {
            if (!res.writableEnded) res.end();
          }, 300);
        } else if (mode === 'idle') {
          res.write(
            `data: ${JSON.stringify({ model: 'gpt-4o-mini', choices: [{ delta: { content: 'first' } }] })}\n\n`
          );
          setTimeout(() => {
            if (!res.writableEnded) res.end();
          }, 300);
        }
      } else {
        res.writeHead(404);
        res.end();
      }
    });

    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}/v1`;

    try {
      mode = 'under';
      const convUnder = createConversation({
        cfg: { id: 'p', name: 'Mock', kind: 'openai-compat', apiKey: 'test', baseUrl, defaultModel: 'gpt-4o', isEnabled: true } as any,
        systemPrompt: 'sys',
        stream: true,
        firstTokenTimeoutMs: 120,
        idleTimeoutMs: 120,
      });
      const underRes = await convUnder.send({ user: 'hi' });
      expect(underRes.text).toBe('ok');

      mode = 'over';
      const convOver = createConversation({
        cfg: { id: 'p', name: 'Mock', kind: 'openai-compat', apiKey: 'test', baseUrl, defaultModel: 'gpt-4o', isEnabled: true } as any,
        systemPrompt: 'sys',
        stream: true,
        firstTokenTimeoutMs: 80,
        idleTimeoutMs: 200,
      });
      await expect(convOver.send({ user: 'hi' })).rejects.toThrow(/no response|timed out/i);

      mode = 'idle';
      const convIdle = createConversation({
        cfg: { id: 'p', name: 'Mock', kind: 'openai-compat', apiKey: 'test', baseUrl, defaultModel: 'gpt-4o', isEnabled: true } as any,
        systemPrompt: 'sys',
        stream: true,
        firstTokenTimeoutMs: 200,
        idleTimeoutMs: 80,
      });
      await expect(convIdle.send({ user: 'hi' })).rejects.toThrow(/no response|timed out|stalled/i);
    } finally {
      server.close();
    }
  });
});
