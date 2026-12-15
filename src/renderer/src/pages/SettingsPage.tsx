import React, { useState } from 'react';
import { Folder, FolderOpen, Save, Play, Trash2, RotateCcw } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { AppSettings } from '@shared/types';

const LEGACY_NOTICE_DISMISSED_KEY = 'sweet.legacyWorkspaceNoticeDismissed';

const SettingsPage: React.FC = () => {
  const { settings, updateSettings, activeCompany, switchCompany, companies, lang, schedules, removeSchedule, runScheduleNow, effectiveWorkspace, legacyWorkspaceNotice } = useAppStore();
  const isAr = lang === 'ar';
  const [noticeDismissed, setNoticeDismissed] = useState<boolean>(() => {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(LEGACY_NOTICE_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });

  const t = (key: string): string => {
    const translations: Record<string, { ar: string; en: string }> = {
      settings: { ar: 'الإعدادات', en: 'Settings' },
      settingsSub: { ar: 'تفضيلات الواجهة، مساحات العمل، الجداول الزمنية، ومعلومات التطبيق.', en: 'Interface preferences, workspace paths, schedules, and app information.' },
      workspace: { ar: 'مساحة العمل', en: 'Workspace' },
      workspace_dir: { ar: 'مجلد مساحة العمل', en: 'Workspace Directory' },
      workspace_dir_sub: { ar: 'المجلد الافتراضي لحفظ مخرجات المهام.', en: 'Default folder for task deliverables.' },
      skills_dir: { ar: 'مجلد المهارات', en: 'Skills Directory' },
      skills_dir_sub: { ar: 'مسار مخصص لقراءة المهارات المحلية.', en: 'Custom folder for loading local skills.' },
      critique_rounds: { ar: 'جولات النقد والتعديل', en: 'Critique and revision rounds' },
      critique_rounds_sub: { ar: 'عدد جولات المراجعة قبل التسليم النهائي.', en: 'Number of review rounds before final delivery.' },
      token_budget: { ar: 'سقف التوكنز للمهمة الواحدة', en: 'Token ceiling per task' },
      token_budget_sub: { ar: 'الحد الأقصى لاستهلاك التوكنز في المهمة.', en: 'Maximum token budget per run.' },
      scheduler_list: { ar: 'المهام المجدولة', en: 'Scheduled tasks' },
      language: { ar: 'اللغة', en: 'Language' },
      language_sub: { ar: 'لغة الواجهة واتجاهها.', en: 'Interface language and direction.' },
      theme: { ar: 'المظهر', en: 'Appearance' },
      theme_sub: { ar: 'السمة اللونية للواجهة.', en: 'Application color theme.' },
      dark: { ar: 'داكن', en: 'Dark' },
      light: { ar: 'فاتح', en: 'Light' },
      system: { ar: 'حسب النظام', en: 'System' },
      arabic: { ar: 'العربية', en: 'Arabic' },
      english: { ar: 'الإنجليزية', en: 'English' },
      auto_save_approvals: { ar: 'حفظ الموافقات تلقائيًا', en: 'Auto-save Approvals' },
      auto_save_sub: { ar: 'تذكر قرارات الموافقة على الأدوات تلقائيًا.', en: 'Automatically remember tool approval decisions.' },
      show_welcome: { ar: 'إظهار شاشة الترحيب', en: 'Show Welcome Screen' },
      show_welcome_sub: { ar: 'عرض شاشة الترحيب عند بدء التطبيق.', en: 'Display the welcome screen on startup.' },
      save_changes: { ar: 'حفظ التغييرات', en: 'Save Changes' },
      cancel: { ar: 'إلغاء', en: 'Cancel' },
      company: { ar: 'الشركة', en: 'Company' },
      select_company: { ar: 'الشركة النشطة', en: 'Active Company' },
      select_company_sub: { ar: 'اختر الشركة التي يعمل عليها الفريق.', en: 'Choose the active company profile.' },
      active: { ar: 'نشط', en: 'Active' },
      disabled: { ar: 'معلق', en: 'Disabled' },
      run_now: { ar: 'شغّلها الآن', en: 'Run now' },
      no_schedules: { ar: 'لا توجد جداول مُجدولة', en: 'No schedules configured' },
      about: { ar: 'حول التطبيق', en: 'About' },
      about_desc: {
        ar: 'مكتب عمل ذكي متعدد الوكلاء لتنفيذ المهام ومراجعتها وتسليمها.',
        en: 'Multi-agent workspace for planning, executing, reviewing, and delivering tasks.',
      },
      made_by: { ar: 'تطوير', en: 'Built by' },
    };
    return translations[key]?.[lang === 'ar' ? 'ar' : 'en'] || key;
  };

  const [localSettings, setLocalSettings] = useState<AppSettings>(settings);
  const [hasChanges, setHasChanges] = useState(false);
  const [activeTab, setActiveTab] = useState<'workspace' | 'general' | 'models' | 'schedules'>('workspace');

  const handleSettingChange = (key: keyof AppSettings, value: any) => {
    setLocalSettings(prev => ({ ...prev, [key]: value }));
    setHasChanges(true);
  };

  const handleSave = async () => {
    await updateSettings(localSettings);
    setHasChanges(false);
  };

  const handleCancel = () => {
    setLocalSettings(settings);
    setHasChanges(false);
  };

  const handleRemoveSchedule = async (id: string) => {
    await removeSchedule(id);
  };

  const handleRunScheduleNow = async (id: string) => {
    await runScheduleNow(id);
  };

  const localizeCompanyName = (name: unknown, fallback: string): string => {
    if (typeof name === 'string') return name;
    if (name && typeof name === 'object') {
      const obj = name as { ar?: string; en?: string };
      return lang === 'ar' ? (obj.ar || obj.en || fallback) : (obj.en || obj.ar || fallback);
    }
    return fallback;
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('settings')}</h1>
          <p>{t('settingsSub')}</p>
        </div>
        <div className="page-actions">
          {hasChanges && (
            <>
              <button className="btn ghost" onClick={handleCancel}>
                {t('cancel')}
              </button>
              <button className="btn primary" onClick={handleSave}>
                <Save size={16} />
                {t('save_changes')}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="v2-split-settings">
      <div className="tabs v2-settings-nav">
        {(
          [
            { id: 'workspace', ar: '📁 مساحة العمل والمهارات', en: '📁 Workspace & Skills' },
            { id: 'general', ar: '⚙️ عام والمظهر', en: '⚙️ General' },
            { id: 'models', ar: '🧠 النماذج والأداء', en: '🧠 Models & Performance' },
            { id: 'schedules', ar: '⏰ المهام المجدولة', en: '⏰ Schedules' },
          ] as const
        ).map(tab => (
          <button
            key={tab.id}
            type="button"
            className={`tab ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            <span>{isAr ? tab.ar : tab.en}</span>
          </button>
        ))}
      </div>

      <div className="grid v2-settings-panel" style={{ gap: 14, minWidth: 0 }}>

      {activeTab === 'general' && (
      <div className="card pad-lg">
        <h2 style={{ margin: '0 0 12px 0', fontSize: '16px', fontWeight: 650 }}>{isAr ? 'الإعدادات العامة' : 'General'}</h2>

        <div className="setting-row">
          <div className="text">
            <strong>{t('select_company')}</strong>
            <span>{t('select_company_sub')}</span>
          </div>
          <div className="control">
            <select
              className="select"
              value={activeCompany?.id || ''}
              onChange={(e) => {
                const companyId = e.target.value;
                if (companyId) switchCompany(companyId);
              }}
            >
              {companies.map(company => (
                <option key={company.id} value={company.id}>
                  {localizeCompanyName(company.name, company.id)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="setting-row">
          <div className="text">
            <strong>{t('language')}</strong>
            <span>{t('language_sub')}</span>
          </div>
          <div className="control">
            <select
              className="select"
              value={localSettings.language}
              onChange={(e) => handleSettingChange('language', e.target.value)}
            >
              <option value="ar">{t('arabic')}</option>
              <option value="en">{t('english')}</option>
            </select>
          </div>
        </div>

        <div className="setting-row">
          <div className="text">
            <strong>{t('theme')}</strong>
            <span>{t('theme_sub')}</span>
          </div>
          <div className="control">
            <select
              className="select"
              value={localSettings.theme}
              onChange={(e) => handleSettingChange('theme', e.target.value)}
            >
              <option value="dark">{t('dark')}</option>
              <option value="light">{t('light')}</option>
              <option value="system">{t('system')}</option>
            </select>
          </div>
        </div>

      </div>
      )}

      {activeTab === 'models' && (
      <div className="card pad-lg">
        <h2 style={{ margin: '0 0 12px 0', fontSize: '16px', fontWeight: 650 }}>{isAr ? 'النماذج والأداء' : 'Models & Performance'}</h2>
        <div className="setting-row">
          <div className="text">
            <strong>{t('critique_rounds')}</strong>
            <span>{t('critique_rounds_sub')}</span>
          </div>
          <div className="control">
            <input
              type="number"
              className="input num"
              min={0}
              max={5}
              value={localSettings.critiqueRounds ?? 1}
              onChange={(e) => {
                const parsed = parseInt(e.target.value, 10);
                handleSettingChange('critiqueRounds', Number.isNaN(parsed) ? 1 : Math.max(0, Math.min(5, parsed)));
              }}
            />
          </div>
        </div>

        <div className="setting-row">
          <div className="text">
            <strong>{t('token_budget')}</strong>
            <span>{t('token_budget_sub')}</span>
          </div>
          <div className="control">
            <input
              type="number"
              className="input num"
              min={1000}
              max={1000000}
              value={localSettings.maxRunTokens ?? localSettings.tokenBudget ?? 120000}
              onChange={(e) => handleSettingChange('maxRunTokens', parseInt(e.target.value, 10) || 120000)}
            />
          </div>
        </div>

        <div className="setting-row">
          <div className="text">
            <strong>{lang === 'ar' ? 'مهلة أول توكن (ثانية)' : 'First-token timeout (seconds)'}</strong>
            <span>{lang === 'ar' ? 'الافتراضي 90 ثانية (و300 ثانية للمزود المحلي أو auto/fusion).' : 'Default 90s (300s for local providers or auto/fusion).'}</span>
          </div>
          <div className="control">
            <input
              type="number"
              className="input num"
              min={10}
              max={600}
              value={(localSettings as any).firstTokenTimeoutSec || 90}
              onChange={(e) => handleSettingChange('firstTokenTimeoutSec' as any, parseInt(e.target.value) || 90)}
            />
          </div>
        </div>

        <div className="setting-row">
          <div className="text">
            <strong>{lang === 'ar' ? 'مهلة التوقف بين التوكنز (ثانية)' : 'Idle timeout between tokens (seconds)'}</strong>
            <span>{lang === 'ar' ? 'الافتراضي 120 ثانية قبل إلغاء البث المتوقف.' : 'Default 120s before aborting a stalled stream.'}</span>
          </div>
          <div className="control">
            <input
              type="number"
              className="input num"
              min={10}
              max={600}
              value={(localSettings as any).idleTimeoutSec || 120}
              onChange={(e) => handleSettingChange('idleTimeoutSec' as any, parseInt(e.target.value) || 120)}
            />
          </div>
        </div>

        <div className="setting-row">
          <div className="text">
            <strong>{lang === 'ar' ? 'سجلات التشخيص' : 'Diagnostic Logs'}</strong>
            <span>{lang === 'ar' ? 'فتح مجلد سجلات الأخطاء والتوقيت (userData\\logs).' : 'Open the local diagnostics logs folder (userData\\logs).'}</span>
          </div>
          <div className="control">
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => window.api?.openWorkspace?.('__logs__')}
            >
              <FolderOpen size={14} />
              <span>{lang === 'ar' ? 'فتح مجلد السجلات' : 'Open logs folder'}</span>
            </button>
          </div>
        </div>

        <div className="setting-row">
          <div className="text">
            <strong>{t('auto_save_approvals')}</strong>
            <span>{t('auto_save_sub')}</span>
          </div>
          <div className="control">
            <button
              type="button"
              className="switch"
              role="switch"
              aria-checked={localSettings.autoSaveApprovals}
              onClick={() => handleSettingChange('autoSaveApprovals', !localSettings.autoSaveApprovals)}
            />
          </div>
        </div>

        <div className="setting-row">
          <div className="text">
            <strong>{t('show_welcome')}</strong>
            <span>{t('show_welcome_sub')}</span>
          </div>
          <div className="control">
            <button
              type="button"
              className="switch"
              role="switch"
              aria-checked={localSettings.showWelcomeScreen}
              onClick={() => handleSettingChange('showWelcomeScreen', !localSettings.showWelcomeScreen)}
            />
          </div>
        </div>
      </div>
      )}

      {activeTab === 'workspace' && (
      <div className="v2-settings-full" style={{ display: 'grid', gap: 10 }}>
      <div className="section-title">
        <span>{t('workspace')}</span>
        <span className="line" />
      </div>

      <div className="card pad-lg">
        {legacyWorkspaceNotice && !noticeDismissed && (
          <div
            className="row between"
            style={{
              marginBottom: 'var(--space-3)',
              padding: 'var(--space-3)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border)',
              background: 'var(--surface-2, rgba(255,255,255,0.03))',
              gap: '12px',
            }}
          >
            <span className="small">
              {isAr
                ? 'تم عزل المخرجات الجديدة في مجلد فرعي مخصص (workspace) لحماية بيانات التطبيق. الملفات القديمة في مجلد البيانات بقيت كما هي دون نقل أو حذف.'
                : 'New task deliverables are now saved in a dedicated workspace subfolder to protect app data. Existing files in the old app data folder were left untouched.'}
            </span>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => {
                setNoticeDismissed(true);
                try {
                  localStorage.setItem(LEGACY_NOTICE_DISMISSED_KEY, '1');
                } catch {
                  // ignore
                }
              }}
            >
              {isAr ? 'إخفاء' : 'Dismiss'}
            </button>
          </div>
        )}
        <div className="setting-row">
          <div className="text">
            <strong>{t('workspace_dir')}</strong>
            <span>{t('workspace_dir_sub')}</span>
          </div>
          <div className="control v2-path-row">
            <input
              type="text"
              className="input ltr v2-path-input"
              value={localSettings.defaultWorkspace || ''}
              placeholder={effectiveWorkspace || ''}
              onChange={(e) => handleSettingChange('defaultWorkspace', e.target.value)}
              readOnly
            />
            <button
              className="btn icon ghost"
              onClick={async () => {
                const result = await window.api?.chooseWorkspace();
                if (result?.ok && result?.value) {
                  handleSettingChange('defaultWorkspace', result.value);
                }
              }}
              title={isAr ? 'اختيار مجلد' : 'Choose'}
            >
              <Folder size={16} />
            </button>
            <button
              className="btn icon ghost"
              onClick={() => window.api?.openWorkspace?.(activeCompany?.id || 'default')}
              title={isAr ? 'فتح مجلد العمل' : 'Open Workspace'}
            >
              <FolderOpen size={16} />
            </button>
          </div>
        </div>

        <div className="setting-row">
          <div className="text">
            <strong>{t('skills_dir')}</strong>
            <span>{t('skills_dir_sub')}</span>
          </div>
          <div className="control v2-path-row">
            <input
              type="text"
              className="input ltr v2-path-input"
              value={localSettings.skillsDir || ''}
              onChange={(e) => handleSettingChange('skillsDir', e.target.value)}
            />
            <button
              className="btn icon ghost"
              onClick={async () => {
                const result = await window.api?.chooseSkillsDir();
                if (result?.ok && result?.value) {
                  handleSettingChange('skillsDir', result.value);
                }
              }}
              title="Choose"
            >
              <Folder size={16} />
            </button>
            <button
              className="btn icon ghost"
              onClick={async () => {
                await window.api?.resetSkillsDir();
              }}
              title="Reset"
            >
              <RotateCcw size={16} />
            </button>
          </div>
        </div>
      </div>
      </div>
      )}

      {activeTab === 'schedules' && (
      <div className="v2-settings-full" style={{ display: 'grid', gap: 10 }}>
      <div className="section-title">
        <span>{t('scheduler_list')} ({schedules.length})</span>
        <span className="line" />
      </div>

      <div className="card pad-lg schedules">
        {schedules.length === 0 ? (
          <div className="empty">
            <p className="muted">{t('no_schedules')}</p>
          </div>
        ) : (
          <div className="sched-list">
            {schedules.map(schedule => (
              <div key={schedule.id} className="sched-row">
                <div className="sched-main">
                  <strong>{schedule.name}</strong>
                  <span className="small muted ltr">
                    {schedule.cron} • {schedule.active ? t('active') : t('disabled')}
                  </span>
                </div>
                <button
                  className="btn icon sm ghost"
                  onClick={() => handleRunScheduleNow(schedule.id)}
                  title={t('run_now')}
                >
                  <Play size={14} />
                </button>
                <button
                  className="btn icon sm danger"
                  onClick={() => handleRemoveSchedule(schedule.id)}
                  title="Delete"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      </div>
      )}
      </div>
      </div>
    </>
  );
};

export default SettingsPage;
