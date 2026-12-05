import { describe, it, expect } from 'vitest';
import { getStarterData, getDefaultAgentRoles } from '../src/main/config';

describe('DEFAULT_AGENTS structure and systemPrompt parity', () => {
  const { agents, departments } = getStarterData();
  const byId = new Map(agents.map((a) => [a.id, a]));

  it('defines all 10 default agents across the 7 departments', () => {
    expect(agents).toHaveLength(10);
    expect(departments).toHaveLength(7);
    expect(agents.map((a) => a.id)).toEqual([
      'assistant',
      'ceo',
      'researcher',
      'analyst',
      'engineer',
      'designer',
      'writer',
      'marketer',
      'critic',
      'factchecker',
    ]);
  });

  it('configures General Assistant (assistant) inside the SweeT Office context rather than as a generic assistant', () => {
    const assistant = byId.get('assistant');
    expect(assistant).toBeDefined();
    expect(assistant!.role).toBe('specialist');
    expect(assistant!.departmentId).toBe('general');
    expect(assistant!.skills).toBe('all');
    expect(assistant!.systemPrompt).toMatch(/SweeT Office/i);
    expect(assistant!.systemPrompt).not.toMatch(/^You are a capable general assistant\./);
    expect(assistant!.systemPrompt).toMatch(/answer directly/i);
    expect(assistant!.systemPrompt).toMatch(/do the work/i);
  });

  it('preserves Chief Executive (ceo) lead role and systemPrompt structure', () => {
    const ceo = byId.get('ceo');
    expect(ceo).toBeDefined();
    expect(ceo!.role).toBe('lead');
    expect(ceo!.departmentId).toBe('executive');
    expect(ceo!.systemPrompt).toMatch(/lead the company/i);
    expect(ceo!.systemPrompt).toMatch(/clear brief/i);
    expect(ceo!.systemPrompt).toMatch(/assignments/i);
    expect(ceo!.systemPrompt).toMatch(/evidence and usefulness/i);
  });

  it('preserves Researcher (researcher) specialist role and systemPrompt structure', () => {
    const researcher = byId.get('researcher');
    expect(researcher).toBeDefined();
    expect(researcher!.role).toBe('specialist');
    expect(researcher!.departmentId).toBe('research');
    expect(researcher!.systemPrompt).toMatch(/search before you answer/i);
    expect(researcher!.systemPrompt).toMatch(/primary sources/i);
    expect(researcher!.systemPrompt).toMatch(/at least two sources/i);
    expect(researcher!.systemPrompt).toMatch(/URLs you used/i);
    expect(researcher!.systemPrompt).toMatch(/could not verify/i);
  });

  it('preserves Analyst (analyst) specialist role and systemPrompt structure', () => {
    const analyst = byId.get('analyst');
    expect(analyst).toBeDefined();
    expect(analyst!.role).toBe('specialist');
    expect(analyst!.departmentId).toBe('research');
    expect(analyst!.systemPrompt).toMatch(/structure problems/i);
    expect(analyst!.systemPrompt).toMatch(/explicit criteria/i);
    expect(analyst!.systemPrompt).toMatch(/numbers and assumptions/i);
    expect(analyst!.systemPrompt).toMatch(/clear recommendation/i);
  });

  it('preserves Software Engineer (engineer) specialist role and systemPrompt structure', () => {
    const engineer = byId.get('engineer');
    expect(engineer).toBeDefined();
    expect(engineer!.role).toBe('specialist');
    expect(engineer!.departmentId).toBe('engineering');
    expect(engineer!.systemPrompt).toMatch(/senior software engineer/i);
    expect(engineer!.systemPrompt).toMatch(/correct, readable, secure code/i);
    expect(engineer!.systemPrompt).toMatch(/edge cases/i);
    expect(engineer!.systemPrompt).toMatch(/write them to the workspace/i);
  });

  it('preserves Designer (designer) specialist role and systemPrompt structure', () => {
    const designer = byId.get('designer');
    expect(designer).toBeDefined();
    expect(designer!.role).toBe('specialist');
    expect(designer!.departmentId).toBe('design');
    expect(designer!.systemPrompt).toMatch(/senior visual designer/i);
    expect(designer!.systemPrompt).toMatch(/real files/i);
    expect(designer!.systemPrompt).toMatch(/mp4/i);
    expect(designer!.systemPrompt).toMatch(/PNG or JPG/i);
    expect(designer!.systemPrompt).toMatch(/self-contained HTML/i);
    expect(designer!.systemPrompt).toMatch(/right-to-left/i);
  });

  it('preserves Content Writer (writer) specialist role and systemPrompt structure', () => {
    const writer = byId.get('writer');
    expect(writer).toBeDefined();
    expect(writer!.role).toBe('specialist');
    expect(writer!.departmentId).toBe('content');
    expect(writer!.systemPrompt).toMatch(/professional writer and editor/i);
    expect(writer!.systemPrompt).toMatch(/cut filler/i);
    expect(writer!.systemPrompt).toMatch(/natural modern Arabic/i);
  });

  it('preserves Marketing Strategist (marketer) specialist role and systemPrompt structure', () => {
    const marketer = byId.get('marketer');
    expect(marketer).toBeDefined();
    expect(marketer!.role).toBe('specialist');
    expect(marketer!.departmentId).toBe('content');
    expect(marketer!.systemPrompt).toMatch(/marketing strategist/i);
    expect(marketer!.systemPrompt).toMatch(/single core message/i);
    expect(marketer!.systemPrompt).toMatch(/positioning against alternatives/i);
    expect(marketer!.systemPrompt).toMatch(/measurable goals/i);
  });

  it('preserves Critical Reviewer (critic) reviewer role and systemPrompt structure', () => {
    const critic = byId.get('critic');
    expect(critic).toBeDefined();
    expect(critic!.role).toBe('reviewer');
    expect(critic!.departmentId).toBe('quality');
    expect(critic!.systemPrompt).toMatch(/demanding but fair reviewer/i);
    expect(critic!.systemPrompt).toMatch(/concrete fix/i);
    expect(critic!.systemPrompt).toMatch(/do not invent problems/i);
  });

  it('preserves Fact Checker (factchecker) reviewer role and systemPrompt structure', () => {
    const factchecker = byId.get('factchecker');
    expect(factchecker).toBeDefined();
    expect(factchecker!.role).toBe('reviewer');
    expect(factchecker!.departmentId).toBe('quality');
    expect(factchecker!.systemPrompt).toMatch(/fact checker/i);
    expect(factchecker!.systemPrompt).toMatch(/factual claims, numbers, names and dates/i);
    expect(factchecker!.systemPrompt).toMatch(/confirmed, wrong .* or unverifiable/i);
  });

  it('mirrors all default agent systemPrompts into getDefaultAgentRoles()', () => {
    const roles = getDefaultAgentRoles();
    expect(roles).toHaveLength(10);
    for (const agent of agents) {
      const roleEntry = roles.find((r) => r.id === agent.id);
      expect(roleEntry).toBeDefined();
      expect(roleEntry!.systemPrompt).toBe(agent.systemPrompt);
    }
  });
});
