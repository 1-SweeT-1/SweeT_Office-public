/**
 * Founder - Company & Team Proposal Generator for SweeT Office
 */
import { z } from 'zod';
import { chooseModel } from './router';
import { loadConfig, type Provider } from './config';
import { adapterFor, type ProviderKind, type ProviderConfig } from './providers';
import { getSecret } from './vault';
import { resolveSkillsDir, scanSkills } from './skills';
import {
  fileTools,
  netTools,
  webTools,
  reposTools,
  mediaTools,
  skillsTools,
  type ToolDefinition,
} from './tools';

const ICONS = [
  'crown',
  'search',
  'code',
  'palette',
  'pen',
  'shield',
  'sparkles',
  'users',
  'megaphone',
  'video',
  'chart',
] as const;

const LEAD_TOOLS = ['web_search', 'read_url', 'get_datetime', 'list_files', 'read_file', 'write_file'];

const ALL_TOOLS: ToolDefinition[] = [
  ...fileTools,
  ...netTools,
  ...webTools,
  ...reposTools,
  ...mediaTools,
  ...skillsTools,
];

function clip(text: string, max: number): string {
  if (!text) return '';
  return text.length > max ? text.slice(0, max) : text;
}

const LocalizedPairSchema = z
  .object({
    ar: z.string().optional().default(''),
    en: z.string().optional().default(''),
  })
  .refine((v) => v.ar.trim().length > 0 || v.en.trim().length > 0, {
    message: 'At least one of ar or en must be non-empty',
  });

const ProposalAgentSchema = z.object({
  name: LocalizedPairSchema,
  title: z
    .object({
      ar: z.string().optional().default(''),
      en: z.string().optional().default(''),
    })
    .optional()
    .default({ ar: '', en: '' }),
  role: z.enum(['lead', 'specialist', 'reviewer']).catch('specialist'),
  systemPrompt: z.string().optional().default(''),
  tools: z.array(z.string()).optional().default([]),
  skills: z.array(z.string()).optional().default([]),
});

const ProposalTeamSchema = z.object({
  name: LocalizedPairSchema,
  icon: z.string().optional().default('users'),
  agents: z.array(ProposalAgentSchema).min(1).max(6),
});

const ProposalSchema = z.object({
  teams: z.array(ProposalTeamSchema).min(1).max(8),
});

type ValidatedProposal = z.infer<typeof ProposalSchema>;

function filterAllowed(values: string[], allowed: Set<string>, max: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of values) {
    if (typeof item === 'string' && allowed.has(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item);
      if (out.length >= max) break;
    }
  }
  return out;
}

function parseAndValidateProposal(
  text: string,
  allowedTools: Set<string>,
  allowedSkills: Set<string>
): ValidatedProposal {
  const match = /\{[\s\S]*\}/.exec(text);
  if (!match) {
    throw new Error('Invalid proposal: response did not contain a JSON object');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(match[0]);
  } catch (err) {
    throw new Error(
      `Invalid proposal JSON: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const result = ProposalSchema.safeParse(parsed);
  if (!result.success) {
    const issueSummary = result.error.issues
      .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid proposal schema: ${issueSummary}`);
  }

  return {
    teams: result.data.teams.map((team) => ({
      name: {
        ar: team.name.ar.trim() || team.name.en.trim(),
        en: team.name.en.trim() || team.name.ar.trim(),
      },
      icon: (ICONS as readonly string[]).includes(team.icon) ? team.icon : 'users',
      agents: team.agents.map((agent) => ({
        name: {
          ar: agent.name.ar.trim() || agent.name.en.trim(),
          en: agent.name.en.trim() || agent.name.ar.trim(),
        },
        title: {
          ar: agent.title.ar.trim(),
          en: agent.title.en.trim(),
        },
        role: agent.role,
        systemPrompt: agent.systemPrompt.trim().slice(0, 4000),
        tools: filterAllowed(agent.tools, allowedTools, 12),
        skills: filterAllowed(agent.skills, allowedSkills, 12),
      })),
    })),
  };
}

function resolveProviderKind(provider: Provider): ProviderKind {
  if (
    provider.type === 'anthropic' ||
    provider.id === 'anthropic' ||
    provider.name?.toLowerCase().includes('anthropic')
  ) {
    return 'anthropic';
  }
  return 'openai-compat';
}

export interface ProposeCompanyOutput {
  companies: Array<{
    id: string;
    name: { ar: string; en: string };
    domain?: string;
    description?: { ar: string; en: string };
    departments: Array<{
      id: string;
      name: { ar: string; en: string };
      agents: string[];
    }>;
  }>;
  departments: Array<{
    id: string;
    name: { ar: string; en: string };
    icon?: string;
    managerId?: string;
  }>;
  agents: Array<{
    id: string;
    name: string;
    localizedName?: { ar: string; en: string };
    title?: { ar: string; en: string };
    role?: 'lead' | 'specialist' | 'reviewer';
    roleId: string;
    systemPrompt?: string;
    tools?: string[];
    skills?: string[];
    providerId: string;
    model: string;
  }>;
}

/**
 * Generate starter proposal with no LLM needed
 * Returns a standard Management/Director, Delivery/Generalist, Review/Reviewer structure
 */
export function starterProposal(): ProposeCompanyOutput {
  const ceoId = 'ceo-agent';
  const managerId = 'manager-agent';
  const generalistId = 'generalist-agent';
  const specialistId = 'specialist-agent';
  const analystId = 'analyst-agent';
  const reviewerId = 'reviewer-agent';
  const qaId = 'quality-agent';
  const critiqueId = 'critique-agent';
  const companyId = 'default-company';

  return {
    companies: [
      {
        id: companyId,
        name: { ar: 'شركة سويت أوفيس', en: 'Sweet Office Company' },
        departments: [
          {
            id: 'management',
            name: { ar: 'إدارة', en: 'Management' },
            agents: [ceoId, managerId],
          },
          {
            id: 'delivery',
            name: { ar: 'تنفيذ', en: 'Delivery' },
            agents: [generalistId, specialistId, analystId],
          },
          {
            id: 'review',
            name: { ar: 'مراجعة', en: 'Review' },
            agents: [reviewerId, qaId, critiqueId],
          },
        ],
      },
    ],
    departments: [
      { id: 'management', name: { ar: 'إدارة', en: 'Management' }, managerId: ceoId },
      { id: 'delivery', name: { ar: 'تنفيذ', en: 'Delivery' }, managerId: managerId },
      { id: 'review', name: { ar: 'مراجعة', en: 'Review' }, managerId: reviewerId },
    ],
    agents: [
      { id: ceoId, name: 'الرئيس التنفيذي', roleId: 'CEO', providerId: 'openai', model: 'gpt-4o' },
      { id: managerId, name: 'المدير', roleId: 'Manager', providerId: 'openai', model: 'gpt-4o' },
      { id: generalistId, name: 'العامل عام', roleId: 'Generalist', providerId: 'openai', model: 'gpt-4o-mini' },
      { id: specialistId, name: 'الخبير', roleId: 'Specialist', providerId: 'openai', model: 'gpt-4o' },
      { id: analystId, name: 'المحلل', roleId: 'Analyst', providerId: 'openai', model: 'gpt-4o-mini' },
      { id: reviewerId, name: 'المراجع', roleId: 'Reviewer', providerId: 'openai', model: 'gpt-4o-mini' },
      { id: qaId, name: 'ضمان الجودة', roleId: 'QualityAssurance', providerId: 'openai', model: 'gpt-4o-mini' },
      { id: critiqueId, name: 'النقاش النقدي', roleId: 'Critique', providerId: 'openai', model: 'gpt-4o-mini' },
    ],
  };
}

function deterministicFallbackProposal(input: {
  companyName: string;
  domain: string;
  description: string;
  numTeams?: number;
}): ProposeCompanyOutput {
  const numTeams = Math.min(Math.max(input.numTeams || 3, 2), 5);
  const companyId = 'default-company';
  const teamNames: Record<string, { ar: string; en: string }> = {
    management: { ar: 'إدارة', en: 'Management' },
    delivery: { ar: 'تنفيذ', en: 'Delivery' },
    research: { ar: 'بحث', en: 'Research' },
    review: { ar: 'مراجعة', en: 'Review' },
    strategy: { ar: 'استراتيجية', en: 'Strategy' },
  };
  const selectedTeams = Object.keys(teamNames).slice(0, numTeams);
  const departments: ProposeCompanyOutput['departments'] = [];
  const agents: ProposeCompanyOutput['agents'] = [];
  const companyDepartments: ProposeCompanyOutput['companies'][0]['departments'] = [];

  let agentIdCounter = 0;
  selectedTeams.forEach((teamKey, teamIdx) => {
    const deptId = `dept-${teamIdx}`;
    const teamName = teamNames[teamKey];
    const managerId = `mgr-${teamIdx}`;
    const teamAgentIds: string[] = [managerId];

    departments.push({ id: deptId, name: teamName, managerId });
    agents.push({
      id: managerId,
      name: teamKey === 'management' ? 'الرئيس التنفيذي' : teamKey === 'delivery' ? 'المدير' : 'المشرف',
      roleId: 'Manager',
      providerId: 'openai',
      model: 'gpt-4o',
    });
    agentIdCounter++;

    for (let i = 0; i < 2; i++) {
      const roleId =
        teamKey === 'management'
          ? i === 0
            ? 'Director'
            : 'Manager'
          : teamKey === 'delivery'
            ? ['Generalist', 'Specialist', 'Analyst'][i % 3]
            : ['Reviewer', 'QualityAssurance', 'Critique'][i % 3];
      const specificName =
        teamKey === 'management'
          ? i === 0
            ? 'المدير التنفيذي'
            : 'المدير'
          : teamKey === 'delivery'
            ? ['العامل عام', 'الخبير', 'المحلل'][i % 3]
            : ['المراجع', 'ضمان الجودة', 'النقاش النقدي'][i % 3];
      const id = `agent-${agentIdCounter++}`;
      teamAgentIds.push(id);
      agents.push({
        id,
        name: specificName,
        roleId,
        providerId: 'openai',
        model: 'gpt-4o-mini',
      });
    }

    companyDepartments.push({ id: deptId, name: teamName, agents: teamAgentIds });
  });

  return {
    companies: [
      {
        id: companyId,
        name: { ar: input.companyName || 'شركة جديدة', en: input.companyName || 'New Company' },
        domain: input.domain,
        description: input.description ? { ar: input.description, en: input.description } : undefined,
        departments: companyDepartments,
      },
    ],
    departments,
    agents,
  };
}

/**
 * Propose a company structure using LLM
 * Generates 2-5 teams and 4-9 agents in JSON format
 */
export async function proposeCompany(input: {
  companyName: string;
  domain: string;
  description: string;
  numTeams?: number;
  teamRoles?: string[];
  preferences?: {
    quality?: 'cost-effective' | 'balanced' | 'high-quality';
    modelPreference?: 'fast' | 'reasoning' | 'cost-effective';
  };
}): Promise<ProposeCompanyOutput> {
  const name = (input.companyName || '').trim().slice(0, 60);
  const about = (input.description || '').trim().slice(0, 4000);

  const cfg = loadConfig();
  const enabledProviders = (cfg.providers || []).filter((p) => p.isEnabled);

  if (enabledProviders.length === 0) {
    return deterministicFallbackProposal(input);
  }

  const usableProviders = enabledProviders
    .filter((p) => Boolean(p.defaultModel || p.model || (p.models && p.models.length > 0)))
    .map((p) => ({
      providerId: p.id,
      model: p.defaultModel || p.model || p.models![0],
      apiKey: p.apiKey,
      baseUrl: p.baseUrl,
    }));

  if (usableProviders.length === 0) {
    return deterministicFallbackProposal(input);
  }

  const chosen = await chooseModel(
    { id: 'founder', name: 'Founder', roleId: 'lead' },
    usableProviders,
    { policy: 'quality' }
  );

  if (!chosen) {
    return deterministicFallbackProposal(input);
  }

  const provider = enabledProviders.find((p) => p.id === chosen.providerId) || enabledProviders[0];
  const vaultKey = getSecret(`provider:${provider.id}`);
  const apiKey =
    vaultKey ??
    (provider.apiKey && provider.apiKey !== '***' && provider.apiKey !== 'local'
      ? provider.apiKey
      : '');

  const kind = resolveProviderKind(provider);
  const adapter = adapterFor(kind);
  const providerCfg: ProviderConfig = {
    id: provider.id,
    name: provider.name,
    type: kind === 'anthropic' ? 'anthropic' : 'openai',
    providerId: provider.id,
    baseUrl: provider.baseUrl,
    apiKey,
    defaultModel: chosen.model,
    supportsStreaming: false,
    supportsTools: false,
  };

  const disabledTools = new Set(cfg.settings?.disabledTools || []);
  const pickableTools = ALL_TOOLS.filter(
    (t) => !t.hidden && t.id !== 'view_image' && !disabledTools.has(t.id)
  );
  const toolList = pickableTools
    .map((t) => `- ${t.id}: ${clip(t.description, 110).split('\n')[0]}`)
    .join('\n');

  const skillsDir = resolveSkillsDir({ dir: cfg.settings?.skillsDir });
  const disabledSkills = new Set(cfg.settings?.disabledSkills || []);
  const installedSkills = scanSkills(skillsDir).filter(
    (s) => s.enabled !== false && !disabledSkills.has(s.name) && s.name !== 'goharyai-core'
  );
  const skillList = installedSkills
    .map((s) => `- ${s.name}: ${clip(s.description.replace(/\s+/g, ' '), 130).split('\n')[0]}`)
    .join('\n');

  const allowedTools = new Set(pickableTools.map((t) => t.id));
  const allowedSkills = new Set(installedSkills.map((s) => s.name));

  const systemPrompt =
    "You design small, sharp teams of AI agents for one person's company. You answer with one JSON object and nothing else.";

  const userPrompt = `The owner describes a company he wants to run with AI agents.

<company_name>
${name}
</company_name>
<company_description>
${about || '(no description given)'}
</company_description>

Design its teams. Rules:
- 2 to 5 teams, 4 to 9 agents in total. Fewer, sharper agents beat many vague ones: every agent must do work no other agent on the list does.
- Build for THIS company. Name teams and agents after the work it actually does, not generic corporate titles. If the description is about a product, a niche or an audience, the agents' instructions must mention it.
- Exactly one agent has role "lead": it plans, hands out assignments and assembles the final deliverable. Give it tools ${JSON.stringify(LEAD_TOOLS)}.
- One or two agents have role "reviewer": they critique other agents' work before delivery and never produce the work themselves. A reviewer of files needs read_file and list_files.
- Everyone else is "specialist".
- systemPrompt: 2 to 4 sentences in English, second person ("You are…"), saying what the agent is responsible for, the standard its work must meet, and what it hands back. No generic filler.
- name and title in both Arabic ("ar") and English ("en"). The title is one short line saying what the agent does.
- tools: only names from the tool list, and only the ones the agent needs. An agent that makes files needs write_file, read_file and list_files.
- skills: only ids from the skill list, at most 8 per agent, only where the skill fits the agent's job. An agent that must deliver video needs goharyai-motion; one that delivers images, covers or carousels needs goharyai-covers.
- icon per team: one of ${ICONS.join(', ')}.

<tools>
${toolList}
</tools>

<skills>
${skillList || '(none installed)'}
</skills>

Answer with ONLY this JSON shape:
{"teams":[{"name":{"ar":"","en":""},"icon":"","agents":[{"name":{"ar":"","en":""},"title":{"ar":"","en":""},"role":"lead|specialist|reviewer","systemPrompt":"","tools":[],"skills":[]}]}]}`;

  const conversation = adapter.createConversation({
    cfg: providerCfg,
    systemPrompt,
    maxTokens: 8000,
    stream: false,
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000);

  let validated: ValidatedProposal;
  try {
    const firstResult = await (conversation.send as any)({
      user: userPrompt,
      signal: controller.signal,
    });
    const firstText = firstResult?.text || '';

    try {
      validated = parseAndValidateProposal(firstText, allowedTools, allowedSkills);
    } catch {
      const retryResult = await (conversation.send as any)({
        user: 'Your previous response was not valid JSON matching the required schema. Reply with ONLY valid JSON matching {"teams":[{"name":{"ar":"","en":""},"icon":"","agents":[{"name":{"ar":"","en":""},"title":{"ar":"","en":""},"role":"lead|specialist|reviewer","systemPrompt":"","tools":[],"skills":[]}]}]} and nothing else.',
        signal: controller.signal,
      });
      const retryText = retryResult?.text || '';
      try {
        validated = parseAndValidateProposal(retryText, allowedTools, allowedSkills);
      } catch (retryErr) {
        throw new Error(
          `Failed to generate a valid company proposal: ${retryErr instanceof Error ? retryErr.message : String(retryErr)}`
        );
      }
    }
  } finally {
    clearTimeout(timer);
  }

  const companyId = 'default-company';
  const departments: ProposeCompanyOutput['departments'] = [];
  const agents: ProposeCompanyOutput['agents'] = [];
  const companyDepartments: ProposeCompanyOutput['companies'][0]['departments'] = [];

  let agentCounter = 0;
  validated.teams.forEach((team, teamIdx) => {
    const deptId = `dept-${teamIdx}`;
    const teamAgentIds: string[] = [];
    let leadAgentId: string | undefined;

    for (const rawAgent of team.agents) {
      const agentId = `agent-${agentCounter++}`;
      teamAgentIds.push(agentId);
      if (rawAgent.role === 'lead' && !leadAgentId) {
        leadAgentId = agentId;
      }

      const localizedName = {
        ar: rawAgent.name.ar,
        en: rawAgent.name.en,
      };
      const roleId =
        rawAgent.role === 'lead'
          ? 'Lead'
          : rawAgent.role === 'reviewer'
            ? 'Reviewer'
            : 'Specialist';

      agents.push({
        id: agentId,
        name: localizedName.ar || localizedName.en,
        localizedName,
        title: rawAgent.title,
        role: rawAgent.role,
        roleId,
        systemPrompt: rawAgent.systemPrompt,
        tools: rawAgent.tools,
        skills: rawAgent.skills,
        providerId: chosen.providerId,
        model: chosen.model,
      });
    }

    departments.push({
      id: deptId,
      name: team.name,
      icon: team.icon,
      managerId: leadAgentId || teamAgentIds[0],
    });

    companyDepartments.push({
      id: deptId,
      name: team.name,
      agents: teamAgentIds,
    });
  });

  return {
    companies: [
      {
        id: companyId,
        name: {
          ar: name || 'شركة جديدة',
          en: name || 'New Company',
        },
        domain: input.domain,
        description: about ? { ar: about, en: about } : undefined,
        departments: companyDepartments,
      },
    ],
    departments,
    agents,
  };
}
