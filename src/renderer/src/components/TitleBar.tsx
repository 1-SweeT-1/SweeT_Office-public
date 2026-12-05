import React from 'react';
import { Sun, Moon, Globe, ChevronDown, PanelLeft, Sparkles } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useRunStore } from '../store/runStore';

interface TitleBarProps {
  navPinned?: boolean;
  onTogglePin?: () => void;
}

const TitleBar: React.FC<TitleBarProps> = ({ navPinned, onTogglePin }) => {
  const { activePage, theme, lang, toggleTheme, toggleLang, activeCompany, companies, switchCompany } = useAppStore();
  const { pendingApprovals } = useRunStore();

  const getCompanyName = (companyName: string | { ar?: string; en?: string } | undefined): string => {
    if (!companyName) return 'SweeT Office';
    if (typeof companyName === 'string') return companyName;
    return companyName[lang] || companyName.ar || companyName.en || 'SweeT Office';
  };

  const pageLabel: Record<string, { ar: string; en: string }> = {
    office: { ar: 'مكتبة العمل', en: 'Office' },
    runs: { ar: 'التنفيذات', en: 'Runs' },
    agents: { ar: 'الوكلاء', en: 'Agents' },
    models: { ar: 'النماذج', en: 'Models' },
    skills: { ar: 'المهارات', en: 'Skills' },
    browser: { ar: 'المتصفح', en: 'Browser' },
    settings: { ar: 'الإعدادات', en: 'Settings' },
  };

  return (
    <header className="titlebar">
      {onTogglePin && (
        <button
          className="btn ghost icon sm no-drag"
          onClick={onTogglePin}
          title={navPinned ? (lang === 'ar' ? 'طي القائمة' : 'Collapse') : (lang === 'ar' ? 'تثبيت القائمة' : 'Pin sidebar')}
        >
          <PanelLeft size={16} />
        </button>
      )}

      <div className="brand">
        <span className="brand-mark">
          <Sparkles size={13} />
        </span>
        <span>SweeT Office</span>
        <small>{pageLabel[activePage]?.[lang] || activePage}</small>
      </div>

      <div className="titlebar__title" style={{ display: 'none' }}>
        {pageLabel[activePage]?.[lang] || activePage}
      </div>

      <div className="company-switch no-drag" style={{ marginInlineStart: 'auto', display: 'flex', alignItems: 'center', gap: '8px' }}>
        {pendingApprovals.length > 0 && (
          <button
            type="button"
            className="btn warn sm no-drag"
            onClick={() => window.dispatchEvent(new CustomEvent('sweet:open-approval'))}
          >
            {lang === 'ar' ? `موافقات معلقة (${pendingApprovals.length})` : `Approvals (${pendingApprovals.length})`}
          </button>
        )}
        <button
          className="btn ghost sm company-current"
          onClick={() => {
            if (companies.length > 1 && activeCompany) {
              const idx = companies.findIndex((c) => c.id === activeCompany.id);
              const next = companies[(idx + 1) % companies.length];
              if (next) switchCompany(next.id);
            }
          }}
        >
          <span className="company-switcher__name">{getCompanyName(activeCompany?.name)}</span>
          <ChevronDown size={14} />
        </button>

        <button
          className="btn ghost icon sm theme-toggle no-drag"
          onClick={toggleTheme}
          title={theme === 'dark' ? (lang === 'ar' ? 'الوضع النهاري' : 'Light Mode') : (lang === 'ar' ? 'الوضع الليلي' : 'Dark Mode')}
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>

        <button
          className="btn ghost icon sm lang-toggle no-drag"
          onClick={toggleLang}
          title={lang === 'ar' ? 'English' : 'العربية'}
        >
          <Globe size={16} />
        </button>
      </div>
    </header>
  );
};

export default TitleBar;
