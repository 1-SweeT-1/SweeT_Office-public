import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  ExternalLink,
  Key,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  XCircle,
  Zap,
} from 'lucide-react';
import { useAppStore } from '../store/appStore';
import type { Provider } from '@shared/types';

type ModelPolicy = 'smart' | 'balanced' | 'quality' | 'economy';
type VaultTab = 'vault' | 'registry' | 'usage';

interface PresetDef {
  id: string;
  name: string;
  type: 'anthropic' | 'openai';
  baseUrl?: string;
  defaultModel: string;
  fastModel: string;
  keyUrl?: string;
  color: string;
  requiresKey: boolean;
  local?: boolean;
  free?: boolean;
  editableBaseUrl?: boolean;
}

const PROVIDER_PRESETS: PresetDef[] = [
  {
    id: 'anthropic',
    name: 'Anthropic',
    type: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-sonnet-4-20250514',
    fastModel: 'claude-3-5-haiku-20241022',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    color: '#D97757',
    requiresKey: true,
  },
  {
    id: 'openai',
    name: 'OpenAI',
    type: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o',
    fastModel: 'gpt-4o-mini',
    keyUrl: 'https://platform.openai.com/api-keys',
    color: '#10A37F',
    requiresKey: true,
  },
  {
    id: 'google',
    name: 'Google Gemini',
    type: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    fastModel: 'gemini-2.0-flash',
    keyUrl: 'https://aistudio.google.com/apikey',
    color: '#4285F4',
    requiresKey: true,
    free: true,
  },
  {
    id: 'groq',
    name: 'Groq',
    type: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    fastModel: 'llama-3.1-8b-instant',
    keyUrl: 'https://console.groq.com/keys',
    color: '#F55036',
    requiresKey: true,
    free: true,
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    type: 'openai',
    baseUrl: 'https://api.cerebras.ai/v1',
    defaultModel: 'llama-3.3-70b',
    fastModel: 'llama3.1-8b',
    keyUrl: 'https://cloud.cerebras.ai/',
    color: '#8B5CF6',
    requiresKey: true,
    free: true,
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    type: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'anthropic/claude-sonnet-4',
    fastModel: 'meta-llama/llama-3.3-70b-instruct:free',
    keyUrl: 'https://openrouter.ai/keys',
    color: '#6366F1',
    requiresKey: true,
    free: true,
  },
  {
    id: 'mistral',
    name: 'Mistral',
    type: 'openai',
    baseUrl: 'https://api.mistral.ai/v1',
    defaultModel: 'mistral-large-latest',
    fastModel: 'mistral-small-latest',
    keyUrl: 'https://console.mistral.ai/api-keys',
    color: '#F59E0B',
    requiresKey: true,
    free: true,
  },
  {
    id: 'sambanova',
    name: 'SambaNova',
    type: 'openai',
    baseUrl: 'https://api.sambanova.ai/v1',
    defaultModel: 'Meta-Llama-3.3-70B-Instruct',
    fastModel: 'Meta-Llama-3.1-8B-Instruct',
    keyUrl: 'https://cloud.sambanova.ai/apis',
    color: '#EC4899',
    requiresKey: true,
    free: true,
  },
  {
    id: 'xai',
    name: 'xAI',
    type: 'openai',
    baseUrl: 'https://api.x.ai/v1',
    defaultModel: 'grok-3-beta',
    fastModel: 'grok-3-mini-beta',
    keyUrl: 'https://console.x.ai/',
    color: '#94A3B8',
    requiresKey: true,
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    type: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    fastModel: 'deepseek-chat',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    color: '#3B82F6',
    requiresKey: true,
  },
  {
    id: 'together',
    name: 'Together AI',
    type: 'openai',
    baseUrl: 'https://api.together.xyz/v1',
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    fastModel: 'meta-llama/Meta-Llama-3.1-8B-Instruct-Turbo',
    keyUrl: 'https://api.together.xyz/settings/api-keys',
    color: '#06B6D4',
    requiresKey: true,
  },
  {
    id: 'huggingface',
    name: 'Hugging Face',
    type: 'openai',
    baseUrl: 'https://router.huggingface.co/v1',
    defaultModel: 'Qwen/Qwen2.5-72B-Instruct',
    fastModel: 'Qwen/Qwen2.5-7B-Instruct',
    keyUrl: 'https://huggingface.co/settings/tokens',
    color: '#EAB308',
    requiresKey: true,
    free: true,
  },
  {
    id: 'moonshot',
    name: 'Kimi (Moonshot)',
    type: 'openai',
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'moonshot-v1-32k',
    fastModel: 'moonshot-v1-8k',
    keyUrl: 'https://platform.moonshot.cn/console/api-keys',
    color: '#64748B',
    requiresKey: true,
  },
  {
    id: 'siliconflow',
    name: 'SiliconFlow',
    type: 'openai',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'Qwen/Qwen2.5-72B-Instruct',
    fastModel: 'Qwen/Qwen2.5-7B-Instruct',
    keyUrl: 'https://cloud.siliconflow.cn/account/ak',
    color: '#7C3AED',
    requiresKey: true,
  },
  {
    id: 'ollama',
    name: 'Ollama',
    type: 'openai',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen2.5:14b',
    fastModel: 'qwen2.5:7b',
    color: '#CBD5E1',
    requiresKey: false,
    local: true,
    editableBaseUrl: true,
  },
  {
    id: 'lmstudio',
    name: 'LM Studio',
    type: 'openai',
    baseUrl: 'http://127.0.0.1:1234/v1',
    defaultModel: 'local-model',
    fastModel: 'local-model',
    color: '#38BDF8',
    requiresKey: false,
    local: true,
    editableBaseUrl: true,
  },
  {
    id: 'freellmapi',
    name: 'FreeLLMAPI',
    type: 'openai',
    baseUrl: 'http://127.0.0.1:31415/v1',
    defaultModel: 'auto',
    fastModel: '',
    keyUrl: 'https://freellmapi.co/',
    color: '#7C8798',
    requiresKey: true,
    local: true,
    free: true,
    editableBaseUrl: true,
  },
  {
    id: 'custom',
    name: 'Custom',
    type: 'openai',
    baseUrl: 'https://api.example.com/v1',
    defaultModel: 'gpt-4o',
    fastModel: 'gpt-4o-mini',
    color: '#A78BFA',
    requiresKey: true,
    editableBaseUrl: true,
  },
];

const TOOL_KEYS = [
  { id: 'brave', name: 'Brave Search', descAr: 'بحث ويب سريع وموثوق (اختياري — DuckDuckGo يعمل مجاناً)', descEn: 'Fast web search API (optional — DuckDuckGo works free)' },
  { id: 'tavily', name: 'Tavily', descAr: 'بحث ويب عميق للوكلاء', descEn: 'Deep web search for agents' },
  { id: 'serper', name: 'Serper (Google)', descAr: 'نتائج بحث Google السريعة للوكلاء', descEn: 'Google search results API for agents' },
  { id: 'github', name: 'GitHub Token', descAr: 'رفع سقف فحص المستودعات وتثبيت المهارات', descEn: 'Higher GitHub rate limits for repo explorer & skills' },
  { id: 'pexels', name: 'Pexels', descAr: 'صور ومقاطع مجانية للعروض', descEn: 'Stock photos & videos' },
  { id: 'kie', name: 'Kie.ai', descAr: 'توليد صور وفيديو بالذكاء الاصطناعي', descEn: 'AI image & video generation' },
];

export default function ModelsPage() {
  const {
    providers,
    agents,
    settings,
    lang,
    addProvider,
    updateProvider,
    removeProvider,
    setProviderKey,
    updateSettings,
    saveAgent,
    loadState,
  } = useAppStore();

  const isAr = lang === 'ar';
  const currentPolicy: ModelPolicy = (settings?.modelPolicy as ModelPolicy) || 'smart';

  const [activeTab, setActiveTab] = useState<VaultTab>('vault');
  const [registrySearch, setRegistrySearch] = useState('');
  const [applyingAllFor, setApplyingAllFor] = useState<string | null>(null);
  const [appliedAllMsg, setAppliedAllMsg] = useState<Record<string, string>>({});
  const [editingKeyFor, setEditingKeyFor] = useState<Record<string, boolean>>({});
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [baseUrlDrafts, setBaseUrlDrafts] = useState<Record<string, string>>({});
  const [testingState, setTestingState] = useState<Record<string, 'quick' | 'full' | null>>({});
  const [toolKeyDrafts, setToolKeyDrafts] = useState<Record<string, string>>({});
  const [toolKeySaved, setToolKeySaved] = useState<Record<string, boolean>>({});
  const [toolKeyTestResult, setToolKeyTestResult] = useState<Record<string, { ok: boolean; msg: string }>>({});
  const [showToolKeys, setShowToolKeys] = useState(false);
  const [showAllProviders, setShowAllProviders] = useState(false);

  useEffect(() => {
    window.api?.getState?.().then((res: any) => {
      if (res?.ok && res?.value?.toolKeys) {
        setToolKeySaved(res.value.toolKeys);
      }
    }).catch(() => {});
  }, []);

  const uniqueProviders = useMemo(() => {
    const map = new Map<string, Provider>();
    for (const p of providers) {
      if (p?.id) map.set(p.id, p);
    }
    return Array.from(map.values());
  }, [providers]);

  const policyOptions: { id: ModelPolicy; labelAr: string; labelEn: string }[] = [
    { id: 'smart', labelAr: 'الراوتر الذكي', labelEn: 'Smart Router' },
    { id: 'balanced', labelAr: 'متوازن', labelEn: 'Balanced' },
    { id: 'quality', labelAr: 'أعلى جودة', labelEn: 'Quality' },
    { id: 'economy', labelAr: 'الأوفر', labelEn: 'Economy' },
  ];

  const handleAddPreset = async (preset: PresetDef) => {
    if (uniqueProviders.some(p => p.id === preset.id)) return;
    await addProvider({
      id: preset.id,
      name: preset.name,
      apiKey: preset.requiresKey ? '' : 'local',
      baseUrl: preset.baseUrl,
      defaultModel: preset.defaultModel,
      fastModel: preset.fastModel,
      type: preset.type,
      isEnabled: true,
    });
  };

  const handleSaveKey = async (providerId: string) => {
    const val = (keyDrafts[providerId] || '').trim();
    if (!val) return;
    await setProviderKey(providerId, val);
    setKeyDrafts(prev => ({ ...prev, [providerId]: '' }));
    setEditingKeyFor(prev => ({ ...prev, [providerId]: false }));
    await loadState();
  };

  const handleClearKey = async (providerId: string) => {
    if (window.api?.clearProviderKey) {
      await window.api.clearProviderKey(providerId);
      setEditingKeyFor(prev => ({ ...prev, [providerId]: false }));
      await loadState();
    }
  };

  const handleApplyToAllAgents = async (provider: any) => {
    const rawModel = String(provider?.defaultModel || provider?.models?.[0] || '').trim();
    const cleanModel = /generativelanguage\.googleapis\.com/i.test(String(provider?.baseUrl || ''))
      ? rawModel.replace(/^models\//i, '')
      : rawModel;
    if (!provider?.id || !cleanModel) return;
    setApplyingAllFor(provider.id);
    try {
      for (const ag of agents) {
        await saveAgent({ ...ag, providerId: provider.id, model: cleanModel });
      }
      await loadState();
      setAppliedAllMsg((prev) => ({
        ...prev,
        [provider.id]: isAr
          ? `تم التطبيق على ${agents.length} موظف (${cleanModel})`
          : `Applied to ${agents.length} agents (${cleanModel})`,
      }));
      setTimeout(() => {
        setAppliedAllMsg((prev) => {
          const next = { ...prev };
          delete next[provider.id];
          return next;
        });
      }, 4000);
    } finally {
      setApplyingAllFor(null);
    }
  };

  const handleTest = async (providerId: string, full: boolean) => {
    setTestingState(prev => ({ ...prev, [providerId]: full ? 'full' : 'quick' }));
    try {
      await window.api?.testProvider(providerId, full);
      await loadState();
    } finally {
      setTestingState(prev => ({ ...prev, [providerId]: null }));
    }
  };

  const handleSaveToolKey = async (toolId: string) => {
    const val = (toolKeyDrafts[toolId] || '').trim();
    if (!val) return;
    await window.api?.setToolKey({ tool: toolId, apiKey: val });
    setToolKeyDrafts(prev => ({ ...prev, [toolId]: '' }));
    setToolKeySaved(prev => ({ ...prev, [toolId]: true }));
  };

  const handleTestToolKey = async (toolId: string) => {
    try {
      const res = await window.api?.testToolKey?.({ tool: toolId });
      const hasSaved = Boolean(res?.ok && res?.value);
      setToolKeyTestResult(prev => ({
        ...prev,
        [toolId]: {
          ok: hasSaved,
          msg: hasSaved
            ? (isAr ? 'محفوظ وجاهز' : 'Configured')
            : (typeof res?.error === 'string'
                ? res.error
                : (res?.error as any)?.message || (isAr ? 'لا يوجد مفتاح محفوظ' : 'No key saved')),
        },
      }));
    } catch (e: any) {
      setToolKeyTestResult(prev => ({
        ...prev,
        [toolId]: { ok: false, msg: e?.message || 'Error' },
      }));
    }
  };

  const formatCheckedAt = (ts?: number) => {
    if (!ts) return '';
    try {
      return new Intl.DateTimeFormat(isAr ? 'ar-EG' : 'en-US', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ts));
    } catch {
      return '';
    }
  };

  const registryRows = useMemo(() => {
    const q = registrySearch.trim().toLowerCase();
    const rows: { providerId: string; providerName: string; model: string; role: 'default' | 'fast' | 'available' }[] = [];
    for (const p of uniqueProviders) {
      const list = new Set<string>(p.models || []);
      if (p.defaultModel) list.add(p.defaultModel);
      if (p.fastModel) list.add(p.fastModel);
      for (const m of list) {
        if (!q || m.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)) {
          const role = m === p.defaultModel ? 'default' : m === p.fastModel ? 'fast' : 'available';
          rows.push({ providerId: p.id, providerName: p.name, model: m, role });
        }
      }
    }
    return rows;
  }, [uniqueProviders, registrySearch]);

  return (
    <div style={{ width: '100%', display: 'grid', gap: '16px' }}>
      {/* Unified Segmented Sub-navigation */}
      <div className="tabs">
        {(
          [
            { id: 'vault', ar: 'المفاتيح', en: 'Vault' },
            { id: 'registry', ar: 'سجل النماذج', en: 'Models Registry' },
            { id: 'usage', ar: 'الاستهلاك', en: 'Usage' },
          ] as const
        ).map(tab => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              className={`tab ${active ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {isAr ? tab.ar : tab.en}
            </button>
          );
        })}
      </div>

      {activeTab === 'vault' && (
        <>
          <div className="page-head">
            <div>
              <h1>{isAr ? 'خزنة المفاتيح' : 'Key Vault'}</h1>
              <p className="subtitle">
                {isAr
                  ? 'مفاتيحك مشفّرة بتشفير ويندوز المرتبط بحسابك، ومحفوظة على هذا الجهاز فقط. بعد الحفظ لا يمكن عرض المفتاح مرة أخرى، ولا يصل إلى الواجهة ولا إلى أي وكيل.'
                  : 'Your API keys are encrypted with Windows DPAPI and stored locally on this device only.'}
              </p>
            </div>
          </div>

          <div className="v2-split-models">
          <div style={{ display: 'grid', gap: 16, minWidth: 0 }}>
          {/* Model Policy Card */}
          <div className="card pad-lg policy-row">
            <div className="text">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 650 }}>
                <Sparkles size={16} />
                <span>{isAr ? 'سياسة اختيار النماذج' : 'Model Routing Policy'}</span>
              </div>
              <span>
                {isAr
                  ? 'يختار الراوتر الذكي النموذج الأنسب لكل مهمة بين الدقة والتكلفة.'
                  : 'Smart router balances capability and cost per task.'}
              </span>
            </div>

            <div className="segmented" role="group" aria-label="Model Policy">
              {policyOptions.map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={currentPolicy === opt.id}
                  onClick={() => updateSettings({ modelPolicy: opt.id })}
                >
                  {isAr ? opt.labelAr : opt.labelEn}
                </button>
              ))}
            </div>
          </div>

          {/* Configured Providers ("شركاتك") */}
          <div style={{ display: 'grid', gap: 12 }}>
            <div className="section-title">
              <h2>{isAr ? 'شركاتك' : 'Your Providers'}</h2>
              <span className="badge">{uniqueProviders.length}</span>
            </div>

            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 14 }}>
              {uniqueProviders.map(provider => {
                const preset = PROVIDER_PRESETS.find(pr => pr.id === provider.id);
                const acceptsKey = preset ? preset.requiresKey : true;
                const hasKey = Boolean(provider.apiKey && provider.apiKey.length > 0 && provider.apiKey !== 'local');
                const modelsList = provider.models || [];
                const testing = testingState[provider.id];
                const isEditingKey = Boolean(editingKeyFor[provider.id]) || !hasKey;
                const baseUrlVal = baseUrlDrafts[provider.id] ?? provider.baseUrl ?? preset?.baseUrl ?? '';
                const defaultModelOptions = Array.from(
                  new Set([
                    ...(provider.defaultModel ? [provider.defaultModel] : []),
                    ...modelsList,
                    ...(preset?.defaultModel ? [preset.defaultModel] : []),
                  ])
                );
                const fastModelOptions = Array.from(
                  new Set([
                    ...(provider.fastModel ? [provider.fastModel] : []),
                    ...modelsList,
                  ])
                );

                return (
                  <div key={provider.id} className="card pad-lg provider">
                    <div className="line" style={{ justifyContent: 'space-between' }}>
                      <div className="name">
                        {preset && (
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              background: preset.color,
                              display: 'inline-block',
                            }}
                          />
                        )}
                        <span>{provider.name}</span>
                        {provider.status === 'ok' ? (
                          <span className="badge ok">
                            <CheckCircle2 size={11} style={{ marginInlineEnd: 4 }} />
                            {isAr ? 'متصل' : 'Connected'}
                          </span>
                        ) : provider.status === 'error' ? (
                          <span className="badge bad">
                            <XCircle size={11} style={{ marginInlineEnd: 4 }} />
                            {isAr ? 'خطأ' : 'Error'}
                          </span>
                        ) : !acceptsKey ? (
                          <span className="badge ok">{isAr ? 'محلي' : 'Local'}</span>
                        ) : hasKey ? (
                          <span className="badge ok">{isAr ? 'مفتاح محفوظ' : 'Key saved'}</span>
                        ) : (
                          <span className="badge warn">{isAr ? 'بدون مفتاح' : 'No key'}</span>
                        )}
                      </div>

                      <div className="line">
                        {preset?.keyUrl && (
                          <button
                            type="button"
                            className="btn ghost sm"
                            onClick={() => window.api?.openExternal(preset.keyUrl!)}
                            title={isAr ? 'احصل على مفتاح' : 'Get API Key'}
                          >
                            <ExternalLink size={13} />
                            <span>{isAr ? 'مفتاح' : 'Get key'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => removeProvider(provider.id)}
                          title={isAr ? 'إزالة المزود' : 'Remove provider'}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Status & testedAt summary line */}
                    {(provider.status === 'ok' || provider.error) && (
                      <div style={{ fontSize: 12, color: provider.status === 'error' ? 'var(--bad)' : 'var(--text-2)' }}>
                        {provider.status === 'ok' ? (
                          <>
                            {isAr ? 'المفتاح مقبول' : 'Key accepted'}
                            {modelsList.length > 0 && ` · ${isAr ? 'النماذج المتاحة' : 'Models'}: ${modelsList.length}`}
                            {provider.latencyMs !== undefined && ` · ${provider.latencyMs}ms`}
                            {provider.testedAt && ` · ${isAr ? 'آخر فحص' : 'Checked'} ${formatCheckedAt(provider.testedAt)}`}
                          </>
                        ) : (
                          provider.error
                        )}
                      </div>
                    )}

                    {/* Editable Base URL */}
                    {(preset?.editableBaseUrl || preset?.local || provider.id === 'custom') && (
                      <input
                        className="input"
                        dir="ltr"
                        style={{ fontSize: 12 }}
                        value={baseUrlVal}
                        onChange={e =>
                          setBaseUrlDrafts(prev => ({ ...prev, [provider.id]: e.target.value }))
                        }
                        onBlur={() =>
                          updateProvider(provider.id, { baseUrl: baseUrlVal.trim() || undefined })
                        }
                        placeholder="http://127.0.0.1:31415/v1"
                      />
                    )}

                    {/* API Key Controls (including FreeLLMAPI) */}
                    {acceptsKey && (
                      hasKey && !isEditingKey ? (
                        <div className="line" style={{ justifyContent: 'space-between', fontSize: 12 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-2)' }}>
                            <Lock size={13} />
                            {isAr
                              ? `مفتاح محفوظ ينتهي بـ ${provider.keyTail || '****'}`
                              : `Saved key ending in ${provider.keyTail || '****'}`}
                          </span>
                          <div className="line">
                            <button
                              type="button"
                              className="btn ghost sm"
                              onClick={() => setEditingKeyFor(prev => ({ ...prev, [provider.id]: true }))}
                            >
                              {isAr ? 'استبدال المفتاح' : 'Replace key'}
                            </button>
                            <button
                              type="button"
                              className="btn ghost sm"
                              onClick={() => handleClearKey(provider.id)}
                            >
                              {isAr ? 'حذف المفتاح' : 'Delete key'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="key-form">
                          <input
                            type="password"
                            className="input"
                            dir="ltr"
                            value={keyDrafts[provider.id] ?? ''}
                            onChange={e =>
                              setKeyDrafts(prev => ({ ...prev, [provider.id]: e.target.value }))
                            }
                            placeholder={isAr ? 'أدخل API Key' : 'Enter API Key'}
                          />
                          <button
                            type="button"
                            className="btn primary sm"
                            onClick={() => handleSaveKey(provider.id)}
                          >
                            <Key size={13} />
                            <span>{isAr ? 'حفظ' : 'Save'}</span>
                          </button>
                          {hasKey && (
                            <button
                              type="button"
                              className="btn ghost sm"
                              onClick={() => setEditingKeyFor(prev => ({ ...prev, [provider.id]: false }))}
                            >
                              {isAr ? 'إلغاء' : 'Cancel'}
                            </button>
                          )}
                        </div>
                      )
                    )}

                    {/* Primary Model & Economy Model selectors */}
                    <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                      <span style={{ color: 'var(--text-2)' }}>
                        {isAr ? 'النموذج الأساسي' : 'Primary model'}
                      </span>
                      {defaultModelOptions.length > 0 ? (
                        <select
                          className="input"
                          dir="ltr"
                          value={provider.defaultModel || defaultModelOptions[0] || ''}
                          onChange={e =>
                            updateProvider(provider.id, { defaultModel: e.target.value })
                          }
                        >
                          {defaultModelOptions.map(m => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          className="input"
                          dir="ltr"
                          value={provider.defaultModel || ''}
                          onChange={e =>
                            updateProvider(provider.id, { defaultModel: e.target.value })
                          }
                          placeholder={preset?.defaultModel || 'model-id'}
                        />
                      )}
                    </label>

                    <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                      <span style={{ color: 'var(--text-2)' }}>
                        {isAr ? 'النموذج الاقتصادي' : 'Economy model'}
                      </span>
                      <select
                        className="input"
                        dir="ltr"
                        value={provider.fastModel || ''}
                        onChange={e =>
                          updateProvider(provider.id, { fastModel: e.target.value })
                        }
                      >
                        <option value="">{isAr ? 'نفس النموذج الأساسي' : 'Same as primary model'}</option>
                        {fastModelOptions.map(m => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                      <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
                        {isAr
                          ? 'يُستخدم لباقي الفريق في السياسة المتوازنة، ولكل الفريق في الاقتصادية.'
                          : 'Used for supporting agents in Balanced mode and all agents in Economy mode.'}
                      </span>
                    </label>

                    {/* Apply to All Agents + Test Connection & Full Test buttons */}
                    <div className="line" style={{ justifyContent: 'flex-end', flexWrap: 'wrap', gap: 6 }}>
                      {appliedAllMsg[provider.id] && (
                        <span style={{ fontSize: 11, color: 'var(--success, #22c55e)', marginInlineEnd: 'auto' }}>
                          ✓ {appliedAllMsg[provider.id]}
                        </span>
                      )}
                      <button
                        type="button"
                        className="btn primary sm"
                        disabled={Boolean(applyingAllFor)}
                        onClick={() => handleApplyToAllAgents(provider)}
                        title={isAr ? 'تعيين هذا المزود والموديل الافتراضي لكل الموظفين دفعة واحدة' : 'Assign this provider & default model to all agents'}
                      >
                        <span>
                          {applyingAllFor === provider.id
                            ? isAr ? 'جاري التطبيق...' : 'Applying...'
                            : isAr ? 'تطبيق على كل الموظفين' : 'Apply to all agents'}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="btn sm"
                        disabled={Boolean(testing)}
                        onClick={() => handleTest(provider.id, false)}
                      >
                        <RefreshCw size={13} />
                        <span>
                          {testing === 'quick'
                            ? isAr ? 'جاري الفحص...' : 'Testing...'
                            : isAr ? 'اختبار الاتصال' : 'Test connection'}
                        </span>
                      </button>

                      <button
                        type="button"
                        className="btn sm"
                        disabled={Boolean(testing)}
                        onClick={() => handleTest(provider.id, true)}
                      >
                        <Zap size={13} />
                        <span>
                          {testing === 'full'
                            ? isAr ? 'جاري الاختبار...' : 'Testing...'
                            : isAr ? 'اختبار كامل' : 'Full test'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Add Provider Presets ("أضف شركة") — Collapsible when a provider is already configured */}
          <div className="card pad-lg" style={{ display: 'grid', gap: 12 }}>
            <button
              type="button"
              className="row between"
              onClick={() => setShowAllProviders((v) => !v)}
              aria-expanded={showAllProviders || uniqueProviders.length === 0}
              style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, width: '100%' }}
            >
              <div style={{ textAlign: 'start' }}>
                <strong>{isAr ? 'أضف شركة أو مزوّد آخر' : 'Add Provider'}</strong>
                <div className="small muted">
                  {isAr
                    ? `OpenAI · Anthropic · Gemini · DeepSeek · Ollama · LM Studio (+${Math.max(0, PROVIDER_PRESETS.length - 6)})`
                    : `${PROVIDER_PRESETS.length} cloud and local providers available`}
                </div>
              </div>
              <span className="badge">
                {showAllProviders || uniqueProviders.length === 0
                  ? (isAr ? 'إخفاء القائمة ▴' : 'Hide ▴')
                  : (isAr ? `عرض الـ ${PROVIDER_PRESETS.length} مزوّد ▾` : `Show ${PROVIDER_PRESETS.length} providers ▾`)}
              </span>
            </button>
            {(showAllProviders || uniqueProviders.length === 0) && (
              <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 9 }}>
                {PROVIDER_PRESETS.map(preset => {
                  const added = uniqueProviders.some(p => p.id === preset.id);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className="preset"
                      disabled={added}
                      onClick={() => handleAddPreset(preset)}
                      style={{ opacity: added ? 0.5 : 1, minWidth: 0 }}
                    >
                      <span
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          background: preset.color,
                          flexShrink: 0,
                        }}
                      />
                      <span style={{ flex: 1, textAlign: 'start', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {preset.name}
                      </span>
                      {preset.free && !added && (
                        <span className="badge ok" style={{ fontSize: 10 }}>
                          {isAr ? 'باقة مجانية' : 'Free tier'}
                        </span>
                      )}
                      {preset.local && !preset.free && !added && (
                        <span className="badge" style={{ fontSize: 10 }}>
                          {isAr ? 'محلي' : 'Local'}
                        </span>
                      )}
                      {added ? <CheckCircle2 size={15} /> : <Plus size={15} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Tool & Media Keys (Collapsible Optional Accordion) */}
          <div className="card pad-lg" style={{ display: 'grid', gap: 12 }}>
            <button
              type="button"
              className="row between"
              onClick={() => setShowToolKeys(v => !v)}
              aria-expanded={showToolKeys}
              style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, width: '100%' }}
            >
              <div style={{ textAlign: 'start' }}>
                <strong>{isAr ? 'مفاتيح الأدوات والبحث (اختياري)' : 'Tool & Search Keys (Optional)'}</strong>
                <div className="small muted">
                  {isAr
                    ? 'البحث والمهارات تعمل مجاناً بدون مفاتيح — أضف مفاتيح إضافية هنا فقط عند الحاجة.'
                    : 'Search and skills work without keys — add optional APIs here if desired.'}
                </div>
              </div>
              <span className="badge">{showToolKeys ? (isAr ? 'إخفاء' : 'Hide') : (isAr ? 'إظهار' : 'Show')}</span>
            </button>

            {showToolKeys && (
              <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 12 }}>
                {TOOL_KEYS.map(tk => (
                  <div key={tk.id} className="card pad-lg" style={{ display: 'grid', gap: 8 }}>
                    <div className="line" style={{ justifyContent: 'space-between' }}>
                      <strong>{tk.name}</strong>
                      {toolKeySaved[tk.id] && (
                        <span className="badge ok">{isAr ? 'محفوظ' : 'Saved'}</span>
                      )}
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--text-2)' }}>
                      {isAr ? tk.descAr : tk.descEn}
                    </span>
                    <div className="key-form">
                      <input
                        type="password"
                        className="input"
                        dir="ltr"
                        value={toolKeyDrafts[tk.id] ?? ''}
                        onChange={e =>
                          setToolKeyDrafts(prev => ({ ...prev, [tk.id]: e.target.value }))
                        }
                        placeholder={toolKeySaved[tk.id] ? '••••••••' : 'API Key'}
                      />
                      <button
                        type="button"
                        className="btn primary sm"
                        onClick={() => handleSaveToolKey(tk.id)}
                      >
                        {isAr ? 'حفظ' : 'Save'}
                      </button>
                      <button
                        type="button"
                        className="btn ghost sm"
                        onClick={() => handleTestToolKey(tk.id)}
                      >
                        {isAr ? 'اختبار' : 'Test'}
                      </button>
                    </div>
                    {toolKeyTestResult[tk.id] && (
                      <span className={toolKeyTestResult[tk.id].ok ? 'badge ok' : 'badge bad'}>
                        {toolKeyTestResult[tk.id].msg}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          </div>

          {/* Left Column: Live Engine Telemetry & Agent Distribution (Eliminates 60% dead margins) */}
          <aside className="v2-inspector-card" aria-label={isAr ? 'مراقبة النماذج' : 'Model Telemetry'}>
            <div className="row between">
              <strong style={{ fontSize: 13.5 }}>{isAr ? '📡 حالة المزوّدين والوكلاء' : '📡 Live Engine Overview'}</strong>
              <span className={uniqueProviders.length > 0 ? 'badge ok' : 'badge warn'}>
                {uniqueProviders.length > 0 ? (isAr ? 'جاهز' : 'Active') : (isAr ? 'غير مهيّأ' : 'Setup')}
              </span>
            </div>

            <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div className="v2-stat-card">
                <span className="k">{isAr ? 'المزوّدون النشطون' : 'Providers'}</span>
                <span className="v">{uniqueProviders.length}</span>
              </div>
              <div className="v2-stat-card">
                <span className="k">{isAr ? 'النماذج المكتشفة' : 'Models'}</span>
                <span className="v">{uniqueProviders.reduce((n, p) => n + (p.models?.length || (p.defaultModel ? 1 : 0)), 0)}</span>
              </div>
            </div>

            <div className="card" style={{ padding: '10px 12px', display: 'grid', gap: 8 }}>
              <div className="row between">
                <span className="small muted">{isAr ? 'توزيع النماذج على الوكلاء' : 'Agent Model Distribution'}</span>
                <span className="badge">{agents.length} {isAr ? 'وكلاء' : 'agents'}</span>
              </div>
              <div style={{ display: 'grid', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
                {agents.slice(0, 10).map((ag) => {
                  const anyName = ag.name as any; const rawName = typeof anyName === 'string' ? anyName : (isAr ? anyName?.ar : anyName?.en) || ag.id;
                  const shortM = (ag.model || 'auto').split('/').pop()?.replace(/-Instruct-GGUF$/i, '') || 'auto';
                  return (
                    <div key={ag.id} className="row between" style={{ fontSize: 11.5, paddingBottom: 5, borderBottom: '1px solid var(--border)' }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{rawName}</span>
                      <code className="ltr badge" style={{ fontSize: 10.5 }}>{shortM}</code>
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
          </div>
        </>
      )}

      {activeTab === 'registry' && (
        <div style={{ display: 'grid', gap: 14 }}>
          <div className="page-head">
            <div>
              <h1>{isAr ? 'سجل النماذج' : 'Models Registry'}</h1>
              <p className="subtitle">
                {isAr
                  ? 'كل النماذج المتاحة من المزودين المضافين بعد اختبار الاتصال.'
                  : 'All models discovered from your configured providers.'}
              </p>
            </div>
          </div>

          <div className="key-form" style={{ maxWidth: 420 }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <Search size={14} style={{ position: 'absolute', top: 11, insetInlineStart: 10, color: 'var(--text-3)' }} />
              <input
                className="input"
                style={{ width: '100%', paddingInlineStart: 30 }}
                value={registrySearch}
                onChange={e => setRegistrySearch(e.target.value)}
                placeholder={isAr ? 'ابحث باسم النموذج أو الشركة...' : 'Search by model or provider...'}
              />
            </div>
          </div>

          <div className="card pad-lg" style={{ overflowX: 'auto' }}>
            {registryRows.length === 0 ? (
              <p style={{ color: 'var(--text-2)', margin: 0 }}>
                {isAr
                  ? 'لا توجد نماذج مسجلة بعد. اضغط "اختبار الاتصال" على أي مزود لجلب قائمة النماذج.'
                  : 'No models listed yet. Click "Test connection" on a provider to fetch models.'}
              </p>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ textAlign: 'start', borderBottom: '1px solid var(--border)', color: 'var(--text-2)' }}>
                    <th style={{ padding: '8px 10px' }}>{isAr ? 'النموذج' : 'Model'}</th>
                    <th style={{ padding: '8px 10px' }}>{isAr ? 'الشركة' : 'Provider'}</th>
                    <th style={{ padding: '8px 10px' }}>{isAr ? 'الدور' : 'Role'}</th>
                  </tr>
                </thead>
                <tbody>
                  {registryRows.slice(0, 200).map(r => (
                    <tr key={`${r.providerId}:${r.model}`} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '8px 10px', fontFamily: 'var(--font-mono)' }} dir="ltr">{r.model}</td>
                      <td style={{ padding: '8px 10px' }}>{r.providerName}</td>
                      <td style={{ padding: '8px 10px' }}>
                        {r.role === 'default' ? (
                          <span className="badge ok">{isAr ? 'الأساسي' : 'Primary'}</span>
                        ) : r.role === 'fast' ? (
                          <span className="badge">{isAr ? 'الاقتصادي' : 'Economy'}</span>
                        ) : (
                          <span style={{ color: 'var(--text-3)' }}>{isAr ? 'متاح' : 'Available'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {activeTab === 'usage' && (
        <div style={{ display: 'grid', gap: 14 }}>
          <div className="page-head">
            <div>
              <h1>{isAr ? 'الاستهلاك' : 'Usage & Spend'}</h1>
              <p className="subtitle">
                {isAr
                  ? 'ملخص المزودين المتصلين، زمن الاستجابة، وتوزيع النماذج على الوكلاء.'
                  : 'Summary of connected providers, response latency, and agent assignments.'}
              </p>
            </div>
          </div>

          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            <div className="card pad-lg">
              <div style={{ color: 'var(--text-2)', fontSize: 12 }}>{isAr ? 'الشركات المضافة' : 'Configured Providers'}</div>
              <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>{uniqueProviders.length}</div>
            </div>
            <div className="card pad-lg">
              <div style={{ color: 'var(--text-2)', fontSize: 12 }}>{isAr ? 'الشركات المتصلة' : 'Connected Providers'}</div>
              <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>
                {uniqueProviders.filter(p => p.status === 'ok').length}
              </div>
            </div>
            <div className="card pad-lg">
              <div style={{ color: 'var(--text-2)', fontSize: 12 }}>{isAr ? 'النماذج المتاحة' : 'Available Models'}</div>
              <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>
                {uniqueProviders.reduce((sum, p) => sum + (p.models?.length || 0), 0)}
              </div>
            </div>
            <div className="card pad-lg">
              <div style={{ color: 'var(--text-2)', fontSize: 12 }}>{isAr ? 'الوكلاء النشطون' : 'Active Agents'}</div>
              <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>{agents.length}</div>
            </div>
          </div>

          <div className="card pad-lg" style={{ display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 650 }}>
              <Activity size={16} />
              <span>{isAr ? 'حالة الشركات والاتصال' : 'Provider Health'}</span>
            </div>
            {uniqueProviders.map(p => (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px 0',
                  borderBottom: '1px solid var(--border)',
                  fontSize: 13,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Database size={14} />
                  <strong>{p.name}</strong>
                  <span style={{ color: 'var(--text-2)', fontFamily: 'var(--font-mono)' }} dir="ltr">
                    {p.defaultModel || '-'}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {p.latencyMs !== undefined && <span className="badge">{p.latencyMs}ms</span>}
                  {p.status === 'ok' ? (
                    <span className="badge ok">{isAr ? 'متصل' : 'OK'}</span>
                  ) : p.status === 'error' ? (
                    <span className="badge bad">{isAr ? 'خطأ' : 'Error'}</span>
                  ) : (
                    <span className="badge">{isAr ? 'غير مفحوص' : 'Untested'}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
