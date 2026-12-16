import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import type { Run, Step, Turn, ApprovalRequest } from '@shared/types';

function findRunningStepIndex(steps: Step[], stepId?: string, agentId?: string): number {
  if (stepId) {
    const byId = steps.findIndex((s) => s.id === stepId);
    if (byId >= 0) return byId;
  }
  if (agentId) {
    for (let i = steps.length - 1; i >= 0; i--) {
      if (steps[i].status === 'running' && steps[i].agentId === agentId) return i;
    }
  }
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i].status === 'running') return i;
  }
  return steps.length - 1;
}

interface RunState {
  // State
  activeRun: Run | null;
  activeStep: Step | null;
  activeTurn: Turn | null;
  currentStepIndex: number;
  currentTurnIndex: number;
  pendingApprovals: ApprovalRequest[];
  isRunning: boolean;
  runHistory: Run[];

  // Actions
  startRun: (
    companyId: string,
    mode: 'company' | 'council' | 'chain' | 'chat',
    prompt: string,
    departmentId?: string,
    opts?: { agentId?: string; attachments?: Array<{ name: string; path: string }> }
  ) => Promise<string | null>;
  followUp: (runId: string, prompt: string) => Promise<boolean>;
  selectRun: (run: Run | null) => void;
  retryStep: (runId: string, stepId: string) => Promise<boolean>;
  cancelRun: (runId: string) => Promise<boolean>;
  loadRuns: (companyId?: string) => Promise<void>;
  onRunEvent: (event: { type: string; data?: any }) => void;
  onApproval: (approval: ApprovalRequest) => void;
  onApprovalDismiss: (approvalId: string) => void;
  addRunToHistory: (run: Run) => void;
}

export const useRunStore = create<RunState>()(
  devtools((set, get) => ({
    // Initial state
    activeRun: null,
    activeStep: null,
    activeTurn: null,
    currentStepIndex: 0,
    currentTurnIndex: 0,
    pendingApprovals: [],
    isRunning: false,
    runHistory: [],

    // Actions
    startRun: async (companyId, mode, prompt, departmentId, opts) => {
      if (typeof window?.api?.startRun !== 'undefined') {
        set({ lastError: undefined } as any);
        try {
          const result = await window.api.startRun({
            companyId,
            mode,
            prompt,
            departmentId,
            agentId: opts?.agentId,
            attachments: opts?.attachments,
          });
          const anyRes = result as { ok: boolean; error?: string; runId?: string; value?: { runId?: string } };
          const runId = anyRes.value?.runId || anyRes.runId;
          if (anyRes.ok && runId) {
            set((state: RunState) => {
              if (state.activeRun?.id === runId) {
                return { isRunning: state.activeRun.status === 'running' };
              }
              return {
                isRunning: true,
                activeRun: {
                  id: runId,
                  companyId,
                  mode,
                  status: 'running',
                  steps: [],
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                } as any,
              };
            });
            return runId;
          }
          if (anyRes.error) {
            set({ lastError: anyRes.error } as any);
          }
          return null;
        } catch (e) {
          console.error('Failed to start run:', e);
          return null;
        }
      }
      return null;
    },

    selectRun: (run) => {
      set({
        activeRun: run,
        isRunning: run?.status === 'running',
        activeStep: null,
        activeTurn: null,
        lastError: undefined,
      } as any);
    },

    followUp: async (runId, prompt) => {
      if (typeof window?.api?.followUp !== 'undefined') {
        try {
          set((state) => {
            const target = state.activeRun?.id === runId
              ? state.activeRun
              : state.runHistory.find((r) => r.id === runId) || null;
            const trimmed = prompt.trim();
            const lastStep = target?.steps?.[target.steps.length - 1];
            const pendingAgentId =
              target?.mode === 'company'
                ? target.steps?.find((s) => s.agentId === 'ceo')?.agentId || 'ceo'
                : lastStep?.agentId || 'ceo';
            const updatedTarget = target
              ? {
                  ...target,
                  status: 'running' as const,
                  steps: trimmed
                    ? [
                        ...(target.steps || []),
                        {
                          id: `pending-${Date.now()}`,
                          agentId: pendingAgentId,
                          status: 'running' as const,
                          turns: [
                            { id: `u_${Date.now()}`, role: 'user' as const, content: prompt, createdAt: new Date().toISOString() },
                          ],
                          createdAt: new Date().toISOString(),
                        } as Step,
                      ]
                    : target.steps,
                }
              : state.activeRun;
            return {
              isRunning: true,
              lastError: undefined,
              activeRun: updatedTarget,
            } as any;
          });
          const result = await window.api.followUp(runId, prompt);
          if (result.ok && typeof window?.api?.getRun === 'function') {
            const fresh = await window.api.getRun(runId).catch(() => null);
            if (fresh?.ok && fresh.value) {
              set((state) => ({
                isRunning: false,
                activeRun: fresh.value as Run,
                runHistory: [
                  fresh.value as Run,
                  ...state.runHistory.filter((r) => r.id !== runId).slice(0, 99),
                ],
              }));
              return true;
            }
          }
          if (!result.ok && typeof window?.api?.getRun !== 'undefined') {
            const fresh = await window.api.getRun(runId);
            if (fresh.ok && fresh.value) {
              const failedRun = fresh.value as Run;
              set((state) => ({
                activeRun: failedRun,
                isRunning: false,
                lastError: result.error,
                runHistory: [
                  failedRun,
                  ...state.runHistory.filter((r) => r.id !== runId).slice(0, 99),
                ],
              } as any));
              return false;
            }
          }
          set(() => ({
            isRunning: false,
            lastError: result.ok ? undefined : result.error,
          } as any));
          return result.ok;
        } catch (e) {
          console.error('Failed to follow up:', e);
          set({ isRunning: false });
          return false;
        }
      }
      return false;
    },

    retryStep: async (runId, stepId) => {
      if (typeof window?.api?.followUp !== 'undefined') {
        try {
          set((state) => ({
            isRunning: true,
            activeRun: state.activeRun
              ? {
                  ...state.activeRun,
                  status: 'running',
                  steps: state.activeRun.steps.map((s) =>
                    s.id === stepId ? { ...s, status: 'running' } : s
                  ),
                }
              : state.activeRun,
          }));
          const result = await (window.api.followUp as any)({
            runId,
            prompt: '',
            retryStepId: stepId,
          });
          return Boolean(result?.ok);
        } catch (e) {
          console.error('Failed to retry step:', e);
          set({ isRunning: false });
          return false;
        }
      }
      return false;
    },

    cancelRun: async (runId) => {
      if (typeof window?.api?.cancelRun !== 'undefined') {
        try {
          const result = await window.api.cancelRun(runId);
          set((state) => {
            if (state.activeRun?.id !== runId) return state;
            const cancelledRun = { ...state.activeRun, status: 'cancelled' as const };
            return {
              activeRun: null,
              activeStep: null,
              activeTurn: null,
              isRunning: false,
              runHistory: [
                cancelledRun,
                ...state.runHistory.filter((r) => r.id !== runId).slice(0, 99),
              ],
            };
          });
          return result.ok;
        } catch (e) {
          console.error('Failed to cancel run:', e);
          return false;
        }
      }
      return false;
    },

    onRunEvent: (event: { type: string; data?: any }) => {
      const { type, data } = event;
      set((state: RunState) => {
        switch (type) {
          case 'run_start': {
            const runId = data?.runId;
            if (!runId || state.activeRun?.id === runId) return state;
            return {
              isRunning: true,
              lastError: undefined,
              activeRun: {
                id: runId,
                companyId: data?.companyId || '',
                mode: data?.mode || 'chat',
                status: 'running',
                steps: [],
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              } as any,
            } as any;
          }
          case 'step_start': {
            const step = data?.step;
            const baseRun =
              state.activeRun ||
              (data?.runId
                ? ({
                    id: data.runId,
                    companyId: '',
                    mode: 'chat',
                    status: 'running',
                    steps: [],
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                  } as any)
                : null);
            let steps = baseRun?.steps || [];
            if (step && baseRun) {
              const pendingIdx = steps.findIndex(
                (s: Step) => typeof s.id === 'string' && s.id.startsWith('pending-') && s.status === 'running'
              );
              if (pendingIdx >= 0) {
                const pending = steps[pendingIdx];
                steps = steps.map((s: Step, i: number) =>
                  i === pendingIdx
                    ? { ...step, turns: pending.turns?.length ? pending.turns : step.turns || [] }
                    : s
                );
              } else {
                const parentIdx = findRunningStepIndex(steps);
                const isChildDelegate =
                  parentIdx >= 0 &&
                  steps[parentIdx]?.status === 'running' &&
                  step.agentId !== steps[parentIdx]?.agentId;
                steps = [
                  ...steps,
                  isChildDelegate ? { ...step, label: step.label || 'مفوّض' } : step,
                ];
              }
            }
            return {
              isRunning: true,
              activeStep: step || state.activeStep,
              currentStepIndex: data?.stepIndex ?? state.currentStepIndex,
              activeRun: baseRun ? { ...baseRun, steps } : null,
            };
          }
          case 'delta': {
            if (!state.activeRun || !data?.text) return state;
            const steps = [...(state.activeRun.steps || [])];
            const targetIdx = findRunningStepIndex(steps, data?.stepId, data?.agentId);
            if (targetIdx >= 0) {
              const step = { ...steps[targetIdx] };
              const existingTurns = Array.isArray(step.turns) ? [...step.turns] : [];
              const liveIdx = existingTurns.findIndex((t: any) => t.id === 'live');
              const liveTurn = {
                id: 'live',
                role: 'assistant',
                content: data.text,
                createdAt: new Date().toISOString(),
              } as any;
              if (liveIdx >= 0) {
                existingTurns[liveIdx] = liveTurn;
              } else {
                existingTurns.push(liveTurn);
              }
              step.turns = existingTurns;
              steps[targetIdx] = step;
              return { activeRun: { ...state.activeRun, steps } };
            }
            return state;
          }
          case 'step_complete': {
            if (!state.activeRun) {
              return {
                activeStep: null,
                currentStepIndex: state.currentStepIndex + 1,
              };
            }
            const curSteps = state.activeRun.steps || [];
            const targetIdx = findRunningStepIndex(curSteps, data?.stepId, data?.agentId);
            const targetStep = targetIdx >= 0 ? curSteps[targetIdx] : undefined;
            const hasSubsequentSteps = targetIdx >= 0 && targetIdx < curSteps.length - 1;
            const baseTurns = targetStep
              ? (Array.isArray(targetStep.turns) ? targetStep.turns : []).filter((t: any) => t.id !== 'live')
              : [];
            const userOnlyTurns = baseTurns.filter((t) => t.role === 'user');
            const toolsUsed = Array.isArray(data?.toolsUsed) && data.toolsUsed.length > 0
              ? data.toolsUsed
              : targetStep?.toolsUsed;

            let steps: Step[];
            if (hasSubsequentSteps && targetStep && data?.output && userOnlyTurns.length > 0) {
              steps = [
                ...curSteps.slice(0, targetIdx),
                {
                  ...targetStep,
                  id: `${targetStep.id}-req`,
                  status: 'completed' as const,
                  activeTool: undefined,
                  turns: userOnlyTurns,
                },
                ...curSteps.slice(targetIdx + 1),
                {
                  ...targetStep,
                  status: 'completed' as const,
                  label: targetStep.label || 'الخلاصة النهائية',
                  activeTool: undefined,
                  toolsUsed,
                  diagnostics: data?.diagnostics,
                  turns: [
                    {
                      id: data.stepId || 'out',
                      role: 'assistant' as const,
                      content: data.output,
                      createdAt: new Date().toISOString(),
                    },
                  ],
                },
              ];
            } else {
              steps = curSteps.map((s, idx) => {
                if (idx !== targetIdx) return s;
                const sBase = (Array.isArray(s.turns) ? s.turns : []).filter((t: any) => t.id !== 'live');
                const mergedTurns = data?.output
                  ? [
                      ...sBase,
                      { id: data.stepId || 'out', role: 'assistant' as const, content: data.output, createdAt: new Date().toISOString() },
                    ]
                  : sBase;
                return {
                  ...s,
                  status: 'completed' as const,
                  activeTool: undefined,
                  toolsUsed,
                  diagnostics: data?.diagnostics,
                  turns: mergedTurns,
                };
              });
            }
            return {
              activeStep: null,
              currentStepIndex: state.currentStepIndex + 1,
              activeRun: { ...state.activeRun, steps },
            };
          }
          case 'turn_update':
            return {
              activeTurn: data.turn || state.activeTurn,
              currentTurnIndex: data.turnIndex ?? state.currentTurnIndex,
            };
          case 'run_complete': {
            const completedRun = data?.run || (state.activeRun ? { ...state.activeRun, status: 'completed' as const } : null);
            return {
              isRunning: false,
              activeRun: completedRun,
              activeStep: null,
              activeTurn: null,
              runHistory: completedRun
                ? [completedRun, ...state.runHistory.filter(r => r.id !== completedRun.id).slice(0, 99)]
                : state.runHistory,
            };
          }
          case 'run_failed': {
            const failedRun = state.activeRun ? { ...state.activeRun, status: 'failed' as const } : null;
            return {
              isRunning: false,
              lastError: data?.error,
              activeRun: failedRun,
              activeStep: null,
              activeTurn: null,
              runHistory: failedRun
                ? [failedRun, ...state.runHistory.filter(r => r.id !== failedRun.id).slice(0, 99)]
                : state.runHistory,
            } as any;
          }
          case 'approval':
            if (!data?.id) return state;
            return {
              pendingApprovals: state.pendingApprovals.some(a => a.id === data.id)
                ? state.pendingApprovals
                : [...state.pendingApprovals, data],
            };
          case 'tool_start':
            if (state.activeRun) {
              const curSteps = state.activeRun.steps || [];
              const targetIdx = findRunningStepIndex(curSteps, data?.stepId, data?.agentId);
              const toolName = String(data?.tool || 'tool');
              const steps = curSteps.map((s, idx) => {
                if (idx !== targetIdx) return s;
                const prevTools = Array.isArray(s.toolsUsed) ? s.toolsUsed : [];
                const nextTools =
                  toolName !== 'delegate_task' && !prevTools.includes(toolName)
                    ? [...prevTools, toolName]
                    : prevTools;
                return { ...s, awaitingApproval: false, activeTool: toolName, toolsUsed: nextTools };
              });
              return { activeRun: { ...state.activeRun, steps } };
            }
            return state;
          case 'tool':
            if (state.activeRun) {
              const curSteps = state.activeRun.steps || [];
              const targetIdx = findRunningStepIndex(curSteps, data?.stepId, data?.agentId);
              const steps = curSteps.map((s, idx) =>
                idx === targetIdx ? { ...s, activeTool: undefined } : s
              );
              return { activeRun: { ...state.activeRun, steps } };
            }
            return state;
          case 'status':
            if (data?.status === 'awaiting' && state.activeRun) {
              const steps = (state.activeRun.steps || []).map((s, idx, arr) =>
                idx === arr.length - 1 ? { ...s, awaitingApproval: true, activeTool: undefined } : s
              );
              return { activeRun: { ...state.activeRun, steps } };
            }
            return state;
          case 'run_progress':
            if (state.activeRun) {
              return {
                activeRun: {
                  ...state.activeRun,
                  ...data,
                  updatedAt: new Date().toISOString(),
                },
              };
            }
            return state;
          default:
            return state;
        }
      });
    },

    onApproval: (approval) => {
      if (!approval?.id) return;
      set((state) => ({
        pendingApprovals: state.pendingApprovals.some((a) => a.id === approval.id)
          ? state.pendingApprovals
          : [...state.pendingApprovals, approval],
      }));
    },

    onApprovalDismiss: (approvalId) => {
      set((state) => ({
        pendingApprovals: state.pendingApprovals.filter(a => a.id !== approvalId),
      }));
    },

    addRunToHistory: (run) => {
      set((state) => ({
        runHistory: [run, ...state.runHistory.filter(r => r.id !== run.id).slice(0, 99)], // Keep last 100 runs
      }));
    },

    loadRuns: async (companyId?: string) => {
      if (typeof window?.api?.listRuns === 'undefined') return;
      try {
        const res = await window.api.listRuns(companyId);
        if (!res?.ok || !Array.isArray(res.value)) return;
        const current = get();
        let recoveredNotRunning = false;
        if (current.isRunning && current.activeRun?.id) {
          const activeId = current.activeRun.id;
          const diskMatch = (res.value as Run[]).find((r) => r.id === activeId);
          if (diskMatch && diskMatch.status !== 'running') {
            recoveredNotRunning = true;
          } else if (typeof (window.api as any)?.isRunActive === 'function') {
            try {
              const activeRes = await (window.api as any).isRunActive({ runId: activeId });
              if (activeRes?.ok && activeRes.value === false) {
                recoveredNotRunning = true;
              }
            } catch {
              // ignore
            }
          }
        }
        set((state) => {
          const stillRunning = recoveredNotRunning ? false : state.isRunning;
          const nextActiveRun = recoveredNotRunning ? null : state.activeRun;
          const byId = new Map<string, Run>();
          for (const diskRun of res.value as Run[]) {
            byId.set(diskRun.id, diskRun);
          }
          for (const memRun of state.runHistory) {
            const existing = byId.get(memRun.id);
            const memIsActive = stillRunning && nextActiveRun?.id === memRun.id;
            if (!existing || memIsActive) {
              byId.set(memRun.id, memRun);
            } else {
              const memTs = new Date(memRun.updatedAt || memRun.createdAt || 0).getTime();
              const diskTs = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
              if (memTs >= diskTs) {
                byId.set(memRun.id, memRun);
              }
            }
          }
          if (nextActiveRun) {
            const existing = byId.get(nextActiveRun.id);
            if (!existing || stillRunning) {
              byId.set(nextActiveRun.id, nextActiveRun);
            }
          }
          const merged = Array.from(byId.values())
            .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
            .slice(0, 100);
          return recoveredNotRunning
            ? {
                runHistory: merged,
                isRunning: false,
                activeRun: null,
                activeStep: null,
                activeTurn: null,
              }
            : { runHistory: merged };
        });
      } catch {
        // Ignore load errors
      }
    },
  }), { enabled: false })
);