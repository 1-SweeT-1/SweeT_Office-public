import { useEffect, useState } from 'react';
import TitleBar from './components/TitleBar';
import Sidebar from './components/Sidebar';
import ApprovalModal from './components/ApprovalModal';
import OfficePage from './pages/OfficePage';
import RunsPage from './pages/RunsPage';
import AgentsPage from './pages/AgentsPage';
import ModelsPage from './pages/ModelsPage';
import SkillsPage from './pages/SkillsPage';
import BrowserPage from './pages/BrowserPage';
import SettingsPage from './pages/SettingsPage';
import { useAppStore } from './store/appStore';
import { useRunStore } from './store/runStore';
import { ApprovalRequest } from '@shared/types';

function App() {
  const { activePage, theme, lang } = useAppStore();
  const { pendingApprovals, onApproval, onApprovalDismiss, onRunEvent } = useRunStore();
  const [selectedApproval, setSelectedApproval] = useState<ApprovalRequest | null>(null);
  const [navPinned, setNavPinned] = useState(true);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('lang', lang);
    document.documentElement.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    window.api?.setTitleBarTheme?.(theme);
  }, [theme, lang]);

  useEffect(() => {
    const unsubscribeRun = window.api?.onRunEvent?.((evt: any) => {
      if (evt?.type) {
        onRunEvent(evt);
      }
    });

    const unsubscribeApproval = window.api?.onApproval((approval: any) => {
      onApproval(approval);
    });

    const unsubscribeApprovalDismiss = window.api?.onApprovalDismiss((data: any) => {
      if (data?.approvalId) {
        onApprovalDismiss(data.approvalId);
      }
    });

    const hydratePendingApprovals = () => {
      window.api?.pendingApprovals?.().then((res: any) => {
        if (res?.ok && Array.isArray(res.value)) {
          for (const item of res.value) {
            onApproval(item);
          }
        }
      }).catch(() => {});
    };

    // Hydrate any pending approvals on startup and when window regains focus
    hydratePendingApprovals();
    const onFocus = () => hydratePendingApprovals();
    const onOpenApproval = () => {
      const current = useRunStore.getState().pendingApprovals;
      if (current.length > 0) setSelectedApproval(current[0]);
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('sweet:open-approval', onOpenApproval);

    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('sweet:open-approval', onOpenApproval);
      unsubscribeRun?.();
      unsubscribeApproval?.();
      unsubscribeApprovalDismiss?.();
    };
  }, [onApproval, onApprovalDismiss, onRunEvent]);

  useEffect(() => {
    if (pendingApprovals.length > 0) {
      setSelectedApproval(pendingApprovals[0]);
    }
  }, [pendingApprovals]);

  const renderActivePage = () => {
    switch (activePage) {
      case 'office':
        return <OfficePage />;
      case 'runs':
        return <RunsPage />;
      case 'agents':
        return <AgentsPage />;
      case 'models':
        return <ModelsPage />;
      case 'skills':
        return <SkillsPage />;
      case 'browser':
        return <BrowserPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <OfficePage />;
    }
  };

  return (
    <div className="app">
      <TitleBar navPinned={navPinned} onTogglePin={() => setNavPinned((v) => !v)} />
      <div className={`shell ${navPinned ? 'nav-pinned' : ''}`}>
        <Sidebar />
        <main className="page">
          <div className="page-inner">
            {renderActivePage()}
          </div>
        </main>
      </div>

      {selectedApproval && (
        <ApprovalModal
          approval={selectedApproval}
          onClose={() => setSelectedApproval(null)}
        />
      )}
    </div>
  );
}

export default App;
