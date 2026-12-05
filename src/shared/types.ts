/**
 * IPC Channel names for SweeT Office
 */
export const CHANNELS = [
  'getState',
  'addProvider',
  'updateProvider',
  'removeProvider',
  'setProviderKey',
  'clearProviderKey',
  'testProvider',
  'setToolKey',
  'testToolKey',
  'saveAgent',
  'removeAgent',
  'saveDepartment',
  'removeDepartment',
  'autoAssignModels',
  'proposeCompany',
  'createCompany',
  'updateCompany',
  'removeCompany',
  'switchCompany',
  'pickAttachments',
  'saveSchedule',
  'removeSchedule',
  'runScheduleNow',
  'benchAgent',
  'browserOpen',
  'browserCommand',
  'browserBounds',
  'listDeliverables',
  'searchRepos',
  'inspectRepo',
  'installSkill',
  'removeInstalledSkill',
  'updateSettings',
  'chooseWorkspace',
  'chooseSkillsDir',
  'resetSkillsDir',
  'checkRuntime',
  'refreshSkills',
  'openWorkspace',
  'openWorkspaceFile',
  'openExternal',
  'setTitleBarTheme',
  'listRuns',
  'getRun',
  'startRun',
  'followUp',
  'cancelRun',
  'deleteRun',
  'respondApproval',
  'pendingApprovals',
] as const;

export type Channel = typeof CHANNELS[number];

/**
 * Event channel names
 */
export const EVENT_RUN = 'event:run';
export const EVENT_APPROVAL = 'event:approval';
export const EVENT_APPROVAL_DISMISS = 'event:approval-dismiss';
export const EVENT_BROWSER = 'event:browser';

/**
 * Localized text types
 */
export interface LocalizedText {
  ar?: string;
  en?: string;
}

/**
 * Agent roles
 */
export interface AgentRole {
  id: string;
  name: LocalizedText;
  description: LocalizedText;
  systemPrompt: string;
}

/**
 * Run modes
 */
export type RunMode = 'company' | 'council' | 'chain' | 'chat';

/**
 * Provider types
 */
export interface Provider {
  id: string;
  name: string;
  apiKey: string;
  keyTail?: string;
  baseUrl?: string;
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

export interface ProviderPreset {
  id: string;
  name: string;
  providerId: string;
  model: string;
  contextWindow?: number;
  temperature?: number;
  maxTokens?: number;
}

/**
 * Agent definition
 */
export interface Agent {
  id: string;
  name: string;
  roleId: string;
  providerId: string;
  model: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Department
 */
export interface Department {
  id: string;
  name: string;
  description?: string;
  agents: string[];
  managerId?: string;
}

/**
 * Company
 */
export interface Company {
  id: string;
  name: string;
  domain?: string;
  description?: string;
  departments: string[];
}

/**
 * Run
 */
export interface Run {
  id: string;
  companyId: string;
  departmentId?: string;
  mode: RunMode;
  prompt?: string;
  status: 'pending' | 'running' | 'awaiting' | 'completed' | 'failed' | 'cancelled';
  steps: Step[];
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface Turn {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
}

export interface Step {
  id: string;
  agentId: string;
  turns: Turn[];
  status: 'pending' | 'running' | 'awaiting' | 'completed' | 'failed';
  diagnostics?: Record<string, unknown>;
  createdAt: string;
  completedAt?: string;
}

/**
 * Schedule
 */
export interface Schedule {
  id: string;
  name: string;
  cron: string;
  companyId: string;
  active: boolean;
  lastRun?: string;
  nextRun?: string;
}

/**
 * Approval Request
 */
export interface ApprovalRequest {
  id: string;
  type: 'tool' | 'agent';
  entityId: string;
  runId?: string;
  stepId?: string;
  reason: string;
  details?: Record<string, unknown>;
  createdAt: string;
  expiresAt?: string;
}

/**
 * App Settings
 */
export interface AppSettings {
  theme: 'light' | 'dark' | 'system';
  language: 'ar' | 'en';
  modelPolicy?: 'smart' | 'balanced' | 'quality' | 'economy';
  autoSaveApprovals: boolean;
  showWelcomeScreen: boolean;
  defaultWorkspace?: string;
  skillsDir: string;
  critiqueRounds?: number;
  tokenBudget?: number;
}

/**
 * Full Config type for IPC state
 */
export interface Config {
  companies: Company[];
  departments: Department[];
  agents: Agent[];
  providers: Provider[];
  schedules: Schedule[];
  settings: AppSettings;
  activeCompany: Company | null;
}

/**
 * IPC Result wrapper
 */
export interface IpcResult<T> {
  ok: boolean;
  value?: T;
  error?: string;
}

/**
 * Installed Skill
 */
export interface InstalledSkill {
  id: string;
  name: string;
  description?: string;
  version: string;
  enabled: boolean;
}