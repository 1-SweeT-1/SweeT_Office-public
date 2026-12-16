import React, { useState } from 'react';
import { Plus, Edit, Trash2, Save, X, Lightbulb, Award, Users, MessageSquare, Search } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { Agent, AgentAppearance } from '@shared/types';
import { CharacterStudio } from '../components/CharacterStudio';

interface CompanyForm {
  companyName?: string;
  domain?: string;
  description?: string;
  numTeams?: number;
}

const AGENT_COLORS = [
  '#38bdf8',
  '#f59e0b',
  '#34d399',
  '#a78bfa',
  '#f472b6',
  '#fb7185',
  '#60a5fa',
  '#2dd4bf',
];

const AgentsPage: React.FC = () => {
  const {
    departments,
    agents,
    providers,
    companies,
    activeCompany,
    lang,
    saveAgent,
    removeAgent,
    switchCompany,
    createCompany,
    updateCompany,
    removeCompany,
    saveDepartment,
    removeDepartment,
    setActivePage,
  } = useAppStore();
  const [subTab, setSubTab] = useState<'agents' | 'departments' | 'companies'>('agents');
  const [agentQuery, setAgentQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [inspectedAgentId, setInspectedAgentId] = useState<string | null>(null);
  const shortModelName = (m?: string) => {
    if (!m) return 'auto';
    const base = m.includes('/') ? m.split('/').pop() || m : m;
    return base.replace(/-Instruct-GGUF$/i, '').replace(/-GGUF$/i, '');
  };
  const [showAddAgent, setShowAddAgent] = useState(false);
  const [showFounderModal, setShowFounderModal] = useState(false);
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null);
  const [formData, setFormData] = useState<Partial<Agent> & CompanyForm & { color?: string; departmentId?: string; appearance?: AgentAppearance; systemPrompt?: string; description?: string; skills?: string[]; tools?: string[]; temperature?: number }>({});
  const [agentModalTab, setAgentModalTab] = useState<'identity' | 'prompt' | 'skills' | 'avatar'>('identity');
  const [availableSkills, setAvailableSkills] = useState<Array<{ id: string; name: string; description: string; path?: string }>>([]);
  const [skillsRefreshing, setSkillsRefreshing] = useState(false);

  const AVAILABLE_TOOLS: Array<{ id: string; ar: string; en: string }> = [
    { id: 'read_skill', ar: 'قراءة ملفات المهارات (SKILL.md)', en: 'Read SKILL.md files' },
    { id: 'list_files', ar: 'استعراض ملفات المشروع', en: 'List workspace files' },
    { id: 'read_file', ar: 'قراءة محتوى الملفات', en: 'Read file content' },
    { id: 'write_file', ar: 'إنشاء وتعديل الملفات', en: 'Write & edit files' },
    { id: 'web_search', ar: 'البحث على الويب', en: 'Web search' },
    { id: 'read_url', ar: 'قراءة الروابط و GitHub', en: 'Read web URLs & GitHub' },
    { id: 'run_command', ar: 'تشغيل أوامر الطرفية', en: 'Run terminal commands' },
    { id: 'run_skill_script', ar: 'تشغيل سكريبتات المهارات', en: 'Run skill scripts' },
    { id: 'view_image', ar: 'فحص الصور بصرياً', en: 'Inspect images visually' },
    { id: 'youtube_transcript', ar: 'قراءة نصوص يوتيوب', en: 'YouTube transcripts' },
    { id: 'pexels', ar: 'البحث عن صور وفيديو Pexels', en: 'Pexels media search' },
    { id: 'search_files', ar: 'البحث داخل الملفات', en: 'Search inside files' },
  ];

  const loadAvailableSkills = async () => {
    setSkillsRefreshing(true);
    try {
      const res = await (window as any)?.api?.refreshSkills?.();
      const raw = Array.isArray(res?.value) ? res.value : Array.isArray(res?.value?.skills) ? res.value.skills : [];
      const mapped = raw.map((item: any) => ({
        id: String(item?.id || item?.name || ''),
        name: String(item?.name || item?.id || ''),
        description: String(item?.description || ''),
        path: typeof item?.path === 'string' ? item.path : (typeof item?.skillPath === 'string' ? item.skillPath : undefined),
      })).filter((x: any) => x.id);
      setAvailableSkills(mapped);
    } catch {
      // ignore
    } finally {
      setSkillsRefreshing(false);
    }
  };
  const [benchLoading, setBenchLoading] = useState<Record<string, boolean>>({});
  const [benchResults, setBenchResults] = useState<Record<string, string>>({});

  // Company management state
  const [showCompanyForm, setShowCompanyForm] = useState(false);
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);
  const [companyForm, setCompanyForm] = useState({ name: '', about: '', voice: '', color: '#2DD4BF' });
  const [companyError, setCompanyError] = useState('');
  const [confirmDeleteCompanyId, setConfirmDeleteCompanyId] = useState<string | null>(null);

  // Department management state
  const [showDeptForm, setShowDeptForm] = useState(false);
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [deptForm, setDeptForm] = useState({ ar: '', en: '', icon: 'sparkles' });
  const [deptError, setDeptError] = useState('');

  const t = (key: string): string => {
    const translations: Record<string, { ar: string; en: string }> = {
      companyTitle: { ar: 'الشركة', en: 'Company' },
      companySub: {
        ar: 'الأقسام والوكلاء. لكل وكيل دور وتعليمات ونموذج وأدوات. نوّع النماذج بين الوكلاء ليكون النقد حقيقيًا.',
        en: 'Departments and agents. Each agent has a role, instructions, a model and tools. Mix models across agents so the critique is real.',
      },
      agents: { ar: 'الوكلاء', en: 'Agents' },
      departments: { ar: 'الأقسام', en: 'Departments' },
      companies: { ar: 'الشركات', en: 'Companies' },
      add_agent: { ar: 'وكيل جديد', en: 'New agent' },
      edit_agent: { ar: 'تعديل الوكيل', en: 'Edit agent' },
      role: { ar: 'الدور', en: 'Role' },
      department: { ar: 'القسم', en: 'Department' },
      provider: { ar: 'المزود', en: 'Provider' },
      model: { ar: 'النموذج', en: 'Model' },
      save: { ar: 'حفظ', en: 'Save' },
      cancel: { ar: 'إلغاء', en: 'Cancel' },
      propose_company: { ar: 'اقتراح شركة جديدة', en: 'Propose New Company' },
      propose_founder: { ar: 'افتتاح الشركة', en: 'Found the Company' },
      company_name: { ar: 'اسم الشركة', en: 'Company Name' },
      domain: { ar: 'النطاق', en: 'Domain' },
      description: { ar: 'الوصف', en: 'Description' },
      num_teams: { ar: 'عدد الفرق', en: 'Number of Teams' },
      propose: { ar: 'اقتراح', en: 'Propose' },
      agent_name: { ar: 'اسم الوكيل', en: 'Agent Name' },
      color: { ar: 'اللون', en: 'Color' },
      bench: { ar: 'اختبار الأداء', en: 'Benchmark' },
      empty_agents: { ar: 'لا يوجد وكلاء بعد', en: 'No agents yet' },
      empty_agents_sub: { ar: 'أضف أول وكيل للبدء في تشكيل الفريق.', en: 'Add your first agent to start building the team.' },
    };
    return translations[key]?.[lang === 'ar' ? 'ar' : 'en'] || key;
  };

  const roles = [
    { id: 'assistant', name: { ar: 'مساعد', en: 'Assistant' } },
    { id: 'ceo', name: { ar: 'مدير تنفيذي', en: 'CEO' } },
    { id: 'researcher', name: { ar: 'باحث', en: 'Researcher' } },
    { id: 'analyst', name: { ar: 'محلل', en: 'Analyst' } },
    { id: 'engineer', name: { ar: 'مهندس', en: 'Engineer' } },
    { id: 'designer', name: { ar: 'مصمم', en: 'Designer' } },
    { id: 'video', name: { ar: 'مهندس فيديو ومونتاج', en: 'Video Producer' } },
    { id: 'blender_3d', name: { ar: 'فنان 3D و Blender', en: '3D Artist' } },
    { id: 'image_creator', name: { ar: 'منشئ صور', en: 'Image Creator' } },
    { id: 'writer', name: { ar: 'كاتب', en: 'Writer' } },
    { id: 'marketer', name: { ar: 'مسوّق', en: 'Marketer' } },
    { id: 'critic', name: { ar: 'ناقد', en: 'Critic' } },
    { id: 'factchecker', name: { ar: 'مدقق حقائق', en: 'Fact-checker' } },
  ];
  const [selectedRole, setSelectedRole] = useState<string>('assistant');
  const [proposalPreview, setProposalPreview] = useState<any>(null);
  const [proposalError, setProposalError] = useState<string | null>(null);

  const localize = (val: unknown, fallback = ''): string => {
    if (typeof val === 'string') return val;
    if (val && typeof val === 'object') {
      const obj = val as { ar?: string; en?: string };
      return lang === 'ar' ? (obj.ar || obj.en || fallback) : (obj.en || obj.ar || fallback);
    }
    return fallback;
  };

  const getRoleName = (roleId: string): string => {
    const role = roles.find(r => r.id === roleId);
    return role ? (lang === 'ar' ? role.name.ar : role.name.en) : roleId;
  };

  const handleAddAgent = () => {
    const firstProv = providers.find((p) => p.isEnabled !== false) || providers[0];
    setEditingAgent(null);
    setFormData({
      color: AGENT_COLORS[0],
      providerId: firstProv?.id || 'openai',
      model: firstProv?.defaultModel || firstProv?.models?.[0] || 'gpt-4o',
      appearance: { shirtColor: AGENT_COLORS[0], hairColor: '#18181b', skinTone: '#e5b88f', hairStyle: 'short', accessory: 'none' },
    });
    setSelectedRole('assistant');
    setAgentModalTab('identity');
    void loadAvailableSkills();
    setShowAddAgent(true);
  };

  const handleEditAgent = (agent: Agent) => {
    const anyAgent = agent as any;
    setEditingAgent(agent);
    setFormData({
      ...agent,
      name: localize(anyAgent.name, agent.id),
      description: localize(anyAgent.description || anyAgent.title, ''),
      systemPrompt: localize(anyAgent.systemPrompt, ''),
      skills: Array.isArray(anyAgent.skills) ? [...anyAgent.skills] : [],
      tools: Array.isArray(anyAgent.tools) ? [...anyAgent.tools] : [],
      temperature: typeof anyAgent.temperature === 'number' ? anyAgent.temperature : 0.7,
      color: anyAgent.color || AGENT_COLORS[0],
      appearance: agent.appearance || anyAgent.appearance,
    });
    setSelectedRole(agent.roleId || anyAgent.role || 'assistant');
    setAgentModalTab('identity');
    void loadAvailableSkills();
    setShowAddAgent(true);
  };

  const handleDeleteAgent = async (agentId: string) => {
    try {
      await removeAgent(agentId);
    } catch (e) {
      console.error('Failed to delete agent:', e);
    }
  };

  const handleBenchAgent = async (agentId: string) => {
    setBenchLoading(prev => ({ ...prev, [agentId]: true }));
    try {
      const result = await window.api.benchAgent(agentId, 'اختبار الأداء');
      if (result.ok) {
        setBenchResults(prev => ({
          ...prev,
          [agentId]: lang === 'ar' ? 'تم الاختبار بنجاح' : 'Benchmark passed',
        }));
      } else {
        setBenchResults(prev => ({
          ...prev,
          [agentId]: result.error || (lang === 'ar' ? 'فشل الاختبار' : 'Benchmark failed'),
        }));
      }
    } catch (e) {
      setBenchResults(prev => ({
        ...prev,
        [agentId]: e instanceof Error ? e.message : (lang === 'ar' ? 'تعذر تشغيل الاختبار' : 'Benchmark error'),
      }));
    } finally {
      setBenchLoading(prev => ({ ...prev, [agentId]: false }));
    }
  };

  const handleSaveAgent = async () => {
    const existing = editingAgent as any;
    const chosenColor = formData.appearance?.shirtColor || formData.color;
    const agent: Agent = {
      ...(existing || {}),
      id: editingAgent?.id || Date.now().toString(),
      name: (formData.name as string) || '',
      roleId: selectedRole,
      providerId: formData.providerId || 'openai',
      model: formData.model || 'gpt-4o',
      ...(typeof formData.description === 'string' && formData.description.trim() ? { description: formData.description.trim(), title: formData.description.trim() } : {}),
      ...(typeof formData.systemPrompt === 'string' ? { systemPrompt: formData.systemPrompt } : {}),
      ...(Array.isArray(formData.skills) ? { skills: formData.skills } : {}),
      ...(Array.isArray(formData.tools) ? { tools: formData.tools } : {}),
      temperature: typeof formData.temperature === 'number' ? formData.temperature : 0.7,
      createdAt: editingAgent?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...(chosenColor ? { color: chosenColor } : {}),
      ...(formData.appearance ? { appearance: formData.appearance } : {}),
    } as Agent;

    await saveAgent(agent);
    setShowAddAgent(false);
    setEditingAgent(null);
    setFormData({});
  };

  const handleProposeCompany = async () => {
    if (typeof window?.api?.proposeCompany !== 'undefined') {
      setProposalError(null);
      try {
        const res = await window.api.proposeCompany({
          companyName: formData.companyName || '',
          domain: formData.domain || '',
          description: formData.description || '',
          numTeams: formData.numTeams || 3,
        });
        if (res?.ok && res?.value) {
          setProposalPreview(res.value);
        } else {
          setProposalError(res?.error || (lang === 'ar' ? 'تعذر إنشاء المقترح' : 'Failed to propose company'));
        }
      } catch (e) {
        setProposalError(e instanceof Error ? e.message : String(e));
      }
    }
  };

  const getAgentColor = (agent: Agent, idx: number): string => {
    const anyAgent = agent as any;
    return anyAgent.color || AGENT_COLORS[idx % AGENT_COLORS.length];
  };

  const getAgentInitials = (name: string): string => {
    const clean = name.trim().replace(/^ال(?=[أ-ي])/, '');
    if (!clean) return 'A';
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1].replace(/^ال/, '')[0]).toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('companyTitle')}</h1>
          <p>{t('companySub')}</p>
        </div>
        <div className="page-actions">
          <button className="btn ghost" onClick={() => setShowFounderModal(true)}>
            <Lightbulb size={16} />
            {t('propose_company')}
          </button>
          <button className="btn primary" onClick={handleAddAgent}>
            <Plus size={16} />
            {t('add_agent')}
          </button>
        </div>
      </div>

      <div className="tabs" style={{ marginBottom: 16 }}>
        <button
          type="button"
          className={`tab ${subTab === 'agents' ? 'active' : ''}`}
          onClick={() => setSubTab('agents')}
        >
          {t('agents')}
        </button>
        <button
          type="button"
          className={`tab ${subTab === 'departments' ? 'active' : ''}`}
          onClick={() => setSubTab('departments')}
        >
          {t('departments')}
        </button>
        <button
          type="button"
          className={`tab ${subTab === 'companies' ? 'active' : ''}`}
          onClick={() => setSubTab('companies')}
        >
          {t('companies')}
        </button>
      </div>

      {subTab === 'companies' && (
        <div style={{ display: 'grid', gap: 14, marginBottom: 24 }}>
          <div className="row between">
            <strong>{lang === 'ar' ? 'إدارة الشركات' : 'Manage Companies'}</strong>
            <button
              type="button"
              className="btn primary sm"
              onClick={() => {
                setEditingCompanyId(null);
                setCompanyForm({ name: '', about: '', voice: '', color: '#2DD4BF' });
                setCompanyError('');
                setShowCompanyForm(true);
              }}
            >
              <Plus size={14} />
              <span>{lang === 'ar' ? 'شركة جديدة' : 'New Company'}</span>
            </button>
          </div>

          {companyError && <div className="badge bad">{companyError}</div>}

          {showCompanyForm && (
            <div className="card pad-lg" style={{ display: 'grid', gap: 10 }}>
              <div className="field">
                <label className="label" htmlFor="company-name-input">
                  {lang === 'ar' ? 'اسم الشركة' : 'Company Name'}
                </label>
                <input
                  id="company-name-input"
                  className="input"
                  value={companyForm.name}
                  onChange={(e) => setCompanyForm((f) => ({ ...f, name: e.target.value }))}
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="company-about-input">
                  {lang === 'ar' ? 'نبذة عن الشركة' : 'About'}
                </label>
                <input
                  id="company-about-input"
                  className="input"
                  value={companyForm.about}
                  onChange={(e) => setCompanyForm((f) => ({ ...f, about: e.target.value }))}
                />
              </div>
              <div className="two">
                <div className="field">
                  <label className="label" htmlFor="company-voice-input">
                    {lang === 'ar' ? 'نبرة الصوت / الأسلوب' : 'Voice'}
                  </label>
                  <input
                    id="company-voice-input"
                    className="input"
                    value={companyForm.voice}
                    onChange={(e) => setCompanyForm((f) => ({ ...f, voice: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="company-color-input">
                    {lang === 'ar' ? 'اللون' : 'Color'}
                  </label>
                  <input
                    id="company-color-input"
                    type="color"
                    className="input"
                    value={companyForm.color}
                    onChange={(e) => setCompanyForm((f) => ({ ...f, color: e.target.value }))}
                  />
                </div>
              </div>
              <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" className="btn ghost sm" onClick={() => setShowCompanyForm(false)}>
                  {t('cancel')}
                </button>
                <button
                  type="button"
                  className="btn primary sm"
                  onClick={async () => {
                    const trimmed = companyForm.name.trim();
                    if (!trimmed) {
                      setCompanyError(lang === 'ar' ? 'اسم الشركة مطلوب.' : 'Company name is required.');
                      return;
                    }
                    setCompanyError('');
                    const now = new Date().toISOString();
                    if (editingCompanyId) {
                      await updateCompany(editingCompanyId, {
                        name: { ar: trimmed, en: trimmed },
                        description: { ar: companyForm.about.trim(), en: companyForm.about.trim() },
                        voice: companyForm.voice.trim(),
                        color: companyForm.color,
                        updatedAt: now,
                      });
                    } else {
                      await createCompany({
                        id: `company-${Date.now()}`,
                        name: { ar: trimmed, en: trimmed },
                        description: { ar: companyForm.about.trim(), en: companyForm.about.trim() },
                        voice: companyForm.voice.trim(),
                        color: companyForm.color,
                        departments: [],
                        createdAt: now,
                        updatedAt: now,
                      });
                    }
                    setShowCompanyForm(false);
                  }}
                >
                  {lang === 'ar' ? 'حفظ الشركة' : 'Save Company'}
                </button>
              </div>
            </div>
          )}

          {confirmDeleteCompanyId && (
            <div className="card pad-lg" style={{ border: '1px solid var(--danger)', display: 'grid', gap: 10 }}>
              <strong>{lang === 'ar' ? 'تأكيد حذف الشركة' : 'Confirm Company Deletion'}</strong>
              <p className="small" style={{ margin: 0 }}>
                {lang === 'ar'
                  ? 'سيتم حذف سجل الشركة وأقسامها ووكلائها من الإعدادات، بينما مجلد مساحة العمل سيبقى على القرص ولن يُحذف تلقائياً.'
                  : 'This removes the company configuration, its departments, and its agents from settings. The workspace folder stays on disk unless you delete it manually.'}
              </p>
              <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" className="btn ghost sm" onClick={() => setConfirmDeleteCompanyId(null)}>
                  {t('cancel')}
                </button>
                <button
                  type="button"
                  className="btn danger sm"
                  onClick={async () => {
                    await removeCompany(confirmDeleteCompanyId);
                    setConfirmDeleteCompanyId(null);
                  }}
                >
                  {lang === 'ar' ? 'تأكيد الحذف' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          )}

          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
            {companies.map((c: any) => {
              const isDefault = c.id === 'main' || c.id === 'default-company';
              const isActive = activeCompany?.id === c.id;
              return (
                <div key={c.id} className="card pad-lg" style={{ display: 'grid', gap: 8 }}>
                  <div className="row between">
                    <div className="row" style={{ gap: 8 }}>
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: '50%',
                          background: c.color || '#2DD4BF',
                          display: 'inline-block',
                        }}
                      />
                      <strong>{localize(c.name, c.id)}</strong>
                    </div>
                    {isActive && <span className="badge ok">{lang === 'ar' ? 'نشطة' : 'Active'}</span>}
                  </div>
                  {c.description && <p className="small muted" style={{ margin: 0 }}>{localize(c.description, '')}</p>}
                  {c.voice && <span className="small faint">{lang === 'ar' ? 'الأسلوب:' : 'Voice:'} {c.voice}</span>}
                  <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                    {!isActive && (
                      <button
                        type="button"
                        data-testid={`switch-company-${c.id}`}
                        className="btn ghost sm"
                        onClick={() => switchCompany(c.id)}
                      >
                        {lang === 'ar' ? 'تبديل' : 'Switch'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => {
                        setEditingCompanyId(c.id);
                        setCompanyForm({
                          name: localize(c.name, c.id),
                          about: localize(c.description, ''),
                          voice: c.voice || '',
                          color: c.color || '#2DD4BF',
                        });
                        setShowCompanyForm(true);
                      }}
                    >
                      <Edit size={13} />
                    </button>
                    <button
                      type="button"
                      data-testid={`delete-company-${c.id}`}
                      className="btn danger sm"
                      disabled={isDefault}
                      title={isDefault ? (lang === 'ar' ? 'لا يمكن حذف الشركة الافتراضية' : 'Cannot delete main company') : undefined}
                      onClick={() => {
                        if (!isDefault) setConfirmDeleteCompanyId(c.id);
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {subTab === 'departments' && (
        <div style={{ display: 'grid', gap: 14, marginBottom: 24 }}>
          <div className="row between">
            <strong>{lang === 'ar' ? 'إدارة الأقسام' : 'Manage Departments'}</strong>
            <button
              type="button"
              className="btn primary sm"
              onClick={() => {
                setEditingDeptId(null);
                setDeptForm({ ar: '', en: '', icon: 'sparkles' });
                setDeptError('');
                setShowDeptForm(true);
              }}
            >
              <Plus size={14} />
              <span>{lang === 'ar' ? 'قسم جديد' : 'New Department'}</span>
            </button>
          </div>

          {deptError && <div className="badge bad">{deptError}</div>}

          {showDeptForm && (
            <div className="card pad-lg" style={{ display: 'grid', gap: 10 }}>
              <div className="two">
                <div className="field">
                  <label className="label" htmlFor="dept-ar-input">
                    {lang === 'ar' ? 'الاسم بالعربية' : 'Arabic Name'}
                  </label>
                  <input
                    id="dept-ar-input"
                    className="input"
                    value={deptForm.ar}
                    onChange={(e) => setDeptForm((f) => ({ ...f, ar: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="dept-en-input">
                    {lang === 'ar' ? 'الاسم بالإنجليزية' : 'English Name'}
                  </label>
                  <input
                    id="dept-en-input"
                    className="input ltr"
                    value={deptForm.en}
                    onChange={(e) => setDeptForm((f) => ({ ...f, en: e.target.value }))}
                  />
                </div>
              </div>
              <div className="field">
                <label className="label" htmlFor="dept-icon-select">
                  {lang === 'ar' ? 'الأيقونة' : 'Icon'}
                </label>
                <select
                  id="dept-icon-select"
                  className="input"
                  value={deptForm.icon}
                  onChange={(e) => setDeptForm((f) => ({ ...f, icon: e.target.value }))}
                >
                  {['sparkles', 'crown', 'search', 'code', 'palette', 'pen', 'shield'].map((ic) => (
                    <option key={ic} value={ic}>{ic}</option>
                  ))}
                </select>
              </div>
              <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" className="btn ghost sm" onClick={() => setShowDeptForm(false)}>
                  {t('cancel')}
                </button>
                <button
                  type="button"
                  className="btn primary sm"
                  onClick={async () => {
                    if (!deptForm.ar.trim() && !deptForm.en.trim()) {
                      setDeptError(lang === 'ar' ? 'يرجى إدخال اسم القسم.' : 'Department name is required.');
                      return;
                    }
                    setDeptError('');
                    const id = editingDeptId || `dept-${Date.now()}`;
                    const existing = departments.find((d) => d.id === id);
                    await saveDepartment({
                      id,
                      companyId: activeCompany?.id || 'main',
                      name: {
                        ar: deptForm.ar.trim() || deptForm.en.trim(),
                        en: deptForm.en.trim() || deptForm.ar.trim(),
                      },
                      icon: deptForm.icon,
                      agents: existing?.agents || [],
                    });
                    setShowDeptForm(false);
                  }}
                >
                  {lang === 'ar' ? 'حفظ القسم' : 'Save Department'}
                </button>
              </div>
            </div>
          )}

          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(275px, 1fr))', gap: 12 }}>
            {departments
              .filter((d: any) => !activeCompany?.id || !d.companyId || d.companyId === activeCompany.id)
              .map((d: any) => {
                const count = agents.filter((a: any) => a.departmentId === d.id || d.agents?.includes(a.id)).length;
                return (
                  <div key={d.id} className="card pad-lg" style={{ display: 'grid', gap: 8 }}>
                    <div className="row between">
                      <strong>{localize(d.name, d.id)}</strong>
                      <span className="badge">{d.icon || 'sparkles'}</span>
                    </div>
                    <span className="small muted">
                      {lang === 'ar'
                        ? count === 0
                          ? 'لا يوجد وكلاء'
                          : count === 1
                            ? 'وكيل واحد'
                            : count === 2
                              ? 'وكيلان'
                              : count <= 10
                                ? `${count} وكلاء`
                                : `${count} وكيل`
                        : `${count} ${count === 1 ? 'agent' : 'agents'}`}
                    </span>
                    <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn ghost sm"
                        onClick={() => {
                          setEditingDeptId(d.id);
                          const n = typeof d.name === 'object' ? (d.name as any) : { ar: String(d.name || ''), en: String(d.name || '') };
                          setDeptForm({ ar: n.ar || '', en: n.en || '', icon: d.icon || 'sparkles' });
                          setShowDeptForm(true);
                        }}
                      >
                        <Edit size={13} />
                      </button>
                      <button
                        type="button"
                        data-testid={`delete-dept-${d.id}`}
                        className="btn danger sm"
                        onClick={async () => {
                          if (count > 0) {
                            setDeptError(
                              lang === 'ar'
                                ? 'لا يمكن حذف قسم يحتوي على وكلاء. يرجى إعادة تعيين الوكلاء أولاً.'
                                : 'Cannot delete a department with agents. Please reassign agents first.'
                            );
                            return;
                          }
                          setDeptError('');
                          await removeDepartment(d.id);
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {subTab === 'departments' && (
      <>
      {/* Team / Departments Overview */}
      <div className="section-title">
        <span>{t('departments')} ({departments.length})</span>
        <span className="badge info">{t('companies')}: {companies.length}</span>
        <span className="line" />
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="team">
          {departments.map(dept => {
            const deptAgents = agents.filter(a => {
              const anyA = a as any;
              return dept.agents?.includes(a.id) || anyA.departmentId === dept.id;
            });
            return (
              <div key={dept.id} className="team-dept">
                <span>{localize(dept.name, dept.id)}</span>
                <div className="chips">
                  {deptAgents.length > 0 ? (
                    deptAgents.map((agent, idx) => {
                      const displayName = localize((agent as any).name, agent.id);
                      return (
                        <button
                          key={agent.id}
                          type="button"
                          className="chip"
                          aria-pressed="true"
                          onClick={() => handleEditAgent(agent)}
                        >
                          <span
                            className="avatar sm"
                            style={{ background: getAgentColor(agent, idx) }}
                          >
                            {getAgentInitials(displayName)}
                          </span>
                          <span>{displayName}</span>
                          <span className="role">{getRoleName(agent.roleId || (agent as any).role)}</span>
                        </button>
                      );
                    })
                  ) : (
                    <span className="faint small">{dept.agents?.length || 0} {t('agents')}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      </>
      )}

      {/* Agents Grid */}
      {subTab === 'agents' && (
      <>
      <div className="row between wrap" style={{ gap: 10, marginBottom: 14 }}>
        <div className="search-field" style={{ maxWidth: 320, flex: '1 1 220px' }}>
          <Search size={15} />
          <input
            type="text"
            className="input"
            value={agentQuery}
            onChange={(e) => setAgentQuery(e.target.value)}
            placeholder={lang === 'ar' ? 'ابحث باسم الوكيل أو دوره...' : 'Search agents...'}
          />
        </div>
        <div className="chips">
          <button
            type="button"
            className={`chip ${deptFilter === 'all' ? 'active' : ''}`}
            onClick={() => setDeptFilter('all')}
          >
            <span>{lang === 'ar' ? 'الكل' : 'All'} ({agents.length})</span>
          </button>
          {departments.map((d) => (
            <button
              key={d.id}
              type="button"
              className={`chip ${deptFilter === d.id ? 'active' : ''}`}
              onClick={() => setDeptFilter(d.id)}
            >
              <span>{localize(d.name, d.id)}</span>
            </button>
          ))}
        </div>
      </div>

      {agents.length === 0 ? (
        <div className="card empty">
          <div className="icon">
            <Users size={22} />
          </div>
          <h3>{t('empty_agents')}</h3>
          <p className="muted">{t('empty_agents_sub')}</p>
        </div>
      ) : (() => {
        const visibleAgents = agents.filter((agent) => {
          const anyA = agent as any;
          if (deptFilter !== 'all' && anyA.departmentId !== deptFilter) return false;
          const q = agentQuery.trim().toLowerCase();
          if (!q) return true;
          const name = localize(anyA.name, agent.id).toLowerCase();
          const title = localize(anyA.title, '').toLowerCase();
          return name.includes(q) || title.includes(q) || agent.id.toLowerCase().includes(q);
        });
        const inspectedAgent = visibleAgents.find((a) => a.id === inspectedAgentId) || visibleAgents[0] || null;
        const inspectedIdx = inspectedAgent ? visibleAgents.findIndex((a) => a.id === inspectedAgent.id) : 0;
        const inspAny = inspectedAgent as any;
        return (
        <div className="v2-split-inspector">
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 11 }}>
            {visibleAgents.map((agent, idx) => {
              const anyAgent = agent as any;
              const displayName = localize(anyAgent.name, agent.id);
              const displayTitle = localize(anyAgent.title, getRoleName(agent.roleId || anyAgent.role));
              const toolsCount = Array.isArray(anyAgent.tools) ? anyAgent.tools.length : 0;
              const isSelected = inspectedAgent?.id === agent.id;

              return (
                <div
                  key={agent.id}
                  className={`agent-card ${isSelected ? 'v2-selected' : ''}`}
                  style={{ cursor: 'pointer', padding: '12px 13px', gap: 9 }}
                  onClick={() => setInspectedAgentId(agent.id)}
                >
                  <div className="top" style={{ alignItems: 'center' }}>
                    <span
                      className="avatar"
                      style={{ background: getAgentColor(agent, idx) }}
                    >
                      {getAgentInitials(displayName)}
                    </span>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <h3 style={{ margin: 0, fontSize: 13.5 }}>{displayName}</h3>
                      <div className="muted small" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {displayTitle}
                      </div>
                    </div>
                  </div>

                  <div className="row wrap between" style={{ gap: '6px' }}>
                    <span className="model-chip" title={agent.model || 'auto'}>
                      <span className="badge info">{agent.providerId || 'default'}</span>
                      <code className="ltr">{shortModelName(agent.model)}</code>
                    </span>
                    <div className="row" style={{ gap: '5px' }}>
                      {toolsCount > 0 && (
                        <span className="badge">{toolsCount} {lang === 'ar' ? 'أداة' : 'tools'}</span>
                      )}
                      <button
                        type="button"
                        className="btn ghost sm"
                        style={{ padding: '3px 8px', fontSize: 11 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          try { localStorage.setItem('sweet.selectedAgentId', agent.id); } catch {}
                          setActivePage('office');
                        }}
                        title={lang === 'ar' ? 'دردشة الآن' : 'Chat now'}
                      >
                        <MessageSquare size={12} />
                        <span>{lang === 'ar' ? 'محادثة' : 'Chat'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {inspectedAgent && (
            <aside className="v2-inspector-card" aria-label={lang === 'ar' ? 'تفاصيل الوكيل' : 'Agent Inspector'}>
              <div className="row" style={{ gap: 10 }}>
                <span className="avatar" style={{ background: getAgentColor(inspectedAgent, inspectedIdx), width: 38, height: 38 }}>
                  {getAgentInitials(localize(inspAny.name, inspectedAgent.id))}
                </span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <strong style={{ fontSize: 14.5, display: 'block' }}>{localize(inspAny.name, inspectedAgent.id)}</strong>
                  <span className="muted small">{localize(inspAny.title, getRoleName(inspectedAgent.roleId || inspAny.role))}</span>
                </div>
              </div>

              <div className="card" style={{ padding: '9px 11px', display: 'grid', gap: 5 }}>
                <span className="small muted">{lang === 'ar' ? 'النموذج والمزوّد' : 'Model & Provider'}</span>
                <div className="row between">
                  <code className="ltr small" style={{ overflowWrap: 'anywhere' }}>{inspectedAgent.model || 'auto'}</code>
                  <span className="badge info">{inspectedAgent.providerId || 'default'}</span>
                </div>
              </div>

              <div className="card" style={{ padding: '9px 11px', display: 'grid', gap: 5 }}>
                <div className="row between">
                  <span className="small muted">{lang === 'ar' ? 'التعليمات (System Prompt)' : 'System Prompt'}</span>
                  <span className="badge">{Array.isArray(inspAny.tools) ? inspAny.tools.length : 0} {lang === 'ar' ? 'أداة' : 'tools'}</span>
                </div>
                <p className="small" dir="auto" style={{ margin: 0, maxHeight: 150, overflowY: 'auto', lineHeight: 1.55, color: 'var(--text-2)' }}>
                  {localize(inspAny.systemPrompt, '') || localize(inspAny.title, '')}
                </p>
              </div>

              {benchResults[inspectedAgent.id] && (
                <div className="badge ok" style={{ justifySelf: 'start' }}>{benchResults[inspectedAgent.id]}</div>
              )}

              <div style={{ display: 'grid', gap: 7 }}>
                <button
                  type="button"
                  className="btn primary sm"
                  onClick={() => {
                    try { localStorage.setItem('sweet.selectedAgentId', inspectedAgent.id); } catch {}
                    setActivePage('office');
                  }}
                >
                  <MessageSquare size={14} />
                  <span>{lang === 'ar' ? 'ابدأ محادثة معه' : 'Start Chat'}</span>
                </button>
                <div className="row" style={{ gap: 6 }}>
                  <button type="button" className="btn ghost sm grow" onClick={() => handleEditAgent(inspectedAgent)}>
                    <Edit size={13} />
                    <span>{t('edit_agent')}</span>
                  </button>
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => handleBenchAgent(inspectedAgent.id)}
                    disabled={benchLoading[inspectedAgent.id]}
                    title={t('bench')}
                  >
                    <Award size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn danger sm"
                    onClick={() => handleDeleteAgent(inspectedAgent.id)}
                    title="Delete"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            </aside>
          )}
        </div>
        );
      })()}
      </>
      )}

      {/* Add/Edit Agent Modal (Full Editor v2) */}
      {showAddAgent && (
        <div className="overlay" onClick={() => setShowAddAgent(false)}>
          <div className="modal" style={{ maxWidth: 920, width: '94vw' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <h2>{editingAgent ? t('edit_agent') : t('add_agent')}</h2>
                {formData.name && <span className="badge">{String(formData.name)}</span>}
              </div>
              <button className="btn icon sm ghost" onClick={() => setShowAddAgent(false)}>
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', gap: 6, padding: '10px 20px', borderBottom: '1px solid var(--border)', flexWrap: 'wrap', background: 'rgba(0,0,0,0.18)' }}>
              {[
                { id: 'identity', ar: 'الهوية والنموذج', en: 'Identity & Model' },
                { id: 'prompt', ar: 'التعليمات وملفات SKILL.md', en: 'Prompt & SKILL.md' },
                { id: 'skills', ar: `المهارات والأدوات (${(formData.skills || []).length} + ${(formData.tools || []).length})`, en: `Skills & Tools (${(formData.skills || []).length} + ${(formData.tools || []).length})` },
                { id: 'avatar', ar: 'الشخصية (4 اتجاهات)', en: 'Character (3-Pose)' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`btn sm ${agentModalTab === tab.id ? 'primary' : 'ghost'}`}
                  onClick={() => setAgentModalTab(tab.id as any)}
                >
                  {lang === 'ar' ? tab.ar : tab.en}
                </button>
              ))}
            </div>

            <div className="modal-body" style={{ maxHeight: '66vh', overflowY: 'auto' }}>
              {agentModalTab === 'identity' && (
                <div style={{ display: 'grid', gap: 14 }}>
                  <div className="two">
                    <div className="field">
                      <label className="label">{t('agent_name')}</label>
                      <input
                        type="text"
                        className="input"
                        value={(formData.name as string) || ''}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        placeholder={lang === 'ar' ? 'أدخل اسم الوكيل' : 'Enter agent name'}
                      />
                    </div>
                    <div className="field">
                      <label className="label">{t('role')}</label>
                      <select className="select" value={selectedRole} onChange={(e) => setSelectedRole(e.target.value)}>
                        {roles.map(role => (
                          <option key={role.id} value={role.id}>{lang === 'ar' ? role.name.ar : role.name.en}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="field">
                    <label className="label">{lang === 'ar' ? 'الوصف المختصر (يظهر على كارت الوكيل)' : 'Short description'}</label>
                    <input
                      type="text"
                      className="input"
                      value={formData.description || ''}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      placeholder={lang === 'ar' ? 'مثال: ينقد العمل ويكشف الثغرات قبل التسليم' : 'Short role summary'}
                    />
                  </div>

                  <div className="two">
                    <div className="field">
                      <label className="label">{t('provider')}</label>
                      {(() => {
                        const fallbackProviders = [
                          { id: 'openai', name: 'OpenAI' },
                          { id: 'anthropic', name: 'Anthropic' },
                          { id: 'google', name: 'Google Gemini' },
                          { id: 'ollama', name: 'Ollama' },
                          { id: 'freellmapi', name: 'FreeLLMAPI' },
                        ];
                        const baseList = providers.length > 0 ? providers : fallbackProviders;
                        const map = new Map<string, { id: string; name: string }>();
                        for (const p of baseList) { if (p?.id) map.set(p.id, { id: p.id, name: p.name || p.id }); }
                        if (formData.providerId && !map.has(formData.providerId)) map.set(formData.providerId, { id: formData.providerId, name: formData.providerId });
                        const providerList = Array.from(map.values());
                        return (
                          <select
                            className="select"
                            value={formData.providerId || providerList[0]?.id || 'openai'}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              const matched = providers.find((p) => p.id === nextId);
                              const nextModel = matched?.defaultModel || matched?.models?.[0] || (nextId === 'freellmapi' ? 'auto' : formData.model || 'gpt-4o');
                              setFormData({ ...formData, providerId: nextId, model: nextModel });
                            }}
                          >
                            {providerList.map((p) => (<option key={p.id} value={p.id}>{p.name}</option>))}
                          </select>
                        );
                      })()}
                    </div>

                    <div className="field">
                      <label className="label">{t('model')}</label>
                      {(() => {
                        const activeProvId = formData.providerId || providers[0]?.id || 'openai';
                        const activeProv = providers.find((p) => p.id === activeProvId);
                        const modelSet = new Set<string>();
                        if (formData.model) modelSet.add(formData.model);
                        if (activeProv?.defaultModel) modelSet.add(activeProv.defaultModel);
                        if (activeProv?.fastModel) modelSet.add(activeProv.fastModel);
                        for (const m of activeProv?.models || []) { if (m) modelSet.add(m); }
                        if (modelSet.size === 0) ['gpt-4o', 'gpt-4o-mini', 'claude-3-5-sonnet-20241022', 'gemini-2.5-flash', 'llama3.2', 'auto'].forEach((m) => modelSet.add(m));
                        const modelList = Array.from(modelSet);
                        return (
                          <select className="select" value={formData.model || modelList[0] || ''} onChange={(e) => setFormData({ ...formData, model: e.target.value })}>
                            {modelList.map((m) => (<option key={m} value={m}>{m}</option>))}
                          </select>
                        );
                      })()}
                    </div>
                  </div>

                  <div className="field">
                    <label className="label">{lang === 'ar' ? 'أسلوب التفكير والإبداع (Temperature)' : 'Thinking Style (Temperature)'}</label>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {[
                        { val: 0.3, ar: 'دقيق ومنضبط (0.3)', en: 'Precise (0.3)' },
                        { val: 0.7, ar: 'متوازن — افتراضي (0.7)', en: 'Balanced (0.7)' },
                        { val: 0.85, ar: 'مبدع وجريء (0.85)', en: 'Creative (0.85)' },
                      ].map((preset) => {
                        const cur = typeof formData.temperature === 'number' ? formData.temperature : 0.7;
                        const isActive = Math.abs(cur - preset.val) < 0.06;
                        return (
                          <button
                            key={preset.val}
                            type="button"
                            className={`btn sm ${isActive ? 'primary' : 'ghost'}`}
                            onClick={() => setFormData({ ...formData, temperature: preset.val })}
                          >
                            {lang === 'ar' ? preset.ar : preset.en}
                          </button>
                        );
                      })}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted, #94a3b8)', marginTop: 4, lineHeight: 1.5 }}>
                      {lang === 'ar'
                        ? 'دقيق (0.3): للكود وتدقيق الحقائق • متوازن (0.7): للشغل اليومي والنقد • مبدع (0.85): للأفكار والريلز. (فرامل منع التكرار 1.07 شغالة تلقائياً للموديل المحلي).'
                        : 'Precise (0.3) for code/QA • Balanced (0.7) default • Creative (0.85) for ideas/Reels. Local anti-loop (1.07) runs automatically.'}
                    </div>
                  </div>

                  <div className="field">
                    <label className="label">{t('color')}</label>
                    <div className="swatches">
                      {AGENT_COLORS.map(c => (
                        <button
                          key={c}
                          type="button"
                          className="swatch"
                          style={{ background: c }}
                          aria-pressed={(formData.color || AGENT_COLORS[0]) === c}
                          onClick={() => setFormData({ ...formData, color: c })}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {agentModalTab === 'prompt' && (
                <div style={{ display: 'grid', gap: 14 }}>
                  <div className="field">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <label className="label" style={{ margin: 0 }}>{lang === 'ar' ? 'التعليمات الأساسية (System Prompt)' : 'System Prompt'}</label>
                      <span className="badge">
                        {(formData.systemPrompt || '').trim().split(/\s+/).filter(Boolean).length} {lang === 'ar' ? 'كلمة' : 'words'}
                      </span>
                    </div>
                    <textarea
                      className="input"
                      dir="auto"
                      rows={9}
                      style={{ fontFamily: 'inherit', lineHeight: 1.6, resize: 'vertical' }}
                      value={formData.systemPrompt || ''}
                      onChange={(e) => setFormData({ ...formData, systemPrompt: e.target.value })}
                      placeholder={lang === 'ar' ? 'اكتب تعليمات وشخصية الوكيل هنا...' : 'Write agent instructions here...'}
                    />
                  </div>

                  <div style={{ padding: 12, borderRadius: 10, border: '1px solid var(--border)', background: 'rgba(0,0,0,0.18)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 13 }}>{lang === 'ar' ? 'ملفات مهارات الوكيل (SKILL.md)' : 'Agent Skill Files (SKILL.md)'}</strong>
                      <button type="button" className="btn sm ghost" onClick={() => void loadAvailableSkills()} disabled={skillsRefreshing}>
                        {skillsRefreshing ? (lang === 'ar' ? 'جاري التحديث...' : 'Refreshing...') : (lang === 'ar' ? 'تحديث القائمة' : 'Refresh')}
                      </button>
                    </div>
                    {(formData.skills || []).length === 0 ? (
                      <div style={{ fontSize: 12, color: 'var(--text-muted, #94a3b8)' }}>
                        {lang === 'ar' ? 'مفيش مهارات مربوطة بالوكيل ده حالياً — فعّل مهارات من تبويب «المهارات والأدوات».' : 'No skills attached yet — enable skills in the Skills & Tools tab.'}
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gap: 6, overflow: 'hidden' }}>
                        {(formData.skills || []).map((sid) => {
                          const meta = availableSkills.find((s) => s.id === sid || s.name === sid);
                          return (
                            <div key={sid} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)', overflow: 'hidden', width: '100%' }}>
                              <div style={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
                                <div style={{ fontSize: 13, fontWeight: 600 }}>{sid}/SKILL.md</div>
                                {meta?.description && <div style={{ fontSize: 11.5, color: 'var(--text-muted, #94a3b8)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{meta.description}</div>}
                              </div>
                              <button
                                type="button"
                                className="btn sm ghost" style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                                onClick={() => {
                                  const target = meta?.path ? (meta.path.toLowerCase().endsWith('.md') ? meta.path : `${meta.path}\\SKILL.md`) : `skills\\${sid}\\SKILL.md`;
                                  void (window as any)?.api?.openWorkspaceFile?.(target);
                                }}
                              >
                                {lang === 'ar' ? 'فتح .md للتعديل' : 'Open .md'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {agentModalTab === 'skills' && (
                <div style={{ display: 'grid', gap: 16 }}>
                  {(formData.skills || []).length > 5 && (
                    <div style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid rgba(245,158,11,0.45)', background: 'rgba(245,158,11,0.12)', color: '#fcd34d', fontSize: 12.5 }}>
                      {lang === 'ar' ? 'تنبيه 8B: تفعيل أكتر من 5 مهارات على وكيل واحد ممكن يبطّأ الرد أو يزود التوكنز.' : '8B Warning: Enabling more than 5 skills on one agent may increase token overhead.'}
                    </div>
                  )}

                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>{lang === 'ar' ? 'المهارات المثبتة' : 'Installed Skills'}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(275px, 1fr))', gap: 8 }}>
                      {(() => {
                        const currentSkills = formData.skills || [];
                        const idSet = new Set<string>([...availableSkills.map((s) => s.id), ...currentSkills]);
                        return Array.from(idSet).map((sid) => {
                          const meta = availableSkills.find((s) => s.id === sid);
                          const enabled = currentSkills.includes(sid);
                          return (
                            <label key={sid} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 10px', borderRadius: 8, border: enabled ? '1px solid var(--accent, #e5192b)' : '1px solid var(--border)', background: enabled ? 'rgba(229,25,43,0.08)' : 'transparent', cursor: 'pointer' }}>
                              <input
                                type="checkbox"
                                checked={enabled}
                                onChange={() => {
                                  const next = enabled ? currentSkills.filter((x) => x !== sid) : [...currentSkills, sid];
                                  setFormData({ ...formData, skills: next });
                                }}
                              />
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 12.5, fontWeight: 600 }}>{sid}</div>
                                {meta?.description && <div style={{ fontSize: 11, color: 'var(--text-muted, #94a3b8)' }}>{meta.description}</div>}
                              </div>
                            </label>
                          );
                        });
                      })()}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>{lang === 'ar' ? 'الأدوات المسموحة للوكيل (Tools)' : 'Allowed Tools'}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(275px, 1fr))', gap: 8 }}>
                      {AVAILABLE_TOOLS.map((tool) => {
                        const currentTools = formData.tools || [];
                        const enabled = currentTools.includes(tool.id);
                        return (
                          <label key={tool.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 10px', borderRadius: 8, border: enabled ? '1px solid var(--accent, #e5192b)' : '1px solid var(--border)', background: enabled ? 'rgba(229,25,43,0.08)' : 'transparent', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={enabled}
                              onChange={() => {
                                const next = enabled ? currentTools.filter((x) => x !== tool.id) : [...currentTools, tool.id];
                                setFormData({ ...formData, tools: next });
                              }}
                            />
                            <div>
                              <div style={{ fontSize: 12.5, fontWeight: 600 }}>{tool.id}</div>
                              <div style={{ fontSize: 11, color: 'var(--text-muted, #94a3b8)' }}>{lang === 'ar' ? tool.ar : tool.en}</div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {agentModalTab === 'avatar' && (
                <CharacterStudio
                  lang={lang}
                  providers={providers}
                  defaultProviderId={formData.providerId}
                  defaultModel={formData.model}
                  value={formData.appearance}
                  onApprove={(approvedAppearance) =>
                    setFormData((prev) => ({
                      ...prev,
                      color: approvedAppearance.shirtColor || prev.color,
                      appearance: approvedAppearance,
                    }))
                  }
                />
              )}
            </div>

            <div className="modal-foot">
              <button className="btn ghost" onClick={() => setShowAddAgent(false)}>
                {t('cancel')}
              </button>
              <button className="btn primary" onClick={handleSaveAgent}>
                <Save size={16} />
                {t('save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Founder Modal */}
      {showFounderModal && (
        <div className="overlay" onClick={() => setShowFounderModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>{t('propose_founder')}</h2>
              <button className="btn icon sm ghost" onClick={() => setShowFounderModal(false)}>
                <X size={16} />
              </button>
            </div>

            <div className="modal-body">
              <div className="field">
                <label className="label">{t('company_name')}</label>
                <input
                  type="text"
                  className="input"
                  value={formData.companyName || ''}
                  onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
                  placeholder={lang === 'ar' ? 'اسم الشركة' : 'Company name'}
                />
              </div>

              <div className="two">
                <div className="field">
                  <label className="label">{t('domain')}</label>
                  <input
                    type="text"
                    className="input ltr"
                    value={formData.domain || ''}
                    onChange={(e) => setFormData({ ...formData, domain: e.target.value })}
                    placeholder="example.com"
                  />
                </div>

                <div className="field">
                  <label className="label">{t('num_teams')}</label>
                  <input
                    type="number"
                    className="input"
                    min={2}
                    max={5}
                    value={formData.numTeams || 3}
                    onChange={(e) => setFormData({ ...formData, numTeams: parseInt(e.target.value) || 3 })}
                  />
                </div>
              </div>

              <div className="field">
                <label className="label">{t('description')}</label>
                <textarea
                  className="textarea"
                  value={formData.description || ''}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder={lang === 'ar' ? 'وصف الشركة' : 'Company description'}
                  rows={3}
                />
              </div>

              {proposalError && (
                <div className="small" style={{ color: 'var(--bad)' }}>{proposalError}</div>
              )}

              {proposalPreview && (
                <div className="card pad" style={{ display: 'grid', gap: 8, background: 'var(--surface-2)' }}>
                  <strong>{lang === 'ar' ? 'الهيكل المقترح' : 'Proposed Structure'}</strong>
                  {proposalPreview.company && (
                    <div className="small muted">{localize(proposalPreview.company.name, proposalPreview.company.id)}</div>
                  )}
                  <pre className="small ltr" style={{ margin: 0, maxHeight: 160, overflow: 'auto', whiteSpace: 'pre-wrap' }}>
                    {JSON.stringify(proposalPreview, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            <div className="modal-foot">
              <button
                className="btn ghost"
                onClick={() => {
                  setShowFounderModal(false);
                  setProposalPreview(null);
                  setProposalError(null);
                }}
              >
                {t('cancel')}
              </button>
              <button className="btn primary" onClick={handleProposeCompany}>
                {t('propose')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default AgentsPage;
