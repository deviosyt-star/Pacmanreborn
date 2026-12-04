import { ModeController } from '../ai/GhostAI';
import { AiConfig, chaseTarget, DEFAULT_AI } from '../ai/GhostBehaviors';
import {
  BASE_SPEED,
  COLLISION_RADIUS,
  COMBO_DISPLAY_TIME,
  DEATH_TIME,
  DOT_PAUSE,
  EATEN_SPEED,
  EXTRA_LIFE_SCORE,
  FRUIT_DOT_THRESHOLDS,
  FRUIT_LIFETIME,
  GHOST_FREEZE_TIME,
  HOUSE_SPEED,
  LEVEL_CLEAR_TIME,
  PELLET_PAUSE,
  READY_TIME,
  SCORE_DOT,
  SCORE_PELLET,
} from '../config/constants';
import { DIFFICULTIES, DifficultyConfig, LevelParams, levelParams } from '../config/difficulty';
import { ActiveFruit, fruitForLevel } from '../entities/Collectible';
import { Ghost, GhostWorld } from '../entities/Ghost';
import { Player } from '../entities/Player';
import { CLASSIC_GHOST_IDS, CLASSIC_MAP, MapDef, SpawnPoint, TileCoord } from '../maps/MapData';
import { CUBE_SIZE, cubeFaceOf } from '../maps/CubeNet';
import { DOT_INFECTED, DOT_NONE, DOT_PELLET, Maze } from '../maps/Maze';
import { createRules, ModeRules } from '../modes/ModeRules';
import { Direction, DIRS, DOWN, DX, DY, LEFT, RIGHT, UP } from './Direction';
import { Emitter } from './Events';
import {
  GameEvents,
  GameOptions,
  GamePhase,
  InputSource,
  LevelResult,
  newRunStats,
  Popup,
  RunStats,
} from './GameState';
import { Rng } from './Rng';

const NO_INPUT: InputSource = { getDesired: () => null };

const BONUS_COLORS: Record<string, string> = {
  time: '#7dff6b',
  penalty: '#ff5a5a',
  cure: '#7dff6b',
  infect: '#7dff6b',
  sick: '#b6ff3b',
  hit: '#ffe94a',
  defeat: '#ff6bf5',
  telegraph: '#ff5a5a',
  blink: '#35e8ff',
  respawn: '#9be8ff',
  tick: '#ffffff',
  info: '#ffe94a',
  wispOrange: '#ff9e38',
  wispBlue: '#5ce8ff',
  wispBank: '#ffd966',
  boom: '#ff7b3b',
};

export interface LinkyLine {
  id: number;
  owner: Ghost | null;
  active: boolean;
  pts: { x: number; y: number }[];
  timer: number;
  duration: number;
}

export class Game implements GhostWorld {
  map: MapDef;
  maze: Maze;
  readonly rules: ModeRules;
  readonly player: Player;
  readonly ghosts: Ghost[];
  readonly events = new Emitter<GameEvents>();
  readonly rng: Rng;
  readonly houseSpeed = BASE_SPEED * HOUSE_SPEED;
  readonly difficulty: DifficultyConfig;
  stats: RunStats = newRunStats();

  level: number;
  score = 0;
  lives: number;
  phase: GamePhase = 'ready';
  phaseTimer = READY_TIME;
  phaseDuration = READY_TIME;

  params: LevelParams;
  mode: ModeController;
  frightTimer = 0;
  frightDuration = 0;
  frightChain = 0;
  comboChain = 0;
  comboTimer = 0;
  fruit: ActiveFruit | null = null;
  popups: Popup[] = [];
  eatenGhost: Ghost | null = null;
  simTime = 0;
  linkyLines: LinkyLine[] = [];
  pacLinkyMeter = 0;

  private nextLinkyLineId = 1;
  private dotsEatenLevel = 0;
  private levelPellets = 0;
  private levelGhosts = 0;
  private levelDeaths = 0;
  private levelTime = 0;
  private fruitSpawned = 0;
  private releaseCounter = 0;
  private idleTimer = 0;
  private elroySuspended = false;
  private extraLifeGiven = false;
  private lastElroyLevel: 0 | 1 | 2 = 0;

  private readonly input: InputSource;
  private readonly ai: AiConfig;
  private readonly ghostsEnabled: boolean;
  private readonly seed: number;
  private pendingClear = false;

  constructor(opts: GameOptions = {}) {
    this.rules = createRules(opts.mode ?? 'classic');
    this.seed = (opts.seed ?? 1) >>> 0;
    this.level = opts.level ?? 1;
    this.map = this.rules.mapFor(this.level, this.seed) ?? opts.map ?? CLASSIC_MAP;
    this.maze = new Maze(this.map);
    this.difficulty = DIFFICULTIES[opts.difficulty ?? 'normal'];
    this.lives = opts.startLives ?? this.rules.startLives(this.difficulty.startLives);
    this.rng = new Rng(opts.seed ?? 1);
    this.input = opts.input ?? NO_INPUT;
    this.ai = { ...DEFAULT_AI, ...opts.ai };
    this.ghostsEnabled = opts.ghostsEnabled ?? true;
    const initReady = Math.max(0.5, opts.readyDuration ?? READY_TIME);
    this.phaseTimer = initReady;
    this.phaseDuration = initReady;

    this.player = new Player(this.map.pacStart);
    const lineup =
      this.rules.id === 'bossRush'
        ? [...CLASSIC_GHOST_IDS]
        : opts.ghostLineup && opts.ghostLineup.length > 0
          ? opts.ghostLineup.slice(0, 6)
          : [...CLASSIC_GHOST_IDS];
    this.ghosts = lineup.map((id, i) => {
      if (i === 0) {
        return new Ghost(id, this.map.ghostStarts.blinky, true);
      }
      const xOffsets = this.map.isCube ? [0, -0.85, 0.85, -0.45, 0.45] : [0, -1.5, 1.5, -2.2, 2.2];
      const xOff = xOffsets[Math.min(i - 1, xOffsets.length - 1)];
      const spawn: SpawnPoint = {
        x: this.map.house.center.x + xOff,
        y: this.map.house.center.y,
        dir: i % 2 === 1 ? UP : DOWN,
      };
      return new Ghost(id, spawn, false);
    });
    this.params = this.rules.adjustParams(levelParams(this.level, this.difficulty), this.level, this.difficulty);
    this.mode = new ModeController(this.params.modeSchedule);
    this.rules.onLevelStart(this);
    this.rules.onRoundReset(this);
  }

  get dotsRemaining(): number {
    return this.maze.remaining;
  }

  get frightActive(): boolean {
    return this.frightTimer > 0;
  }

  get phaseProgress(): number {
    return this.phaseDuration > 0 ? 1 - Math.max(0, this.phaseTimer) / this.phaseDuration : 1;
  }

  get elroyLevel(): 0 | 1 | 2 {
    if (this.elroySuspended) return 0;
    const n = this.maze.remaining;
    if (n <= this.params.elroy2Dots) return 2;
    if (n <= this.params.elroy1Dots) return 1;
    return 0;
  }

  speedFor(g: Ghost): number {
    const s = this.baseSpeedFor(g);
    return g.state === 'eaten' ? s : s * this.rules.ghostSpeedMul(this, g);
  }

  private baseSpeedFor(g: Ghost): number {
    const p = this.params;
    if (g.state === 'eaten') return BASE_SPEED * EATEN_SPEED;
    if (this.maze.isTunnelSlow(g.col, g.row)) return BASE_SPEED * p.ghostTunnelSpeed;
    if (g.frightened) return BASE_SPEED * p.ghostFrightSpeed;
    if (g.id === 'blinky') {
      const e = this.elroyLevel;
      if (e === 2) return BASE_SPEED * p.elroy2Speed;
      if (e === 1) return BASE_SPEED * p.elroy1Speed;
    }
    if (g.id === 'chasy' && g.chasyState === 'chasing') {
      const sprint = Math.max(p.pacSpeed * 1.48, p.ghostSpeed * 1.56);
      const turnFloor = p.pacSpeed * 0.56;
      const recovery = Math.pow(1 - Math.max(0, Math.min(1, g.chasyTurnSlow)), 1.35);
      return BASE_SPEED * (turnFloor + (sprint - turnFloor) * recovery);
    }
    if (g.id === 'linky') {
      return BASE_SPEED * p.ghostSpeed * (g.linkyState === 'laying' ? 0.68 : 0.74);
    }
    if (g.id === 'boom') {
      return BASE_SPEED * p.ghostSpeed * (g.boomState === 'primed' ? 0.88 : 0.91);
    }
    return BASE_SPEED * p.ghostSpeed;
  }

  private cornerCoords(): [TileCoord, TileCoord, TileCoord, TileCoord] {
    if (this.maze.isCube) {
      const hi = CUBE_SIZE - 2;
      return [
        { col: 1 * CUBE_SIZE + 1, row: 1 },
        { col: 3 * CUBE_SIZE + hi, row: 1 },
        { col: 2 * CUBE_SIZE + hi, row: hi },
        { col: 5 * CUBE_SIZE + 1, row: hi },
      ];
    }
    const w = this.maze.width;
    const h = this.maze.height;
    return [
      { col: 1, row: 1 },
      { col: w - 2, row: 1 },
      { col: w - 2, row: h - 2 },
      { col: 1, row: h - 2 },
    ];
  }

  pacTile(): TileCoord {
    return { col: this.player.col, row: this.player.row };
  }

  slinkyDestination(g: Ghost): TileCoord | null {
    const m = this.maze;
    const px = this.player.col;
    const py = this.player.row;
    const fx = DX[this.player.facing];
    const fy = DY[this.player.facing];
    let aimCol = px + fx * 3.5;
    let aimRow = py + fy * 3.5;
    if (m.isCube) {
      let ac = px;
      let ar = py;
      let ad = this.player.facing;
      for (let i = 0; i < 4; i++) {
        const s = m.stepTile(ac, ar, ad);
        ac = s.col;
        ar = s.row;
        ad = s.dir;
      }
      aimCol = ac + 0.5;
      aimRow = ar + 0.5;
    }

    let best: TileCoord | null = null;
    let bestScore = Infinity;

    const hc = this.map.house.center;
    const pil = this.map.pillar;
    const evalTile = (c: number, r: number, requireMinDist: number) => {
      if (!m.isPassable(c, r, false)) return;
      if (m.isCube) {
        const lc = c % CUBE_SIZE;
        if (lc === 0 || lc === CUBE_SIZE - 1 || r === 0 || r === m.height - 1) return;
      }
      if (!m.isCube || cubeFaceOf(c) === cubeFaceOf(hc.x)) {
        if (Math.abs(c + 0.5 - hc.x) <= (m.isCube ? 2.6 : 3.8) && Math.abs(r + 0.5 - hc.y) <= (m.isCube ? 2.2 : 2.6)) {
          return;
        }
      }
      if (pil && c >= pil.col && c < pil.col + pil.width && r >= pil.row && r < pil.row + pil.height) return;
      let exits = 0;
      for (const d of DIRS) {
        if (m.isPassableDir(c, r, d, false)) exits++;
      }
      if (exits < 3) return;
      const dPac = Math.sqrt(m.distSq(c + 0.5, r + 0.5, px + 0.5, py + 0.5));
      if (dPac < requireMinDist || m.distSq(c + 0.5, r + 0.5, g.col + 0.5, g.row + 0.5) < 4) return;
      const dAim = Math.sqrt(m.distSq(c + 0.5, r + 0.5, aimCol, aimRow));
      const aheadDot = !m.isCube || cubeFaceOf(c) === cubeFaceOf(px) ? (c - px) * fx + (r - py) * fy : 0;
      const penalty = m.isCube ? 0 : aheadDot > 0.2 ? 0 : 12;
      const score = dAim + penalty;
      if (score < bestScore) {
        bestScore = score;
        best = { col: c, row: r };
      }
    };

    for (let r = 1; r < m.height - 1; r++) {
      for (let c = 1; c < m.width - 1; c++) {
        evalTile(c, r, 2.8);
      }
    }
    if (!best) {
      for (let r = 1; r < m.height - 1; r++) {
        for (let c = 1; c < m.width - 1; c++) {
          evalTile(c, r, 1.5);
        }
      }
    }
    return best;
  }

  onSlinkyVanish(g: Ghost, target: TileCoord): void {
    this.events.emit('slinkyTelegraph', {
      fromX: g.x,
      fromY: g.y,
      toX: target.col + 0.5,
      toY: target.row + 0.5,
    });
  }

  onSlinkyAppear(g: Ghost): void {
    this.events.emit('slinkyAppear', { x: g.x, y: g.y });
  }

  chasySeesPlayer(g: Ghost): Direction | null {
    if (!g.present || g.state !== 'active' || g.frightened) return null;
    const pCol = this.player.col;
    const pRow = this.player.row;
    const gCol = g.col;
    const gRow = g.row;

    if (this.maze.isCube) {
      if (this.maze.distSq(this.player.x, this.player.y, g.x, g.y) <= 1.25 * 1.25) {
        let bestD: Direction | null = null;
        let bestDist = Infinity;
        for (const d of DIRS) {
          if (!this.maze.isPassableDir(gCol, gRow, d, false)) continue;
          const s = this.maze.stepTile(gCol, gRow, d);
          const ds = this.maze.distSq(s.col + 0.5, s.row + 0.5, this.player.x, this.player.y);
          if (ds < bestDist) {
            bestDist = ds;
            bestD = d;
          }
        }
        return bestD;
      }
      for (const d of DIRS) {
        let c = gCol;
        let r = gRow;
        let dir = d;
        for (let k = 1; k <= 12; k++) {
          if (!this.maze.isPassableDir(c, r, dir, false)) break;
          const s = this.maze.stepTile(c, r, dir);
          c = s.col;
          r = s.row;
          dir = s.dir;
          if (c === pCol && r === pRow) return d;
        }
      }
      return null;
    }

    if (Math.hypot(this.player.x - g.x, this.player.y - g.y) <= 1.25) {
      if (Math.abs(this.player.x - g.x) >= Math.abs(this.player.y - g.y)) {
        return this.player.x >= g.x ? RIGHT : LEFT;
      }
      return this.player.y >= g.y ? DOWN : UP;
    }

    if (gRow === pRow) {
      const dc = pCol - gCol;
      const dist = Math.abs(dc);
      if (dist > 0 && dist <= 16) {
        const step = dc > 0 ? 1 : -1;
        let clear = true;
        for (let k = 1; k < dist; k++) {
          if (!this.maze.isPassable(gCol + step * k, gRow, false)) {
            clear = false;
            break;
          }
        }
        if (clear) return dc > 0 ? RIGHT : LEFT;
      }
    }

    if (gCol === pCol) {
      const dr = pRow - gRow;
      const dist = Math.abs(dr);
      if (dist > 0 && dist <= 16) {
        const step = dr > 0 ? 1 : -1;
        let clear = true;
        for (let k = 1; k < dist; k++) {
          if (!this.maze.isPassable(gCol, gRow + step * k, false)) {
            clear = false;
            break;
          }
        }
        if (clear) return dr > 0 ? DOWN : UP;
      }
    }

    return null;
  }

  onChasySpot(g: Ghost): void {
    this.events.emit('chasySpot', { x: g.x, y: g.y });
  }

  onChasyStop(g: Ghost, escaped: boolean): void {
    if (escaped && this.phase === 'playing') {
      this.stats.chasyEscapes++;
    }
    this.events.emit('chasyEnd', { x: g.x, y: g.y, escaped });
  }

  distanceToPlayer(g: Ghost): number {
    return Math.sqrt(this.maze.distSq(this.player.x, this.player.y, g.x, g.y));
  }

  onLinkyPoint(g: Ghost, startNew: boolean): void {
    const activeLine = this.linkyLines.find((l) => l.active && l.owner === g);
    if (!activeLine || startNew) {
      if (activeLine) activeLine.active = false;
      this.linkyLines.push({
        id: this.nextLinkyLineId++,
        owner: g,
        active: true,
        pts: [{ x: g.x, y: g.y }],
        timer: 5.0,
        duration: 5.0,
      });
      this.events.emit('linkyLineStart', { x: g.x, y: g.y });
      return;
    }
    const last = activeLine.pts[activeLine.pts.length - 1];
    const dist = Math.hypot(g.x - last.x, g.y - last.y);
    const crossedFace = this.maze.isCube && cubeFaceOf(g.x) !== cubeFaceOf(last.x);
    if (crossedFace || dist > 2.4) {
      // Split cleanly across tunnel wraps and cube face seams
      activeLine.active = false;
      this.linkyLines.push({
        id: this.nextLinkyLineId++,
        owner: g,
        active: true,
        pts: [{ x: g.x, y: g.y }],
        timer: 5.0,
        duration: 5.0,
      });
      return;
    }
    if (dist >= 0.16) {
      activeLine.pts.push({ x: g.x, y: g.y });
    }
  }

  onLinkyStop(g: Ghost): void {
    for (const l of this.linkyLines) {
      if (l.active && l.owner === g) {
        const last = l.pts[l.pts.length - 1];
        const sameFace = !this.maze.isCube || !last || cubeFaceOf(g.x) === cubeFaceOf(last.x);
        if (
          !last ||
          (sameFace && Math.hypot(g.x - last.x, g.y - last.y) >= 0.04 && Math.hypot(g.x - last.x, g.y - last.y) <= 2.4)
        ) {
          l.pts.push({ x: g.x, y: g.y });
        }
        l.active = false;
        l.owner = null;
      }
    }
  }

  onBoomTick(g: Ghost, progress: number): void {
    const dist = Math.sqrt(this.maze.distSq(this.player.x, this.player.y, g.x, g.y));
    const gain = Math.max(0.05, Math.min(1, 1.12 - dist / 14.5));
    this.events.emit('boomTick', { x: g.x, y: g.y, progress, gain });
  }

  onBoomExplode(g: Ghost): void {
    const blastRadius = 2.45;
    const walls = this.maze.destroyWallsInRadius(g.x, g.y, blastRadius);
    this.stats.boomExplosions++;
    this.stats.boomWallsBroken += walls.length;
    const dist = Math.sqrt(this.maze.distSq(this.player.x, this.player.y, g.x, g.y));
    this.events.emit('boomExplode', { x: g.x, y: g.y, walls });
    if (dist <= blastRadius && this.phase === 'playing') {
      this.kill();
    } else if (this.phase === 'playing') {
      this.stats.boomSurvived++;
      this.addScore(150);
      this.bonus('boom', '+150', g.x, g.y);
    }
  }

  targetFor(g: Ghost): TileCoord {
    if (g.id === 'linky' || g.id === 'boom') {
      return { col: this.player.col, row: this.player.row };
    }
    if (g.id === 'slinky') {
      return this.cornerCoords()[g.slinkyCornerIdx % 4];
    }
    if (g.id === 'sparky') {
      if (g.sparkyCooldown <= 0) {
        const pellets = this.maze.tilesWith(DOT_PELLET);
        if (pellets.length > 0) {
          let best = pellets[0];
          let bestScore = Infinity;
          for (const p of pellets) {
            const dSelf = Math.sqrt(this.maze.distSq(p.col + 0.5, p.row + 0.5, g.col + 0.5, g.row + 0.5));
            const dPac = Math.sqrt(
              this.maze.distSq(p.col + 0.5, p.row + 0.5, this.player.col + 0.5, this.player.row + 0.5),
            );
            const score = dSelf * 0.72 + dPac * 0.28;
            if (score < bestScore) {
              bestScore = score;
              best = p;
            }
          }
          return best;
        }
      }
      const corners = this.cornerCoords();
      const corner = corners[g.sparkyCornerIdx % 4];
      if (this.maze.distSq(corner.col + 0.5, corner.row + 0.5, g.col + 0.5, g.row + 0.5) <= 9) {
        g.sparkyCornerIdx = (g.sparkyCornerIdx + 1) % 4;
      }
      return corners[g.sparkyCornerIdx % 4];
    }
    if (g.id === 'chasy') {
      if (g.chasyState === 'chasing') {
        return { col: this.player.col, row: this.player.row };
      }
      const candidates = this.ghosts.filter(
        (other) =>
          other !== g &&
          other.present &&
          (other.state === 'active' || other.state === 'leaving') &&
          !(other.id === 'slinky' && other.slinkyState === 'hidden'),
      );
      if (candidates.length > 0) {
        let targetGhost = g.chasyTargetGhostId
          ? candidates.find((c) => c.id === g.chasyTargetGhostId)
          : undefined;
        if (!targetGhost || this.maze.distSq(targetGhost.x, targetGhost.y, g.x, g.y) <= 1.6 * 1.6) {
          let pool = candidates;
          if (targetGhost && candidates.length > 1) {
            pool = candidates.filter((c) => c.id !== targetGhost!.id);
          }
          let best = pool[0];
          let bestDist = Infinity;
          for (const c of pool) {
            const d = this.maze.distSq(c.x, c.y, g.x, g.y);
            if (d < bestDist) {
              bestDist = d;
              best = c;
            }
          }
          targetGhost = best;
          g.chasyTargetGhostId = best.id;
        }
        return { col: targetGhost.col, row: targetGhost.row };
      }
      const anyOther = this.ghosts.find((other) => other !== g && other.present);
      return anyOther ? { col: anyOther.col, row: anyOther.row } : this.map.scatterTargets.chasy;
    }

    const scatter = this.map.scatterTargets[g.id];
    const elroyChase = g.id === 'blinky' && this.elroyLevel > 0;
    if (this.mode.mode === 'scatter' && !elroyChase) return scatter;
    const blinky = this.ghosts.find((gh) => gh.id === 'blinky') ?? this.ghosts[0];
    return chaseTarget(g.id, {
      pac: { col: this.player.col, row: this.player.row },
      pacFacing: this.player.facing,
      blinky: { col: blinky.col, row: blinky.row },
      self: { col: g.col, row: g.row },
      scatter,
      cfg: this.ai,
      maze: this.maze,
    });
  }

  startNextLevel(readyDuration?: number): void {
    this.level++;
    this.startLevel(readyDuration);
  }

  startLevel(readyDuration?: number): void {
    const nextMap = this.rules.mapFor(this.level, this.seed);
    if (nextMap && nextMap !== this.map) {
      this.map = nextMap;
      this.maze = new Maze(nextMap);
    }
    this.params = this.rules.adjustParams(levelParams(this.level, this.difficulty), this.level, this.difficulty);
    this.mode = new ModeController(this.params.modeSchedule);
    this.maze.reset();
    this.pendingClear = false;
    this.dotsEatenLevel = 0;
    this.levelPellets = 0;
    this.levelGhosts = 0;
    this.levelDeaths = 0;
    this.levelTime = 0;
    this.fruitSpawned = 0;
    this.rules.onLevelStart(this);
    this.resetRound();
    this.elroySuspended = false;
    this.setPhase('ready', Math.max(0.5, readyDuration ?? READY_TIME));
    this.events.emit('levelStart', { level: this.level, refill: false });
  }

  syncReadyDuration(duration: number): void {
    if (this.phase !== 'ready') return;
    const d = Math.max(0.5, duration);
    const elapsed = Math.max(0, this.phaseDuration - this.phaseTimer);
    this.phaseDuration = d;
    this.phaseTimer = Math.max(0.05, d - elapsed);
  }

  resetRound(): void {
    this.maze.restoreWalls();
    this.player.reset();
    for (const g of this.ghosts) g.reset();
    this.mode.reset();
    this.frightTimer = 0;
    this.frightDuration = 0;
    this.frightChain = 0;
    this.comboChain = 0;
    this.comboTimer = 0;
    this.fruit = null;
    this.popups = [];
    this.eatenGhost = null;
    this.linkyLines = [];
    this.pacLinkyMeter = 0;
    this.releaseCounter = 0;
    this.idleTimer = 0;
    this.elroySuspended = true;
    this.lastElroyLevel = 0;
    this.rules.onRoundReset(this);
  }

  private setPhase(phase: GamePhase, duration = 0): void {
    const previous = this.phase;
    this.phase = phase;
    this.phaseTimer = duration;
    this.phaseDuration = duration;
    this.events.emit('phase', { phase, previous });
  }

  update(dt: number): void {
    this.simTime += dt;
    this.player.savePrev();
    for (const g of this.ghosts) {
      g.savePrev();
      g.updateEmote(dt);
    }
    this.updatePopups(dt);

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.comboChain = 0;
    }

    switch (this.phase) {
      case 'ready':
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) this.setPhase('playing');
        break;
      case 'playing':
        this.tick(dt);
        break;
      case 'ghostEaten':
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          this.eatenGhost = null;
          if (this.pendingClear) {
            this.pendingClear = false;
            this.stats.levelsCleared++;
            this.setPhase('levelClear', LEVEL_CLEAR_TIME);
          } else {
            this.setPhase('playing');
          }
        }
        break;
      case 'dying':
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) this.afterDeath();
        break;
      case 'levelClear':
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          this.setPhase('levelComplete');
          this.events.emit('levelComplete', this.makeLevelResult());
        }
        break;
      default:
        break;
    }
  }

  private tick(dt: number): void {
    const p = this.params;
    this.levelTime += dt;
    this.stats.playTime += dt;
    this.player.desired = this.input.getDesired();

    if (this.frightTimer > 0) {
      this.frightTimer -= dt;
      if (this.frightTimer <= 0) this.endFright();
    } else if (this.mode.update(dt)) {
      for (const g of this.ghosts) {
        if (g.state === 'active' && !g.frightened) g.reverse();
      }
    }

    this.idleTimer += dt;
    this.checkRelease();
    this.rules.update(this, dt);
    if (this.phase !== 'playing') return;

    const speed = BASE_SPEED * (this.frightActive ? p.pacFrightSpeed : p.pacSpeed) * this.rules.pacSpeedMul(this);
    this.player.update(dt, speed, this.maze);

    if (this.player.turnedThisTick) {
      this.events.emit('turn', { x: this.player.x, y: this.player.y, dir: this.player.dir });
    }
    if (this.player.wrappedThisTick) {
      this.events.emit('tunnelWarp', { x: this.player.x, y: this.player.y, isPlayer: true });
    }

    const kind = this.maze.eat(this.player.col, this.player.row);
    if (kind !== DOT_NONE) {
      this.onCollect(kind, this.player.col, this.player.row);
      if (this.maze.remaining === 0) {
        const act = this.rules.onMazeCleared(this);
        if (act === 'complete') {
          this.stats.levelsCleared++;
          this.setPhase('levelClear', LEVEL_CLEAR_TIME);
          return;
        }
        if (act === 'refill') this.refillMaze();
      }
    }

    const thawed = this.maze.updateFrozenPellets(dt);
    for (const t of thawed) this.events.emit('pelletThaw', t);
    if (this.maze.remaining > 0 && this.maze.remaining === this.maze.frozenPellets.length) {
      const forced = this.maze.updateFrozenPellets(0, true);
      for (const t of forced) this.events.emit('pelletThaw', t);
    }

    if (this.ghostsEnabled) {
      for (const g of this.ghosts) {
        g.update(dt, this);
        if (g.wrappedThisTick) {
          this.events.emit('tunnelWarp', { x: g.x, y: g.y, isPlayer: false, id: g.id });
        }
        if (
          g.id === 'sparky' &&
          g.present &&
          g.state === 'active' &&
          !g.frightened &&
          this.maze.dotAt(g.col, g.row) === DOT_PELLET
        ) {
          if (this.maze.freezePellet(g.col, g.row, 11.5)) {
            g.sparkyCooldown = 2.0;
            g.sparkyCornerIdx = (g.sparkyCornerIdx + 1) % 4;
            g.triggerEmote('star', 1.15, true);
            this.stats.pelletsFrozen++;
            this.events.emit('pelletFreeze', { col: g.col, row: g.row });
          }
        }
      }
      if (this.elroySuspended && this.clydeOut()) this.elroySuspended = false;
      if (this.updateLinkyHazards(dt)) return;
      if (this.phase !== 'playing') return;
      if (this.checkGhostCollisions()) return;
      this.updateGhostEmotes();
    } else if (this.linkyLines.length > 0 || this.pacLinkyMeter > 0) {
      if (this.updateLinkyHazards(dt)) return;
    }
    this.updateFruit(dt);
  }

  private updateLinkyHazards(dt: number): boolean {
    for (let i = this.linkyLines.length - 1; i >= 0; i--) {
      const l = this.linkyLines[i];
      if (!l.active) {
        l.timer -= dt;
        if (l.timer <= 0) this.linkyLines.splice(i, 1);
      }
    }

    const px = this.player.x;
    const py = this.player.y;
    const hitRadius = 0.54;
    let inLine = false;

    outer: for (const l of this.linkyLines) {
      const pts = l.pts;
      if (pts.length === 0) continue;
      if (pts.length === 1) {
        if (this.maze.distSq(px, py, pts[0].x, pts[0].y) <= hitRadius * hitRadius) {
          inLine = true;
          break;
        }
        continue;
      }
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i].x;
        const ay = pts[i].y;
        const bx = pts[i + 1].x;
        const by = pts[i + 1].y;
        if (this.maze.isCube && cubeFaceOf(ax) !== cubeFaceOf(px)) continue;
        const dx = bx - ax;
        const dy = by - ay;
        const lenSq = dx * dx + dy * dy;
        if (lenSq > 9.0) continue; // Ignore accidental wrap spans
        let t = 0;
        if (lenSq > 1e-6) {
          t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
        }
        const cx = ax + dx * t;
        const cy = ay + dy * t;
        if ((px - cx) * (px - cx) + (py - cy) * (py - cy) <= hitRadius * hitRadius) {
          inLine = true;
          break outer;
        }
      }
    }

    if (inLine) {
      this.pacLinkyMeter = Math.min(1, this.pacLinkyMeter + dt / 1.35);
      if (this.pacLinkyMeter >= 1) {
        this.pacLinkyMeter = 0;
        this.kill();
        return true;
      }
    } else {
      this.pacLinkyMeter = Math.max(0, this.pacLinkyMeter - dt * 0.9);
    }
    return false;
  }

  private wrapDist(ax: number, ay: number, bx: number, by: number): number {
    return Math.sqrt(this.maze.distSq(ax, ay, bx, by));
  }

  private updateGhostEmotes(): void {
    const px = this.player.x;
    const py = this.player.y;
    const elroyNow = this.elroyLevel;
    if (elroyNow > this.lastElroyLevel) {
      const blinky = this.ghosts.find((gh) => gh.id === 'blinky');
      if (blinky && blinky.present && blinky.state === 'active' && !blinky.frightened) {
        blinky.triggerEmote('alert', 1.2, true);
      }
    }
    this.lastElroyLevel = elroyNow;

    for (const g of this.ghosts) {
      if (
        !g.present ||
        g.state !== 'active' ||
        (g.id === 'slinky' && g.slinkyState !== 'roaming')
      ) {
        g.nearPacFlag = false;
        continue;
      }
      const d = this.wrapDist(px, py, g.x, g.y);
      const nearR = 1.48 * Math.max(1, g.scale);
      const farR = 2.02 * Math.max(1, g.scale);
      if (d <= nearR) {
        g.nearPacFlag = true;
      } else if (g.nearPacFlag && d >= farR) {
        g.nearPacFlag = false;
        if (g.nearMissCd <= 0) {
          g.nearMissCd = 4.2;
          g.triggerEmote(g.frightened ? 'sweat' : 'shock', 1.2, true);
        }
      }
    }

    for (let i = 0; i < this.ghosts.length; i++) {
      const a = this.ghosts[i];
      if (!a.present || a.state !== 'active' || a.frightened || a.allyEmoteCd > 0) continue;
      for (let j = i + 1; j < this.ghosts.length; j++) {
        const b = this.ghosts[j];
        if (!b.present || b.state !== 'active' || b.frightened || b.allyEmoteCd > 0) continue;
        const isChasyPair =
          (a.id === 'chasy' && a.chasyState === 'roaming') || (b.id === 'chasy' && b.chasyState === 'roaming');
        const dist = this.wrapDist(a.x, a.y, b.x, b.y);
        if (dist <= (isChasyPair ? 1.55 : 0.95)) {
          if (isChasyPair) {
            a.allyEmoteCd = 7.5;
            b.allyEmoteCd = 7.5;
            const chasy = a.id === 'chasy' ? a : b;
            chasy.triggerEmote('heart', 1.2, false);
          } else if (this.wrapDist(px, py, a.x, a.y) > 4.2) {
            a.allyEmoteCd = 14;
            b.allyEmoteCd = 14;
            a.triggerEmote('heart', 1.15, false);
          }
          break;
        }
      }
    }
  }

  private clydeOut(): boolean {
    const last = this.ghosts[this.ghosts.length - 1];
    return !last || (last.state !== 'inHouse' && last.state !== 'leaving');
  }

  private checkRelease(): void {
    if (!this.ghostsEnabled) return;
    for (let i = 1; i < this.ghosts.length; i++) {
      const g = this.ghosts[i];
      if (!g.present || g.state !== 'inHouse') continue;
      const threshold =
        i - 1 < this.params.releaseDots.length
          ? this.params.releaseDots[i - 1]
          : this.level >= 3
            ? 0
            : this.params.releaseDots[this.params.releaseDots.length - 1] + (i - 3) * 14;
      if (this.releaseCounter >= threshold || this.idleTimer >= this.params.releaseIdle) {
        g.release(this);
        this.releaseCounter = 0;
        this.idleTimer = 0;
        this.events.emit('ghostRelease', { id: g.id, x: g.x, y: g.y });
      }
      return;
    }
  }

  private onCollect(kind: number, col: number, row: number): void {
    const pellet = kind === DOT_PELLET;
    this.dotsEatenLevel++;
    this.releaseCounter++;
    this.idleTimer = 0;
    if (kind === DOT_INFECTED) {
      this.stats.dots++;
      this.player.eatPause = DOT_PAUSE;
    } else if (pellet) {
      this.stats.pellets++;
      this.levelPellets++;
      this.addScore(SCORE_PELLET);
      this.player.eatPause = PELLET_PAUSE;
      this.startFright();
      this.events.emit('pellet', { col, row });
    } else {
      this.stats.dots++;
      this.addScore(SCORE_DOT);
      this.player.eatPause = DOT_PAUSE;
      this.events.emit('dot', { col, row });
    }

    this.rules.onCollect(this, kind, col, row);

    const idx = FRUIT_DOT_THRESHOLDS.indexOf(this.dotsEatenLevel as 70 | 170);
    if (idx >= 0 && this.fruitSpawned === idx && !this.fruit) {
      this.fruitSpawned++;
      const fruitKind = fruitForLevel(this.level);
      this.fruit = { ...fruitKind, x: this.map.fruitSpawn.x, y: this.map.fruitSpawn.y, timer: FRUIT_LIFETIME };
    }
  }

  private startFright(): void {
    this.frightenFor(this.params.frightTime);
  }

  frightenFor(t: number): void {
    if (t <= 0) {
      if (!this.frightActive) {
        this.frightTimer = 0;
        this.frightDuration = 0;
      }
      return;
    }
    this.frightChain = 0;
    this.frightTimer = Math.max(this.frightTimer, t);
    this.frightDuration = Math.max(this.frightDuration, t);
    for (const g of this.ghosts) {
      if (g.state === 'eaten' || g.state === 'entering') continue;
      if (!g.present) continue;
      const was = g.frightened;
      g.frightened = true;
      g.nearPacFlag = false;
      if (g.state === 'active' || g.state === 'leaving') {
        g.triggerEmote('shock', 1.25, true);
      }
      if (g.state === 'active' && !was) g.reverse();
    }
    this.events.emit('frightStart', { duration: this.frightTimer });
  }

  private endFright(): void {
    this.frightTimer = 0;
    for (const g of this.ghosts) {
      const wasFrightened = g.frightened;
      g.frightened = false;
      g.nearPacFlag = false;
      if (wasFrightened && g.present && g.state === 'active') {
        g.triggerEmote('star', 1.05, false);
      }
    }
    this.events.emit('frightEnd', {});
  }

  private checkGhostCollisions(): boolean {
    const px = this.player.x;
    const py = this.player.y;
    let ate = false;
    for (const g of this.ghosts) {
      if (!g.present || g.state !== 'active') continue;
      if (
        g.id === 'slinky' &&
        (g.slinkyState === 'vanishing' ||
          g.slinkyState === 'hidden' ||
          (g.slinkyState === 'appearing' && g.slinkyPhaseTimer > 0.12))
      ) {
        continue;
      }
      const colR = COLLISION_RADIUS * g.scale;
      if (this.maze.distSq(px, py, g.x, g.y) >= colR * colR) continue;
      if (g.frightened) {
        const points = this.rules.captureScore(this, g, 200 << Math.min(this.frightChain, 3));
        this.frightChain++;
        this.comboChain = this.frightChain;
        this.comboTimer = COMBO_DISPLAY_TIME;
        this.stats.ghostsEaten++;
        if (g.id === 'slinky') this.stats.slinkyEaten++;
        else if (g.id === 'sparky') this.stats.sparkyEaten++;
        else if (g.id === 'chasy') this.stats.chasyEaten++;
        else if (g.id === 'linky') {
          this.stats.linkyEaten++;
          if (g.linkyState === 'laying') this.onLinkyStop(g);
          g.linkyState = 'chasing';
        } else if (g.id === 'boom') {
          this.stats.boomEaten++;
          g.boomState = 'chasing';
          g.boomFuseTimer = 0;
          g.boomTickAccum = 0;
        }
        this.levelGhosts++;
        this.stats.maxChain = Math.max(this.stats.maxChain, this.frightChain);
        if (this.frightChain === 4) this.stats.fourGhostChains++;
        this.addScore(points);
        g.state = 'eaten';
        g.frightened = false;
        g.nearPacFlag = false;
        g.triggerEmote('dizzy', 1.35, true);
        g.chasyState = 'roaming';
        g.chasyChaseTimer = 0;
        g.chasyRestTimer = 0;
        g.chasyTurnSlow = 0;
        this.eatenGhost = g;
        this.popups.push({
          x: g.x,
          y: g.y,
          text: String(points),
          kind: 'ghost',
          chain: Math.min(this.frightChain, 4),
          age: 0,
          life: 1.2,
        });
        this.events.emit('ghostEaten', { id: g.id, points, chain: this.frightChain, x: g.x, y: g.y });
        this.rules.onGhostCaptured(this, g);
        ate = true;
      } else {
        this.kill();
        return true;
      }
    }
    if (ate) this.setPhase('ghostEaten', GHOST_FREEZE_TIME);
    return ate;
  }

  kill(): void {
    if (this.rules.usesLives) this.lives--;
    this.stats.deaths++;
    this.levelDeaths++;
    this.frightTimer = 0;
    this.eatenGhost = null;
    this.rules.onPlayerHit(this);
    this.events.emit('death', { lives: this.lives });
    this.setPhase('dying', DEATH_TIME);
  }

  private afterDeath(): void {
    if (this.lives <= 0 || this.rules.isOver(this)) {
      this.endRun();
      return;
    }
    this.resetRound();
    this.setPhase('ready', READY_TIME);
  }

  private updateFruit(dt: number): void {
    const f = this.fruit;
    if (!f) return;
    f.timer -= dt;
    if (this.maze.distSq(this.player.x, this.player.y, f.x, f.y) < 0.6 * 0.6) {
      this.addScore(f.points);
      this.stats.fruitEaten++;
      this.popups.push({ x: f.x, y: f.y, text: String(f.points), kind: 'fruit', chain: 0, age: 0, life: 1.5 });
      this.events.emit('fruit', { points: f.points, x: f.x, y: f.y });
      this.rules.onFruit(this);
      this.fruit = null;
    } else if (f.timer <= 0) {
      this.fruit = null;
    }
  }

  endRun(): void {
    if (this.phase === 'gameOver') return;
    this.frightTimer = 0;
    this.setPhase('gameOver');
    this.events.emit('gameOver', { score: this.score });
  }

  requestClear(): void {
    this.pendingClear = true;
  }

  cancelFright(): void {
    if (this.frightTimer > 0) this.endFright();
  }

  award(n: number): void {
    this.addScore(n);
  }

  bonus(kind: string, text: string, x: number, y: number, popup = true): void {
    if (popup && text) {
      this.popups.push({ x, y, text, kind: 'bonus', chain: 0, age: 0, life: 1.4, color: BONUS_COLORS[kind] });
    }
    this.events.emit('bonus', { kind, text, x, y });
  }

  private refillMaze(): void {
    this.stats.levelsCleared++;
    this.level++;
    this.maze.reset();
    this.linkyLines = [];
    this.pacLinkyMeter = 0;
    for (const g of this.ghosts) {
      if (g.id === 'boom' && !g.present && this.rules.id !== 'bossRush') {
        g.reset();
      }
    }
    this.params = this.rules.adjustParams(levelParams(this.level, this.difficulty), this.level, this.difficulty);
    this.dotsEatenLevel = 0;
    this.fruitSpawned = 0;
    this.fruit = null;
    this.rules.onMazeRefilled(this);
    this.events.emit('levelStart', { level: this.level, refill: true });
  }

  private addScore(n: number): void {
    const before = this.score;
    this.score += n;
    if (this.rules.extraLife && !this.extraLifeGiven && before < EXTRA_LIFE_SCORE && this.score >= EXTRA_LIFE_SCORE) {
      this.extraLifeGiven = true;
      this.lives++;
      this.events.emit('extraLife', { lives: this.lives });
    }
  }

  private updatePopups(dt: number): void {
    for (const p of this.popups) p.age += dt;
    if (this.popups.length > 0) this.popups = this.popups.filter((p) => p.age < p.life);
  }

  private makeLevelResult(): LevelResult {
    return {
      level: this.level,
      score: this.score,
      dots: this.dotsEatenLevel - this.levelPellets,
      pellets: this.levelPellets,
      ghostsEaten: this.levelGhosts,
      perfect: this.levelDeaths === 0,
      timeSeconds: this.levelTime,
    };
  }
}
