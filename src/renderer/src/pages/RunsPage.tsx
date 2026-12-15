import React, { useEffect, useState } from 'react';
import { Calendar, Send, ChevronLeft, Trash2, User, FileText, MessageSquare, Search } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useRunStore } from '../store/runStore';
import { getRunTitle, translateStatus } from '../../../shared/runtime-status';
import MarkdownView from '../components/MarkdownView';

function getRunTotalTokens(run: any): number {
  let total = 0;
  for (const step of run?.steps || []) {
    const d = step?.diagnostics;
    if (d) {
      total += Number(d.totalTokens ?? (Number(d.inputTokens || 0) + Number(d.outputTokens || 0)));
    }
  }
  return total;
}

const RunsPage: React.FC = () => {
  const { activeCompany, agents, lang, setActivePage } = useAppStore();
  const { runHistory, followUp, cancelRun, loadRuns, selectRun } = useRunStore();

  useEffect(() => {
    void loadRuns(activeCompany?.id);
  }, [activeCompany?.id, loadRuns]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [deliverables, setDeliverables] = useState<Array<{ name: string; path: string }>>([]);
  const [followUpPrompt, setFollowUpPrompt] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'running' | 'completed' | 'failed'>('all');
  const [agentFilter, setAgentFilter] = useState<string>('all');
  const [runQuery, setRunQuery] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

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
    const targetCompany =
      runHistory.find((r) => r.id === selectedRunId)?.companyId || activeCompany?.id || '';
    window.api?.listDeliverables?.(targetCompany).then((res: any) => {
      const rawList = Array.isArray(res?.files)
        ? res.files
        : Array.isArray(res?.value)
          ? res.value
          : [];
      setDeliverables(
        rawList.map((item: any) =>
          typeof item === 'string'
            ? { name: item.split(/[\\/]/).pop() || item, path: item }
            : { name: item.name || item.path || 'file', path: item.path || item.name || '' }
        )
      );
    }).catch(() => setDeliverables([]));
  }, [selectedRunId, activeCompany?.id]);

  const handleDeleteRun = async (runId: string) => {
    setActionError(null);
    const res = await window.api?.deleteRun?.(runId);
    if (res && res.ok === false) {
      setActionError(res.error || (lang === 'ar' ? 'تعذر حذف التنفيذ' : 'Failed to delete run'));
      return;
    }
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
    setActionError(null);
    const ok = await followUp(selectedRunId, followUpPrompt);
    if (!ok) {
      setActionError(isAr ? 'تعذر إرسال رسالة المتابعة.' : 'Failed to send follow-up.');
      return;
    }
    setFollowUpPrompt('');
  };

  const handleCancel = async (runId: string) => {
    await cancelRun(runId);
    setSelectedRunId(null);
  };

  const filteredRuns = runHistory.filter((run) => {
    if (statusFilter !== 'all' && run.status !== statusFilter) return false;
    if (agentFilter !== 'all' && !(run.steps?.some((s) => s.agentId === agentFilter))) return false;
    const q = runQuery.trim().toLowerCase();
    if (!q) return true;
    return getRunTitle(run).toLowerCase().includes(q) || run.id.toLowerCase().includes(q);
  });

  const selectedRun = filteredRuns.find(r => r.id === selectedRunId);

  const totalRunTokens = runHistory.reduce((acc, r) => acc + getRunTotalTokens(r), 0);
  const completedCount = runHistory.filter((r) => r.status === 'completed').length;
  const runningCount = runHistory.filter((r) => r.status === 'running').length;

  const launchTemplate = (seedPrompt: string) => {
    try {
      localStorage.setItem('sweet.seedPrompt', seedPrompt);
    } catch {}
    selectRun(null);
    setActivePage('office');
  };

  const handleOpenInOffice = (run: typeof runHistory[number]) => {
    const firstAgent = run.steps?.[0]?.agentId;
    if (firstAgent) {
      try { localStorage.setItem('sweet.selectedAgentId', firstAgent); } catch {}
    }
    selectRun(run);
    setActivePage('office');
  };

  return (
    <div className="grid" style={{ gap: 'var(--space-5)' }}>
      {/* Page Head */}
      {actionError && (
        <div className="card pad" style={{ borderColor: 'var(--bad)', color: 'var(--bad)' }}>
          {actionError}
        </div>
      )}
      <div className="page-head">
        <div>
          <h1>{t('runs_history')}</h1>
        </div>
        <div className="page-actions wrap" style={{ gap: 10 }}>
          <div className="search-field" style={{ minWidth: 200 }}>
            <Search size={14} />
            <input
              type="text"
              className="input"
              value={runQuery}
              onChange={(e) => setRunQuery(e.target.value)}
              placeholder={isAr ? 'ابحث في المحادثات...' : 'Search runs...'}
            />
          </div>
          {agents.length > 0 && (
            <select
              className="select"
              value={agentFilter}
              onChange={(e) => setAgentFilter(e.target.value)}
              aria-label={isAr ? 'تصفية بالوكيل' : 'Filter by agent'}
              style={{ width: 'auto', minWidth: 145, fontSize: 12 }}
            >
              <option value="all">{isAr ? 'كل الوكلاء' : 'All agents'}</option>
              {agents.map((ag) => (
                <option key={ag.id} value={ag.id}>
                  {getAgentName(ag.id)}
                </option>
              ))}
            </select>
          )}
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

      {/* V2 Compact KPI Strip */}
      <div className="v2-stats-row">
        <div className="v2-stat-card">
          <span className="k">{isAr ? 'إجمالي المهام' : 'Total Runs'}</span>
          <span className="v">{runHistory.length}</span>
        </div>
        <div className="v2-stat-card">
          <span className="k">{isAr ? 'قيد التنفيذ' : 'Working'}</span>
          <span className="v" style={{ color: 'var(--accent)' }}>{runningCount}</span>
        </div>
        <div className="v2-stat-card">
          <span className="k">{isAr ? 'مكتملة' : 'Completed'}</span>
          <span className="v" style={{ color: 'var(--ok)' }}>{completedCount}</span>
        </div>
        <div className="v2-stat-card">
          <span className="k">{isAr ? 'إجمالي التوكنز' : 'Total Tokens'}</span>
          <span className="v ltr">{totalRunTokens.toLocaleString()}</span>
        </div>
      </div>

      {/* Run History List / Master-Detail Split */}
      {filteredRuns.length === 0 ? (
        runHistory.length > 0 ? (
          <div className="empty">
            <div className="icon">
              <Calendar size={22} />
            </div>
            <h3>{t('no_filtered_runs')}</h3>
            <p className="muted small">{t('empty_filtered_runs')}</p>
          </div>
        ) : (
          <div className="v2-split-runs">
            <div className="empty" style={{ minHeight: 280, justifyContent: 'center' }}>
              <div className="icon">
                <Calendar size={22} />
              </div>
              <h3>{t('no_runs')}</h3>
              <p className="muted small">{t('empty_runs')}</p>
              <button
                type="button"
                className="btn primary sm"
                style={{ marginTop: 10 }}
                onClick={() => setActivePage('office')}
              >
                <MessageSquare size={14} />
                <span>{isAr ? 'فتح المكتب وبدء أول مهمة' : 'Open Office & Start First Run'}</span>
              </button>
            </div>
            <div className="card pad-lg" style={{ display: 'grid', gap: 10 }}>
              <div className="row between">
                <strong style={{ fontSize: 13.5 }}>{isAr ? '🚀 قوالب تشغيل بضغطة واحدة' : '🚀 One-Click Launch Templates'}</strong>
                <span className="badge">{isAr ? 'جاهز للتنفيذ' : 'Ready'}</span>
              </div>
              {[
                {
                  title: isAr ? '🎬 إنتاج فيديو ريلز 9:16 كامل' : '🎬 Produce 9:16 Motion Reel',
                  sub: isAr ? 'كاتب المحتوى ← المصمم والفيديو ← المراجع الناقد' : 'Writer → Designer & Video → Critic',
                  seed: isAr ? 'اعمل فيديو ريلز 9:16 احترافي (سكربت + مشاهد + دمج MP4) عن: ' : 'Create a complete 9:16 vertical motion reel about: ',
                },
                {
                  title: isAr ? '📊 بحث ومقارنة موثّقة بالمصادر' : '📊 Verified Research & Comparison',
                  sub: isAr ? 'الباحث ← المحلل ← مدقق الحقائق' : 'Researcher → Analyst → Fact Checker',
                  seed: isAr ? 'ابحث واعمل مقارنة شاملة بالأرقام والمصادر وتوصية نهائية حول: ' : 'Research and compare options with verified sources for: ',
                },
                {
                  title: isAr ? '💻 تنفيذ ميزة برمجية مع اختبار' : '💻 Build & Test Code Feature',
                  sub: isAr ? 'المدير التنفيذي ← مهندس البرمجيات ← المراجع' : 'CEO → Software Engineer → Critic',
                  seed: isAr ? 'صمّم ونفّذ التعديل البرمجي التالي بشكل نظيف مع التحقق من الاختبارات: ' : 'Design and implement this feature cleanly with tests: ',
                },
                {
                  title: isAr ? '📣 خطة إطلاق وتسويق ومحتوى' : '📣 Launch & Marketing Campaign',
                  sub: isAr ? 'استراتيجي التسويق ← كاتب المحتوى ← المصمم' : 'Marketing Strategist → Writer → Designer',
                  seed: isAr ? 'ضع خطة إطلاق وتسويق عملية مع محتوى جاهز للنشر لـ: ' : 'Create a practical launch and marketing plan for: ',
                },
              ].map((tpl) => (
                <button
                  key={tpl.title}
                  type="button"
                  className="v2-launch-card"
                  onClick={() => launchTemplate(tpl.seed)}
                >
                  <strong style={{ fontSize: 12.5 }}>{tpl.title}</strong>
                  <span className="muted small">{tpl.sub}</span>
                </button>
              ))}
            </div>
          </div>
        )
      ) : (
        <div className={selectedRun ? 'v2-split-runs' : undefined}>
        <div style={{ display: 'grid', gap: 8 }}>
          {filteredRuns.map((run) => {
            const isSelected = selectedRunId === run.id;
            const lastAgentId = run.steps?.[run.steps.length - 1]?.agentId;
            const totalTokens = getRunTotalTokens(run);
            return (
              <div
                key={run.id}
                className="card"
                style={{
                  padding: '10px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                  borderColor: isSelected ? 'var(--focus)' : undefined,
                  background: isSelected ? 'var(--primary-soft)' : undefined,
                }}
              >
                <button
                  type="button"
                  onClick={() => setSelectedRunId(run.id)}
                  style={{
                    flex: '1 1 260px',
                    minWidth: 0,
                    background: 'transparent',
                    border: 'none',
                    color: 'inherit',
                    textAlign: 'start',
                    cursor: 'pointer',
                    padding: 0,
                    display: 'grid',
                    gap: 4,
                  }}
                >
                  <div className="row" style={{ gap: 8, minWidth: 0 }}>
                    <span className={getBadgeClass(run.status)} style={{ flexShrink: 0 }}>
                      {translateStatus(run.status, lang)}
                    </span>
                    <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {getRunTitle(run)}
                    </strong>
                    <span className="ltr muted small" style={{ flexShrink: 0 }}>{run.id.slice(0, 8)}</span>
                  </div>
                  <div className="row wrap small muted" style={{ gap: 10 }}>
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
                    {lastAgentId && (
                      <span className="row" style={{ gap: 4 }}>
                        <User size={12} />
                        <span>{getAgentName(lastAgentId)}</span>
                      </span>
                    )}
                    <span>{run.steps?.length || 0} {t('steps')}</span>
                    {totalTokens > 0 && <span className="ltr">{totalTokens.toLocaleString()} tok</span>}
                  </div>
                </button>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => handleOpenInOffice(run)}
                  title={isAr ? 'فتح في الشات' : 'Open in Chat'}
                >
                  <MessageSquare size={14} />
                  <span>{isAr ? 'فتح' : 'Open'}</span>
                </button>
              </div>
            );
          })}
        </div>

      {/* Selected Run Detail */}
      {selectedRun && (
        <div className="card pad-lg grid" style={{ gap: 'var(--space-4)' }}>
          <div className="run-head" style={{ padding: 0, borderBottom: '1px solid var(--border)', paddingBottom: 'var(--space-3)' }}>
            <div className="grow">
              <h2 style={{ margin: 0 }}>{getRunTitle(selectedRun)}</h2>
              <div className="ltr muted small">{selectedRun.id.slice(0, 8)}</div>
            </div>
            <span className={getBadgeClass(selectedRun.status)}>{getStatusText(selectedRun.status)}</span>
            <button
              type="button"
              className="btn primary sm"
              onClick={() => handleOpenInOffice(selectedRun)}
            >
              <MessageSquare size={14} />
              <span>{isAr ? 'استكمال في المكتب' : 'Continue in Office'}</span>
            </button>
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
      )}
    </div>
  );
};

export default RunsPage;
