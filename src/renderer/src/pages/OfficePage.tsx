import React, { useEffect, useState } from 'react';
import {
  Send,
  Paperclip,
  Sparkles,
  Brain,
  ChevronUp,
  X,
  AlertCircle,
  Users,
  MessageSquare,
  GitBranch,
  Building2,
} from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useRunStore } from '../store/runStore';
import { getRunTitle, translateStatus } from '../../../shared/runtime-status';
import MarkdownView from '../components/MarkdownView';
import { RunMode } from '@shared/types';

const Office3DModal = React.lazy(() =>
  import('../components/Office3DModal').then((m) => ({ default: m.Office3DModal }))
);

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
  const { activeCompany, agents, lang, setActivePage, loadState } = useAppStore();
  const { activeRun, isRunning, pendingApprovals, runHistory, startRun: startRunFn, cancelRun, retryStep, loadRuns } = useRunStore();
  const storeError = useRunStore((s) => (s as { lastError?: string }).lastError);
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState<RunMode>('chat');
  const [selectedAgentId, setSelectedAgentId] = useState<string>('');
  const departmentId = undefined;
  const [attachedFiles, setAttachedFiles] = useState<Array<{ name: string; path: string }>>([]);
  const [runError, setRunError] = useState<string | null>(null);
  const [brainOpen, setBrainOpen] = useState(false);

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

  const handleSubmit = async (overridePrompt?: string) => {
    const promptText = overridePrompt ?? prompt;
    if (!promptText.trim()) return;
    setLastSubmittedPrompt(promptText);
    setRunError(null);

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
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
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

  return (
    <div className="hq-scroll">
      <div className="hq-content">
      {/* Hero Header */}
      <div className="composer-hero">
        <div className="row between wrap">
          <div>
            <h1>{t('heroTitle')}</h1>
            <p>{t('heroSub')}</p>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => setBrainOpen(true)}
              title={t('brainTitle')}
            >
              <Brain size={15} />
              <span>{t('brainTitle')}</span>
            </button>
            {companyName && (
              <span className="badge info">{companyName}</span>
            )}
          </div>
        </div>
      </div>

      {/* Mode Picker */}
      <div className="mode-grid" role="group" aria-label={isAr ? 'وضع التنفيذ' : 'Run Mode'}>
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            className="mode-card"
            aria-pressed={mode === m.id}
            onClick={() => setMode(m.id)}
          >
            <div className="head">
              {m.icon}
              <span>{isAr ? m.ar : m.en}</span>
            </div>
            <div className="flow">{isAr ? m.flowAr : m.flowEn}</div>
          </button>
        ))}
      </div>

      {/* Team Agent Picker (for Direct chat or quick selection) */}
      {agents.length > 0 && (
        <div className="team">
          <div className="chips">
            {agents.slice(0, 10).map((agent) => {
              const name = getAgentName(agent.id);
              const isSelected = (selectedAgentId || agents[0]?.id) === agent.id;
              return (
                <button
                  key={agent.id}
                  type="button"
                  className="chip"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedAgentId(agent.id)}
                >
                  <span
                    className="avatar sm"
                    style={{ background: (agent as { color?: string }).color || 'var(--accent)' }}
                  >
                    {name.slice(0, 1).toUpperCase()}
                  </span>
                  <span>{name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Composer */}
      <div className="composer">
        <textarea
          className="input"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={t('prompt')}
          rows={4}
        />

        {attachedFiles.length > 0 && (
          <div className="attach-chips">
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

        <div className="composer-bar">
          <div className="grow" />

          <button
            type="button"
            className="btn ghost icon sm"
            onClick={handlePickAttachments}
            title={t('attach')}
          >
            <Paperclip size={16} />
          </button>

          <button
            type="button"
            className="btn ghost icon sm"
            onClick={handleAutoAssignModels}
            title={t('auto_assign')}
          >
            <Sparkles size={16} />
          </button>

          <button
            type="button"
            className="btn ghost sm"
            onClick={() => setActivePage('runs')}
          >
            {t('recent_runs')}
          </button>

          {isRunning && activeRun?.id && (
            <button
              type="button"
              className="btn danger sm"
              onClick={() => cancelRun(activeRun.id)}
            >
              <span>{isAr ? 'إيقاف' : 'Cancel'}</span>
            </button>
          )}

          <button
            type="button"
            className="btn primary sm"
            onClick={() => handleSubmit()}
            disabled={isRunning || !prompt.trim()}
          >
            <Send size={15} />
            <span>{t('start_run')}</span>
          </button>
        </div>
      </div>

      {/* Error Notice */}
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

      {/* Pending Approval Notice */}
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

      {/* Live & Completed Step Stream */}
      {activeRun && (isRunning || (activeRun.steps?.length || 0) > 0) && (
        <div className="card pad-lg">
          <div className="phase">
            <div className="phase-head active">
              <span className="index">{activeRun.steps?.length || 0}</span>
              <span>{t('step')} {activeRun.steps?.length || 0}</span>
              <span className="line" />
            </div>
            <div className="phase-steps single">
              {activeRun.steps?.map((step, idx) => (
                <div key={step.id} className="step">
                  <div className="step-head">
                    <span className="avatar sm" style={{ background: 'var(--accent)' }}>
                      {idx + 1}
                    </span>
                    <div className="who">
                      <strong>{getAgentName(step.agentId) || 'Agent'}</strong>
                      <span>
                        {step.status === 'awaiting'
                          ? (isAr ? 'بانتظار موافقتك' : 'Waiting for your approval')
                          : translateStatus(step.status, lang)}
                      </span>
                    </div>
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
                  <div className="step-body">
                    {(!step.turns || step.turns.length === 0) && step.status === 'running' ? (
                      <span className="muted small">
                        {isAr ? 'جاري العمل...' : 'Working...'}
                      </span>
                    ) : (
                      step.turns?.map((turn) => (
                        <div key={turn.id} className="md">
                          <MarkdownView content={turn.content} />
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Recent Runs History */}
      {runHistory.length > 0 && (
        <div className="card pad-lg">
          <div className="section-title" style={{ marginBottom: 'var(--space-3)' }}>
            <span>{t('recent_runs')}</span>
            <span className="line" />
          </div>
          <div className="chips">
            {runHistory.slice(0, 6).map((run) => (
              <button
                key={run.id}
                type="button"
                className="chip"
                onClick={() => setActivePage('runs')}
                title={run.id}
              >
                <span>{getRunTitle(run)}</span>
                <span className="ltr muted" style={{ fontSize: '0.75em' }}>{run.id.slice(0, 8)}</span>
                <span className="role">{translateStatus(run.status, lang)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Brain Activity Bar (opens 3D Office Modal) */}
      <div className="brain">
        <div
          className="brain-head"
          onClick={() => setBrainOpen(true)}
          style={{ cursor: 'pointer' }}
        >
          <Brain size={14} className="brain-icon" />
          <span className="brain-title">{t('brainTitle')}</span>
          <span className={`brain-status ${isRunning ? 'brain-status--live' : ''}`}>
            {isRunning ? t('brainLive') : t('brainIdle')}
          </span>
          <button
            type="button"
            className="brain-toggle"
            onClick={(e) => {
              e.stopPropagation();
              setBrainOpen(true);
            }}
            aria-expanded={brainOpen}
            title={t('brainTitle')}
          >
            <ChevronUp size={14} />
          </button>
        </div>
      </div>

      {brainOpen && (
        <React.Suspense fallback={null}>
          <Office3DModal
            open={brainOpen}
            onClose={() => setBrainOpen(false)}
            isRunning={isRunning}
            lang={lang}
            agents={agents.map((a) => ({
              id: a.id,
              name:
                typeof a.name === 'string'
                  ? a.name
                  : (a.name as { ar?: string; en?: string })?.[lang] ||
                    (a.name as { ar?: string; en?: string })?.ar ||
                    a.id,
              active: Boolean(
                isRunning &&
                  activeRun?.steps?.some((s) => s.agentId === a.id && s.status === 'running')
              ),
            }))}
          />
        </React.Suspense>
      )}
      </div>
    </div>
  );
};

export default OfficePage;
