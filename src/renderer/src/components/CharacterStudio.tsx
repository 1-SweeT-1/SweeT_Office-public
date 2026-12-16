import PixelStudioPreview from './PixelStudioPreview';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, Upload, Check, Send } from 'lucide-react';
import type { AgentAppearance, Provider } from '@shared/types';
import {
  drawDirectionalPixelSprite,
  extractPaletteFromImage,
  parseDesignerTraitsFromPrompt,
  synthesizeCustomSpriteUrls,
} from './characterSprites';

interface CharacterStudioProps {
  lang: 'ar' | 'en';
  providers: Provider[];
  defaultProviderId?: string;
  defaultModel?: string;
  value?: AgentAppearance;
  onApprove: (appearance: AgentAppearance) => void;
}

const HAIR_SWATCHES = ['#18181b', '#7c2d12', '#eab308', '#d1d5db', '#312e81'];
const SHIRT_SWATCHES = ['#4f5bd5', '#10b981', '#ef4444', '#f59e0b', '#ec4899', '#38bdf8'];
const SKIN_SWATCHES = ['#f1c7a5', '#eac096', '#e2b28a', '#c68642'];

export const CharacterStudio: React.FC<CharacterStudioProps> = ({
  lang,
  providers,
  defaultProviderId,
  defaultModel,
  value,
  onApprove,
}) => {
  const isAr = lang === 'ar';
  const enabledProviders = useMemo(() => {
    const enabled = providers.filter((p) => p.isEnabled !== false);
    return enabled.length > 0 ? enabled : providers;
  }, [providers]);

  const [designerProviderId, setDesignerProviderId] = useState<string>(
    defaultProviderId || enabledProviders[0]?.id || 'freellmapi'
  );
  const activeProv = enabledProviders.find((p) => p.id === designerProviderId) || enabledProviders[0];
  const provModels = useMemo(() => {
    const set = new Set<string>();
    if (defaultModel) set.add(defaultModel);
    if (activeProv?.defaultModel) set.add(activeProv.defaultModel);
    if (activeProv?.fastModel) set.add(activeProv.fastModel);
    for (const m of activeProv?.models || []) if (m) set.add(m);
    if (set.size === 0) ['gemini-2.5-flash', 'gpt-4o', 'auto'].forEach((m) => set.add(m));
    return Array.from(set);
  }, [activeProv, defaultModel]);

  const [designerModel, setDesignerModel] = useState<string>(defaultModel || provModels[0] || 'auto');
  const [draft, setDraft] = useState<AgentAppearance>({
    hairStyle: value?.hairStyle || 'short',
    hairColor: value?.hairColor || '#18181b',
    shirtColor: value?.shirtColor || '#4f5bd5',
    jacketColor: value?.jacketColor || '#1e293b',
    skinTone: value?.skinTone || '#e5b88f',
    accessory: value?.accessory || 'none',
    designPrompt: value?.designPrompt || '',
    customSprites: value?.customSprites,
  });

  const [prompt, setPrompt] = useState('');
  const [refSummary, setRefSummary] = useState('');
  const [refName, setRefName] = useState('');
  const [designing, setDesigning] = useState(false);
  const [approved, setApproved] = useState(Boolean(value?.customSprites?.front));
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'bot'; text: string }>>([
    {
      role: 'bot',
      text: isAr
        ? 'ارفع صورة مرجعية أو صف الشخصية واختر الموديل، وسأجهزلك شكل الشخصية (4 اتجاهات) للموافقة.'
        : 'Upload a reference photo or describe the character and choose a model; preview Front/Back/Side before approving.',
    },
  ]);

  const frontRef = useRef<HTMLCanvasElement | null>(null);
  const backRef = useRef<HTMLCanvasElement | null>(null);
  const sideRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const drawAll = (stride: number) => {
      const pairs: Array<[HTMLCanvasElement | null, 'front' | 'back' | 'right', number]> = [
        [frontRef.current, 'front', 0],
        [backRef.current, 'back', 0],
        [sideRef.current, 'right', stride],
      ];
      for (const [canvas, dir, str] of pairs) {
        if (!canvas) continue;
        let ctx: CanvasRenderingContext2D | null = null;
        try {
          ctx = canvas.getContext('2d');
        } catch {
          ctx = null;
        }
        if (!ctx) continue;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        drawDirectionalPixelSprite(ctx, canvas.width / 2, canvas.height - 18, {
          shirt: draft.shirtColor || '#4f5bd5',
          hair: draft.hairColor || '#18181b',
          skin: draft.skinTone || '#e5b88f',
          hairStyle: draft.hairStyle || 'short',
          acc: draft.accessory || 'none',
          dir,
          stride: str,
          scale: 1.45,
        });
      }
    };
    drawAll(0);
    if (typeof requestAnimationFrame !== 'function') return;
    let rafId = 0;
    const loop = (now: number) => {
      drawAll(Math.round(Math.sin(now / 150) * 2.5));
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [draft]);

  const updateDraft = (patch: Partial<AgentAppearance>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setApproved(false);
  };

  const handleReferenceUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRefName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof Image === 'undefined') return;
      const img = new Image();
      img.onload = () => {
        const extracted = extractPaletteFromImage(img);
        const summary = `hair:${extracted.hairColor || '#18181b'}, outfit:${extracted.shirtColor || '#4f5bd5'}`;
        setRefSummary(summary);
        updateDraft(extracted);
        setMessages((prev) => [
          ...prev,
          { role: 'user', text: `${isAr ? 'صورة مرجعية:' : 'Reference:'} ${file.name}` },
          {
            role: 'bot',
            text: isAr
              ? `تم تحليل ألوان الصورة المرجعية (${summary}) وتحديث الأشكال الثلاثة. يمكنك التعديل بالشات أو الضغط على "موافق".`
              : `Extracted palette (${summary}) and updated all 3 poses. Refine via chat or click Approve.`,
          },
        ]);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleDesignChat = async () => {
    const clean = prompt.trim();
    if (!clean) return;
    setMessages((prev) => [...prev, { role: 'user', text: clean }]);
    setPrompt('');
    setDesigning(true);
    setApproved(false);

    // Local fast trait parser so visual feedback is instant even before API returns
    const localDraft = parseDesignerTraitsFromPrompt(clean, draft);
    setDraft({ ...localDraft, designPrompt: clean });

    try {
      const apiRes = await window?.api?.benchAgent?.({
        agentId: '__character_designer__',
        prompt: clean,
        providerId: designerProviderId,
        model: designerModel,
        referenceSummary: refSummary || undefined,
        currentAppearance: localDraft as Record<string, unknown>,
      });
      const designerRes = (apiRes as any)?.value?.designerResult;
      if (apiRes?.ok && designerRes) {
        if (designerRes.appearance && typeof designerRes.appearance === 'object') {
          setDraft((prev) => ({
            ...prev,
            ...designerRes.appearance,
            designPrompt: clean,
          }));
        }
        setMessages((prev) => [
          ...prev,
          {
            role: 'bot',
            text:
              String(designerRes.reply || '') ||
              (isAr ? 'تم تحديث الأشكال الثلاثة — راجعها واضغط موافق.' : 'Updated Front/Back/Side previews — review and approve.'),
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'bot',
            text: isAr
              ? 'تم تحديث الأشكال الثلاثة محليًا من وصفك — اضغط "موافق" عند الرضا.'
              : 'Updated all 3 views locally from your description — click Approve when ready.',
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'bot',
          text: isAr ? 'تم تطبيق التعديلات على المعاينة الثلاثية.' : 'Applied style updates to 3-pose preview.',
        },
      ]);
    } finally {
      setDesigning(false);
    }
  };

  const handleApprove = () => {
    const customSprites = synthesizeCustomSpriteUrls(draft);
    const finalized: AgentAppearance = {
      ...draft,
      customSprites,
    };
    setDraft(finalized);
    setApproved(true);
    onApprove(finalized);
  };

  return (
    <div
      className="card"
      style={{
        padding: 12,
        display: 'grid',
        gap: 10,
        background: 'var(--surface-2, rgba(255,255,255,0.03))',
        border: '1px solid var(--border)',
      }}
    >
      <PixelStudioPreview
        shirtColor={draft.shirtColor}
        jacketColor={draft.jacketColor}
        hairColor={draft.hairColor}
        skinTone={draft.skinTone}
        accessory={draft.accessory}
        designPrompt={draft.designPrompt}
      />
      {/* HIDE_LEGACY_STUDIO_BODY */}
      <div style={{ display: 'none' }}>

      <div className="row between wrap" style={{ gap: 8 }}>
        <div className="row" style={{ gap: 6 }}>
          <Sparkles size={15} />
          <strong style={{ fontSize: 13 }}>{isAr ? 'تخصيص الألوان والإكسسوارات (4 اتجاهات)' : 'Character Studio (3 Poses)'}</strong>
        </div>
        <label className="btn ghost sm" style={{ cursor: 'pointer', fontSize: 11.5 }}>
          <Upload size={13} />
          <span>{refName || (isAr ? 'صورة مرجعية' : 'Reference image')}</span>
          <input type="file" accept="image/*" onChange={handleReferenceUpload} style={{ display: 'none' }} />
        </label>
      </div>

      {/* 3 Directional Poses (Front / Back / Side) */}
      <div style={{ /* HIDE_OLD_3POSE */ display: 'none', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
        {[
          { key: 'front', ref: frontRef, label: isAr ? 'أمامي (Front)' : 'Front' },
          { key: 'back', ref: backRef, label: isAr ? 'خلفي (Back)' : 'Back' },
          { key: 'side', ref: sideRef, label: isAr ? 'جانبي (Side)' : 'Side' },
        ].map((p) => (
          <div
            key={p.key}
            style={{
              display: 'grid',
              placeItems: 'center',
              gap: 4,
              padding: 6,
              borderRadius: 'var(--radius-sm)',
              background: 'var(--code-bg)',
              border: '1px solid var(--border)',
            }}
          >
            <canvas ref={p.ref} data-pose={p.key} width={68} height={68} />
            <span className="small muted" style={{ fontSize: 10.5 }}>{p.label}</span>
          </div>
        ))}
      </div>

      {/* Quick Trait Controls */}
      <div style={{ display: 'grid', gap: 6 }}>
        <div className="row wrap" style={{ gap: 6, alignItems: 'center' }}>
          <span className="small muted">{isAr ? 'الشعر:' : 'Hair:'}</span>
          {HAIR_SWATCHES.map((c) => (
            <button
              key={c}
              type="button"
              className="swatch"
              style={{ background: c, width: 18, height: 18 }}
              aria-pressed={draft.hairColor === c}
              onClick={() => updateDraft({ hairColor: c })}
            />
          ))}
          <span className="small muted" style={{ marginInlineStart: 8 }}>{isAr ? 'القميص:' : 'Shirt:'}</span>
          {SHIRT_SWATCHES.map((c) => (
            <button
              key={c}
              type="button"
              className="swatch"
              style={{ background: c, width: 18, height: 18 }}
              aria-pressed={draft.shirtColor === c}
              onClick={() => updateDraft({ shirtColor: c })}
            />
          ))}
          <span className="small muted" style={{ marginInlineStart: 8 }}>{isAr ? 'البشرة:' : 'Skin:'}</span>
          {SKIN_SWATCHES.map((c) => (
            <button
              key={c}
              type="button"
              className="swatch"
              style={{ background: c, width: 18, height: 18 }}
              aria-pressed={draft.skinTone === c}
              onClick={() => updateDraft({ skinTone: c })}
            />
          ))}
        </div>

        <div className="row wrap" style={{ gap: 6 }}>
          {(['short', 'parted', 'bob', 'spiky', 'curly', 'bald'] as const).map((hs) => (
            <button
              key={hs}
              type="button"
              className={`chip ${draft.hairStyle === hs ? 'active' : ''}`}
              onClick={() => updateDraft({ hairStyle: hs })}
              style={{ fontSize: 11, padding: '2px 7px' }}
            >
              {hs}
            </button>
          ))}
          {(['none', 'glasses', 'headset', 'cap'] as const).map((acc) => (
            <button
              key={acc}
              type="button"
              className={`chip ${draft.accessory === acc ? 'active' : ''}`}
              onClick={() => updateDraft({ accessory: acc })}
              style={{ fontSize: 11, padding: '2px 7px' }}
            >
              {acc === 'none'
                ? isAr ? 'بدون إكسسوار' : 'No acc'
                : acc === 'glasses'
                  ? isAr ? 'نظارة' : 'Glasses'
                  : acc === 'headset'
                    ? isAr ? 'سماعة' : 'Headset'
                    : isAr ? 'قبعة' : 'Cap'}
            </button>
          ))}
        </div>
      </div>

      {/* Connected Provider / Model Selector + Conversational Prompt */}
      <div className="two" style={{ gap: 6 }}>
        <select
          className="select"
          aria-label={isAr ? 'مزود مصمم الشخصية' : 'Designer Provider'}
          value={designerProviderId}
          onChange={(e) => setDesignerProviderId(e.target.value)}
          style={{ fontSize: 11.5 }}
        >
          {enabledProviders.length > 0 ? (
            enabledProviders.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))
          ) : (
            <option value="freellmapi">FreeLLMAPI</option>
          )}
        </select>

        <select
          className="select"
          aria-label={isAr ? 'موديل مصمم الشخصية' : 'Designer Model'}
          value={designerModel}
          onChange={(e) => setDesignerModel(e.target.value)}
          style={{ fontSize: 11.5 }}
        >
          {provModels.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>

      <div
        style={{
          maxHeight: 90,
          overflowY: 'auto',
          padding: 6,
          borderRadius: 6,
          background: '#0b0d12',
          border: '1px solid var(--border)',
          display: 'grid',
          gap: 4,
          fontSize: 11,
        }}
      >
        {messages.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'muted' : ''}>
            <strong>{m.role === 'user' ? (isAr ? 'أنت: ' : 'You: ') : (isAr ? 'المصمم: ' : 'Designer: ')}</strong>
            <span>{m.text}</span>
          </div>
        ))}
      </div>

      <div className="row" style={{ gap: 6 }}>
        <input
          type="text"
          className="input"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={isAr ? 'اوصف شكل الشخصية أو عدّل عليها بالشات...' : 'Describe the character or adjust via chat...'}
          style={{ fontSize: 11.5 }}
        />
        <button type="button" className="btn ghost sm" onClick={handleDesignChat} disabled={designing}>
          <Send size={13} />
          <span>{designing ? (isAr ? 'جاري...' : '...') : isAr ? 'تصميم' : 'Design'}</span>
        </button>
      </div>

      <div className="row between" style={{ gap: 8 }}>
        <span className="small muted" style={{ fontSize: 11 }}>
          {approved
            ? isAr
              ? '✓ تم اعتماد شكل الشخصية وجاهز للحفظ'
              : '✓ All 3 poses approved & ready to save'
            : isAr
              ? 'اضغط موافق لاعتماد الشكل على الوكيل'
              : 'Click Approve to attach 3 poses'}
        </span>
        <button
          type="button"
          className={`btn sm ${approved ? 'ok' : 'primary'}`}
          onClick={handleApprove}
        >
          <Check size={14} />
          <span>{isAr ? 'موافق — اعتماد شكل الشخصية' : 'Approve & apply 3 poses'}</span>
        </button>
      </div>
    
      </div>
</div>
  );
};
