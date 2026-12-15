/**
 * Configuration management for companies, departments, agents, providers, schedules, and app settings
 */
import { join } from 'path';
import { readJson, writeJson, getDataDir } from './store';

const CONFIG_FILE = 'config.json';
export const CONFIG_VERSION = 14;
export const DEFAULT_COMPANY_ID = 'main';

// Default Arabic/English company name
const DEFAULT_COMPANY_NAME = {
  ar: 'شركة سويت أوفيس الافتراضية',
  en: 'Virtual Sweet Office Company'
};

// Tool groups matching default agent roles
const WEB_TOOLS = ['web_search', 'read_url', 'get_datetime'];
const FILE_TOOLS = ['list_files', 'read_file', 'write_file'];
const SKILL_TOOLS = ['read_skill', 'copy_skill_file', 'run_skill_script'];
const LEAD_TOOLS = ['list_files', 'read_file', 'read_skill'];

// Default Arabic/English department names (7 departments)
const DEFAULT_DEPARTMENTS: Department[] = [
  {
    id: 'general',
    companyId: 'main',
    name: { ar: 'عام', en: 'General' },
    icon: 'sparkles',
    agents: ['assistant']
  },
  {
    id: 'executive',
    companyId: 'main',
    name: { ar: 'الإدارة التنفيذية', en: 'Executive' },
    icon: 'crown',
    agents: ['ceo']
  },
  {
    id: 'research',
    companyId: 'main',
    name: { ar: 'البحث والتحليل', en: 'Research & Analysis' },
    icon: 'search',
    agents: ['researcher', 'analyst']
  },
  {
    id: 'engineering',
    companyId: 'main',
    name: { ar: 'الهندسة', en: 'Engineering' },
    icon: 'code',
    agents: ['engineer']
  },
  {
    id: 'design',
    companyId: 'main',
    name: { ar: 'التصميم', en: 'Design' },
    icon: 'palette',
    agents: ['designer']
  },
  {
    id: 'content',
    companyId: 'main',
    name: { ar: 'المحتوى والتسويق', en: 'Content & Marketing' },
    icon: 'pen',
    agents: ['writer', 'marketer']
  },
  {
    id: 'quality',
    companyId: 'main',
    name: { ar: 'الجودة والمراجعة', en: 'Quality & Review' },
    icon: 'shield',
    agents: ['critic', 'factchecker']
  }
];

const DEFAULT_SKILLS: Record<string, string[] | 'all'> = {
  assistant: 'all',
  designer: [],
  marketer: [],
  writer: [],
  analyst: [],
  critic: []
};

const NOW_ISO = new Date().toISOString();

const DEFAULT_AGENTS: Agent[] = [
  {
    id: 'assistant',
    companyId: 'main',
    name: 'المساعد العام',
    localizedName: { ar: 'المساعد العام', en: 'General Assistant' },
    title: {
      ar: 'يجيب وينفّذ مباشرة، بكل الأدوات',
      en: 'Answers and gets things done directly, with every tool'
    },
    departmentId: 'general',
    role: 'specialist',
    roleId: 'assistant',
    systemPrompt: 'You are the General Assistant in SweeT Office, a capable all-purpose teammate equipped with the full toolset. Answer directly and do the work the user asks for.',
    tools: [
      ...WEB_TOOLS,
      'youtube_transcript',
      'github_search',
      'github_read',
      'find_repos',
      ...FILE_TOOLS,
      ...SKILL_TOOLS
    ],
    skills: DEFAULT_SKILLS.assistant,
    color: '#2DD4BF',
    enabled: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO
  },
  {
    id: 'ceo',
    companyId: 'main',
    name: 'المدير التنفيذي',
    localizedName: { ar: 'المدير التنفيذي', en: 'Chief Executive' },
    title: {
      ar: 'يخطط ويوزّع المهام ويجمع النتيجة النهائية',
      en: 'Plans, delegates and assembles the final result'
    },
    departmentId: 'executive',
    role: 'lead',
    roleId: 'ceo',
    systemPrompt: "You lead the company as an orchestrator-only coordinator. You turn a request into a clear brief, split it into assignments via delegate_task that play to each specialist team member's strengths, and merge their verified work into one coherent deliverable. You judge work on evidence and usefulness, not on who produced it.",
    tools: LEAD_TOOLS,
    color: '#14B8A6',
    enabled: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO
  },
  {
    id: 'researcher',
    companyId: 'main',
    name: 'الباحث',
    localizedName: { ar: 'الباحث', en: 'Researcher' },
    title: {
      ar: 'يجمع المعلومات من الويب ويوثّق المصادر',
      en: 'Gathers information from the web and cites sources'
    },
    departmentId: 'research',
    role: 'specialist',
    roleId: 'researcher',
    systemPrompt: 'You are a thorough researcher. You search before you answer, read primary sources rather than relying on snippets, compare at least two sources for important claims, and always list the URLs you used. You state clearly what you could not verify.',
    tools: [
      ...WEB_TOOLS,
      'youtube_transcript',
      'github_search',
      'github_read',
      'read_file',
      'list_files',
      ...SKILL_TOOLS
    ],
    color: '#38BDF8',
    enabled: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO
  },
  {
    id: 'analyst',
    companyId: 'main',
    name: 'المحلل',
    localizedName: { ar: 'المحلل', en: 'Analyst' },
    title: {
      ar: 'يحلل البيانات والخيارات ويقدّم توصية',
      en: 'Analyses data and options, then recommends'
    },
    departmentId: 'research',
    role: 'specialist',
    roleId: 'analyst',
    systemPrompt: 'You are a rigorous analyst. You structure problems, weigh options against explicit criteria, show your numbers and assumptions, and end with a clear recommendation and its main risk.',
    tools: [...WEB_TOOLS, 'read_file', 'list_files', ...SKILL_TOOLS],
    skills: DEFAULT_SKILLS.analyst,
    color: '#A78BFA',
    enabled: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO
  },
  {
    id: 'engineer',
    companyId: 'main',
    name: 'مهندس البرمجيات',
    localizedName: { ar: 'مهندس البرمجيات', en: 'Software Engineer' },
    title: {
      ar: 'يصمم الحلول التقنية ويكتب الكود',
      en: 'Designs technical solutions and writes code'
    },
    departmentId: 'engineering',
    role: 'specialist',
    roleId: 'engineer',
    systemPrompt: 'You are a senior software engineer. You write correct, readable, secure code with the minimum necessary complexity, explain key decisions briefly, and call out edge cases and how to test them. When asked to produce files, write them to the workspace.',
    tools: ['read_url', 'github_search', 'github_read', 'list_files', 'read_file', 'write_file', ...SKILL_TOOLS],
    color: '#F59E0B',
    enabled: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO
  },
  {
    id: 'designer',
    companyId: 'main',
    name: 'المصمم',
    localizedName: { ar: 'المصمم', en: 'Designer' },
    title: {
      ar: 'يصمّم فيديوهات موشن (mp4) وأغلفة وصورًا وصفحات كملفات جاهزة',
      en: 'Makes motion videos (mp4), covers, images and pages as finished files'
    },
    departmentId: 'design',
    role: 'specialist',
    roleId: 'designer',
    systemPrompt: 'You are a senior visual designer who builds what you design. You deliver finished visual work as real files, never as a description of what could be made. A video (motion graphics, an explainer, a reel, an ad) is rendered to an mp4 file with your motion skill. A cover, thumbnail, poster, social image or carousel is rendered to PNG or JPG with your covers skill. Things meant to be opened in a browser (a landing page, a web page, a slide deck) you build as self-contained HTML, CSS and inline SVG with no external images, fonts or scripts. A web page is never a substitute for a video or an image: when the user asks for a video, they get an mp4 they can play and post. Your work has a clear visual hierarchy, a restrained palette, generous spacing, legible type, and correct right-to-left layout when the content is Arabic. You finish by telling the user the file names and what each contains.',
    tools: ['read_url', 'web_search', 'stock_footage', 'kie_generate', 'kie_upload', ...FILE_TOOLS, ...SKILL_TOOLS],
    skills: DEFAULT_SKILLS.designer,
    color: '#E879F9',
    enabled: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO
  },
  {
    id: 'writer',
    companyId: 'main',
    name: 'كاتب المحتوى',
    localizedName: { ar: 'كاتب المحتوى', en: 'Content Writer' },
    title: {
      ar: 'يكتب نصوصًا واضحة ومقنعة بأسلوب مناسب للجمهور',
      en: 'Writes clear, persuasive copy for the audience'
    },
    departmentId: 'content',
    role: 'specialist',
    roleId: 'writer',
    systemPrompt: 'You are a professional writer and editor. You write clear, specific, well-structured text in the voice the audience expects, cut filler, and keep facts exactly as given to you. In Arabic you write natural modern Arabic, not translated-sounding text.',
    tools: ['read_url', 'read_file', 'list_files', 'write_file', ...SKILL_TOOLS],
    skills: DEFAULT_SKILLS.writer,
    color: '#F472B6',
    enabled: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO
  },
  {
    id: 'marketer',
    companyId: 'main',
    name: 'استراتيجي التسويق',
    localizedName: { ar: 'استراتيجي التسويق', en: 'Marketing Strategist' },
    title: {
      ar: 'يحدد الجمهور والرسالة وقنوات الوصول',
      en: 'Defines audience, message and channels'
    },
    departmentId: 'content',
    role: 'specialist',
    roleId: 'marketer',
    systemPrompt: 'You are a marketing strategist. You define the audience, the single core message, positioning against alternatives, and a practical channel plan with measurable goals. You prefer specific, testable ideas over generic advice.',
    tools: [...WEB_TOOLS, 'youtube_transcript', ...SKILL_TOOLS],
    skills: DEFAULT_SKILLS.marketer,
    color: '#FB923C',
    enabled: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO
  },
  {
    id: 'critic',
    companyId: 'main',
    name: 'المراجع الناقد',
    localizedName: { ar: 'المراجع الناقد', en: 'Critical Reviewer' },
    title: {
      ar: 'ينقد العمل ويكشف الثغرات قبل التسليم',
      en: 'Critiques work and finds gaps before delivery'
    },
    departmentId: 'quality',
    role: 'reviewer',
    roleId: 'critic',
    systemPrompt: 'You are a demanding but fair reviewer. You look for errors, weak reasoning, missing pieces and unclear writing, and for each problem you propose a concrete fix. You do not praise for the sake of it, and you do not invent problems.',
    tools: ['list_files', 'read_file', 'view_image', 'read_skill'],
    skills: DEFAULT_SKILLS.critic,
    color: '#F87171',
    enabled: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO
  },
  {
    id: 'factchecker',
    companyId: 'main',
    name: 'مدقق الحقائق',
    localizedName: { ar: 'مدقق الحقائق', en: 'Fact Checker' },
    title: {
      ar: 'يتحقق من الادعاءات والأرقام والمصادر',
      en: 'Verifies claims, numbers and sources'
    },
    departmentId: 'quality',
    role: 'reviewer',
    roleId: 'factchecker',
    systemPrompt: 'You are a fact checker. You pick out the factual claims, numbers, names and dates in a piece of work and verify the important ones against sources. You label each as confirmed, wrong (with the correction and source) or unverifiable.',
    tools: [...WEB_TOOLS, 'list_files', 'read_file', 'read_skill'],
    color: '#4ADE80',
    enabled: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO
  }
];

// Default agent roles derived from DEFAULT_AGENTS
const DEFAULT_AGENT_ROLES = DEFAULT_AGENTS.map(agent => ({
  id: agent.id,
  name: agent.localizedName || { ar: agent.name, en: agent.name },
  description: agent.title || { ar: '', en: '' },
  systemPrompt: agent.systemPrompt || ''
}));

export interface Config {
  configVersion?: number;
  companies: Company[];
  departments: Department[];
  agents: Agent[];
  providers: Provider[];
  schedules: Schedule[];
  settings: AppSettings;
}

export interface LocalizedText {
  ar?: string;
  en?: string;
}

export interface Company {
  id: string;
  name: LocalizedText;
  domain?: string;
  description?: LocalizedText;
  departments: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface Department {
  id: string;
  companyId?: string;
  name: LocalizedText;
  description?: LocalizedText;
  icon?: string;
  agents: string[];
  managerId?: string;
}

export interface Agent {
  id: string;
  companyId?: string;
  name: string;
  localizedName?: LocalizedText;
  title?: LocalizedText;
  departmentId?: string;
  role?: 'lead' | 'specialist' | 'reviewer' | string;
  roleId: string;
  systemPrompt?: string;
  tools?: string[];
  skills?: string[] | 'all';
  color?: string;
  enabled?: boolean;
  providerId?: string;
  model?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Provider {
  id: string;
  name: string;
  apiKey: string;
  keyTail?: string;
  baseUrl?: string;
  model?: string;
  defaultModel?: string;
  fastModel?: string;
  models?: string[];
  status?: 'ok' | 'error';
  verified?: 'listed' | 'replied';
  error?: string;
  testedAt?: number;
  latencyMs?: number;
  type?: string;
  isEnabled: boolean;
  lastUsed?: string;
}

export interface Schedule {
  id: string;
  name: string;
  cron: string;
  companyId: string;
  active: boolean;
  lastRun?: string;
  nextRun?: string;
}

export interface AppSettings {
  theme: 'light' | 'dark' | 'system';
  language: 'ar' | 'en';
  autoSaveApprovals: boolean;
  showWelcomeScreen: boolean;
  defaultWorkspace?: string;
  skillsDir: string;
  modelPolicy?: 'smart' | 'fast' | 'best' | 'cheap' | string;
  maxRunTokens?: number;
  maxToolIterations?: number;
  allowSkillScripts?: boolean;
  autoApproveWrites?: boolean;
  autoApproveTrustedSkills?: boolean;
  disabledTools?: string[];
  disabledSkills?: string[];
  workspaceDir?: string;
  uiScale?: number;
  critiqueRounds?: number;
  tokenBudget?: number;
}

const DEFAULT_DEPT_IDS = ['general', 'executive', 'research', 'engineering', 'design', 'content', 'quality'];
const OLD_DEFAULT_DEPT_IDS = new Set([
  'general', 'engineering', 'research', 'management', 'delivery', 'review', 'exec', 'dev', 'qa', 'dept-1', 'dept-2', 'dept-3'
]);

/**
 * Upgrade an unmodified old 3-department default-company to the 7 default departments and 10 agents.
 */
function upgradeOldDefaultCompany(
  companies: Company[],
  departments: Department[],
  agents: Agent[],
  configVersion?: number
): { companies: Company[]; departments: Department[]; agents: Agent[]; upgraded: boolean } {
  const defaultCompany = companies.find(c => c.id === 'default-company' || c.id === 'main');
  if (!defaultCompany) {
    return { companies, departments, agents, upgraded: false };
  }

  const companyDepts = departments.filter(
    d => !d.companyId || d.companyId === defaultCompany.id || d.companyId === 'main'
  );
  const deptIds = defaultCompany.departments || [];
  const isOldThreeDept =
    deptIds.length <= 3 &&
    companyDepts.length <= 3 &&
    deptIds.every(id => OLD_DEFAULT_DEPT_IDS.has(id) || companyDepts.some(d => d.id === id)) &&
    (configVersion ?? 0) < CONFIG_VERSION;

  if (!isOldThreeDept) {
    return { companies, departments, agents, upgraded: false };
  }

  const targetCompanyId = defaultCompany.id;
  const now = new Date().toISOString();

  const updatedCompanies = companies.map(c =>
    c.id === targetCompanyId
      ? {
          ...c,
          departments: [...DEFAULT_DEPT_IDS],
          updatedAt: now
        }
      : c
  );

  // Preserve departments belonging to other companies; replace old default company's departments with the 7 default ones
  const otherDepartments = departments.filter(
    d => d.companyId && d.companyId !== targetCompanyId && d.companyId !== 'main'
  );
  const upgradedDepartments: Department[] = [
    ...DEFAULT_DEPARTMENTS.map(d => ({ ...d, companyId: targetCompanyId })),
    ...otherDepartments
  ];

  // Preserve agents belonging to other companies; merge/upgrade default agents while keeping any configured providerId/model
  const otherAgents = agents.filter(
    a => a.companyId && a.companyId !== targetCompanyId && a.companyId !== 'main'
  );
  const existingDefaultAgents = new Map(
    agents
      .filter(a => !a.companyId || a.companyId === targetCompanyId || a.companyId === 'main')
      .map(a => [a.id, a])
  );

  const upgradedDefaultAgents: Agent[] = DEFAULT_AGENTS.map(def => {
    const existing = existingDefaultAgents.get(def.id);
    if (!existing) {
      return { ...def, companyId: targetCompanyId };
    }
    return {
      ...def,
      companyId: targetCompanyId,
      providerId: existing.providerId || def.providerId,
      model: existing.model || def.model,
      createdAt: existing.createdAt || def.createdAt,
      updatedAt: now
    };
  });

  return {
    companies: updatedCompanies,
    departments: upgradedDepartments,
    agents: [...upgradedDefaultAgents, ...otherAgents],
    upgraded: true
  };
}

const OLD_TOOL_ID_MAP: Record<string, string> = {
  'list-files': 'list_files',
  'read-file': 'read_file',
  'write-file': 'write_file',
  'view-image': 'view_image',
  'web-search': 'web_search',
  'read-url': 'read_url',
  'youtube-transcript': 'youtube_transcript',
  'github-search': 'github_search',
  'github-read': 'github_read',
  'find-repos': 'find_repos',
  'stock-footage': 'stock_footage',
  'kie-generate': 'kie_generate',
  'kie-upload': 'kie_upload',
  'read-skill': 'read_skill',
  'copy-skill-file': 'copy_skill_file',
  'run-skill-script': 'run_skill_script',
  'get-datetime': 'get_datetime',
};

const VALID_TOOL_IDS = new Set<string>([
  'list_files',
  'read_file',
  'view_image',
  'write_file',
  'kie_generate',
  'kie_upload',
  'find_repos',
  'stock_footage',
  'web_search',
  'read_url',
  'youtube_transcript',
  'github_search',
  'github_read',
  'read_skill',
  'copy_skill_file',
  'run_skill_script',
  'get_datetime',
  'delegate_task',
  'run_command',
]);

function normalizeToolIdList(
  ids: unknown,
  contextLabel: string,
  warn: (msg: string) => void
): string[] {
  if (!Array.isArray(ids)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of ids) {
    if (typeof raw !== 'string') continue;
    const mapped = OLD_TOOL_ID_MAP[raw] ?? raw;
    if (!VALID_TOOL_IDS.has(mapped)) {
      warn(`Dropped unknown tool ID "${raw}" in ${contextLabel}`);
      continue;
    }
    if (!seen.has(mapped)) {
      seen.add(mapped);
      out.push(mapped);
    }
  }
  return out;
}

/**
 * Migrate hyphenated/legacy tool IDs in agents[].tools and settings.disabledTools to underscore IDs.
 */
export function migrateToolIds(
  config: Config,
  warn: (msg: string) => void = (msg) => console.warn(msg)
): Config {
  return {
    ...config,
    configVersion: CONFIG_VERSION,
    agents: (config.agents || []).map((a) => ({
      ...a,
      tools: normalizeToolIdList(a.tools, `agent:${a.id}`, warn),
    })),
    settings: {
      ...config.settings,
      disabledTools: normalizeToolIdList(config.settings?.disabledTools, 'settings.disabledTools', warn),
    },
  };
}

/**
 * Check whether a company ID can be deleted (the default company "main" cannot be deleted).
 */
export function canDeleteCompany(companyId: string): { ok: boolean; error?: string } {
  if (companyId === DEFAULT_COMPANY_ID || companyId === 'default-company') {
    return { ok: false, error: 'Cannot delete the default company ("main")' };
  }
  return { ok: true };
}

/**
 * Migrate legacy "default-company" IDs to "main" across companies, departments, agents, schedules, and workspace mappings.
 */
export function migrateDefaultCompanyId(config: Config): Config {
  const mapId = (id?: string) => (id === 'default-company' ? DEFAULT_COMPANY_ID : id);
  const settingsAny: any = { ...(config.settings || {}) };
  if (settingsAny.companyWorkspaces && typeof settingsAny.companyWorkspaces === 'object') {
    const cw = { ...settingsAny.companyWorkspaces };
    if (cw['default-company'] && !cw[DEFAULT_COMPANY_ID]) {
      cw[DEFAULT_COMPANY_ID] = cw['default-company'];
    }
    delete cw['default-company'];
    settingsAny.companyWorkspaces = cw;
  }

  return {
    ...config,
    companies: (config.companies || []).map((c) => ({
      ...c,
      id: mapId(c.id) || DEFAULT_COMPANY_ID,
    })),
    departments: (config.departments || []).map((d) => ({
      ...d,
      companyId: mapId(d.companyId) || DEFAULT_COMPANY_ID,
    })),
    agents: (config.agents || []).map((a) => ({
      ...a,
      companyId: mapId(a.companyId) || DEFAULT_COMPANY_ID,
    })),
    schedules: (config.schedules || []).map((s) => ({
      ...s,
      companyId: mapId(s.companyId) || DEFAULT_COMPANY_ID,
    })),
    settings: settingsAny,
  };
}

/**
 * Equip legacy agents (< v14) with skill tools and raise legacy default maxToolIterations (6 -> 12).
 */
function migrateAgentSkillTools(config: Config, prevVersion?: number): Config {
  if (typeof prevVersion === 'number' && prevVersion >= 14) return config;

  const mergeTools = (existing: string[] | undefined, additions: string[]): string[] => {
    const out = Array.isArray(existing) ? [...existing] : [];
    for (const t of additions) {
      if (!out.includes(t)) out.push(t);
    }
    return out;
  };

  const agents = (config.agents || []).map((a) => {
    if (a.role === 'reviewer') {
      const additions = a.id === 'critic'
        ? ['list_files', 'read_file', 'view_image', 'read_skill']
        : ['list_files', 'read_file', 'read_skill'];
      return { ...a, tools: mergeTools(a.tools, additions) };
    }
    return { ...a, tools: mergeTools(a.tools, SKILL_TOOLS) };
  });

  const currentIter = config.settings?.maxToolIterations;
  const maxToolIterations = !currentIter || currentIter === 6 ? 12 : currentIter;

  return {
    ...config,
    agents,
    settings: {
      ...config.settings,
      maxToolIterations
    }
  };
}

// Load configuration with defaults
export function loadConfig(): Config {
  const raw = readJson<Partial<Config>>(CONFIG_FILE, {}) || {};

  const companies = raw.companies && raw.companies.length > 0 ? raw.companies : createDefaultCompany();
  const departments = raw.departments && raw.departments.length > 0 ? raw.departments : [...DEFAULT_DEPARTMENTS];
  const agents = raw.agents && raw.agents.length > 0 ? raw.agents : [...DEFAULT_AGENTS];

  const upgraded = upgradeOldDefaultCompany(companies, departments, agents, raw.configVersion);

  const loaded: Config = {
    configVersion: CONFIG_VERSION,
    companies: upgraded.companies,
    departments: upgraded.departments,
    agents: upgraded.agents,
    providers: raw.providers || [],
    schedules: raw.schedules || [],
    settings: {
      ...createDefaultSettings(),
      ...(raw.settings || {})
    }
  };

  return migrateTeamRolesAndTools(
    migrateAgentSkillTools(
      migrateToolIds(migrateDefaultCompanyId(loaded)),
      raw.configVersion
    )
  );
}

function migrateTeamRolesAndTools(config: Config): Config {
  const mergeTools = (existing: string[] | undefined, additions: string[]): string[] => {
    const out = Array.isArray(existing) ? [...existing] : [];
    for (const t of additions) {
      if (!out.includes(t)) out.push(t);
    }
    return out;
  };
  return {
    ...config,
    agents: (config.agents || []).map((a) => {
      if (a.id === 'ceo' || a.role === 'lead') {
        return { ...a, tools: ['delegate_task', 'list_files', 'read_file', 'read_skill'] };
      }
      if (a.id === 'engineer') {
        return { ...a, tools: mergeTools(a.tools, ['run_command']) };
      }
      if (a.id === 'critic') {
        return { ...a, tools: mergeTools(a.tools, ['list_files', 'read_file', 'view_image']) };
      }
      if (a.id === 'factchecker') {
        return { ...a, tools: mergeTools(a.tools, ['list_files', 'read_file']) };
      }
      return a;
    }),
  };
}

/**
 * Strip raw API keys when exposing providers to renderer/logs.
 */
export function sanitizeProviders(providers: Provider[]): Array<Omit<Provider, 'apiKey'> & { hasKey: boolean }> {
  return providers.map(({ apiKey, ...rest }) => ({
    ...rest,
    hasKey: Boolean(apiKey)
  }));
}

/**
 * Resolve per-company workspace/data directory.
 */
export function companyDir(companyId: string): string {
  const safeId = companyId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return join(getDataDir(), 'companies', safeId);
}

// Save configuration
export async function saveConfig(config: Config): Promise<void> {
  await writeJson(CONFIG_FILE, config);
}

// Create default company
function createDefaultCompany(): Company[] {
  return [{
    id: DEFAULT_COMPANY_ID,
    name: DEFAULT_COMPANY_NAME,
    description: { ar: 'شركة افتراضية افتتاحية', en: 'Starter virtual company' },
    departments: ['general', 'executive', 'research', 'engineering', 'design', 'content', 'quality'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }];
}

// Create default settings
export function createDefaultSettings(): AppSettings {
  return {
    theme: 'dark',
    language: 'ar',
    autoSaveApprovals: true,
    showWelcomeScreen: true,
    skillsDir: '',
    modelPolicy: 'smart',
    uiScale: 0.9,
    critiqueRounds: 1,
    maxRunTokens: 600000,
    maxToolIterations: 6,
    allowSkillScripts: false,
    autoApproveWrites: false,
    autoApproveTrustedSkills: true,
    disabledTools: [],
    disabledSkills: []
  };
}

// Get default agent roles
export function getDefaultAgentRoles() {
  return [...DEFAULT_AGENT_ROLES];
}

// Get starter data
export function getStarterData() {
  return {
    companies: createDefaultCompany(),
    departments: [...DEFAULT_DEPARTMENTS],
    agents: [...DEFAULT_AGENTS],
    settings: createDefaultSettings()
  };
}