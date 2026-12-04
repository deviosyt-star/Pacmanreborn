import { Direction, DOWN, DX, DY, LEFT, RIGHT, UP } from '../game/Direction';
import { MapDef } from './MapData';

export const CUBE_SIZE = 15;
export const CUBE_HALF = CUBE_SIZE * 0.5;
export const CUBE_FACES = 6;
export const CUBE_WIDTH = CUBE_SIZE * CUBE_FACES;

export type Vec3 = [number, number, number];

export interface FaceBasis {
  readonly id: number;
  readonly name: string;
  readonly n: Vec3;
  readonly u: Vec3;
  readonly v: Vec3;
}

// Each face obeys U x (-V) = N so local (col, row) runs right (+U) and down (+V)
// when viewed from outside the cube looking down -N.
export const FACE_BASES: readonly FaceBasis[] = [
  { id: 0, name: 'Front', n: [0, 0, 1], u: [1, 0, 0], v: [0, -1, 0] },
  { id: 1, name: 'Right', n: [1, 0, 0], u: [0, 0, -1], v: [0, -1, 0] },
  { id: 2, name: 'Back', n: [0, 0, -1], u: [-1, 0, 0], v: [0, -1, 0] },
  { id: 3, name: 'Left', n: [-1, 0, 0], u: [0, 0, 1], v: [0, -1, 0] },
  { id: 4, name: 'Top', n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { id: 5, name: 'Bottom', n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, -1] },
];

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function faceMatchingNormal(nx: number, ny: number, nz: number): number {
  for (let i = 0; i < CUBE_FACES; i++) {
    const n = FACE_BASES[i].n;
    if (Math.abs(n[0] - nx) < 0.2 && Math.abs(n[1] - ny) < 0.2 && Math.abs(n[2] - nz) < 0.2) {
      return i;
    }
  }
  return 0;
}

function dirFromAxes(du: number, dv: number): Direction {
  if (Math.abs(du) >= Math.abs(dv)) return du >= 0 ? RIGHT : LEFT;
  return dv >= 0 ? DOWN : UP;
}

export function cubeFaceOf(x: number): number {
  return clamp(Math.floor(x / CUBE_SIZE), 0, CUBE_FACES - 1);
}

export interface CubeStepResult {
  col: number;
  row: number;
  dir: Direction;
  crossed: boolean;
  fromFace: number;
  toFace: number;
}

export function cubeTileStep(col: number, row: number, dir: Direction): CubeStepResult {
  const fromFace = cubeFaceOf(col);
  const lc = col - fromFace * CUBE_SIZE;
  const lr = row;
  const nc = lc + DX[dir];
  const nr = lr + DY[dir];
  if (nc >= 0 && nc < CUBE_SIZE && nr >= 0 && nr < CUBE_SIZE) {
    return {
      col: fromFace * CUBE_SIZE + nc,
      row: nr,
      dir,
      crossed: false,
      fromFace,
      toFace: fromFace,
    };
  }

  const B = FACE_BASES[fromFace];
  const d3x = DX[dir] * B.u[0] + DY[dir] * B.v[0];
  const d3y = DX[dir] * B.u[1] + DY[dir] * B.v[1];
  const d3z = DX[dir] * B.u[2] + DY[dir] * B.v[2];
  const toFace = faceMatchingNormal(d3x, d3y, d3z);
  const B2 = FACE_BASES[toFace];

  const u = nc + 0.5;
  const v = nr + 0.5;
  const uC = clamp(u, 0, CUBE_SIZE);
  const vC = clamp(v, 0, CUBE_SIZE);
  const excess = Math.abs(u - uC) + Math.abs(v - vC);

  const px = B.n[0] * CUBE_HALF + B.u[0] * (uC - CUBE_HALF) + B.v[0] * (vC - CUBE_HALF) - B.n[0] * excess;
  const py = B.n[1] * CUBE_HALF + B.u[1] * (uC - CUBE_HALF) + B.v[1] * (vC - CUBE_HALF) - B.n[1] * excess;
  const pz = B.n[2] * CUBE_HALF + B.u[2] * (uC - CUBE_HALF) + B.v[2] * (vC - CUBE_HALF) - B.n[2] * excess;

  const pVec: Vec3 = [px, py, pz];
  const u2 = clamp(Math.floor(CUBE_HALF + dot3(pVec, B2.u)), 0, CUBE_SIZE - 1);
  const v2 = clamp(Math.floor(CUBE_HALF + dot3(pVec, B2.v)), 0, CUBE_SIZE - 1);

  const nd3: Vec3 = [-B.n[0], -B.n[1], -B.n[2]];
  const newDir = dirFromAxes(dot3(nd3, B2.u), dot3(nd3, B2.v));

  return {
    col: toFace * CUBE_SIZE + u2,
    row: v2,
    dir: newDir,
    crossed: true,
    fromFace,
    toFace,
  };
}

export interface CubePosStepResult {
  x: number;
  y: number;
  dir: Direction;
  crossed: boolean;
  fromFace: number;
  toFace: number;
}

export function cubeStepPos(x: number, y: number, dir: Direction, fromFaceHint?: number): CubePosStepResult {
  const fromFace = fromFaceHint !== undefined ? clamp(fromFaceHint, 0, CUBE_FACES - 1) : cubeFaceOf(x);
  const u = x - fromFace * CUBE_SIZE;
  const v = y;
  if (u >= 0 && u < CUBE_SIZE && v >= 0 && v < CUBE_SIZE) {
    return { x, y, dir, crossed: false, fromFace, toFace: fromFace };
  }

  let exitDir = dir;
  if (u < 0) exitDir = LEFT;
  else if (u >= CUBE_SIZE) exitDir = RIGHT;
  else if (v < 0) exitDir = UP;
  else if (v >= CUBE_SIZE) exitDir = DOWN;

  const B = FACE_BASES[fromFace];
  const d3x = DX[exitDir] * B.u[0] + DY[exitDir] * B.v[0];
  const d3y = DX[exitDir] * B.u[1] + DY[exitDir] * B.v[1];
  const d3z = DX[exitDir] * B.u[2] + DY[exitDir] * B.v[2];
  const toFace = faceMatchingNormal(d3x, d3y, d3z);
  const B2 = FACE_BASES[toFace];

  const uC = clamp(u, 0, CUBE_SIZE);
  const vC = clamp(v, 0, CUBE_SIZE);
  const excess = Math.abs(u - uC) + Math.abs(v - vC);

  const px = B.n[0] * CUBE_HALF + B.u[0] * (uC - CUBE_HALF) + B.v[0] * (vC - CUBE_HALF) - B.n[0] * excess;
  const py = B.n[1] * CUBE_HALF + B.u[1] * (uC - CUBE_HALF) + B.v[1] * (vC - CUBE_HALF) - B.n[1] * excess;
  const pz = B.n[2] * CUBE_HALF + B.u[2] * (uC - CUBE_HALF) + B.v[2] * (vC - CUBE_HALF) - B.n[2] * excess;

  const pVec: Vec3 = [px, py, pz];
  const EPS = 1e-6;
  const u2 = clamp(CUBE_HALF + dot3(pVec, B2.u), EPS, CUBE_SIZE - EPS);
  const v2 = clamp(CUBE_HALF + dot3(pVec, B2.v), EPS, CUBE_SIZE - EPS);

  // Transform incoming local direction onto target face
  const dIn3: Vec3 = [
    DX[dir] * B.u[0] + DY[dir] * B.v[0],
    DX[dir] * B.u[1] + DY[dir] * B.v[1],
    DX[dir] * B.u[2] + DY[dir] * B.v[2],
  ];
  // If dir was the crossing direction, fold 90 degrees inward (-B.n); otherwise keep tangential
  const folded3: Vec3 =
    dir === exitDir ? [-B.n[0], -B.n[1], -B.n[2]] : dIn3;
  const newDir = dirFromAxes(dot3(folded3, B2.u), dot3(folded3, B2.v));

  return {
    x: toFace * CUBE_SIZE + u2,
    y: v2,
    dir: newDir,
    crossed: true,
    fromFace,
    toFace,
  };
}

export function cubePoint3D(
  x: number,
  y: number,
  h = 0,
  outPos: Vec3 = [0, 0, 0],
  outNrm?: Vec3,
): Vec3 {
  const f = cubeFaceOf(x);
  const u = x - f * CUBE_SIZE;
  const v = y;
  const B = FACE_BASES[f];

  // Smooth quarter-circle wrap near face edges so elevated entities glide around 90-deg cube corners
  const edgeMargin = 0.5;
  let edgeDir: Direction | -1 = -1;
  let edgeDist = edgeMargin;
  if (u < edgeDist) {
    edgeDist = u;
    edgeDir = LEFT;
  }
  if (CUBE_SIZE - u < edgeDist) {
    edgeDist = CUBE_SIZE - u;
    edgeDir = RIGHT;
  }
  if (v < edgeDist) {
    edgeDist = v;
    edgeDir = UP;
  }
  if (CUBE_SIZE - v < edgeDist) {
    edgeDist = CUBE_SIZE - v;
    edgeDir = DOWN;
  }

  if (edgeDir === -1 || h <= 1e-4) {
    outPos[0] = B.n[0] * (CUBE_HALF + h) + B.u[0] * (u - CUBE_HALF) + B.v[0] * (v - CUBE_HALF);
    outPos[1] = B.n[1] * (CUBE_HALF + h) + B.u[1] * (u - CUBE_HALF) + B.v[1] * (v - CUBE_HALF);
    outPos[2] = B.n[2] * (CUBE_HALF + h) + B.u[2] * (u - CUBE_HALF) + B.v[2] * (v - CUBE_HALF);
    if (outNrm) {
      outNrm[0] = B.n[0];
      outNrm[1] = B.n[1];
      outNrm[2] = B.n[2];
    }
    return outPos;
  }

  const d3x = DX[edgeDir] * B.u[0] + DY[edgeDir] * B.v[0];
  const d3y = DX[edgeDir] * B.u[1] + DY[edgeDir] * B.v[1];
  const d3z = DX[edgeDir] * B.u[2] + DY[edgeDir] * B.v[2];
  const adj = FACE_BASES[faceMatchingNormal(d3x, d3y, d3z)];

  const uEdge = edgeDir === LEFT ? 0 : edgeDir === RIGHT ? CUBE_SIZE : u;
  const vEdge = edgeDir === UP ? 0 : edgeDir === DOWN ? CUBE_SIZE : v;
  const ex = B.n[0] * CUBE_HALF + B.u[0] * (uEdge - CUBE_HALF) + B.v[0] * (vEdge - CUBE_HALF);
  const ey = B.n[1] * CUBE_HALF + B.u[1] * (uEdge - CUBE_HALF) + B.v[1] * (vEdge - CUBE_HALF);
  const ez = B.n[2] * CUBE_HALF + B.u[2] * (uEdge - CUBE_HALF) + B.v[2] * (vEdge - CUBE_HALF);

  const pivX = ex - 0.5 * (B.n[0] + adj.n[0]);
  const pivY = ey - 0.5 * (B.n[1] + adj.n[1]);
  const pivZ = ez - 0.5 * (B.n[2] + adj.n[2]);

  const theta = ((edgeMargin - edgeDist) / edgeMargin) * (Math.PI * 0.25);
  const ca = Math.cos(theta);
  const sa = Math.sin(theta);
  const nx = B.n[0] * ca + adj.n[0] * sa;
  const ny = B.n[1] * ca + adj.n[1] * sa;
  const nz = B.n[2] * ca + adj.n[2] * sa;

  const r = 0.5 + h;
  outPos[0] = pivX + nx * r;
  outPos[1] = pivY + ny * r;
  outPos[2] = pivZ + nz * r;
  if (outNrm) {
    outNrm[0] = nx;
    outNrm[1] = ny;
    outNrm[2] = nz;
  }
  return outPos;
}

export function cubeDistSq(ax: number, ay: number, bx: number, by: number): number {
  const pa = cubePoint3D(ax, ay, 0.45, [0, 0, 0]);
  const pb = cubePoint3D(bx, by, 0.45, [0, 0, 0]);
  const dx = pa[0] - pb[0];
  const dy = pa[1] - pb[1];
  const dz = pa[2] - pb[2];
  return dx * dx + dy * dy + dz * dz;
}

export function cubeDist(ax: number, ay: number, bx: number, by: number): number {
  return Math.sqrt(cubeDistSq(ax, ay, bx, by));
}

export function cubeEntityAxes(
  x: number,
  y: number,
  visualAngle: number,
  outRight: Vec3,
  outUp: Vec3,
  outFwd: Vec3,
): void {
  const f = cubeFaceOf(x);
  const B = FACE_BASES[f];
  cubePoint3D(x, y, 0.47, [0, 0, 0], outUp);

  // Project tangential U/V axes onto plane perpendicular to smooth outUp
  const dotUN = dot3(B.u, outUp);
  let tx = B.u[0] - outUp[0] * dotUN;
  let ty = B.u[1] - outUp[1] * dotUN;
  let tz = B.u[2] - outUp[2] * dotUN;
  const tl = Math.hypot(tx, ty, tz) || 1;
  tx /= tl;
  ty /= tl;
  tz /= tl;

  // V_proj = outUp x T (wait: B.u x (-B.v) = B.n => B.n x B.u = -B.v => B.v = B.u x B.n)
  const vx = ty * outUp[2] - tz * outUp[1];
  const vy = tz * outUp[0] - tx * outUp[2];
  const vz = tx * outUp[1] - ty * outUp[0];

  // visualAngle 0 => +U, +pi/2 => +V
  const c = Math.cos(visualAngle);
  const s = Math.sin(visualAngle);
  // In local mesh coords, +X is facing direction (Pac mouth), +Y is up
  outRight[0] = tx * c + vx * s;
  outRight[1] = ty * c + vy * s;
  outRight[2] = tz * c + vz * s;

  // Fwd (local +Z) = outRight x outUp
  outFwd[0] = outRight[1] * outUp[2] - outRight[2] * outUp[1];
  outFwd[1] = outRight[2] * outUp[0] - outRight[0] * outUp[2];
  outFwd[2] = outRight[0] * outUp[1] - outRight[1] * outUp[0];
}

export function cubeScreenDirToFaceDir(
  screenDir: Direction,
  face: number,
  camRight: Vec3,
  camUp: Vec3,
): Direction {
  const B = FACE_BASES[clamp(face, 0, CUBE_FACES - 1)];
  let sx = 0;
  let sy = 0;
  let sz = 0;
  if (screenDir === RIGHT) {
    sx = camRight[0];
    sy = camRight[1];
    sz = camRight[2];
  } else if (screenDir === LEFT) {
    sx = -camRight[0];
    sy = -camRight[1];
    sz = -camRight[2];
  } else if (screenDir === UP) {
    sx = camUp[0];
    sy = camUp[1];
    sz = camUp[2];
  } else {
    sx = -camUp[0];
    sy = -camUp[1];
    sz = -camUp[2];
  }
  const sVec: Vec3 = [sx, sy, sz];
  return dirFromAxes(dot3(sVec, B.u), dot3(sVec, B.v));
}

// Six 15x15 faces packed side-by-side (90 x 15) with palindromic edge bridges at 1, 7, 13
const FACE_ROWS: readonly (readonly string[])[] = [
  // Face 0: Front (+Z) — Ghost house & Pac-Man spawn
  [
    '#.#####.#####.#',
    '...............',
    '#.##.##.##.##.#',
    '#.............#',
    '#.##.......##.#',
    '#.#..##-##..#.#',
    '#....#   #....#',
    '.....#   #.....',
    '#....#####....#',
    '#.##.......##.#',
    '#..#.##.##.#..#',
    '#.............#',
    '#.##.##.##.##.#',
    '....... .......',
    '#.#####.#####.#',
  ],
  // Face 1: Right (+X)
  [
    '#.#####.#####.#',
    '...............',
    '#.#.##.#.##.#.#',
    '#.#....#....#.#',
    '#.##.#####.##.#',
    '#....o...o....#',
    '#.##.#...#.##.#',
    '.......#.......',
    '#.##.#...#.##.#',
    '#.............#',
    '#.##.#####.##.#',
    '#.#....#....#.#',
    '#.#.##.#.##.#.#',
    '...............',
    '#.#####.#####.#',
  ],
  // Face 2: Back (-Z)
  [
    '#.#####.#####.#',
    '...............',
    '#.#.#.#.#.#.#.#',
    '#..o.......o..#',
    '#.#.###.###.#.#',
    '#.#.........#.#',
    '#.#.##.#.##.#.#',
    '...............',
    '#.#.##.#.##.#.#',
    '#.#.........#.#',
    '#.#.###.###.#.#',
    '#..o.......o..#',
    '#.#.#.#.#.#.#.#',
    '...............',
    '#.#####.#####.#',
  ],
  // Face 3: Left (-X)
  [
    '#.#####.#####.#',
    '...............',
    '#.#.###.###.#.#',
    '#.#....o....#.#',
    '#.#.##.#.##.#.#',
    '#.............#',
    '#.##.##.##.##.#',
    '...............',
    '#.##.##.##.##.#',
    '#.............#',
    '#.#.##.#.##.#.#',
    '#.#....o....#.#',
    '#.#.###.###.#.#',
    '...............',
    '#.#####.#####.#',
  ],
  // Face 4: Top (+Y)
  [
    '#.#####.#####.#',
    '...............',
    '#.##.#...#.##.#',
    '#..o...#...o..#',
    '##.#.#####.#.##',
    '#....#...#....#',
    '#.##...#...##.#',
    '...............',
    '#.##...#...##.#',
    '#....#...#....#',
    '##.#.#####.#.##',
    '#.............#',
    '#.##.#...#.##.#',
    '...............',
    '#.#####.#####.#',
  ],
  // Face 5: Bottom (-Y)
  [
    '#.#####.#####.#',
    '...............',
    '#.#.##.#.##.#.#',
    '#.............#',
    '#.#.###.###.#.#',
    '#....o...o....#',
    '#.###.#.#.###.#',
    '...............',
    '#.###.#.#.###.#',
    '#.............#',
    '#.#.###.###.#.#',
    '#.............#',
    '#.#.##.#.##.#.#',
    '...............',
    '#.#####.#####.#',
  ],
];

const PACKED_CUBE_ROWS: string[] = Array.from({ length: CUBE_SIZE }, (_, r) =>
  FACE_ROWS.map((face) => face[r]).join(''),
);

const CUBE_MID = Math.floor(CUBE_SIZE / 2) + 0.5;
const CUBE_HI = CUBE_SIZE - 2;
const CUBE_MID_COL = Math.floor(CUBE_SIZE / 2);

export const CUBE_MAP: MapDef = {
  id: 'cube',
  name: 'The Cube',
  isCube: true,
  rows: PACKED_CUBE_ROWS,
  pacStart: { x: CUBE_MID, y: CUBE_SIZE - 1.5, dir: LEFT },
  ghostStarts: {
    blinky: { x: CUBE_MID, y: 4.5, dir: LEFT },
    pinky: { x: CUBE_MID, y: 6.5, dir: UP },
    inky: { x: CUBE_MID - 1, y: 6.5, dir: UP },
    clyde: { x: CUBE_MID + 1, y: 6.5, dir: UP },
  },
  house: {
    exit: { x: CUBE_MID, y: 4.5 },
    center: { x: CUBE_MID, y: 6.5 },
    entryRow: 4,
    entryCols: [CUBE_MID_COL],
    entryTarget: { col: CUBE_MID_COL, row: 4 },
  },
  scatterTargets: {
    blinky: { col: 1 * CUBE_SIZE + CUBE_HI, row: 1 },
    pinky: { col: 3 * CUBE_SIZE + 1, row: 1 },
    inky: { col: 2 * CUBE_SIZE + CUBE_HI, row: CUBE_HI },
    clyde: { col: 5 * CUBE_SIZE + 1, row: CUBE_HI },
    slinky: { col: 4 * CUBE_SIZE + CUBE_MID_COL, row: 1 },
    sparky: { col: 2 * CUBE_SIZE + 1, row: CUBE_MID_COL },
    chasy: { col: 4 * CUBE_SIZE + CUBE_HI, row: CUBE_HI },
    linky: { col: 5 * CUBE_SIZE + CUBE_MID_COL, row: CUBE_MID_COL },
    boom: { col: 3 * CUBE_SIZE + CUBE_HI, row: CUBE_HI },
  },
  noUpTiles: [],
  fruitSpawn: { x: CUBE_MID, y: 9.5 },
  tunnelSlowCols: 0,
};
