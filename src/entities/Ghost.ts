import { chooseDirection } from '../ai/GhostAI';
import { DIR_VEC, DIRS, Direction, DOWN, LEFT, opposite, RIGHT, UP } from '../game/Direction';
import { Rng } from '../game/Rng';
import { CUBE_SIZE } from '../maps/CubeNet';
import { GhostId, MapDef, SpawnPoint, TileCoord } from '../maps/MapData';
import { Maze } from '../maps/Maze';
import { GhostEmoteKind } from '../render/GhostEmoteArt';
import { Mover } from './Mover';

export type GhostState = 'inHouse' | 'leaving' | 'active' | 'eaten' | 'entering';
export type SlinkyPhase = 'roaming' | 'vanishing' | 'hidden' | 'appearing';
export type ChasyPhase = 'roaming' | 'chasing';
export type LinkyPhase = 'chasing' | 'pausing' | 'laying';
export type BoomPhase = 'chasing' | 'primed' | 'exploded';

export interface GhostWorld {
  map: MapDef;
  maze: Maze;
  rng: Rng;
  houseSpeed: number;
  speedFor(g: Ghost): number;
  targetFor(g: Ghost): TileCoord;
  slinkyDestination?(g: Ghost): TileCoord | null;
  onSlinkyVanish?(g: Ghost, target: TileCoord): void;
  onSlinkyAppear?(g: Ghost): void;
  chasySeesPlayer?(g: Ghost): Direction | null;
  onChasySpot?(g: Ghost): void;
  onChasyStop?(g: Ghost, escaped: boolean): void;
  pacTile?(): TileCoord;
  distanceToPlayer?(g: Ghost): number;
  onLinkyPoint?(g: Ghost, startNew: boolean): void;
  onLinkyStop?(g: Ghost): void;
  onBoomTick?(g: Ghost, progress: number): void;
  onBoomExplode?(g: Ghost): void;
}

export class Ghost extends Mover {
  readonly id: GhostId;
  readonly spawn: SpawnPoint;
  readonly startsOutside: boolean;
  state: GhostState = 'inHouse';
  frightened = false;
  bobPhase = 0;
  present = true;
  scale = 1;
  hp = 0;
  maxHp = 0;
  path: { x: number; y: number }[] = [];

  // Smooth visual properties
  eyeX = -1;
  eyeY = 0;
  releasePulse = 0;
  squash = 0;

  // Floating reaction emote state
  emote: GhostEmoteKind | null = null;
  emoteAge = 0;
  emoteLife = 0;
  nearPacFlag = false;
  nearMissCd = 0;
  allyEmoteCd = 0;

  // Custom ghost AI state
  slinkyState: SlinkyPhase = 'roaming';
  slinkyTimer = 3.8;
  slinkyPhaseTimer = 0;
  slinkyTarget: TileCoord | null = null;
  slinkyCornerIdx = 0;
  sparkyCooldown = 0;
  sparkyCornerIdx = 0;
  chasyState: ChasyPhase = 'roaming';
  chasyChaseTimer = 0;
  chasyCooldown = 0;
  chasyRestTimer = 0;
  chasyTurnSlow = 0;
  chasyTargetGhostId: GhostId | null = null;
  chasyPackSwapTimer = 0;
  linkyState: LinkyPhase = 'chasing';
  linkyTimer = 2.8;
  linkyPhaseTimer = 0;
  boomState: BoomPhase = 'chasing';
  boomFuseTimer = 0;
  boomFuseDuration = 2.5;
  boomTickAccum = 0;

  constructor(id: GhostId, spawn: SpawnPoint, startsOutside: boolean) {
    super(spawn.x, spawn.y, spawn.dir);
    this.id = id;
    this.spawn = spawn;
    this.startsOutside = startsOutside;
    this.reset();
  }

  reset(): void {
    this.present = true;
    this.teleport(this.spawn.x, this.spawn.y, this.spawn.dir);
    this.frightened = false;
    this.state = this.startsOutside ? 'active' : 'inHouse';
    this.path = [];
    this.bobPhase = this.spawn.x * 1.7;
    const [vx, vy] = DIR_VEC[this.spawn.dir];
    this.eyeX = vx;
    this.eyeY = vy;
    this.releasePulse = 0;
    this.squash = 0;
    this.emote = null;
    this.emoteAge = 0;
    this.emoteLife = 0;
    this.nearPacFlag = false;
    this.nearMissCd = 0;
    this.allyEmoteCd = 2.0;
    this.slinkyState = 'roaming';
    this.slinkyTimer = 3.6 + (this.spawn.x % 1.4);
    this.slinkyPhaseTimer = 0;
    this.slinkyTarget = null;
    this.slinkyCornerIdx = 0;
    this.sparkyCooldown = 0;
    this.sparkyCornerIdx = 0;
    this.chasyState = 'roaming';
    this.chasyChaseTimer = 0;
    this.chasyCooldown = 0;
    this.chasyRestTimer = 0;
    this.chasyTurnSlow = 0;
    this.chasyTargetGhostId = null;
    this.chasyPackSwapTimer = 0;
    this.linkyState = 'chasing';
    this.linkyTimer = 2.6;
    this.linkyPhaseTimer = 0;
    this.boomState = 'chasing';
    this.boomFuseTimer = 0;
    this.boomFuseDuration = 2.5;
    this.boomTickAccum = 0;
  }

  triggerEmote(kind: GhostEmoteKind, duration = 1.2, priority = false): void {
    if (!priority && this.emote !== null && this.emoteAge < this.emoteLife * 0.72) {
      return;
    }
    this.emote = kind;
    this.emoteAge = 0;
    this.emoteLife = Math.max(0.4, duration);
  }

  clearEmote(): void {
    this.emote = null;
    this.emoteAge = 0;
    this.emoteLife = 0;
  }

  updateEmote(dt: number): void {
    if (this.nearMissCd > 0) this.nearMissCd = Math.max(0, this.nearMissCd - dt);
    if (this.allyEmoteCd > 0) this.allyEmoteCd = Math.max(0, this.allyEmoteCd - dt);
    if (this.emote !== null) {
      this.emoteAge += dt;
      if (this.emoteAge >= this.emoteLife) {
        this.clearEmote();
      }
    }
  }

  reverse(): void {
    this.dir = opposite(this.dir);
    this.squash = 0.6;
  }

  release(w: GhostWorld): void {
    const { exit, center } = w.map.house;
    this.state = 'leaving';
    this.releasePulse = 1;
    this.path = [
      { x: exit.x, y: center.y },
      { x: exit.x, y: exit.y },
    ];
  }

  update(dt: number, w: GhostWorld): void {
    if (!this.present) return;

    if (this.sparkyCooldown > 0) this.sparkyCooldown = Math.max(0, this.sparkyCooldown - dt);

    // Smooth eye pupil tracking
    const [tx, ty] = DIR_VEC[this.dir];
    const k = 1 - Math.exp(-dt * 20);
    this.eyeX += (tx - this.eyeX) * k;
    this.eyeY += (ty - this.eyeY) * k;
    this.releasePulse *= Math.exp(-dt * 4);
    this.squash *= Math.exp(-dt * 12);

    switch (this.state) {
      case 'inHouse':
        this.bob(dt);
        break;
      case 'leaving':
      case 'entering':
        this.followPath(dt, w);
        break;
      default: {
        if (this.state === 'eaten') {
          this.slinkyState = 'roaming';
          this.slinkyTarget = null;
          this.chasyState = 'roaming';
          this.chasyChaseTimer = 0;
          this.chasyRestTimer = 0;
          this.chasyTurnSlow = 0;
          if (this.linkyState === 'laying') w.onLinkyStop?.(this);
          this.linkyState = 'chasing';
          this.linkyPhaseTimer = 0;
          this.boomState = 'chasing';
          this.boomFuseTimer = 0;
          this.boomTickAccum = 0;
        } else if (this.id === 'slinky') {
          if (this.updateSlinky(dt, w)) return;
        } else if (this.id === 'chasy') {
          if (this.updateChasy(dt, w)) return;
        } else if (this.id === 'linky') {
          if (this.updateLinky(dt, w)) return;
        } else if (this.id === 'boom') {
          if (this.updateBoom(dt, w)) return;
        }
        const prevDir = this.dir;
        this.stepGrid(w.speedFor(this) * dt, (c, r) => this.decide(c, r, w), w.maze.width, w.maze.isCube);
        if (this.crossedThisTick) {
          const [nx, ny] = DIR_VEC[this.dir];
          this.eyeX = nx;
          this.eyeY = ny;
        } else if (this.dir !== prevDir) {
          this.squash = 0.45;
          if (this.id === 'chasy' && this.chasyState === 'chasing') {
            this.chasyTurnSlow = 1;
          }
        }
        if (this.id === 'linky' && this.state === 'active' && !this.frightened && this.linkyState === 'laying') {
          w.onLinkyPoint?.(this, false);
        }
        break;
      }
    }
  }

  boomProgress(): number {
    if (this.id !== 'boom' || this.boomState !== 'primed') return 0;
    return 1 - Math.max(0, this.boomFuseTimer) / Math.max(0.01, this.boomFuseDuration);
  }

  boomFlashOn(): boolean {
    if (this.id !== 'boom' || this.boomState !== 'primed') return false;
    const frac = this.boomProgress();
    const phase = frac * (10 + 36 * frac);
    return Math.sin(phase) > -0.15;
  }

  private updateLinky(dt: number, w: GhostWorld): boolean {
    if (this.frightened) {
      if (this.linkyState === 'laying') w.onLinkyStop?.(this);
      this.linkyState = 'chasing';
      this.linkyPhaseTimer = 0;
      return false;
    }

    if (this.linkyState === 'pausing') {
      this.linkyPhaseTimer -= dt;
      if (this.linkyPhaseTimer <= 0) {
        this.linkyState = 'laying';
        this.linkyPhaseTimer = 2.0;
        this.squash = 0.55;
        this.triggerEmote('star', 1.05, false);
        w.onLinkyPoint?.(this, true);
      }
      return true;
    }

    if (this.linkyState === 'laying') {
      this.linkyPhaseTimer -= dt;
      if (this.linkyPhaseTimer <= 0) {
        w.onLinkyStop?.(this);
        this.linkyState = 'chasing';
        this.linkyTimer = 2.8 + w.rng.next() * 2.8;
        this.squash = 0.4;
      }
      return false;
    }

    this.linkyTimer -= dt;
    if (this.linkyTimer <= 0) {
      if (w.rng.next() < 0.72) {
        this.linkyState = 'pausing';
        this.linkyPhaseTimer = 0.42 + w.rng.next() * 0.36;
        this.squash = 0.5;
        return true;
      }
      // Random shorter stagger without pulling a line
      this.linkyTimer = 1.4 + w.rng.next() * 1.4;
    }
    return false;
  }

  private updateBoom(dt: number, w: GhostWorld): boolean {
    if (this.frightened) {
      if (this.boomState === 'primed') {
        this.boomState = 'chasing';
        this.boomFuseTimer = 0;
        this.boomTickAccum = 0;
      }
      return false;
    }

    if (this.boomState === 'exploded') return true;

    if (this.boomState === 'chasing') {
      const dist = w.distanceToPlayer?.(this) ?? 99;
      if (dist <= 4.2) {
        this.boomState = 'primed';
        this.boomFuseDuration = 2.5;
        this.boomFuseTimer = 2.5;
        this.boomTickAccum = 0;
        this.squash = 0.65;
        this.triggerEmote('alert', 1.25, true);
      }
      return false;
    }

    this.boomFuseTimer -= dt;
    this.boomTickAccum -= dt;
    const frac = this.boomProgress();
    while (this.boomTickAccum <= 0) {
      const interval = Math.max(0.085, 0.36 - 0.275 * frac * frac);
      this.boomTickAccum += interval;
      w.onBoomTick?.(this, frac);
    }

    if (this.boomFuseTimer <= 0) {
      this.boomState = 'exploded';
      this.boomFuseTimer = 0;
      this.present = false;
      w.onBoomExplode?.(this);
      return true;
    }
    return false;
  }

  private updateChasy(dt: number, w: GhostWorld): boolean {
    if (this.frightened) {
      this.chasyState = 'roaming';
      this.chasyChaseTimer = 0;
      this.chasyRestTimer = 0;
      this.chasyTurnSlow = 0;
      return false;
    }

    if (this.chasyCooldown > 0) this.chasyCooldown = Math.max(0, this.chasyCooldown - dt);
    if (this.chasyPackSwapTimer > 0) this.chasyPackSwapTimer = Math.max(0, this.chasyPackSwapTimer - dt);
    if (this.chasyTurnSlow > 0) this.chasyTurnSlow = Math.max(0, this.chasyTurnSlow - dt / 0.52);

    if (this.chasyRestTimer > 0) {
      this.chasyRestTimer = Math.max(0, this.chasyRestTimer - dt);
      return true;
    }

    if (this.chasyState === 'chasing') {
      this.chasyChaseTimer -= dt;
      if (this.chasyChaseTimer <= 0) {
        this.chasyState = 'roaming';
        this.chasyChaseTimer = 0;
        this.chasyTurnSlow = 0;
        this.chasyCooldown = 2.2;
        this.chasyRestTimer = 0.25;
        this.chasyTargetGhostId = null;
        this.squash = 0.5;
        this.triggerEmote('sweat', 1.15, true);
        w.onChasyStop?.(this, true);
        return true;
      }
      return false;
    }

    if (this.chasyCooldown <= 0) {
      const sightDir = w.chasySeesPlayer?.(this) ?? null;
      if (sightDir !== null) {
        this.chasyState = 'chasing';
        this.chasyChaseTimer = 2.0;
        this.chasyTurnSlow = 0;
        if (this.dir === opposite(sightDir)) {
          this.reverse();
        } else if (this.dir !== sightDir && this.isAtCenter()) {
          this.dir = sightDir;
          this.squash = 0.65;
        }
        this.triggerEmote('alert', 1.15, true);
        w.onChasySpot?.(this);
      }
    }
    return false;
  }

  private updateSlinky(dt: number, w: GhostWorld): boolean {
    if (this.frightened) {
      if (this.slinkyState === 'hidden' && this.slinkyTarget) {
        const d = this.pickAppearDir(this.slinkyTarget, w);
        this.teleport(this.slinkyTarget.col + 0.5, this.slinkyTarget.row + 0.5, d);
        this.slinkyTarget = null;
        this.slinkyState = 'appearing';
        this.slinkyPhaseTimer = 0.24;
        w.onSlinkyAppear?.(this);
        return false;
      }
      if (this.slinkyState === 'vanishing') {
        this.slinkyState = 'roaming';
        this.slinkyTarget = null;
        this.slinkyTimer = 2.8;
        return false;
      }
    }

    if (this.slinkyState === 'vanishing') {
      this.slinkyPhaseTimer -= dt;
      if (this.slinkyPhaseTimer <= 0) {
        this.slinkyState = 'hidden';
        this.slinkyPhaseTimer = 0.68;
      }
      return true;
    }

    if (this.slinkyState === 'hidden') {
      this.slinkyPhaseTimer -= dt;
      if (this.slinkyPhaseTimer <= 0) {
        const dest = this.slinkyTarget ?? w.slinkyDestination?.(this);
        if (dest) {
          const d = this.pickAppearDir(dest, w);
          this.teleport(dest.col + 0.5, dest.row + 0.5, d);
        }
        this.slinkyTarget = null;
        this.slinkyCornerIdx = (this.slinkyCornerIdx + 1) % 4;
        this.slinkyState = 'appearing';
        this.slinkyPhaseTimer = 0.26;
        this.squash = 0.7;
        this.triggerEmote('star', 1.05, true);
        w.onSlinkyAppear?.(this);
      }
      return true;
    }

    if (this.slinkyState === 'appearing') {
      this.slinkyPhaseTimer -= dt;
      if (this.slinkyPhaseTimer <= 0) {
        this.slinkyState = 'roaming';
        this.slinkyTimer = 4.4 + w.rng.next() * 2.2;
      }
      return false;
    }

    if (!this.frightened) {
      const lc = w.maze.isCube ? this.col % CUBE_SIZE : this.col;
      const cw = w.maze.isCube ? CUBE_SIZE : w.maze.width;
      const pad = w.maze.isCube ? 2 : 6;
      const inCorner =
        (lc <= pad || lc >= cw - (pad + 1)) && (this.row <= pad || this.row >= w.maze.height - (pad + 1));
      this.slinkyTimer -= dt * (inCorner ? 1.4 : 1.0);
      if (this.slinkyTimer <= 0) {
        const dest = w.slinkyDestination?.(this) ?? null;
        if (dest) {
          this.slinkyTarget = dest;
          this.slinkyState = 'vanishing';
          this.slinkyPhaseTimer = 0.42;
          w.onSlinkyVanish?.(this, dest);
          return true;
        }
        this.slinkyTimer = 2.0;
      }
    }
    return false;
  }

  private pickAppearDir(tile: TileCoord, w: GhostWorld): Direction {
    const pac = w.pacTile?.();
    let bestDir: Direction = this.dir;
    let bestScore = Infinity;
    for (const d of DIRS) {
      if (!w.maze.isPassableDir(tile.col, tile.row, d, false)) continue;
      if (!pac) return d;
      const next = w.maze.stepTile(tile.col, tile.row, d);
      const dist = w.maze.distSq(next.col + 0.5, next.row + 0.5, pac.col + 0.5, pac.row + 0.5);
      if (dist < bestScore) {
        bestScore = dist;
        bestDir = d;
      }
    }
    return bestDir;
  }

  private bob(dt: number): void {
    this.bobPhase += dt * 4.8;
    this.y = this.spawn.y + Math.sin(this.bobPhase) * 0.28;
    this.dir = Math.cos(this.bobPhase) > 0 ? DOWN : UP;
  }

  private followPath(dt: number, w: GhostWorld): void {
    let budget = w.houseSpeed * dt * (this.state === 'entering' ? 3 : 1);
    while (budget > 0 && this.path.length > 0) {
      const t = this.path[0];
      const dx = t.x - this.x;
      const dy = t.y - this.y;
      const d = Math.hypot(dx, dy);
      if (d > 1e-9) {
        this.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? LEFT : RIGHT) : dy < 0 ? UP : DOWN;
      }
      if (d <= budget) {
        this.x = t.x;
        this.y = t.y;
        budget -= d;
        this.path.shift();
      } else {
        this.x += (dx / d) * budget;
        this.y += (dy / d) * budget;
        budget = 0;
      }
    }
    if (this.path.length > 0) return;
    if (this.state === 'leaving') {
      this.state = 'active';
      this.dir = LEFT;
      this.squash = 0.7;
      this.triggerEmote('star', 1.0, false);
    } else {
      this.frightened = false;
      this.state = 'leaving';
      this.releasePulse = 1;
      this.path = [{ x: w.map.house.exit.x, y: w.map.house.exit.y }];
    }
  }

  private decide(c: number, r: number, w: GhostWorld): boolean {
    const map = w.map;
    if (this.state === 'eaten' && r === map.house.entryRow && map.house.entryCols.includes(c)) {
      this.state = 'entering';
      this.path = [
        { x: map.house.exit.x, y: map.house.exit.y },
        { x: map.house.center.x, y: map.house.center.y },
      ];
      return false;
    }
    const eaten = this.state === 'eaten';
    const frightened = this.frightened && !eaten;
    const noUp = !eaten && !frightened && map.noUpTiles.some((t) => t.col === c && t.row === r);
    const target = eaten ? map.house.entryTarget : frightened ? null : w.targetFor(this);
    const d = chooseDirection({
      maze: w.maze,
      col: c,
      row: r,
      current: this.dir,
      allowDoor: false,
      noUp,
      target,
      frightened,
      rng: w.rng,
    });
    if (d === null) return false;
    if (d !== this.dir && this.id === 'chasy' && this.chasyState === 'chasing') {
      this.chasyTurnSlow = 1;
      this.squash = 0.48;
    }
    this.dir = d;
    return true;
  }
}
