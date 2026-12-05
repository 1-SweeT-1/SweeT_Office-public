/**
 * Behavioral tests for founder.ts proposeCompany with local HTTP mock OpenAI-compatible server
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'http';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { proposeCompany, starterProposal } from '../src/main/founder';

interface RecordedRequest {
  url: string;
  headers: Record<string, string | string[] | undefined>;
  body: any;
}

const VALID_PROPOSAL_JSON = JSON.stringify({
  teams: [
    {
      name: { ar: 'القيادة والتخطيط', en: 'Leadership & Planning' },
      icon: 'crown',
      agents: [
        {
          name: { ar: 'القائد التنفيذي', en: 'Executive Lead' },
          title: { ar: 'يخطط وينسق العمل النهائي', en: 'Plans and coordinates final delivery' },
          role: 'lead',
          systemPrompt: 'You are the executive lead for Acme Studio. Coordinate specialists and assemble final deliverables for SaaS startups.',
          tools: ['web_search', 'read_url', 'get_datetime', 'list_files', 'read_file', 'write_file'],
          skills: []
        },
        {
          name: { ar: 'مهندس المنتج', en: 'Product Engineer' },
          title: { ar: 'يبني النماذج والتطبيقات', en: 'Builds prototypes and applications' },
          role: 'specialist',
          systemPrompt: 'You are a product engineer at Acme Studio. Build clean, tested features and hand back working code.',
          tools: ['list_files', 'read_file', 'write_file'],
          skills: []
        }
      ]
    },
    {
      name: { ar: 'المحتوى والجودة', en: 'Content & Quality' },
      icon: 'shield',
      agents: [
        {
          name: { ar: 'كاتب المحتوى', en: 'Copywriter' },
          title: { ar: 'يكتب محتوى تسويقي مقنع', en: 'Writes persuasive marketing copy' },
          role: 'specialist',
          systemPrompt: 'You are a copywriter for Acme Studio. Write sharp landing page copy for SaaS startups.',
          tools: ['read_file', 'write_file', 'list_files'],
          skills: ['copywriting']
        },
        {
          name: { ar: 'مدقق الجودة', en: 'Quality Reviewer' },
          title: { ar: 'يراجع المخرجات قبل التسليم', en: 'Reviews deliverables before handoff' },
          role: 'reviewer',
          systemPrompt: 'You are the quality reviewer for Acme Studio. Critique deliverables against SaaS startup standards before approval.',
          tools: ['read_file', 'list_files'],
          skills: []
        }
      ]
    }
  ]
});

function extractMessageText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && typeof part === 'object' && 'text' in part ? String((part as any).text || '') : ''))
      .join('\n');
  }
  return '';
}

describe('founder.ts proposeCompany', () => {
  let server: Server;
  let port: number;
  let recordedRequests: RecordedRequest[] = [];
  let responseQueue: Array<{ status?: number; content: string }> = [];
  let tmpDir: string;
  let skillsDir: string;
  let prevDataDir: string | undefined;

  beforeAll(async () => {
    server = createServer((req: IncomingMessage, res: ServerResponse) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        const rawBody = Buffer.concat(chunks).toString('utf-8');
        let parsedBody: any = {};
        try {
          parsedBody = JSON.parse(rawBody);
        } catch {
          parsedBody = rawBody;
        }
        recordedRequests.push({
          url: req.url || '',
          headers: req.headers,
          body: parsedBody,
        });

        const next = responseQueue.shift() ?? { status: 200, content: VALID_PROPOSAL_JSON };
        const status = next.status ?? 200;
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            id: 'chatcmpl-test',
            object: 'chat.completion',
            choices: [
              {
                index: 0,
                message: { role: 'assistant', content: next.content },
                finish_reason: 'stop',
              },
            ],
            usage: { prompt_tokens: 120, completion_tokens: 250 },
          })
        );
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    recordedRequests = [];
    responseQueue = [];
    prevDataDir = process.env.SWEET_DATA_DIR;
    tmpDir = mkdtempSync(join(tmpdir(), 'sweet-founder-prompt-'));
    skillsDir = join(tmpDir, 'skills');
    mkdirSync(join(skillsDir, 'copywriting'), { recursive: true });
    writeFileSync(
      join(skillsDir, 'copywriting', 'SKILL.md'),
      '---\nname: copywriting\ndescription: Write persuasive marketing copy for SaaS products\n---\n# Copywriting\n',
      'utf-8'
    );

    writeFileSync(
      join(tmpDir, 'config.json'),
      JSON.stringify({
        providers: [
          {
            id: 'openai',
            name: 'OpenAI',
            type: 'openai',
            apiKey: 'sk-local-test-key',
            baseUrl: `http://127.0.0.1:${port}/v1`,
            defaultModel: 'gpt-4o',
            models: ['gpt-4o'],
            isEnabled: true,
            status: 'ok',
          },
        ],
        settings: {
          skillsDir,
          disabledSkills: [],
          disabledTools: [],
        },
      }),
      'utf-8'
    );

    process.env.SWEET_DATA_DIR = tmpDir;
  });

  afterEach(() => {
    if (prevDataDir === undefined) {
      delete process.env.SWEET_DATA_DIR;
    } else {
      process.env.SWEET_DATA_DIR = prevDataDir;
    }
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('includes original team-design rules, <tools>, <skills>, and company context in the LLM prompt', async () => {
    responseQueue.push({ content: VALID_PROPOSAL_JSON });

    await proposeCompany({
      companyName: 'Acme Studio',
      domain: 'acme.dev',
      description: 'AI design agency for SaaS startups',
      numTeams: 3,
    });

    expect(recordedRequests.length).toBe(1);
    const messages = recordedRequests[0].body.messages as Array<{ role: string; content: unknown }>;
    const fullPrompt = messages.map((m) => extractMessageText(m.content)).join('\n');

    expect(fullPrompt).toContain('2 to 5 teams');
    expect(fullPrompt).toContain('4 to 9 agents');
    expect(fullPrompt).toContain('"lead"');
    expect(fullPrompt).toContain('"reviewer"');
    expect(fullPrompt).toContain('"specialist"');
    expect(fullPrompt).toContain('"ar"');
    expect(fullPrompt).toContain('"en"');
    expect(fullPrompt).toContain('<tools>');
    expect(fullPrompt).toContain('</tools>');
    expect(fullPrompt).toContain('write_file');
    expect(fullPrompt).toContain('<skills>');
    expect(fullPrompt).toContain('</skills>');
    expect(fullPrompt).toContain('copywriting');
    expect(fullPrompt).toContain('Acme Studio');
    expect(fullPrompt).toContain('AI design agency for SaaS startups');
  });

  it('sends "(no description given)" when description is empty', async () => {
    responseQueue.push({ content: VALID_PROPOSAL_JSON });

    await proposeCompany({
      companyName: 'BlankCo',
      domain: 'blank.io',
      description: '   ',
    });

    expect(recordedRequests.length).toBe(1);
    const messages = recordedRequests[0].body.messages as Array<{ role: string; content: unknown }>;
    const userMsg = extractMessageText(messages.find((m) => m.role === 'user')?.content);
    expect(userMsg).toContain('(no description given)');
  });

  it('preserves bilingual ar/en names in returned companies, departments, and agents', async () => {
    responseQueue.push({ content: VALID_PROPOSAL_JSON });

    const result = await proposeCompany({
      companyName: 'Acme Studio',
      domain: 'acme.dev',
      description: 'AI design agency',
    });

    expect(result.companies).toHaveLength(1);
    expect(result.companies[0].name.en).toBe('Acme Studio');
    expect(result.companies[0].departments).toHaveLength(2);
    expect(result.companies[0].departments[0].name).toEqual({
      ar: 'القيادة والتخطيط',
      en: 'Leadership & Planning',
    });

    expect(result.departments).toHaveLength(2);
    expect(result.departments[1].name).toEqual({
      ar: 'المحتوى والجودة',
      en: 'Content & Quality',
    });

    expect(result.agents).toHaveLength(4);
    expect(result.agents[0].localizedName).toEqual({
      ar: 'القائد التنفيذي',
      en: 'Executive Lead',
    });
    expect(result.agents[0].title).toEqual({
      ar: 'يخطط وينسق العمل النهائي',
      en: 'Plans and coordinates final delivery',
    });
    expect(result.agents[0].role).toBe('lead');
    expect(result.agents[3].role).toBe('reviewer');
  });

  it('retries once when LLM returns invalid JSON and succeeds if retry is valid', async () => {
    responseQueue.push({ content: 'Here is some invalid non-json text' });
    responseQueue.push({ content: VALID_PROPOSAL_JSON });

    const result = await proposeCompany({
      companyName: 'RetryCo',
      domain: 'retry.io',
      description: 'Retry test',
    });

    expect(recordedRequests.length).toBe(2);
    expect(result.departments).toHaveLength(2);
    expect(result.agents).toHaveLength(4);
  });

  it('throws a clear error when both initial response and retry fail zod validation', async () => {
    responseQueue.push({ content: '{ "teams": "not-an-array" }' });
    responseQueue.push({ content: 'still invalid json' });

    await expect(
      proposeCompany({
        companyName: 'FailCo',
        domain: 'fail.io',
        description: 'Failure test',
      })
    ).rejects.toThrow(/proposal|valid|json/i);

    expect(recordedRequests.length).toBe(2);
  });

  it('falls back to deterministic proposal when no enabled providers exist and preserves starterProposal', async () => {
    writeFileSync(
      join(tmpDir, 'config.json'),
      JSON.stringify({
        providers: [],
        settings: { skillsDir, disabledSkills: [], disabledTools: [] },
      }),
      'utf-8'
    );

    const starter = starterProposal();
    expect(starter.departments.length).toBeGreaterThan(0);
    expect(starter.agents.length).toBeGreaterThan(0);

    const fallback = await proposeCompany({
      companyName: 'OfflineCo',
      domain: 'offline.io',
      description: 'No provider configured',
      numTeams: 3,
    });

    expect(recordedRequests.length).toBe(0);
    expect(fallback.companies[0].name.en).toBe('OfflineCo');
    expect(fallback.departments.length).toBeGreaterThan(0);
    expect(fallback.agents.length).toBeGreaterThan(0);
  });
});
