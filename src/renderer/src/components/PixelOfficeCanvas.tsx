import React, { useEffect, useMemo, useRef, useState } from 'react';
import { generateLiveBanter, pickFallbackBanter } from '../services/pixelOfficeBanter';

export type PixelMood = 'happy' | 'focused' | 'stressed' | 'excited' | 'tired' | 'annoyed';
export type PixelMoodSetting = 'auto' | PixelMood;

export interface PixelOfficeAgentProp {
  id: string;
  name: string;
  color?: string;
  appearance?: {
    hairStyle?: string;
    hairColor?: string;
    shirtColor?: string;
    jacketColor?: string;
    skinTone?: string;
    accessory?: string;
  };
  active?: boolean;
  awaiting?: boolean;
  statusLabel?: string;
  providerId?: string;
}

export interface PixelOfficeProviderProp {
  id: string;
  name?: string;
  enabled?: boolean;
  baseUrl?: string;
  defaultModel?: string;
}

interface PixelOfficeCanvasProps {
  agents: PixelOfficeAgentProp[];
  providers?: PixelOfficeProviderProp[];
  selectedAgentId?: string;
  onSelectAgent?: (id: string) => void;
  isRunning?: boolean;
  lang?: 'ar' | 'en';
  activePrompt?: string;
  totalTokens?: number;
}

const W = 1440;
const H = 810;

type FacingDir = 'front' | 'back' | 'left' | 'right';

interface NavPoint {
  x: number;
  y: number;
}

interface SlotDef {
  id: string;
  x: number;
  y: number;
  nav: string;
  local: NavPoint[];
  dir: FacingDir;
  seated: boolean;
  mon?: { x: number; y: number };
}

interface SpriteBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface CustomSpriteEntry {
  img: HTMLImageElement;
  ready: boolean;
  isTwoRow: boolean;
  boxes: SpriteBox[][];
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

interface SimAgentState {
  id: string;
  name: string;
  x: number;
  y: number;
  sepX: number;
  sepY: number;
  slotId: string;
  deskSlot: string;
  dir: FacingDir;
  seated: boolean;
  path: NavPoint[];
  status: string;
  targetStatus: string;
  targetDir: FacingDir;
  targetSeated: boolean;
  targetMood: PixelMood;
  targetEmote: string;
  targetBubble: string;
  walkPhase: number;
  lastStepFrame: number;
  dirLockTimer: number;
  autoMood: PixelMood;
  heldItem: '' | 'coffee' | 'donut' | 'task';
  emote: string;
  emoteUntil: number;
  bubble: string;
  bubbleUntil: number;
  nextActionAt: number;
  wasActive: boolean;
  tasksDone: number;
  onArrive: (() => void) | null;
}

function normArKey(s: string): string {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

function getInitialTimeStage(): 0 | 1 | 2 {
  const hr = new Date().getHours();
  if (hr >= 6 && hr < 17) return 0;
  if (hr >= 17 && hr < 20) return 1;
  return 2;
}

// 100% Visually Pixel-Verified Wall-Free & Furniture-Free Navigation Graph
const NAV_NODES: Record<string, NavPoint> = {
  ceoDoorIn: { x: 216, y: 272 },
  ceoDoorOut: { x: 216, y: 432 },
  leftCorMid: { x: 428, y: 432 },
  leftCorServer: { x: 428, y: 575 },
  leftCorLow: { x: 428, y: 682 },
  lobbyLeft: { x: 540, y: 682 },
  lobbyCenter: { x: 700, y: 682 },
  lobbyMid: { x: 720, y: 636 },
  lobbyRight: { x: 776, y: 682 },
  corRightEntry: { x: 1008, y: 682 },
  devCenterLow: { x: 720, y: 438 },
  devCenterMid: { x: 720, y: 266 },
  devTopL: { x: 612, y: 266 },
  devTopR: { x: 828, y: 266 },
  devBotL: { x: 612, y: 438 },
  devBotR: { x: 828, y: 438 },
  rightCorCafe: { x: 1008, y: 684 },
  rightCorTop: { x: 1008, y: 396 },
  meetDoorOut: { x: 1227, y: 396 },
  meetDoorIn: { x: 1227, y: 282 },
  meetLeftMid: { x: 1112, y: 282 },
  meetLeftTop: { x: 1112, y: 168 },
  meetRightMid: { x: 1352, y: 282 },
  meetRightTop: { x: 1352, y: 168 },
  cafeDoorIn: { x: 1124, y: 684 },
  cafeAisle: { x: 1172, y: 684 },
  cafeBarMid: { x: 1265, y: 674 },
  cafeLounge: { x: 1172, y: 718 },
};

const NAV_EDGES: Array<[string, string]> = [
  ['ceoDoorIn', 'ceoDoorOut'],
  ['ceoDoorOut', 'leftCorMid'],
  ['leftCorMid', 'leftCorServer'],
  ['leftCorServer', 'leftCorLow'],
  ['leftCorLow', 'lobbyLeft'],
  ['lobbyLeft', 'lobbyCenter'],
  ['lobbyCenter', 'lobbyMid'],
  ['lobbyCenter', 'lobbyRight'],
  ['lobbyRight', 'corRightEntry'],
  ['lobbyMid', 'devCenterLow'],
  ['devCenterLow', 'devBotL'],
  ['devCenterLow', 'devBotR'],
  ['devCenterLow', 'devCenterMid'],
  ['devCenterMid', 'devTopL'],
  ['devCenterMid', 'devTopR'],
  ['corRightEntry', 'rightCorCafe'],
  ['rightCorCafe', 'rightCorTop'],
  ['rightCorTop', 'meetDoorOut'],
  ['meetDoorOut', 'meetDoorIn'],
  ['meetDoorIn', 'meetLeftMid'],
  ['meetLeftMid', 'meetLeftTop'],
  ['meetDoorIn', 'meetRightMid'],
  ['meetRightMid', 'meetRightTop'],
  ['rightCorCafe', 'cafeDoorIn'],
  ['cafeDoorIn', 'cafeAisle'],
  ['cafeAisle', 'cafeBarMid'],
  ['cafeAisle', 'cafeLounge'],
];

const ADJ: Record<string, string[]> = {};
Object.keys(NAV_NODES).forEach((k) => { ADJ[k] = []; });
NAV_EDGES.forEach(([a, b]) => { ADJ[a].push(b); ADJ[b].push(a); });

function findNavPath(startKey: string, endKey: string): NavPoint[] {
  if (startKey === endKey) return [{ ...NAV_NODES[endKey] }];
  const q: string[][] = [[startKey]];
  const seen = new Set<string>([startKey]);
  while (q.length) {
    const p = q.shift()!;
    const last = p[p.length - 1];
    for (const nb of ADJ[last] || []) {
      if (seen.has(nb)) continue;
      const np = [...p, nb];
      if (nb === endKey) return np.map((k) => ({ ...NAV_NODES[k] }));
      seen.add(nb);
      q.push(np);
    }
  }
  return [{ ...NAV_NODES[endKey] }];
}

const SLOTS: Record<string, SlotDef> = {
  desk_ceo: { id: 'desk_ceo', x: 216, y: 162, nav: 'ceoDoorIn', local: [{ x: 112, y: 272 }, { x: 112, y: 162 }], dir: 'front', seated: true, mon: { x: 216, y: 196 } },
  desk_assistant: { id: 'desk_assistant', x: 276, y: 272, nav: 'ceoDoorIn', local: [], dir: 'back', seated: false },
  desk_engineer: { id: 'desk_engineer', x: 612, y: 214, nav: 'devTopL', local: [], dir: 'back', seated: true, mon: { x: 612, y: 152 } },
  desk_researcher: { id: 'desk_researcher', x: 828, y: 214, nav: 'devTopR', local: [], dir: 'back', seated: true, mon: { x: 828, y: 152 } },
  desk_designer: { id: 'desk_designer', x: 612, y: 398, nav: 'devBotL', local: [], dir: 'back', seated: true, mon: { x: 612, y: 334 } },
  desk_analyst: { id: 'desk_analyst', x: 828, y: 398, nav: 'devBotR', local: [], dir: 'back', seated: true, mon: { x: 828, y: 334 } },
  desk_writer: { id: 'desk_writer', x: 1176, y: 176, nav: 'meetLeftTop', local: [{ x: 1176, y: 168 }], dir: 'front', seated: true },
  desk_marketer: { id: 'desk_marketer', x: 1276, y: 176, nav: 'meetRightTop', local: [{ x: 1276, y: 168 }], dir: 'front', seated: true },
  desk_critic: { id: 'desk_critic', x: 1227, y: 270, nav: 'meetDoorIn', local: [], dir: 'back', seated: true },
  desk_factchecker: { id: 'desk_factchecker', x: 882, y: 554, nav: 'lobbyRight', local: [{ x: 776, y: 554 }], dir: 'front', seated: true },

  ceo_visitor: { id: 'ceo_visitor', x: 166, y: 272, nav: 'ceoDoorIn', local: [], dir: 'back', seated: false },
  ceo_bookshelf: { id: 'ceo_bookshelf', x: 308, y: 184, nav: 'ceoDoorIn', local: [{ x: 308, y: 272 }], dir: 'back', seated: false },
  server_check: { id: 'server_check', x: 422, y: 575, nav: 'leftCorServer', local: [], dir: 'left', seated: false },
  server_front: { id: 'server_front', x: 422, y: 632, nav: 'leftCorServer', local: [], dir: 'left', seated: false },
  dev_inspect_eng: { id: 'dev_inspect_eng', x: 696, y: 266, nav: 'devCenterMid', local: [], dir: 'left', seated: false },
  dev_inspect_res: { id: 'dev_inspect_res', x: 748, y: 266, nav: 'devCenterMid', local: [], dir: 'right', seated: false },
  dev_inspect_des: { id: 'dev_inspect_des', x: 696, y: 438, nav: 'devCenterLow', local: [], dir: 'left', seated: false },
  dev_inspect_ana: { id: 'dev_inspect_ana', x: 748, y: 438, nav: 'devCenterLow', local: [], dir: 'right', seated: false },
  whiteboard_pres: { id: 'whiteboard_pres', x: 1227, y: 132, nav: 'meetLeftTop', local: [{ x: 1136, y: 132 }], dir: 'front', seated: false },
  meet_watch_l: { id: 'meet_watch_l', x: 1112, y: 245, nav: 'meetLeftMid', local: [], dir: 'right', seated: false },
  meet_watch_r: { id: 'meet_watch_r', x: 1352, y: 245, nav: 'meetRightMid', local: [], dir: 'left', seated: false },
  noticeboard: { id: 'noticeboard', x: 572, y: 636, nav: 'lobbyMid', local: [], dir: 'back', seated: false },
  hall_chat_a: { id: 'hall_chat_a', x: 635, y: 682, nav: 'lobbyCenter', local: [], dir: 'right', seated: false },
  hall_chat_b: { id: 'hall_chat_b', x: 745, y: 682, nav: 'lobbyCenter', local: [], dir: 'left', seated: false },
  cafe_coffee_mach: { id: 'cafe_coffee_mach', x: 1226, y: 656, nav: 'cafeBarMid', local: [{ x: 1226, y: 674 }], dir: 'back', seated: false },
  cafe_stool1: { id: 'cafe_stool1', x: 1316, y: 656, nav: 'cafeBarMid', local: [{ x: 1316, y: 674 }], dir: 'back', seated: true },
  cafe_stool2: { id: 'cafe_stool2', x: 1172, y: 656, nav: 'cafeAisle', local: [], dir: 'back', seated: false },
  lounge_left: { id: 'lounge_left', x: 1118, y: 744, nav: 'cafeLounge', local: [{ x: 1118, y: 696 }], dir: 'right', seated: true },
  lounge_right: { id: 'lounge_right', x: 1246, y: 744, nav: 'cafeLounge', local: [{ x: 1246, y: 696 }], dir: 'left', seated: true },
  cafe_table_left: { id: 'cafe_table_left', x: 1288, y: 742, nav: 'cafeBarMid', local: [{ x: 1288, y: 690 }], dir: 'right', seated: true },
  cafe_table_right: { id: 'cafe_table_right', x: 1380, y: 742, nav: 'cafeBarMid', local: [{ x: 1380, y: 690 }], dir: 'left', seated: true },
};

// 100% Orthogonal furniture-free floor spots for Office Cat (every spot is a clean straight step from its nav node!)
const CAT_SPOTS: Array<{ x: number; y: number; nav: string; state: 'sleep' | 'sit' }> = [
  { x: 1172, y: 676, nav: 'cafeAisle', state: 'sleep' },
  { x: 1265, y: 686, nav: 'cafeBarMid', state: 'sit' },
  { x: 540, y: 652, nav: 'lobbyLeft', state: 'sleep' },
  { x: 720, y: 604, nav: 'lobbyMid', state: 'sit' },
  { x: 216, y: 256, nav: 'ceoDoorIn', state: 'sleep' },
];

function findNearestNavNode(x: number, y: number): string {
  let best = 'lobbyCenter';
  let bestD = Infinity;
  Object.entries(NAV_NODES).forEach(([k, pt]) => {
    const d = Math.hypot(pt.x - x, pt.y - y);
    if (d < bestD) { bestD = d; best = k; }
  });
  return best;
}

const DESK_LIST = [
  'desk_ceo', 'desk_assistant', 'desk_engineer', 'desk_researcher', 'desk_designer',
  'desk_analyst', 'desk_writer', 'desk_marketer', 'desk_critic', 'desk_factchecker',
];

function resolveDeskForAgent(a: PixelOfficeAgentProp, idx: number): string {
  const id = (a.id || '').toLowerCase();
  const n = normArKey(a.name || '');
  if (id === 'ceo' || n.includes('مايسترو')) return 'desk_ceo';
  if (id === 'assistant' || n.includes('ايدي اليمين')) return 'desk_assistant';
  if (id === 'engineer' || n.includes('بشمهندس')) return 'desk_engineer';
  if (id === 'researcher' || n.includes('رادار')) return 'desk_researcher';
  if (id === 'designer' || n.includes('مصمم')) return 'desk_designer';
  if (id === 'analyst' || n.includes('عقل')) return 'desk_analyst';
  if (id === 'writer' || n.includes('كاتب')) return 'desk_writer';
  if (id === 'marketer' || n.includes('تريند')) return 'desk_marketer';
  if (id === 'critic' || n.includes('قطط')) return 'desk_critic';
  if (id === 'factchecker' || n.includes('هبد')) return 'desk_factchecker';
  return DESK_LIST[idx % DESK_LIST.length];
}

function resolveStyle(a: PixelOfficeAgentProp) {
  const app = a.appearance || {};
  const id = (a.id || '').toLowerCase();
  const defaults: Record<string, { shirt: string; pants: string; hair: string; skin: string }> = {
    ceo: { shirt: '#dc2626', pants: '#1f2937', hair: '#d97706', skin: '#f1c27d' },
    assistant: { shirt: '#18181b', pants: '#111827', hair: '#1c1917', skin: '#f1c27d' },
    engineer: { shirt: '#f97316', pants: '#1e293b', hair: '#1f2937', skin: '#e0ac69' },
    researcher: { shirt: '#38bdf8', pants: '#1e293b', hair: '#451a03', skin: '#f1c27d' },
    designer: { shirt: '#ec4899', pants: '#1e1b4b', hair: '#3b0764', skin: '#f1c27d' },
    analyst: { shirt: '#8b5cf6', pants: '#1e293b', hair: '#111827', skin: '#e0ac69' },
    writer: { shirt: '#f472b6', pants: '#1e293b', hair: '#1c1917', skin: '#f1c27d' },
    marketer: { shirt: '#fb923c', pants: '#1e293b', hair: '#27272a', skin: '#e0ac69' },
    critic: { shirt: '#ef4444', pants: '#18181b', hair: '#111827', skin: '#f1c27d' },
    factchecker: { shirt: '#22c55e', pants: '#1e293b', hair: '#1c1917', skin: '#e0ac69' },
  };
  const d = defaults[id] || { shirt: a.color || '#38bdf8', pants: '#1e293b', hair: '#1f2937', skin: '#f1c27d' };
  return {
    shirt: app.shirtColor || app.jacketColor || d.shirt,
    pants: d.pants,
    hair: app.hairColor || d.hair,
    skin: app.skinTone || d.skin,
  };
}

const GLOBAL_SPRITE_CACHE = new Map<string, CustomSpriteEntry>();

function loadSpriteWithBounds(dataUrl: string): CustomSpriteEntry {
  const cached = GLOBAL_SPRITE_CACHE.get(dataUrl);
  if (cached) return cached;
  const entry: CustomSpriteEntry = { img: new Image(), ready: false, isTwoRow: false, boxes: [] };
  entry.img.onload = () => {
    const img = entry.img;
    const isTwoRow = img.naturalWidth / img.naturalHeight < 1.85;
    const rows = isTwoRow ? 2 : 1;
    const cols = 4;
    const fw = Math.max(1, Math.floor(img.naturalWidth / cols));
    const fh = Math.max(1, Math.floor(img.naturalHeight / rows));
    const boxes: SpriteBox[][] = [];
    try {
      const off = document.createElement('canvas');
      off.width = img.naturalWidth;
      off.height = img.naturalHeight;
      const octx = off.getContext('2d');
      if (octx) {
        octx.drawImage(img, 0, 0);
        for (let r = 0; r < rows; r++) {
          boxes[r] = [];
          for (let c = 0; c < cols; c++) {
            const sx = c * fw;
            const sy = r * fh;
            const data = octx.getImageData(sx, sy, fw, fh).data;
            let minX = fw, minY = fh, maxX = 0, maxY = 0, found = false;
            for (let y = 0; y < fh; y++) {
              for (let x = 0; x < fw; x++) {
                if (data[(y * fw + x) * 4 + 3] > 24) {
                  if (x < minX) minX = x;
                  if (x > maxX) maxX = x;
                  if (y < minY) minY = y;
                  if (y > maxY) maxY = y;
                  found = true;
                }
              }
            }
            boxes[r][c] = found
              ? { x: sx + minX, y: sy + minY, w: maxX - minX + 1, h: maxY - minY + 1 }
              : { x: sx, y: sy, w: fw, h: fh };
          }
        }
      }
          off.width = 0;
      off.height = 0;
    } catch {
      // Fallback to uniform grid cells
    }
    entry.boxes = boxes;
    entry.isTwoRow = isTwoRow;
    entry.ready = true;
  };
  entry.img.src = dataUrl;
  if (GLOBAL_SPRITE_CACHE.size > 40) {
    const firstKey = GLOBAL_SPRITE_CACHE.keys().next().value;
    if (firstKey) GLOBAL_SPRITE_CACHE.delete(firstKey);
  }
  GLOBAL_SPRITE_CACHE.set(dataUrl, entry);
  return entry;
}

function playRetroSfx(type: 'door' | 'click' | 'done' | 'meow' | 'coffee', enabled: boolean) {
  if (!enabled) return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ac = new AudioCtx();
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.connect(gain);
    gain.connect(ac.destination);
    const now = ac.currentTime;
    if (type === 'door') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.14);
      gain.gain.setValueAtTime(0.025, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now); osc.stop(now + 0.17);
    } else if (type === 'meow') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.09);
      osc.frequency.exponentialRampToValueAtTime(540, now + 0.24);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.start(now); osc.stop(now + 0.27);
    } else if (type === 'coffee') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(660, now + 0.14);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now); osc.stop(now + 0.19);
    } else if (type === 'click') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(740, now + 0.06);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.start(now); osc.stop(now + 0.09);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587, now);
      osc.frequency.setValueAtTime(880, now + 0.09);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now); osc.stop(now + 0.3);
    }
    window.setTimeout(() => { try { ac.close(); } catch {} }, 400);
  } catch {
    // Ignore audio errors
  }
}

const CLICK_GREETINGS_AR = [
  'أهلاً يا ريس! جاهز لأي مهمة.',
  'معاك على طول — أؤمرني!',
  'شغال ومصحصح، محتاج حاجة؟',
  'تحت أمرك يا كبير!',
  'موجود ومركز — ابعتلي الشغل!',
];

export const PixelOfficeCanvas: React.FC<PixelOfficeCanvasProps> = ({
  agents,
  providers,
  selectedAgentId,
  onSelectAgent,
  isRunning = false,
  lang = 'ar',
  activePrompt = '',
  totalTokens = 0,
}) => {
  const isAr = lang === 'ar';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const catImgRef = useRef<HTMLImageElement | null>(null);
  const customSpritesRef = useRef<Record<string, CustomSpriteEntry>>({});
  const simRef = useRef<Record<string, SimAgentState>>({});
  const dustRef = useRef<Particle[]>([]);
  const steamRef = useRef<Particle[]>([]);
  const heartsRef = useRef<Particle[]>([]);
  const doorsRef = useRef({ meetOpen: 0, meetWasOpen: false, ceoGlow: 0 });
  const catRef = useRef({
    x: 1172, y: 688, nav: 'cafeAisle',
    path: [] as NavPoint[],
    state: 'sleep' as 'sleep' | 'walk' | 'sit',
    targetState: 'sleep' as 'sleep' | 'sit',
    dir: 'right' as 'left' | 'right' | 'up' | 'down',
    nextAt: performance.now() + 7000,
    walkPhase: 0,
    petCooldown: 0,
  });

  const [timeStage, setTimeStage] = useState<0 | 1 | 2>(getInitialTimeStage);
  const [sfxEnabled, setSfxEnabled] = useState(false);
  const [serverCardOpen, setServerCardOpen] = useState(false);
  const [whiteboardActive, setWhiteboardActive] = useState(false);
  const [postItCount, setPostItCount] = useState(2);
  const [mvpId, setMvpId] = useState<string | null>(null);

  const localProvider = useMemo(
    () => (providers || []).find((p) => p.enabled !== false && (p.baseUrl?.includes('127.0.0.1') || p.baseUrl?.includes('localhost'))) || providers?.[0],
    [providers]
  );

  const propsRef = useRef({
    agents, selectedAgentId, isRunning, isAr, activePrompt, timeStage, sfxEnabled, localProvider, whiteboardActive, postItCount, mvpId,
  });
  propsRef.current = {
    agents, selectedAgentId, isRunning, isAr, activePrompt, timeStage, sfxEnabled, localProvider, whiteboardActive, postItCount, mvpId,
  };

  useEffect(() => {
    const img = new Image();
    img.src = './assets/office-pixel-rpg.jpg';
    img.onload = () => { bgImgRef.current = img; };
    const cImg = new Image();
    cImg.src = './assets/office-cat-sprite.png';
    cImg.onload = () => { catImgRef.current = cImg; };
  }, []);

  useEffect(() => {
    const loadCustom = () => {
      try {
        const raw = JSON.parse(localStorage.getItem('sweet.customSpriteSheets.v1') || '{}') as Record<string, string>;
        const next: Record<string, CustomSpriteEntry> = {};
        Object.entries(raw).forEach(([k, dataUrl]) => {
          if (!dataUrl) return;
          const entry = loadSpriteWithBounds(dataUrl);
          next[k] = entry;
          next[normArKey(k)] = entry;
        });
        customSpritesRef.current = next;
      } catch {}
    };
    loadCustom();
    window.addEventListener('sweet-custom-sprite-changed', loadCustom);
    window.addEventListener('storage', loadCustom);
    return () => {
      window.removeEventListener('sweet-custom-sprite-changed', loadCustom);
      window.removeEventListener('storage', loadCustom);
    };
  }, []);

  const isSlotFree = (slotId: string, ignoreAgentId: string | null) =>
    !Object.values(simRef.current).some((s) => s.id !== ignoreAgentId && s.slotId === slotId);

  const moveAgentToSlot = (
    agentId: string,
    targetSlotId: string,
    status: string,
    emote = '',
    bubble = '',
    mood: PixelMood = 'focused',
    onArrive?: () => void
  ) => {
    const st = simRef.current[agentId];
    const nextSlot = SLOTS[targetSlotId];
    if (!st || !nextSlot) return;
    const curSlot = SLOTS[st.slotId];

    const pts: NavPoint[] = [];
    let startNav: string;
    if (st.path.length > 0) {
      // Mid-walk reroute: ALWAYS start from nearest corridor node to current position (never cut through walls!)
      startNav = findNearestNavNode(st.x, st.y);
      pts.push({ ...NAV_NODES[startNav] });
    } else {
      if (curSlot && curSlot.local.length) {
        [...curSlot.local].reverse().forEach((p) => pts.push({ ...p }));
      }
      startNav = curSlot ? curSlot.nav : findNearestNavNode(st.x, st.y);
    }
    findNavPath(startNav, nextSlot.nav).forEach((p) => pts.push(p));
    if (nextSlot.local.length) {
      nextSlot.local.forEach((p) => pts.push({ ...p }));
    }
    pts.push({ x: nextSlot.x, y: nextSlot.y });

    st.slotId = targetSlotId;
    st.path = pts;
    st.status = 'walking';
    st.seated = false;
    st.targetStatus = status;
    st.targetDir = nextSlot.dir;
    st.targetSeated = nextSlot.seated;
    st.targetMood = mood;
    st.targetEmote = emote;
    st.targetBubble = bubble;
    st.onArrive = onArrive || null;
  };

  // Sync agents prop + Real Delegation Walk + Task Completion Celebration & MVP + Post-its!
  useEffect(() => {
    const now = performance.now();
    const ceoAgent = agents.find((a) => a.id === 'ceo' || normArKey(a.name).includes('مايسترو'));

    agents.forEach((a, idx) => {
      const desk = resolveDeskForAgent(a, idx);
      let st = simRef.current[a.id];
      if (!st) {
        const s = SLOTS[desk] || SLOTS.desk_assistant;
        st = {
          id: a.id, name: a.name, x: s.x, y: s.y, sepX: 0, sepY: 0,
          slotId: desk, deskSlot: desk, dir: s.dir, seated: s.seated,
          path: [], status: 'idle', targetStatus: 'idle', targetDir: s.dir, targetSeated: s.seated,
          targetMood: 'focused', targetEmote: '', targetBubble: '',
          walkPhase: 0, lastStepFrame: 0, dirLockTimer: 0, autoMood: 'focused',
          heldItem: '', emote: '', emoteUntil: 0, bubble: '', bubbleUntil: 0,
          nextActionAt: now + 2800 + idx * 1200 + Math.random() * 3500,
          wasActive: false, tasksDone: 0, onArrive: null,
        };
        simRef.current[a.id] = st;
      } else {
        st.name = a.name;
      }

      if (a.awaiting) {
        st.autoMood = 'stressed';
        st.emote = '⚠️'; st.emoteUntil = now + 5000;
        st.bubble = isAr ? 'محتاج موافقتك!' : 'Need your approval!'; st.bubbleUntil = now + 5000;
        if (st.slotId !== st.deskSlot) moveAgentToSlot(a.id, st.deskSlot, 'working', '⚠️', st.bubble, 'stressed');
      } else if (a.active) {
        const justStarted = !st.wasActive;
        st.wasActive = true;
        const mood: PixelMood = a.id === 'critic' ? 'annoyed' : 'focused';
        st.autoMood = mood;
        if (st.slotId !== st.deskSlot) {
          moveAgentToSlot(a.id, st.deskSlot, 'working', '💻', a.statusLabel || '', mood);
        } else {
          st.status = 'working';
          if (a.statusLabel) { st.bubble = a.statusLabel; st.bubbleUntil = now + 4200; }
        }

        // Real Delegation Walk: Maestro physically delivers task clipboard to Dev Hub specialists!
        if (justStarted && ceoAgent && a.id !== ceoAgent.id) {
          const ceoSim = simRef.current[ceoAgent.id];
          const inspectMap: Record<string, string> = {
            engineer: 'dev_inspect_eng',
            researcher: 'dev_inspect_res',
            designer: 'dev_inspect_des',
            analyst: 'dev_inspect_ana',
          };
          const targetInspect = inspectMap[a.id];
          if (ceoSim && ceoSim.path.length === 0 && targetInspect && isSlotFree(targetInspect, ceoAgent.id)) {
            ceoSim.heldItem = 'task';
            moveAgentToSlot(ceoAgent.id, targetInspect, 'delegate', '📋', isAr ? ('مهمة جديدة يا ' + a.name + '!') : ('New task for ' + a.name), 'excited', () => {
              ceoSim.heldItem = '';
              window.setTimeout(() => {
                if (simRef.current[ceoAgent.id]) {
                  moveAgentToSlot(ceoAgent.id, ceoSim.deskSlot, 'idle', '✨', '', 'happy');
                }
              }, 2200);
            });
          }
        }
      } else if (st.wasActive) {
        st.wasActive = false;
        st.tasksDone += 1;
        st.status = 'idle';
        st.autoMood = 'happy';
        st.emote = '🎉'; st.emoteUntil = now + 4500;
        st.bubble = isAr ? 'خلصت المهمة! وقت القهوة ☕' : 'Task done! Coffee break!'; st.bubbleUntil = now + 3800;
        setPostItCount((c) => Math.min(12, c + 1));
        setMvpId((prev) => {
          const prevDone = prev && simRef.current[prev] ? simRef.current[prev].tasksDone : 0;
          return st.tasksDone >= prevDone ? a.id : prev;
        });
        playRetroSfx('done', propsRef.current.sfxEnabled);
        const freeCafe = ['cafe_coffee_mach', 'cafe_stool1', 'cafe_stool2', 'lounge_left'].find((sid) => isSlotFree(sid, a.id));
        if (freeCafe) {
          window.setTimeout(() => {
            if (simRef.current[a.id] && !propsRef.current.isRunning) {
              moveAgentToSlot(a.id, freeCafe, 'cafe', '☕', '', 'happy', () => {
                if (simRef.current[a.id]) {
                  simRef.current[a.id].heldItem = Math.random() < 0.65 ? 'coffee' : 'donut';
                }
              });
            }
          }, 1800);
        }
      }
    });
  }, [agents, isAr]);

  // Ambient live Qwen3-8B banter pairs
  useEffect(() => {
    const banterTimer = window.setInterval(async () => {
      const { agents: list, isRunning: busy, activePrompt: recent, localProvider: lp } = propsRef.current;
      if (busy || list.length < 2) return;
      const idle = list.filter((a) => {
        const s = simRef.current[a.id];
        return s && !a.active && !a.awaiting && s.path.length === 0;
      });
      if (idle.length < 2) return;

      const pairSlots =
        isSlotFree('lounge_left', null) && isSlotFree('lounge_right', null)
          ? ['lounge_left', 'lounge_right']
          : isSlotFree('hall_chat_a', null) && isSlotFree('hall_chat_b', null)
            ? ['hall_chat_a', 'hall_chat_b']
            : null;
      if (!pairSlots) return;

      const i1 = Math.floor(Math.random() * idle.length);
      const i2 = (i1 + 1 + Math.floor(Math.random() * (idle.length - 1))) % idle.length;
      const a1 = idle[i1], a2 = idle[i2];

      const banter = await generateLiveBanter({
        nameA: a1.name,
        nameB: a2.name,
        recentPrompt: recent,
        baseUrl: lp?.baseUrl,
        model: lp?.defaultModel,
        isRunning: propsRef.current.isRunning,
      }).catch(() => pickFallbackBanter());
      if (!banter) return;

      let arrived = 0;
      const onBoth = () => {
        arrived += 1;
        if (arrived < 2) return;
        const s1 = simRef.current[a1.id], s2 = simRef.current[a2.id];
        if (!s1 || !s2) return;
        const now = performance.now();
        s1.autoMood = banter.moodA || 'happy';
        s2.autoMood = banter.moodB || 'excited';
        s1.emote = '💬'; s1.emoteUntil = now + 3500;
        s1.bubble = banter.a; s1.bubbleUntil = now + 3800;
        window.setTimeout(() => {
          const s2Cur = simRef.current[a2.id];
          if (!s2Cur) return;
          const n2 = performance.now();
          s2Cur.emote = '✨'; s2Cur.emoteUntil = n2 + 3500;
          s2Cur.bubble = banter.b; s2Cur.bubbleUntil = n2 + 3800;
        }, 2400);
      };

      moveAgentToSlot(a1.id, pairSlots[0], 'social', '💬', '', 'happy', onBoth);
      window.setTimeout(() => {
        moveAgentToSlot(a2.id, pairSlots[1], 'social', '💬', '', 'excited', onBoth);
      }, 650);
    }, 26000);

    return () => window.clearInterval(banterTimer);
  }, []);

  // 60fps Main Render & Living AI Loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let steamAccum = 0;

    const runAutonomousDecision = (agent: PixelOfficeAgentProp, now: number) => {
      const st = simRef.current[agent.id];
      if (!st || st.path.length > 0 || agent.active || agent.awaiting) return;

      st.nextActionAt = now + 6500 + Math.random() * 10500;

      if (st.slotId !== st.deskSlot && Math.random() < 0.56) {
        moveAgentToSlot(agent.id, st.deskSlot, 'idle', '', '', 'focused');
        return;
      }

      const id = (agent.id || '').toLowerCase();
      const r = Math.random();

      if ((id === 'ceo' || normArKey(agent.name).includes('مايسترو')) && r < 0.50) {
        const inspectSpots = ['dev_inspect_eng', 'dev_inspect_ana', 'dev_inspect_des', 'dev_inspect_res'].filter((s) => isSlotFree(s, agent.id));
        if (inspectSpots.length) {
          const spot = inspectSpots[Math.floor(Math.random() * inspectSpots.length)];
          moveAgentToSlot(agent.id, spot, 'inspect', '👀', propsRef.current.isAr ? 'الشغل ماشي تمام يا أبطال؟' : 'How is progress?', 'excited', () => {
            window.setTimeout(() => {
              if (simRef.current[agent.id] && !propsRef.current.isRunning) {
                moveAgentToSlot(agent.id, st.deskSlot, 'idle', '✨', '', 'happy');
              }
            }, 4600);
          });
          return;
        }
      }

      if ((id === 'engineer' || id === 'researcher' || id === 'assistant') && r < 0.24 && isSlotFree('server_check', agent.id)) {
        moveAgentToSlot(agent.id, 'server_check', 'server', '🔧', propsRef.current.isAr ? 'تشييك سريع على سيرفر Qwen3' : 'Checking Qwen3 server', 'focused');
        return;
      }

      const pool = [
        { slot: 'cafe_coffee_mach', emote: '☕', bubble: 'محتاج فنجان قهوة مظبوط', mood: 'happy' as PixelMood, snack: true },
        { slot: 'cafe_stool1', emote: '🍩', bubble: 'بريك قهوة ودونات!', mood: 'happy' as PixelMood, snack: true },
        { slot: 'cafe_stool2', emote: '🎵', bubble: 'جو رايق النهاردة', mood: 'happy' as PixelMood, snack: true },
        { slot: 'lounge_left', emote: '📱', bubble: 'استراحة 5 دقايق', mood: 'happy' as PixelMood, snack: false },
        { slot: 'lounge_right', emote: '🎵', bubble: 'بفصل شوية', mood: 'happy' as PixelMood, snack: false },
        { slot: 'cafe_table_left', emote: '☕', bubble: 'قعدة رايقة على الترابيزة', mood: 'happy' as PixelMood, snack: true },
        { slot: 'cafe_table_right', emote: '🍩', bubble: 'أحلى بريك في الكافيه', mood: 'happy' as PixelMood, snack: true },
        { slot: 'noticeboard', emote: '📌', bubble: 'نشوف الإنجازات على البوردة', mood: 'focused' as PixelMood, snack: false },
        { slot: 'ceo_bookshelf', emote: '📚', bubble: 'بدور على مرجع سريع', mood: 'focused' as PixelMood, snack: false },
        { slot: 'whiteboard_pres', emote: '💡', bubble: 'جاتلي فكرة جامدة!', mood: 'excited' as PixelMood, snack: false },
        { slot: 'meet_watch_l', emote: '📊', bubble: 'براجع الخطة', mood: 'focused' as PixelMood, snack: false },
        { slot: 'hall_chat_a', emote: '✨', bubble: 'يوم شغل ممتع!', mood: 'happy' as PixelMood, snack: false },
        { slot: 'dev_inspect_eng', emote: '👀', bubble: 'ورّيني عملت إيه!', mood: 'happy' as PixelMood, snack: false },
        { slot: 'ceo_visitor', emote: '📋', bubble: 'يا مايسترو عندي تحديث', mood: 'focused' as PixelMood, snack: false },
      ].filter((item) => item.slot !== st.slotId && isSlotFree(item.slot, agent.id));

      if (!pool.length) return;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      moveAgentToSlot(agent.id, pick.slot, 'activity', pick.emote, propsRef.current.isAr ? pick.bubble : '', pick.mood, () => {
        if (pick.snack && simRef.current[agent.id]) {
          simRef.current[agent.id].heldItem = Math.random() < 0.62 ? 'coffee' : 'donut';
        }
      });
    };

    const drawWindowScenery = (ctx: CanvasRenderingContext2D, stage: 0 | 1 | 2, t: number) => {
      // CEO Office window + 3 Dev Hub windows
      const wins = [
        { x: 184, y: 69, w: 60, h: 36 },
        { x: 580, y: 69, w: 62, h: 36 },
        { x: 689, y: 69, w: 62, h: 36 },
        { x: 798, y: 69, w: 62, h: 36 },
      ];
      wins.forEach((win, wi) => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(win.x, win.y, win.w, win.h);
        ctx.clip();
        if (stage === 0) {
          ctx.fillStyle = 'rgba(125, 211, 252, 0.25)';
          ctx.fillRect(win.x, win.y, win.w, win.h);
          const cx = win.x + ((t * 7 + wi * 22) % (win.w + 24)) - 12;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.fillRect(Math.round(cx), win.y + 8, 14, 5);
          ctx.fillRect(Math.round(cx + 3), win.y + 5, 8, 4);
        } else if (stage === 1) {
          ctx.fillStyle = 'rgba(251, 146, 60, 0.35)';
          ctx.fillRect(win.x, win.y, win.w, win.h);
          ctx.fillStyle = 'rgba(253, 224, 71, 0.55)';
          ctx.fillRect(win.x + 10, win.y + 18, 12, 12);
        } else {
          ctx.fillStyle = 'rgba(15, 23, 52, 0.72)';
          ctx.fillRect(win.x, win.y, win.w, win.h);
          for (let s = 0; s < 5; s++) {
            const tw = Math.sin(t * 3.5 + s * 2.1 + wi) > 0.15 ? 0.9 : 0.25;
            ctx.fillStyle = 'rgba(254, 240, 138, ' + tw + ')';
            ctx.fillRect(win.x + 7 + s * 11, win.y + 6 + ((s * 7 + wi * 5) % 22), 2, 2);
          }
        }
        ctx.restore();
      });
    };

    const drawNoticeboardPostIts = (ctx: CanvasRenderingContext2D, count: number) => {
      const colors = ['#fde047', '#f472b6', '#4ade80', '#38bdf8', '#fb923c', '#c084fc'];
      for (let i = 0; i < Math.min(12, count); i++) {
        const col = i % 6;
        const row = Math.floor(i / 6);
        ctx.fillStyle = colors[i % colors.length];
        ctx.fillRect(556 + col * 9, 520 + row * 10, 6, 6);
      }
    };

    const drawOfficeCat = (ctx: CanvasRenderingContext2D, t: number) => {
      const cat = catRef.current;
      const cImg = catImgRef.current;
      ctx.save();
      ctx.translate(Math.round(cat.x), Math.round(cat.y));
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(0, 1, cat.state === 'sleep' ? 15 : 13, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      if (cImg && cImg.complete && cImg.naturalWidth >= 80) {
        // 4x4 sprite sheet: Row 0 = walk right (flip for left), Row 1 = sit/sleep, Row 2 = walk down (front), Row 3 = walk up (back)
        const cols = 4;
        const rows = cImg.naturalHeight >= cImg.naturalWidth * 0.85 ? 4 : cImg.naturalHeight >= cImg.naturalWidth * 0.4 ? 2 : 1;
        const fw = cImg.naturalWidth / cols;
        const fh = cImg.naturalHeight / rows;
        let row = 0;
        let col = 0;
        let flipX = false;

        if (cat.state === 'walk') {
          col = Math.floor(cat.walkPhase) % 4;
          if (rows >= 4 && cat.dir === 'down') {
            row = 2;
          } else if (rows >= 4 && cat.dir === 'up') {
            row = 3;
          } else {
            row = 0;
            flipX = cat.dir === 'left';
          }
        } else if (cat.state === 'sit') {
          row = rows > 1 ? 1 : 0;
          col = rows > 1 ? ((t % 4.5) > 3.4 ? 1 : 0) : 2;
        } else {
          row = rows > 1 ? 1 : 0;
          // Stay calmly curled in one consistent sleep pose (no snapping between two different poses!)
          col = rows > 1 ? 2 : 3;
        }

        const drawSize = 38;
        ctx.save();
        if (flipX) ctx.scale(-1, 1);
        if (cat.state === 'sleep') {
          const breath = 1 + Math.sin(t * 1.8) * 0.025;
          ctx.scale(breath, 2 - breath);
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(cImg, col * fw, row * fh, fw, fh, Math.round(-drawSize / 2), -drawSize + 3, drawSize, drawSize);
        ctx.restore();
      }
      if (cat.state === 'sleep') {
        ctx.fillStyle = '#93c5fd';
        ctx.font = '700 10px Consolas, monospace';
        ctx.fillText('z', 13, -15 - Math.sin(t * 2.4) * 3);
      }
      ctx.restore();
    };

    // Layer 1 (drawn BEFORE agents): seamless tiled floor gap when Meeting Room door slides open
    const drawMeetingDoorBg = (ctx: CanvasRenderingContext2D, openAmt: number) => {
      if (openAmt <= 0.02) return;
      const x0 = 1188, y0 = 294, totalW = 78, h = 68;
      const halfW = totalW / 2;
      const slide = Math.round(openAmt * 34);
      const gapW = slide * 2;
      const gapX = x0 + halfW - slide;

      ctx.save();
      ctx.fillStyle = '#b99b78';
      ctx.fillRect(gapX, y0 + 2, gapW, 20);
      ctx.fillStyle = '#c9c4bc';
      ctx.fillRect(gapX, y0 + 22, gapW, h - 22);
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.22)';
      ctx.lineWidth = 1;
      for (let gx = Math.ceil(gapX / 24) * 24; gx < gapX + gapW; gx += 24) {
        ctx.beginPath(); ctx.moveTo(gx, y0 + 22); ctx.lineTo(gx, y0 + h); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
      ctx.fillRect(gapX, y0 + 20, gapW, 3);
      ctx.restore();
    };

    // Layer 2 (drawn in Y-sort at y=362): ONLY the translucent sliding glass panels & sleek track (never blocks doorway!)
    const drawMeetingDoorGlass = (ctx: CanvasRenderingContext2D, openAmt: number) => {
      const x0 = 1188, y0 = 294, totalW = 78, h = 68;
      const halfW = totalW / 2;
      const slide = Math.round(openAmt * 34);

      ctx.save();
      ctx.beginPath();
      ctx.rect(x0 - 38, y0 - 8, totalW + 76, h + 12);
      ctx.clip();

      const lx = x0 - slide;
      const rx = x0 + halfW + slide;
      [lx, rx].forEach((px, idx) => {
        ctx.fillStyle = 'rgba(147, 212, 238, 0.34)';
        ctx.fillRect(px + 2, y0 + 2, halfW - 4, h - 4);
        ctx.fillStyle = 'rgba(255,255,255,0.24)';
        ctx.fillRect(px + 7, y0 + 8, 5, 22);
        ctx.fillRect(px + 15, y0 + 16, 3, 14);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(px + 1, y0 + 1, halfW - 2, h - 2);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(idx === 0 ? px + halfW - 7 : px + 4, y0 + 26, 3, 14);
      });

      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x0 - 6, y0 - 4, totalW + 12, 5);
      ctx.fillStyle = openAmt > 0.12 ? '#22c55e' : '#64748b';
      ctx.fillRect(x0 + halfW - 4, y0 - 3, 8, 3);
      ctx.restore();
    };

    const drawLiveWallClock = (ctx: CanvasRenderingContext2D) => {
      const cx = 114, cy = 100, r = 11;
      const d = new Date();
      const minAng = ((d.getMinutes() + d.getSeconds() / 60) / 60) * Math.PI * 2 - Math.PI / 2;
      const hrAng = (((d.getHours() % 12) + d.getMinutes() / 60) / 12) * Math.PI * 2 - Math.PI / 2;
      ctx.save();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.arc(cx, cy, r - 2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#334155'; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(hrAng) * 5, cy + Math.sin(hrAng) * 5); ctx.stroke();
      ctx.strokeStyle = '#e5192b'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(minAng) * 7.5, cy + Math.sin(minAng) * 7.5); ctx.stroke();
      ctx.restore();
    };

    // 10/10 Verified Custom Sprite Walk: splitRatio=0.83 keeps hands & coat 100% intact!
    const drawCustomSprite = (ctx: CanvasRenderingContext2D, entry: CustomSpriteEntry, st: SimAgentState, t: number) => {
      const img = entry.img;
      let colIdx = st.dir === 'front' ? 0 : st.dir === 'back' ? 1 : st.dir === 'left' ? 2 : 3;
      let rowIdx = 0;
      if (entry.isTwoRow && st.dir === 'front' && st.status !== 'walking') {
        if (st.autoMood === 'happy') { rowIdx = 1; colIdx = 0; }
        else if (st.autoMood === 'stressed') { rowIdx = 1; colIdx = 1; }
        else if (st.autoMood === 'excited') { rowIdx = 1; colIdx = 2; }
        else if (st.autoMood === 'annoyed') { rowIdx = 1; colIdx = 3; }
      }
      const box = (entry.boxes[rowIdx] && entry.boxes[rowIdx][colIdx]) || {
        x: colIdx * (img.naturalWidth / 4),
        y: rowIdx * (img.naturalHeight / (entry.isTwoRow ? 2 : 1)),
        w: img.naturalWidth / 4,
        h: img.naturalHeight / (entry.isTwoRow ? 2 : 1),
      };

      const drawH = 56;
      const drawW = Math.round((box.w / box.h) * drawH);
      const dx0 = Math.round(-drawW / 2);
      ctx.imageSmoothingEnabled = false;

      if (st.status !== 'walking') {
        const idleY = (Math.sin(t * 2.4 + st.x * 0.03) > 0.72 ? -1 : 0) + (st.seated ? 4 : 0);
        ctx.drawImage(img, box.x, box.y, box.w, box.h, dx0, -drawH + idleY, drawW, drawH);
        return;
      }

      const frame = Math.floor(st.walkPhase) % 4;
      const bodyBobY = frame === 1 || frame === 3 ? -2 : 0;

      // Split strictly BELOW hands/coat (83%) so hands NEVER detach or glitch!
      const splitRatio = 0.83;
      const srcTopH = Math.round(box.h * splitRatio);
      const srcBotH = Math.max(1, box.h - srcTopH);
      const dstTopH = Math.round(drawH * splitRatio);
      const dstBotH = Math.max(1, drawH - dstTopH);

      const isSide = st.dir === 'left' || st.dir === 'right';
      const halfSrcW = Math.floor(box.w / 2);
      const rightSrcW = box.w - halfSrcW;
      const halfDstW = Math.floor(drawW / 2);
      const rightDstW = drawW - halfDstW;

      let leftLegX = 0, leftLegY = 0, rightLegX = 0, rightLegY = 0;
      if (isSide) {
        // Subtle 1.5px boot shift on side view so boots never tear apart
        const stride = frame === 1 ? 1.5 : frame === 3 ? -1.5 : 0;
        leftLegX = stride;
        rightLegX = -stride;
        leftLegY = frame === 1 ? -1 : 0;
        rightLegY = frame === 3 ? -1 : 0;
      } else {
        // Crisp 2px alternating boot lift on front/back view
        leftLegY = frame === 1 ? -2 : 0;
        rightLegY = frame === 3 ? -2 : 0;
      }

      ctx.drawImage(img, box.x, box.y + srcTopH, halfSrcW, srcBotH, Math.round(dx0 + leftLegX), -dstBotH + leftLegY, halfDstW, dstBotH);
      ctx.drawImage(img, box.x + halfSrcW, box.y + srcTopH, rightSrcW, srcBotH, Math.round(dx0 + halfDstW + rightLegX), -dstBotH + rightLegY, rightDstW, dstBotH);
      ctx.drawImage(img, box.x, box.y, box.w, srcTopH + 1, dx0, -drawH + bodyBobY, drawW, dstTopH + 1);
    };

    const drawProceduralAgent = (ctx: CanvasRenderingContext2D, a: PixelOfficeAgentProp, st: SimAgentState, t: number, walkFrame: number) => {
      const style = resolveStyle(a);
      const P = 2.6;
      const ink = '#14141b';
      const isWalk = st.status === 'walking';
      const oy = (isWalk ? (walkFrame === 1 || walkFrame === 3 ? -2 : 0) : Math.sin(t * 2.5 + a.name.length) > 0.68 ? -1 : 0) + (st.seated ? 4 : 0);
      const legL = isWalk ? (walkFrame === 1 ? -2.5 : walkFrame === 3 ? 1.5 : 0) : 0;
      const legR = isWalk ? (walkFrame === 3 ? -2.5 : walkFrame === 1 ? 1.5 : 0) : 0;
      const armSwing = isWalk ? (walkFrame === 1 ? 2 : walkFrame === 3 ? -2 : 0) : 0;
      const isBlink = ((t + a.name.length * 0.7) % 4.2) > 4.02;

      // Legs + sneakers
      ctx.fillStyle = ink;
      ctx.fillRect(Math.round(-3.8 * P), Math.round(-6.5 * P + oy + legL), Math.round(3 * P), Math.round(6.5 * P));
      ctx.fillRect(Math.round(0.8 * P), Math.round(-6.5 * P + oy + legR), Math.round(3 * P), Math.round(6.5 * P));
      ctx.fillStyle = style.pants;
      ctx.fillRect(Math.round(-3.3 * P), Math.round(-6 * P + oy + legL), Math.round(2 * P), Math.round(4.4 * P));
      ctx.fillRect(Math.round(1.3 * P), Math.round(-6 * P + oy + legR), Math.round(2 * P), Math.round(4.4 * P));
      // Shoes
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(Math.round(-3.3 * P), Math.round(-1.8 * P + oy + legL), Math.round(2.2 * P), Math.round(1.3 * P));
      ctx.fillRect(Math.round(1.1 * P), Math.round(-1.8 * P + oy + legR), Math.round(2.2 * P), Math.round(1.3 * P));

      // Swinging arms (behind torso)
      ctx.fillStyle = ink;
      ctx.fillRect(Math.round(-5.8 * P), Math.round(-13.5 * P + oy + armSwing), Math.round(2.2 * P), Math.round(6.5 * P));
      ctx.fillRect(Math.round(3.6 * P), Math.round(-13.5 * P + oy - armSwing), Math.round(2.2 * P), Math.round(6.5 * P));
      ctx.fillStyle = style.shirt;
      ctx.fillRect(Math.round(-5.3 * P), Math.round(-13 * P + oy + armSwing), Math.round(1.4 * P), Math.round(3.6 * P));
      ctx.fillRect(Math.round(3.9 * P), Math.round(-13 * P + oy - armSwing), Math.round(1.4 * P), Math.round(3.6 * P));
      ctx.fillStyle = style.skin;
      ctx.fillRect(Math.round(-5.3 * P), Math.round(-9.4 * P + oy + armSwing), Math.round(1.4 * P), Math.round(1.8 * P));
      ctx.fillRect(Math.round(3.9 * P), Math.round(-9.4 * P + oy - armSwing), Math.round(1.4 * P), Math.round(1.8 * P));

      // Torso + shaded jacket/shirt + collar
      ctx.fillStyle = ink;
      ctx.fillRect(Math.round(-4.4 * P), Math.round(-14 * P + oy), Math.round(8.8 * P), Math.round(8 * P));
      ctx.fillStyle = style.shirt;
      ctx.fillRect(Math.round(-3.6 * P), Math.round(-13.2 * P + oy), Math.round(7.2 * P), Math.round(6.5 * P));
      // Subtle RPG shading + white V-collar
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(Math.round(-3.6 * P), Math.round(-13.2 * P + oy), Math.round(7.2 * P), Math.round(1.6 * P));
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(Math.round(-3.6 * P), Math.round(-8.2 * P + oy), Math.round(7.2 * P), Math.round(1.5 * P));
      if (st.dir !== 'back') {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(Math.round(-1.2 * P), Math.round(-13.2 * P + oy), Math.round(2.4 * P), Math.round(1.6 * P));
      }

      // Rounded 16-bit RPG Head
      const hy = Math.round(-22.2 * P + oy);
      ctx.fillStyle = ink;
      ctx.fillRect(Math.round(-4.2 * P), hy + 2, Math.round(8.4 * P), Math.round(7.8 * P));
      ctx.fillRect(Math.round(-3.4 * P), hy, Math.round(6.8 * P), Math.round(8.4 * P));
      ctx.fillStyle = style.skin;
      ctx.fillRect(Math.round(-3.4 * P), hy + Math.round(1.4 * P), Math.round(6.8 * P), Math.round(6.4 * P));

      // Layered RPG Hair + Specular Shine
      ctx.fillStyle = style.hair;
      ctx.fillRect(Math.round(-3.8 * P), hy + 1, Math.round(7.6 * P), Math.round(2.8 * P));
      ctx.fillRect(Math.round(-4 * P), hy + Math.round(2 * P), Math.round(1.2 * P), Math.round(2.4 * P));
      ctx.fillRect(Math.round(2.8 * P), hy + Math.round(2 * P), Math.round(1.2 * P), Math.round(2.4 * P));
      if (st.dir === 'back') {
        ctx.fillRect(Math.round(-3.8 * P), hy + Math.round(2.2 * P), Math.round(7.6 * P), Math.round(4.6 * P));
      }
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(Math.round(-2.2 * P), hy + Math.round(1.1 * P), Math.round(3.6 * P), Math.round(0.9 * P));

      // Expressive Eyes + Role Accents (Glasses / Headset)
      if (st.dir !== 'back') {
        const exOff = st.dir === 'left' ? -1.4 : st.dir === 'right' ? 1.4 : 0;
        const eyeH = isBlink ? 1 : Math.round(1.3 * P);
        const eyeY = hy + Math.round(4.4 * P) + (isBlink ? 2 : 0);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(Math.round((-2.1 + exOff) * P), eyeY, Math.round(1 * P), eyeH);
        ctx.fillRect(Math.round((1.1 + exOff) * P), eyeY, Math.round(1 * P), eyeH);
        if (!isBlink) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(Math.round((-2.1 + exOff) * P), eyeY, 1.5, 1.5);
          ctx.fillRect(Math.round((1.1 + exOff) * P), eyeY, 1.5, 1.5);
        }
        // Subtle glasses for analyst / researcher / factchecker
        if (a.id === 'analyst' || a.id === 'researcher' || a.id === 'factchecker') {
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(Math.round((-2.6 + exOff) * P), hy + Math.round(3.9 * P), Math.round(2.1 * P), Math.round(2 * P));
          ctx.strokeRect(Math.round((0.5 + exOff) * P), hy + Math.round(3.9 * P), Math.round(2.1 * P), Math.round(2 * P));
        }
        // Subtle headset mic for engineer / marketer
        if (a.id === 'engineer' || a.id === 'marketer') {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(Math.round(-4.4 * P), hy + Math.round(3.6 * P), Math.round(1 * P), Math.round(2.2 * P));
        }
      }
    };

    const tick = (now: number) => {
      if (document.hidden) {
        lastTs = now;
        rafId = requestAnimationFrame(tick);
        return;
      }
      if (now - lastTs < 32) {
        rafId = requestAnimationFrame(tick);
        return;
      }
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const t = now * 0.001;
      const cur = propsRef.current;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');

      if (canvas && ctx) {
        // Update Office Cat strictly along verified corridor paths (ZERO wall/desk walking!)
        const cat = catRef.current;
        cat.petCooldown = Math.max(0, cat.petCooldown - dt);
        if (cat.path.length > 0) {
          const tp = cat.path[0];
          const dx = tp.x - cat.x, dy = tp.y - cat.y, d = Math.hypot(dx, dy);
          if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 1) {
            cat.dir = dy < 0 ? 'up' : 'down';
          } else if (Math.abs(dx) > 1) {
            cat.dir = dx < 0 ? 'left' : 'right';
          }
          if (d <= 54 * dt + 1) {
            cat.x = tp.x; cat.y = tp.y;
            cat.path.shift();
            if (cat.path.length === 0) {
              cat.state = cat.targetState;
              cat.nextAt = now + 11000 + Math.random() * 12000;
            }
          } else {
            cat.x += (dx / d) * 58 * dt;
            cat.y += (dy / d) * 58 * dt;
            cat.walkPhase += dt * 6.8;
          }
        } else if (now > cat.nextAt) {
          const others = CAT_SPOTS.filter((sp) => sp.nav !== cat.nav);
          const pick = others[Math.floor(Math.random() * others.length)] || CAT_SPOTS[0];
          // Always step back to current nav node first (never cut diagonally through furniture or walls!)
          const route: NavPoint[] = [{ ...NAV_NODES[cat.nav] }, ...findNavPath(cat.nav, pick.nav), { x: pick.x, y: pick.y }];
          cat.path = route;
          cat.nav = pick.nav;
          cat.targetState = pick.state;
          cat.state = 'walk';
        }

        let nearMeetDoor = false;
        let nearCeoDoor = false;

        // 1. Update Agents + Personal Space + Cat Avoidance
        cur.agents.forEach((a) => {
          const st = simRef.current[a.id];
          if (!st) return;

          if (Math.hypot(st.x - 1227, st.y - 348) < 76) nearMeetDoor = true;
          if (Math.hypot(st.x - 216, st.y - 340) < 70) nearCeoDoor = true;

          // Gentle side petting when passing near the Office Cat
          const catDist = Math.hypot(st.x - cat.x, st.y - cat.y);
          if (cat.petCooldown <= 0 && catDist < 54) {
            cat.petCooldown = 9;
            heartsRef.current.push({ x: cat.x, y: cat.y - 18, vx: 0, vy: -22, life: 1.1, maxLife: 1.1, size: 12 });
            st.emote = '❤️'; st.emoteUntil = now + 2200;
          }

          if (st.path.length > 0) {
            const target = st.path[0];
            const dx = target.x - st.x;
            const dy = target.y - st.y;
            const dist = Math.hypot(dx, dy);
            const dirX = dist > 0.1 ? dx / dist : 0;
            const dirY = dist > 0.1 ? dy / dist : 0;

            let speedMult = 1.0;
            let targetSepX = 0;
            let targetSepY = 0;

            cur.agents.forEach((other) => {
              if (other.id === a.id) return;
              const o = simRef.current[other.id];
              if (!o) return;
              const ox = st.x - o.x;
              const oy = st.y - o.y;
              const od = Math.hypot(ox, oy);
              if (od < 42 && od > 0.1) {
                const aheadDot = (-ox / od) * dirX + (-oy / od) * dirY;
                const inNarrow =
                  Math.hypot(st.x - 1227, st.y - 348) < 60 ||
                  Math.hypot(st.x - 216, st.y - 345) < 60 ||
                  Math.hypot(st.x - 1065, st.y - 684) < 55 ||
                  (st.x > 970 && st.x < 1045) ||
                  (st.x > 400 && st.x < 455);
                if (aheadDot > 0.25 && o.path.length > 0 && a.id > other.id) {
                  speedMult = inNarrow ? 0.06 : 0.32;
                }
                // Zero sideways pushing into walls/plants — polite yielding handles clean spacing!
              }
            });

            st.sepX += (targetSepX - st.sepX) * Math.min(1, dt * 8);
            st.sepY += (targetSepY - st.sepY) * Math.min(1, dt * 8);

            const speed = 135 * speedMult; // 1.25x pace

            st.dirLockTimer = Math.max(0, st.dirLockTimer - dt);
            if (dist > 4 && st.dirLockTimer <= 0) {
              const nextDir: FacingDir = Math.abs(dx) > Math.abs(dy) * 1.15 ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'back' : 'front');
              if (nextDir !== st.dir) {
                st.dir = nextDir;
                st.dirLockTimer = 0.14;
              }
            }

            if (dist <= speed * dt + 1) {
              st.x = target.x;
              st.y = target.y;
              st.path.shift();
              if (st.path.length === 0) {
                st.status = st.targetStatus || 'idle';
                st.dir = st.targetDir || 'front';
                st.seated = Boolean(st.targetSeated);
                st.autoMood = st.targetMood || 'focused';
                if (st.targetEmote) { st.emote = st.targetEmote; st.emoteUntil = now + 4600; }
                if (st.targetBubble) { st.bubble = st.targetBubble; st.bubbleUntil = now + 3800; }
                if (st.onArrive) {
                  const cb = st.onArrive;
                  st.onArrive = null;
                  cb();
                }
              }
            } else {
              st.x += dirX * speed * dt;
              st.y += dirY * speed * dt;
              st.walkPhase += dt * 9.0 * Math.max(0.25, speedMult);

              const f = Math.floor(st.walkPhase) % 4;
              if ((f === 0 || f === 2) && f !== st.lastStepFrame && speedMult > 0.25) {
                st.lastStepFrame = f;
                dustRef.current.push({
                  x: st.x + st.sepX + (Math.random() - 0.5) * 8,
                  y: st.y + st.sepY - 1,
                  vx: -dirX * 12,
                  vy: -5 - Math.random() * 5,
                  life: 0.28,
                  maxLife: 0.28,
                  size: 3,
                });
              } else if (f === 1 || f === 3) {
                st.lastStepFrame = f;
              }
            }
          } else {
            st.sepX *= Math.max(0, 1 - dt * 10);
            st.sepY *= Math.max(0, 1 - dt * 10);
            if (!cur.isRunning && now >= st.nextActionAt) {
              runAutonomousDecision(a, now);
            }
          }
        });

        const doors = doorsRef.current;
        if (nearMeetDoor && !doors.meetWasOpen) playRetroSfx('door', cur.sfxEnabled);
        doors.meetWasOpen = nearMeetDoor;
        doors.meetOpen += ((nearMeetDoor ? 1 : 0) - doors.meetOpen) * Math.min(1, dt * 7.5);
        doors.ceoGlow += ((nearCeoDoor ? 1 : 0) - doors.ceoGlow) * Math.min(1, dt * 6);

        steamAccum += dt;
        if (steamAccum > 0.36) {
          steamAccum = 0;
          steamRef.current.push({
            x: 1218 + (Math.random() - 0.5) * 10,
            y: 548,
            vx: (Math.random() - 0.5) * 6,
            vy: -16 - Math.random() * 10,
            life: 1.15,
            maxLife: 1.15,
            size: 3,
          });
        }

        // 2. Render Background + Live Window Scenery + Noticeboard Post-its + Wall Clock
        ctx.clearRect(0, 0, W, H);
        if (bgImgRef.current) ctx.drawImage(bgImgRef.current, 0, 0, W, H);

        drawWindowScenery(ctx, cur.timeStage, t);
        drawNoticeboardPostIts(ctx, cur.postItCount);
        drawLiveWallClock(ctx);
        drawMeetingDoorBg(ctx, doors.meetOpen);

        // Clean VIP CEO Office subtle welcome threshold glow
        if (doors.ceoGlow > 0.05) {
          ctx.fillStyle = 'rgba(251, 191, 36, ' + (doors.ceoGlow * 0.14).toFixed(2) + ')';
          ctx.fillRect(184, 336, 64, 6);
        }

        // Whiteboard live chart when active
        if (cur.whiteboardActive) {
          ctx.fillStyle = '#38bdf8'; ctx.fillRect(1202, 102, 8, 12);
          ctx.fillStyle = '#22c55e'; ctx.fillRect(1214, 96, 8, 18);
          ctx.fillStyle = '#f59e0b'; ctx.fillRect(1226, 92, 8, 22);
          ctx.fillStyle = '#e5192b'; ctx.fillRect(1238, 86, 8, 28);
        }

        // Server Bay live blinking LEDs + Qwen3 badge
        const ledSpeed = cur.isRunning ? 10 : 3.2;
        const ledCoords = [
          [116, 560], [116, 578], [116, 634], [116, 654],
          [194, 560], [194, 578], [268, 560], [268, 634],
          [314, 560], [314, 634], [314, 654], [268, 654],
        ];
        ledCoords.forEach(([lx, ly], idx) => {
          const on = Math.sin(t * ledSpeed + idx * 1.37) > 0;
          ctx.fillStyle = on ? (cur.isRunning ? '#38bdf8' : '#22c55e') : '#1e293b';
          ctx.fillRect(lx, ly, 4, 3);
        });

        const pulse = 0.65 + 0.35 * Math.sin(t * (cur.isRunning ? 9 : 3.5));
        ctx.fillStyle = 'rgba(10,14,20,0.88)';
        ctx.fillRect(146, 594, 128, 22);
        ctx.strokeStyle = cur.isRunning ? 'rgba(56,189,248,' + pulse + ')' : 'rgba(34,197,94,' + pulse + ')';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(146, 594, 128, 22);
        ctx.fillStyle = cur.isRunning ? '#7dd3fc' : '#4ade80';
        ctx.font = '700 11px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(cur.isRunning ? 'Qwen3 • THINKING' : 'Qwen3 • 127.0.0.1 OK', 210, 605);

        // Active agent desk monitors + Team Sync Spark between 2+ simultaneously active agents!
        const activeAgents = cur.agents.filter((a) => a.active && simRef.current[a.id]);
        activeAgents.forEach((a) => {
          const st = simRef.current[a.id];
          const slot = SLOTS[st.deskSlot];
          if (!slot?.mon) return;
          const mx = slot.mon.x, my = slot.mon.y;
          ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
          ctx.fillRect(mx - 22, my - 10, 44, 18);
          for (let row = 0; row < 3; row++) {
            const barW = 10 + ((Math.floor(t * 9 + row * 7 + a.name.length) * 5) % 24);
            ctx.fillStyle = row === 1 ? '#4ade80' : '#38bdf8';
            ctx.fillRect(mx - 18, my - 6 + row * 5, barW, 2);
          }
        });
        if (activeAgents.length >= 2) {
          ctx.save();
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 6]);
          ctx.lineDashOffset = -t * 36;
          for (let i = 0; i < activeAgents.length - 1; i++) {
            const s1 = simRef.current[activeAgents[i].id];
            const s2 = simRef.current[activeAgents[i + 1].id];
            ctx.beginPath();
            ctx.moveTo(s1.x, s1.y - 26);
            ctx.lineTo(s2.x, s2.y - 26);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Steam & Dust
        for (let i = steamRef.current.length - 1; i >= 0; i--) {
          const p = steamRef.current[i]; p.life -= dt;
          if (p.life <= 0) { steamRef.current.splice(i, 1); continue; }
          p.x += p.vx * dt; p.y += p.vy * dt;
          ctx.fillStyle = 'rgba(255,255,255,' + ((p.life / p.maxLife) * 0.45).toFixed(2) + ')';
          ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
        }
        for (let i = dustRef.current.length - 1; i >= 0; i--) {
          const p = dustRef.current[i]; p.life -= dt;
          if (p.life <= 0) { dustRef.current.splice(i, 1); continue; }
          p.x += p.vx * dt; p.y += p.vy * dt;
          ctx.fillStyle = 'rgba(226,214,192,' + ((p.life / p.maxLife) * 0.42).toFixed(2) + ')';
          ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
        }

        // 3. Y-Sorted Agents + Office Cat + Depth-Ordered Meeting Door
        type RenderItem = { kind: 'agent'; y: number; agent: PixelOfficeAgentProp } | { kind: 'meetDoor'; y: number } | { kind: 'cat'; y: number };
        const renderList: RenderItem[] = [
          ...cur.agents
            .filter((a) => Boolean(simRef.current[a.id]))
            .map((a) => ({ kind: 'agent' as const, y: simRef.current[a.id].y + simRef.current[a.id].sepY, agent: a })),
          { kind: 'cat' as const, y: cat.y },
          { kind: 'meetDoor' as const, y: 362 },
        ].sort((a, b) => a.y - b.y);

        const activeBubbles: Array<{ x: number; y: number; text: string }> = [];
        const activeNameplates: Array<{ x: number; y: number; label: string; isMvp: boolean; isSelected: boolean }> = [];

        renderList.forEach((item) => {
          if (item.kind === 'meetDoor') { drawMeetingDoorGlass(ctx, doors.meetOpen); return; }
          if (item.kind === 'cat') { drawOfficeCat(ctx, t); return; }

          const a = item.agent;
          const st = simRef.current[a.id];
          const rx = Math.round(st.x + st.sepX);
          const ry = Math.round(st.y + st.sepY);
          const walkFrame = st.status === 'walking' ? Math.floor(st.walkPhase) % 4 : 0;

          ctx.save();
          ctx.translate(rx, ry);

          ctx.fillStyle = 'rgba(0,0,0,0.38)';
          ctx.beginPath(); ctx.ellipse(0, 0, 15, 4.5, 0, 0, Math.PI * 2); ctx.fill();

          if (a.id === cur.selectedAgentId) {
            ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.ellipse(0, 0, 20, 6.5, 0, 0, Math.PI * 2); ctx.stroke();
          } else if (a.active || a.awaiting) {
            ctx.strokeStyle = a.awaiting ? '#f59e0b' : '#38bdf8'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.ellipse(0, 0, 19, 6, 0, 0, Math.PI * 2); ctx.stroke();
          }

          const custom =
            customSpritesRef.current[a.id] ||
            customSpritesRef.current[a.name] ||
            customSpritesRef.current[normArKey(a.name)];

          if (custom && custom.ready) {
            drawCustomSprite(ctx, custom, st, t);
          } else {
            drawProceduralAgent(ctx, a, st, t, walkFrame);
          }

          // Handheld Coffee Cup, Donut, or Task Clipboard!
          if (st.heldItem === 'coffee') {
            ctx.fillStyle = '#f8fafc'; ctx.fillRect(10, -24, 7, 8);
            ctx.fillStyle = '#78350f'; ctx.fillRect(11, -24, 5, 2);
            ctx.fillStyle = '#cbd5e1'; ctx.fillRect(17, -22, 2, 4);
          } else if (st.heldItem === 'donut') {
            ctx.fillStyle = '#d97706'; ctx.fillRect(10, -22, 8, 8);
            ctx.fillStyle = '#f472b6'; ctx.fillRect(11, -21, 6, 4);
            ctx.fillStyle = '#1e293b'; ctx.fillRect(13, -19, 2, 2);
          } else if (st.heldItem === 'task') {
            ctx.fillStyle = '#d97706'; ctx.fillRect(10, -28, 10, 12);
            ctx.fillStyle = '#f8fafc'; ctx.fillRect(12, -26, 6, 8);
          }

          const isMvp = a.id === cur.mvpId;
          activeNameplates.push({
            x: rx,
            y: ry + 6,
            label: isMvp ? ('🏆 ' + a.name) : a.name,
            isMvp,
            isSelected: a.id === cur.selectedAgentId,
          });

          if (st.emote && now < st.emoteUntil) {
            const floatY = -72 + Math.sin(t * 5) * 3;
            ctx.fillStyle = 'rgba(16,18,28,0.92)';
            ctx.beginPath(); ctx.roundRect(-14, floatY - 12, 28, 22, 7); ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1.2; ctx.stroke();
            ctx.font = '13px Segoe UI Emoji, sans-serif';
            ctx.fillText(st.emote, 0, floatY);
          }

          ctx.restore();

          if (st.bubble && now < st.bubbleUntil) {
            activeBubbles.push({ x: rx, y: ry - 86, text: st.bubble });
          }
        });

        // Floating Hearts
        for (let i = heartsRef.current.length - 1; i >= 0; i--) {
          const h = heartsRef.current[i]; h.life -= dt;
          if (h.life <= 0) { heartsRef.current.splice(i, 1); continue; }
          h.y += h.vy * dt;
          ctx.save();
          ctx.globalAlpha = h.life / h.maxLife;
          ctx.font = '14px Segoe UI Emoji, sans-serif';
          ctx.fillText('❤️', h.x, h.y);
          ctx.restore();
        }

        // 4. Atmospheric Day / Sunset / Night Lighting (with cozy RPG warm lamps & monitor glows!)
        if (cur.timeStage === 1) {
          ctx.fillStyle = 'rgba(251, 146, 60, 0.11)';
          ctx.fillRect(0, 0, W, H);
        } else if (cur.timeStage === 2) {
          ctx.fillStyle = 'rgba(10, 16, 38, 0.36)';
          ctx.fillRect(0, 0, W, H);
          const drawLamp = (lx: number, ly: number, r: number, col: string) => {
            const g = ctx.createRadialGradient(lx, ly, 4, lx, ly, r);
            g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lx, ly, r, 0, Math.PI * 2); ctx.fill();
          };
          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          // Warm golden pools: CEO desk lamp, Cafe espresso bar, Cafe dining table, Reception desk
          drawLamp(216, 182, 130, 'rgba(253, 224, 71, 0.28)');
          drawLamp(1245, 610, 155, 'rgba(251, 191, 36, 0.26)');
          drawLamp(1335, 735, 95, 'rgba(251, 191, 36, 0.18)');
          drawLamp(882, 558, 95, 'rgba(253, 224, 71, 0.18)');
          // Cool cyber monitor & Server Bay glow
          drawLamp(215, 615, 135, 'rgba(34, 197, 94, 0.16)');
          drawLamp(612, 175, 80, 'rgba(56, 189, 248, 0.18)');
          drawLamp(828, 175, 80, 'rgba(56, 189, 248, 0.18)');
          drawLamp(612, 355, 80, 'rgba(56, 189, 248, 0.18)');
          drawLamp(828, 355, 80, 'rgba(56, 189, 248, 0.18)');
          ctx.restore();
        }

        // 4.5 Collision-Free Anti-Overlap Nameplates
        activeNameplates.sort((a, b) => a.y - b.y);
        const placedLabels: Array<{ x: number; y: number; w: number; h: number }> = [];
        activeNameplates.forEach((np) => {
          ctx.font = '700 11px Segoe UI, Tahoma, sans-serif';
          const nw = Math.ceil(ctx.measureText(np.label).width) + 14;
          const nh = 17;
          let lx = Math.max(8, Math.min(W - nw - 8, Math.round(np.x - nw / 2)));
          let ly = Math.max(8, Math.min(H - nh - 8, Math.round(np.y)));
          for (const pl of placedLabels) {
            if (lx < pl.x + pl.w + 4 && lx + nw + 4 > pl.x && ly < pl.y + pl.h + 2 && ly + nh + 2 > pl.y) {
              ly = Math.min(H - nh - 6, pl.y + pl.h + 3);
            }
          }
          placedLabels.push({ x: lx, y: ly, w: nw, h: nh });
          ctx.fillStyle = np.isMvp ? 'rgba(30,24,10,0.93)' : 'rgba(12,14,22,0.88)';
          ctx.beginPath(); ctx.roundRect(lx, ly, nw, nh, 4); ctx.fill();
          if (np.isMvp || np.isSelected) {
            ctx.strokeStyle = np.isMvp ? 'rgba(251,191,36,0.72)' : 'rgba(255,255,255,0.45)';
            ctx.lineWidth = 1;
            ctx.stroke();
          }
          ctx.fillStyle = np.isMvp || np.isSelected ? '#fde68a' : '#f3f4f6';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(np.label, lx + nw / 2, ly + nh / 2 + 0.5);
        });

        // 5. Collision-free Top-Layer Speech Bubbles
        activeBubbles.sort((a, b) => a.y - b.y);
        const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
        activeBubbles.forEach((b) => {
          ctx.font = '700 12px Segoe UI, Tahoma, sans-serif';
          const w = Math.ceil(ctx.measureText(b.text).width) + 20;
          const h = 26;
          let bx = Math.max(12, Math.min(W - w - 12, b.x - w / 2));
          let by = Math.max(12, b.y - h);
          for (const p of placed) {
            if (bx < p.x + p.w + 6 && bx + w + 6 > p.x && by < p.y + p.h + 6 && by + h + 6 > p.y) {
              by = p.y - h - 6;
            }
          }
          placed.push({ x: bx, y: by, w, h });
          ctx.fillStyle = 'rgba(18,20,30,0.95)';
          ctx.beginPath(); ctx.roundRect(bx, by, w, h, 8); ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.24)'; ctx.lineWidth = 1.3; ctx.stroke();
          ctx.fillStyle = '#f9fafb';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(b.text, bx + w / 2, by + h / 2 + 0.5);
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / W, rect.height / H);
    const drawW = W * scale;
    const drawH = H * scale;
    const offX = (rect.width - drawW) / 2;
    const offY = (rect.height - drawH) / 2;
    const cx = (e.clientX - rect.left - offX) / scale;
    const cy = (e.clientY - rect.top - offY) / scale;

    // 1. Click Office Cat
    const cat = catRef.current;
    if (Math.hypot(cx - cat.x, cy - cat.y) < 30) {
      playRetroSfx('meow', sfxEnabled);
      heartsRef.current.push({ x: cat.x, y: cat.y - 16, vx: 0, vy: -22, life: 1.1, maxLife: 1.1, size: 12 });
      heartsRef.current.push({ x: cat.x + 8, y: cat.y - 22, vx: 4, vy: -24, life: 1.1, maxLife: 1.1, size: 12 });
      return;
    }

    // 2. Click Coffee Machine -> summon nearest idle agent for Coffee/Donut
    if (Math.hypot(cx - 1218, cy - 560) < 36) {
      playRetroSfx('coffee', sfxEnabled);
      for (let i = 0; i < 5; i++) {
        steamRef.current.push({ x: 1218 + (Math.random() - 0.5) * 14, y: 548, vx: (Math.random() - 0.5) * 10, vy: -24, life: 1.2, maxLife: 1.2, size: 4 });
      }
      const idle = agents.filter((a) => !a.active && simRef.current[a.id]?.path.length === 0);
      const pick = idle[Math.floor(Math.random() * idle.length)];
      if (pick && isSlotFree('cafe_coffee_mach', pick.id)) {
        moveAgentToSlot(pick.id, 'cafe_coffee_mach', 'cafe', '☕', isAr ? 'رايح أعمل قهوة!' : 'Grabbing coffee!', 'happy', () => {
          const st = simRef.current[pick.id];
          if (st) {
            st.heldItem = Math.random() < 0.65 ? 'coffee' : 'donut';
            window.setTimeout(() => {
              if (simRef.current[pick.id] && !propsRef.current.isRunning) {
                moveAgentToSlot(pick.id, st.deskSlot, 'idle', '', '', 'happy');
              }
            }, 2200);
          }
        });
      }
      return;
    }

    // 3. Click Whiteboard -> start quick huddle + live chart
    if (Math.hypot(cx - 1227, cy - 102) < 48) {
      const idle = agents.filter((a) => !a.active && simRef.current[a.id]?.path.length === 0);
      if (idle.length >= 2 && isSlotFree('whiteboard_pres', idle[0].id) && isSlotFree('meet_watch_l', idle[1].id)) {
        playRetroSfx('click', sfxEnabled);
        moveAgentToSlot(idle[0].id, 'whiteboard_pres', 'meeting', '📊', isAr ? 'يلا نراجع الخطة على السبورة!' : 'Quick whiteboard huddle!', 'excited', () => {
          setWhiteboardActive(true);
        });
        window.setTimeout(() => moveAgentToSlot(idle[1].id, 'meet_watch_l', 'meeting', '💡', isAr ? 'فكرة ممتازة!' : 'Great idea!', 'happy'), 750);
        window.setTimeout(() => {
          setWhiteboardActive(false);
          if (simRef.current[idle[0].id]) moveAgentToSlot(idle[0].id, simRef.current[idle[0].id].deskSlot, 'idle', '', '', 'focused');
          window.setTimeout(() => {
            if (simRef.current[idle[1].id]) moveAgentToSlot(idle[1].id, simRef.current[idle[1].id].deskSlot, 'idle', '', '', 'focused');
          }, 800);
        }, 9000);
      }
      return;
    }

    // 4. Click Server Bay -> toggle live Qwen3 telemetry card
    if (cx > 95 && cx < 340 && cy > 520 && cy < 720) {
      playRetroSfx('click', sfxEnabled);
      setServerCardOpen((v) => !v);
      return;
    }

    // 5. Click any Agent -> turn, greet & select
    let hitId: string | null = null;
    let bestD = 42;
    Object.values(simRef.current).forEach((st) => {
      const d = Math.hypot(cx - (st.x + st.sepX), cy - (st.y + st.sepY - 26));
      if (d < bestD) { bestD = d; hitId = st.id; }
    });

    if (hitId) {
      const st = simRef.current[hitId];
      if (st) {
        const now = performance.now();
        if (st.path.length === 0) st.dir = 'front';
        st.emote = '👋'; st.emoteUntil = now + 2600;
        st.bubble = isAr ? CLICK_GREETINGS_AR[Math.floor(Math.random() * CLICK_GREETINGS_AR.length)] : 'Ready when you are!';
        st.bubbleUntil = now + 3200;
        playRetroSfx('click', sfxEnabled);
      }
      if (onSelectAgent) onSelectAgent(hitId);
    }
  };

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', minHeight: 360, background: '#11121a', borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)' }}>
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        onClick={handleCanvasClick}
        style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block', cursor: 'pointer', imageRendering: 'pixelated' }}
      />

      {/* Minimal Top-Left Controls (zero overlap with OfficePage top-right status) */}
      <div style={{ position: 'absolute', top: 8, left: 8, zIndex: 12, display: 'flex', gap: 5, alignItems: 'center' }}>
        <button
          type="button"
          className="btn ghost sm"
          style={{ background: 'rgba(14,16,26,0.88)', fontSize: 11, padding: '4px 9px' }}
          onClick={() => setTimeStage((s) => ((s + 1) % 3) as 0 | 1 | 2)}
          title={isAr ? 'تبديل إضاءة المكتب' : 'Toggle office lighting'}
        >
          {timeStage === 0 ? (isAr ? '☀️ نهاري' : '☀️ Day') : timeStage === 1 ? (isAr ? '🌅 غروب' : '🌅 Sunset') : (isAr ? '🌙 ليلي' : '🌙 Night')}
        </button>
        <button
          type="button"
          className="btn ghost sm"
          style={{ background: sfxEnabled ? 'rgba(34,197,94,0.22)' : 'rgba(14,16,26,0.88)', fontSize: 11, padding: '4px 8px' }}
          onClick={() => setSfxEnabled((v) => !v)}
          title={isAr ? 'تفعيل/كتم أصوات المكتب' : 'Toggle retro office sounds'}
        >
          {sfxEnabled ? '🔊' : '🔇'}
        </button>
      </div>

      {/* Live Qwen3 Server Telemetry Card (opens when clicking Server Bay) */}
      {serverCardOpen && (
        <div
          onClick={() => setServerCardOpen(false)}
          style={{
            position: 'absolute', bottom: 14, left: 14, zIndex: 16,
            background: 'rgba(12,16,26,0.95)', border: '1px solid rgba(56,189,248,0.45)',
            borderRadius: 10, padding: '9px 12px', fontSize: 11.5, color: '#e2e8f0',
            minWidth: 220, boxShadow: '0 10px 28px rgba(0,0,0,0.55)', cursor: 'pointer',
          }}
        >
          <div style={{ fontWeight: 800, color: '#7dd3fc', marginBottom: 4 }}>🖥️ {localProvider?.defaultModel || 'Qwen3-VL-8B Local'}</div>
          <div>{isAr ? 'الحالة:' : 'Status:'} <strong style={{ color: isRunning ? '#38bdf8' : '#4ade80' }}>{isRunning ? (isAr ? 'بيفكّر الآن...' : 'Thinking...') : 'Online • 127.0.0.1'}</strong></div>
          <div>{isAr ? 'التوكنز:' : 'Tokens:'} <strong>{totalTokens.toLocaleString()}</strong></div>
        </div>
      )}
    </div>
  );
};

export default PixelOfficeCanvas;
