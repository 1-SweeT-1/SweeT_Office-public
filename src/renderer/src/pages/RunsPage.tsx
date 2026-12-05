import React, { useEffect, useState } from 'react';
import { Calendar, Send, ChevronLeft, Trash2, User, FileText } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useRunStore } from '../store/runStore';
import { getRunTitle, translateStatus } from '../../../shared/runtime-status';
import MarkdownView from '../components/MarkdownView';

const RunsPage: React.FC = () => {
  const { activeCompany, agents, lang } = useAppStore();
  const { runHistory, followUp, cancelRun, loadRuns } = useRunStore();

  useEffect(() => {
    void loadRuns(activeCompany?.id);
  }, [activeCompany?.id, loadRuns]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [deliverables, setDeliverables] = useState<Array<{ name: string; path: string }>>([]);
  const [followUpPrompt, setFollowUpPrompt] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'running' | 'completed' | 'failed'>('all');

  useEffect(() => {
    if (!selectedRunId) {
      setDeliverables([]);
      return;
    }
    window.api?.getRun?.(selectedRunId).then((res: any) => {
      if (res?.ok && res.value) {
        useRunStore.setState((s) => ({
          runHistory: s.runHistory.some((r) => r.id === res.value.id)
            ? s.runHistory.map((r) => (r.id === res.value.id ? res.value : r))
            : [res.value, ...s.runHistory],
        }));
      }
    }).catch(() => {});
    window.api?.listDeliverables?.(selectedRunId).then((res: any) => {
      if (res?.ok && Array.isArray(res.value)) {
        setDeliverables(res.value);
      } else {
        setDeliverables([]);
      }
    }).catch(() => setDeliverables([]));
  }, [selectedRunId]);

  const handleDeleteRun = async (runId: string) => {
    await window.api?.deleteRun?.(runId);
    useRunStore.setState((s) => ({
      runHistory: s.runHistory.filter((r) => r.id !== runId),
    }));
    if (selectedRunId === runId) setSelectedRunId(null);
  };

  const isAr = lang === 'ar';

  const t = (key: string): string => {
    const translations: Record<string, { ar: string; en: string }> = {
      runs_history: { ar: 'تاريخ التنفيذات', en: 'Run History' },
      no_runs: { ar: 'لا توجد مهام بعد', en: 'No tasks yet' },
      empty_runs: { ar: 'ابدأ من المقر لإنشاء أول مهمة', en: 'Start from Office to create your first run' },
      no_filtered_runs: { ar: 'لا توجد مهام مطابقة للتصفية', en: 'No matching tasks' },
      empty_filtered_runs: { ar: 'جرّب اختيار تصفية أخرى أو "الكل"', en: 'Try selecting another filter or "All"' },
      steps: { ar: 'الخطوات', en: 'Steps' },
      step: { ar: 'خطوة', en: 'Step' },
      follow_up: { ar: 'متابعة', en: 'Follow-up' },
      prompt: { ar: 'اكتب رسالتك للمتابعة...', en: 'Type your follow-up message...' },
      send: { ar: 'إرسال', en: 'Send' },
      user: { ar: 'المستخدم', en: 'User' },
      assistant: { ar: 'المساعد', en: 'Assistant' },
      system: { ar: 'النظام', en: 'System' },
      cancel: { ar: 'إلغاء', en: 'Cancel' },
      back: { ar: 'رجوع', en: 'Back' },
      all: { ar: 'الكل', en: 'All' },
      running: { ar: 'يعمل الآن', en: 'Working' },
      completed: { ar: 'مكتمل', en: 'Completed' },
      failed: { ar: 'لم تكتمل', en: 'Failed' },
      cancelled: { ar: 'تم إيقافها', en: 'Stopped' },
      pending: { ar: 'معلق', en: 'Pending' },
    };
    return translations[key]?.[isAr ? 'ar' : 'en'] || key;
  };

  const getBadgeClass = (status: string): string => {
    switch (status) {
      case 'completed':
        return 'badge ok';
      case 'running':
        return 'badge info';
      case 'failed':
        return 'badge bad';
      case 'cancelled':
        return 'badge warn';
      default:
        return 'badge';
    }
  };

  const getStatusText = (status: string): string => {
    switch (status) {
      case 'completed':
        return t('completed');
      case 'running':
        return t('running');
      case 'failed':
        return t('failed');
      case 'cancelled':
        return t('cancelled');
      default:
        return t('pending');
    }
  };

  const getAgentName = (agentId: string): string => {
    const agent = agents.find(a => a.id === agentId);
    if (!agent) return agentId;
    if (typeof agent.name === 'string') return agent.name;
    const localized = agent.name as { ar?: string; en?: string };
    return (isAr ? localized.ar : localized.en) || localized.en || localized.ar || agentId;
  };

  const handleFollowUp = async () => {
    if (!selectedRunId || !followUpPrompt.trim()) return;
    await followUp(selectedRunId, followUpPrompt);
    setFollowUpPrompt('');
  };

  const handleCancel = async (runId: string) => {
    await cancelRun(runId);
    setSelectedRunId(null);
  };

  const filteredRuns = runHistory.filter((run) =>
    statusFilter === 'all' ? true : run.status === statusFilter
  );

  const selectedRun = filteredRuns.find(r => r.id === selectedRunId);

  return (
    <div className="grid" style={{ gap: 'var(--space-5)' }}>
      {/* Page Head */}
      <div className="page-head">
        <div>
          <h1>{t('runs_history')}</h1>
        </div>
        <div className="page-actions">
          <div className="segmented">
            {(['all', 'running', 'completed', 'failed'] as const).map((filter) => (
              <button
                key={filter}
                type="button"
                aria-pressed={statusFilter === filter}
                onClick={() => setStatusFilter(filter)}
              >
                <span>{t(filter)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Run History List */}
      {filteredRuns.length === 0 ? (
        <div className="empty">
          <div className="icon">
            <Calendar size={22} />
          </div>
          <h3>{runHistory.length > 0 ? t('no_filtered_runs') : t('no_runs')}</h3>
          <p className="muted small">{runHistory.length > 0 ? t('empty_filtered_runs') : t('empty_runs')}</p>
        </div>
      ) : (
        <div className="grid cols">
          {filteredRuns.map((run) => {
            const isSelected = selectedRunId === run.id;
            const lastAgentId = run.steps?.[run.steps.length - 1]?.agentId;
            return (
              <button
                key={run.id}
                type="button"
                className="card pad-lg"
                style={{
                  textAlign: 'start',
                  borderColor: isSelected ? 'var(--focus)' : undefined,
                  background: isSelected ? 'var(--primary-soft)' : undefined,
                }}
                onClick={() => setSelectedRunId(run.id)}
              >
                <div className="row between" style={{ marginBottom: 'var(--space-2)' }}>
                  <div>
                    <strong>{getRunTitle(run)}</strong>
                    <div className="ltr muted small">{run.id.slice(0, 8)}</div>
                  </div>
                  <span className={getBadgeClass(run.status)}>{translateStatus(run.status, lang)}</span>
                </div>

                <div className="row between small muted">
                  <time
                    dateTime={run.createdAt}
                    dir={isAr ? 'rtl' : 'ltr'}
                    style={{ unicodeBidi: 'isolate' }}
                  >
                    {new Intl.DateTimeFormat(isAr ? 'ar-EG' : 'en-US', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    }).format(new Date(run.createdAt))}
                  </time>
                  <span className="badge">
                    {run.steps?.length || 0} {t('steps')}
                  </span>
                </div>

                {lastAgentId && (
                  <div className="row small muted" style={{ marginTop: 'var(--space-2)', gap: '6px' }}>
                    <User size={13} />
                    <span>{getAgentName(lastAgentId)}</span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Selected Run Detail */}
      {selectedRun && (
        <div className="card pad-lg grid" style={{ gap: 'var(--space-4)' }}>
          <div className="run-head" style={{ padding: 0, borderBottom: '1px solid var(--border)', paddingBottom: 'var(--space-3)' }}>
            <div className="grow">
              <h2 style={{ margin: 0 }}>{getRunTitle(selectedRun)}</h2>
              <div className="ltr muted small">{selectedRun.id.slice(0, 8)}</div>
            </div>
            <span className={getBadgeClass(selectedRun.status)}>{getStatusText(selectedRun.status)}</span>
            {(selectedRun.status === 'completed' || selectedRun.status === 'failed' || selectedRun.status === 'cancelled') && (
              <>
                <button
                  type="button"
                  className="btn ghost icon sm"
                  onClick={() => handleDeleteRun(selectedRun.id)}
                  title={isAr ? 'حذف' : 'Delete'}
                >
                  <Trash2 size={16} />
                </button>
                <button
                  type="button"
                  className="btn ghost icon sm"
                  onClick={() => setSelectedRunId(null)}
                  title={t('back')}
                >
                  <ChevronLeft size={16} className="flip-rtl" />
                </button>
              </>
            )}
            {selectedRun.status !== 'cancelled' && selectedRun.status !== 'completed' && (
              <button
                type="button"
                className="btn danger icon sm"
                onClick={() => handleCancel(selectedRun.id)}
                title={t('cancel')}
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>

          {/* Deliverables */}
          {deliverables.length > 0 && (
            <div className="chips">
              {deliverables.map((d) => (
                <button
                  key={d.path}
                  type="button"
                  className="chip"
                  onClick={() =>
                    window.api?.openWorkspaceFile?.({
                      companyId: activeCompany?.id || '',
                      relPath: d.path,
                    })
                  }
                >
                  <FileText size={13} />
                  <span>{d.name}</span>
                </button>
              ))}
            </div>
          )}

          {/* Steps */}
          <div className="phase">
            <div className="phase-head active">
              <span className="index">{selectedRun.steps?.length || 0}</span>
              <span>{t('steps')}</span>
              <span className="line" />
            </div>

            <div className="phase-steps single">
              {selectedRun.steps?.map((step, stepIdx) => (
                <div key={step.id} className="step">
                  <div className="step-head">
                    <span className="avatar sm" style={{ background: 'var(--accent)' }}>
                      {stepIdx + 1}
                    </span>
                    <div className="who grow">
                      <strong>{getAgentName(step.agentId)}</strong>
                      <span>
                        {t('step')} {stepIdx + 1} — {getStatusText(step.status)}
                      </span>
                    </div>
                    <span className={getBadgeClass(step.status)}>{translateStatus(step.status, lang)}</span>
                  </div>
                  {(step as any).diagnostics && (
                    <div className="small faint ltr" style={{ marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                      <span>Provider: {(step as any).diagnostics.provider}</span>
                      <span>Model: {(step as any).diagnostics.requestedModel} → {(step as any).diagnostics.actualModel}</span>
                      <span>TTFT: {(step as any).diagnostics.ttftMs}ms</span>
                      <span>Duration: {(step as any).diagnostics.durationMs}ms</span>
                      <span>Tokens: {(step as any).diagnostics.inputTokens} in / {(step as any).diagnostics.outputTokens} out</span>
                    </div>
                  )}

                  <div className="step-body">
                    {step.turns?.map((turn) => (
                      <div key={turn.id} style={{ marginBottom: 'var(--space-2)' }}>
                        <span className="label">
                          {turn.role === 'user'
                            ? t('user')
                            : turn.role === 'assistant'
                              ? t('assistant')
                              : t('system')}
                        </span>
                        <div className="md">
                          <MarkdownView content={turn.content} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Follow-up Composer */}
          <div className="composer compact">
            <textarea
              className="input"
              value={followUpPrompt}
              onChange={(e) => setFollowUpPrompt(e.target.value)}
              placeholder={t('prompt')}
              rows={3}
            />
            <div className="composer-bar">
              <span className="estimate">{t('follow_up')}</span>
              <div className="grow" />
              <button
                type="button"
                className="btn primary sm"
                onClick={handleFollowUp}
                disabled={!followUpPrompt.trim()}
              >
                <Send size={14} />
                <span>{t('send')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RunsPage;
