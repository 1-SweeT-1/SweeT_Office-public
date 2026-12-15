import React, { useEffect, useState } from 'react';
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

interface ErrorBoundaryProps {
  children?: React.ReactNode;
  onReload?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error('Renderer ErrorBoundary caught:', error instanceof Error ? error.message : String(error));
  }

  render() {
    if (this.state.hasError) {
      const isAr = useAppStore.getState().lang === 'ar';
      return (
        <div className="app" style={{ display: 'grid', placeItems: 'center', minHeight: '100dvh', padding: 24 }}>
          <div className="card" style={{ maxWidth: 420, textAlign: 'center', padding: 24 }}>
            <h2 style={{ marginBottom: 8 }}>
              {isAr ? 'حدث خطأ غير متوقع في الواجهة' : 'Something went wrong in the interface'}
            </h2>
            <p className="muted small" style={{ marginBottom: 16 }}>
              {isAr ? 'يمكنك إعادة تحميل النافذة للمتابعة.' : 'You can reload the window to continue.'}
            </p>
            <button
              type="button"
              className="btn primary"
              onClick={() => (this.props.onReload ? this.props.onReload() : window.location.reload())}
            >
              {isAr ? 'إعادة تحميل' : 'Reload'}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function App() {
  const { activePage, theme, lang } = useAppStore();
  const { pendingApprovals, onApproval, onApprovalDismiss, onRunEvent } = useRunStore();
  const [selectedApproval, setSelectedApproval] = useState<ApprovalRequest | null>(null);
  const [navPinned, setNavPinned] = useState(false);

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
    } else {
      setSelectedApproval(null);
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
          <div className={activePage === 'office' ? 'page-inner page-inner--full' : 'page-inner'}>
            {renderActivePage()}
          </div>
        </main>
      </div>

      {!selectedApproval && pendingApprovals.length > 0 && (
        <button
          type="button"
          className="btn primary"
          onClick={() => setSelectedApproval(pendingApprovals[0])}
          style={{
            position: 'fixed',
            bottom: 20,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 999,
            boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
          }}
        >
          {lang === 'ar'
            ? `موافقة معلّقة (${pendingApprovals.length}) — اضغط للفتح`
            : `${pendingApprovals.length} pending approval — click to open`}
        </button>
      )}

      {selectedApproval && (
        <ApprovalModal
          approval={selectedApproval}
          onClose={() => setSelectedApproval(null)}
        />
      )}
    </div>
  );
}

function AppWithErrorBoundary() {
  return (
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}

export default AppWithErrorBoundary;
