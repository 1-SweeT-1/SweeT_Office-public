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
  const [showAddAgent, setShowAddAgent] = useState(false);
  const [showFounderModal, setShowFounderModal] = useState(false);
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null);
  const [formData, setFormData] = useState<Partial<Agent> & CompanyForm & { color?: string; departmentId?: string; appearance?: AgentAppearance }>({});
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
    setShowAddAgent(true);
  };

  const handleEditAgent = (agent: Agent) => {
    const anyAgent = agent as any;
    setEditingAgent(agent);
    setFormData({
      ...agent,
      name: localize(anyAgent.name, agent.id),
      color: anyAgent.color || AGENT_COLORS[0],
      appearance: agent.appearance || anyAgent.appearance,
    });
    setSelectedRole(agent.roleId || anyAgent.role || 'assistant');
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

          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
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
      ) : (
        <div className="grid cols">
          {agents
            .filter((agent) => {
              const anyA = agent as any;
              if (deptFilter !== 'all' && anyA.departmentId !== deptFilter) return false;
              const q = agentQuery.trim().toLowerCase();
              if (!q) return true;
              const name = localize(anyA.name, agent.id).toLowerCase();
              const title = localize(anyA.title, '').toLowerCase();
              return name.includes(q) || title.includes(q) || agent.id.toLowerCase().includes(q);
            })
            .map((agent, idx) => {
            const anyAgent = agent as any;
            const displayName = localize(anyAgent.name, agent.id);
            const displayTitle = localize(anyAgent.title, getRoleName(agent.roleId || anyAgent.role));
            const displayDesc = localize(anyAgent.systemPrompt, '') || displayTitle;
            const toolsCount = Array.isArray(anyAgent.tools) ? anyAgent.tools.length : 0;

            return (
              <div key={agent.id} className="agent-card">
                <div className="top">
                  <span
                    className="avatar"
                    style={{ background: getAgentColor(agent, idx) }}
                  >
                    {getAgentInitials(displayName)}
                  </span>
                  <div className="grow">
                    <h3>{displayName}</h3>
                    <div className="muted small">{displayTitle}</div>
                  </div>
                  <div className="row" style={{ gap: '4px' }}>
                    <button
                      type="button"
                      className="btn icon sm ghost"
                      onClick={() => {
                        try {
                          localStorage.setItem('sweet.selectedAgentId', agent.id);
                        } catch {}
                        setActivePage('office');
                      }}
                      title={lang === 'ar' ? 'دردشة الآن' : 'Chat now'}
                    >
                      <MessageSquare size={14} />
                    </button>
                    <button
                      className="btn icon sm ghost"
                      onClick={() => handleEditAgent(agent)}
                      title={t('edit_agent')}
                    >
                      <Edit size={14} />
                    </button>
                    <button
                      className="btn icon sm ghost"
                      onClick={() => handleBenchAgent(agent.id)}
                      title={t('bench')}
                      disabled={benchLoading[agent.id]}
                    >
                      <Award size={14} />
                    </button>
                    <button
                      className="btn icon sm danger"
                      onClick={() => handleDeleteAgent(agent.id)}
                      title="Delete"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <p className="desc">{displayDesc}</p>

                <div className="row wrap between" style={{ gap: '8px' }}>
                  <span className="model-chip">
                    <span className="badge info">{agent.providerId || 'default'}</span>
                    <code className="ltr">{agent.model || 'auto'}</code>
                  </span>
                  <div className="row" style={{ gap: '6px' }}>
                    {toolsCount > 0 && (
                      <span className="badge">{toolsCount} {lang === 'ar' ? 'أدوات' : 'tools'}</span>
                    )}
                    {benchResults[agent.id] && (
                      <span className="badge ok">{benchResults[agent.id]}</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      </>
      )}

      {/* Add/Edit Agent Modal */}
      {showAddAgent && (
        <div className="overlay" onClick={() => setShowAddAgent(false)}>
          <div className="modal" style={{ maxWidth: 920, width: '94vw' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>{editingAgent ? t('edit_agent') : t('add_agent')}</h2>
              <button className="btn icon sm ghost" onClick={() => setShowAddAgent(false)}>
                <X size={16} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16, alignItems: 'start' }}>
              <div style={{ display: 'grid', gap: 12 }}>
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

              <div className="two">
                <div className="field">
                  <label className="label">{t('role')}</label>
                  <select
                    className="select"
                    value={selectedRole}
                    onChange={(e) => setSelectedRole(e.target.value)}
                  >
                    {roles.map(role => (
                      <option key={role.id} value={role.id}>
                        {lang === 'ar' ? role.name.ar : role.name.en}
                      </option>
                    ))}
                  </select>
                </div>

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
                    for (const p of baseList) {
                      if (p?.id) map.set(p.id, { id: p.id, name: p.name || p.id });
                    }
                    if (formData.providerId && !map.has(formData.providerId)) {
                      map.set(formData.providerId, { id: formData.providerId, name: formData.providerId });
                    }
                    const providerList = Array.from(map.values());
                    return (
                      <select
                        className="select"
                        value={formData.providerId || providerList[0]?.id || 'openai'}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          const matched = providers.find((p) => p.id === nextId);
                          const nextModel =
                            matched?.defaultModel ||
                            matched?.models?.[0] ||
                            (nextId === 'freellmapi' ? 'auto' : formData.model || 'gpt-4o');
                          setFormData({ ...formData, providerId: nextId, model: nextModel });
                        }}
                      >
                        {providerList.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    );
                  })()}
                </div>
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
                  for (const m of activeProv?.models || []) {
                    if (m) modelSet.add(m);
                  }
                  if (modelSet.size === 0) {
                    ['gpt-4o', 'gpt-4o-mini', 'claude-3-5-sonnet-20241022', 'gemini-2.5-flash', 'llama3.2', 'auto'].forEach((m) =>
                      modelSet.add(m)
                    );
                  }
                  const modelList = Array.from(modelSet);
                  return (
                    <select
                      className="select"
                      value={formData.model || modelList[0] || ''}
                      onChange={(e) => setFormData({ ...formData, model: e.target.value })}
                    >
                      {modelList.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  );
                })()}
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
