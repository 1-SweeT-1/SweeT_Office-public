export interface GeminiGenOptions {
  apiKey: string;
  model: string;
  refBase64: string;
  refMimeType: string;
  extraNotes?: string;
  onProgress?: (msg: string) => void;
}

export interface GeminiGenResult {
  spriteSheetDataUrl: string;
  portraitStripDataUrl: string;
}

const SPRITE_2X4_PROMPT = (notes?: string) => [
  'STEP 1 — IDENTIFY & VERIFY FIRST (ZERO GUESSING):',
  'Inspect the uploaded reference image carefully. If it depicts a known anime, game, movie, or real character, identify their EXACT canonical appearance from all angles (hairstyle including back hair/bun/ponytail/length, front bangs, mustache/beard if any, exact eye color, skin tone, and iconic outfit/jacket/pants/boots). If it is an original person/OC, faithfully preserve every visible detail without inventing random accessories or changing colors. NEVER guess or hallucinate.',
  '',
  'STEP 2 — GENERATE 2x4 16-BIT PIXEL ART RPG SPRITE SHEET (16:9, SOLID PURE WHITE #FFFFFF BACKGROUND):',
  'Classic 16-bit top-down 2D RPG chibi pixel art (1:1 head-to-body ratio, blocky low-res pixel clusters, sharp 1px #18181b dark outline, flat solid pixel colors, ZERO anti-aliasing, ZERO blur, ZERO gradients, ZERO 3D shading). Clean office-ready full body (no weapons, blood, or wounds so the sprite fits cleanly in its cell).',
  notes ? ('EXTRA USER NOTES: ' + notes) : '',
  'EXACT 2 ROWS x 4 COLUMNS GRID (all 8 sprites identical height, aligned baselines, evenly spaced, NO text, NO grid lines, NO floor shadows, pure flat #FFFFFF background):',
  'ROW 1 (Directions — neutral/focused face): [1] Front facing camera | [2] Back facing away (accurate back hair/outfit) | [3] Left side profile facing left | [4] Right side profile facing right.',
  'ROW 2 (Front view facing camera with 4 distinct readable pixel facial expressions): [1] Happy warm smiling | [2] Stressed wide panicked eyes + blue pixel sweat drop | [3] Excited bright starry eyes + big grin | [4] Annoyed furrowed angry brows + red pixel anger mark.',
].filter(Boolean).join('\n');

const PORTRAIT_6_PROMPT = (notes?: string) => [
  'STEP 1 — IDENTIFY & VERIFY FIRST (ZERO GUESSING):',
  'Inspect the uploaded reference image carefully. Identify the EXACT canonical character or person (exact hairstyle, front bangs, mustache/beard if any, eye color, skin tone, glasses/accessories, shoulders/collar). NEVER guess or alter identity.',
  '',
  'STEP 2 — GENERATE 6-EXPRESSION 16-BIT RPG DIALOGUE PORTRAIT STRIP (21:9 horizontal strip):',
  'Crisp 16-bit SNES/Stardew-style pixel art character head-and-shoulders dialogue busts (sharp 1px #18181b dark outline, blocky low-res pixel clusters, flat solid pixel colors, ZERO anti-aliasing, ZERO blur, ZERO 3D shading, solid dark navy #11131d background, NO text labels, NO borders or frames).',
  notes ? ('EXTRA USER NOTES: ' + notes) : '',
  'Single horizontal row of 6 equal evenly-spaced square pixel portraits of the EXACT same character, left to right:',
  '[1] Happy warm smile | [2] Focused serious determined look | [3] Stressed panicked wide eyes with blue pixel sweat drop | [4] Excited starry sparkling eyes with big grin | [5] Tired sleepy half-closed eyes with tiny zZ | [6] Annoyed frowning scowl with red pixel anger mark.',
].filter(Boolean).join('\n');

async function callGeminiImage(
  apiKey: string,
  model: string,
  prompt: string,
  refBase64: string,
  refMimeType: string,
  aspectRatio: string
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

  const makeBody = (includeAspect: boolean) => ({
    contents: [
      {
        parts: [
          { inline_data: { mime_type: refMimeType || 'image/jpeg', data: refBase64 } },
          { text: prompt },
        ],
      },
    ],
    generationConfig: includeAspect
      ? { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio } }
      : { responseModalities: ['TEXT', 'IMAGE'] },
  });

  let res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(makeBody(true)),
  });

  if (!res.ok && res.status === 400) {
    // Fallback without imageConfig if the selected model version doesn't accept imageConfig
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makeBody(false)),
    });
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = data?.error?.message || `HTTP ${res.status}`;
    throw new Error(errMsg);
  }

  const parts = data?.candidates?.[0]?.content?.parts || [];
  for (const part of parts) {
    const inline = part.inlineData || part.inline_data;
    if (inline?.data) {
      const mime = inline.mimeType || inline.mime_type || 'image/png';
      return `data:${mime};base64,${inline.data}`;
    }
  }

  throw new Error('الموديل رجع نص بدون صورة — تأكد إن الموديل المختار يدعم توليد الصور (مثل gemini-2.5-flash-image).');
}

export async function generateFullCharacterPack(opts: GeminiGenOptions): Promise<GeminiGenResult> {
  opts.onProgress?.('⏳ 1/2 — جاري التعرّف على الشخصية ورسم الـ Sprite Sheet (4 اتجاهات + 4 تعبيرات)...');
  const spriteSheetDataUrl = await callGeminiImage(
    opts.apiKey,
    opts.model,
    SPRITE_2X4_PROMPT(opts.extraNotes),
    opts.refBase64,
    opts.refMimeType,
    '16:9'
  );

  opts.onProgress?.('⏳ 2/2 — جاري رسم شريط الـ 6 بورتريهات لصندوق الحوار...');
  const portraitStripDataUrl = await callGeminiImage(
    opts.apiKey,
    opts.model,
    PORTRAIT_6_PROMPT(opts.extraNotes),
    opts.refBase64,
    opts.refMimeType,
    '21:9'
  );

  return { spriteSheetDataUrl, portraitStripDataUrl };
}
