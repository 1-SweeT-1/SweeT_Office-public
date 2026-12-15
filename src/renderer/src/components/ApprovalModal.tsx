import React, { useState } from 'react';
import { X, Users, Shield, AlertCircle } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useRunStore } from '../store/runStore';
import { ApprovalRequest } from '@shared/types';

interface ApprovalModalProps {
  approval: ApprovalRequest;
  onClose: () => void;
}

const ApprovalModal: React.FC<ApprovalModalProps> = ({ approval, onClose }) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const { lang } = useAppStore();

  const isAr = lang === 'ar';

  const handleDecision = async (decision: 'approve-always' | 'approve-once' | 'deny') => {
    setIsProcessing(true);
    try {
      if (typeof window?.api?.respondApproval !== 'undefined') {
        const apiDecision =
          decision === 'deny' ? 'deny' : decision === 'approve-always' ? 'allow-run' : 'approve';
        await window.api.respondApproval(approval.id, apiDecision);
      }
      useRunStore.getState().onApprovalDismiss(approval.id);
      onClose();
    } catch (e) {
      console.error('Failed to handle approval:', e);
    } finally {
      setIsProcessing(false);
    }
  };

  const t = (key: string): string => {
    const translations: Record<string, { ar: string; en: string }> = {
      tool_approval: { ar: 'موافقة على استخدام أداة', en: 'Tool Approval Request' },
      agent_approval: { ar: 'موافقة على استخدام الوكيل', en: 'Agent Approval Request' },
      approve: { ar: 'موافق', en: 'Approve' },
      approve_always: { ar: 'سماح لباقي المهمة', en: 'Allow for this task' },
      deny: { ar: 'رفض', en: 'Deny' },
      reason: { ar: 'السبب', en: 'Reason' },
      details: { ar: 'التفاصيل', en: 'Details' },
      expires: { ar: 'ينتهي في', en: 'Expires in' },
      cancel: { ar: 'إلغاء', en: 'Cancel' },
      awaiting: { ar: 'ينتظر موافقتك', en: 'Waiting for your approval' },
    };
    return translations[key]?.[isAr ? 'ar' : 'en'] || key;
  };

  const getTypeName = (): string => {
    return approval.type === 'tool'
      ? isAr ? 'أداة' : 'Tool'
      : isAr ? 'وكيل' : 'Agent';
  };

  const isTrusted = (entityId: string): boolean => {
    const trustedAgents = ['assistant-agent', 'researcher-agent', 'reviewer-agent'];
    const trustedTools = ['read_file', 'web_search'];

    if (Boolean((approval.details as any)?.manifestVerified)) return true;
    if (trustedAgents.includes(entityId)) return true;
    if (approval.type === 'tool' && trustedTools.some(tool => entityId.includes(tool))) return true;
    return false;
  };

  const trusted = isTrusted(approval.entityId);

  return (
    <div className="overlay" style={{ zIndex: 9999 }} onClick={onClose}>
      <div className="modal narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{t(approval.type === 'tool' ? 'tool_approval' : 'agent_approval')}</h2>
          <button
            type="button"
            className="btn ghost icon sm"
            onClick={onClose}
            title={t('cancel')}
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="approval">
            <div className="row between">
              <div className="row" style={{ gap: '8px' }}>
                {approval.type === 'tool' ? <Shield size={17} /> : <Users size={17} />}
                <strong>
                  {getTypeName()}: <span className="ltr">{approval.entityId}</span>
                </strong>
              </div>
              <span className="badge warn">{t('awaiting')}</span>
            </div>

            {!trusted && (
              <div className="row small" style={{ gap: '6px' }}>
                <AlertCircle size={15} />
                <span>
                  {isAr ? 'غير موثوق - تتطلب موافقة يدوية' : 'Not trusted - requires manual approval'}
                </span>
              </div>
            )}

            {approval.reason && (
              <div className="field">
                <span className="label">{t('reason')}</span>
                <p className="small">
                  {(() => {
                    if (!isAr) return approval.reason;
                    const mFresh = /^Fresh approval required after reading untrusted content:\s*(.+)$/.exec(approval.reason);
                    if (mFresh) return `مطلوب موافقة جديدة بعد قراءة محتوى غير موثوق: ${mFresh[1]}`;
                    const mReq = /^Approval required to run\s+(.+)$/.exec(approval.reason);
                    if (mReq) return `مطلوب موافقة لتشغيل الأداة ${mReq[1]}`;
                    return approval.reason;
                  })()}
                </p>
              </div>
            )}

            {approval.details && (
              <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
                {!(approval.details as any).host && (approval.details as any).path && (
                  <div className="field">
                    <span className="label">{isAr ? 'الملف' : 'File'}</span>
                    <div className="small ltr">
                      {(approval.details as any).path}
                      {typeof (approval.details as any).size === 'number'
                        ? ` (${(approval.details as any).size} bytes)`
                        : ''}
                    </div>
                  </div>
                )}

                {typeof (approval.details as any).preview === 'string' && (approval.details as any).preview.length > 0 && (
                  <div className="field">
                    <span className="label">{isAr ? 'معاينة المحتوى' : 'Content Preview'}</span>
                    <pre className="ltr" style={{ maxHeight: 160, overflow: 'auto', margin: 0, whiteSpace: 'pre-wrap' }}>
                      {(approval.details as any).preview}
                    </pre>
                  </div>
                )}
                {(approval.details as any).host && (
                  <div className="field">
                    <span className="label">{isAr ? 'وجهة الرفع' : 'Destination Host'}</span>
                    <div className="small ltr">
                      {(approval.details as any).host}
                      {(approval.details as any).path ? ` · ${(approval.details as any).path}` : ''}
                      {typeof (approval.details as any).size === 'number'
                        ? ` (${(approval.details as any).size} bytes)`
                        : ''}
                    </div>
                  </div>
                )}

                {(approval.details as any).command && (
                  <div className="field">
                    <span className="label">{isAr ? 'الأمر والمعاملات' : 'Command & Arguments'}</span>
                    <pre
                      className="ltr"
                      style={{
                        margin: 0,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                        maxHeight: 140,
                        overflow: 'auto',
                      }}
                    >
                      {(approval.details as any).command}{' '}
                      {((approval.details as any).commandArgs || []).join(' ')}
                    </pre>
                  </div>
                )}

                {(approval.details as any).scriptHash && (
                  <div className="small faint ltr">
                    SHA-256: {(approval.details as any).scriptHash}
                  </div>
                )}

                {(approval.details as any).scriptContent && (
                  <div className="field">
                    <span className="label">
                      {isAr ? 'محتوى السكربت' : 'Script Source'}
                      {(approval.details as any).scriptTruncated
                        ? isAr
                          ? ' (تم القص عند 20 KB)'
                          : ' (Truncated at 20 KB)'
                        : ''}
                    </span>
                    <pre className="ltr" style={{ maxHeight: 220, overflow: 'auto', margin: 0 }}>
                      {(approval.details as any).scriptContent}
                    </pre>
                  </div>
                )}

                <details>
                  <summary className="small muted" style={{ cursor: 'pointer' }}>
                    {t('details')}
                  </summary>
                  <pre style={{ marginTop: 'var(--space-2)' }}>
                    {JSON.stringify(approval.details, null, 2)}
                  </pre>
                </details>
              </div>
            )}

            {approval.expiresAt && (
              <div className="small faint">
                {t('expires')}:{' '}
                {new Date(approval.expiresAt).toLocaleString(isAr ? 'ar-EG' : 'en-US')}
              </div>
            )}
          </div>
        </div>

        <div className="modal-foot">
          <button
            type="button"
            className="btn danger"
            onClick={() => handleDecision('deny')}
            disabled={isProcessing}
          >
            {t('deny')}
          </button>

          {!(trusted && approval.entityId === 'read_file') && (
            <button
              type="button"
              className="btn ghost"
              onClick={() => handleDecision('approve-always')}
              disabled={isProcessing}
            >
              {t('approve_always')}
            </button>
          )}

          <button
            type="button"
            className="btn primary"
            onClick={() => handleDecision('approve-once')}
            disabled={isProcessing}
          >
            {t('approve')} {isAr ? 'مرة واحدة' : '(Once)'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ApprovalModal;
