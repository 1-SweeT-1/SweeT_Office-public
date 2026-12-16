import React, { useEffect, useRef, useState } from 'react';

type StudioMood = 'focused' | 'happy' | 'stressed' | 'excited' | 'annoyed';
type StudioDir = 'front' | 'back' | 'left' | 'right';

interface PixelStudioPreviewProps {
  agentId?: string;
  agentName?: string;
  shirtColor?: string;
  jacketColor?: string;
  hairColor?: string;
  skinTone?: string;
  accessory?: string;
  designPrompt?: string;
}

const SPRITE_KEY = 'sweet.customSpriteSheets.v1';

function normName(s: string): string {
  return s.replace(/[أإآ]/g, 'ا').replace(/\s+/g, ' ').trim();
}

const NAME_TO_ID: Record<string, string> = {
  'المايسترو': 'ceo',
  'ايدي اليمين': 'assistant',
  'إيدي اليمين': 'assistant',
  'البشمهندس': 'engineer',
  'المصمم والفيديو': 'designer',
  'الرادار': 'researcher',
  'العقل': 'analyst',
  'كاتب المحتوى': 'writer',
  'بتاع التريند': 'marketer',
  'مطلع القطط الفطسانة': 'critic',
  'كاشف الهبد': 'factchecker',
};

const MOODS: Array<{ id: StudioMood; emoji: string; label: string }> = [
  { id: 'focused', emoji: '🧐', label: 'عادي' },
  { id: 'happy', emoji: '😊', label: 'فرحان' },
  { id: 'stressed', emoji: '😰', label: 'مضغوط' },
  { id: 'excited', emoji: '🤩', label: 'متحمس' },
  { id: 'annoyed', emoji: '😠', label: 'متعصب' },
];

const DIRS: Array<{ id: StudioDir; label: string }> = [
  { id: 'front', label: 'أمامي' },
  { id: 'back', label: 'خلفي' },
  { id: 'left', label: 'يسار' },
  { id: 'right', label: 'يمين' },
];

function readMap(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(SPRITE_KEY) || '{}'); } catch { return {}; }
}

function saveMap(map: Record<string, string>) {
  try {
    localStorage.setItem(SPRITE_KEY, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent('sweet-custom-sprite-changed'));
  } catch (err) {
    console.warn('Could not save custom sprite:', err);
  }
}

function processSpriteDataUrl(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxW = 384;
      const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
      const w = Math.max(64, Math.round(img.naturalWidth * scale));
      const h = Math.max(16, Math.round(img.naturalHeight * scale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) { resolve(dataUrl); return; }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, w, h);

      const imgData = ctx.getImageData(0, 0, w, h);
      const d = imgData.data;
      const r0 = d[0], g0 = d[1], b0 = d[2], a0 = d[3];
      const isWhiteBg = a0 > 240 && r0 > 235 && g0 > 235 && b0 > 235;
      const isGreenBg = a0 > 240 && g0 > 185 && r0 < 100 && b0 < 100;
      if (isWhiteBg || isGreenBg) {
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i], g = d[i + 1], b = d[i + 2];
          if (isWhiteBg && r > 232 && g > 232 && b > 232) d[i + 3] = 0;
          else if (isGreenBg && g > 170 && r < 115 && b < 115 && g - Math.max(r, b) > 55) d[i + 3] = 0;
        }
        ctx.putImageData(imgData, 0, 0);
      }
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function px(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string) {
  c.fillStyle = col;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawDefaultSprite(
  c: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  P: number,
  dir: StudioDir,
  shirt: string,
  pants: string,
  hair: string,
  skin: string
) {
  const ink = '#18181b';
  const isSide = dir === 'left' || dir === 'right';
  const flip = dir === 'left' ? -1 : 1;
  px(c, cx - (isSide ? 4 : 5) * P, baseY - P, (isSide ? 8 : 10) * P, 2 * P, 'rgba(0,0,0,0.35)');
  if (isSide) {
    px(c, cx - 2.5 * P, baseY - 4 * P, 5 * P, 4 * P, ink);
    px(c, cx - 1.5 * P, baseY - 4 * P, 3 * P, 3 * P, pants);
    px(c, cx - 4 * P, baseY - 10 * P, 8 * P, 7 * P, ink);
    px(c, cx - 3 * P, baseY - 9 * P, 6 * P, 5 * P, shirt);
    px(c, cx - 1 * P, baseY - 9 * P, 2.5 * P, 5 * P, ink);
    px(c, cx - 0.5 * P, baseY - 8 * P, 1.5 * P, 3 * P, shirt);
  } else {
    px(c, cx - 4 * P, baseY - 4 * P, 3 * P, 4 * P, ink);
    px(c, cx - 3 * P, baseY - 4 * P, 2 * P, 3 * P, pants);
    px(c, cx + 1 * P, baseY - 4 * P, 3 * P, 4 * P, ink);
    px(c, cx + 1 * P, baseY - 4 * P, 2 * P, 3 * P, pants);
    px(c, cx - 5 * P, baseY - 10 * P, 10 * P, 7 * P, ink);
    px(c, cx - 4 * P, baseY - 9 * P, 8 * P, 5 * P, shirt);
    px(c, cx - 7 * P, baseY - 9 * P, 2 * P, 5 * P, ink);
    px(c, cx - 6 * P, baseY - 8 * P, 1 * P, 3 * P, shirt);
    px(c, cx + 5 * P, baseY - 9 * P, 2 * P, 5 * P, ink);
    px(c, cx + 5 * P, baseY - 8 * P, 1 * P, 3 * P, shirt);
  }
  const hy = baseY - 18 * P;
  px(c, cx - 5 * P, hy, 10 * P, 9 * P, ink);
  if (dir === 'back') {
    px(c, cx - 4 * P, hy + P, 8 * P, 7 * P, hair);
    px(c, cx - 2 * P, hy + 7.5 * P, 4 * P, 0.8 * P, skin);
    return;
  }
  px(c, cx - 4 * P, hy + P, 8 * P, 7 * P, skin);
  px(c, cx - 4 * P, hy + P, 8 * P, 2.5 * P, hair);
  if (isSide) {
    if (dir === 'right') px(c, cx - 4 * P, hy + 2 * P, 3.2 * P, 5.5 * P, hair);
    else px(c, cx + 0.8 * P, hy + 2 * P, 3.2 * P, 5.5 * P, hair);
    px(c, cx + flip * 1.8 * P - 0.6 * P, hy + 4.3 * P, 1.3 * P, 1.4 * P, ink);
    return;
  }
  px(c, cx - 2.6 * P, hy + 4.3 * P, 1.2 * P, 1.3 * P, ink);
  px(c, cx + 1.4 * P, hy + 4.3 * P, 1.2 * P, 1.3 * P, ink);
  px(c, cx - 1.1 * P, hy + 6.4 * P, 2.2 * P, 0.7 * P, ink);
}

function buildSpritePrompt(notes: string): string {
  return [
    'STEP 1 — IDENTIFY & VERIFY FIRST (ZERO GUESSING):',
    'Inspect the uploaded reference image carefully. If it depicts a known anime, game, movie, or real character, identify their EXACT canonical appearance from all angles (hairstyle including back hair/bun/ponytail/length, front bangs, mustache/beard if any, exact eye color, skin tone, and iconic outfit/jacket/pants/boots). If it is an original person/OC, faithfully preserve every visible detail without inventing random accessories or changing colors. NEVER guess or hallucinate.',
    '',
    'STEP 2 — GENERATE 2x4 16-BIT PIXEL ART RPG SPRITE SHEET (16:9, TRANSPARENT PNG):',
    'Classic 16-bit top-down 2D RPG chibi pixel art (1:1 head-to-body ratio, blocky low-res pixel clusters, sharp 1px #18181b dark outline, flat solid pixel colors, ZERO anti-aliasing, ZERO blur, ZERO gradients, ZERO 3D shading). Clean office-ready full body (no weapons, blood, or wounds).',
    notes ? ('EXTRA USER NOTES: ' + notes) : '',
    'EXACT 2 ROWS x 4 COLUMNS GRID (all 8 sprites identical height, aligned baselines, evenly spaced, NO text, NO grid lines, NO floor shadows, pure transparent background):',
    'ROW 1 (Directions — neutral/focused face): [1] Front facing camera | [2] Back facing away (accurate back hair/outfit) | [3] Left side profile facing left | [4] Right side profile facing right.',
    'ROW 2 (Front view facing camera with 4 distinct readable pixel expressions): [1] Happy warm smiling | [2] Stressed wide panicked eyes + blue pixel sweat drop | [3] Excited bright starry eyes + big grin | [4] Annoyed furrowed angry brows + red pixel anger mark.',
  ].filter(Boolean).join('\n');
}

const PixelStudioPreview: React.FC<PixelStudioPreviewProps> = ({
  agentId,
  agentName,
  shirtColor = '#4f5bd5',
  jacketColor = '#1e293b',
  hairColor = '#18181b',
  skinTone = '#f3c6a5',
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mood, setMood] = useState<StudioMood>('focused');
  const [notes, setNotes] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [resolvedKey, setResolvedKey] = useState<{ id?: string; name?: string }>({ id: agentId, name: agentName });
  const [customSheet, setCustomSheet] = useState<string | null>(null);

  useEffect(() => {
    let id = agentId;
    let name = agentName;
    if (!id && !name && rootRef.current) {
      let el: HTMLElement | null = rootRef.current;
      let modalRoot: HTMLElement | null = null;
      while (el && el !== document.body) {
        if (el.textContent && el.textContent.includes('تعديل الوكيل')) { modalRoot = el; break; }
        el = el.parentElement;
      }
      if (modalRoot) {
        const headerCandidates = Array.from(modalRoot.querySelectorAll('h1, h2, h3, span, div, strong'));
        const titleEl = headerCandidates.find((n) => n.textContent?.trim() === 'تعديل الوكيل');
        const headerRow = titleEl?.parentElement || modalRoot;
        const headerText = normName(headerRow.textContent || '');
        for (const [arName, mappedId] of Object.entries(NAME_TO_ID)) {
          if (headerText.includes(normName(arName))) { id = mappedId; name = normName(arName); break; }
        }
        if (!name && titleEl?.parentElement) {
          const sibling = Array.from(titleEl.parentElement.children).find(
            (ch) => ch !== titleEl && ch.textContent && ch.textContent.trim().length > 1 && ch.textContent.trim().length < 40 && ch.textContent.trim() !== '×'
          );
          if (sibling?.textContent) name = normName(sibling.textContent);
        }
      }
    }
    const cleanName = name ? normName(name) : undefined;
    if (!id && cleanName) {
      for (const [arName, mappedId] of Object.entries(NAME_TO_ID)) {
        if (normName(arName) === cleanName) { id = mappedId; break; }
      }
    }
    setResolvedKey({ id, name: cleanName });
    const sMap = readMap();
    setCustomSheet((id && sMap[id]) || (cleanName && sMap['name:' + cleanName]) || null);
  }, [agentId, agentName]);

  useEffect(() => {
    const c = canvasRef.current?.getContext('2d');
    if (!c) return;
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, 440, 100);
    c.fillStyle = '#0e1018';
    c.fillRect(0, 0, 440, 100);

    if (customSheet) {
      const img = new Image();
      img.onload = () => {
        c.imageSmoothingEnabled = false;
        c.clearRect(0, 0, 440, 100);
        c.fillStyle = '#0e1018';
        c.fillRect(0, 0, 440, 100);
        const isTwoRow = img.naturalWidth / img.naturalHeight < 1.85;
        const fw = img.naturalWidth / 4;
        const fh = isTwoRow ? img.naturalHeight / 2 : img.naturalHeight;
        const drawH = 70;
        const drawW = Math.min(92, Math.round((fw / fh) * drawH));
        const moodColMap: Partial<Record<StudioMood, number>> = { happy: 0, stressed: 1, excited: 2, annoyed: 3 };

        DIRS.forEach((d, i) => {
          const cx = 55 + i * 110;
          let sx = i * fw, sy = 0;
          if (isTwoRow && i === 0 && moodColMap[mood] !== undefined) {
            sx = (moodColMap[mood] as number) * fw;
            sy = fh;
          }
          c.drawImage(img, sx, sy, fw, fh, Math.round(cx - drawW / 2), 6, drawW, drawH);
          c.font = '600 11px Segoe UI, Tahoma, sans-serif';
          c.fillStyle = '#9ca3af';
          c.textAlign = 'center';
          c.fillText(d.label, cx, 93);
        });
      };
      img.src = customSheet;
      return;
    }

    DIRS.forEach((d, i) => {
      const cx = 55 + i * 110;
      drawDefaultSprite(c, cx, 76, 3, d.id, shirtColor, jacketColor, hairColor, skinTone);
      c.font = '600 11px Segoe UI, Tahoma, sans-serif';
      c.fillStyle = '#9ca3af';
      c.textAlign = 'center';
      c.fillText(d.label, cx, 93);
    });
  }, [customSheet, shirtColor, jacketColor, hairColor, skinTone, mood]);

  const handleIngestFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      const clean = await processSpriteDataUrl(String(reader.result || ''));
      const map = readMap();
      if (resolvedKey.id) map[resolvedKey.id] = clean;
      if (resolvedKey.name) map['name:' + resolvedKey.name] = clean;
      saveMap(map);
      setCustomSheet(clean);
      setNotice('✅ تم تركيب الشخصية مباشرة على الوكيل في المكتب!');
    };
    reader.readAsDataURL(file);
  };

  const handleOpenGemini = () => {
    navigator.clipboard?.writeText?.(buildSpritePrompt(notes.trim())).catch(() => {});
    window.open('https://gemini.google.com/app', '_blank', 'noopener,noreferrer');
    setNotice('✅ تم نسخ البرومبت وفتح Gemini — اعمل Ctrl+V وارفع صورة الشخصية، وبعدين ارمي الصورة الناتجة في المربع تحت!');
  };

  const handleReset = () => {
    const map = readMap();
    if (resolvedKey.id) delete map[resolvedKey.id];
    if (resolvedKey.name) delete map['name:' + resolvedKey.name];
    saveMap(map);
    setCustomSheet(null);
    setNotice('↩️ تم الرجوع للشكل الافتراضي.');
  };

  return (
    <div
      ref={rootRef}
      style={{
        background: 'rgba(56,189,248,0.07)',
        border: '1px solid rgba(56,189,248,0.32)',
        borderRadius: 10,
        padding: 12,
        display: 'grid',
        gap: 10,
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => { if (e.target.files?.[0]) handleIngestFile(e.target.files[0]); e.target.value = ''; }}
        style={{ display: 'none' }}
      />

      {/* Row 1: Title + optional Reset */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <strong style={{ fontSize: 12.5, color: '#e0f2fe' }}>
          🎮 شخصية الوكيل {resolvedKey.name ? `— ${resolvedKey.name}` : ''}
        </strong>
        {customSheet && (
          <button type="button" className="btn ghost sm" onClick={handleReset} style={{ fontSize: 10.5, color: '#fca5a5' }}>
            🗑️ رجّع الافتراضي
          </button>
        )}
      </div>

      {/* Row 2: Optional note + ONE clear button */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="ملاحظة اختيارية (مثال: ببدلة رسمية، بنظارة، بدون سلاح...)"
          style={{ flex: '1 1 200px', minWidth: 160, background: '#0b0d14', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 6, padding: '6px 9px', color: '#fff', fontSize: 11.5 }}
        />
        <button
          type="button"
          className="btn sm"
          onClick={handleOpenGemini}
          style={{ background: '#e5192b', color: '#fff', fontSize: 11.5, fontWeight: 700, padding: '6px 12px' }}
        >
          ✨ اصنع شخصية في Gemini
        </button>
      </div>

      {notice && (
        <div style={{ background: 'rgba(34,197,94,0.16)', border: '1px solid rgba(34,197,94,0.5)', borderRadius: 8, padding: '7px 10px', fontSize: 11.5, color: '#dcfce7', lineHeight: 1.5 }}>
          {notice}
        </div>
      )}

      {/* Row 3: ONE single Dropzone + Live 4-Direction Preview */}
      <div
        onClick={() => fileInputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) handleIngestFile(f);
        }}
        style={{
          position: 'relative',
          borderRadius: 8,
          border: dragOver ? '2px dashed #22c55e' : '1px dashed rgba(56,189,248,0.4)',
          cursor: 'pointer',
          overflow: 'hidden',
          background: '#0e1018',
        }}
      >
        <canvas
          ref={canvasRef}
          width={440}
          height={100}
          style={{ width: '100%', height: 100, display: 'block', imageRendering: 'pixelated', objectFit: 'contain' }}
        />
        <span style={{ position: 'absolute', top: 5, left: 7, fontSize: 10, color: '#94a3b8', background: 'rgba(14,16,24,0.88)', padding: '2px 7px', borderRadius: 5 }}>
          📤 اضغط هنا أو اسحب صورة الشخصية (بيكسل آرت) وأفلتها هنا
        </span>
      </div>

      {/* Row 4: Compact pose/mood preview */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
        <span style={{ fontSize: 10.5, color: '#9ca3af', marginLeft: 4 }}>معاينة الأوضاع:</span>
        {MOODS.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMood(m.id)}
            style={{
              border: mood === m.id ? '1px solid #f59e0b' : '1px solid rgba(255,255,255,0.12)',
              background: mood === m.id ? 'rgba(245,158,11,0.2)' : 'rgba(255,255,255,0.04)',
              color: '#fff',
              fontSize: 10.5,
              padding: '3px 7px',
              borderRadius: 999,
              cursor: 'pointer',
            }}
          >
            {m.emoji} {m.label}
          </button>
        ))}
      </div>
    </div>
  );
};

export default PixelStudioPreview;
