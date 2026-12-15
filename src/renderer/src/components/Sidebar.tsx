import React from 'react';
import {
  Home,
  PlayCircle,
  Users,
  Database,
  Wrench,
  Globe,
  Settings,
  Brain,
} from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useRunStore } from '../store/runStore';

const labels: Record<string, { ar: string; en: string }> = {
  office: { ar: 'مكتب العمل', en: 'Office' },
  runs: { ar: 'التنفيذات', en: 'Runs' },
  agents: { ar: 'الوكلاء', en: 'Agents' },
  models: { ar: 'النماذج', en: 'Models' },
  skills: { ar: 'المهارات', en: 'Skills' },
  browser: { ar: 'المتصفح', en: 'Browser' },
  settings: { ar: 'الإعدادات', en: 'Settings' },
};

const navItems = [
  { id: 'office' as const, icon: Home, label: 'office' },
  { id: 'runs' as const, icon: PlayCircle, label: 'runs' },
  { id: 'agents' as const, icon: Users, label: 'agents' },
  { id: 'models' as const, icon: Database, label: 'models' },
  { id: 'skills' as const, icon: Wrench, label: 'skills' },
  { id: 'settings' as const, icon: Settings, label: 'settings' },
];

const Sidebar: React.FC = () => {
  const { activePage, setActivePage, lang, providers, agents } = useAppStore();
  const { pendingApprovals } = useRunStore();
  const connectedCount = providers.filter((p) => p.isEnabled).length;

  return (
    <aside className="sidebar">
      <div className="sidebar-inner">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className="nav-item"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => setActivePage(item.id)}
              title={labels[item.label][lang]}
            >
              <span className="nav-icon">
                <Icon size={18} />
              </span>
              <span>{labels[item.label][lang]}</span>
              {item.id === 'office' && pendingApprovals.length > 0 && (
                <span className="badge warn" style={{ marginInlineStart: 'auto' }}>
                  {pendingApprovals.length}
                </span>
              )}
            </button>
          );
        })}

        <div className="sidebar-foot" style={{ display: 'grid', gap: 6 }}>
          <button
            type="button"
            className="btn ghost sm"
            onClick={() => setActivePage('office')}
            style={{ justifyContent: 'flex-start', gap: 8 }}
          >
            <Brain size={14} />
            <span>{lang === 'ar' ? 'المكتب 3D' : '3D Office'}</span>
          </button>
          <button
            type="button"
            className={`btn ghost sm ${activePage === 'browser' ? 'active' : ''}`}
            onClick={() => setActivePage('browser')}
            style={{ justifyContent: 'flex-start', gap: 8, opacity: 0.85 }}
            title={labels.browser[lang]}
          >
            <Globe size={14} />
            <span>{labels.browser[lang]}</span>
          </button>
          <div className="conn">
            <span
              className="dot"
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: connectedCount > 0 ? 'var(--success)' : 'var(--text-3)',
                display: 'inline-block',
              }}
            />
            <span>
              {lang === 'ar'
                ? `${connectedCount} مزوّد · ${agents.length} وكلاء`
                : `${connectedCount} providers · ${agents.length} agents`}
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
