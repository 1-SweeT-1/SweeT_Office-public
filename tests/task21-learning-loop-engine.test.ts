import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { buildSystemPrompt, appendCompanyLesson } from '../src/main/engine';

describe('Task 21 Engine: Optional EXPERIENCE.md + LESSONS.md Learning Loop Memory', () => {
  let tempRoot: string;
  let prevDataDir: string | undefined;

  beforeEach(() => {
    prevDataDir = process.env.SWEET_DATA_DIR;
    tempRoot = mkdtempSync(join(tmpdir(), 'sweet-task21-'));
    process.env.SWEET_DATA_DIR = tempRoot;
  });

  afterEach(() => {
    if (prevDataDir === undefined) delete process.env.SWEET_DATA_DIR;
    else process.env.SWEET_DATA_DIR = prevDataDir;
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it('is strictly fail-safe when EXPERIENCE.md and LESSONS.md do not exist', () => {
    const prompt = buildSystemPrompt(
      { id: 'assistant', roleId: 'assistant', role: 'specialist', systemPrompt: 'Base', tools: [] },
      {
        companies: [{ id: 'main', name: { en: 'SweeT' } }],
        settings: {
          skillsDir: join(tempRoot, 'missing-skills'),
          workspaceDir: join(tempRoot, 'missing-ws'),
          experiencePath: join(tempRoot, 'does-not-exist', 'EXPERIENCE.md')
        }
      },
      'main',
      'hello'
    );

    expect(prompt).toContain('Base');
    expect(prompt).not.toContain('EXPERIENCE.md');
    expect(prompt).not.toContain('LESSONS.md');
  });

  it('reads optional EXPERIENCE.md and per-company LESSONS.md read-only and caps each excerpt <= 3 KB (~3072 chars)', () => {
    const expPath = join(tempRoot, 'EXPERIENCE.md');
    const hugeExp = `# Shared Experience\nGLOBAL_RULE_OK\n` + 'A'.repeat(6000);
    writeFileSync(expPath, hugeExp, 'utf8');

    const companyDir = join(tempRoot, 'companies', 'main');
    mkdirSync(companyDir, { recursive: true });
    const hugeLessons = `# Company Lessons\nCOMPANY_LESSON_OK\n` + 'B'.repeat(6000);
    writeFileSync(join(companyDir, 'LESSONS.md'), hugeLessons, 'utf8');

    const prompt = buildSystemPrompt(
      { id: 'engineer', roleId: 'engineer', role: 'specialist', systemPrompt: 'Eng', tools: [] },
      {
        companies: [{ id: 'main', name: { en: 'SweeT' } }],
        settings: {
          skillsDir: join(tempRoot, 'no-skills'),
          workspaceDir: join(tempRoot, 'no-ws'),
          experiencePath: expPath
        }
      },
      'main',
      'build component'
    );

    expect(prompt).toContain('GLOBAL_RULE_OK');
    expect(prompt).toContain('COMPANY_LESSON_OK');
    // Must cap each section cleanly rather than dumping raw 6000+ chars
    expect(prompt.length).toBeLessThan(8500);
  });

  it('appendCompanyLesson persists verified deduplicated lessons cleanly without polluting other companies', () => {
    const ok1 = appendCompanyLesson('main', 'Always run npm run typecheck before build.');
    const ok2 = appendCompanyLesson('main', 'Always run npm run typecheck before build.');
    const ok3 = appendCompanyLesson('main', 'Use dvh units instead of raw vh.');

    expect(ok1).toBe(true);
    expect(ok2).toBe(false); // duplicate skipped
    expect(ok3).toBe(true);

    const content = readFileSync(join(tempRoot, 'companies', 'main', 'LESSONS.md'), 'utf8');
    expect(content).toContain('Always run npm run typecheck before build.');
    expect(content).toContain('Use dvh units instead of raw vh.');
    expect(content.match(/Always run npm run typecheck/g)?.length).toBe(1);
  });
});
