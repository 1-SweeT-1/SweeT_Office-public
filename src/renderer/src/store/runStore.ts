import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import type { Run, Step, Turn, ApprovalRequest } from '@shared/types';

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

    followUp: async (runId, prompt) => {
      if (typeof window?.api?.followUp !== 'undefined') {
        try {
          const result = await window.api.followUp(runId, prompt);
          return result.ok;
        } catch (e) {
          console.error('Failed to follow up:', e);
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
          if (get().activeRun?.id === runId) {
            set({ activeRun: null, activeStep: null, activeTurn: null, isRunning: false });
          }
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
            const steps = step && baseRun ? [...(baseRun.steps || []), step] : baseRun?.steps || [];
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
            const idx = steps.findIndex(s => s.agentId === data.agentId && s.status === 'running');
            const targetIdx = idx >= 0 ? idx : steps.length - 1;
            if (targetIdx >= 0) {
              const step = { ...steps[targetIdx] };
              step.turns = [
                {
                  id: 'live',
                  role: 'assistant',
                  content: data.text,
                  createdAt: new Date().toISOString(),
                } as any,
              ];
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
            const steps = (state.activeRun.steps || []).map(s =>
              s.id === data?.stepId || (s.agentId === data?.agentId && s.status === 'running')
                ? {
                    ...s,
                    status: 'completed' as const,
                    diagnostics: data?.diagnostics,
                    turns: data?.output
                      ? [{ id: data.stepId || 'out', role: 'assistant' as const, content: data.output, createdAt: new Date().toISOString() }]
                      : s.turns,
                  }
                : s
            );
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
          case 'run_failed':
            return {
              isRunning: false,
              lastError: data?.error,
              activeRun: state.activeRun ? { ...state.activeRun, status: 'failed' as const } : null,
              activeStep: null,
              activeTurn: null,
            } as any;
          case 'approval':
            if (!data?.id) return state;
            return {
              pendingApprovals: state.pendingApprovals.some(a => a.id === data.id)
                ? state.pendingApprovals
                : [...state.pendingApprovals, data],
            };
          case 'status':
            if (data?.status === 'awaiting' && state.activeRun) {
              const steps = (state.activeRun.steps || []).map((s, idx, arr) =>
                idx === arr.length - 1 ? { ...s, awaitingApproval: true } : s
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
      set((state) => ({
        pendingApprovals: [...state.pendingApprovals, approval],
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
  }))
);