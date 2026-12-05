export interface RuntimeStatusItem {
  available: boolean;
  badge: string;
  instruction: string;
}

export interface RuntimeStatusSummary {
  node: RuntimeStatusItem;
  python: RuntimeStatusItem;
}

export function describeRuntimeStatus(
  runtime: { node?: string | null; python?: string | null; ffmpeg?: string | null },
  isAr: boolean
): RuntimeStatusSummary {
  const hasNode = Boolean(runtime.node);
  const hasPython = Boolean(runtime.python);

  return {
    node: hasNode
      ? {
          available: true,
          badge: String(runtime.node),
          instruction: isAr
            ? 'Node.js متاح على الجهاز لتشغيل سكربتات JavaScript.'
            : 'System Node.js is available for JavaScript skill scripts.',
        }
      : {
          available: false,
          badge: isAr ? 'غير متوفر' : 'Missing',
          instruction: isAr
            ? 'يتطلب تشغيل سكربتات JavaScript تثبيت Node.js من https://nodejs.org/ وإضافته إلى PATH ثم إعادة تشغيل التطبيق.'
            : 'Node.js is required for JavaScript skill scripts. Install Node.js from https://nodejs.org/, add it to PATH, and restart the app.',
        },
    python: hasPython
      ? {
          available: true,
          badge: String(runtime.python),
          instruction: isAr
            ? 'Python متاح على الجهاز للتعليق الصوتي والتفريغ وسكربتات Python.'
            : 'System Python is available for voiceover, transcription, and Python skill scripts.',
        }
      : {
          available: false,
          badge: isAr ? 'غير متوفر' : 'Missing',
          instruction: isAr
            ? 'يتطلب تشغيل سكربتات Python تثبيت Python من https://www.python.org/ وإضافته إلى PATH ثم إعادة تشغيل التطبيق.'
            : 'Python is required for Python skill scripts. Install Python from https://www.python.org/, add it to PATH, and restart the app.',
        },
  };
}

const STATUS_LABELS: Record<string, { ar: string; en: string }> = {
  running: { ar: 'قيد التنفيذ', en: 'Running' },
  done: { ar: 'مكتمل', en: 'Done' },
  completed: { ar: 'مكتمل', en: 'Completed' },
  error: { ar: 'خطأ', en: 'Error' },
  failed: { ar: 'فشل', en: 'Failed' },
  awaiting: { ar: 'بانتظار موافقتك', en: 'Waiting for your approval' },
  denied: { ar: 'مرفوض', en: 'Denied' },
  cancelled: { ar: 'تم الإلغاء', en: 'Cancelled' },
  pending: { ar: 'معلق', en: 'Pending' },
  stopped: { ar: 'متوقف', en: 'Stopped' },
};

export function translateStatus(status: string, lang: 'ar' | 'en'): string {
  const key = String(status || '').toLowerCase();
  const entry = STATUS_LABELS[key];
  if (entry) return entry[lang];
  return lang === 'ar' ? 'غير معروف' : status || 'Unknown';
}

export function getRunTitle(run: {
  id: string;
  prompt?: string;
  steps?: Array<{ turns?: Array<{ role: string; content: string }> }>;
}, maxLen = 40): string {
  const raw =
    run.prompt ||
    run.steps?.[0]?.turns?.find((t) => t.role === 'user')?.content ||
    '';
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean) return run.id.slice(0, 8);
  return clean.length > maxLen ? `${clean.slice(0, maxLen)}...` : clean;
}
