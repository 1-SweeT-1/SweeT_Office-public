import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import type { Company, AppSettings, Provider, Agent, Department, Schedule } from '@shared/types';

type ActivePage = 'office' | 'runs' | 'agents' | 'models' | 'skills' | 'browser' | 'settings';

interface AppState {
  // State
  activePage: ActivePage;
  theme: 'dark' | 'light';
  lang: 'ar' | 'en';
  activeCompany: Company | null;
  settings: AppSettings;
  effectiveWorkspace?: string;
  legacyWorkspaceNotice?: boolean;
  providers: Provider[];
  agents: Agent[];
  departments: Department[];
  schedules: Schedule[];
  companies: Company[];

  // Actions
  setActivePage: (page: ActivePage) => void;
  toggleTheme: () => void;
  setTheme: (theme: 'dark' | 'light') => void;
  toggleLang: () => void;
  setLang: (lang: 'ar' | 'en') => void;
  switchCompany: (companyId: string) => void;
  createCompany: (company: any) => Promise<any>;
  updateCompany: (companyId: string, updates: any) => Promise<void>;
  removeCompany: (companyId: string) => Promise<void>;
  saveDepartment: (dept: any) => Promise<void>;
  removeDepartment: (deptId: string) => Promise<void>;
  saveAgent: (agent: Agent) => void;
  removeAgent: (agentId: string) => void;
  addProvider: (provider: Provider) => void;
  updateProvider: (providerId: string, provider: Partial<Provider>) => void;
  removeProvider: (providerId: string) => void;
  setProviderKey: (providerId: string, apiKey: string) => void;
  updateSettings: (settings: Partial<AppSettings>) => void;
  addSchedule: (schedule: Schedule) => void;
  removeSchedule: (scheduleId: string) => void;
  runScheduleNow: (scheduleId: string) => void;
  loadState: () => void;
}

// Helper to get initial state from window.api.getState()
async function getInitialState(): Promise<Partial<AppState>> {
  if (typeof window !== 'undefined' && window.api?.getState) {
    try {
      const result = await window.api.getState();
      if (result.ok && result.value) {
        const data = result.value as any;
        return {
          activeCompany: data.activeCompany || data.companies?.[0] || null,
          settings: data.settings,
          effectiveWorkspace: data.effectiveWorkspace || '',
          legacyWorkspaceNotice: Boolean(data.legacyWorkspaceNotice),
          providers: data.providers || [],
          agents: data.agents || [],
          departments: data.departments || [],
          schedules: data.schedules || [],
          companies: data.companies || [],
        } as Partial<AppState>;
      }
    } catch (e) {
      console.error('Failed to load initial state:', e);
    }
  }
  // Return default state with proper typing
  return {
    settings: {
      theme: 'dark',
      language: 'ar',
      autoSaveApprovals: true,
      showWelcomeScreen: true,
      skillsDir: '',
    },
    providers: [],
    agents: [],
    departments: [],
    schedules: [],
    companies: [],
    activeCompany: null,
  };
}

export const useAppStore = create<AppState>()(
  devtools(
    persist(
      (set, get) => ({
        // Initial state
        activePage: 'office',
        theme: 'dark',
        lang: 'ar',
        activeCompany: null,
        settings: {
          theme: 'dark',
          language: 'ar',
          autoSaveApprovals: true,
          showWelcomeScreen: true,
          skillsDir: '',
        },
        providers: [],
        agents: [],
        departments: [],
        schedules: [],
        companies: [],

        // Actions
        setActivePage: (page) => set({ activePage: page }),

        toggleTheme: () => {
          const current = get().theme;
          const next = current === 'dark' ? 'light' : 'dark';
          set({ theme: next, settings: { ...get().settings, theme: next } });
          window.api?.updateSettings?.({ theme: next }).catch?.(() => {});
          if (typeof document !== 'undefined') {
            document.documentElement.setAttribute('data-theme', next);
          }
        },

        setTheme: (theme) => {
          set({ theme, settings: { ...get().settings, theme } });
          window.api?.updateSettings?.({ theme }).catch?.(() => {});
          if (typeof document !== 'undefined') {
            document.documentElement.setAttribute('data-theme', theme);
          }
        },

        toggleLang: () => {
          const current = get().lang;
          const next = current === 'ar' ? 'en' : 'ar';
          set({ lang: next, settings: { ...get().settings, language: next } });
          window.api?.updateSettings?.({ language: next }).catch?.(() => {});
        },

        setLang: (lang) => {
          set({ lang, settings: { ...get().settings, language: lang } });
          window.api?.updateSettings?.({ language: lang }).catch?.(() => {});
        },

        switchCompany: async (companyId) => {
          if (typeof window?.api?.switchCompany !== 'undefined') {
            try {
              await window.api.switchCompany(companyId);
            } catch (e) {
              console.error('Failed to switch company:', e);
            }
          }
          const companies = get().companies;
          const company = companies.find(c => c.id === companyId) || null;
          set({ activeCompany: company });
        },

        createCompany: async (company: any) => {
          let created = company;
          if (typeof window?.api?.createCompany !== 'undefined') {
            const res = await window.api.createCompany(company);
            if (res?.ok && res.value) created = res.value;
          }
          const nextCompanies = [...get().companies.filter(c => c.id !== created.id), created];
          set({ companies: nextCompanies, activeCompany: created });
          return created;
        },

        updateCompany: async (companyId: string, updates: any) => {
          if (typeof window?.api?.updateCompany !== 'undefined') {
            await window.api.updateCompany({ id: companyId, patch: updates });
          }
          const companies = get().companies.map(c => (c.id === companyId ? { ...c, ...updates } : c));
          const activeCompany = get().activeCompany?.id === companyId ? { ...get().activeCompany!, ...updates } : get().activeCompany;
          set({ companies, activeCompany });
        },

        removeCompany: async (companyId: string) => {
          if (typeof window?.api?.removeCompany !== 'undefined') {
            await window.api.removeCompany(companyId);
          }
          const companies = get().companies.filter(c => c.id !== companyId);
          const activeCompany = get().activeCompany?.id === companyId ? (companies[0] || null) : get().activeCompany;
          set({ companies, activeCompany });
        },

        saveDepartment: async (dept: any) => {
          if (typeof window?.api?.saveDepartment !== 'undefined') {
            await window.api.saveDepartment(dept);
          }
          const departments = [...get().departments.filter(d => d.id !== dept.id), dept];
          set({ departments });
        },

        removeDepartment: async (deptId: string) => {
          if (typeof window?.api?.removeDepartment !== 'undefined') {
            await window.api.removeDepartment(deptId);
          }
          set({ departments: get().departments.filter(d => d.id !== deptId) });
        },

        saveAgent: async (agent) => {
          if (typeof window?.api?.saveAgent !== 'undefined') {
            try {
              await window.api.saveAgent(agent);
            } catch (e) {
              console.error('Failed to save agent:', e);
            }
          }
          const agents = get().agents.filter(a => a.id !== agent.id);
          set({ agents: [...agents, agent] });
        },

        removeAgent: async (agentId) => {
          if (typeof window?.api?.removeAgent !== 'undefined') {
            try {
              await window.api.removeAgent(agentId);
            } catch (e) {
              console.error('Failed to remove agent:', e);
            }
          }
          set({ agents: get().agents.filter(a => a.id !== agentId) });
        },

        addProvider: async (provider) => {
          if (typeof window?.api?.addProvider !== 'undefined') {
            try {
              await window.api.addProvider(provider);
            } catch (e) {
              console.error('Failed to add provider:', e);
            }
          }
          const providers = get().providers;
          const exists = providers.some(p => p.id === provider.id);
          set({
            providers: exists
              ? providers.map(p => (p.id === provider.id ? { ...p, ...provider } : p))
              : [...providers, provider],
          });
        },

        updateProvider: async (providerId, providerUpdates) => {
          if (typeof window?.api?.updateProvider !== 'undefined') {
            try {
              await window.api.updateProvider(providerId, providerUpdates);
            } catch (e) {
              console.error('Failed to update provider:', e);
            }
          }
          const providers = get().providers;
          const updated = providers.map(p => p.id === providerId ? { ...p, ...providerUpdates } : p);
          set({ providers: updated });
        },

        setProviderKey: async (providerId: string, apiKey: string) => {
          if (typeof window?.api?.setProviderKey !== 'undefined') {
            try {
              await window.api.setProviderKey({ providerId, apiKey });
            } catch (e) {
              console.error('Failed to set provider API key:', e);
            }
          }
          set((state) => ({
            providers: state.providers.map(p =>
              p.id === providerId ? { ...p, apiKey } : p
            )
          }));
        },

        testConnection: async (providerId: string) => {
          if (typeof window?.api?.testProvider !== 'undefined') {
            try {
              const result = await window.api.testProvider(providerId);
              return result;
            } catch (e) {
              console.error('Failed to test provider:', e);
              return { ok: false, error: String(e) };
            }
          }
          return { ok: false, error: 'testProvider not available' };
        },

        removeProvider: async (providerId) => {
          if (typeof window?.api?.removeProvider !== 'undefined') {
            try {
              await window.api.removeProvider(providerId);
            } catch (e) {
              console.error('Failed to remove provider:', e);
            }
          }
          set({ providers: get().providers.filter(p => p.id !== providerId) });
        },

        addSchedule: async (schedule) => {
          if (typeof window?.api?.saveSchedule !== 'undefined') {
            try {
              await window.api.saveSchedule(schedule);
            } catch (e) {
              console.error('Failed to add schedule:', e);
            }
          }
          set({ schedules: [...get().schedules, schedule] });
        },

        removeSchedule: async (scheduleId) => {
          if (typeof window?.api?.removeSchedule !== 'undefined') {
            try {
              await window.api.removeSchedule(scheduleId);
            } catch (e) {
              console.error('Failed to remove schedule:', e);
            }
          }
          set({ schedules: get().schedules.filter(s => s.id !== scheduleId) });
        },

        runScheduleNow: async (scheduleId) => {
          if (typeof window?.api?.runScheduleNow !== 'undefined') {
            try {
              const result = await window.api.runScheduleNow(scheduleId);
              return result;
            } catch (e) {
              console.error('Failed to run schedule now:', e);
              return { ok: false, error: String(e) };
            }
          }
          return { ok: false, error: 'runScheduleNow not available' };
        },

        updateSettings: async (settingsUpdates) => {
          let merged = { ...get().settings, ...settingsUpdates };
          if (typeof window?.api?.updateSettings !== 'undefined') {
            try {
              const res = await window.api.updateSettings(settingsUpdates);
              if (res?.ok && res?.value) {
                merged = { ...merged, ...(res.value as any) };
              }
            } catch (e) {
              console.error('Failed to update settings:', e);
            }
          }
          const nextLang = (merged.language || get().lang) as 'ar' | 'en';
          const nextTheme = merged.theme === 'system' ? 'dark' : ((merged.theme || get().theme) as 'light' | 'dark');
          if (typeof document !== 'undefined' && settingsUpdates.theme) {
            document.documentElement.setAttribute('data-theme', nextTheme);
          }
          set({
            settings: merged,
            ...(settingsUpdates.language ? { lang: nextLang } : {}),
            ...(settingsUpdates.theme ? { theme: nextTheme } : {}),
          });
        },

        loadState: async () => {
          const initial = await getInitialState();
          set({
            ...initial,
            theme: initial.settings?.theme === 'system' ? 'dark' : (initial.settings?.theme || 'dark'),
            lang: initial.settings?.language || 'ar',
            activeCompany: initial.activeCompany ?? null,
            providers: initial.providers || [],
            agents: initial.agents || [],
            departments: initial.departments || [],
            schedules: initial.schedules || [],
            companies: initial.companies || [],
            settings: initial.settings || {
              theme: 'dark',
              language: 'ar',
              autoSaveApprovals: true,
              showWelcomeScreen: true,
              skillsDir: '',
            },
          });
          // Apply theme and lang
          if (typeof document !== 'undefined') {
            document.documentElement.setAttribute('data-theme', initial.settings?.theme === 'system' ? 'dark' : (initial.settings?.theme || 'dark'));
            document.documentElement.setAttribute('lang', initial.settings?.language || 'ar');
          }
        },
      }),
      {
        name: 'sweet-office-storage',
        partialize: (state) => ({
          theme: state.theme,
          lang: state.lang,
          activePage: state.activePage,
        }),
      }
    )
  )
);

// Initialize store on module load
if (typeof window !== 'undefined') {
  useAppStore.getState().loadState();
}