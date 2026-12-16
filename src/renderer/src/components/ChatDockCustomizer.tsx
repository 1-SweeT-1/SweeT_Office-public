import React, { useEffect, useRef, useState } from 'react';

interface ChatDockCustomizerProps {
  agentId: string;
  agentName: string;
  isRunning?: boolean;
  onFillPrompt: (text: string, autoSend?: boolean) => void;
}

const FONT_KEY = 'sweet.chatFontPx.v2';
const WIDTH_KEY = 'sweet.chatWidthPx.v2';
const WIDTHS = [310, 390, 480];

const ChatDockCustomizer: React.FC<ChatDockCustomizerProps> = ({
  agentName,
  isRunning = false,
}) => {
  const barRef = useRef<HTMLDivElement | null>(null);

  const [fontPx, setFontPx] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem(FONT_KEY));
      return n >= 10 && n <= 18 ? n : 12;
    } catch {
      return 12;
    }
  });

  const [widthIdx, setWidthIdx] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem(WIDTH_KEY));
      return n >= 0 && n < WIDTHS.length ? n : 0;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    try { localStorage.setItem(FONT_KEY, String(fontPx)); } catch {}
    document.documentElement.style.setProperty('--sweet-chat-font', `${fontPx}px`);
  }, [fontPx]);

  // Dynamically resize the actual parent grid/flex track of .v2-chat-dock so the panel NEVER clips on the left
  useEffect(() => {
    const w = WIDTHS[widthIdx] || 310;
    try { localStorage.setItem(WIDTH_KEY, String(widthIdx)); } catch {}
    document.documentElement.style.setProperty('--sweet-chat-width', `${w}px`);

    const dock = barRef.current?.closest('.v2-chat-dock') as HTMLElement | null;
    const parent = dock?.parentElement as HTMLElement | null;
    if (!dock || !parent) return;

    const prevGridCols = parent.style.gridTemplateColumns;
    const display = window.getComputedStyle(parent).display;

    if (display.includes('grid')) {
      const children = Array.from(parent.children);
      const dockIdx = children.indexOf(dock);
      if (children.length === 2) {
        parent.style.gridTemplateColumns =
          dockIdx === 0 ? `${w}px minmax(0, 1fr)` : `minmax(0, 1fr) ${w}px`;
      }
    } else if (display.includes('flex')) {
      dock.style.flex = `0 0 ${w}px`;
    }

    return () => {
      if (display.includes('grid')) {
        parent.style.gridTemplateColumns = prevGridCols;
      }
    };
  }, [widthIdx]);

  return (
    <div
      ref={barRef}
      className="sweet-chat-bar"
      style={{
        borderBottom: '1px solid var(--border)',
        padding: '5px 8px',
        background: 'rgba(18, 20, 30, 0.78)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 6,
        minWidth: 0,
        boxSizing: 'border-box',
        overflow: 'hidden',
      }}
    >
      <style>{`
        .v2-chat-dock {
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
        }
        .v2-chat-dock > * {
          min-width: 0 !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
        }
        /* Shrink/enlarge ALL chat message text & composer cleanly */
        .v2-chat-dock > :nth-child(3) p,
        .v2-chat-dock > :nth-child(3) li,
        .v2-chat-dock > :nth-child(3) span,
        .v2-chat-dock > :nth-child(3) strong,
        .v2-chat-dock > :nth-child(3) code,
        .v2-chat-dock > :nth-child(3) pre,
        .v2-chat-dock > :nth-child(3) div,
        .v2-chat-dock textarea {
          font-size: var(--sweet-chat-font, 12px) !important;
          line-height: 1.5 !important;
        }
        .v2-chat-dock > :nth-child(3) h1,
        .v2-chat-dock > :nth-child(3) h2,
        .v2-chat-dock > :nth-child(3) h3 {
          font-size: calc(var(--sweet-chat-font, 12px) + 1.5px) !important;
        }
      `}</style>

      <div
        style={{
          fontSize: 12,
          fontWeight: 700,
          color: '#f3f4f6',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          minWidth: 0,
          flex: 1,
        }}
      >
        {agentName || 'الوكيل'} {isRunning ? '• ⚡' : ''}
      </div>

      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
        <button
          type="button"
          className="btn ghost sm"
          onClick={() => setWidthIdx((i) => (i + 1) % WIDTHS.length)}
          title="تغيير عرض الشات"
          style={{ fontSize: 10.5, padding: '2px 5px', whiteSpace: 'nowrap' }}
        >
          ⇄ {widthIdx === 0 ? 'ضيق' : widthIdx === 1 ? 'وسط' : 'واسع'}
        </button>
        <button
          type="button"
          className="btn ghost sm"
          onClick={() => setFontPx((v) => Math.max(10, v - 1))}
          title="تصغير خط الشات"
          style={{ fontSize: 11, padding: '2px 5px', minWidth: 22 }}
        >
          A-
        </button>
        <span style={{ fontSize: 10.5, color: '#9ca3af', minWidth: 24, textAlign: 'center' }}>{fontPx}px</span>
        <button
          type="button"
          className="btn ghost sm"
          onClick={() => setFontPx((v) => Math.min(18, v + 1))}
          title="تكبير خط الشات"
          style={{ fontSize: 11, padding: '2px 5px', minWidth: 22 }}
        >
          A+
        </button>
      </div>
    </div>
  );
};

export default ChatDockCustomizer;
