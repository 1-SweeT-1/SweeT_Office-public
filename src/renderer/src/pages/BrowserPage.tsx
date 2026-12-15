import React, { useState, useRef, useEffect } from 'react';
import { ArrowLeft, ArrowRight, RotateCw, Globe, ExternalLink } from 'lucide-react';
import { useAppStore } from '../store/appStore';

const BrowserPage: React.FC = () => {
  const { lang } = useAppStore();
  const [url, setUrl] = useState('https://swee.to');
  const [pageTitle, setPageTitle] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [browserError, setBrowserError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const isAr = lang === 'ar';

  const t = (key: string): string => {
    const translations: Record<string, { ar: string; en: string }> = {
      browser: { ar: 'المتصفح', en: 'Browser' },
      go_back: { ar: 'رجوع', en: 'Back' },
      go_forward: { ar: 'تقدّم', en: 'Forward' },
      reload: { ar: 'إعادة تحميل', en: 'Reload' },
      url_placeholder: { ar: 'اكتب عنوانًا أو كلمات بحث', en: 'Type an address or search words' },
      go: { ar: 'فتح', en: 'Go' },
      external: { ar: 'افتح في متصفحي', en: 'Open in my browser' },
      empty: {
        ar: 'متصفح معزول داخل التطبيق: لا يشارك جلسات متصفحك ولا يصل لمفاتيحك. اكتب عنوانًا لتبدأ.',
        en: 'An isolated browser inside the app: it shares no sessions with your own browser and cannot reach your keys. Type an address to start.',
      },
    };
    return translations[key]?.[isAr ? 'ar' : 'en'] || key;
  };

  // Report browser bounds to main process
  useEffect(() => {
    if (!containerRef.current || !window.api?.browserBounds) return;

    const reportBounds = () => {
      const bounds = containerRef.current?.getBoundingClientRect();
      if (bounds) {
        window.api?.browserBounds({
          x: Math.round(bounds.x),
          y: Math.round(bounds.y),
          width: Math.round(bounds.width),
          height: Math.round(bounds.height),
        });
      }
    };

    reportBounds();
    const observer = new ResizeObserver(reportBounds);
    observer.observe(containerRef.current);

    return () => {
      observer.disconnect();
      window.api?.browserBounds({ x: 0, y: 0, width: 0, height: 0 });
    };
  }, []);

  // Listen for browser state events if available
  useEffect(() => {
    const unsub = window.api?.onBrowserState?.((data: unknown) => {
      const state = data as { url?: string; title?: string; loading?: boolean; error?: string } | undefined;
      if (!state) return;
      if (typeof state.url === 'string' && state.url) setUrl(state.url);
      if (typeof state.title === 'string') setPageTitle(state.title);
      if (typeof state.loading === 'boolean') setIsLoading(state.loading);
      if (typeof state.error === 'string' && state.error) {
        setBrowserError(state.error);
      } else if (state.url && !state.error) {
        setBrowserError(null);
      }
    });
    return () => {
      unsub?.();
    };
  }, []);

  const handleUrlChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUrl(e.target.value);
  };

  const loadUrl = () => {
    const trimmed = url.trim();
    if (!trimmed) return;
    if (/^(javascript|data|file|vbscript):/i.test(trimmed) || trimmed === 'about:blank') {
      setBrowserError(lang === 'ar' ? 'يُسمح فقط بروابط http أو https.' : 'Only http and https URLs are allowed.');
      return;
    }
    const normalizedUrl =
      trimmed.startsWith('http://') || trimmed.startsWith('https://')
        ? trimmed
        : `https://${trimmed}`;
    setBrowserError(null);
    setUrl(normalizedUrl);
    setHasOpened(true);
    window.api?.browserOpen?.(normalizedUrl);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      loadUrl();
    }
  };

  const handleOpenExternal = () => {
    if (url.trim()) {
      window.api?.openExternal?.(url.trim());
    }
  };

  return (
    <div
      className="browser-page"
      style={{
        height: 'calc(100dvh - 110px)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-lg)',
        overflow: 'hidden',
      }}
    >
      {/* Toolbar */}
      <div className="browser-toolbar">
        <div className="browser-nav">
          <button
            type="button"
            className="btn ghost icon sm"
            onClick={() => window.api?.browserCommand?.('go-back')}
            title={t('go_back')}
          >
            <ArrowLeft size={15} />
          </button>
          <button
            type="button"
            className="btn ghost icon sm"
            onClick={() => window.api?.browserCommand?.('go-forward')}
            title={t('go_forward')}
          >
            <ArrowRight size={15} />
          </button>
          <button
            type="button"
            className="btn ghost icon sm"
            onClick={() => window.api?.browserCommand?.('reload')}
            title={t('reload')}
          >
            <RotateCw size={15} />
          </button>
        </div>

        <div className="browser-address">
          <Globe size={14} />
          <input
            type="text"
            className="input"
            value={url}
            onChange={handleUrlChange}
            onKeyDown={handleKeyDown}
            placeholder={t('url_placeholder')}
            dir="ltr"
          />
        </div>

        <button type="button" className="btn primary sm" onClick={loadUrl}>
          {t('go')}
        </button>

        <button
          type="button"
          className="btn ghost icon sm"
          onClick={handleOpenExternal}
          title={t('external')}
        >
          <ExternalLink size={15} />
        </button>
      </div>

      {/* Loading Progress */}
      <div className="browser-progress" data-loading={isLoading ? 'true' : 'false'} />

      {/* Caption */}
      {(pageTitle || hasOpened || browserError) && (
        <div className="browser-caption" style={{ color: browserError ? 'var(--bad)' : undefined }}>
          <span>{browserError || pageTitle || url}</span>
        </div>
      )}

      {/* Sandboxed WebContentsView Container */}
      <div ref={containerRef} className="browser-viewport">
        <div className="browser-placeholder">
          <div className="icon">
            <Globe size={20} />
          </div>
          <p className="small">{t('empty')}</p>
        </div>
      </div>
    </div>
  );
};

export default BrowserPage;
