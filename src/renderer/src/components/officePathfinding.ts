export type SpriteDirection = 'front' | 'back' | 'left' | 'right';

export interface OfficeSeat {
  x: number;
  y: number;
  dir: SpriteDirection;
  labelAbove?: boolean;
  overflow?: boolean;
}

export const WORLD_W = 1000;
export const WORLD_H = 562;
export const GRID_COLS = 40;
export const GRID_ROWS = 22;
const CELL_W = WORLD_W / GRID_COLS;
const CELL_H = WORLD_H / GRID_ROWS;

const COLLISION_GRID: number[][] = (() => {
  const g = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(0));
  const setPx = (val: number, x0: number, y0: number, x1: number, y1: number) => {
    const c0 = Math.max(0, Math.floor(x0 / CELL_W));
    const c1 = Math.min(GRID_COLS - 1, Math.floor(x1 / CELL_W));
    const r0 = Math.max(0, Math.floor(y0 / CELL_H));
    const r1 = Math.min(GRID_ROWS - 1, Math.floor(y1 / CELL_H));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        g[r][c] = val;
      }
    }
  };

  // Outer perimeter & top wall
  setPx(1, 0, 0, 1000, 128);
  setPx(1, 0, 522, 1000, 562);
  setPx(1, 0, 0, 48, 562);
  setPx(1, 952, 0, 1000, 562);

  // Executive glass partition (wide middle doorway y=235..335)
  setPx(1, 286, 125, 312, 232);
  setPx(1, 286, 338, 312, 530);

  // Conference room glass walls (top doorway x=458..540)
  setPx(1, 325, 315, 456, 355);
  setPx(1, 542, 315, 672, 355);
  setPx(1, 322, 325, 344, 530);
  setPx(1, 654, 325, 678, 530);

  // Coffee Pantry & Server racks
  setPx(1, 700, 35, 718, 178);
  setPx(1, 740, 275, 960, 312);
  setPx(1, 865, 312, 955, 396);

  // Desks & oval table colliders (chairs remain open)
  setPx(1, 100, 172, 240, 236);
  setPx(1, 100, 388, 240, 444);
  setPx(1, 356, 165, 470, 214);
  setPx(1, 528, 165, 642, 214);
  setPx(1, 424, 412, 576, 466);
  setPx(1, 708, 424, 810, 472);
  setPx(1, 816, 424, 916, 472);
  setPx(1, 788, 60, 955, 132);
  setPx(1, 888, 175, 940, 268);

  // Ensure doorways & chair clearance stay open
  setPx(0, 270, 240, 325, 328);
  setPx(0, 460, 305, 538, 368);
  setPx(0, 688, 185, 735, 272);

  return g;
})();

const PRIMARY_SEATS: OfficeSeat[] = [
  { x: 170, y: 156, dir: 'front', labelAbove: true }, // Executive Suite Top
  { x: 170, y: 454, dir: 'back' },                    // Executive Suite Bottom
  { x: 414, y: 230, dir: 'back' },                    // Engineering Left
  { x: 586, y: 230, dir: 'back' },                    // Engineering Right
  { x: 760, y: 486, dir: 'back' },                    // Research Left
  { x: 865, y: 486, dir: 'back' },                    // Research Right
  { x: 902, y: 212, dir: 'left' },                    // Pantry Sofa Side
  { x: 536, y: 400, dir: 'front' },                   // Conf Top Right
  { x: 756, y: 162, dir: 'front' },                   // Pantry Counter
  { x: 402, y: 440, dir: 'right' },                   // Conf Left End
  { x: 598, y: 440, dir: 'left' },                    // Conf Right End
  { x: 536, y: 480, dir: 'back' },                    // Conf Bottom Right
];

const MEETING_SPOTS: OfficeSeat[] = [
  { x: 462, y: 400, dir: 'front' },
  { x: 402, y: 440, dir: 'right' },
  { x: 536, y: 400, dir: 'front' },
  { x: 598, y: 440, dir: 'left' },
  { x: 462, y: 480, dir: 'back' },
  { x: 536, y: 480, dir: 'back' },
];

export function isCellBlocked(x: number, y: number): boolean {
  const c = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(x / CELL_W)));
  const r = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(y / CELL_H)));
  return COLLISION_GRID[r][c] === 1;
}

/**
 * Dynamically allocates a distinct non-overlapping seat for any number of agents.
 */
export function getAgentSeat(index: number): OfficeSeat {
  if (index < PRIMARY_SEATS.length) {
    return PRIMARY_SEATS[index];
  }
  const extra = index - PRIMARY_SEATS.length;
  const col = extra % 5;
  const row = Math.floor(extra / 5);
  return {
    x: 356 + col * 68,
    y: 276 + (row % 3) * 32 - Math.floor(row / 3) * 18,
    dir: row % 2 === 0 ? 'front' : 'back',
    overflow: true,
  };
}

export function getMeetingSeat(index: number): OfficeSeat {
  if (index < MEETING_SPOTS.length) return MEETING_SPOTS[index];
  const ring = index - MEETING_SPOTS.length;
  return {
    x: 372 + (ring % 6) * 48,
    y: 374 + Math.floor(ring / 6) * 26,
    dir: 'front',
  };
}

/**
 * Computes a collision-free waypoint path through doorways around walls and desks.
 */
export function findOfficePath(
  startPx: { x: number; y: number },
  endPx: { x: number; y: number }
): Array<{ x: number; y: number }> {
  const clampC = (c: number) => Math.max(1, Math.min(GRID_COLS - 2, c));
  const clampR = (r: number) => Math.max(4, Math.min(GRID_ROWS - 2, r));

  const nearestOpen = (c0: number, r0: number): [number, number] => {
    if (COLLISION_GRID[r0]?.[c0] === 0) return [c0, r0];
    for (let rad = 1; rad <= 5; rad++) {
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          if (COLLISION_GRID[r0 + dr]?.[c0 + dc] === 0) {
            return [c0 + dc, r0 + dr];
          }
        }
      }
    }
    return [c0, r0];
  };

  const [sc, sr] = nearestOpen(clampC(Math.floor(startPx.x / CELL_W)), clampR(Math.floor(startPx.y / CELL_H)));
  const [ec, er] = nearestOpen(clampC(Math.floor(endPx.x / CELL_W)), clampR(Math.floor(endPx.y / CELL_H)));

  const key = (c: number, r: number) => `${c},${r}`;
  const open: Array<{ c: number; r: number; g: number; f: number }> = [
    { c: sc, r: sr, g: 0, f: Math.abs(ec - sc) + Math.abs(er - sr) },
  ];
  const came = new Map<string, string>();
  const gScore = new Map<string, number>([[key(sc, sr), 0]]);
  const closed = new Set<string>();

  while (open.length > 0) {
    open.sort((a, b) => a.f - b.f);
    const cur = open.shift()!;
    const ck = key(cur.c, cur.r);
    if (cur.c === ec && cur.r === er) {
      const pts: Array<{ x: number; y: number }> = [];
      let k: string | undefined = ck;
      while (k) {
        const [c, r] = k.split(',').map(Number);
        pts.unshift({ x: c * CELL_W + CELL_W / 2, y: r * CELL_H + CELL_H / 2 });
        k = came.get(k);
      }
      if (!isCellBlocked(endPx.x, endPx.y)) {
        pts[pts.length - 1] = { x: endPx.x, y: endPx.y };
      }
      return pts;
    }
    closed.add(ck);
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nc = cur.c + dc;
      const nr = cur.r + dr;
      if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
      if (COLLISION_GRID[nr][nc] === 1) continue;
      const nk = key(nc, nr);
      if (closed.has(nk)) continue;
      const ng = cur.g + 1;
      if (ng < (gScore.get(nk) ?? Infinity)) {
        came.set(nk, ck);
        gScore.set(nk, ng);
        const f = ng + Math.abs(ec - nc) + Math.abs(er - nr);
        const existing = open.find((o) => o.c === nc && o.r === nr);
        if (existing) {
          existing.g = ng;
          existing.f = f;
        } else {
          open.push({ c: nc, r: nr, g: ng, f });
        }
      }
    }
  }
  return [{ x: endPx.x, y: endPx.y }];
}
