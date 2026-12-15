import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { scanSkills } from '../src/main/skills';
import {
  getStarterData,
  createDefaultSettings,
  loadConfig,
  CONFIG_VERSION
} from '../src/main/config';
import {
  buildSystemPrompt,
  selectRelevantSkills,
  runCompany
} from '../src/main/engine';

describe('Task 19: Smart Skills Engine, Multi-line YAML Frontmatter, and Full Team Routing', () => {
  let tempRoot: string;
  let server: Server | null = null;
  let prevDataDir: string | undefined;

  beforeEach(() => {
    prevDataDir = process.env.SWEET_DATA_DIR;
    tempRoot = mkdtempSync(join(tmpdir(), 'sweet-task19-'));
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    if (prevDataDir === undefined) delete process.env.SWEET_DATA_DIR;
    else process.env.SWEET_DATA_DIR = prevDataDir;
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it('parses multi-line YAML descriptions (|, >, indented) cleanly in scanSkills()', () => {
    const skillsDir = join(tempRoot, 'skills');
    const folded = join(skillsDir, 'ponytail');
    const literal = join(skillsDir, 'literal-skill');
    const indented = join(skillsDir, 'indented-skill');
    mkdirSync(folded, { recursive: true });
    mkdirSync(literal, { recursive: true });
    mkdirSync(indented, { recursive: true });

    writeFileSync(
      join(folded, 'SKILL.md'),
      `---
name: ponytail
description: >
  Lazy senior dev mode: the smallest change that fully solves the task,
  and a concise reply.
---
Body here
`,
      'utf8'
    );

    writeFileSync(
      join(literal, 'SKILL.md'),
      `---
name: literal-skill
description: |
  Line one of description.
  Line two of description.
---
Body
`,
      'utf8'
    );

    writeFileSync(
      join(indented, 'SKILL.md'),
      `---
name: indented-skill
description:
  Plain indented YAML description line one
  and continuation line two.
---
Body
`,
      'utf8'
    );

    const parsed = scanSkills(skillsDir);
    const byName = new Map(parsed.map((s) => [s.name, s]));

    expect(byName.get('ponytail')?.description).toContain('smallest change that fully solves the task');
    expect(byName.get('literal-skill')?.description).toContain('Line one of description.');
    expect(byName.get('literal-skill')?.description).toContain('Line two of description.');
    expect(byName.get('indented-skill')?.description).toContain('Plain indented YAML description line one');
  });

  it('gives all default agents SKILL_TOOLS, equips critic for inspection, and keeps starter parity settings', () => {
    const { agents } = getStarterData();
    const settings = createDefaultSettings();

    expect(settings.maxToolIterations).toBe(6);
    expect(CONFIG_VERSION).toBeGreaterThanOrEqual(14);

    for (const agent of agents) {
      expect(agent.tools || []).toContain('read_skill');
      if (agent.role !== 'reviewer' && agent.role !== 'lead') {
        expect(agent.tools || []).toContain('copy_skill_file');
        expect(agent.tools || []).toContain('run_skill_script');
      }
    }

    const critic = agents.find((a) => a.id === 'critic');
    expect(critic).toBeDefined();
    expect(critic!.tools).toEqual(expect.arrayContaining(['list_files', 'read_file', 'read_skill']));
  });

  it('migrates legacy v13 saved config in loadConfig() to equip agents with read_skill without clobbering custom names/models', () => {
    const dataDir = join(tempRoot, 'data');
    mkdirSync(dataDir, { recursive: true });
    process.env.SWEET_DATA_DIR = dataDir;

    writeFileSync(
      join(dataDir, 'config.json'),
      JSON.stringify({
        configVersion: 13,
        companies: [{ id: 'main', name: { ar: 'شركتي', en: 'MyCo' }, departments: [] }],
        departments: [],
        agents: [
          {
            id: 'engineer',
            companyId: 'main',
            name: 'مهندس مخصص',
            role: 'specialist',
            roleId: 'engineer',
            tools: ['list_files', 'read_file', 'write_file'],
            model: 'auto',
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z'
          },
          {
            id: 'critic',
            companyId: 'main',
            name: 'المراجع الناقد',
            role: 'reviewer',
            roleId: 'critic',
            tools: [],
            model: 'auto',
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z'
          }
        ],
        providers: [],
        schedules: [],
        settings: { theme: 'dark', language: 'ar', maxToolIterations: 6, skillsDir: join(tempRoot, 'empty-skills') }
      }),
      'utf8'
    );

    const cfg = loadConfig();
    const eng = cfg.agents.find((a) => a.id === 'engineer')!;
    const critic = cfg.agents.find((a) => a.id === 'critic')!;

    expect(eng.name).toBe('مهندس مخصص');
    expect(eng.tools).toEqual(expect.arrayContaining(['read_skill', 'copy_skill_file', 'run_skill_script']));
    expect(critic.tools).toEqual(expect.arrayContaining(['list_files', 'read_file', 'read_skill']));
    expect(cfg.settings.maxToolIterations).toBeGreaterThanOrEqual(12);
    expect(cfg.configVersion).toBeGreaterThanOrEqual(14);
  });

  it('selectRelevantSkills & buildSystemPrompt inject core methodology and smart ranked skills matching Arabic/English prompts', () => {
    const skillsDir = join(tempRoot, 'skills');
    const makeSkill = (name: string, description: string) => {
      const d = join(skillsDir, name);
      mkdirSync(d, { recursive: true });
      writeFileSync(join(d, 'SKILL.md'), `---\nname: ${name}\ndescription: ${description}\n---\nInstructions`, 'utf8');
    };

    makeSkill('brainstorming', 'Brainstorming creative designs and specs before building');
    makeSkill('ponytail', 'Keep edits minimal and focused');
    makeSkill('ffmpeg-skill', 'Video editing, ffmpeg trimming, transcoding, reels, mp4 export');
    makeSkill('blender-render', '3D modeling, materials, cameras, and rendering in Blender');
    for (let i = 0; i < 40; i++) {
      makeSkill(`filler-skill-${i}`, `Unrelated specialized enterprise task ${i}`);
    }

    const installed = scanSkills(skillsDir);
    const ranked = selectRelevantSkills(
      installed,
      { id: 'video', roleId: 'video', role: 'specialist', skills: 'all' },
      'عاوز اعمل مونتاج فيديو ريل قصير بصيغة mp4 باستخدام ffmpeg',
      { limit: 15 }
    );

    expect(ranked.length).toBeLessThanOrEqual(15);
    expect(ranked.map((s) => s.name)).toContain('ffmpeg-skill');
    expect(ranked.map((s) => s.name)).not.toContain('blender-render');

    const ceoRanked = selectRelevantSkills(
      installed,
      { id: 'ceo', roleId: 'ceo', role: 'lead', skills: 'all' },
      'عاوز اعمل خطة ومواصفات',
      { limit: 15 }
    );
    expect(ceoRanked.map((s) => s.name)).toContain('brainstorming');

    const prompt = buildSystemPrompt(
      {
        id: 'video',
        roleId: 'video',
        role: 'specialist',
        systemPrompt: 'You are a video editor.',
        tools: ['read_skill', 'read_file', 'write_file'],
        skills: 'all'
      },
      {
        companies: [{ id: 'main', name: { ar: 'شركة سويت', en: 'SweeT Office' } }],
        settings: { skillsDir, language: 'ar' }
      },
      'main',
      'عاوز اعمل مونتاج فيديو ريل باستخدام ffmpeg'
    );

    expect(prompt).toContain('read_skill');
    expect(prompt).toContain('ffmpeg-skill');
    expect(prompt).toMatch(/Egyptian Arabic|Arabic/i);
    expect(prompt).not.toContain('filler-skill-39');
  });

  it('runCompany exposes full specialist roster beyond index 4 to CEO planning', async () => {
    const capturedMessages: string[] = [];
    server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const body = raw ? JSON.parse(raw) : {};
        const msgsText = JSON.stringify(body.messages || []);
        capturedMessages.push(msgsText);
        const text = msgsText.includes('Plan the work.')
          ? JSON.stringify({
              brief: 'Produce a 3D animated product video',
              assignments: [{ agent: 'video', task: 'Edit the rendered frames into mp4' }]
            })
          : 'Deliverable completed.\nSCORE: 9/10';
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ model: body.model || 'mock-model', choices: [{ delta: { content: text }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 10 } })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      });
    });
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as any;
    const baseUrl = `http://127.0.0.1:${addr.port}/v1`;

    const agents = [
      { id: 'ceo', name: 'CEO', role: 'lead', roleId: 'ceo', systemPrompt: 'Lead the company', tools: [] },
      { id: 'assistant', name: 'Assistant', role: 'specialist', roleId: 'assistant', systemPrompt: 'A', tools: [] },
      { id: 'researcher', name: 'Researcher', role: 'specialist', roleId: 'researcher', systemPrompt: 'R', tools: [] },
      { id: 'analyst', name: 'Analyst', role: 'specialist', roleId: 'analyst', systemPrompt: 'An', tools: [] },
      { id: 'engineer', name: 'Engineer', role: 'specialist', roleId: 'engineer', systemPrompt: 'E', tools: [] },
      { id: 'designer', name: 'Designer', role: 'specialist', roleId: 'designer', systemPrompt: 'D', tools: [] },
      { id: 'video', name: 'Video Editor', role: 'specialist', roleId: 'video', systemPrompt: 'V', tools: ['read_skill'], skills: 'all' },
      { id: 'critic', name: 'Critic', role: 'reviewer', roleId: 'critic', systemPrompt: 'C', tools: [] }
    ];

    const state = {
      agents,
      companies: [{ id: 'main', name: { en: 'SweeT' } }],
      providers: [{ id: 'p1', name: 'Mock', type: 'openai', apiKey: 'sk-test', baseUrl, defaultModel: 'mock-model', isEnabled: true }],
      settings: { skillsDir: join(tempRoot, 'no-skills'), critiqueRounds: 0 }
    };
    const run: any = { id: 'run-roster-1', companyId: 'main', mode: 'company', status: 'running', steps: [], createdAt: '', updatedAt: '' };
    await runCompany({ emit: () => {}, getState: () => state }, run, 'Make a product video');

    expect(capturedMessages[0]).toContain('\\"video\\"');
    expect(capturedMessages[0]).toContain('\\"designer\\"');
    expect(run.steps.some((s: any) => s.agentId === 'video')).toBe(true);
  });
});
