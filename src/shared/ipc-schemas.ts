import { z } from 'zod';
import type { Channel } from './types';

const nonEmptyStr = z.string().min(1);
const anyStr = z.string();
const noArgs = z.tuple([]);
const optIdArg = z.union([
  z.tuple([]),
  z.tuple([anyStr]),
  z.tuple([z.record(z.unknown())]),
]);
const runIdArg = z.union([
  z.tuple([nonEmptyStr]),
  z.tuple([z.object({ runId: nonEmptyStr })]),
  z.tuple([z.object({ id: nonEmptyStr })]),
]);

export const IPC_SCHEMAS: Record<Channel, z.ZodTypeAny> = {
  getState: noArgs,
  addProvider: z.tuple([
    z.object({
      id: nonEmptyStr,
      name: nonEmptyStr,
      apiKey: anyStr.optional(),
      isEnabled: z.boolean().optional(),
    }).passthrough(),
  ]),
  updateProvider: z.union([
    z.tuple([nonEmptyStr, z.record(z.unknown())]),
    z.tuple([z.object({ providerId: nonEmptyStr, provider: z.record(z.unknown()) })]),
  ]),
  removeProvider: z.tuple([nonEmptyStr]),
  setProviderKey: z.union([
    z.tuple([nonEmptyStr, anyStr]),
    z.tuple([z.object({ providerId: nonEmptyStr, apiKey: anyStr })]),
  ]),
  clearProviderKey: z.tuple([nonEmptyStr]),
  testProvider: z.union([
    z.tuple([nonEmptyStr]),
    z.tuple([nonEmptyStr, z.boolean()]),
    z.tuple([z.object({ providerId: nonEmptyStr, full: z.boolean().optional() })]),
  ]),
  setToolKey: z.union([
    z.tuple([nonEmptyStr, anyStr]),
    z.tuple([z.object({ tool: nonEmptyStr, apiKey: anyStr })]),
  ]),
  testToolKey: z.union([
    z.tuple([nonEmptyStr]),
    z.tuple([z.object({ tool: nonEmptyStr })]),
  ]),
  saveAgent: z.tuple([z.object({ id: nonEmptyStr }).passthrough()]),
  removeAgent: z.tuple([nonEmptyStr]),
  saveDepartment: z.tuple([z.object({ id: nonEmptyStr }).passthrough()]),
  removeDepartment: z.tuple([nonEmptyStr]),
  autoAssignModels: z.tuple([nonEmptyStr]),
  proposeCompany: z.union([
    z.tuple([
      z.object({
        companyName: nonEmptyStr,
        domain: anyStr.optional(),
        description: anyStr.optional(),
        numTeams: z.number().optional(),
      }),
    ]),
    z.tuple([z.object({ prompt: nonEmptyStr })]),
  ]),
  createCompany: z.tuple([z.object({ id: nonEmptyStr }).passthrough()]),
  updateCompany: z.tuple([z.object({ id: nonEmptyStr, patch: z.record(z.unknown()) })]),
  removeCompany: z.tuple([nonEmptyStr]),
  switchCompany: z.tuple([nonEmptyStr]),
  pickAttachments: z.union([
    noArgs,
    z.tuple([z.object({ multiple: z.boolean().optional(), accept: z.array(anyStr).optional(), maxSize: z.number().optional() })]),
  ]),
  saveSchedule: z.tuple([z.object({ id: nonEmptyStr }).passthrough()]),
  removeSchedule: z.tuple([nonEmptyStr]),
  runScheduleNow: z.tuple([nonEmptyStr]),
  benchAgent: z.union([
    z.tuple([nonEmptyStr]),
    z.tuple([nonEmptyStr, anyStr]),
    z.tuple([z.object({ agentId: nonEmptyStr, prompt: anyStr }).passthrough()]),
  ]),
  browserOpen: z.tuple([anyStr]),
  browserCommand: z.union([
    z.tuple([nonEmptyStr]),
    z.tuple([z.object({ action: nonEmptyStr })]),
  ]),
  browserBounds: z.tuple([
    z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() }),
  ]),
  listDeliverables: optIdArg,
  searchRepos: z.union([
    z.tuple([anyStr]),
    z.tuple([z.object({ q: anyStr.optional(), query: anyStr.optional(), category: anyStr.optional(), limit: z.number().optional() })]),
  ]),
  inspectRepo: z.union([
    z.tuple([nonEmptyStr]),
    z.tuple([z.object({ repo: nonEmptyStr })]),
  ]),
  installSkill: z.union([
    z.tuple([nonEmptyStr]),
    z.tuple([
      z.object({
        repo: nonEmptyStr,
        skillPath: anyStr.optional(),
        targetDir: anyStr.optional(),
        trustSkill: z.boolean().optional(),
        inspectOnly: z.boolean().optional(),
        restoreArchive: z.boolean().optional(),
      }),
    ]),
  ]),
  removeInstalledSkill: z.union([
    z.tuple([nonEmptyStr]),
    z.tuple([z.object({ skillId: nonEmptyStr, targetDir: anyStr.optional() })]),
  ]),
  updateSettings: z.tuple([z.record(z.unknown())]),
  chooseWorkspace: noArgs,
  chooseSkillsDir: noArgs,
  resetSkillsDir: noArgs,
  checkRuntime: noArgs,
  refreshSkills: noArgs,
  openWorkspace: z.union([noArgs, z.tuple([anyStr])]),
  openWorkspaceFile: z.tuple([z.object({ companyId: anyStr, relPath: nonEmptyStr })]),
  openExternal: z.tuple([nonEmptyStr]),
  setTitleBarTheme: z.tuple([z.enum(['light', 'dark'])]),
  listRuns: optIdArg,
  getRun: runIdArg,
  startRun: z.union([
    z.tuple([nonEmptyStr, z.enum(['company', 'council', 'chain', 'chat']), nonEmptyStr]),
    z.tuple([nonEmptyStr, z.enum(['company', 'council', 'chain', 'chat']), nonEmptyStr, anyStr.optional()]),
    z.tuple([
      z.object({
        companyId: nonEmptyStr,
        mode: z.enum(['company', 'council', 'chain', 'chat']),
        prompt: nonEmptyStr,
        departmentId: anyStr.optional(),
        agentId: anyStr.optional(),
      }).passthrough(),
    ]),
  ]),
  followUp: z.union([
    z.tuple([nonEmptyStr, anyStr]),
    z.tuple([z.object({ runId: nonEmptyStr, prompt: anyStr, retryStepId: nonEmptyStr.optional() })]),
  ]),
  cancelRun: runIdArg,
  deleteRun: runIdArg,
  respondApproval: z.union([
    z.tuple([nonEmptyStr, z.enum(['approve', 'allow-run', 'deny'])]),
    z.tuple([z.object({ approvalId: nonEmptyStr, decision: z.enum(['approve', 'allow-run', 'deny']) })]),
  ]),
  pendingApprovals: noArgs,
};

export function validateIpcArgs(
  channel: string,
  args: unknown[]
): { ok: true; data: unknown[] } | { ok: false; error: { code: 'invalid'; detail: string } } {
  const schema = (IPC_SCHEMAS as Record<string, z.ZodTypeAny>)[channel];
  if (!schema) {
    return { ok: false, error: { code: 'invalid', detail: `Missing schema for ${channel}` } };
  }
  const parsed = schema.safeParse(args);
  if (!parsed.success) {
    return { ok: false, error: { code: 'invalid', detail: parsed.error.message } };
  }
  return { ok: true, data: parsed.data as unknown[] };
}
