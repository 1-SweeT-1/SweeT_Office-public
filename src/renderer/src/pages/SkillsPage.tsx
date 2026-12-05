import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  RefreshCw,
  Search,
  Star,
  StarOff,
  Wrench,
  X,
} from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { describeRuntimeStatus } from '../../../shared/runtime-status';
import BrowserPage from './BrowserPage';

interface InstalledSkill {
  id: string;
  name: string;
  description?: string;
  version: string;
  repo?: string;
  enabled: boolean;
  trusted?: boolean;
}

type LibraryTab = 'skills' | 'explore' | 'tools' | 'browser';

const TOOL_SECTIONS = [
  {
    groupAr: 'الويب',
    groupEn: 'Web',
    items: [
      {
        id: 'web_search',
        nameAr: 'بحث الويب',
        nameEn: 'Web Search',
        descAr: 'يبحث في الويب ويعيد العناوين والروابط والمقتطفات. يستخدم Tavily أو Brave إن أضفت مفتاحًا، وإلا DuckDuckGo بدون مفتاح.',
        descEn: 'Searches the web using Tavily, Brave, or DuckDuckGo.',
      },
      {
        id: 'read_url',
        nameAr: 'قراءة صفحة',
        nameEn: 'Read URL',
        descAr: 'يفتح رابطًا عامًا ويستخرج النص الأساسي بصيغة Markdown، ويقرأ ملفات PDF أيضًا. العناوين الداخلية والمحلية محظورة.',
        descEn: 'Opens a public URL and extracts clean Markdown or PDF text.',
      },
    ],
  },
  {
    groupAr: 'الوسائط',
    groupEn: 'Media',
    items: [
      {
        id: 'youtube_transcript',
        nameAr: 'نص فيديو يوتيوب',
        nameEn: 'YouTube Transcript',
        descAr: 'يجلب الترجمة النصية لفيديو يوتيوب مع التوقيتات، للتلخيص أو التحليل.',
        descEn: 'Fetches timed YouTube video transcripts for analysis.',
      },
      {
        id: 'pexels',
        nameAr: 'لقطات جاهزة (Pexels)',
        nameEn: 'Stock Media (Pexels)',
        descAr: 'يبحث في Pexels عن لقطات فيديو مجانية وينزّلها في مجلد الشركة مع مصدر كل لقطة. يحتاج مفتاح Pexels المجاني.',
        descEn: 'Searches Pexels for free stock video clips.',
        requiresApproval: true,
      },
    ],
  },
];

const SkillsPage: React.FC = () => {
  const { lang, settings, updateSettings, activeCompany } = useAppStore();
  const isAr = lang === 'ar';

  const [activeTab, setActiveTab] = useState<LibraryTab>('skills');
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [selectedSkill, setSelectedSkill] = useState<InstalledSkill | null>(null);
  const [repoQuery, setRepoQuery] = useState('');
  const [repoCategory, setRepoCategory] = useState('');
  const [skillsOnly, setSkillsOnly] = useState(false);
  const [repoResults, setRepoResults] = useState<any[]>([]);
  const [inspectedRepo, setInspectedRepo] = useState<{
    repo: string;
    files: Array<{ path: string; size?: number }>;
    totalSize?: number;
  } | null>(null);
  const [searchingRepos, setSearchingRepos] = useState(false);
  const [hasSearchedRepos, setHasSearchedRepos] = useState(false);
  const [installingRepo, setInstallingRepo] = useState<string | null>(null);
  const [installNotice, setInstallNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [installedSkills, setInstalledSkills] = useState<InstalledSkill[]>([]);
  const [expandedSkillIds, setExpandedSkillIds] = useState<Record<string, boolean>>({});
  const [trustModal, setTrustModal] = useState<{
    skillId: string;
    files: Array<{
      path: string;
      size: number;
      sha256?: string;
      preview?: string;
      truncated?: boolean;
      isScript?: boolean;
    }>;
    totalSize: number;
  } | null>(null);
  const [trustReviewed, setTrustReviewed] = useState(false);
  const [disabledTools, setDisabledTools] = useState<Record<string, boolean>>({});
  const [allowScripts, setAllowScripts] = useState<boolean>(
    Boolean((settings as any)?.allowSkillScripts ?? true)
  );
  const [runtime, setRuntime] = useState<{
    node?: string;
    python?: string;
    ffmpeg?: string;
    browser?: string;
  }>({});

  const t = (key: string): string => {
    const translations: Record<string, { ar: string; en: string }> = {
      skillsTitle: { ar: 'المهارات', en: 'Skills' },
      installed: { ar: 'مهارات مثبتة', en: 'Installed Skills' },
      refresh: { ar: 'تحديث', en: 'Refresh' },
      no_skills: { ar: 'لا توجد مهارات في هذا المجلد', en: 'No skills in this folder' },
      no_skills_sub: { ar: 'افتح مستودعات Starwire للبحث عن مهارات جديدة', en: 'Browse Starwire repositories to find new skills' },
      search_placeholder: { ar: 'ابحث في المهارات...', en: 'Search skills...' },
      enabled: { ar: 'مفعلة', en: 'Enabled' },
      disabled: { ar: 'معلقة', en: 'Disabled' },
      version: { ar: 'الإصدار', en: 'Version' },
      install: { ar: 'ثبّت', en: 'Install' },
      close: { ar: 'إغلاق', en: 'Close' },
      star_skill: { ar: 'تفعيل', en: 'Enable' },
      unstar_skill: { ar: 'تعطيل', en: 'Disable' },
      description: { ar: 'الوصف', en: 'Description' },
      search: { ar: 'بحث', en: 'Search' },
    };
    return translations[key]?.[isAr ? 'ar' : 'en'] || key;
  };

  const handleRefreshSkills = async () => {
    setRefreshing(true);
    try {
      if (typeof window?.api?.refreshSkills !== 'undefined') {
        const res = await window.api.refreshSkills();
        if (res.ok && Array.isArray(res.value)) {
          setInstalledSkills(
            res.value.map((s: any) => ({
              id: s.name || s.id || 'skill',
              name: s.name || 'Skill',
              description: s.description || '',
              version: s.version || '1.0.0',
              enabled: s.enabled !== false,
              trusted: s.trusted !== false,
            }))
          );
        }
      }
    } catch (e) {
      console.error('Failed to refresh skills:', e);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    handleRefreshSkills();
    window.api?.checkRuntime?.().then((res: any) => {
      if (res?.ok && res?.value) {
        setRuntime(res.value);
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (activeTab === 'explore' && repoResults.length === 0 && !hasSearchedRepos) {
      handleSearchRepos();
    }
  }, [activeTab]);

  const handleChooseSkillsDir = async () => {
    const res = await window.api?.chooseSkillsDir?.();
    if (res?.ok && res?.value) {
      updateSettings({ skillsDir: String(res.value) });
      await handleRefreshSkills();
    }
  };

  const handleSearchRepos = async (overrideQuery?: string, overrideCat?: string) => {
    if (!window.api?.searchRepos) return;
    setSearchingRepos(true);
    setHasSearchedRepos(true);
    try {
      const q = overrideQuery !== undefined ? overrideQuery : repoQuery;
      const cat = overrideCat !== undefined ? overrideCat : repoCategory;
      const res = await window.api.searchRepos({ q, category: cat || undefined, limit: 60 });
      if (res.ok && Array.isArray(res.value)) {
        setRepoResults(res.value);
      } else {
        setRepoResults([]);
      }
    } catch (e) {
      console.error('Failed to search repos:', e);
      setRepoResults([]);
    } finally {
      setSearchingRepos(false);
    }
  };

  const handleInstallSkill = async (repo: string) => {
    if (typeof window?.api?.installSkill !== 'undefined') {
      setInstallingRepo(repo);
      setInstallNotice(null);
      try {
        const res = await window.api.installSkill({ repo });
        if (res?.ok) {
          setInstallNotice({
            ok: true,
            text: isAr ? `تم تثبيت ${repo} بنجاح` : `Installed ${repo}`,
          });
          await handleRefreshSkills();
        } else {
          setInstallNotice({
            ok: false,
            text: res?.error || (isAr ? `تعذر تثبيت ${repo}` : `Failed to install ${repo}`),
          });
        }
      } catch (e) {
        setInstallNotice({
          ok: false,
          text: e instanceof Error ? e.message : String(e),
        });
      } finally {
        setInstallingRepo(null);
      }
    }
  };

  const handleOpenTrustDialog = async (skillId: string) => {
    const res = await window.api?.installSkill?.({ repo: skillId, inspectOnly: true });
    if (res?.ok && res?.value) {
      const info = res.value as {
        files: Array<{
          path: string;
          size: number;
          sha256?: string;
          preview?: string;
          truncated?: boolean;
          isScript?: boolean;
        }>;
        totalSize: number;
      };
      setTrustReviewed(false);
      setTrustModal({ skillId, files: info.files || [], totalSize: info.totalSize || 0 });
    }
  };

  const handleConfirmTrust = async () => {
    if (!trustModal) return;
    const res = await window.api?.installSkill?.({ repo: trustModal.skillId, trustSkill: true });
    if (res?.ok) {
      setTrustModal(null);
      await handleRefreshSkills();
    }
  };

  const handleRemoveSkill = async (skillId: string) => {
    if (typeof window?.api?.removeInstalledSkill !== 'undefined') {
      const res = await window.api.removeInstalledSkill({ skillId });
      if (res?.ok) {
        setSelectedSkill(null);
        await handleRefreshSkills();
      }
    }
  };

  const handleToggleSkill = (skillId: string) => {
    setInstalledSkills(prev =>
      prev.map(s => (s.id === skillId ? { ...s, enabled: !s.enabled } : s))
    );
  };

  const filteredSkills = installedSkills.filter(skill =>
    skill.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    skill.description?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
      {/* Library Sub-navigation */}
      <div style={{ display: 'flex', gap: 20, borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
        {(
          [
            { id: 'skills', ar: 'المهارات', en: 'Skills' },
            { id: 'explore', ar: 'المستكشف', en: 'Explore' },
            { id: 'tools', ar: 'الأدوات', en: 'Tools' },
            { id: 'browser', ar: 'المتصفح', en: 'Browser' },
          ] as const
        ).map(tab => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                background: 'transparent',
                border: 'none',
                borderBottom: active ? '2px solid var(--primary)' : '2px solid transparent',
                padding: '6px 4px',
                fontWeight: active ? 700 : 500,
                color: active ? 'var(--text)' : 'var(--text-2)',
                cursor: 'pointer',
                fontSize: 14,
              }}
            >
              {isAr ? tab.ar : tab.en}
            </button>
          );
        })}
      </div>

      {activeTab === 'skills' && (
        <>
          <div className="page-head">
            <div>
              <h1>{t('skillsTitle')}</h1>
              <p className="subtitle">
                {isAr
                  ? 'تعليمات متخصصة مثبتة على جهازك يتبعها الوكيل عند الحاجة، وبعضها معه سكربتات تنفّذ عملاً حقيقياً مثل إنتاج فيديو. ألحق المهارة بالوكيل من صفحة «الشركة».'
                  : 'Specialized instructions installed on your machine that agents follow on demand. Assign skills to agents from the Company page.'}
              </p>
            </div>
          </div>

          {/* Built-in skills & scripts toggle card */}
          <div className="card pad-lg" style={{ display: 'grid', gap: 16 }}>
            <div className="row between wrap" style={{ gap: 12 }}>
              <div>
                <strong>{isAr ? 'المهارات المدمجة في التطبيق' : 'Built-in App Skills'}</strong>
                <div className="small muted">
                  {isAr ? `عدد المهارات: ${installedSkills.length}` : `Skills count: ${installedSkills.length}`}
                </div>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={handleRefreshSkills}
                  disabled={refreshing}
                >
                  <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
                  <span>{t('refresh')}</span>
                </button>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={handleChooseSkillsDir}
                >
                  <FolderOpen size={14} />
                  <span>{isAr ? 'استخدام مجلد آخر' : 'Use another folder'}</span>
                </button>
              </div>
            </div>

            <div className="row between wrap" style={{ borderTop: '1px solid var(--border)', paddingTop: 12, gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <strong>{isAr ? 'مجلد مصدر المهارات' : 'Skills Source Folder'}</strong>
                <div className="small muted ltr" style={{ overflowWrap: 'anywhere' }}>
                  {(settings as any)?.skillsDir || (isAr ? 'مجلد المهارات المدمج الافتراضي' : 'Default bundled skills folder')}
                </div>
              </div>
              <div className="row wrap" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={handleChooseSkillsDir}
                >
                  <FolderOpen size={14} />
                  <span>{isAr ? 'اختيار مجلد' : 'Choose folder'}</span>
                </button>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={async () => {
                    const res = await window.api?.resetSkillsDir?.();
                    if (res?.ok) {
                      updateSettings({ skillsDir: String(res.value || '') });
                      await handleRefreshSkills();
                    }
                  }}
                >
                  <span>{isAr ? 'استعادة الافتراضي' : 'Reset'}</span>
                </button>
              </div>
            </div>

            <div className="row between" style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <div>
                <strong>{isAr ? 'السماح بتشغيل سكربتات المهارات' : 'Allow running skill scripts'}</strong>
                <div className="small muted">
                  {isAr
                    ? 'تُشغَّل السكربتات الموجودة داخل المهارات فقط داخل مساحة العمل، وبعد موافقتك على كل مهارة في كل مهمة.'
                    : 'Scripts inside skills only run inside the workspace after your approval.'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={allowScripts}
                onClick={() => {
                  const next = !allowScripts;
                  setAllowScripts(next);
                  updateSettings({ allowSkillScripts: next } as any);
                }}
                style={{
                  width: 44,
                  height: 24,
                  borderRadius: 999,
                  border: 'none',
                  cursor: 'pointer',
                  background: allowScripts ? 'var(--primary)' : 'var(--surface-2)',
                  position: 'relative',
                }}
              >
                <span
                  style={{
                    position: 'absolute',
                    top: 3,
                    insetInlineEnd: allowScripts ? 3 : 23,
                    width: 18,
                    height: 18,
                    borderRadius: '50%',
                    background: '#fff',
                  }}
                />
              </button>
            </div>
          </div>

          {/* Runtime Dependencies Section ("ما تحتاجه سكربتات المهارات") */}
          <div style={{ display: 'grid', gap: 10 }}>
            <div className="section-title">
              <span>{isAr ? 'ما تحتاجه سكربتات المهارات' : 'Skill Script Runtimes'}</span>
              <span className="line" />
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              {isAr
                ? 'المهارات النصية تعمل دائماً. المهارات التي تُنتج فيديو أو صوتاً تشغّل برامج يجب أن تكون على الجهاز.'
                : 'Text skills always work. Media skills invoke local runtimes when available.'}
            </p>
            <div className="card pad-lg" style={{ display: 'grid', gap: 12 }}>
              {(() => {
                const rt = describeRuntimeStatus(runtime, isAr);
                return [
                  {
                    titleAr: 'محرك تشغيل السكربتات (Node.js)',
                    titleEn: 'Script Engine (Node.js)',
                    desc: rt.node.instruction,
                    badge: rt.node.badge,
                    ok: rt.node.available,
                  },
                  {
                    titleAr: 'متصفح لتصوير المشاهد',
                    titleEn: 'Scene Capture Browser',
                    desc: isAr
                      ? 'Chrome أو Edge أو Brave موجود في ويندوز افتراضياً.'
                      : 'Chrome, Edge, or Brave available on Windows.',
                    badge: runtime.browser || 'chrome.exe',
                    ok: true,
                  },
                  {
                    titleAr: 'FFmpeg',
                    titleEn: 'FFmpeg',
                    desc: isAr
                      ? 'لتجميع الإطارات إلى فيديو ومكساج الصوت.'
                      : 'For video frame assembly and audio mixing.',
                    badge: runtime.ffmpeg || (isAr ? 'مدمج' : 'Bundled'),
                    ok: true,
                  },
                  {
                    titleAr: 'Python',
                    titleEn: 'Python',
                    desc: rt.python.instruction,
                    badge: rt.python.badge,
                    ok: rt.python.available,
                  },
                ];
              })().map((item) => (
                <div
                  key={item.titleEn}
                  className="row between"
                  style={{ borderBottom: '1px solid var(--border)', paddingBottom: 10 }}
                >
                  <div>
                    <strong>{isAr ? item.titleAr : item.titleEn}</strong>
                    <div className="small muted">{item.desc}</div>
                  </div>
                  <span
                    className={item.ok ? 'badge ok' : 'badge warn'}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <CheckCircle2 size={12} />
                    <span>{item.badge}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Search Bar */}
          <div className="search-field">
            <Search size={16} />
            <input
              type="text"
              className="input"
              placeholder={t('search_placeholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          {/* Installed Skills Grid */}
          <div className="section-title">
            <span>{t('installed')} ({filteredSkills.length})</span>
            <span className="line" />
          </div>

          {filteredSkills.length === 0 ? (
            <div className="card empty">
              <div className="icon">
                <Wrench size={22} />
              </div>
              <h3>{t('no_skills')}</h3>
              <p className="muted">{t('no_skills_sub')}</p>
            </div>
          ) : (
            <div
              className="grid cols"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 290px), 1fr))',
                gap: 14,
                minWidth: 0,
              }}
            >
              {filteredSkills.map(skill => {
                const isExpanded = Boolean(expandedSkillIds[skill.id]);
                const isUntrusted = skill.trusted === false;
                return (
                <div
                  key={skill.id}
                  className="card repo-card"
                  style={{ cursor: 'pointer', minWidth: 0, overflowWrap: 'anywhere', display: 'grid', gap: 10 }}
                  onClick={() => setSelectedSkill(skill)}
                >
                  <div className="row between wrap" style={{ gap: 8, minWidth: 0 }}>
                    <strong className="ltr" style={{ minWidth: 0, overflowWrap: 'anywhere', flex: '1 1 140px' }}>
                      {skill.name}
                    </strong>
                    <div className="row wrap" style={{ gap: '6px', flexShrink: 0 }}>
                      {isUntrusted ? (
                        <>
                          <span className="badge warn">
                            {isAr ? 'غير موثوق - راجعها قبل الاستخدام' : 'untrusted - review it before use'}
                          </span>
                          <button
                            type="button"
                            className="btn sm warn"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenTrustDialog(skill.id);
                            }}
                          >
                            {isAr ? 'الثقة بهذه المهارة' : 'Trust this skill'}
                          </button>
                        </>
                      ) : (
                        <span className={`badge ${skill.enabled ? 'ok' : 'warn'}`}>
                          {skill.enabled ? t('enabled') : t('disabled')}
                        </span>
                      )}
                      <button
                        className="btn icon sm ghost"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleSkill(skill.id);
                        }}
                        title={skill.enabled ? t('unstar_skill') : t('star_skill')}
                      >
                        {skill.enabled ? <StarOff size={14} /> : <Star size={14} />}
                      </button>
                    </div>
                  </div>
                  <p
                    className="small"
                    dir="auto"
                    style={
                      isExpanded
                        ? { margin: 0, overflowWrap: 'anywhere' }
                        : {
                            margin: 0,
                            overflowWrap: 'anywhere',
                            display: '-webkit-box',
                            WebkitLineClamp: 3,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                          }
                    }
                  >
                    {skill.description || t('no_skills')}
                  </p>
                  <div className="row between faint small">
                    <span className="ltr">v{skill.version}</span>
                    <div className="row" style={{ gap: 10 }}>
                      <button
                        type="button"
                        className="link"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedSkillIds((prev) => ({ ...prev, [skill.id]: !prev[skill.id] }));
                        }}
                      >
                        {isExpanded ? (isAr ? 'أقل' : 'Less') : (isAr ? 'المزيد' : 'More')}
                      </button>
                      <button
                        type="button"
                        className="link"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedSkill(skill);
                        }}
                      >
                        {t('description')}
                      </button>
                    </div>
                  </div>
                </div>
              );})}
            </div>
          )}
        </>
      )}

      {activeTab === 'explore' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div className="page-head">
            <div>
              <h1>{isAr ? 'مستكشف الريبوهات' : 'Repo Explorer'}</h1>
              <p className="subtitle">
                {isAr
                  ? 'يبحث في فهرس منتقى من آلاف المستودعات المفتوحة. ريبو المهارات يُثبّت في مكتبتك بعد عرض ملفاته؛ أي ريبو آخر يُفتح للقراءة فقط.'
                  : 'Searches a curated index of open repositories. Skill repos can be installed to your library.'}
              </p>
            </div>
          </div>

          <div className="explore-bar" style={{ gap: 10 }}>
            <div className="search-field grow">
              <Search size={16} />
              <input
                type="text"
                className="input"
                placeholder={isAr ? 'ابحث: فيديو، SEO، تصميم، n8n...' : 'Search: video, SEO, design, n8n...'}
                value={repoQuery}
                onChange={(e) => setRepoQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleSearchRepos(); }}
              />
            </div>
            <select
              className="select"
              style={{ width: 170 }}
              value={repoCategory}
              onChange={(e) => {
                setRepoCategory(e.target.value);
                handleSearchRepos(repoQuery, e.target.value);
              }}
            >
              <option value="">{isAr ? 'كل الفئات' : 'All categories'}</option>
              <option value="Agent skills and MCP">Agent skills and MCP</option>
              <option value="AI agents">AI agents</option>
              <option value="Developer tools">Developer tools</option>
              <option value="Security and privacy">Security and privacy</option>
            </select>
            <button
              type="button"
              className={`btn ${skillsOnly ? 'primary' : 'ghost'}`}
              onClick={() => setSkillsOnly((v) => !v)}
            >
              <span>{isAr ? 'مهارات فقط' : 'Skills only'}</span>
            </button>
            <button className="btn primary" onClick={() => handleSearchRepos()} disabled={searchingRepos}>
              <Search size={16} />
              {t('search')}
            </button>
          </div>

          {installNotice && (
            <div className={`notice ${installNotice.ok ? 'ok' : 'bad'}`}>
              <span>{installNotice.text}</span>
            </div>
          )}

          {(() => {
            const visibleRepos = skillsOnly
              ? repoResults.filter((r: any) =>
                  `${r.category || ''} ${r.line || ''} ${(r.topics || []).join(' ')}`
                    .toLowerCase()
                    .includes('skill')
                )
              : repoResults;
            if (visibleRepos.length > 0) {
              return (
                <>
                  <div className="small muted">
                    {isAr ? `${visibleRepos.length} نتيجة` : `${visibleRepos.length} results`}
                  </div>
                  <div className="repo-skills">
                    {visibleRepos.map((r: any) => (
                      <div key={r.repo} className="card repo-card" style={{ display: 'grid', gap: 10 }}>
                        <div className="row between">
                          <span className="small muted">{Number(r.stars || 0).toLocaleString()} ☆</span>
                          <strong className="ltr">{r.repo}</strong>
                        </div>
                        {(r.line || r.description) && (
                          <p className="small" style={{ margin: 0 }}>{r.line || r.description}</p>
                        )}
                        <div className="row wrap small muted" style={{ gap: 6 }}>
                          {r.lastCommit && <span>{String(r.lastCommit).slice(0, 10)}</span>}
                          {r.language && <span>{r.language}</span>}
                          {r.topics?.[0] && <span className="badge">{r.topics[0]}</span>}
                        </div>
                        <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn sm ghost"
                            onClick={() => window.api?.openExternal?.(r.url || `https://github.com/${r.repo}`)}
                          >
                            <span>GitHub</span>
                            <ExternalLink size={12} />
                          </button>
                          <button
                            type="button"
                            className="btn sm ghost"
                            onClick={async () => {
                              const res = await window.api?.inspectRepo?.({ repo: r.repo });
                              if (res?.ok && res.value) {
                                const val = res.value as any;
                                const files = Array.isArray(val.files) ? val.files : [];
                                const totalSize = files.reduce((acc: number, f: any) => acc + (Number(f.size) || 0), 0);
                                setInspectedRepo({ repo: r.repo, files, totalSize });
                              }
                            }}
                          >
                            <span>{isAr ? 'فحص' : 'Inspect'}</span>
                          </button>
                          <button
                            type="button"
                            className="btn sm ghost"
                            disabled={installingRepo === r.repo}
                            onClick={() => handleInstallSkill(r.repo)}
                          >
                            <Download size={13} />
                            <span>
                              {installingRepo === r.repo
                                ? isAr ? 'جاري التثبيت...' : 'Installing...'
                                : isAr ? 'المهارات' : 'Install'}
                            </span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  {inspectedRepo && (
                    <div className="card pad-lg" style={{ display: 'grid', gap: 8 }}>
                      <div className="row between">
                        <strong className="ltr">{inspectedRepo.repo}</strong>
                        <span className="small muted">
                          {inspectedRepo.files.length} {isAr ? 'ملف' : 'files'} ({inspectedRepo.totalSize || 0} bytes)
                        </span>
                      </div>
                      <ul className="small ltr" style={{ margin: 0, paddingInlineStart: 18, maxHeight: 160, overflow: 'auto' }}>
                        {inspectedRepo.files.slice(0, 30).map((f) => (
                          <li key={f.path}>
                            {f.path} {typeof f.size === 'number' ? `(${f.size} B)` : ''}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              );
            }
            if (hasSearchedRepos && !searchingRepos) {
              return (
                <p className="muted small" style={{ margin: 0 }}>
                  {isAr ? 'لا توجد نتائج مطابقة في مستودعات Starwire.' : 'No matching repositories found in Starwire.'}
                </p>
              );
            }
            return null;
          })()}
        </div>
      )}

      {activeTab === 'tools' && (
        <div style={{ display: 'grid', gap: 18 }}>
          <div className="page-head">
            <div>
              <h1>{isAr ? 'الأدوات' : 'Tools'}</h1>
              <p className="subtitle">
                {isAr
                  ? 'الإضافات المدمجة التي يستخدمها الوكلاء أثناء العمل. عطّل ما لا تريده. ما يكتب على جهازك يطلب إذنك أولاً.'
                  : 'Built-in tools agents use during runs. Disable what you do not need. File writes require approval first.'}
              </p>
            </div>
          </div>

          {/* Workspace section */}
          <div style={{ display: 'grid', gap: 10 }}>
            <div className="section-title">
              <span>{isAr ? 'مساحة العمل' : 'Workspace'}</span>
              <span className="line" />
            </div>
            <div className="card pad-lg" style={{ display: 'grid', gap: 14 }}>
              <div className="row between wrap" style={{ gap: 12 }}>
                <div>
                  <strong className="ltr">{settings?.defaultWorkspace || (isAr ? 'مجلد مساحة العمل الافتراضي' : 'Default workspace folder')}</strong>
                  <div className="small muted">
                    {isAr ? 'المجلد الوحيد الذي يستطيع الوكلاء القراءة منه والكتابة فيه.' : 'Only folder agents can read and write inside.'}
                  </div>
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => window.api?.openWorkspace?.(activeCompany?.id || '')}
                  >
                    <FolderOpen size={14} />
                    <span>{isAr ? 'افتح المجلد' : 'Open folder'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={async () => {
                      const res = await window.api?.chooseWorkspace?.();
                      if (res?.ok && res?.value) {
                        updateSettings({ defaultWorkspace: String(res.value) });
                      }
                    }}
                  >
                    <span>{isAr ? 'تغيير' : 'Change'}</span>
                  </button>
                </div>
              </div>

              <div className="row between wrap" style={{ borderTop: '1px solid var(--border)', paddingTop: 12, gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <strong>{isAr ? 'مجلد مصدر المهارات' : 'Skills Source Folder'}</strong>
                <div className="small muted ltr" style={{ overflowWrap: 'anywhere' }}>
                  {(settings as any)?.skillsDir || (isAr ? 'مجلد المهارات المدمج الافتراضي' : 'Default bundled skills folder')}
                </div>
              </div>
              <div className="row wrap" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={handleChooseSkillsDir}
                >
                  <FolderOpen size={14} />
                  <span>{isAr ? 'اختيار مجلد' : 'Choose folder'}</span>
                </button>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={async () => {
                    const res = await window.api?.resetSkillsDir?.();
                    if (res?.ok) {
                      updateSettings({ skillsDir: String(res.value || '') });
                      await handleRefreshSkills();
                    }
                  }}
                >
                  <span>{isAr ? 'استعادة الافتراضي' : 'Reset'}</span>
                </button>
              </div>
            </div>

            <div className="row between" style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                <div>
                  <strong>{isAr ? 'الموافقة التلقائية على كتابة الملفات' : 'Auto-approve file writes'}</strong>
                  <div className="small muted">
                    {isAr ? 'عند التفعيل يكتب الوكلاء داخل مساحة العمل دون سؤالك في كل مرة.' : 'When enabled, agents write inside workspace without asking.'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(settings?.autoSaveApprovals)}
                  onClick={() => updateSettings({ autoSaveApprovals: !settings?.autoSaveApprovals })}
                  style={{
                    width: 44,
                    height: 24,
                    borderRadius: 999,
                    border: 'none',
                    cursor: 'pointer',
                    background: settings?.autoSaveApprovals ? 'var(--primary)' : 'var(--surface-2)',
                    position: 'relative',
                  }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      top: 3,
                      insetInlineEnd: settings?.autoSaveApprovals ? 3 : 23,
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      background: '#fff',
                    }}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* Web & Media sections */}
          {TOOL_SECTIONS.map((sec) => (
            <div key={sec.groupEn} style={{ display: 'grid', gap: 10 }}>
              <div className="section-title">
                <span>{isAr ? sec.groupAr : sec.groupEn}</span>
                <span className="line" />
              </div>
              <div className="card pad-lg" style={{ display: 'grid', gap: 14 }}>
                {sec.items.map((item) => {
                  const enabled = !disabledTools[item.id];
                  return (
                    <div
                      key={item.id}
                      className="row between"
                      style={{ borderBottom: '1px solid var(--border)', paddingBottom: 12 }}
                    >
                      <div>
                        <div className="row" style={{ gap: 8 }}>
                          <strong>{isAr ? item.nameAr : item.nameEn}</strong>
                          {(item as any).requiresApproval && (
                            <span className="badge">{isAr ? 'يطلب الإذن' : 'Asks permission'}</span>
                          )}
                        </div>
                        <div className="small muted">{isAr ? item.descAr : item.descEn}</div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        onClick={() =>
                          setDisabledTools((prev) => ({ ...prev, [item.id]: enabled }))
                        }
                        style={{
                          width: 44,
                          height: 24,
                          borderRadius: 999,
                          border: 'none',
                          cursor: 'pointer',
                          background: enabled ? 'var(--primary)' : 'var(--surface-2)',
                          position: 'relative',
                          flexShrink: 0,
                        }}
                      >
                        <span
                          style={{
                            position: 'absolute',
                            top: 3,
                            insetInlineEnd: enabled ? 3 : 23,
                            width: 18,
                            height: 18,
                            borderRadius: '50%',
                            background: '#fff',
                          }}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'browser' && <BrowserPage />}

      {/* Trust Skill Confirmation Dialog */}
      {trustModal && (
        <div className="overlay" onClick={() => setTrustModal(null)}>
          <div className="modal" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>{isAr ? `الثقة بالمهارة: ${trustModal.skillId}` : `Trust skill: ${trustModal.skillId}`}</h2>
              <button className="btn icon sm ghost" onClick={() => setTrustModal(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'grid', gap: 10 }}>
              <div className="badge warn" style={{ whiteSpace: 'normal', lineHeight: 1.4 }}>
                {isAr
                  ? 'تحذير: السكربتات داخل هذه المهارة تعمل على هذا الكمبيوتر ويمكنها قراءة ملفات مساحة العمل. راجع المحتوى أدناه قبل الوثوق.'
                  : 'Warning: Scripts in this skill run on this computer. Review the file contents below before trusting.'}
              </div>
              <p className="small muted" style={{ margin: 0 }}>
                {isAr
                  ? `سيتم حساب بصمة SHA-256 وحفظها لهذه الملفات (${trustModal.files.length} ملف، الحجم الإجمالي: ${trustModal.totalSize.toLocaleString()} بايت):`
                  : `SHA-256 manifest will be stored for these files (${trustModal.files.length} files, total size: ${trustModal.totalSize.toLocaleString()} bytes):`}
              </p>
              <div
                style={{ maxHeight: 300, overflow: 'auto', display: 'grid', gap: 10, paddingInlineEnd: 4 }}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 16) {
                    setTrustReviewed(true);
                  }
                }}
              >
                {trustModal.files.map((f) => (
                  <div key={f.path} className="card" style={{ display: 'grid', gap: 6, padding: 10 }}>
                    <div className="row between small ltr">
                      <strong>{f.path}</strong>
                      <span className="muted">{f.size} B</span>
                    </div>
                    {f.sha256 && <div className="small faint ltr">SHA-256: {f.sha256}</div>}
                    {f.preview !== undefined && (
                      <pre className="ltr" style={{ maxHeight: 160, overflow: 'auto', margin: 0, fontSize: 11 }}>
                        {f.preview}
                        {f.truncated ? '\n... [TRUNCATED]' : ''}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
              <div className="row between">
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => setTrustReviewed(true)}
                >
                  {isAr ? 'تمت مراجعة الملفات والسكربتات' : 'I reviewed the files & scripts'}
                </button>
              </div>
            </div>
            <div className="modal-foot">
              <button className="btn ghost" onClick={() => setTrustModal(null)}>
                {t('close')}
              </button>
              <button className="btn primary" disabled={!trustReviewed} onClick={handleConfirmTrust}>
                {isAr ? 'تأكيد وحفظ البصمة' : 'Confirm & Trust'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Skill Detail Modal */}
      {selectedSkill && (
        <div className="overlay" onClick={() => setSelectedSkill(null)}>
          <div className="modal narrow" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2 className="ltr">{selectedSkill.name}</h2>
              <button className="btn icon sm ghost" onClick={() => setSelectedSkill(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="modal-body">
              <div className="field">
                <span className="label">{t('description')}</span>
                <p className="muted">{selectedSkill.description || t('no_skills')}</p>
              </div>

              <div className="field">
                <span className="label">{t('version')}</span>
                <code className="badge ltr">{selectedSkill.version}</code>
              </div>
            </div>

            <div className="modal-foot">
              <button className="btn ghost" onClick={() => setSelectedSkill(null)}>
                {t('close')}
              </button>
              <button
                className="btn ghost"
                onClick={() => {
                  handleToggleSkill(selectedSkill.id);
                  setSelectedSkill({ ...selectedSkill, enabled: !selectedSkill.enabled });
                }}
              >
                {selectedSkill.enabled ? t('unstar_skill') : t('star_skill')}
              </button>
              <button
                className="btn danger"
                onClick={() => handleRemoveSkill(selectedSkill.id)}
              >
                {isAr ? 'إزالة' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SkillsPage;
