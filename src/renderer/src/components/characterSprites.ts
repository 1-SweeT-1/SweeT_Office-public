import type { AgentAppearance } from '@shared/types';
import type { SpriteDirection } from './officePathfinding';

export interface SpriteDrawOptions {
  shirt: string;
  hair: string;
  skin: string;
  hairStyle?: AgentAppearance['hairStyle'];
  acc?: AgentAppearance['accessory'];
  dir: SpriteDirection;
  stride?: number;
  blink?: boolean;
  isSelected?: boolean;
  statusColor?: string;
  label?: string | null;
  labelAbove?: boolean;
  bubbleText?: string;
  bubbleWarn?: boolean;
  scale?: number;
}

const DEFAULT_APPEARANCES: AgentAppearance[] = [
  { hairStyle: 'short', hairColor: '#d4d4d8', shirtColor: '#4f5bd5', jacketColor: '#252b3d', skinTone: '#eac096', accessory: 'glasses' },
  { hairStyle: 'parted', hairColor: '#18181b', shirtColor: '#14b8a6', jacketColor: '#1e293b', skinTone: '#e2b28a', accessory: 'headset' },
  { hairStyle: 'spiky', hairColor: '#27272a', shirtColor: '#f59e0b', jacketColor: '#1f2937', skinTone: '#ddb084', accessory: 'none' },
  { hairStyle: 'bob', hairColor: '#7c2d12', shirtColor: '#ec4899', jacketColor: '#2d2332', skinTone: '#f1c7a5', accessory: 'none' },
  { hairStyle: 'short', hairColor: '#312e81', shirtColor: '#38bdf8', jacketColor: '#1b2638', skinTone: '#e5b88f', accessory: 'glasses' },
  { hairStyle: 'parted', hairColor: '#451a03', shirtColor: '#ef4444', jacketColor: '#291e23', skinTone: '#dfb48c', accessory: 'none' },
  { hairStyle: 'curly', hairColor: '#27272a', shirtColor: '#a855f7', jacketColor: '#1e293b', skinTone: '#e5b88f', accessory: 'none' },
  { hairStyle: 'short', hairColor: '#7c2d12', shirtColor: '#22c55e', jacketColor: '#1e293b', skinTone: '#dfb48c', accessory: 'headset' },
];

export function resolveAgentAppearance(
  index: number,
  color?: string,
  appearance?: AgentAppearance
): Required<Pick<AgentAppearance, 'hairStyle' | 'hairColor' | 'shirtColor' | 'jacketColor' | 'skinTone' | 'accessory'>> {
  const base = DEFAULT_APPEARANCES[index % DEFAULT_APPEARANCES.length];
  return {
    hairStyle: appearance?.hairStyle || base.hairStyle || 'short',
    hairColor: appearance?.hairColor || base.hairColor || '#27272a',
    shirtColor: appearance?.shirtColor || color || base.shirtColor || '#4f5bd5',
    jacketColor: appearance?.jacketColor || base.jacketColor || '#1e293b',
    skinTone: appearance?.skinTone || base.skinTone || '#e5b88f',
    accessory: appearance?.accessory || base.accessory || 'none',
  };
}

export function resolveWalkDirection(vx: number, vy: number): SpriteDirection {
  if (Math.abs(vx) > Math.abs(vy)) {
    return vx >= 0 ? 'right' : 'left';
  }
  return vy < 0 ? 'back' : 'front';
}

export function parseDesignerTraitsFromPrompt(
  prompt: string,
  current: AgentAppearance
): AgentAppearance {
  const t = prompt.toLowerCase();
  const next: AgentAppearance = { ...current };

  if (/(أحمر|احمر|red)/.test(t)) next.shirtColor = '#ef4444';
  else if (/(أخضر|اخضر|زمرد|green)/.test(t)) next.shirtColor = '#10b981';
  else if (/(أزرق|كحلي|سماوي|blue|navy)/.test(t)) next.shirtColor = '#4f5bd5';
  else if (/(وردي|بينك|pink)/.test(t)) next.shirtColor = '#ec4899';
  else if (/(برتقالي|ذهبي|اصفر|أصفر|amber|orange|yellow)/.test(t)) next.shirtColor = '#f59e0b';
  else if (/(بنفسجي|موف|purple)/.test(t)) next.shirtColor = '#a855f7';

  if (/(شعر\s*(ذهبي|أشقر|اصفر|أصفر)|blonde|gold hair)/.test(t)) next.hairColor = '#eab308';
  else if (/(شعر\s*(أبيض|رمادي|شايب)|شيب|white hair|gray hair|silver hair)/.test(t)) next.hairColor = '#d1d5db';
  else if (/(شعر\s*(بني|كستنائي)|brown hair)/.test(t)) next.hairColor = '#7c2d12';
  else if (/(شعر\s*(أسود|اسود|غامق)|black hair)/.test(t)) next.hairColor = '#18181b';

  if (/(طويل|كاريه|bob|long)/.test(t)) next.hairStyle = 'bob';
  else if (/(مجعد|كيرلي|curly)/.test(t)) next.hairStyle = 'curly';
  else if (/(سبايكي|شائك|spiky)/.test(t)) next.hairStyle = 'spiky';
  else if (/(أصلع|اصلع|bald)/.test(t)) next.hairStyle = 'bald';

  if (/(نظار|glass)/.test(t)) next.accessory = 'glasses';
  else if (/(سماع|هيدست|headset|headphone)/.test(t)) next.accessory = 'headset';
  else if (/(قبعة|كاب|cap|hat)/.test(t)) next.accessory = 'cap';
  else if (/(بدون إكسسوار|بدون نظارة|no glasses)/.test(t)) next.accessory = 'none';

  return next;
}

/**
 * Renders crisp 16-bit style 2.5D character sprites supporting Front, Back, and Side orientations.
 */
export function drawDirectionalPixelSprite(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: SpriteDrawOptions
): void {
  const {
    shirt,
    hair,
    skin,
    hairStyle = 'short',
    acc = 'none',
    dir,
    stride = 0,
    blink = false,
    isSelected = false,
    statusColor,
    label,
    labelAbove = false,
    bubbleText,
    bubbleWarn = false,
    scale = 1,
  } = opts;

  c.save();
  c.translate(x, y);
  c.scale(scale, scale);

  if (isSelected) {
    c.strokeStyle = '#6366f1';
    c.lineWidth = 2;
    c.beginPath();
    c.ellipse(0, 8, 17, 7, 0, 0, Math.PI * 2);
    c.stroke();
  } else if (statusColor) {
    c.strokeStyle = statusColor;
    c.lineWidth = 1.6;
    c.beginPath();
    c.ellipse(0, 8, 15, 6, 0, 0, Math.PI * 2);
    c.stroke();
  }

  c.fillStyle = 'rgba(0,0,0,0.42)';
  c.beginPath();
  c.ellipse(0, 7, 11, 4.5, 0, 0, Math.PI * 2);
  c.fill();

  const isSide = dir === 'left' || dir === 'right';
  const flip = dir === 'left' ? -1 : 1;

  c.save();
  c.scale(flip, 1);

  // Legs
  c.fillStyle = '#1e293b';
  if (isSide) {
    c.fillRect(-3 + stride, -1, 5, 7);
    c.fillRect(-2 - stride, -1, 5, 7);
  } else {
    c.fillRect(-6, -1 + stride, 5, 7);
    c.fillRect(1, -1 - stride, 5, 7);
  }

  // Torso
  c.fillStyle = '#0f172a';
  c.fillRect(isSide ? -7 : -10, -15, isSide ? 14 : 20, 15);
  c.fillStyle = shirt;
  c.fillRect(isSide ? -5 : -8, -13, isSide ? 10 : 16, 11);

  // Arms
  if (isSide) {
    c.fillStyle = shirt;
    c.fillRect(-2 - stride * 0.5, -12, 5, 7);
    c.fillStyle = skin;
    c.fillRect(-1 - stride * 0.5, -6, 4, 4);
  } else {
    c.fillStyle = skin;
    c.fillRect(-11, -10 - stride * 0.4, 3, 5);
    c.fillRect(8, -10 + stride * 0.4, 3, 5);
  }

  // Head
  c.fillStyle = '#0f172a';
  c.fillRect(isSide ? -7 : -8, -28, isSide ? 14 : 16, 14);
  c.fillStyle = skin;
  c.fillRect(isSide ? -5 : -6, -26, isSide ? 10 : 12, 11);

  if (dir === 'back') {
    if (hairStyle !== 'bald') {
      c.fillStyle = hair;
      c.fillRect(-7, -28, 14, hairStyle === 'bob' ? 14 : 12);
    }
    c.fillStyle = '#cbd5e1';
    c.fillRect(-4, -15, 8, 2);
    if (acc === 'cap') {
      c.fillStyle = '#334155';
      c.fillRect(-7, -29, 14, 5);
    }
  } else if (isSide) {
    if (hairStyle !== 'bald') {
      c.fillStyle = hair;
      c.fillRect(-6, -28, 11, 5);
      c.fillRect(-6, -25, 4, hairStyle === 'bob' ? 11 : 8);
    }
    if (!blink) {
      c.fillStyle = '#0f172a';
      c.fillRect(2, -21, 2, 2);
    }
    if (acc === 'glasses') {
      c.strokeStyle = '#e2e8f0';
      c.lineWidth = 1;
      c.strokeRect(1, -22, 4, 4);
    } else if (acc === 'headset') {
      c.fillStyle = '#38bdf8';
      c.fillRect(-3, -24, 3, 5);
    } else if (acc === 'cap') {
      c.fillStyle = '#334155';
      c.fillRect(-6, -29, 14, 4);
    }
  } else {
    if (hairStyle !== 'bald') {
      c.fillStyle = hair;
      c.fillRect(-7, -28, 14, hairStyle === 'curly' ? 6 : 5);
      c.fillRect(-7, -25, 2, hairStyle === 'bob' ? 9 : 4);
      c.fillRect(5, -25, 2, hairStyle === 'bob' ? 9 : 4);
      if (hairStyle === 'spiky') {
        c.fillRect(-4, -30, 3, 3);
        c.fillRect(1, -30, 3, 3);
      }
    }
    if (!blink) {
      c.fillStyle = '#0f172a';
      c.fillRect(-4, -21, 2, 2);
      c.fillRect(2, -21, 2, 2);
    }
    if (acc === 'glasses') {
      c.strokeStyle = '#cbd5e1';
      c.lineWidth = 1;
      c.strokeRect(-5, -22, 4, 4);
      c.strokeRect(1, -22, 4, 4);
    } else if (acc === 'headset') {
      c.strokeStyle = '#38bdf8';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(0, -20, 8.5, Math.PI, Math.PI * 2);
      c.stroke();
    } else if (acc === 'cap') {
      c.fillStyle = '#334155';
      c.fillRect(-7, -29, 14, 5);
      c.fillRect(-5, -26, 12, 2);
    }
  }
  c.restore();

  if (bubbleText) {
    c.font = '600 9px Segoe UI, sans-serif';
    const tw = c.measureText(bubbleText).width + 12;
    c.beginPath();
    c.roundRect(-tw / 2, -48, tw, 16, 5);
    c.fillStyle = bubbleWarn ? 'rgba(245,158,11,0.95)' : 'rgba(13,16,22,0.92)';
    c.fill();
    c.strokeStyle = isSelected ? '#818cf8' : 'rgba(255,255,255,0.18)';
    c.lineWidth = 1;
    c.stroke();
    c.fillStyle = bubbleWarn ? '#111827' : '#f8fafc';
    c.textAlign = 'center';
    c.fillText(bubbleText, 0, -37);
  }

  if (label) {
    const py = labelAbove ? (bubbleText ? -64 : -42) : 12;
    c.font = '600 9.5px Segoe UI, sans-serif';
    const nw = c.measureText(label).width + 12;
    c.beginPath();
    c.roundRect(-nw / 2, py, nw, 15, 999);
    c.fillStyle = isSelected ? '#5e6ad2' : 'rgba(11,13,18,0.88)';
    c.fill();
    c.strokeStyle = isSelected ? '#a5b4fc' : 'rgba(255,255,255,0.16)';
    c.lineWidth = 1;
    c.stroke();
    c.fillStyle = '#f8fafc';
    c.textAlign = 'center';
    c.fillText(label, 0, py + 10.5);
  }

  c.restore();
}

/**
 * Synthesizes 3 reusable image data URLs (front, back, side) for custom approved sprites.
 */
export function synthesizeCustomSpriteUrls(appearance: AgentAppearance): {
  front: string;
  back: string;
  side: string;
} {
  const makePose = (dir: SpriteDirection): string => {
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      let ctx: CanvasRenderingContext2D | null = null;
      try {
        ctx = canvas.getContext('2d');
      } catch {
        ctx = null;
      }
      if (ctx) {
        drawDirectionalPixelSprite(ctx, 32, 48, {
          shirt: appearance.shirtColor || '#4f5bd5',
          hair: appearance.hairColor || '#18181b',
          skin: appearance.skinTone || '#e5b88f',
          hairStyle: appearance.hairStyle || 'short',
          acc: appearance.accessory || 'none',
          dir,
          stride: dir === 'right' ? 2 : 0,
          scale: 1.5,
        });
        const url = canvas.toDataURL('image/png');
        if (url && url !== 'data:,') return url;
      }
    }
    const col = encodeURIComponent(appearance.shirtColor || '#4f5bd5');
    return `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect x="12" y="16" width="24" height="24" fill="${col}"/><text x="24" y="12" font-size="9" text-anchor="middle">${dir}</text></svg>`;
  };

  return {
    front: makePose('front'),
    back: makePose('back'),
    side: makePose('right'),
  };
}

/**
 * Extracts coarse hair and outfit colors from a reference image element.
 */
export function extractPaletteFromImage(img: HTMLImageElement): Pick<AgentAppearance, 'hairColor' | 'shirtColor'> {
  try {
    const tmp = document.createElement('canvas');
    tmp.width = 16;
    tmp.height = 16;
    const ctx = tmp.getContext('2d');
    if (!ctx) return {};
    ctx.drawImage(img, 0, 0, 16, 16);
    const toHex = (d: Uint8ClampedArray) =>
      '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
    return {
      hairColor: toHex(ctx.getImageData(8, 3, 1, 1).data),
      shirtColor: toHex(ctx.getImageData(8, 11, 1, 1).data),
    };
  } catch {
    return {};
  }
}
