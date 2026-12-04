export type Direction = 0 | 1 | 2 | 3;

export const UP: Direction = 0;
export const LEFT: Direction = 1;
export const DOWN: Direction = 2;
export const RIGHT: Direction = 3;

export const DIRS: readonly Direction[] = [UP, LEFT, DOWN, RIGHT];
export const DX = [0, -1, 0, 1] as const;
export const DY = [-1, 0, 1, 0] as const;
export const DIR_ANGLE = [-Math.PI / 2, Math.PI, Math.PI / 2, 0] as const;
export const DIR_VEC: readonly [number, number][] = [
  [0, -1],
  [-1, 0],
  [0, 1],
  [1, 0],
];

export function opposite(d: Direction): Direction {
  return ((d + 2) & 3) as Direction;
}

export function shortestAngle(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}
