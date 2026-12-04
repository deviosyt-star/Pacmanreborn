import { COLLISION_RADIUS } from '../config/constants';

export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function overlaps(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  radius: number = COLLISION_RADIUS,
): boolean {
  return distSq(ax, ay, bx, by) < radius * radius;
}
