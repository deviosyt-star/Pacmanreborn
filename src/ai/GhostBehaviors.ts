import { Direction, DX, DY, UP } from '../game/Direction';
import { GhostId, TileCoord } from '../maps/MapData';
import type { Maze } from '../maps/Maze';

export interface AiConfig {
  upBug: boolean;
  pinkyAhead: number;
  inkyAhead: number;
  clydeRadius: number;
}

export const DEFAULT_AI: AiConfig = {
  upBug: true,
  pinkyAhead: 4,
  inkyAhead: 2,
  clydeRadius: 8,
};

export interface TargetContext {
  pac: TileCoord;
  pacFacing: Direction;
  blinky: TileCoord;
  self: TileCoord;
  scatter: TileCoord;
  cfg: AiConfig;
  maze?: Maze;
}

function ahead(pac: TileCoord, facing: Direction, n: number, upBug: boolean, maze?: Maze): TileCoord {
  if (maze?.isCube) {
    let col = pac.col;
    let row = pac.row;
    let dir = facing;
    for (let i = 0; i < n; i++) {
      const s = maze.stepTile(col, row, dir);
      col = s.col;
      row = s.row;
      dir = s.dir;
    }
    return { col, row };
  }
  let col = pac.col + DX[facing] * n;
  const row = pac.row + DY[facing] * n;
  if (upBug && facing === UP) col -= n;
  return { col, row };
}

export function chaseTarget(id: GhostId, ctx: TargetContext): TileCoord {
  switch (id) {
    case 'blinky':
      return { col: ctx.pac.col, row: ctx.pac.row };
    case 'pinky':
      return ahead(ctx.pac, ctx.pacFacing, ctx.cfg.pinkyAhead, ctx.cfg.upBug, ctx.maze);
    case 'inky': {
      const p = ahead(ctx.pac, ctx.pacFacing, ctx.cfg.inkyAhead, ctx.cfg.upBug, ctx.maze);
      if (ctx.maze?.isCube) {
        return p;
      }
      return { col: 2 * p.col - ctx.blinky.col, row: 2 * p.row - ctx.blinky.row };
    }
    case 'clyde': {
      const r = ctx.cfg.clydeRadius;
      const dSq = ctx.maze?.isCube
        ? ctx.maze.distSq(ctx.self.col + 0.5, ctx.self.row + 0.5, ctx.pac.col + 0.5, ctx.pac.row + 0.5)
        : (ctx.self.col - ctx.pac.col) * (ctx.self.col - ctx.pac.col) +
          (ctx.self.row - ctx.pac.row) * (ctx.self.row - ctx.pac.row);
      return dSq > r * r ? { col: ctx.pac.col, row: ctx.pac.row } : ctx.scatter;
    }
    case 'linky':
    case 'boom':
      return { col: ctx.pac.col, row: ctx.pac.row };
    case 'slinky':
    case 'sparky':
    case 'chasy':
      return ctx.scatter;
  }
}
