import { Rng } from '../game/Rng';
import { CLASSIC_MAP, MapDef } from './MapData';

const W = 28;
const H = 31;

interface Rect {
  c0: number;
  r0: number;
  c1: number;
  r1: number;
}

interface Tuning {
  maxBlockW: number;
  maxBlockH: number;
  extraSplit: number;
}

function tuningForLevel(level: number): Tuning {
  const t = Math.min(1, Math.max(0, (level - 1) / 12));
  return {
    maxBlockW: Math.round(6 - 2 * t),
    maxBlockH: Math.round(5 - 2 * t),
    extraSplit: 0.1 + 0.4 * t,
  };
}

function fillRect(g: string[][], r: Rect, ch: string) {
  for (let row = r.r0; row <= r.r1; row++) {
    for (let col = r.c0; col <= r.c1; col++) g[row][col] = ch;
  }
}

function subdivide(g: string[][], r: Rect, rng: Rng, t: Tuning) {
  const w = r.c1 - r.c0 + 1;
  const h = r.r1 - r.r0 + 1;
  if (w <= 0 || h <= 0) return;
  const MIN = 2;
  const tooBig = w > t.maxBlockW || h > t.maxBlockH;
  const canV = w >= 2 * MIN + 1;
  const canH = h >= 2 * MIN + 1;
  if (!(canV || canH) || (!tooBig && rng.next() > t.extraSplit)) {
    fillRect(g, r, '#');
    return;
  }

  let vertical: boolean;
  if (canV && canH) vertical = w * 0.8 >= h ? true : rng.next() < 0.25;
  else vertical = canV;

  if (vertical) {
    const p = r.c0 + MIN + rng.int(w - 2 * MIN);
    for (let row = r.r0; row <= r.r1; row++) g[row][p] = '.';
    subdivide(g, { ...r, c1: p - 1 }, rng, t);
    subdivide(g, { ...r, c0: p + 1 }, rng, t);
  } else {
    const p = r.r0 + MIN + rng.int(h - 2 * MIN);
    for (let col = r.c0; col <= r.c1; col++) g[p][col] = '.';
    subdivide(g, { ...r, r1: p - 1 }, rng, t);
    subdivide(g, { ...r, r0: p + 1 }, rng, t);
  }
}

export function generateRows(seed: number, level = 1): string[] {
  const rng = new Rng(seed >>> 0 || 1);
  const t = tuningForLevel(level);
  const g = Array.from({ length: H }, () => Array.from({ length: W }, () => '#'));

  for (let c = 1; c <= 26; c++) for (const r of [1, 11, 17, 29]) g[r][c] = '.';
  for (let r = 1; r <= 29; r++) for (const c of [1, 9, 18, 26]) g[r][c] = '.';
  for (let c = 0; c <= 27; c++) g[14][c] = '.';
  for (let c = 10; c <= 17; c++) g[23][c] = '.';

  const left: Rect[] = [
    { c0: 2, r0: 2, c1: 8, r1: 10 },
    { c0: 2, r0: 12, c1: 8, r1: 13 },
    { c0: 2, r0: 15, c1: 8, r1: 16 },
    { c0: 2, r0: 18, c1: 8, r1: 28 },
  ];
  const centreHalf: Rect[] = [
    { c0: 10, r0: 2, c1: 13, r1: 10 },
    { c0: 10, r0: 18, c1: 13, r1: 22 },
    { c0: 10, r0: 24, c1: 13, r1: 28 },
  ];

  for (const r of [...left, ...centreHalf]) subdivide(g, r, rng, t);
  for (let r = 0; r < H; r++) for (let c = 0; c < 14; c++) g[r][W - 1 - c] = g[r][c];
  for (let r = 12; r <= 16; r++) for (let c = 10; c <= 17; c++) g[r][c] = '#';
  for (let r = 13; r <= 15; r++) for (let c = 11; c <= 16; c++) g[r][c] = ' ';
  g[12][13] = '-';
  g[12][14] = '-';

  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      if (g[r][c] !== '.') continue;
      const houseLane = (r === 11 || r === 17) && c >= 9 && c <= 18;
      const tunnelEnds = r === 14 && (c <= 5 || c >= 22);
      const startLane = r === 23 && (c === 13 || c === 14);
      if (houseLane || tunnelEnds || startLane) g[r][c] = ' ';
    }
  }

  for (const [c, r] of [
    [1, 3],
    [26, 3],
    [1, 23],
    [26, 23],
  ]) {
    g[r][c] = 'o';
  }

  return g.map((row) => row.join(''));
}

const isFloorCh = (ch?: string) => ch === '.' || ch === 'o' || ch === ' ';

export function validateMaze(rows: string[]) {
  const problems: string[] = [];
  if (rows.length !== H || rows.some((r) => r.length !== W)) {
    return { ok: false, problems: [`size must be ${W}x${H}`], dots: 0, pellets: 0 };
  }

  const at = (c: number, r: number) => {
    if (r < 0 || r >= H) return undefined;
    if (c < 0 || c >= W) return r === 14 ? rows[r][(c + W) % W] : undefined;
    return rows[r][c];
  };

  let dots = 0;
  let pellets = 0;
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const ch = rows[r][c];
      if (ch === '.') dots++;
      if (ch === 'o') pellets++;
      if (rows[r][W - 1 - c] !== ch) problems.push(`not symmetric at ${c},${r}`);
    }
  }
  if (pellets !== 4) problems.push(`expected 4 power pellets, found ${pellets}`);

  const inHouse = (c: number, r: number) => r >= 12 && r <= 16 && c >= 10 && c <= 17;
  const walk = (c: number, r: number) => isFloorCh(at(c, r)) && !inHouse(c, r);

  const start = [14, 23] as const;
  if (!walk(start[0], start[1])) problems.push('Pac-Man start is not walkable');

  const seen = new Set<number>();
  const q: [number, number][] = [[start[0], start[1]]];
  seen.add(start[1] * W + start[0]);

  for (let i = 0; i < q.length; i++) {
    const [c, r] = q[i];
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nr = r + dr;
      if (nr < 0 || nr >= H) continue;
      const nc = (c + dc + W) % W;
      if (nr !== 14 && (c + dc < 0 || c + dc >= W)) continue;
      if (!walk(c + dc, nr)) continue;
      const k = nr * W + nc;
      if (seen.has(k)) continue;
      seen.add(k);
      q.push([nc, nr]);
    }
  }

  let floors = 0;
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (walk(c, r)) floors++;
  if (seen.size !== floors) problems.push(`${floors - seen.size} walkable tiles are unreachable`);

  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      if (!walk(c, r)) continue;
      let n = 0;
      for (const [dc, dr] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        if (walk(c + dc, r + dr)) n++;
      }
      if (n < 2) problems.push(`dead end at ${c},${r}`);
      if (c + 1 < W && r + 1 < H && walk(c + 1, r) && walk(c, r + 1) && walk(c + 1, r + 1)) {
        problems.push(`open 2x2 area at ${c},${r}`);
      }
    }
  }

  if (rows[12].slice(13, 15) !== '--') problems.push('ghost-house door missing');
  if (rows[14][0] === '#' || rows[14][W - 1] === '#') problems.push('tunnel is closed');

  return { ok: problems.length === 0, problems: problems.slice(0, 12), dots, pellets };
}

function mixSeed(seed: number, level: number): number {
  let h = 2166136261 ^ (seed >>> 0);
  h = Math.imul(h ^ level, 16777619);
  h = Math.imul(h ^ (h >>> 13), 2246822507);
  return (h ^ (h >>> 16)) >>> 0 || 1;
}

export function generateMap(seed: number, level: number): MapDef {
  for (let attempt = 0; attempt < 8; attempt++) {
    const rows = generateRows(mixSeed(seed, level * 8 + attempt), level);
    if (validateMaze(rows).ok) {
      return {
        ...CLASSIC_MAP,
        id: `endless-${seed >>> 0}-${level}`,
        name: `Maze ${level}`,
        rows,
        noUpTiles: [],
      };
    }
  }
  return CLASSIC_MAP;
}
