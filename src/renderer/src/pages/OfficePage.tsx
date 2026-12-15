import React, { useEffect, useState } from 'react';
import {
  Send,
  Paperclip,
  Sparkles,
  Brain,
  X,
  AlertCircle,
  Users,
  MessageSquare,
  GitBranch,
  Building2,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Copy,
  Check,
  Search,
  Trash2,
  ExternalLink,
  FolderOpen,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useRunStore } from '../store/runStore';
import { getRunTitle, translateStatus } from '../../../shared/runtime-status';
import MarkdownView from '../components/MarkdownView';
import { RunMode } from '@shared/types';

const Office3DModal = React.lazy(() =>
  import('../components/Office3DModal').then((m) => ({ default: m.Office3DModal }))
);

function getStepTokens(step: any): number {
  const d = step?.diagnostics;
  if (!d) return 0;
  return Number(d.totalTokens ?? (Number(d.inputTokens || 0) + Number(d.outputTokens || 0)));
}

const MODES: Array<{
  id: RunMode;
  ar: string;
  en: string;
  flowAr: string;
  flowEn: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'company',
    ar: 'شركة كاملة',
    en: 'Full company',
    flowAr: 'تخطيط ← تنفيذ ← نقد ← تعديل ← تسليم',
    flowEn: 'Plan → Work → Critique → Revise → Deliver',
    icon: <Building2 size={16} />,
  },
  {
    id: 'council',
    ar: 'مجلس مقارنة',
    en: 'Council',
    flowAr: 'إجابات ← نقد مجهول ← تعديل ← حكم',
    flowEn: 'Answers → Blind critique → Revise → Verdict',
    icon: <Users size={16} />,
  },
  {
    id: 'chain',
    ar: 'سلسلة تسليم',
    en: 'Handoff chain',
    flowAr: 'الأول ← الثاني ← … ← الأول يقيّم ويسلّم',
    flowEn: 'first → second → … → first grades and delivers',
    icon: <GitBranch size={16} />,
  },
  {
    id: 'chat',
    ar: 'محادثة مباشرة',
    en: 'Direct chat',
    flowAr: 'وكيل واحد',
    flowEn: 'One agent',
    icon: <MessageSquare size={16} />,
  },
];

const OfficePage: React.FC = () => {
  const { activeCompany, agents, lang, settings, updateSettings, setActivePage, loadState } = useAppStore();
  const { activeRun, isRunning, pendingApprovals, runHistory, startRun: startRunFn, followUp, selectRun, cancelRun, retryStep, loadRuns } = useRunStore();
  const storeError = useRunStore((s) => (s as { lastError?: string }).lastError);
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState<RunMode>('chat');
  const [selectedAgentId, setSelectedAgentId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('sweet.selectedAgentId');
      if (saved) {
        localStorage.removeItem('sweet.selectedAgentId');
        return saved;
      }
    } catch {}
    return '';
  });
  const departmentId = undefined;
  const [attachedFiles, setAttachedFiles] = useState<Array<{ name: string; path: string }>>([]);
  const [runError, setRunError] = useState<string | null>(null);
  const [brainOpen, setBrainOpen] = useState(false);
  const [sidePanelOpen, setSidePanelOpen] = useState(true);
  const [splitPct, setSplitPct] = useState<number>(68);
  const [hasDraggedSplit, setHasDraggedSplit] = useState(false);
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);
  const [chatsOpen, setChatsOpen] = useState(false);
  const [chatQuery, setChatQuery] = useState('');
  const [chatScope, setChatScope] = useState<'agent' | 'all'>('agent');
  const [hideFailedRuns, setHideFailedRuns] = useState(true);
  const [fitMode, setFitMode] = useState<'fit' | 'fill'>('fit');
  const splitContainerRef = React.useRef<HTMLDivElement | null>(null);
  const chatThreadRef = React.useRef<HTMLDivElement | null>(null);
  const chatEndRef = React.useRef<HTMLDivElement | null>(null);

  const handleResizePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    const container = splitContainerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const onMove = (ev: PointerEvent) => {
      if (rect.width <= 0) return;
      const raw = ((ev.clientX - rect.left) / rect.width) * 100;
      const pct = isAr ? 100 - raw : raw;
      setHasDraggedSplit(true);
      setSplitPct(Math.max(45, Math.min(76, Math.round(pct))));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  useEffect(() => {
    void loadRuns(activeCompany?.id);
  }, [activeCompany?.id, loadRuns]);

  const isAr = lang === 'ar';

  const t = (key: string): string => {
    const translations: Record<string, { ar: string; en: string }> = {
      heroTitle: { ar: 'ما الذي تريد أن تعمل عليه الشركة؟', en: 'What should the company work on?' },
      heroSub: {
        ar: 'اكتب المهمة وأرفق ما تحتاجه. الفريق يعمل ويراجع بعضه قبل التسليم.',
        en: 'Write the task and attach what it needs. The team does the work and reviews it before delivery.',
      },
      prompt: { ar: 'اكتب رسالتك هنا...', en: 'Type your message here...' },
      start_run: { ar: 'بدء التنفيذ', en: 'Start Run' },
      recent_runs: { ar: 'المهام الأخيرة', en: 'Recent Runs' },
      attach: { ar: 'إرفاق ملفات', en: 'Attach files' },
      auto_assign: { ar: 'توزيع النماذج تلقائيًا', en: 'Auto Assign Models' },
      brainTitle: { ar: 'نشاط الوكلاء', en: 'Agent activity' },
      brainIdle: { ar: 'لا شيء يعمل الآن', en: 'Nothing is running' },
      brainLive: { ar: 'يعمل الآن', en: 'Working' },
      step: { ar: 'خطوة', en: 'Step' },
      agent: { ar: 'الوكيل', en: 'Agent' },
      select_agent: { ar: 'اختر الوكيل', en: 'Select Agent' },
    };
    return translations[key]?.[isAr ? 'ar' : 'en'] || key;
  };

  const companyName = activeCompany
    ? typeof activeCompany.name === 'string'
      ? activeCompany.name
      : (activeCompany.name as { ar?: string; en?: string })?.[lang] ||
        (activeCompany.name as { ar?: string; en?: string })?.ar ||
        ''
    : '';

  const [lastSubmittedPrompt, setLastSubmittedPrompt] = useState<string>('');

  const totalChatTurns = (activeRun?.steps || []).reduce((n, s) => n + (s.turns?.length || 0), 0);
  const lastTurnLen = activeRun?.steps?.slice(-1)[0]?.turns?.slice(-1)[0]?.content?.length || 0;

  useEffect(() => {
    const el = chatThreadRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
    chatEndRef.current?.scrollIntoView?.({ block: 'end' });
  }, [activeRun?.id, totalChatTurns, lastTurnLen, isRunning, lastSubmittedPrompt]);

  const handleSubmit = async (overridePrompt?: string) => {
    const promptText = overridePrompt ?? prompt;
    if (!promptText.trim()) return;
    setLastSubmittedPrompt(promptText);
    setRunError(null);

    if (activeRun && !isRunning && mode === 'chat' && (activeRun.steps?.length || 0) > 0) {
      setPrompt('');
      const ok = await followUp(activeRun.id, promptText);
      if (!ok) {
        setPrompt((cur) => cur || promptText);
        const storeErr = (useRunStore.getState() as { lastError?: string }).lastError;
        setRunError(storeErr || (isAr ? 'تعذر متابعة المحادثة.' : 'Failed to follow up.'));
      }
      return;
    }

    const effectiveAgentId = mode === 'chat' ? (selectedAgentId || agents[0]?.id) : undefined;
    const runId = await startRunFn(
      activeCompany?.id || '',
      mode,
      promptText,
      departmentId,
      {
        agentId: effectiveAgentId,
        attachments: attachedFiles.length > 0 ? attachedFiles : undefined,
      }
    );

    if (!runId) {
      const storeErr = (useRunStore.getState() as { lastError?: string }).lastError;
      setRunError(
        storeErr ||
          (isAr
            ? 'تعذر بدء التنفيذ: تأكد من إضافة مزود نموذج نشط ومفتاح API في صفحة النماذج.'
            : 'Failed to start run: configure an active provider and API key in Models.')
      );
      return;
    }

    setPrompt('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const getAgentName = (agentId: string): string => {
    const agent = agents.find(a => a.id === agentId);
    if (!agent) return '';
    if (typeof agent.name === 'string') return agent.name;
    const localized = agent.name as { ar?: string; en?: string };
    return (isAr ? localized.ar : localized.en) || localized.en || localized.ar || '';
  };

  const activeAgentId = selectedAgentId || agents[0]?.id || '';
  const activeRunTokens = (activeRun?.steps || []).reduce((sum, s) => sum + getStepTokens(s), 0);

  const findLatestAgentRun = (agentId: string) => {
    const chatMatch = runHistory.find(
      (r) =>
        r.mode === 'chat' &&
        (r.steps?.some((s) => s.agentId === agentId) ?? false)
    );
    if (chatMatch) return chatMatch;
    return runHistory.find((r) => r.steps?.some((s) => s.agentId === agentId)) || null;
  };

  const handleSelectAgent = (id: string, openSide = true) => {
    setSelectedAgentId(id);
    setMode('chat');
    setChatsOpen(false);
    if (openSide) setSidePanelOpen(true);
    if (!isRunning) {
      const match = findLatestAgentRun(id);
      selectRun(match);
    }
  };

  const handleDeleteChatRun = async (e: React.MouseEvent, runId: string) => {
    e.stopPropagation();
    try {
      await window.api.deleteRun(runId);
      if (activeRun?.id === runId) selectRun(null);
      await loadRuns(activeCompany?.id);
    } catch (err) {
      console.error('Failed to delete run:', err);
    }
  };

  const filteredChats = React.useMemo(() => {
    const q = chatQuery.trim().toLowerCase();
    return runHistory.filter((run) => {
      if (hideFailedRuns && run.status === 'failed' && (!run.steps || run.steps.length === 0)) {
        return false;
      }
      if (chatScope === 'agent' && activeAgentId) {
        const hasAgent = run.steps?.some((s) => s.agentId === activeAgentId);
        if (!hasAgent) return false;
      }
      if (q) {
        const title = getRunTitle(run).toLowerCase();
        const promptLower = (run.prompt || '').toLowerCase();
        const idLower = run.id.toLowerCase();
        if (!title.includes(q) && !promptLower.includes(q) && !idLower.includes(q)) return false;
      }
      return true;
    });
  }, [runHistory, hideFailedRuns, chatScope, activeAgentId, chatQuery]);

  const handlePickAttachments = async () => {
    try {
      const result = await window.api.pickAttachments({ multiple: true });
      if (result.ok && Array.isArray(result.value)) {
        const files = result.value as Array<{ name: string; path: string }>;
        setAttachedFiles(prev => [...prev, ...files]);
      }
    } catch (e) {
      console.error('Failed to pick attachments:', e);
    }
  };

  const handleRemoveAttachment = (filePath: string) => {
    setAttachedFiles(prev => prev.filter(f => f.path !== filePath));
  };

  const handleAutoAssignModels = async () => {
    if (!activeCompany?.id) return;
    try {
      const result = await window.api.autoAssignModels(activeCompany.id);
      if (result.ok) {
        await loadState();
      }
    } catch (e) {
      console.error('Failed to auto-assign models:', e);
    }
  };

  const getAgentLatestAssistantSpeech = (agentId: string): { full: string; snippet: string; model?: string } => {
    const steps = (activeRun?.steps || []).filter((s) => s.agentId === agentId);
    for (let i = steps.length - 1; i >= 0; i--) {
      const s = steps[i];
      const turns = (s.turns || []).filter((t) => t.role === 'assistant' && t.content?.trim());
      if (turns.length > 0) {
        const raw = turns[turns.length - 1].content.replace(/[*#`>\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
        const snippet = raw.length > 32 ? `${raw.slice(0, 32)}…` : raw;
        return { full: raw, snippet, model: (s as any).diagnostics?.actualModel };
      }
    }
    return { full: '', snippet: '' };
  };

  const threeAgents = agents.map((a) => {
    const runningStep = isRunning
      ? activeRun?.steps?.find((s) => s.agentId === a.id && s.status === 'running')
      : undefined;
    const awaiting = Boolean(
      activeRun?.steps?.some((s) => s.agentId === a.id && (s.status === 'awaiting' || (s as any).awaitingApproval))
    );
    const { snippet, model } = getAgentLatestAssistantSpeech(a.id);
    const lastTurnText = runningStep?.turns?.[runningStep.turns.length - 1]?.content || '';
    const statusLabel = awaiting
      ? isAr
        ? 'ينتظر موافقتك!'
        : 'Needs approval!'
      : runningStep
        ? snippet ||
          (lastTurnText.includes('search') || lastTurnText.includes('بحث')
            ? isAr
              ? 'يبحث في المصادر...'
              : 'Searching...'
            : isAr
              ? 'يكتب وينفّذ...'
              : 'Writing & running...')
        : snippet || undefined;
    return {
      id: a.id,
      name:
        typeof a.name === 'string'
          ? a.name
          : (a.name as { ar?: string; en?: string })?.[lang] ||
            (a.name as { ar?: string; en?: string })?.ar ||
            a.id,
      color: (a as { color?: string }).color,
      appearance: (a as any).appearance,
      active: Boolean(runningStep),
      awaiting,
      statusLabel,
      speechSnippet: snippet || undefined,
      actualModel: model,
    };
  });

  const focusedLiveAgent =
    threeAgents.find((a) => a.active) ||
    threeAgents.find((a) => a.id === activeAgentId) ||
    threeAgents[0];
  const focusedSpeech = focusedLiveAgent ? getAgentLatestAssistantSpeech(focusedLiveAgent.id) : { full: '', snippet: '' };

  return (
    <div
      className="hq-scroll"
      style={{
        height: 'calc(100dvh - 48px)',
        width: '100%',
        overflow: 'hidden',
        padding: 10,
      }}
    >
      <div
        ref={splitContainerRef}
        className="hq-content"
        style={{
          maxWidth: '100%',
          width: '100%',
          height: '100%',
          margin: 0,
          padding: 0,
          display: 'grid',
          gridTemplateColumns: sidePanelOpen
            ? hasDraggedSplit
              ? `minmax(0, 1fr) 8px clamp(290px, ${100 - splitPct}%, 520px)`
              : 'minmax(0, 1fr) 8px clamp(290px, 32%, 440px)'
            : '1fr',
          gap: 0,
          alignItems: 'stretch',
        }}
      >
      {/* Primary Live Office Studio + Live Telemetry Dock */}
      <div style={{ display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr) auto', gap: 6, height: '100%', minHeight: 0, minWidth: 0 }}>
        <div className="row between wrap" style={{ gap: 6, minHeight: 32 }}>
          <div className="row" style={{ gap: 8 }}>
            <h1 style={{ margin: 0, fontSize: 16 }}>{isAr ? 'مكتب العمل الذكي' : 'SweeT Office'}</h1>
            {companyName && <span className="badge info">{companyName}</span>}
            <span className="small muted" style={{ fontSize: 11 }}>
              {agents.length} {isAr ? 'وكلاء' : 'agents'}
            </span>
          </div>
          <div className="row" style={{ gap: 4 }}>
            <button
              type="button"
              className={`btn ghost sm ${fitMode === 'fit' ? 'active' : ''}`}
              aria-pressed={fitMode === 'fit'}
              onClick={() => setFitMode('fit')}
              style={{ fontSize: 11, padding: '3px 8px' }}
              title={isAr ? 'إظهار كامل الغرف' : 'Fit all rooms'}
            >
              <Minimize2 size={13} />
              <span>{isAr ? 'عرض الغرف' : 'Fit'}</span>
            </button>
            <button
              type="button"
              className={`btn ghost sm ${fitMode === 'fill' ? 'active' : ''}`}
              aria-pressed={fitMode === 'fill'}
              onClick={() => setFitMode('fill')}
              style={{ fontSize: 11, padding: '3px 8px' }}
              title={isAr ? 'ملء مساحة المكتب بالكامل' : 'Fill viewport'}
            >
              <Maximize2 size={13} />
              <span>{isAr ? 'ملء المساحة' : 'Fill'}</span>
            </button>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => setSidePanelOpen((v) => !v)}
              title={sidePanelOpen ? (isAr ? 'طي الشات / توسيع المكتب' : 'Collapse chat') : (isAr ? 'إظهار لوحة الشات' : 'Show chat panel')}
            >
              {sidePanelOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
              <span>{sidePanelOpen ? (isAr ? 'توسيع المكتب' : 'Expand') : (isAr ? 'إظهار الشات' : 'Show Chat')}</span>
            </button>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => setBrainOpen(true)}
              title={t('brainTitle')}
            >
              <Brain size={15} />
            </button>
          </div>
        </div>

        <div style={{ minHeight: 0, height: '100%' }}>
          <React.Suspense fallback={<div className="card pad-lg muted small">{isAr ? 'جاري تحميل المكتب...' : 'Loading Office...'}</div>}>
            <Office3DModal
              open={true}
              embedded={true}
              hideHeader={true}
              fitMode={fitMode}
              onClose={() => {}}
              isRunning={isRunning}
              lang={lang}
              mode={mode}
              agents={threeAgents}
              selectedAgentId={activeAgentId}
              activePrompt={activeRun?.prompt || prompt || ''}
              totalTokens={activeRunTokens}
              onSelectAgent={(id) => handleSelectAgent(id, true)}
            />
          </React.Suspense>
        </div>

        {/* Live Telemetry & 1:1 Speech Sync Dock (Eliminates wasted bottom void) */}
        <div
          className="live-dock-bar"
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr) auto',
            gap: 8,
            alignItems: 'stretch',
          }}
        >
          <div
            data-testid="live-dock-speech"
            className="card"
            style={{
              padding: '7px 10px',
              display: 'grid',
              gap: 2,
              minWidth: 0,
              borderColor: focusedSpeech.full ? 'rgba(94, 106, 210, 0.4)' : 'var(--border)',
            }}
          >
            <div className="row between" style={{ fontSize: 10.5 }}>
              <span className="muted">{isAr ? 'الكلام الحي على المكتب' : 'Live Office Speech'}</span>
              <span style={{ color: 'var(--accent)', fontWeight: 600 }}>{focusedLiveAgent?.name || ''}</span>
            </div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 500,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={focusedSpeech.full || undefined}
            >
              {focusedSpeech.full
                ? `«${focusedSpeech.full}»`
                : isAr
                  ? 'اضغط على أي شخصية لمتابعة حديثها حيًا'
                  : 'Select any character to sync live output'}
            </div>
          </div>

          <div
            data-testid="live-dock-telemetry"
            className="card"
            style={{ padding: '7px 10px', display: 'grid', gap: 2, minWidth: 0 }}
          >
            <div className="row between" style={{ fontSize: 10.5 }}>
              <span className="muted">{isAr ? 'النموذج والتوكنز' : 'Model & Tokens'}</span>
              <span className="muted">{isRunning ? t('brainLive') : t('brainIdle')}</span>
            </div>
            <div
              className="ltr"
              style={{
                fontSize: 11.5,
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {`${isAr ? 'النموذج:' : 'Model:'} ${focusedSpeech.model || 'auto'} · ${isAr ? 'التوكنز:' : 'Tokens:'} ${activeRunTokens.toLocaleString()}`}
            </div>
          </div>

          <div className="card" style={{ padding: '7px 10px', display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => window.api?.openWorkspace?.(activeCompany?.id || 'main')}
              title={isAr ? 'فتح مجلد العمل والمخرجات' : 'Open Workspace Folder'}
              style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}
            >
              <FolderOpen size={14} />
              <span>{isAr ? 'مجلد العمل' : 'Workspace'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Draggable Split Resizer */}
      {sidePanelOpen && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={isAr ? 'تغيير حجم اللوحة' : 'Resize panel'}
          onPointerDown={handleResizePointerDown}
          onDoubleClick={() => setSplitPct(80)}
          title={isAr ? 'اسحب لتغيير العرض (ضغطتين لإعادة التوازن)' : 'Drag to resize (double-click to reset)'}
          style={{
            cursor: 'col-resize',
            display: 'grid',
            placeItems: 'center',
            userSelect: 'none',
          }}
        >
          <span
            style={{
              width: 3,
              height: 44,
              borderRadius: 999,
              background: 'var(--border-strong, rgba(255,255,255,0.18))',
            }}
          />
        </div>
      )}

      {/* Smart Compact Chat Sidebar (~38%) */}
      {sidePanelOpen && (
      <div
        className="card"
        style={{
          position: 'relative',
          display: 'grid',
          gridTemplateRows: 'auto 1fr auto',
          height: '100%',
          minHeight: 0,
          minWidth: 0,
          overflow: 'hidden',
        }}
      >
        {/* Top Compact Controls Bar */}
        <div style={{ padding: '6px 8px', borderBottom: '1px solid var(--border)', display: 'grid', gap: 5, minWidth: 0 }}>
          <div className="row between" style={{ gap: 4, flexWrap: 'wrap', minHeight: 28, minWidth: 0 }}>
            <div
              className="row"
              role="group"
              aria-label={isAr ? 'وضع التنفيذ' : 'Run Mode'}
              style={{
                gap: 2,
                padding: 2,
                borderRadius: 8,
                background: 'var(--surface-2, rgba(255,255,255,0.03))',
                border: '1px solid var(--border)',
                flexWrap: 'wrap',
                maxWidth: '100%',
                minWidth: 0,
              }}
            >
              {MODES.map((m) => {
                const shortLabel = isAr
                  ? ({ company: 'شركة', council: 'مجلس', chain: 'تسليم', chat: 'مباشر' }[m.id] || m.ar)
                  : ({ company: 'Team', council: 'Council', chain: 'Chain', chat: 'Chat' }[m.id] || m.en);
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`chip ${mode === m.id ? 'active' : ''}`}
                    aria-pressed={mode === m.id}
                    aria-label={isAr ? m.ar : m.en}
                    onClick={() => setMode(m.id)}
                    title={isAr ? `${m.ar}: ${m.flowAr}` : `${m.en}: ${m.flowEn}`}
                    style={{
                      padding: '2px 5px',
                      fontSize: 10.5,
                      border: 'none',
                      borderRadius: 6,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {m.icon}
                    <span>{shortLabel}</span>
                  </button>
                );
              })}
            </div>

            <div className="row" style={{ gap: 4, flexShrink: 0 }}>
              <button
                type="button"
                className="btn ghost sm"
                aria-label={isAr ? 'محادثة جديدة' : 'New chat'}
                onClick={() => {
                  selectRun(null);
                  setChatsOpen(false);
                }}
                title={isAr ? 'محادثة جديدة' : 'New chat'}
                style={{ padding: '4px 8px', fontSize: 11.5 }}
              >
                <Plus size={13} />
                <span>{isAr ? 'جديد' : 'New'}</span>
              </button>
              <button
                type="button"
                className={`btn ghost sm ${chatsOpen ? 'active' : ''}`}
                aria-expanded={chatsOpen}
                onClick={() => setChatsOpen((v) => !v)}
                title={t('recent_runs')}
                style={{
                  padding: '4px 8px',
                  fontSize: 11.5,
                  border: chatsOpen ? '1px solid var(--accent)' : '1px solid var(--border)',
                }}
              >
                <MessageSquare size={13} />
                <span>{isAr ? 'المحادثات' : 'Chats'}</span>
                {runHistory.length > 0 && (
                  <span className="muted" style={{ fontSize: 10.5, fontVariantNumeric: 'tabular-nums' }}>
                    ({runHistory.length})
                  </span>
                )}
              </button>
            </div>
          </div>

          {agents.length > 0 && (
            <div className="chips" style={{ flexWrap: 'nowrap', overflowX: 'auto', gap: 4, paddingBottom: 3, scrollbarWidth: 'thin', minWidth: 0 }}>
              {agents.map((agent) => {
                const name = getAgentName(agent.id);
                const isSelected = activeAgentId === agent.id;
                const agentHasChats = runHistory.some((r) => r.steps?.some((s) => s.agentId === agent.id));
                return (
                  <button
                    key={agent.id}
                    type="button"
                    className={`chip ${isSelected ? 'active' : ''}`}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectAgent(agent.id, false)}
                    style={{
                      padding: '3px 8px',
                      fontSize: 11.5,
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                      borderColor: isSelected ? 'var(--accent)' : 'var(--border)',
                    }}
                  >
                    <span
                      className="avatar sm"
                      style={{
                        background: (agent as { color?: string }).color || 'var(--accent)',
                        width: 16,
                        height: 16,
                        fontSize: 9.5,
                      }}
                    >
                      {name.slice(0, 1).toUpperCase()}
                    </span>
                    <span>{name}</span>
                    {agentHasChats && (
                      <span
                        aria-hidden="true"
                        style={{
                          width: 5,
                          height: 5,
                          borderRadius: '50%',
                          background: isSelected ? 'var(--accent)' : 'var(--success)',
                          opacity: 0.85,
                        }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Smart Conversations Popover */}
        {chatsOpen && (
          <div
            role="dialog"
            aria-label={isAr ? 'المحادثات السابقة' : 'Conversation history'}
            style={{
              position: 'absolute',
              top: 42,
              insetInlineStart: 8,
              insetInlineEnd: 8,
              zIndex: 30,
              maxHeight: '64%',
              display: 'grid',
              gridTemplateRows: 'auto auto 1fr auto',
              gap: 8,
              padding: 10,
              borderRadius: 'var(--radius)',
              background: 'var(--surface)',
              border: '1px solid var(--border-strong)',
              isolation: 'isolate',
              boxShadow: '0 14px 36px rgb(11 13 18 / 0.42)',
            }}
          >
            <div className="row" style={{ gap: 6, position: 'relative', minWidth: 0 }}>
              <Search size={13} className="muted" style={{ position: 'absolute', insetInlineStart: 10, pointerEvents: 'none' }} />
              <input
                type="search"
                value={chatQuery}
                onChange={(e) => setChatQuery(e.target.value)}
                placeholder={isAr ? 'ابحث في محادثات...' : 'Search chats...'}
                style={{ flex: 1, minWidth: 0, width: '100%', paddingInlineStart: 28, fontSize: 12, height: 30 }}
                autoFocus
              />
              <button
                type="button"
                className="btn ghost icon sm"
                onClick={() => setChatsOpen(false)}
                aria-label={isAr ? 'إغلاق' : 'Close'}
              >
                <X size={14} />
              </button>
            </div>

            <div className="row between wrap" style={{ gap: 6 }}>
              <div className="row" style={{ gap: 4 }}>
                <button
                  type="button"
                  className={`chip ${chatScope === 'agent' ? 'active' : ''}`}
                  onClick={() => setChatScope('agent')}
                  style={{ fontSize: 11, padding: '2px 8px' }}
                >
                  {isAr ? `محادثات ${getAgentName(activeAgentId) || 'الوكيل'}` : `${getAgentName(activeAgentId) || 'Agent'} chats`}
                </button>
                <button
                  type="button"
                  className={`chip ${chatScope === 'all' ? 'active' : ''}`}
                  onClick={() => setChatScope('all')}
                  style={{ fontSize: 11, padding: '2px 8px' }}
                >
                  {isAr ? 'كل المحادثات' : 'All chats'}
                </button>
              </div>
              <label className="row small muted" style={{ gap: 4, fontSize: 11, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={hideFailedRuns}
                  onChange={(e) => setHideFailedRuns(e.target.checked)}
                />
                <span>{isAr ? 'إخفاء الفارغة' : 'Hide empty'}</span>
              </label>
            </div>

            <div style={{ overflowY: 'auto', display: 'grid', gap: 4, alignContent: 'start', minHeight: 80 }}>
              {filteredChats.length === 0 ? (
                <div className="small muted" style={{ textAlign: 'center', padding: '16px 8px' }}>
                  {isAr ? 'لا توجد محادثات مطابقة.' : 'No matching conversations.'}
                </div>
              ) : (
                filteredChats.slice(0, 30).map((run) => {
                  const firstStep = run.steps?.[0];
                  const agId = firstStep?.agentId;
                  const agName = agId ? getAgentName(agId) : '';
                  const runToks = (run.steps || []).reduce((sum, s) => sum + getStepTokens(s), 0);
                  const runDate = (run as any).updatedAt || (run as any).createdAt;
                  const isActive = activeRun?.id === run.id;
                  return (
                    <div
                      key={run.id}
                      onClick={() => {
                        if (agId) setSelectedAgentId(agId);
                        if (run.mode) setMode(run.mode);
                        selectRun(run);
                        setChatsOpen(false);
                      }}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr auto',
                        gap: 6,
                        alignItems: 'center',
                        padding: '7px 9px',
                        borderRadius: 7,
                        cursor: 'pointer',
                        border: isActive ? '1px solid var(--accent)' : '1px solid var(--border)',
                        background: isActive ? 'rgba(94,106,210,0.08)' : 'rgba(255,255,255,0.015)',
                      }}
                    >
                      <div style={{ minWidth: 0, display: 'grid', gap: 2 }}>
                        <div className="row" style={{ gap: 6, minWidth: 0 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {getRunTitle(run)}
                          </span>
                          <span className="role" style={{ fontSize: 10 }}>{translateStatus(run.status, lang)}</span>
                        </div>
                        <div className="row muted" style={{ gap: 8, fontSize: 10.5, fontVariantNumeric: 'tabular-nums' }}>
                          {agName && <span>{agName}</span>}
                          {runToks > 0 && <span className="ltr">{runToks} tok</span>}
                          {runDate && <span>{new Date(runDate).toLocaleString(isAr ? 'ar-EG' : 'en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn ghost icon sm"
                        onClick={(e) => handleDeleteChatRun(e, run.id)}
                        title={isAr ? 'حذف المحادثة' : 'Delete chat'}
                        style={{ opacity: 0.7 }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="row between" style={{ borderTop: '1px solid var(--border)', paddingTop: 6 }}>
              <span className="small muted" style={{ fontSize: 11 }}>
                {isAr ? `${filteredChats.length} محادثة` : `${filteredChats.length} chats`}
              </span>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => {
                  setChatsOpen(false);
                  setActivePage('runs');
                }}
                style={{ fontSize: 11 }}
              >
                <ExternalLink size={12} />
                <span>{isAr ? 'إدارة كل السجل' : 'Open full history'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Middle Scrollable Chat Bubbles Thread */}
        <div
          ref={chatThreadRef}
          style={{ overflowY: 'auto', overflowX: 'hidden', minWidth: 0, padding: 12, display: 'grid', gap: 10, alignContent: 'start' }}
        >
          {(runError || storeError) && (
            <div className="notice bad row between" role="alert">
              <div className="row" style={{ gap: 8 }}>
                <AlertCircle size={16} />
                <span>{runError || storeError}</span>
              </div>
              {lastSubmittedPrompt && !isRunning && (
                <button type="button" className="btn ghost sm" onClick={() => handleSubmit(lastSubmittedPrompt)}>
                  {isAr ? 'إعادة المحاولة' : 'Retry'}
                </button>
              )}
            </div>
          )}

          {pendingApprovals.length > 0 && (
            <div className="notice warn row between">
              <span>{translateStatus('awaiting', lang)} ({pendingApprovals.length})</span>
              <button
                type="button"
                className="btn primary sm"
                onClick={() => window.dispatchEvent(new CustomEvent('sweet:open-approval'))}
              >
                {isAr ? 'فتح نافذة الموافقة' : 'Open approval'}
              </button>
            </div>
          )}

          {(!activeRun || (!isRunning && (activeRun.steps?.length || 0) === 0)) ? (
            <div style={{ textAlign: 'center', padding: '14px 8px', display: 'grid', gap: 8 }}>
              <div style={{ fontSize: 14, fontWeight: 650 }}>{t('heroTitle')}</div>
              <p className="small muted" style={{ margin: 0, fontSize: 12 }}>{t('heroSub')}</p>
              {runHistory.filter((r) => {
                const valid = !(r.status === 'failed' && (!r.steps || r.steps.length === 0));
                if (!valid) return false;
                return activeAgentId ? r.steps?.some((s) => s.agentId === activeAgentId) || false : true;
              }).length > 0 && (
                <div style={{ display: 'grid', gap: 6, marginTop: 4, textAlign: 'start', minWidth: 0 }}>
                  <span className="small muted" style={{ fontSize: 11.5 }}>{isAr ? 'استكمال محادثة سابقة:' : 'Resume a recent chat:'}</span>
                  <div style={{ display: 'grid', gap: 5, minWidth: 0 }}>
                    {runHistory
                      .filter((r) => !(r.status === 'failed' && (!r.steps || r.steps.length === 0)))
                      .slice(0, 5)
                      .map((run) => (
                      <button
                        key={run.id}
                        type="button"
                        data-testid={`recent-chat-item-${run.id}`}
                        onClick={() => {
                          const agId = run.steps?.[0]?.agentId;
                          if (agId) setSelectedAgentId(agId);
                          selectRun(run);
                          setMode(run.mode || 'chat');
                        }}
                        title={run.prompt || run.id}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'minmax(0, 1fr) auto auto',
                          alignItems: 'center',
                          gap: 6,
                          width: '100%',
                          padding: '6px 8px',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--border)',
                          background: 'var(--surface)',
                          color: 'var(--text)',
                          textAlign: 'start',
                          fontSize: 11.5,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <span
                          dir="auto"
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            minWidth: 0,
                          }}
                        >
                          {getRunTitle(run)}
                        </span>
                        <span className="ltr muted" style={{ fontSize: 10, fontVariantNumeric: 'slashed-zero tabular-nums' }}>
                          {run.id.slice(0, 8)}
                        </span>
                        <span
                          className={`badge ${run.status === 'completed' ? 'ok' : run.status === 'failed' ? 'fail' : 'warn'}`}
                          style={{ fontSize: 10, padding: '1px 6px', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}
                        >
                          {translateStatus(run.status, lang)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {(() => {
                const seenTurnIds = new Set<string>();
                const seenTurnKeys = new Set<string>();
                const hasVisibleUserTurn = (activeRun.steps || []).some((s) =>
                  (s.turns || []).some((t) => t.role === 'user' && !(t as any).internal && t.content?.trim())
                );
                return (
                  <>
                    {!hasVisibleUserTurn && activeRun.prompt?.trim() && (
                      <div
                        style={{
                          justifySelf: isAr ? 'start' : 'end',
                          maxWidth: '88%',
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                          wordBreak: 'break-word',
                          padding: '8px 12px',
                          borderRadius: isAr ? '4px 14px 14px 14px' : '14px 4px 14px 14px',
                          fontSize: 13,
                          lineHeight: 1.5,
                          background: 'var(--primary-soft, rgba(220,38,38,0.16))',
                          border: '1px solid var(--border)',
                          display: 'grid',
                          gap: 3,
                        }}
                      >
                        <div className="md">
                          <MarkdownView content={activeRun.prompt} />
                        </div>
                        {activeRun.createdAt && (
                          <div className="row" style={{ justifyContent: 'flex-end', fontSize: 11, opacity: 0.72, fontVariantNumeric: 'tabular-nums' }}>
                            <time dateTime={activeRun.createdAt} dir={isAr ? 'rtl' : 'ltr'} style={{ unicodeBidi: 'isolate' }}>
                              {new Intl.DateTimeFormat(isAr ? 'ar-EG' : 'en-US', { timeStyle: 'short' }).format(new Date(activeRun.createdAt))}
                            </time>
                          </div>
                        )}
                      </div>
                    )}
                    {activeRun.steps?.map((step, idx) => {
                      const stepTokens = getStepTokens(step);
                      const stepDate = (step as any).completedAt || (step as any).createdAt || activeRun.updatedAt || activeRun.createdAt;
                      const actualModel = (step as any).diagnostics?.actualModel;
                      const shortModel = typeof actualModel === 'string'
                        ? actualModel.split('/').pop() || actualModel
                        : '';
                      const turns = (step.turns || []).filter((t) => {
                        if ((t as any).internal) return false;
                        const text = t.content?.trim();
                        if (!text) return false;
                        if (t.id && t.id !== 'live' && t.id !== 'out' && seenTurnIds.has(t.id)) return false;
                        const key = `${t.role}:${t.createdAt || ''}:${text}`;
                        if (seenTurnKeys.has(key)) return false;
                        if (t.id && t.id !== 'live' && t.id !== 'out') seenTurnIds.add(t.id);
                        seenTurnKeys.add(key);
                        return true;
                      });
                      const activeTool = (step as any).activeTool as string | undefined;
                      const lastTurn = turns[turns.length - 1];
                      const showWorking =
                        step.status === 'running' &&
                        (turns.length === 0 || lastTurn?.role === 'user' || Boolean(activeTool));
                      const agentObj = agents.find((a) => a.id === step.agentId) as any;
                      const agentColor = agentObj?.color || 'var(--primary)';
                      return (
                        <div key={step.id} style={{ display: 'grid', gap: 8 }}>
                          {turns.map((turn) => {
                            const isUser = turn.role === 'user';
                            const sideAlign = isUser ? (isAr ? 'start' : 'end') : (isAr ? 'end' : 'start');
                            const bubbleRadius = isUser
                              ? (isAr ? '4px 14px 14px 14px' : '14px 4px 14px 14px')
                              : (isAr ? '14px 4px 14px 14px' : '4px 14px 14px 14px');
                            return (
                              <div
                                key={turn.id}
                                style={{
                                  justifySelf: sideAlign,
                                  maxWidth: '90%',
                                  minWidth: 0,
                                  overflowWrap: 'anywhere',
                                  wordBreak: 'break-word',
                                  padding: '8px 12px',
                                  borderRadius: bubbleRadius,
                                  fontSize: 13,
                                  lineHeight: 1.55,
                                  background: isUser ? 'var(--primary-soft, rgba(220,38,38,0.16))' : 'var(--surface-2, rgba(255,255,255,0.04))',
                                  border: '1px solid var(--border)',
                                  display: 'grid',
                                  gap: 4,
                                }}
                              >
                                {!isUser && (
                                  <div className="row between" style={{ gap: 6, fontSize: 12, lineHeight: 1.2 }}>
                                    <span className="row" style={{ gap: 5, minWidth: 0 }}>
                                      <span style={{ width: 7, height: 7, borderRadius: '50%', background: agentColor, flexShrink: 0 }} />
                                      <strong style={{ color: agentColor, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {getAgentName(step.agentId) || `Agent ${idx + 1}`}
                                      </strong>
                                    </span>
                                    {(step as any).label && (
                                      <span className="badge" style={{ fontSize: 10.5, padding: '1px 7px', whiteSpace: 'nowrap' }}>
                                        {(step as any).label}
                                      </span>
                                    )}
                                  </div>
                                )}
                                {!isUser && Array.isArray((step as any).toolsUsed) && (step as any).toolsUsed.length > 0 && (
                                  <div className="row wrap" style={{ gap: 4 }}>
                                    {(step as any).toolsUsed.map((toolId: string) => (
                                      <span
                                        key={toolId}
                                        className="badge ltr"
                                        style={{ fontSize: 10, padding: '1px 6px', opacity: 0.88 }}
                                      >
                                        {toolId}
                                      </span>
                                    ))}
                                  </div>
                                )}
                                <div className="md">
                                  <MarkdownView content={turn.content} />
                                </div>
                                {!isUser && (() => {
                                  const rawFiles: Array<{ path: string; size?: number }> = Array.isArray((step as any).verifiedFiles) && (step as any).verifiedFiles.length > 0
                                    ? (step as any).verifiedFiles
                                    : Array.isArray((step as any).createdFiles)
                                      ? (step as any).createdFiles.map((p: string) => ({ path: p }))
                                      : [];
                                  if (rawFiles.length === 0) return null;
                                  const shown = rawFiles.slice(0, 6);
                                  return (
                                    <div
                                      className="row wrap"
                                      style={{
                                        gap: 6,
                                        marginTop: 6,
                                        paddingTop: 6,
                                        borderTop: '1px solid var(--border)',
                                      }}
                                    >
                                      {shown.map((f) => {
                                        const name = f.path.split(/[\\/]/).pop() || f.path;
                                        const sizeKb = typeof f.size === 'number' && f.size > 0
                                          ? f.size >= 1024 * 1024
                                            ? `${(f.size / (1024 * 1024)).toFixed(1)} MB`
                                            : `${Math.max(1, Math.round(f.size / 1024))} KB`
                                          : '';
                                        return (
                                          <button
                                            key={f.path}
                                            type="button"
                                            className="btn ghost sm"
                                            style={{
                                              padding: '3px 8px',
                                              fontSize: 11,
                                              gap: 5,
                                              whiteSpace: 'nowrap',
                                              maxWidth: '100%',
                                              border: '1px solid var(--border)',
                                            }}
                                            title={f.path}
                                            onClick={() => {
                                              if (activeCompany?.id) {
                                                window.api?.openWorkspaceFile?.({ companyId: activeCompany.id, relPath: f.path });
                                              }
                                            }}
                                          >
                                            <ExternalLink size={12} />
                                            <span className="ltr truncate" style={{ maxWidth: 160 }}>{name}</span>
                                            {sizeKb && <span className="muted ltr" style={{ fontSize: 10, fontVariantNumeric: 'tabular-nums' }}>{sizeKb}</span>}
                                          </button>
                                        );
                                      })}
                                      {activeCompany?.id && (
                                        <button
                                          type="button"
                                          className="btn ghost sm"
                                          style={{ padding: '3px 7px', fontSize: 11, gap: 4, whiteSpace: 'nowrap' }}
                                          title={isAr ? 'فتح مجلد المشروع' : 'Open workspace folder'}
                                          onClick={() => window.api?.openWorkspace?.(activeCompany.id)}
                                        >
                                          <FolderOpen size={12} />
                                          <span>{isAr ? 'المجلد' : 'Folder'}</span>
                                        </button>
                                      )}
                                    </div>
                                  );
                                })()}
                                <div
                                  className="row between"
                                  style={{
                                    gap: 8,
                                    fontSize: 11,
                                    opacity: 0.72,
                                    fontVariantNumeric: 'tabular-nums',
                                    paddingTop: 2,
                                  }}
                                >
                                  <span className="row" style={{ gap: 6, minWidth: 0 }}>
                                    {(turn.createdAt || stepDate) && (
                                      <time
                                        dateTime={turn.createdAt || stepDate}
                                        dir={isAr ? 'rtl' : 'ltr'}
                                        style={{ unicodeBidi: 'isolate', whiteSpace: 'nowrap' }}
                                      >
                                        {new Intl.DateTimeFormat(isAr ? 'ar-EG' : 'en-US', { timeStyle: 'short' }).format(
                                          new Date(turn.createdAt || stepDate)
                                        )}
                                      </time>
                                    )}
                                    {!isUser && (
                                      <span style={{ whiteSpace: 'nowrap' }}>
                                        {step.status === 'awaiting'
                                          ? (isAr ? 'بانتظار موافقتك' : 'Waiting for your approval')
                                          : translateStatus(step.status, lang)}
                                      </span>
                                    )}
                                  </span>
                                  {!isUser && (
                                    <span className="row" style={{ gap: 5, minWidth: 0 }}>
                                      {stepTokens > 0 && (
                                        <span className="ltr" style={{ whiteSpace: 'nowrap' }}>{stepTokens.toLocaleString()} tok</span>
                                      )}
                                      {shortModel && (
                                        <span className="ltr" style={{ maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={actualModel}>
                                          {shortModel}
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        className="btn ghost icon sm"
                                        style={{ width: 20, height: 20, padding: 2 }}
                                        onClick={() => {
                                          try {
                                            navigator.clipboard?.writeText(turn.content);
                                            setCopiedTurnId(turn.id);
                                            setTimeout(() => setCopiedTurnId((c) => (c === turn.id ? null : c)), 1500);
                                          } catch {}
                                        }}
                                        title={isAr ? 'نسخ' : 'Copy'}
                                      >
                                        {copiedTurnId === turn.id ? <Check size={11} /> : <Copy size={11} />}
                                      </button>
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}

                          {showWorking && (
                            <div
                              data-testid={activeTool ? 'active-tool-indicator' : undefined}
                              style={{
                                justifySelf: isAr ? 'end' : 'start',
                                padding: '8px 12px',
                                borderRadius: 12,
                                background: 'var(--surface-2, rgba(255,255,255,0.04))',
                                border: '1px solid var(--border)',
                              }}
                            >
                              <strong className="small">{getAgentName(step.agentId) || 'Agent'}</strong>
                              <div className="muted small">
                                {activeTool
                                  ? isAr
                                    ? `جاري تشغيل الأداة: ${activeTool}...`
                                    : `Running tool: ${activeTool}...`
                                  : isAr
                                    ? 'جاري العمل...'
                                    : 'Working...'}
                              </div>
                            </div>
                          )}

                          {(step.status === 'awaiting' || step.status === 'failed') && (
                            <div className="row" style={{ gap: 8, justifySelf: isAr ? 'end' : 'start' }}>
                              {step.status === 'awaiting' && (
                                <button
                                  type="button"
                                  className="btn primary sm"
                                  onClick={() => window.dispatchEvent(new CustomEvent('sweet:open-approval', { detail: { stepId: step.id } }))}
                                >
                                  {isAr ? 'فتح نافذة الموافقة' : 'Open approval'}
                                </button>
                              )}
                              {step.status === 'failed' && (
                                <button
                                  type="button"
                                  className="btn ghost sm"
                                  disabled={isRunning}
                                  onClick={() => retryStep(activeRun.id, step.id)}
                                >
                                  {isAr ? 'إعادة المحاولة' : 'Retry step'}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </>
                );
              })()}
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Bottom Pinned Composer */}
        <div className="composer" style={{ border: 'none', borderTop: '1px solid var(--border)', borderRadius: 0, padding: '7px 10px' }}>
          {activeRun && !isRunning && mode === 'chat' && (activeRun.steps?.length || 0) > 0 && (
            <div
              className="small muted"
              style={{ marginBottom: 4, fontSize: 11, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
            >
              {isAr ? `متابعة: ${getRunTitle(activeRun)}` : `Continuing: ${getRunTitle(activeRun)}`}
            </div>
          )}
          <textarea
            className="input"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t('prompt')}
            rows={1}
            style={{ minHeight: 34, padding: '6px 9px', fontSize: 12.5 }}
          />

          {attachedFiles.length > 0 && (
            <div className="attach-chips" style={{ marginTop: 6 }}>
              {attachedFiles.map((file) => (
                <div key={file.path} className="attach-chip">
                  <span className="truncate">{file.name}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveAttachment(file.path)}
                    aria-label="Remove attachment"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="composer-bar" style={{ marginTop: 5, gap: 4, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn ghost icon sm"
              onClick={handlePickAttachments}
              title={t('attach')}
            >
              <Paperclip size={15} />
            </button>

            <button
              type="button"
              className="btn ghost icon sm"
              onClick={handleAutoAssignModels}
              title={t('auto_assign')}
            >
              <Sparkles size={15} />
            </button>

            <div
              className="row"
              role="group"
              aria-label={isAr ? 'وضع الموافقات' : 'Approval mode'}
              style={{
                gap: 2,
                padding: 2,
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--surface-2, var(--surface))',
              }}
            >
              {(
                [
                  { id: 'strict', ar: 'حذر', en: 'Strict', tipAr: 'يسأل على كل كتابة وسكربت', tipEn: 'Ask on every write & script' },
                  { id: 'balanced', ar: 'ذكي', en: 'Smart', tipAr: 'تلقائي للمهارات الموثقة والاختبارات الآمنة', tipEn: 'Auto for trusted skills & safe tests' },
                  { id: 'autopilot', ar: 'تلقائي', en: 'Auto', tipAr: 'تلقائي داخل مساحة العمل بدون إزعاج', tipEn: 'Autopilot inside workspace' },
                ] as const
              ).map((preset) => {
                const currentMode = String((settings as any)?.approvalMode || 'balanced').toLowerCase();
                const active = currentMode === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`btn sm ${active ? 'primary' : 'ghost'}`}
                    style={{
                      padding: '2px 7px',
                      fontSize: 10.5,
                      lineHeight: 1.3,
                      borderRadius: 6,
                      whiteSpace: 'nowrap',
                    }}
                    title={isAr ? preset.tipAr : preset.tipEn}
                    onClick={() => updateSettings({ approvalMode: preset.id } as any)}
                  >
                    {isAr ? preset.ar : preset.en}
                  </button>
                );
              })}
            </div>

            {(() => {
              const curAg = agents.find((a) => a.id === activeAgentId);
              if (!curAg) return null;
              const curModel = String(curAg.model || 'auto');
              const isWeakAuto = curAg.providerId === 'freellmapi' && curModel === 'auto';
              return (
                <span
                  title={
                    isWeakAuto
                      ? isAr
                        ? 'تحذير: هذا الموظف يستخدم FreeLLMAPI: auto (غير مستقر للأدوات). غيّره من صفحة الموديلات.'
                        : 'Warning: Agent uses FreeLLMAPI: auto (unreliable tool calling). Switch in Models.'
                      : `${getAgentName(curAg.id)} • ${curAg.providerId || 'default'}/${curModel}`
                  }
                  style={{
                    fontSize: 10.5,
                    padding: '2px 7px',
                    borderRadius: 6,
                    border: `1px solid ${isWeakAuto ? 'rgba(245,158,11,0.55)' : 'var(--border)'}`,
                    background: isWeakAuto ? 'rgba(245,158,11,0.12)' : 'var(--surface-2, var(--surface))',
                    color: isWeakAuto ? '#f59e0b' : 'var(--text-muted)',
                    maxWidth: 210,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {isWeakAuto ? '⚠ ' : ''}{getAgentName(curAg.id)} · {curModel}
                </span>
              );
            })()}

            <div className="grow" />

            {isRunning && activeRun?.id && (
              <button
                type="button"
                className="btn danger sm"
                style={{ padding: '4px 8px', fontSize: 11 }}
                onClick={() => cancelRun(activeRun.id)}
              >
                <span>{isAr ? 'إيقاف' : 'Cancel'}</span>
              </button>
            )}

            <button
              type="button"
              className="btn primary sm"
              style={{ padding: '4px 8px', fontSize: 11 }}
              onClick={() => handleSubmit()}
              disabled={isRunning || !prompt.trim()}
            >
              <Send size={13} />
              <span>{t('start_run')}</span>
            </button>
          </div>
        </div>
      </div>
      )}

      {/* Brain Activity Bar / Fullscreen 3D Modal */}
      {brainOpen && (
        <React.Suspense fallback={null}>
          <Office3DModal
            open={brainOpen}
            onClose={() => setBrainOpen(false)}
            isRunning={isRunning}
            lang={lang}
            mode={mode}
            agents={threeAgents}
            selectedAgentId={activeAgentId}
            activePrompt={activeRun?.prompt || prompt || ''}
            totalTokens={activeRunTokens}
            onSelectAgent={(id) => {
              setBrainOpen(false);
              handleSelectAgent(id, true);
            }}
          />
        </React.Suspense>
      )}
      </div>
    </div>
  );
};

export default OfficePage;
