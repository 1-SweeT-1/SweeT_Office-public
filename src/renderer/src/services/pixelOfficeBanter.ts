// Live Qwen3-8B Ambient Banter + Customizable Tone & Project Topics + Fallback Bank
export type BanterTone = 'casual' | 'pro' | 'silent';

export interface BanterSettings {
  tone: BanterTone;
  customTopics: string;
}

export interface BanterPair {
  a: string;
  b: string;
  moodA?: 'happy' | 'excited' | 'focused' | 'stressed' | 'tired' | 'annoyed';
  moodB?: 'happy' | 'excited' | 'focused' | 'stressed' | 'tired' | 'annoyed';
}

const STORAGE_KEY = 'sweet.pixelBanterSettings.v1';

export function loadBanterSettings(): BanterSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        tone: parsed.tone === 'pro' || parsed.tone === 'silent' ? parsed.tone : 'casual',
        customTopics: typeof parsed.customTopics === 'string' ? parsed.customTopics : '',
      };
    }
  } catch {}
  return { tone: 'casual', customTopics: '' };
}

export function saveBanterSettings(s: BanterSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {}
}

export const FALLBACK_BANTER_CASUAL: BanterPair[] = [
  { a: 'شربت قهوتك ولا لسه؟ ☕', b: 'لسه واخد إسبرسو — طاقتي رجعت 100%!', moodA: 'happy', moodB: 'excited' },
  { a: 'الريلز الجديد طلع نار 🔥', b: 'تسلم! لسه هنظبط الفونت في المونتاج', moodA: 'excited', moodB: 'happy' },
  { a: 'Qwen3 سريع النهاردة ⚡', b: 'أيوه بعد ظبط الفرامل مفيش أي لووب!', moodA: 'happy', moodB: 'excited' },
  { a: 'ولا حد بيخش في الحيطان خلاص 😂', b: 'كله ماشي من الأبواب بالمسطرة 🕹️', moodA: 'happy', moodB: 'happy' },
  { a: 'مطلع القطط الفطسانة صاحي النهاردة 👀', b: 'ربنا يستر… ده بيلاحظ فرق 2 بكسل!', moodA: 'stressed', moodB: 'stressed' },
  { a: 'عندنا فكرة هوك جامدة للحلقة الجاية 💡', b: 'ابعتهالي نكتب السكريبت سوا دلوقتي', moodA: 'excited', moodB: 'happy' },
  { a: 'الكود عدّى كل التيستات من أول مرة ✅', b: 'عاش يا بشمهندس! استاهلوا بريك قهوة', moodA: 'excited', moodB: 'happy' },
  { a: 'الرادار جاب مصادر طازة للموضوع ده 🌐', b: 'ممتاز، هخلّي كاشف الهبد يراجع الأرقام', moodA: 'happy', moodB: 'focused' },
  { a: 'الألوان في التصميم الجديد رايقة أوي 🎨', b: 'جربنا باليت أهدى وطلعت أحلى بكتير', moodA: 'excited', moodB: 'happy' },
  { a: 'بتاع التريند لقط هاشتاج طالع صاروخ 🚀', b: 'يلا نلحق نطلع عليه ريلز قبل ما يبرد!', moodA: 'excited', moodB: 'excited' },
  { a: 'السيرفر المحلي حرارته زي الفل 🖥️', b: 'طالما 127.0.0.1 أخضر إحنا في الأمان', moodA: 'happy', moodB: 'happy' },
  { a: 'كاشف الهبد قفش رقم غلط قبل النشر 🕵️', b: 'ده دوره الأساسي — ولا غلطة تعدي!', moodA: 'excited', moodB: 'focused' },
];

export const FALLBACK_BANTER_PRO: BanterPair[] = [
  { a: 'راجعت مخرجات المهمة الأخيرة؟', b: 'نعم، جاهزة للاعتماد والتسليم الآن.', moodA: 'focused', moodB: 'happy' },
  { a: 'أداء الخادم المحلي مستقر تماماً اليوم.', b: 'ممتاز، زمن الاستجابة ضمن الهدف المطلوب.', moodA: 'focused', moodB: 'happy' },
  { a: 'نحتاج تنسيقاً سريعاً قبل التحديث القادم.', b: 'موافق، سأجهّز النقاط الأساسية في الاجتماع.', moodA: 'focused', moodB: 'focused' },
  { a: 'تم التحقق من دقة البيانات والمصادر.', b: 'عمل رائع، يمكننا الانتقال لمرحلة التنفيذ.', moodA: 'happy', moodB: 'focused' },
];

let lastLiveFetchTs = 0;

export function pickFallbackBanter(tone: BanterTone = 'casual'): BanterPair {
  const pool = tone === 'pro' ? FALLBACK_BANTER_PRO : FALLBACK_BANTER_CASUAL;
  return pool[Math.floor(Math.random() * pool.length)];
}

export async function generateLiveBanter(opts: {
  nameA: string;
  nameB: string;
  recentPrompt?: string;
  baseUrl?: string;
  model?: string;
  isRunning?: boolean;
  tone?: BanterTone;
  customTopics?: string;
  force?: boolean;
}): Promise<BanterPair | null> {
  const tone = opts.tone || 'casual';
  if (tone === 'silent') return null;

  const now = Date.now();
  if (opts.isRunning || (!opts.force && now - lastLiveFetchTs < 75_000)) {
    return pickFallbackBanter(tone);
  }
  const baseUrl = (opts.baseUrl || 'http://127.0.0.1:8888/v1').replace(/\/+$/, '');
  const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost|0\.0\.0\.0)(:\d+)?/i.test(baseUrl);
  if (!isLocal) return pickFallbackBanter(tone);

  lastLiveFetchTs = now;
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 5500);

  try {
    const styleInstr =
      tone === 'pro'
        ? 'اكتب حواراً قصيراً ومهنياً وهادئاً بالعربية الفصحى البسيطة بين زميلين في فريق تقني.'
        : 'اكتب حوار قصير جداً وطريف بالعامية المصرية الخفيفة بين زميلين في مكتب تقني.';
    const topicPart = opts.customTopics?.trim()
      ? `ركز على أحد هذه المواضيع المخصصة: "${opts.customTopics.trim().slice(0, 90)}".`
      : opts.recentPrompt
        ? `آخر موضوع في المكتب: "${opts.recentPrompt.slice(0, 70)}".`
        : 'المكتب في استراحة سريعة بين المهام.';

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        model: opts.model || 'unsloth/Qwen3-VL-8B-Instruct-GGUF',
        max_tokens: 64,
        temperature: 0.85,
        presence_penalty: 0.45,
        messages: [
          {
            role: 'system',
            content:
              styleInstr +
              ' أعد النتيجة في سطرين فقط بدون أي مقدمات:\nA: <جملة قصيرة لا تزيد عن 8 كلمات>\nB: <رد قصير لا يزيد عن 8 كلمات>',
          },
          {
            role: 'user',
            content: `A هو "${opts.nameA}" وB هو "${opts.nameB}". ${topicPart}`,
          },
        ],
      }),
    });

    if (!res.ok) return pickFallbackBanter(tone);
    const data = await res.json();
    const raw: string = (data?.choices?.[0]?.message?.content || '')
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .trim();

    const mA = raw.match(/A\s*[:：\-]\s*(.+)/i);
    const mB = raw.match(/B\s*[:：\-]\s*(.+)/i);
    if (mA && mB) {
      const a = mA[1].replace(/["«»]/g, '').trim().slice(0, 62);
      const b = mB[1].replace(/["«»]/g, '').trim().slice(0, 62);
      if (a.length >= 4 && b.length >= 4) {
        return { a, b, moodA: 'happy', moodB: 'excited' };
      }
    }
    return pickFallbackBanter(tone);
  } catch {
    return pickFallbackBanter(tone);
  } finally {
    window.clearTimeout(timer);
  }
}
