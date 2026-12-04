import { Direction, DIRS, DX, DY, opposite, UP } from '../game/Direction';
import { Rng } from '../game/Rng';
import { TileCoord } from '../maps/MapData';
import { Maze } from '../maps/Maze';

export interface DecisionArgs {
  maze: Maze;
  col: number;
  row: number;
  current: Direction;
  allowDoor: boolean;
  noUp: boolean;
  target: TileCoord | null;
  frightened: boolean;
  rng: Rng;
}

export function chooseDirection(a: DecisionArgs): Direction | null {
  const rev = opposite(a.current);
  const cands: Direction[] = [];
  for (const d of DIRS) {
    if (d === rev) continue;
    if (d === UP && a.noUp) continue;
    if (!a.maze.isPassableDir(a.col, a.row, d, a.allowDoor)) continue;
    cands.push(d);
  }
  if (cands.length === 0) {
    return a.maze.isPassableDir(a.col, a.row, rev, a.allowDoor) ? rev : null;
  }
  if (a.frightened || !a.target) return cands[a.rng.int(cands.length)];

  let best = cands[0];
  let bestDist = Infinity;
  for (const d of cands) {
    let dist: number;
    if (a.maze.isCube) {
      const next = a.maze.stepTile(a.col, a.row, d);
      dist = a.maze.distSq(next.col + 0.5, next.row + 0.5, a.target.col + 0.5, a.target.row + 0.5);
    } else {
      const nc = a.maze.wrapCol(a.col + DX[d]);
      const dx = nc - a.target.col;
      const dy = a.row + DY[d] - a.target.row;
      dist = dx * dx + dy * dy;
    }
    if (dist < bestDist) {
      bestDist = dist;
      best = d;
    }
  }
  return best;
}

export class ModeController {
  readonly schedule: number[];
  mode: 'scatter' | 'chase' = 'scatter';
  private idx = 0;
  private t: number;

  constructor(schedule: number[]) {
    this.schedule = schedule;
    this.t = schedule[0];
  }

  reset(): void {
    this.idx = 0;
    this.t = this.schedule[0];
    this.mode = 'scatter';
  }

  update(dt: number): boolean {
    if (this.idx >= this.schedule.length - 1) return false;
    this.t -= dt;
    if (this.t > 0) return false;
    this.idx++;
    this.t += this.schedule[this.idx];
    this.mode = this.idx % 2 === 0 ? 'scatter' : 'chase';
    return true;
  }
}
