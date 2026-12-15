import React, { useEffect, useState } from 'react';
import {
  Send,
  Paperclip,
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
  const { activeCompany, agents, providers, lang, settings, updateSettings, saveAgent, setActivePage } = useAppStore();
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
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [agentMenuOpen, setAgentMenuOpen] = useState(false);
  const [approvalMenuOpen, setApprovalMenuOpen] = useState(false);
  const [brainOpen, setBrainOpen] = useState(false);
  const [sidePanelOpen, setSidePanelOpen] = useState(true);
  const [splitPct, setSplitPct] = useState<number>(68);
  const [hasDraggedSplit, setHasDraggedSplit] = useState(false);
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);
  const [chatsOpen, setChatsOpen] = useState(false);
  useEffect(() => {
    if (!modeMenuOpen && !agentMenuOpen && !chatsOpen && !approvalMenuOpen && !modelPickerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('[data-popover-root]')) return;
      setModeMenuOpen(false);
      setAgentMenuOpen(false);
      setChatsOpen(false);
      setApprovalMenuOpen(false);
      setModelPickerOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [modeMenuOpen, agentMenuOpen, chatsOpen, approvalMenuOpen, modelPickerOpen]);
  const [chatQuery, setChatQuery] = useState('');
  const [chatScope, setChatScope] = useState<'agent' | 'all'>('agent');
  const [hideFailedRuns, setHideFailedRuns] = useState(true);
  const [fitMode, setFitMode] = useState<'fit' | 'fill'>('fill');
  const [elapsedSec, setElapsedSec] = useState(0);
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setChatsOpen(false);
        setModeMenuOpen(false); setAgentMenuOpen(false);
        setModelPickerOpen(false);
        setApprovalMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, []);

  useEffect(() => {
    if (!isRunning) {
      setElapsedSec(0);
      return;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRunning, activeRun?.id]);
  const formatElapsed = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };
  const splitContainerRef = React.useRef<HTMLDivElement | null>(null);
  const chatThreadRef = React.useRef<HTMLDivElement | null>(null);
  const chatEndRef = React.useRef<HTMLDivElement | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);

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


  const [lastSubmittedPrompt, setLastSubmittedPrompt] = useState<string>('');
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = prompt.trim() ? `${Math.min(160, Math.max(54, el.scrollHeight))}px` : '54px';
  }, [prompt]);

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

    const activePrimaryAgentId = activeRun?.steps?.[0]?.agentId;
    const sameChatAgent = !selectedAgentId || (Boolean(activePrimaryAgentId) && activePrimaryAgentId === selectedAgentId);
    const hasCompletedStep = Boolean(activeRun?.steps?.some((s) => s.status === 'completed'));
    if (activeRun && !isRunning && mode === 'chat' && activeRun.status !== 'failed' && hasCompletedStep && sameChatAgent) {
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
    if (!agentId) return null;
    const directMatch = runHistory.find(
      (r) => r.mode === 'chat' && r.steps?.[0]?.agentId === agentId && r.status !== 'failed'
    );
    if (directMatch) return directMatch;
    return runHistory.find((r) => r.mode === 'chat' && r.steps?.[0]?.agentId === agentId) || null;
  };

  const handleSelectAgent = (id: string, openSide = true) => {
    setSelectedAgentId(id);
    setMode('chat');
    setChatsOpen(false);
    setAgentMenuOpen(false);
    setModeMenuOpen(false);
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
        const isOwner = run.steps?.[0]?.agentId === activeAgentId;
        if (!isOwner) return false;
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
      pendingApprovals.some((p) => (p as any).agentId === a.id)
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
              ? `minmax(0, 1fr) 8px clamp(290px, ${100 - splitPct}%, 680px)`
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
            <h1 style={{ margin: 0, fontSize: 15.5 }}>{isAr ? 'مكتب العمل الذكي' : 'SweeT Office'}</h1>
            <span className="badge" style={{ fontSize: 10.5, padding: '1px 7px' }}>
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
              activePrompt={isRunning ? (activeRun?.prompt || lastSubmittedPrompt || '') : ''}
              totalTokens={isRunning ? activeRunTokens : 0}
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
              <span className="muted" style={{ fontVariantNumeric: 'tabular-nums' }}>
                {isRunning ? `${t('brainLive')} · ${formatElapsed(elapsedSec)}` : t('brainIdle')}
              </span>
            </div>
            {(() => {
              const rawModel =
                focusedSpeech.model ||
                focusedLiveAgent?.actualModel ||
                agents.find((a) => a.id === focusedLiveAgent?.id)?.model ||
                'auto';
              const displayModel = typeof rawModel === 'string' && rawModel.includes('/')
                ? rawModel.split('/').pop() || rawModel
                : rawModel;
              return (
                <div
                  dir={isAr ? 'rtl' : 'ltr'}
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    fontVariantNumeric: 'tabular-nums',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    display: 'flex',
                    gap: 6,
                    alignItems: 'center',
                  }}
                >
                  <span>{isAr ? 'النموذج:' : 'Model:'}</span>
                  <span dir="ltr" title={String(rawModel)} style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {displayModel}
                  </span>
                  <span>·</span>
                  <span>{`${isAr ? 'التوكنز:' : 'Tokens:'} ${activeRunTokens.toLocaleString()}`}</span>
                </div>
              );
            })()}
          </div>

          <div className="card" style={{ padding: '7px 10px', display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => {
                const cid = activeCompany?.id || 'main';
                const allFiles = (activeRun?.steps || []).flatMap((st: any) => Array.isArray(st.verifiedFiles) ? st.verifiedFiles : []);
                let lastPath = allFiles.length ? String(allFiles[allFiles.length - 1]?.path || '').replace(/\\/g, '/') : '';
                if (!lastPath && activeRun?.steps?.length) {
                  const allText = activeRun.steps.flatMap((st: any) => (st.turns || []).map((t: any) => String(t.content || ''))).reverse().join(' ');
                  const m = allText.match(/work\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*/);
                  if (m) lastPath = m[0];
                }
                const dir = lastPath.includes('/') ? (/.[a-z0-9]{1,5}$/i.test(lastPath) ? lastPath.slice(0, lastPath.lastIndexOf('/')) : lastPath) : '';
                if (dir && window.api?.openWorkspaceFile) window.api.openWorkspaceFile({ companyId: cid, relPath: dir });
                else window.api?.openWorkspace?.(cid);
              }}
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
        {/* Top Compact Controls Bar (Sleek 1-row header + Agent strip) */}
        <div style={{ padding: '7px 10px', borderBottom: '1px solid var(--border)', display: 'grid', gap: 6, minWidth: 0 }}>
          <div className="row between" style={{ gap: 6, minHeight: 28, minWidth: 0 }}>
            <div className="row" style={{ gap: 5, minWidth: 0, flex: '1 1 auto' }}>
            <div data-popover-root="1" style={{ position: 'relative', display: 'inline-flex' }}>
              {(() => {
                const curMode = MODES.find((m) => m.id === mode) || MODES[MODES.length - 1];
                const curShort = isAr
                  ? ({ company: 'شركة', council: 'مجلس', chain: 'تسليم', chat: 'مباشر' }[curMode.id] || curMode.ar)
                  : ({ company: 'Team', council: 'Council', chain: 'Chain', chat: 'Chat' }[curMode.id] || curMode.en);
                return (
                  <>
                    <button
                      type="button"
                      className="btn ghost sm"
                      aria-label={isAr ? 'وضع التنفيذ' : 'Run Mode'}
                      aria-expanded={modeMenuOpen}
                      onClick={() => {
                        setModeMenuOpen((v) => !v); setAgentMenuOpen(false);
                        setChatsOpen(false);
                        setApprovalMenuOpen(false);
                        setModelPickerOpen(false);
                      }}
                      style={{
                        padding: '4px 9px',
                        fontSize: 11.5,
                        border: '1px solid var(--border)',
                        background: 'var(--surface-2, rgba(255,255,255,0.03))',
                        borderRadius: 8,
                        gap: 5,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {curMode.icon}
                      <span>{curShort} ▾</span>
                    </button>
                    {modeMenuOpen && (
                      <div
                        role="menu"
                        style={{
                          position: 'absolute',
                          top: 'calc(100% + 5px)',
                          insetInlineStart: 0,
                          zIndex: 60,
                          minWidth: 235,
                          background: 'var(--surface)',
                          border: '1px solid var(--border)',
                          borderRadius: 10,
                          padding: 5,
                          boxShadow: '0 10px 28px rgba(0,0,0,0.45)',
                          display: 'grid',
                          gap: 3,
                        }}
                      >
                        {MODES.map((m) => {
                          const sub: Record<string, { ar: string; en: string }> = {
                            chat: { ar: 'كلم وكيل واحد أو المدير التنفيذي', en: 'Talk to one agent or CEO' },
                            company: { ar: 'المدير يوزّع المهمة على الفريق', en: 'CEO delegates across team' },
                            council: { ar: 'عدة وكلاء يردون وتقارن بينهم', en: 'Compare multiple agents' },
                            pipeline: { ar: 'تسليم متتابع خطوة بخطوة', en: 'Sequential handoff chain' },
                          };
                          const active = mode === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              className={`btn ghost sm ${active ? 'active' : ''}`}
                              aria-pressed={active}
                              onClick={() => {
                                setMode(m.id);
                                setModeMenuOpen(false); setAgentMenuOpen(false);
                              }}
                              style={{
                                justifyContent: 'flex-start', height: 'auto', minHeight: 42, whiteSpace: 'normal', lineHeight: 1.35,
                                alignItems: 'flex-start',
                                padding: '6px 9px',
                                fontSize: 11.5,
                                gap: 8,
                                textAlign: 'start',
                                borderRadius: 7,
                                border: active ? '1px solid var(--accent)' : '1px solid transparent',
                                background: active ? 'rgba(94,106,210,0.12)' : 'transparent',
                              }}
                            >
                              <span style={{ marginTop: 2, flexShrink: 0 }}>{m.icon}</span>
                              <span style={{ display: 'grid', gap: 1 }}>
                                <span style={{ fontWeight: 600 }}>{isAr ? m.ar : m.en}</span>
                                <span className="muted" style={{ fontSize: 10 }}>{sub[m.id] ? (isAr ? sub[m.id].ar : sub[m.id].en) : ''}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

              {mode === 'chat' && agents.length > 0 && (() => {
                const curAg = agents.find((a) => a.id === activeAgentId) || agents[0];
                const curAgName = getAgentName(curAg.id);
                const curAgColor = (curAg as any).color || 'var(--accent)';
                return (
                  <div data-popover-root="1" style={{ position: 'relative', display: 'inline-flex', minWidth: 0 }}>
                    <button
                      type="button"
                      data-testid="agent-picker-btn"
                      className={`btn ghost sm ${agentMenuOpen ? 'active' : ''}`}
                      aria-label={isAr ? 'اختيار الوكيل' : 'Select agent'}
                      aria-expanded={agentMenuOpen}
                      onClick={() => {
                        setAgentMenuOpen((v) => !v);
                        setModeMenuOpen(false);
                        setChatsOpen(false);
                        setApprovalMenuOpen(false);
                        setModelPickerOpen(false);
                      }}
                      style={{ padding: '4px 8px', fontSize: 11.5, border: agentMenuOpen ? '1px solid var(--accent)' : '1px solid var(--border)', background: 'var(--surface-2, rgba(255,255,255,0.03))', borderRadius: 8, gap: 5, maxWidth: 132, whiteSpace: 'nowrap', overflow: 'hidden' }}
                    >
                      <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: curAgColor, flexShrink: 0 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>{curAgName}</span>
                      <span style={{ fontSize: 10, opacity: 0.7, flexShrink: 0 }}>▾</span>
                    </button>
                    {agentMenuOpen && (
                      <div role="menu" aria-label={isAr ? 'قائمة الوكلاء' : 'Agents list'} style={{ position: 'absolute', top: 'calc(100% + 6px)', insetInlineStart: 0, zIndex: 65, minWidth: 230, maxHeight: 340, overflowY: 'auto', background: 'var(--surface)', border: '1px solid var(--border-strong, var(--border))', borderRadius: 11, padding: 5, boxShadow: '0 14px 36px rgba(0,0,0,0.55)', display: 'grid', gap: 3 }}>
                        {agents.map((agent) => {
                          const agName = getAgentName(agent.id);
                          const isSelected = activeAgentId === agent.id;
                          const agChats = runHistory.filter((r) => r.mode === 'chat' && r.steps?.[0]?.agentId === agent.id).length;
                          const agColor = (agent as any).color || 'var(--accent)';
                          return (
                            <button
                              key={agent.id}
                              type="button"
                              className={`btn ghost sm ${isSelected ? 'active' : ''}`}
                              aria-pressed={isSelected}
                              onClick={() => { handleSelectAgent(agent.id, false); setAgentMenuOpen(false); }}
                              style={{ justifyContent: 'space-between', padding: '6px 8px', fontSize: 11.5, gap: 8, borderRadius: 8, border: isSelected ? '1px solid var(--accent)' : '1px solid transparent', background: isSelected ? 'rgba(94,106,210,0.14)' : 'transparent' }}
                            >
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                                <span className="avatar sm" style={{ background: agColor, width: 20, height: 20, fontSize: 10, borderRadius: 6, flexShrink: 0 }}>{agName.slice(0, 1).toUpperCase()}</span>
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: isSelected ? 700 : 500 }}>{agName}</span>
                              </span>
                              {agChats > 0 && <span className="muted" style={{ fontSize: 10.5, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{agChats}</span>}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            <div className="row" style={{ gap: 5, flexShrink: 0 }}>
              <button
                type="button"
                className="btn ghost sm"
                aria-label={isAr ? 'محادثة جديدة' : 'New chat'}
                onClick={() => {
                  selectRun(null);
                  setChatsOpen(false);
                  setModeMenuOpen(false); setAgentMenuOpen(false);
                }}
                title={isAr ? 'محادثة جديدة' : 'New chat'}
                style={{ padding: '4px 9px', fontSize: 11.5, borderRadius: 8 }}
              >
                <Plus size={13} />
                <span>{isAr ? 'جديد' : 'New'}</span>
              </button>
              <button
                type="button"
                className={`btn ghost sm ${chatsOpen ? 'active' : ''}`}
                data-popover-root="1"
                aria-expanded={chatsOpen}
                onClick={() => { setChatsOpen((v) => !v); setAgentMenuOpen(false); setModeMenuOpen(false); setModeMenuOpen(false); setAgentMenuOpen(false); setApprovalMenuOpen(false); setModelPickerOpen(false); }}
                title={t('recent_runs')}
                style={{
                  padding: '4px 9px',
                  fontSize: 11.5,
                  borderRadius: 8,
                  border: chatsOpen ? '1px solid var(--accent)' : '1px solid var(--border)',
                }}
              >
                <MessageSquare size={13} />
                <span>{isAr ? 'المحادثات' : 'Chats'}</span>
                {(() => {
                  const agentCount = activeAgentId
                    ? runHistory.filter((r) => r.steps?.[0]?.agentId === activeAgentId && (!hideFailedRuns || r.status !== 'failed' || (r.steps && r.steps.length > 0))).length
                    : runHistory.length;
                  return agentCount > 0 ? (
                    <span className="muted" style={{ fontSize: 10.5, fontVariantNumeric: 'tabular-nums' }}>
                      ({agentCount})
                    </span>
                  ) : null;
                })()}
              </button>
            </div>
          </div>

          
        </div>

        {/* Smart Conversations Popover */}
        {chatsOpen && (
          <div
            role="dialog"
            data-popover-root="1"
            aria-label={isAr ? 'المحادثات السابقة' : 'Conversation history'}
            style={{
              position: 'absolute',
              top: 52,
              insetInlineStart: 8,
              insetInlineEnd: 8,
              zIndex: 55,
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
                style={{ flex: 1, minWidth: 0, width: '100%', paddingInlineStart: 28, fontSize: 12, height: 30, outline: 'none', boxShadow: 'none' }}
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
                            {(() => { const t = getRunTitle(run); const m = t.match(/عن:\s*(.+)$/); return m ? m[1].trim() : t; })()}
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
            <div style={{ textAlign: 'center', padding: '18px 10px', display: 'grid', gap: 10, alignContent: 'center', minHeight: '100%' }}>
              {(() => {
                if (mode !== 'chat') {
                  const TEAM_EMPTY_META: Record<string, { icon: string; color: string; titleAr: string; titleEn: string; descAr: string; descEn: string }> = {
                    company: { icon: '🏢', color: '#5e6ad2', titleAr: 'شركة سويت أوفيس الكاملة', titleEn: 'Full Virtual Company', descAr: 'المدير التنفيذي يوزّع مهمتك على الفريق المتخصص ويراجع التسليم قبل النهاية.', descEn: 'The CEO delegates your goal across specialists and reviews before delivery.' },
                    council: { icon: '👥', color: '#7c3aed', titleAr: 'مجلس المقارنة', titleEn: 'Advisory Council', descAr: 'عدة وكلاء يناقشون المهمة من زوايا مختلفة ويخرجون بأفضل قرار.', descEn: 'Multiple specialists debate and compare options to reach the strongest plan.' },
                    chain: { icon: '🔀', color: '#0ea5e9', titleAr: 'سلسلة التسليم', titleEn: 'Handoff Pipeline', descAr: 'الوكلاء ينجزون المهمة بالتتابع وكل خطوة تسلّم للخطوة التالية.', descEn: 'Specialists execute sequentially, handing verified outputs to the next step.' },
                  };
                  const tm = TEAM_EMPTY_META[mode] || TEAM_EMPTY_META.company;
                  return (
                    <>
                      <div style={{ display: 'grid', gap: 6, justifyItems: 'center', marginBottom: 2 }}>
                        <div style={{ width: 44, height: 44, borderRadius: 13, background: tm.color, display: 'grid', placeItems: 'center', fontSize: 20, color: '#fff', boxShadow: '0 6px 18px rgba(0,0,0,0.35)' }}>{tm.icon}</div>
                        <div style={{ fontSize: 14.5, fontWeight: 700 }}>{isAr ? tm.titleAr : tm.titleEn}</div>
                      </div>
                      <p className="small muted" style={{ margin: 0, fontSize: 12 }}>{isAr ? tm.descAr : tm.descEn}</p>
                    </>
                  );
                }
                const curAg = agents.find((a) => a.id === activeAgentId);
                if (!curAg) return <p className="small muted" style={{ margin: 0, fontSize: 12 }}>{t('heroSub')}</p>;
                const agName = getAgentName(curAg.id);
                const rawM = String(curAg.model || 'auto').split('/').pop() || 'auto';
                const shortM = rawM.replace(/-(Instruct|Chat)?-GGUF$/i, '').replace(/-Instruct$/i, '');
                return (
                  <>
                    <div style={{ display: 'grid', gap: 6, justifyItems: 'center', marginBottom: 2 }}>
                      <div style={{ width: 40, height: 40, borderRadius: 12, background: (curAg as any).color || 'var(--accent)', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 16, color: '#fff', boxShadow: '0 6px 18px rgba(0,0,0,0.35)' }}>{agName.slice(0, 1).toUpperCase()}</div>
                      <div style={{ fontSize: 14.5, fontWeight: 700 }}>{agName}</div>
                      <span className="badge ltr" title={rawM} style={{ fontSize: 10.5, padding: '2px 8px', opacity: 0.85 }}>{shortM}</span>
                    </div>
                    <p className="small muted" style={{ margin: 0, fontSize: 12 }}>{t('heroSub')}</p>
                  </>
                );
              })()}
              {(() => {
                const rolePrompts: Record<string, Array<{ label: string; text: string }>> = {
                  designer: isAr
                    ? [
                        { label: '🎬 فيديو أفقي 16:9', text: 'استخدم goharyai-core لإنشاء فيديو موشن 12ث أفقي (اكتب work/motion/scenes.js بمحتوى حقيقي ثم شغّل scripts/build_video.js بالوسائط work/motion 12 landscape) عن: ' },
                        { label: '📱 ريلز عمودي 9:16', text: 'استخدم goharyai-core لإنشاء فيديو ريلز 12ث عمودي (اكتب work/motion/scenes.js بمحتوى حقيقي ثم شغّل scripts/build_video.js بالوسائط work/motion 12 vertical) عن: ' },
                        { label: '🖼️ غلاف احترافي', text: 'صمّم غلاف احترافي (16:9) باستخدام مهارة goharyai-covers واحفظه في work/cover.png عن: ' },
                        { label: '✨ مراجعة تصميم', text: 'راجع التصميم التالي واقترح تحسينات واضحة للواجهة والألوان والخطوط: ' },
                      ]
                    : [
                        { label: '🎬 16:9 Motion Video', text: 'Use goharyai-core for a 12s 16:9 motion video (copy templates/motion-rtl.html to work/motion/compose.html, write real content in work/motion/scenes.js, then run scripts/build_video.js) about: ' },
                        { label: '📱 9:16 Vertical Reel', text: 'Use goharyai-core for a 12s 9:16 vertical reel (copy templates/motion-reel-9x16.html to work/motion/compose.html, write real content in work/motion/scenes.js, then run scripts/build_video.js with 9:16) about: ' },
                        { label: '🖼️ Cover Design', text: 'Design a 16:9 cover image using goharyai-covers and save to work/cover.png for: ' },
                      ],
                  engineer: isAr
                    ? [
                        { label: '🔍 مراجعة كود', text: 'راجع الملفات التالية وحدد الأخطاء المحتملة وأفضل تعديل جراحي: ' },
                        { label: '🛠️ إصلاح مشكلة', text: 'شخّص الخطأ التالي وحدد سببه الجذري وأصغر تعديل لحله: ' },
                      ]
                    : [
                        { label: '🔍 Code Review', text: 'Review these files and flag bugs with minimal surgical fixes: ' },
                        { label: '🛠️ Debug Issue', text: 'Diagnose the root cause and propose the smallest fix for: ' },
                      ],
                  researcher: isAr
                    ? [
                        { label: '🌐 بحث سريع', text: 'ابحث عن أحدث المعلومات والمصادر الموثوقة حول: ' },
                        { label: '⚖️ مقارنة خيارات', text: 'اعمل مقارنة عملية مختصرة (مميزات، عيوب، وتوصية) بين: ' },
                      ]
                    : [
                        { label: '🌐 Quick Research', text: 'Research the latest verified facts and sources about: ' },
                        { label: '⚖️ Compare Options', text: 'Make a concise practical comparison with a clear recommendation for: ' },
                      ],
                  writer: isAr
                    ? [
                        { label: '✍️ سكريبت فيديو', text: 'اكتب سكريبت فيديو قصير وجذاب (60 كلمة، بالعامية المصرية) عن: ' },
                        { label: '📣 بوست سوشيال', text: 'اكتب منشور احترافي مختصر وجاهز للنشر عن: ' },
                      ]
                    : [
                        { label: '✍️ Video Script', text: 'Write a punchy 60-word short video script about: ' },
                        { label: '📣 Social Post', text: 'Write a concise ready-to-publish post about: ' },
                      ],
                };
                const items = rolePrompts[activeAgentId || ''] || (isAr
                  ? [
                      { label: '📋 خطة تنفيذ', text: 'قسّم المهمة دي لخطوات عملية واضحة وابدأ التنفيذ: ' },
                      { label: '🎬 إنتاج فيديو', text: 'اعمل فيديو قصير موشن جرافيك عن: ' },
                      { label: '🔎 بحث وتحليل', text: 'ابحث ولخّص أهم النقاط العملية عن: ' },
                    ]
                  : [
                      { label: '📋 Action Plan', text: 'Break this task into clear steps and execute: ' },
                      { label: '🔎 Research & Brief', text: 'Research and summarize key insights on: ' },
                    ]);
                return (
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 2 }}>
                    {items.map((qp) => (
                      <button
                        key={qp.label}
                        type="button"
                        className="btn ghost sm"
                        onClick={() => setPrompt(qp.text)}
                        style={{
                          fontSize: 11,
                          padding: '4px 9px',
                          borderRadius: 999,
                          border: '1px solid var(--border)',
                          background: 'var(--surface)',
                        }}
                      >
                        {qp.label}
                      </button>
                    ))}
                  </div>
                );
              })()}
              {runHistory.filter((r) => {
                if (r.status !== 'completed') return false;
                return activeAgentId ? (!r.steps?.length || r.steps.some((s) => s.agentId === activeAgentId)) : true;
              }).length > 0 && (
                <div style={{ display: 'grid', gap: 6, marginTop: 8, textAlign: 'start', minWidth: 0 }}>
                  <span className="small muted" style={{ fontSize: 11.5 }}>{isAr ? 'استكمال محادثة مكتملة:' : 'Resume a completed chat:'}</span>
                  <div style={{ display: 'grid', gap: 5, minWidth: 0 }}>
                    {runHistory
                      .filter((r) => r.status === 'completed' && (activeAgentId ? (!r.steps?.length || r.steps.some((s) => s.agentId === activeAgentId)) : true))
                      .slice(0, 3)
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
                          {getRunTitle(run)}<span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0,0,0,0)' }}>{run.id}</span>
                        </span>
                        <span className="muted" style={{ fontSize: 10.5, maxWidth: 88, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {run.steps?.[0]?.agentId ? getAgentName(run.steps[0].agentId) : ''}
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
                    {!hasVisibleUserTurn && (activeRun.prompt?.trim() || lastSubmittedPrompt.trim()) && (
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
                          <MarkdownView content={activeRun.prompt || lastSubmittedPrompt} />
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
                      const effectiveStepStatus =
                        !isRunning && step.status === 'running'
                          ? activeRun.status === 'failed' || activeRun.status === 'cancelled'
                            ? activeRun.status
                            : 'completed'
                          : step.status;
                      const showWorking =
                        isRunning &&
                        effectiveStepStatus === 'running' &&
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
                                  const detectedMedia = Array.from(
                                    new Set(
                                      (turn.content.match(/work[\/][\w\-./\\]+\.(?:mp4|webm|png|jpg|jpeg)/gi) || []).map((p) =>
                                        p.replace(/\\/g, '/')
                                      )
                                    )
                                  ).map((p) => ({ path: p }));
                                  const baseFiles: Array<{ path: string; size?: number }> = Array.isArray((step as any).verifiedFiles) && (step as any).verifiedFiles.length > 0
                                    ? (step as any).verifiedFiles
                                    : Array.isArray((step as any).createdFiles)
                                      ? (step as any).createdFiles.map((p: string) => ({ path: p }))
                                      : [];
                                  const mergedPaths = new Set(baseFiles.map((f) => f.path.replace(/\\/g, '/')));
                                  const rawFiles: Array<{ path: string; size?: number }> = [
                                    ...baseFiles,
                                    ...detectedMedia.filter((f) => !mergedPaths.has(f.path)),
                                  ];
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
                                          onClick={() => {
                                            const p = shown[0]?.path?.replace(/\\/g, '/') || '';
                                            const dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
                                            if (dir && window.api?.openWorkspaceFile) window.api.openWorkspaceFile({ companyId: activeCompany.id, relPath: dir });
                                            else window.api?.openWorkspace?.(activeCompany.id);
                                          }}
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
                                      <span style={{ whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                        {effectiveStepStatus === 'running' && (
                                          <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10b981', display: 'inline-block' }} />
                                        )}
                                        {effectiveStepStatus === 'awaiting'
                                          ? (isAr ? 'بانتظار موافقتك' : 'Waiting for your approval')
                                          : effectiveStepStatus === 'running'
                                            ? `${translateStatus('running', lang)} · ${formatElapsed(elapsedSec)}`
                                            : translateStatus(effectiveStepStatus, lang)}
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

        {/* Bottom Pinned Composer (Clean Elevated Card) */}
        <div
          className="composer"
          style={{
            border: 'none',
            borderTop: '1px solid var(--border)',
            borderRadius: 0,
            boxShadow: 'none',
            outline: 'none',
            padding: '10px',
            background: 'transparent',
          }}
        >
          {!isRunning && mode === 'chat' && (() => {
            const isContinuing = Boolean(activeRun && activeRun.status !== 'failed' && activeRun.steps?.some((s) => s.status === 'completed'));
            const currentAgName = getAgentName(activeAgentId) || (isAr ? 'الوكيل' : 'Agent');
            if (isContinuing && activeRun) {
              const rawTitle = getRunTitle(activeRun);
              const isRawId = !rawTitle || rawTitle === activeRun.id || rawTitle === activeRun.id.slice(0, 8);
              const safeLabel = isRawId ? currentAgName : rawTitle;
              return (
                <div
                  className="row between"
                  style={{
                    marginBottom: 6,
                    padding: '4px 8px',
                    borderRadius: 8,
                    background: 'rgba(94,106,210,0.10)',
                    border: '1px solid rgba(94,106,210,0.28)',
                    gap: 6,
                    fontSize: 11,
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                    {isAr ? `متابعة (${currentAgName}): ${safeLabel}` : `Continuing (${currentAgName}): ${safeLabel}`}
                  </span>
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => { selectRun(null); setChatsOpen(false); }}
                    style={{ padding: '1px 7px', fontSize: 10.5, whiteSpace: 'nowrap', flexShrink: 0, borderRadius: 6 }}
                  >
                    <Plus size={11} />
                    <span>{isAr ? 'جديد' : 'New'}</span>
                  </button>
                </div>
              );
            }
            return (
              <div
                className="row between muted"
                style={{ marginBottom: 5, padding: '0 2px', fontSize: 11, gap: 6 }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {isAr ? `محادثة جديدة مع: ${currentAgName}` : `New chat with: ${currentAgName}`}
                </span>
              </div>
            );
          })()}

          <div
            style={{
              background: 'var(--surface-2, rgba(255,255,255,0.035))',
              border: '1px solid var(--border-strong, var(--border))',
              borderRadius: 12,
              padding: '8px 10px 7px',
              display: 'grid',
              gap: 7,
            }}
          >
            <textarea
              ref={textareaRef}
              className="input"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t('prompt')}
              rows={2}
              style={{
                minHeight: 54,
                maxHeight: 160,
                padding: 0,
                fontSize: 13,
                lineHeight: 1.5,
                border: 'none',
                background: 'transparent',
                boxShadow: 'none',
                resize: 'none',
                outline: 'none',
                overflowY: 'auto',
              }}
            />

            {attachedFiles.length > 0 && (
              <div className="attach-chips" style={{ marginTop: 0 }}>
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

            <div className="composer-bar" style={{ marginTop: 0, gap: 5, alignItems: 'center', flexWrap: 'nowrap' }}>
              <button
                type="button"
                className="btn ghost icon sm"
                onClick={handlePickAttachments}
                title={t('attach')}
                style={{ flexShrink: 0, width: 28, height: 28, borderRadius: 8 }}
              >
                <Paperclip size={14} />
              </button>

              {(() => {
                const presets = [
                  { id: 'strict', ar: 'حذر', en: 'Strict', tipAr: 'يسأل على كل كتابة وسكربت', tipEn: 'Ask on every write & script', color: '#f59e0b', bg: 'rgba(245,158,11,0.14)', border: 'rgba(245,158,11,0.45)' },
                  { id: 'balanced', ar: 'ذكي', en: 'Smart', tipAr: 'تلقائي للمهارات الموثقة والاختبارات الآمنة', tipEn: 'Auto for trusted skills & safe tests', color: '#a5b4fc', bg: 'rgba(94,106,210,0.18)', border: 'rgba(94,106,210,0.45)' },
                  { id: 'autopilot', ar: 'تلقائي', en: 'Auto', tipAr: 'تلقائي داخل مساحة العمل بدون إزعاج', tipEn: 'Autopilot inside workspace', color: '#34d399', bg: 'rgba(16,185,129,0.15)', border: 'rgba(16,185,129,0.45)' },
                ] as const;
                const currentMode = String((settings as any)?.approvalMode || 'balanced').toLowerCase();
                const cur = presets.find((p) => p.id === currentMode) || presets[1];
                return (
                  <div data-popover-root="1" style={{ position: 'relative', display: 'inline-flex', flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn sm"
                      aria-label={isAr ? 'وضع الموافقات' : 'Approval mode'}
                      aria-expanded={approvalMenuOpen}
                      title={isAr ? cur.tipAr : cur.tipEn}
                      onClick={() => {
                        setApprovalMenuOpen((v) => !v);
                        setModelPickerOpen(false);
                        setModeMenuOpen(false); setAgentMenuOpen(false);
                      }}
                      style={{
                        padding: '3px 8px',
                        fontSize: 11,
                        borderRadius: 8,
                        background: cur.bg,
                        border: `1px solid ${cur.border}`,
                        color: cur.color,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {isAr ? cur.ar : cur.en} ▾
                    </button>
                    {approvalMenuOpen && (
                      <div
                        style={{
                          position: 'absolute',
                          bottom: 'calc(100% + 6px)',
                          insetInlineStart: 0,
                          zIndex: 60,
                          minWidth: 185,
                          background: 'var(--surface)',
                          border: '1px solid var(--border)',
                          borderRadius: 10,
                          padding: 5,
                          boxShadow: '0 10px 28px rgba(0,0,0,0.45)',
                          display: 'grid',
                          gap: 3,
                        }}
                      >
                        {presets.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            className={`btn ghost sm ${currentMode === p.id ? 'active' : ''}`}
                            onClick={() => {
                              updateSettings({ approvalMode: p.id } as any);
                              setApprovalMenuOpen(false);
                            }}
                            style={{ justifyContent: 'space-between', padding: '5px 8px', fontSize: 11.5 }}
                            title={isAr ? p.tipAr : p.tipEn}
                          >
                            <span style={{ color: currentMode === p.id ? p.color : undefined }}>{isAr ? p.ar : p.en}</span>
                            {currentMode === p.id && <Check size={12} style={{ color: p.color }} />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {(() => {
                const curAg = agents.find((a) => a.id === activeAgentId);
                if (!curAg) return null;
                const curModel = String(curAg.model || 'auto');
                const rawModelLabel = curModel.includes('/') ? curModel.split('/').pop() || curModel : curModel;
                const shortModelLabel = rawModelLabel.replace(/-(Instruct|Chat)?-GGUF$/i, '').replace(/-Instruct$/i, '');
                const isWeakAuto = curAg.providerId === 'freellmapi' && curModel === 'auto';
                const modelOptions: Array<{ providerId: string; providerName: string; model: string }> = [];
                for (const prov of (providers || [])) {
                  const seen = new Set<string>();
                  const list = [
                    ...(Array.isArray((prov as any).availableModels) ? (prov as any).availableModels : []),
                    ...(Array.isArray((prov as any).models) ? (prov as any).models : []),
                    prov.defaultModel,
                    (prov as any).cheapModel,
                  ].filter((m): m is string => typeof m === 'string' && m.trim().length > 0);
                  for (const m of list) {
                    if (seen.has(m)) continue;
                    seen.add(m);
                    modelOptions.push({ providerId: prov.id, providerName: prov.name || prov.id, model: m });
                  }
                }
                return (
                  <div data-popover-root="1" style={{ position: 'relative', display: 'inline-flex', minWidth: 0, flex: '1 1 auto' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setModelPickerOpen((v) => !v);
                        setApprovalMenuOpen(false);
                        setModeMenuOpen(false); setAgentMenuOpen(false);
                      }}
                      title={
                        isWeakAuto
                          ? isAr
                            ? 'تحذير: FreeLLMAPI: auto غير مستقر للأدوات — اضغط لتبديل الموديل'
                            : 'Warning: FreeLLMAPI: auto — click to switch model'
                          : `${getAgentName(curAg.id)} · ${curModel}`
                      }
                      style={{
                        fontSize: 11,
                        padding: '3px 8px',
                        borderRadius: 8,
                        border: `1px solid ${isWeakAuto ? 'rgba(245,158,11,0.55)' : 'var(--border)'}`,
                        background: isWeakAuto ? 'rgba(245,158,11,0.12)' : 'var(--surface)',
                        color: isWeakAuto ? '#f59e0b' : 'var(--text-muted)',
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        cursor: 'pointer',
                        direction: 'ltr',
                      }}
                    >
                      {isWeakAuto ? '⚠ ' : ''}{shortModelLabel} ▾
                    </button>
                    {modelPickerOpen && modelOptions.length > 0 && (
                      <div
                        style={{
                          position: 'absolute',
                          bottom: 'calc(100% + 6px)',
                          insetInlineEnd: 0,
                          zIndex: 60,
                          minWidth: 240,
                          maxWidth: 320,
                          maxHeight: 220,
                          overflowY: 'auto',
                          background: 'var(--surface)',
                          border: '1px solid var(--border)',
                          borderRadius: 10,
                          padding: 6,
                          boxShadow: '0 10px 28px rgba(0,0,0,0.45)',
                          display: 'grid',
                          gap: 3,
                        }}
                      >
                        <div className="small muted" style={{ fontSize: 10.5, padding: '2px 6px' }}>
                          {isAr ? `تبديل موديل ${getAgentName(curAg.id)}:` : `Switch model for ${getAgentName(curAg.id)}:`}
                        </div>
                        {modelOptions.slice(0, 20).map((opt) => {
                          const isCur = curAg.providerId === opt.providerId && curModel === opt.model;
                          return (
                            <button
                              key={`${opt.providerId}:${opt.model}`}
                              type="button"
                              className={`btn ghost sm ${isCur ? 'active' : ''}`}
                              onClick={() => {
                                saveAgent({ ...curAg, providerId: opt.providerId, model: opt.model });
                                setModelPickerOpen(false);
                              }}
                              style={{
                                justifyContent: 'space-between',
                                fontSize: 11,
                                padding: '4px 7px',
                                textAlign: 'start',
                                overflow: 'hidden',
                              }}
                            >
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {opt.model}
                              </span>
                              <span className="muted" style={{ fontSize: 9.5, flexShrink: 0, marginInlineStart: 6 }}>
                                {opt.providerName}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {isRunning && activeRun?.id ? (
                <button
                  type="button"
                  className="btn danger sm"
                  aria-label={isAr ? '????? / ?????' : 'Stop / Cancel'}
                  style={{ padding: '4px 10px', fontSize: 11.5, borderRadius: 8, flexShrink: 0 }}
                  onClick={() => cancelRun(activeRun.id)}
                >
                  <span>{isAr ? 'إيقاف' : 'Stop'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="btn primary sm"
                  style={{ padding: '4px 10px', fontSize: 11.5, borderRadius: 8, flexShrink: 0 }}
                  onClick={() => handleSubmit()}
                  disabled={isRunning || !prompt.trim()}
                >
                  <Send size={13} />
                  <span>{t('start_run')}</span>
                </button>
              )}
            </div>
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
