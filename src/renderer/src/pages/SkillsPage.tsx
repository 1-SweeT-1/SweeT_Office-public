import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  RefreshCw,
  RotateCcw,
  Search,
  Star,
  StarOff,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { describeRuntimeStatus } from '../../../shared/runtime-status';
import type { ArchivedSkillGroup } from '../../../shared/contracts';

interface InstalledSkill {
  id: string;
  dirName?: string;
  name: string;
  description?: string;
  version: string;
  repo?: string;
  enabled: boolean;
  trusted?: boolean;
}

type LibraryTab = 'skills' | 'archive' | 'explore' | 'tools';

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
  const { lang, settings, updateSettings } = useAppStore();
  const isAr = lang === 'ar';

  const [activeTab, setActiveTab] = useState<LibraryTab>('skills');
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [selectedSkill, setSelectedSkill] = useState<InstalledSkill | null>(null);
  const [repoQuery, setRepoQuery] = useState('');
  const [repoCategory, setRepoCategory] = useState('');
  const [skillsOnly, setSkillsOnly] = useState(false);
  const [repoSort, setRepoSort] = useState<'stars' | 'name'>('stars');
  const [repoResults, setRepoResults] = useState<any[]>([]);
  const [inspectedRepo, setInspectedRepo] = useState<{
    repo: string;
    files: Array<{ path: string; size?: number }>;
    totalSize?: number;
    skillPreview?: string;
  } | null>(null);
  const [searchingRepos, setSearchingRepos] = useState(false);
  const [hasSearchedRepos, setHasSearchedRepos] = useState(false);
  const [installingRepo, setInstallingRepo] = useState<string | null>(null);
  const [installNotice, setInstallNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [installedSkills, setInstalledSkills] = useState<InstalledSkill[]>([]);
  const [archiveGroups, setArchiveGroups] = useState<ArchivedSkillGroup[]>([]);
  const [restoringKey, setRestoringKey] = useState<string | null>(null);
  const [archiveNotice, setArchiveNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [skillDomain, setSkillDomain] = useState<string>('all');
  const [expandedSkillIds, setExpandedSkillIds] = useState<Record<string, boolean>>({});
  const [envDrawerOpen, setEnvDrawerOpen] = useState(false);
  const [inspectedSkillId, setInspectedSkillId] = useState<string | null>(null);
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
    systemFfmpeg?: string;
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
        const res = (await window.api.refreshSkills()) as any;
        if (res.ok && Array.isArray(res.value)) {
          setInstalledSkills(
            res.value.map((s: any) => ({
              id: s.name || s.id || 'skill',
              dirName: s.dirName || s.name || s.id || 'skill',
              name: s.name || 'Skill',
              description: s.description || '',
              version: s.version || '1.0.0',
              enabled: s.enabled !== false,
              trusted: s.trusted !== false,
            }))
          );
          if (Array.isArray(res.archive)) {
            setArchiveGroups(res.archive);
          }
        }
      }
    } catch (e) {
      console.error('Failed to refresh skills:', e);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const map: Record<string, boolean> = {};
    for (const id of (settings as any)?.disabledTools || []) {
      map[id] = true;
    }
    setDisabledTools(map);
    setAllowScripts(Boolean((settings as any)?.allowSkillScripts ?? true));
  }, [settings]);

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

  const handleRestoreArchived = async (target: string, group?: string) => {
    if (typeof window?.api?.installSkill === 'undefined') return;
    const key = group ? `${group}:${target}` : target;
    setRestoringKey(key);
    setArchiveNotice(null);
    try {
      const res = (await window.api.installSkill({
        repo: target,
        skillPath: group,
        restoreArchive: true,
      } as any)) as { ok: boolean; restored?: string[]; error?: string };
      if (res?.ok) {
        const count = res.restored?.length ?? 1;
        setArchiveNotice({
          ok: true,
          text: isAr ? `تمت استعادة ${count} مهارة بنجاح` : `Restored ${count} skill(s) cleanly`,
        });
        await handleRefreshSkills();
      } else {
        setArchiveNotice({
          ok: false,
          text: res?.error || (isAr ? 'تعذر استعادة المهارة' : 'Failed to restore'),
        });
      }
    } catch (e) {
      setArchiveNotice({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setRestoringKey(null);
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
    const disabledSet = new Set<string>((settings as any)?.disabledSkills || []);
    const target = installedSkills.find((s) => s.id === skillId);
    const nextEnabled = target ? !target.enabled : false;
    if (nextEnabled) {
      disabledSet.delete(skillId);
    } else {
      disabledSet.add(skillId);
    }
    setInstalledSkills((prev) =>
      prev.map((s) => (s.id === skillId ? { ...s, enabled: nextEnabled } : s))
    );
    void updateSettings({ disabledSkills: Array.from(disabledSet) });
  };

  const classifySkillDomain = (skill: InstalledSkill): string => {
    const n = String(skill.name || '').toLowerCase();
    const d = String(skill.description || '').toLowerCase();
    if (/^(brainstorming|writing-plans|systematic-debugging|test-driven-development|verification-before-completion|ponytail|grill-me|graphify|executing-plans|subagent-driven-development|using-git-worktrees|requesting-code-review|receiving-code-review|dispatching-parallel-agents|finishing-a-development-branch|diagnosing-superpowers|using-superpowers|writing-skills|qa-review)$/.test(n)) {
      return 'workflow';
    }
    if (/ffmpeg|video|reel|clip|motion|whiteboard|kdenlive|shotcut|audacity|obs|videocaptioner|openscreen|animation|vfx/.test(`${n} ${d}`)) {
      return 'video';
    }
    if (/blender|3d|shader|rigging|sculpt|material|lighting|rendering|camera|geometry|retopology|uv-workflow|meshy/.test(`${n} ${d}`)) {
      return '3d';
    }
    if (/impeccable|ui|ux|design|mobile|brand|banner|slides|cover|poster|gimp|krita|inkscape|style/.test(`${n} ${d}`)) {
      return 'design';
    }
    if (/last30days|research|doc-coauthoring|writing|ig-|mk-|seo|campaign|copy|libreoffice|obsidian|notebooklm/.test(`${n} ${d}`)) {
      return 'research';
    }
    if (n.startsWith('cli-anything-')) {
      return 'automation';
    }
    return 'other';
  };

  const domainTabs = [
    { id: 'all', ar: 'الكل', en: 'All' },
    { id: 'workflow', ar: 'التخطيط والجودة', en: 'Workflow' },
    { id: 'design', ar: 'التصميم والواجهة', en: 'UI & Design' },
    { id: 'video', ar: 'الفيديو والمونتاج', en: 'Video' },
    { id: '3d', ar: '3D و Blender', en: '3D & Blender' },
    { id: 'research', ar: 'البحث والتسويق', en: 'Research & Marketing' },
    { id: 'automation', ar: 'أتمتة البرامج', en: 'CLI Apps' },
    { id: 'other', ar: 'متخصصة', en: 'Other' },
  ];

  const domainCounts = installedSkills.reduce<Record<string, number>>((acc, sk) => {
    const dom = classifySkillDomain(sk);
    acc[dom] = (acc[dom] || 0) + 1;
    acc.all = (acc.all || 0) + 1;
    return acc;
  }, { all: 0 });

  const filteredSkills = installedSkills.filter(skill => {
    const matchesSearch =
      skill.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      skill.description?.toLowerCase().includes(searchQuery.toLowerCase());
    if (!matchesSearch) return false;
    return skillDomain === 'all' || classifySkillDomain(skill) === skillDomain;
  });

  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
      {/* Library Sub-navigation */}
      <div className="tabs">
        {(
          [
            { id: 'skills', ar: 'المهارات', en: 'Skills' },
            {
              id: 'archive',
              ar: `الأرشيف (${archiveGroups.reduce((n, g) => n + g.skills.length, 0)})`,
              en: `Archive (${archiveGroups.reduce((n, g) => n + g.skills.length, 0)})`,
            },
            { id: 'explore', ar: 'المستكشف', en: 'Explore' },
            { id: 'tools', ar: 'الأدوات', en: 'Tools' },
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

          {/* V2 Compact 1-Line Runtime & Folder Strip (Skills appear first!) */}
          {(() => {
            const rt = describeRuntimeStatus(runtime, isAr);
            return (
              <div className="v2-env-strip">
                <div className="row wrap" style={{ gap: 6 }}>
                  <strong style={{ fontSize: 12 }}>{isAr ? 'مجلد مصدر المهارات' : 'Skills Source Folder'}:</strong>
                  <span className={rt.node.available ? 'badge ok' : 'badge warn'}>Node.js {rt.node.available ? '✓' : '!'}</span>
                  <span className="badge ok">Chrome ✓</span>
                  <span className={(runtime.ffmpeg || runtime.systemFfmpeg) ? 'badge ok' : 'badge warn'}>
                    FFmpeg {(runtime.ffmpeg || runtime.systemFfmpeg) ? '✓' : '!'}
                  </span>
                  <span className={rt.python.available ? 'badge ok' : 'badge warn'}>Python {rt.python.available ? '✓' : '!'}</span>
                </div>
                <div className="row wrap" style={{ gap: 6 }}>
                  <button type="button" className="btn ghost sm" onClick={handleRefreshSkills} disabled={refreshing}>
                    <RefreshCw size={13} className={refreshing ? 'spin' : ''} />
                    <span>{t('refresh')}</span>
                  </button>
                  <button type="button" className="btn ghost sm" onClick={() => setEnvDrawerOpen((v) => !v)}>
                    <FolderOpen size={13} />
                    <span>{envDrawerOpen ? (isAr ? 'إخفاء إعدادات المجلد ▴' : 'Hide Folder & Env ▴') : (isAr ? 'إعدادات المجلد والبيئة ▾' : 'Folder & Env ▾')}</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {envDrawerOpen && (
          <>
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
                        insetInlineEnd: 3,
                        transform: allowScripts ? 'translateX(0px)' : 'translateX(20px)',
                        width: 18,
                        height: 18,
                        borderRadius: '50%',
                        background: allowScripts ? 'var(--on-primary)' : 'var(--surface)',
                        transition: 'transform 160ms var(--ease)',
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
                    badge: runtime.ffmpeg || runtime.systemFfmpeg || (isAr ? 'غير متاح' : 'Not found'),
                    ok: Boolean(runtime.ffmpeg || runtime.systemFfmpeg),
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
          </>
          )}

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

          {/* Domain Category Filter */}
          <div className="chips" role="group" aria-label={isAr ? 'تصنيف المهارات' : 'Skill Categories'} style={{ gap: 6 }}>
            {domainTabs.map((tab) => {
              const count = domainCounts[tab.id] || 0;
              if (tab.id !== 'all' && count === 0) return null;
              const active = skillDomain === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`chip ${active ? 'active' : ''}`}
                  aria-pressed={active}
                  onClick={() => setSkillDomain(tab.id)}
                  style={{ height: 30, fontSize: 12, paddingInline: 10, whiteSpace: 'nowrap' }}
                >
                  <span>{isAr ? tab.ar : tab.en}</span>
                  <span className="muted ltr" style={{ fontSize: 11, fontVariantNumeric: 'tabular-nums' }}>
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Installed Skills Grid */}
          <div className="section-title">
            <span>{t('installed')} ({filteredSkills.length})</span>
            <span className="line" />
          </div>

          {filteredSkills.length === 0 ? (
            <div className="card empty" style={{ maxWidth: 560, margin: '12px auto', width: '100%' }}>
              <div className="icon">
                <Wrench size={22} />
              </div>
              <h3>{isAr ? 'لا توجد مهارات مؤرشفة' : 'No archived skills'}</h3>
              <p className="muted">
                {isAr ? 'أي مهارة تنقلها إلى مجلد _archive ستظهر هنا للاستعادة.' : 'Skills moved under _archive appear here for restore.'}
              </p>
              <button type="button" className="btn ghost sm" onClick={() => setActiveTab('skills')}>
                <span>{isAr ? 'العودة إلى المهارات المثبتة' : 'Back to installed skills'}</span>
              </button>
            </div>
          ) : (() => {
            const inspectedSkill = inspectedSkillId ? (filteredSkills.find((s) => s.id === inspectedSkillId) || null) : null;
            return (
            <div className="v2-split-inspector">
            <div
              className="grid cols"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))',
                gap: 12,
                minWidth: 0,
              }}
            >
              {filteredSkills.map(skill => {
                const isExpanded = Boolean(expandedSkillIds[skill.id]);
                const isUntrusted = skill.trusted === false;
                return (
                <div
                  key={skill.id}
                  className={`card repo-card ${inspectedSkill?.id === skill.id ? 'v2-selected' : ''}`}
                  style={{ cursor: 'pointer', minWidth: 0, overflowWrap: 'anywhere', display: 'grid', gap: 9, padding: '11px 13px' }}
                  onClick={() => setInspectedSkillId(skill.id)}
                >
                  <div className="row between wrap" style={{ gap: 8, minWidth: 0 }}>
                    <strong className="ltr" style={{ minWidth: 0, overflowWrap: 'anywhere', flex: '1 1 140px' }}>
                      {skill.name}
                    </strong>
                    <div className="row wrap" style={{ gap: '6px', minWidth: 0, maxWidth: '100%' }}>
                      {isUntrusted ? (
                        <>
                          <span className="badge warn" style={{ whiteSpace: 'normal', lineHeight: 1.3 }}>
                            {isAr ? 'غير موثوق - راجعها قبل الاستخدام' : 'untrusted - review it before use'}
                          </span>
                          <button
                            type="button"
                            className="btn sm warn"
                            style={{ whiteSpace: 'normal' }}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenTrustDialog(skill.dirName || skill.id);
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
                      <button
                        type="button"
                        className="btn icon sm ghost"
                        aria-label={isAr ? `حذف ${skill.name}` : `Remove ${skill.name}`}
                        title={isAr ? 'حذف المهارة' : 'Remove skill'}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveSkill(skill.dirName || skill.id);
                        }}
                      >
                        <Trash2 size={14} />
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

            {inspectedSkill ? (
              <aside className="v2-inspector-card" aria-label={isAr ? 'معاينة المهارة' : 'Skill Inspector'}>
                <div className="row between">
                  <strong className="ltr" style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{inspectedSkill.name}</strong>
                  <span className={`badge ${inspectedSkill.trusted === false ? 'warn' : inspectedSkill.enabled ? 'ok' : 'warn'}`}>
                    {inspectedSkill.trusted === false
                      ? (isAr ? 'غير موثوق' : 'Untrusted')
                      : inspectedSkill.enabled ? t('enabled') : t('disabled')}
                  </span>
                </div>
                <p className="small" dir="auto" style={{ margin: 0, lineHeight: 1.6, color: 'var(--text-2)' }}>
                  {inspectedSkill.description || t('no_skills')}
                </p>
                <div className="card" style={{ padding: '8px 10px', display: 'grid', gap: 4 }}>
                  <span className="small muted">{isAr ? 'الإصدار والمصدر' : 'Version & Source'}</span>
                  <div className="row between small">
                    <span className="ltr">v{inspectedSkill.version || '1.0'}</span>
                    <span className="badge">{inspectedSkill.dirName || inspectedSkill.id}</span>
                  </div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <button type="button" className="btn primary sm grow" onClick={() => setSelectedSkill(inspectedSkill)}>
                    <span>{isAr ? 'عرض التعليمات الكاملة' : 'Inspect SKILL.md'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => handleToggleSkill(inspectedSkill.id)}
                  >
                    {inspectedSkill.enabled ? (isAr ? 'إيقاف' : 'Disable') : (isAr ? 'تفعيل' : 'Enable')}
                  </button>
                </div>
              </aside>
            ) : (
              <aside className="v2-inspector-card" aria-label={isAr ? 'ملخص المهارات' : 'Skills Overview'}>
                <div className="row between">
                  <strong style={{ fontSize: 13.5 }}>{isAr ? '🧩 ملخص المهارات' : '🧩 Skills Overview'}</strong>
                  <span className="badge ok">{filteredSkills.filter((s) => s.enabled).length} / {filteredSkills.length}</span>
                </div>
                <p className="small muted" style={{ margin: 0, lineHeight: 1.6 }}>
                  {isAr
                    ? 'اضغط على أي مهارة من القائمة لمعاينة وصفها وإصدارها والتحكم في تفعيلها أو فتح تعليماتها الكاملة.'
                    : 'Click any skill card to inspect its description, status, and full SKILL.md instructions here.'}
                </p>
                <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div className="v2-stat-card">
                    <span className="k">{isAr ? 'مفعّلة' : 'Active'}</span>
                    <span className="v" style={{ color: 'var(--ok)' }}>{filteredSkills.filter((s) => s.enabled).length}</span>
                  </div>
                  <div className="v2-stat-card">
                    <span className="k">{isAr ? 'تحتاج مراجعة' : 'Review'}</span>
                    <span className="v">{filteredSkills.filter((s) => s.trusted === false).length}</span>
                  </div>
                </div>
              </aside>
            )}
            </div>
            );
          })()}
        </>
      )}

      {activeTab === 'archive' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div className="page-head">
            <div>
              <h1>{isAr ? 'أرشيف المهارات' : 'Skills Archive'}</h1>
              <p className="subtitle">
                {isAr
                  ? 'المهارات المؤرشفة معزولة عن التفعيل التلقائي ولا تستهلك من السياق. يمكنك استعادة أي مجموعة أو مهارة بنقرة واحدة.'
                  : 'Archived skills stay isolated from active runs and can be restored anytime with 1 click.'}
              </p>
            </div>
            <button type="button" className="btn ghost sm" onClick={handleRefreshSkills} disabled={refreshing}>
              <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
              <span>{t('refresh')}</span>
            </button>
          </div>

          {archiveNotice && (
            <div className={`notice ${archiveNotice.ok ? 'ok' : 'bad'}`}>
              <span>{archiveNotice.text}</span>
            </div>
          )}

          {archiveGroups.length === 0 ? (
            <div className="card empty" style={{ maxWidth: 560, margin: '12px auto', width: '100%' }}>
              <div className="icon">
                <Wrench size={22} />
              </div>
              <h3>{isAr ? 'لا توجد مهارات مؤرشفة' : 'No archived skills'}</h3>
              <p className="muted">
                {isAr ? 'أي مهارة تنقلها إلى مجلد _archive ستظهر هنا للاستعادة.' : 'Skills moved under _archive appear here for restore.'}
              </p>
              <button type="button" className="btn ghost sm" onClick={() => setActiveTab('skills')}>
                <span>{isAr ? 'العودة إلى المهارات المثبتة' : 'Back to installed skills'}</span>
              </button>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 14 }}>
              {archiveGroups.map((group) => {
                const groupKey = `__group__:${group.group}`;
                const groupBusy = restoringKey === groupKey;
                return (
                  <div key={group.group} className="card pad-lg" style={{ display: 'grid', gap: 12 }}>
                    <div className="row between wrap" style={{ gap: 10 }}>
                      <div className="row" style={{ gap: 8 }}>
                        <strong className="ltr">{group.group}</strong>
                        <span className="badge" style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {group.skills.length}
                        </span>
                      </div>
                      {group.group !== 'ungrouped' && (
                        <button
                          type="button"
                          className="btn sm primary"
                          disabled={groupBusy || Boolean(restoringKey)}
                          onClick={() => handleRestoreArchived(group.group, '__group__')}
                        >
                          <RotateCcw size={13} />
                          <span>{groupBusy ? (isAr ? 'جاري الاستعادة...' : 'Restoring...') : isAr ? 'استعادة المجموعة' : 'Restore Group'}</span>
                        </button>
                      )}
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 240px), 1fr))',
                        gap: 10,
                      }}
                    >
                      {group.skills.map((sk) => {
                        const itemKey = `${group.group}:${sk.dirName}`;
                        return (
                          <div
                            key={itemKey}
                            className="card"
                            style={{ padding: 10, display: 'grid', gap: 6, minWidth: 0, background: 'var(--surface-2)' }}
                          >
                            <div className="row between" style={{ gap: 8, minWidth: 0 }}>
                              <strong className="ltr small" style={{ overflowWrap: 'anywhere', minWidth: 0 }}>
                                {sk.name}
                              </strong>
                              <button
                                type="button"
                                className="btn ghost sm"
                                disabled={Boolean(restoringKey)}
                                onClick={() => handleRestoreArchived(sk.dirName, group.group)}
                                style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                              >
                                <RotateCcw size={12} />
                                <span>{isAr ? 'استعادة' : 'Restore'}</span>
                              </button>
                            </div>
                            {sk.description && (
                              <p
                                className="small muted"
                                dir="auto"
                                style={{
                                  margin: 0,
                                  overflowWrap: 'anywhere',
                                  display: '-webkit-box',
                                  WebkitLineClamp: 2,
                                  WebkitBoxOrient: 'vertical',
                                  overflow: 'hidden',
                                }}
                              >
                                {sk.description}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'explore' && (
        <div style={{ display: 'grid', gap: 14 }}>
          <div className="page-head">
            <div>
              <h1>{isAr ? 'مستكشف الريبوهات' : 'Repo Explorer'}</h1>
              <p className="subtitle">
                {isAr
                  ? 'ابحث في مستودعات GitHub المفتوحة أو الصق owner/repo مباشرة، وافحص الملفات قبل التثبيت.'
                  : 'Search open GitHub skill repos or paste owner/repo directly, and inspect files before installing.'}
              </p>
            </div>
          </div>

          <div className="explore-bar" style={{ gap: 8 }}>
            <div className="search-field grow">
              <Search size={16} />
              <input
                type="text"
                className="input"
                placeholder={isAr ? 'ابحث (فيديو، SEO، تصميم) أو الصق owner/repo...' : 'Search (video, SEO, design) or paste owner/repo...'}
                value={repoQuery}
                onChange={(e) => setRepoQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleSearchRepos(); }}
              />
            </div>
            <select
              className="select"
              style={{ width: 160 }}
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
            <select
              className="select"
              style={{ width: 145 }}
              value={repoSort}
              onChange={(e) => setRepoSort(e.target.value as 'stars' | 'name')}
            >
              <option value="stars">{isAr ? '★ الأكثر نجوماً' : '★ Most stars'}</option>
              <option value="name">{isAr ? 'أبجدياً (A-Z)' : 'Name (A-Z)'}</option>
            </select>
            <button
              type="button"
              className={`btn ${skillsOnly ? 'primary' : 'ghost'}`}
              onClick={() => setSkillsOnly((v) => !v)}
            >
              <span>{isAr ? 'مهارات فقط' : 'Skills only'}</span>
            </button>
            <button className="btn primary" onClick={() => handleSearchRepos()} disabled={searchingRepos}>
              <Search size={15} />
              <span>{t('search')}</span>
            </button>
            {(() => {
              const cleaned = repoQuery.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
              const isDirectRepo = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleaned);
              if (!isDirectRepo) return null;
              return (
                <button
                  type="button"
                  className="btn ghost"
                  disabled={installingRepo === cleaned}
                  onClick={() => handleInstallSkill(cleaned)}
                >
                  <Download size={14} />
                  <span>{isAr ? `تثبيت ${cleaned}` : `Install ${cleaned}`}</span>
                </button>
              );
            })()}
          </div>

          <div className="row wrap" style={{ gap: 6 }}>
            {['skills', 'agent', 'video', 'seo', 'design', 'automation', 'mcp'].map((tag) => (
              <button
                key={tag}
                type="button"
                className={`chip ${repoQuery.toLowerCase() === tag ? 'active' : ''}`}
                onClick={() => {
                  setRepoQuery(tag);
                  handleSearchRepos(tag);
                }}
              >
                {tag}
              </button>
            ))}
          </div>

          {installNotice && (
            <div className={`notice ${installNotice.ok ? 'ok' : 'bad'}`}>
              <span>{installNotice.text}</span>
            </div>
          )}

          {(() => {
            const baseList = skillsOnly
              ? repoResults.filter((r: any) =>
                  `${r.category || ''} ${r.line || ''} ${(r.topics || []).join(' ')}`
                    .toLowerCase()
                    .includes('skill')
                )
              : repoResults;
            const visibleRepos = [...baseList].sort((a: any, b: any) =>
              repoSort === 'stars'
                ? Number(b.stars || 0) - Number(a.stars || 0)
                : String(a.repo || '').localeCompare(String(b.repo || ''))
            );

            const inspectOne = async (repoName: string) => {
              const res = await window.api?.inspectRepo?.({ repo: repoName });
              if (res?.ok && res.value) {
                const val = res.value as any;
                const files = Array.isArray(val.files) ? val.files : [];
                const totalSize = files.reduce((acc: number, f: any) => acc + (Number(f.size) || 0), 0);
                setInspectedRepo({ repo: repoName, files, totalSize, skillPreview: val.skillPreview });
              }
            };

            if (visibleRepos.length > 0) {
              return (
                <>
                  <div className="small muted">
                    {isAr ? `${visibleRepos.length} نتيجة` : `${visibleRepos.length} results`}
                  </div>
                  <div className="v2-split-inspector">
                    <div className="v2-repo-grid">
                      {visibleRepos.map((r: any) => {
                        const parts = String(r.repo || '').split('/');
                        const owner = parts.length > 1 ? parts[0] : '';
                        const name = parts.length > 1 ? parts.slice(1).join('/') : String(r.repo || '');
                        const starsNum = Number(r.stars || 0);
                        const starsFmt = starsNum >= 1000 ? `${(starsNum / 1000).toFixed(1)}k` : String(starsNum);
                        const isSel = inspectedRepo?.repo === r.repo;
                        return (
                          <div
                            key={r.repo}
                            className={`card repo-card ${isSel ? 'v2-selected' : ''}`}
                            style={{ display: 'grid', gap: 10, alignContent: 'space-between', cursor: 'pointer', minWidth: 0 }}
                            onClick={() => inspectOne(r.repo)}
                          >
                            <div style={{ display: 'grid', gap: 8 }}>
                              <div className="row between" style={{ gap: 8, alignItems: 'flex-start' }}>
                                <span
                                  className="badge"
                                  style={{
                                    color: '#fbbf24',
                                    borderColor: 'rgba(245, 158, 11, 0.35)',
                                    background: 'rgba(245, 158, 11, 0.1)',
                                    fontVariantNumeric: 'tabular-nums',
                                    flexShrink: 0,
                                  }}
                                  title={`${starsNum.toLocaleString()} stars`}
                                >
                                  ★ {starsFmt}
                                </span>
                                <div className="ltr" style={{ textAlign: 'left', minWidth: 0 }}>
                                  {owner && <div className="small muted" style={{ fontSize: 11 }}>{owner}/</div>}
                                  <strong style={{ fontSize: 13.5, overflowWrap: 'anywhere' }}>{name}</strong>
                                </div>
                              </div>
                              {(r.line || r.description) && (
                                <p
                                  className="small muted ltr"
                                  style={{
                                    margin: 0,
                                    textAlign: 'left',
                                    display: '-webkit-box',
                                    WebkitLineClamp: 2,
                                    WebkitBoxOrient: 'vertical',
                                    overflow: 'hidden',
                                  }}
                                >
                                  {r.line || r.description}
                                </p>
                              )}
                            </div>

                            <div className="row between wrap" style={{ gap: 6, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                              <div className="row wrap small muted" style={{ gap: 6 }}>
                                {r.language && <span>{r.language}</span>}
                                {r.lastCommit && <span>· {String(r.lastCommit).slice(0, 10)}</span>}
                              </div>
                              <div className="row" style={{ gap: 6 }} onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  className="btn sm ghost"
                                  onClick={() => window.api?.openExternal?.(r.url || `https://github.com/${r.repo}`)}
                                  title="GitHub"
                                >
                                  <ExternalLink size={12} />
                                </button>
                                <button
                                  type="button"
                                  className="btn sm ghost"
                                  onClick={() => inspectOne(r.repo)}
                                >
                                  <span>{isAr ? 'فحص' : 'Inspect'}</span>
                                </button>
                                <button
                                  type="button"
                                  className="btn sm primary"
                                  disabled={installingRepo === r.repo}
                                  onClick={() => handleInstallSkill(r.repo)}
                                >
                                  <Download size={12} />
                                  <span>
                                    {installingRepo === r.repo
                                      ? isAr ? 'تثبيت...' : '...'
                                      : isAr ? 'تثبيت' : 'Install'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="v2-inspector-card">
                      {inspectedRepo ? (
                        <>
                          <div className="row between" style={{ gap: 8 }}>
                            <strong className="ltr" style={{ fontSize: 13.5, overflowWrap: 'anywhere' }}>{inspectedRepo.repo}</strong>
                            <span className="badge" style={{ flexShrink: 0 }}>
                              {inspectedRepo.files.length} {isAr ? 'ملف' : 'files'}
                            </span>
                          </div>
                          <div className="small muted ltr" style={{ textAlign: 'left' }}>
                            {(inspectedRepo.totalSize || 0).toLocaleString()} bytes
                          </div>
                          {(() => {
                            const matchedCard = repoResults.find((x: any) => x.repo === inspectedRepo.repo);
                            const hay = `${inspectedRepo.repo} ${matchedCard?.line || matchedCard?.description || ''} ${(matchedCard?.topics || []).join(' ')}`.toLowerCase();
                            const repoShort = (inspectedRepo.repo.split('/').pop() || '').toLowerCase();
                            const words = new Set(hay.split(/[^a-z0-9.-]+/).filter(Boolean));
                            const hasWord = (w: string) => words.has(w) || hay.includes(' ' + w + ' ');
                            const domainHints: Array<[string[], string[]]> = [
                              [['ui-ux', 'frontend', 'tailwind', 'css', 'design-system', 'art-direction', 'shadcn'], ['impeccable', 'ui-ux']],
                              [['ffmpeg', 'video-editing', 'motion-graphics', 'remotion', 'reels'], ['ffmpeg', 'goharyai']],
                              [['coauthoring', 'prd', 'technical-writing', 'documentation'], ['doc-coauthoring']],
                              [['gatekeeper', 'skill-audit', 'verification-before-completion'], ['verification', 'gatekeeper', 'user-lens-critic']],
                              [['memory-curator', 'shared-brain', 'experience.md'], ['memory-curator']],
                            ];
                            const hits = installedSkills.filter((sk) => {
                              const skName = String(sk.name || sk.id || '').toLowerCase();
                              if (!skName) return false;
                              if (repoShort.length >= 4 && (skName === repoShort || skName.includes(repoShort) || repoShort.includes(skName))) return true;
                              for (const [repoKeys, skKeys] of domainHints) {
                                const repoHit = repoKeys.some((k) => hasWord(k));
                                const skHit = skKeys.some((k) => skName.includes(k));
                                if (repoHit && skHit) return true;
                              }
                              return false;
                            });
                            if (hits.length > 0) {
                              const names = hits.map((h) => h.name || h.id).slice(0, 3).join('، ');
                              return (
                                <div className="badge warn" style={{ whiteSpace: 'normal', lineHeight: 1.45, padding: '6px 9px' }}>
                                  {isAr
                                    ? `⚠️ تداخل محتمل مع: ${names} — راجع «مطلع القطط الفطسانة» قبل التثبيت`
                                    : `⚠️ Possible overlap with: ${names} — review before installing`}
                                </div>
                              );
                            }
                            return (
                              <div
                                className="badge"
                                style={{
                                  color: '#4ade80',
                                  borderColor: 'rgba(34, 197, 94, 0.32)',
                                  background: 'rgba(34, 197, 94, 0.1)',
                                  whiteSpace: 'normal',
                                  lineHeight: 1.45,
                                  padding: '6px 9px',
                                }}
                              >
                                {isAr ? '✅ لا يوجد تعارض واضح مع مهاراتك المثبتة' : '✅ No obvious conflict with installed skills'}
                              </div>
                            );
                          })()}
                          {inspectedRepo.skillPreview && (
                            <pre
                              dir="auto"
                              style={{
                                margin: 0,
                                padding: 10,
                                borderRadius: 8,
                                background: 'var(--bg-2, rgba(0,0,0,0.28))',
                                maxHeight: 200,
                                overflow: 'auto',
                                whiteSpace: 'pre-wrap',
                                fontSize: 11.5,
                              }}
                            >
                              {inspectedRepo.skillPreview}
                            </pre>
                          )}
                          <ul className="small ltr" style={{ margin: 0, paddingInlineStart: 18, maxHeight: 160, overflow: 'auto', textAlign: 'left' }}>
                            {inspectedRepo.files.slice(0, 30).map((f) => (
                              <li key={f.path}>
                                {f.path} {typeof f.size === 'number' ? `(${f.size} B)` : ''}
                              </li>
                            ))}
                          </ul>
                          <div className="row" style={{ gap: 8 }}>
                            <button
                              type="button"
                              className="btn primary sm"
                              style={{ flex: 1, justifyContent: 'center' }}
                              disabled={installingRepo === inspectedRepo.repo}
                              onClick={() => handleInstallSkill(inspectedRepo.repo)}
                            >
                              <Download size={13} />
                              <span>{isAr ? 'تثبيت في مكتبتك' : 'Install to library'}</span>
                            </button>
                            <button
                              type="button"
                              className="btn ghost sm"
                              onClick={() => window.api?.openExternal?.(`https://github.com/${inspectedRepo.repo}`)}
                            >
                              <span>GitHub</span>
                              <ExternalLink size={12} />
                            </button>
                          </div>
                        </>
                      ) : (
                        <div style={{ display: 'grid', gap: 6, textAlign: 'center', padding: '18px 8px' }}>
                          <strong style={{ fontSize: 13.5 }}>{isAr ? 'معاينة الريبو الفورية' : 'Instant Repo Inspector'}</strong>
                          <span className="small muted">
                            {isAr
                              ? 'اضغط على أي كارت ريبو أو زر «فحص» لعرض ملفاته ومعاينة SKILL.md هنا مباشرة قبل التثبيت.'
                              : 'Click any repo card or Inspect to preview its files and SKILL.md here before installing.'}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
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
        <div style={{ display: 'grid', gap: 16 }}>
          <div className="page-head">
            <div>
              <h1>{isAr ? 'الأدوات' : 'Tools'}</h1>
              <p className="subtitle">
                {isAr
                  ? 'الإضافات المدمجة التي يستخدمها الوكلاء أثناء العمل. عطّل ما لا تريده، ويمكن تعديل مسارات المجلدات من الإعدادات.'
                  : 'Built-in tools agents use during runs. Disable what you do not need; folder paths live in Settings.'}
              </p>
            </div>
          </div>

          <div style={{ display: 'grid', gap: 10 }}>
            <div className="section-title">
              <span>{isAr ? 'الأمان والملفات' : 'Security & Files'}</span>
              <span className="line" />
            </div>
            <div className="v2-tools-grid">
              <div className="card pad-lg row between" style={{ gap: 14, alignItems: 'flex-start' }}>
                <div>
                  <strong>{isAr ? 'الموافقة التلقائية على كتابة الملفات' : 'Auto-approve file writes'}</strong>
                  <div className="small muted" style={{ marginTop: 4 }}>
                    {isAr ? 'عند التفعيل يكتب الوكلاء داخل مساحة العمل دون سؤالك في كل مرة.' : 'When enabled, agents write inside workspace without asking.'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(settings?.autoApproveWrites)}
                  onClick={() => updateSettings({ autoApproveWrites: !settings?.autoApproveWrites })}
                  style={{
                    width: 44,
                    height: 24,
                    borderRadius: 999,
                    border: 'none',
                    cursor: 'pointer',
                    background: settings?.autoApproveWrites ? 'var(--primary)' : 'var(--surface-2)',
                    position: 'relative',
                    flexShrink: 0,
                  }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      top: 3,
                      insetInlineEnd: 3,
                      transform: settings?.autoApproveWrites ? 'translateX(0px)' : 'translateX(20px)',
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      background: settings?.autoApproveWrites ? 'var(--on-primary)' : 'var(--surface)',
                      transition: 'transform 160ms var(--ease)',
                    }}
                  />
                </button>
              </div>

              <div className="card pad-lg row between" style={{ gap: 14, alignItems: 'flex-start' }}>
                <div>
                  <strong>{isAr ? 'تشغيل المهارات الموثوقة تلقائياً (SHA-256)' : 'Auto-run SHA-256 verified skills'}</strong>
                  <div className="small muted" style={{ marginTop: 4 }}>
                    {isAr ? 'تشغيل سكربتات المهارات المدمجة الموقّعة مباشرة دون طلب تأكيد متكرر.' : 'Run scripts of manifest-verified built-in skills without repeated prompts.'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(settings?.autoApproveTrustedSkills)}
                  onClick={() => updateSettings({ autoApproveTrustedSkills: !settings?.autoApproveTrustedSkills })}
                  style={{
                    width: 44,
                    height: 24,
                    borderRadius: 999,
                    border: 'none',
                    cursor: 'pointer',
                    background: settings?.autoApproveTrustedSkills ? 'var(--primary)' : 'var(--surface-2)',
                    position: 'relative',
                    flexShrink: 0,
                  }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      top: 3,
                      insetInlineEnd: 3,
                      transform: settings?.autoApproveTrustedSkills ? 'translateX(0px)' : 'translateX(20px)',
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      background: settings?.autoApproveTrustedSkills ? 'var(--on-primary)' : 'var(--surface)',
                      transition: 'transform 160ms var(--ease)',
                    }}
                  />
                </button>
              </div>
            </div>
          </div>

          {TOOL_SECTIONS.map((sec) => (
            <div key={sec.groupEn} style={{ display: 'grid', gap: 10 }}>
              <div className="section-title">
                <span>{isAr ? sec.groupAr : sec.groupEn}</span>
                <span className="line" />
              </div>
              <div className="v2-tools-grid">
                {sec.items.map((item) => {
                  const enabled = !disabledTools[item.id];
                  return (
                    <div
                      key={item.id}
                      className="card pad-lg row between"
                      style={{ gap: 14, alignItems: 'flex-start' }}
                    >
                      <div>
                        <div className="row wrap" style={{ gap: 8 }}>
                          <strong>{isAr ? item.nameAr : item.nameEn}</strong>
                          {(item as any).requiresApproval && (
                            <span className="badge">{isAr ? 'يطلب الإذن' : 'Asks permission'}</span>
                          )}
                        </div>
                        <div className="small muted" style={{ marginTop: 4 }}>{isAr ? item.descAr : item.descEn}</div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        onClick={() => {
                          const next = { ...disabledTools, [item.id]: enabled };
                          setDisabledTools(next);
                          const list = Object.entries(next)
                            .filter(([, disabled]) => disabled)
                            .map(([k]) => k);
                          void updateSettings({ disabledTools: list });
                        }}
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
                            insetInlineEnd: 3,
                            transform: enabled ? 'translateX(0px)' : 'translateX(20px)',
                            width: 18,
                            height: 18,
                            borderRadius: '50%',
                            background: enabled ? 'var(--on-primary)' : 'var(--surface)',
                            transition: 'transform 160ms var(--ease)',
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
                onClick={() => handleRemoveSkill(selectedSkill.dirName || selectedSkill.id)}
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
