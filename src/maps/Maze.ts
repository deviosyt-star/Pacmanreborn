import { Direction, DIRS, DX, DY } from '../game/Direction';
import { Rng } from '../game/Rng';
import { CUBE_SIZE, cubeDistSq, cubeFaceOf, cubeTileStep } from './CubeNet';
import { MapDef, TileCoord } from './MapData';

export const TILE_FLOOR = 0;
export const TILE_WALL = 1;
export const TILE_DOOR = 2;
export const TILE_VOID = 3;

export const DOT_NONE = 0;
export const DOT_DOT = 1;
export const DOT_PELLET = 2;
export const DOT_INFECTED = 3;
export const DOT_PELLET_FROZEN = 4;

export interface FrozenPellet {
  col: number;
  row: number;
  timer: number;
  duration: number;
}

export class Maze {
  readonly def: MapDef;
  readonly isCube: boolean;
  readonly width: number;
  readonly height: number;
  readonly originTiles: Uint8Array;
  readonly initialTiles: Uint8Array;
  readonly tiles: Uint8Array;
  readonly initialDots: Uint8Array;
  readonly dots: Uint8Array;
  readonly tunnelRow: Uint8Array;
  readonly totalCollectibles: number;
  wallVersion = 0;
  frozenPellets: FrozenPellet[] = [];

  private _remaining = 0;
  private _infected = 0;

  constructor(def: MapDef) {
    this.def = def;
    this.isCube = Boolean(def.isCube);
    this.height = def.rows.length;
    this.width = def.rows[0].length;
    this.originTiles = new Uint8Array(this.width * this.height);
    this.initialTiles = new Uint8Array(this.width * this.height);
    this.tiles = new Uint8Array(this.width * this.height);
    this.initialDots = new Uint8Array(this.width * this.height);
    this.dots = new Uint8Array(this.width * this.height);
    this.tunnelRow = new Uint8Array(this.height);

    for (let r = 0; r < this.height; r++) {
      const row = def.rows[r];
      if (row.length !== this.width) {
        throw new Error(`Map "${def.id}" row ${r} has width ${row.length}, expected ${this.width}`);
      }
      for (let c = 0; c < this.width; c++) {
        const i = r * this.width + c;
        switch (row[c]) {
          case '#':
            this.tiles[i] = TILE_WALL;
            break;
          case '-':
            this.tiles[i] = TILE_DOOR;
            break;
          case 'x':
            this.tiles[i] = TILE_VOID;
            break;
          case '.':
            this.tiles[i] = TILE_FLOOR;
            this.initialDots[i] = DOT_DOT;
            break;
          case 'o':
            this.tiles[i] = TILE_FLOOR;
            this.initialDots[i] = DOT_PELLET;
            break;
          case ' ':
            this.tiles[i] = TILE_FLOOR;
            break;
          default:
            throw new Error(`Map "${def.id}" has unknown character "${row[c]}" at ${c},${r}`);
        }
      }
      const first = this.tiles[r * this.width];
      const last = this.tiles[r * this.width + this.width - 1];
      this.tunnelRow[r] = first === TILE_FLOOR && last === TILE_FLOOR ? 1 : 0;
    }

    this.originTiles.set(this.tiles);
    this.initialTiles.set(this.tiles);
    let total = 0;
    for (const d of this.initialDots) if (d !== DOT_NONE) total++;
    this.totalCollectibles = total;
    this.reset();
  }

  reset(): void {
    this.initialTiles.set(this.originTiles);
    this.restoreWalls();
    this.dots.set(this.initialDots);
    this._remaining = this.totalCollectibles;
    this._infected = 0;
    this.frozenPellets = [];
  }

  restoreWalls(): void {
    let changed = false;
    for (let i = 0; i < this.tiles.length; i++) {
      if (this.tiles[i] !== this.initialTiles[i]) {
        changed = true;
        break;
      }
    }
    if (changed) {
      this.tiles.set(this.initialTiles);
      this.wallVersion++;
    }
  }

  private isProtectedMutationTile(col: number, row: number): boolean {
    if (this.isCube) {
      const lc = col % CUBE_SIZE;
      if (lc <= 1 || lc >= CUBE_SIZE - 2 || row <= 1 || row >= this.height - 2) return true;
    } else {
      if (col <= 1 || col >= this.width - 2 || row <= 1 || row >= this.height - 2) return true;
      if (this.tunnelRow[row] && (col < 6 || col >= this.width - 6)) return true;
    }
    const t = this.tiles[row * this.width + col];
    if (t === TILE_DOOR || t === TILE_VOID) return true;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const nc = col + dc;
        const nr = row + dr;
        if (nr < 0 || nr >= this.height || nc < 0 || nc >= this.width) continue;
        const nt = this.tiles[nr * this.width + nc];
        if (nt === TILE_VOID || nt === TILE_DOOR) return true;
      }
    }
    const hc = this.def.house;
    if (!this.isCube || cubeFaceOf(col) === cubeFaceOf(hc.center.x)) {
      if (Math.abs(col + 0.5 - hc.center.x) <= (this.isCube ? 3.2 : 5.2) && Math.abs(row + 0.5 - hc.center.y) <= (this.isCube ? 2.8 : 3.6)) {
        return true;
      }
    }
    const pac = this.def.pacStart;
    if (this.distSq(col + 0.5, row + 0.5, pac.x, pac.y) <= 2.4 * 2.4) return true;
    const bl = this.def.ghostStarts.blinky;
    if (this.distSq(col + 0.5, row + 0.5, bl.x, bl.y) <= 2.1 * 2.1) return true;
    const fr = this.def.fruitSpawn;
    if (this.distSq(col + 0.5, row + 0.5, fr.x, fr.y) <= 1.8 * 1.8) return true;
    const pil = this.def.pillar;
    if (pil && col >= pil.col - 1 && col <= pil.col + pil.width && row >= pil.row - 1 && row <= pil.row + pil.height) {
      return true;
    }
    return false;
  }

  private isAllFloorConnected(): boolean {
    const startCol = Math.floor(this.def.pacStart.x);
    const startRow = Math.floor(this.def.pacStart.y);
    if (!this.isPassable(startCol, startRow, true)) return false;

    const total = this.width * this.height;
    const seen = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;
    const startIdx = startRow * this.width + startCol;
    seen[startIdx] = 1;
    queue[tail++] = startIdx;

    while (head < tail) {
      const idx = queue[head++];
      const c = idx % this.width;
      const r = (idx / this.width) | 0;
      for (const d of DIRS) {
        const s = this.stepTile(c, r, d);
        if (!this.isCube && (s.row < 0 || s.row >= this.height || s.col < 0 || s.col >= this.width)) continue;
        const nIdx = s.row * this.width + s.col;
        if (seen[nIdx]) continue;
        const nt = this.tiles[nIdx];
        if (nt === TILE_FLOOR || nt === TILE_DOOR) {
          seen[nIdx] = 1;
          queue[tail++] = nIdx;
        }
      }
    }

    for (let i = 0; i < total; i++) {
      if (this.tiles[i] === TILE_FLOOR && !seen[i]) return false;
    }
    return true;
  }

  private hasNoDeadEndsNear(col: number, row: number): boolean {
    const check = (c: number, r: number): boolean => {
      if (this.tiles[r * this.width + c] !== TILE_FLOOR) return true;
      let exits = 0;
      for (const d of DIRS) {
        if (this.isPassableDir(c, r, d, true)) exits++;
      }
      return exits >= 2;
    };
    if (!check(col, row)) return false;
    if (this.isCube) {
      for (const d of DIRS) {
        const s = this.stepTile(col, row, d);
        if (!check(s.col, s.row)) return false;
      }
      return true;
    }
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const c = col + dc;
        const r = row + dr;
        if (c < 0 || c >= this.width || r < 0 || r >= this.height) continue;
        if (!check(c, r)) return false;
      }
    }
    return true;
  }

  mutatePaths(rng: Rng, targetChanges = 6): number {
    const carvePool: TileCoord[] = [];
    const sealPool: TileCoord[] = [];

    for (let r = 2; r < this.height - 2; r++) {
      for (let c = 2; c < this.width - 2; c++) {
        if (this.isProtectedMutationTile(c, r)) continue;
        const idx = r * this.width + c;
        const t = this.tiles[idx];
        if (t === TILE_WALL) {
          const lr = this.tiles[r * this.width + (c - 1)] === TILE_FLOOR && this.tiles[r * this.width + (c + 1)] === TILE_FLOOR;
          const ud = this.tiles[(r - 1) * this.width + c] === TILE_FLOOR && this.tiles[(r + 1) * this.width + c] === TILE_FLOOR;
          if (lr || ud) carvePool.push({ col: c, row: r });
        } else if (t === TILE_FLOOR) {
          const d = this.dots[idx];
          if (d !== DOT_PELLET && d !== DOT_PELLET_FROZEN) {
            sealPool.push({ col: c, row: r });
          }
        }
      }
    }

    // Shuffle both pools deterministically using game RNG
    const shuffle = <T>(arr: T[]) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = rng.int(i + 1);
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
    };
    shuffle(carvePool);
    shuffle(sealPool);

    let changes = 0;
    const used = new Set<number>();

    // Swap sealed corridors with newly carved wall bridges so dot totals stay preserved
    for (let si = 0; si < sealPool.length && changes < targetChanges; si++) {
      const seal = sealPool[si];
      const sIdx = seal.row * this.width + seal.col;
      if (used.has(sIdx) || this.tiles[sIdx] !== TILE_FLOOR) continue;

      let paired = false;
      for (let ci = 0; ci < carvePool.length; ci++) {
        const carve = carvePool[ci];
        const cIdx = carve.row * this.width + carve.col;
        if (used.has(cIdx) || this.tiles[cIdx] !== TILE_WALL) continue;
        if (this.distSq(carve.col + 0.5, carve.row + 0.5, seal.col + 0.5, seal.row + 0.5) < 9) continue;

        const prevDot = this.dots[sIdx];
        this.tiles[cIdx] = TILE_FLOOR;
        this.tiles[sIdx] = TILE_WALL;

        if (
          this.hasNoDeadEndsNear(carve.col, carve.row) &&
          this.hasNoDeadEndsNear(seal.col, seal.row) &&
          this.isAllFloorConnected()
        ) {
          if (prevDot !== DOT_NONE) {
            this.dots[cIdx] = prevDot;
            this.dots[sIdx] = DOT_NONE;
          }
          used.add(cIdx);
          used.add(sIdx);
          changes += 2;
          paired = true;
          break;
        } else {
          this.tiles[cIdx] = TILE_WALL;
          this.tiles[sIdx] = TILE_FLOOR;
        }
      }

      if (!paired && this.dots[sIdx] === DOT_NONE) {
        this.tiles[sIdx] = TILE_WALL;
        if (this.hasNoDeadEndsNear(seal.col, seal.row) && this.isAllFloorConnected()) {
          used.add(sIdx);
          changes++;
        } else {
          this.tiles[sIdx] = TILE_FLOOR;
        }
      }
    }

    // Open 2 extra shortcuts so every death noticeably changes routes
    let extraCarves = 0;
    for (let ci = 0; ci < carvePool.length && extraCarves < 2; ci++) {
      const carve = carvePool[ci];
      const cIdx = carve.row * this.width + carve.col;
      if (used.has(cIdx) || this.tiles[cIdx] !== TILE_WALL) continue;
      this.tiles[cIdx] = TILE_FLOOR;
      if (this.hasNoDeadEndsNear(carve.col, carve.row)) {
        used.add(cIdx);
        extraCarves++;
        changes++;
      } else {
        this.tiles[cIdx] = TILE_WALL;
      }
    }

    if (changes > 0) {
      this.initialTiles.set(this.tiles);
      this.wallVersion++;
    }
    return changes;
  }

  isDestructibleWall(col: number, row: number): boolean {
    if (this.isCube) {
      const lc = col % CUBE_SIZE;
      if (lc < 1 || lc >= CUBE_SIZE - 1 || row < 1 || row >= this.height - 1) return false;
      if (this.tiles[row * this.width + col] !== TILE_WALL) return false;
      const hc = this.def.house;
      if (
        cubeFaceOf(col) === cubeFaceOf(hc.center.x) &&
        Math.abs(col + 0.5 - hc.center.x) <= 2.6 &&
        Math.abs(row + 0.5 - hc.center.y) <= 2.2
      ) {
        return false;
      }
      return true;
    }
    if (col < 1 || col >= this.width - 1 || row < 1 || row >= this.height - 1) return false;
    if (this.tiles[row * this.width + col] !== TILE_WALL) return false;
    // Never destroy an outer/"last" wall behind which lies void or map exterior.
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const nc = col + dc;
        const nr = row + dr;
        if (nc < 0 || nc >= this.width || nr < 0 || nr >= this.height) return false;
        if (this.tiles[nr * this.width + nc] === TILE_VOID) return false;
      }
    }
    // Preserve central Beacon pillar and ghost house enclosure.
    const pil = this.def.pillar;
    if (pil && col >= pil.col && col < pil.col + pil.width && row >= pil.row && row < pil.row + pil.height) {
      return false;
    }
    const hc = this.def.house;
    if (Math.abs(col + 0.5 - hc.center.x) <= 4.5 && Math.abs(row + 0.5 - hc.center.y) <= 2.5) {
      return false;
    }
    return true;
  }

  destroyWallsInRadius(cx: number, cy: number, radius: number): TileCoord[] {
    const destroyed: TileCoord[] = [];
    const r2 = radius * radius;
    if (this.isCube) {
      for (let r = 1; r < this.height - 1; r++) {
        for (let c = 1; c < this.width - 1; c++) {
          if (!this.isDestructibleWall(c, r)) continue;
          if (cubeDistSq(c + 0.5, r + 0.5, cx, cy) <= r2) {
            this.tiles[r * this.width + c] = TILE_FLOOR;
            destroyed.push({ col: c, row: r });
          }
        }
      }
      if (destroyed.length > 0) this.wallVersion++;
      return destroyed;
    }
    const minC = Math.max(1, Math.floor(cx - radius));
    const maxC = Math.min(this.width - 2, Math.ceil(cx + radius));
    const minR = Math.max(1, Math.floor(cy - radius));
    const maxR = Math.min(this.height - 2, Math.ceil(cy + radius));
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (!this.isDestructibleWall(c, r)) continue;
        const dx = c + 0.5 - cx;
        const dy = r + 0.5 - cy;
        if (dx * dx + dy * dy <= r2) {
          this.tiles[r * this.width + c] = TILE_FLOOR;
          destroyed.push({ col: c, row: r });
        }
      }
    }
    if (destroyed.length > 0) this.wallVersion++;
    return destroyed;
  }

  get remaining(): number {
    return this._remaining;
  }

  get infected(): number {
    return this._infected;
  }

  isTunnelRow(row: number): boolean {
    return !this.isCube && row >= 0 && row < this.height && this.tunnelRow[row] === 1;
  }

  wrapCol(col: number): number {
    return ((col % this.width) + this.width) % this.width;
  }

  stepTile(
    col: number,
    row: number,
    dir: Direction,
  ): { col: number; row: number; dir: Direction; crossed: boolean } {
    if (this.isCube) {
      const s = cubeTileStep(col, row, dir);
      return { col: s.col, row: s.row, dir: s.dir, crossed: s.crossed };
    }
    let nc = col + DX[dir];
    const nr = row + DY[dir];
    let crossed = false;
    if (nr >= 0 && nr < this.height && (nc < 0 || nc >= this.width) && this.tunnelRow[nr]) {
      nc = this.wrapCol(nc);
      crossed = true;
    }
    return { col: nc, row: nr, dir, crossed };
  }

  tileAt(col: number, row: number): number {
    if (row < 0 || row >= this.height) return TILE_WALL;
    if (col < 0 || col >= this.width) {
      if (!this.tunnelRow[row]) return TILE_WALL;
      col = this.wrapCol(col);
    }
    return this.tiles[row * this.width + col];
  }

  isPassable(col: number, row: number, allowDoor: boolean): boolean {
    const t = this.tileAt(col, row);
    return t === TILE_FLOOR || (allowDoor && t === TILE_DOOR);
  }

  isPassableDir(col: number, row: number, dir: Direction, allowDoor: boolean): boolean {
    const s = this.stepTile(col, row, dir);
    if (s.row < 0 || s.row >= this.height || s.col < 0 || s.col >= this.width) return false;
    const t = this.tiles[s.row * this.width + s.col];
    return t === TILE_FLOOR || (allowDoor && t === TILE_DOOR);
  }

  distSq(ax: number, ay: number, bx: number, by: number): number {
    if (this.isCube) return cubeDistSq(ax, ay, bx, by);
    let dx = Math.abs(ax - bx);
    if (dx > this.width * 0.5) dx = this.width - dx;
    const dy = ay - by;
    return dx * dx + dy * dy;
  }

  isTunnelSlow(col: number, row: number): boolean {
    if (!this.isTunnelRow(row)) return false;
    const n = this.def.tunnelSlowCols;
    return col < n || col >= this.width - n;
  }

  dotAt(col: number, row: number): number {
    if (col < 0 || col >= this.width || row < 0 || row >= this.height) return DOT_NONE;
    return this.dots[row * this.width + col];
  }

  eat(col: number, row: number): number {
    if (col < 0 || col >= this.width || row < 0 || row >= this.height) return DOT_NONE;
    const i = row * this.width + col;
    const k = this.dots[i];
    if (k === DOT_PELLET_FROZEN) return DOT_NONE;
    if (k !== DOT_NONE) {
      this.dots[i] = DOT_NONE;
      this._remaining--;
      if (k === DOT_INFECTED) this._infected--;
    }
    return k;
  }

  freezePellet(col: number, row: number, duration: number): boolean {
    if (this.dotAt(col, row) !== DOT_PELLET) return false;
    this.dots[row * this.width + col] = DOT_PELLET_FROZEN;
    this.frozenPellets.push({ col, row, timer: duration, duration });
    return true;
  }

  frozenProgress(col: number, row: number): number {
    for (const f of this.frozenPellets) {
      if (f.col === col && f.row === row) {
        return f.duration > 0 ? Math.max(0, Math.min(1, f.timer / f.duration)) : 0;
      }
    }
    return 0;
  }

  updateFrozenPellets(dt: number, forceAll = false): TileCoord[] {
    const thawed: TileCoord[] = [];
    for (let i = this.frozenPellets.length - 1; i >= 0; i--) {
      const f = this.frozenPellets[i];
      f.timer -= dt;
      if (forceAll || f.timer <= 0) {
        const idx = f.row * this.width + f.col;
        if (this.dots[idx] === DOT_PELLET_FROZEN) {
          this.dots[idx] = DOT_PELLET;
        }
        thawed.push({ col: f.col, row: f.row });
        this.frozenPellets.splice(i, 1);
      }
    }
    return thawed;
  }

  infect(col: number, row: number): boolean {
    if (this.dotAt(col, row) !== DOT_DOT) return false;
    this.dots[row * this.width + col] = DOT_INFECTED;
    this._infected++;
    return true;
  }

  cureAll(): number {
    let n = 0;
    for (let i = 0; i < this.dots.length; i++) {
      if (this.dots[i] === DOT_INFECTED) {
        this.dots[i] = DOT_DOT;
        n++;
      }
    }
    this._infected = 0;
    return n;
  }

  restore(col: number, row: number, kind: number): boolean {
    if (col < 0 || col >= this.width || row < 0 || row >= this.height) return false;
    const i = row * this.width + col;
    if (this.tiles[i] !== TILE_FLOOR || this.dots[i] !== DOT_NONE) return false;
    this.dots[i] = kind;
    this._remaining++;
    if (kind === DOT_INFECTED) this._infected++;
    return true;
  }

  clearDots(keepPellets: boolean): void {
    for (let i = 0; i < this.dots.length; i++) {
      const k = this.dots[i];
      if (k === DOT_NONE || (keepPellets && (k === DOT_PELLET || k === DOT_PELLET_FROZEN))) continue;
      this.dots[i] = DOT_NONE;
      this._remaining--;
    }
    if (!keepPellets) this.frozenPellets = [];
    this._infected = 0;
  }

  tilesWith(kind: number): TileCoord[] {
    const out: TileCoord[] = [];
    for (let r = 0; r < this.height; r++) {
      for (let c = 0; c < this.width; c++) {
        if (this.dots[r * this.width + c] === kind) out.push({ col: c, row: r });
      }
    }
    return out;
  }
}
