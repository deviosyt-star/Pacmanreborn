import { DifficultyConfig, LevelParams } from '../config/difficulty';
import { Ghost } from '../entities/Ghost';
import { DIRS, DX, DY } from '../game/Direction';
import { LevelResult, ModeId } from '../game/GameState';
import { BEACON_MAP, MapDef } from '../maps/MapData';
import { CUBE_MAP } from '../maps/CubeNet';
import { generateMap } from '../maps/Generator';
import { DOT_DOT, DOT_INFECTED, DOT_PELLET } from '../maps/Maze';
import type { Game } from '../game/Game';

export const MODE_IDS: readonly ModeId[] = [
  'classic',
  'nightmare',
  'survival',
  'timeAttack',
  'endless',
  'bossRush',
  'infection',
  'beacon',
  'cube',
];

export function isModeId(v: unknown): v is ModeId {
  return typeof v === 'string' && (MODE_IDS as readonly string[]).includes(v);
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export type ModeCategory = 'classic' | 'extraordinary';

export const MODE_CATEGORIES: readonly { id: ModeCategory; label: string; blurb: string }[] = [
  { id: 'classic', label: 'Classic', blurb: 'Core arcade & remix mazes' },
  { id: 'extraordinary', label: 'Extraordinary', blurb: 'Unique experimental modes' },
];

export interface ModeInfo {
  id: ModeId;
  category: ModeCategory;
  name: string;
  tagline: string;
  rules: string[];
  wall: string;
  wallGl: [number, number, number];
  levelLabel: string;
  unlockLevel?: number;
}

export interface HudExtra {
  label: string;
  value: string;
  warn?: boolean;
}

export type WispKind = 'orange' | 'blue';

export interface BeaconWisp {
  id: number;
  col: number;
  row: number;
  x: number;
  y: number;
  kind: WispKind;
  age: number;
}

export interface BeaconState {
  flame: number;
  slowTimer: number;
  carried: readonly WispKind[];
  wisps: readonly BeaconWisp[];
  capacity: number;
}

export function isModeUnlocked(id: ModeId, playerLevel: number): boolean {
  const req = MODES[id]?.unlockLevel ?? 1;
  return playerLevel >= req;
}

export class ModeRules {
  readonly info: ModeInfo;
  usesLives = true;
  extraLife = true;
  showDots = true;

  constructor(info: ModeInfo) {
    this.info = info;
  }

  get id(): ModeId {
    return this.info.id;
  }

  startLives(base: number): number {
    return base;
  }

  mapFor(_level: number, _seed: number): MapDef | null {
    return null;
  }

  adjustParams(p: LevelParams, _level: number, _d: DifficultyConfig): LevelParams {
    return p;
  }

  pacSpeedMul(_g: Game): number {
    return 1;
  }

  ghostSpeedMul(_g: Game, _ghost: Ghost): number {
    return 1;
  }

  onMazeCleared(_g: Game): 'complete' | 'refill' | 'ignore' {
    return 'complete';
  }

  onLevelStart(_g: Game): void {}
  onRoundReset(_g: Game): void {}
  onMazeRefilled(_g: Game): void {}
  update(_g: Game, _dt: number): void {}
  onCollect(_g: Game, _kind: number, _col: number, _row: number): void {}

  captureScore(_g: Game, _ghost: Ghost, base: number): number {
    return base;
  }

  onGhostCaptured(_g: Game, _ghost: Ghost): void {}
  onPlayerHit(_g: Game): void {}
  onFruit(_g: Game): void {}

  isOver(_g: Game): boolean {
    return false;
  }

  progress(g: Game): number {
    const total = g.maze.totalCollectibles;
    return total > 0 ? 1 - g.maze.remaining / total : 0;
  }

  readyText(_g: Game): string {
    return 'READY!';
  }

  endLabel(_g: Game): string {
    return 'GAME OVER';
  }

  hud(_g: Game): HudExtra | null {
    return null;
  }

  beaconState(): BeaconState | null {
    return null;
  }

  victory(_g: Game, r: LevelResult): { title: string; button: string } {
    return {
      title: `${this.info.levelLabel.toUpperCase()} ${r.level} CLEARED`,
      button: `NEXT ${this.info.levelLabel.toUpperCase()}`,
    };
  }

  gameOver(_g: Game): { title: string; extra: { label: string; value: string } | null } {
    return { title: 'GAME OVER', extra: null };
  }
}

class PelletRespawn {
  private readonly delay: number;
  private q: { col: number; row: number; t: number }[] = [];

  constructor(delay: number) {
    this.delay = delay;
  }

  add(col: number, row: number): void {
    this.q.push({ col, row, t: this.delay });
  }

  clear(): void {
    this.q = [];
  }

  update(g: Game, dt: number): void {
    for (let i = this.q.length - 1; i >= 0; i--) {
      const e = this.q[i];
      e.t -= dt;
      if (e.t > 0) continue;
      if (g.maze.restore(e.col, e.row, DOT_PELLET)) {
        g.bonus('respawn', '', e.col + 0.5, e.row + 0.5, false);
        this.q.splice(i, 1);
      } else {
        e.t = 1;
      }
    }
  }
}

const mk = (
  i: Omit<ModeInfo, 'wallGl' | 'category'> & {
    category?: ModeCategory;
    wallGl?: [number, number, number];
  },
): ModeInfo => {
  const n = parseInt(i.wall.slice(1), 16);
  const rgb: [number, number, number] = [
    ((n >> 16) & 255) / 255 * 0.65,
    ((n >> 8) & 255) / 255 * 0.65,
    (n & 255) / 255 * 0.65,
  ];
  return { ...i, category: i.category ?? 'classic', wallGl: i.wallGl ?? rgb };
};

const CLASSIC_INFO: ModeInfo = {
  id: 'classic',
  category: 'classic',
  name: 'Classic',
  tagline: 'The arcade original.',
  rules: [
    'Eat every dot to clear the maze, then go again, faster.',
    'Ghost behaviour and speeds follow the arcade tables.',
    'Fruit twice per level. Extra life at 10,000.',
  ],
  wall: '#2f6bff',
  wallGl: [0.12, 0.3, 1],
  levelLabel: 'Level',
};

class NightmareRules extends ModeRules {
  extraLife = false;
  startLives(base: number): number {
    return Math.max(1, base - 1);
  }
  adjustParams(p: LevelParams): LevelParams {
    const frightTime = Math.round(p.frightTime * 0.4 * 10) / 10;
    return {
      ...p,
      ghostSpeed: p.ghostSpeed * 1.12,
      ghostTunnelSpeed: p.ghostTunnelSpeed * 1.12,
      elroy1Speed: p.elroy1Speed * 1.12,
      elroy2Speed: p.elroy2Speed * 1.12,
      elroy1Dots: p.elroy1Dots * 2,
      elroy2Dots: p.elroy2Dots * 2,
      frightTime,
      frightFlashes: frightTime >= 2 ? 5 : frightTime >= 1 ? 3 : 0,
      modeSchedule: [1.5, Infinity],
      releaseDots: [0, 8, 16],
      releaseIdle: 1.5,
    };
  }
}

const SURVIVAL = {
  refillBonus: 500,
  pointsPerSecond: 5,
  rampEvery: 30,
  rampStep: 0.05,
  rampMax: 0.3,
  pelletDelay: 20,
};

class SurvivalRules extends ModeRules {
  extraLife = false;
  private secondAcc = 0;
  private pellets = new PelletRespawn(SURVIVAL.pelletDelay);

  startLives(): number {
    return 1;
  }

  ghostSpeedMul(g: Game): number {
    return 1 + Math.min(SURVIVAL.rampMax, Math.floor(g.stats.playTime / SURVIVAL.rampEvery) * SURVIVAL.rampStep);
  }

  onMazeCleared(): 'refill' {
    return 'refill';
  }

  onMazeRefilled(g: Game): void {
    this.pellets.clear();
    g.award(SURVIVAL.refillBonus);
    g.bonus('info', `MAZE CLEARED +${SURVIVAL.refillBonus}`, g.map.fruitSpawn.x, g.map.fruitSpawn.y - 2);
  }

  update(g: Game, dt: number): void {
    this.pellets.update(g, dt);
    this.secondAcc += dt;
    while (this.secondAcc >= 1) {
      this.secondAcc -= 1;
      g.award(SURVIVAL.pointsPerSecond);
    }
  }

  onCollect(_g: Game, kind: number, col: number, row: number): void {
    if (kind === DOT_PELLET) this.pellets.add(col, row);
  }

  progress(g: Game): number {
    return Math.min(1, g.stats.playTime / 180);
  }

  hud(g: Game): HudExtra {
    return { label: 'Survived', value: formatClock(Math.floor(g.stats.playTime)) };
  }

  gameOver(g: Game) {
    return { title: 'GAME OVER', extra: { label: 'Survived', value: formatClock(Math.floor(g.stats.playTime)) } };
  }
}

const TIME_ATTACK = { start: 120, ghost: 3, fruit: 5, clear: 15, death: 5 };

class TimeAttackRules extends ModeRules {
  usesLives = false;
  extraLife = false;
  private timeLeft = TIME_ATTACK.start;
  private lastWhole = Infinity;

  startLives(): number {
    return 1;
  }

  private add(g: Game, secs: number, x: number, y: number): void {
    this.timeLeft += secs;
    g.bonus(secs >= 0 ? 'time' : 'penalty', `${secs >= 0 ? '+' : ''}${secs}s`, x, y);
  }

  onMazeCleared(): 'refill' {
    return 'refill';
  }

  onMazeRefilled(g: Game): void {
    this.add(g, TIME_ATTACK.clear, g.map.fruitSpawn.x, g.map.fruitSpawn.y - 2);
  }

  onGhostCaptured(g: Game, ghost: Ghost): void {
    this.add(g, TIME_ATTACK.ghost, ghost.x, ghost.y - 1);
  }

  onFruit(g: Game): void {
    this.add(g, TIME_ATTACK.fruit, g.player.x, g.player.y - 1);
  }

  onPlayerHit(g: Game): void {
    this.timeLeft = Math.max(0, this.timeLeft - TIME_ATTACK.death);
    g.bonus('penalty', `-${TIME_ATTACK.death}s`, g.player.x, g.player.y - 1);
  }

  isOver(): boolean {
    return this.timeLeft <= 0;
  }

  update(g: Game, dt: number): void {
    this.timeLeft -= dt;
    const whole = Math.ceil(this.timeLeft);
    if (whole <= 10 && whole >= 1 && whole < this.lastWhole) g.bonus('tick', '', g.player.x, g.player.y, false);
    this.lastWhole = whole;
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      g.endRun();
    }
  }

  progress(): number {
    return 1 - Math.max(0, this.timeLeft) / TIME_ATTACK.start;
  }

  endLabel(): string {
    return 'TIME UP';
  }

  hud(): HudExtra {
    return { label: 'Time', value: formatClock(this.timeLeft), warn: this.timeLeft <= 15 };
  }

  gameOver(g: Game) {
    return { title: 'TIME UP', extra: { label: 'Mazes cleared', value: String(g.stats.levelsCleared) } };
  }
}

class EndlessRules extends ModeRules {
  mapFor(level: number, seed: number): MapDef {
    return generateMap(seed, level);
  }

  gameOver(g: Game) {
    return { title: 'GAME OVER', extra: { label: 'Mazes cleared', value: String(g.stats.levelsCleared) } };
  }
}

export const INFECTION = {
  chance: 0.05,
  perLevel: 0.006,
  maxChance: 0.12,
  overrun: 0.3,
  cureBonus: 5,
  sickTime: 2,
  sickSpeed: 0.7,
};

class InfectionRules extends ModeRules {
  private sick = 0;
  private lastTile = Array.from({ length: 6 }, () => -1);
  private totalInfected = 0;

  onLevelStart(): void {
    this.sick = 0;
    this.lastTile = Array.from({ length: 6 }, () => -1);
  }

  onRoundReset(): void {
    this.sick = 0;
    this.lastTile = Array.from({ length: 6 }, () => -1);
  }

  pacSpeedMul(): number {
    return this.sick > 0 ? INFECTION.sickSpeed : 1;
  }

  private limit(g: Game): number {
    return Math.ceil(g.maze.totalCollectibles * INFECTION.overrun);
  }

  update(g: Game, dt: number): void {
    if (this.sick > 0) this.sick -= dt;
    if (!g.frightActive) {
      const chance = Math.min(INFECTION.maxChance, INFECTION.chance + INFECTION.perLevel * (g.level - 1));
      g.ghosts.forEach((gh, i) => {
        if (!gh.present || gh.state !== 'active' || gh.frightened) return;
        const key = gh.row * g.maze.width + gh.col;
        if (key === this.lastTile[i]) return;
        this.lastTile[i] = key;
        if (g.maze.dotAt(gh.col, gh.row) === DOT_DOT && g.rng.next() < chance && g.maze.infect(gh.col, gh.row)) {
          this.totalInfected++;
          g.bonus('infect', '', gh.col + 0.5, gh.row + 0.5, false);
        }
      });
    }
    if (g.maze.infected >= this.limit(g)) {
      g.maze.cureAll();
      g.bonus('penalty', 'OVERRUN!', g.map.fruitSpawn.x, g.map.fruitSpawn.y - 2);
      g.kill();
    }
  }

  onCollect(g: Game, kind: number, col: number, row: number): void {
    if (kind === DOT_INFECTED) {
      this.sick = INFECTION.sickTime;
      g.bonus('sick', 'SICK', col + 0.5, row + 0.5);
    } else if (kind === DOT_PELLET) {
      const n = g.maze.cureAll();
      if (n > 0) {
        g.stats.cured += n;
        g.award(n * INFECTION.cureBonus);
        g.bonus('cure', `CURED +${n * INFECTION.cureBonus}`, g.player.x, g.player.y - 1.5);
      }
    }
  }

  hud(g: Game): HudExtra {
    const pct = Math.round((g.maze.infected / g.maze.totalCollectibles) * 100);
    return { label: 'Infected', value: `${pct}%`, warn: g.maze.infected >= this.limit(g) * 0.66 };
  }

  gameOver() {
    return { title: 'GAME OVER', extra: { label: 'Dots infected', value: String(this.totalInfected) } };
  }
}

const BOSSES = [
  { id: 'blinky' as const, name: 'BLINKY', hp: 3, speed: 0.8, ability: 'enrage' as const, every: 0, tele: 0, dur: 0, mult: 1, teleSpeed: 1 },
  { id: 'pinky' as const, name: 'PINKY', hp: 3, speed: 0.84, ability: 'dash' as const, every: 6, tele: 0.5, dur: 1.4, mult: 1.45, teleSpeed: 0.5 },
  { id: 'inky' as const, name: 'INKY', hp: 4, speed: 0.86, ability: 'blink' as const, every: 8, tele: 0.9, dur: 0, mult: 1, teleSpeed: 0 },
  { id: 'clyde' as const, name: 'CLYDE', hp: 4, speed: 0.88, ability: 'dash' as const, every: 8, tele: 0.9, dur: 1.3, mult: 1.7, teleSpeed: 0 },
];

const BOSS = { scale: 1.6, pelletDelay: 8, hitPoints: 1000, defeatPoints: 2500, maxExtraHp: 3 };

class BossRules extends ModeRules {
  showDots = false;
  private pellets = new PelletRespawn(BOSS.pelletDelay);
  private abPhase: 'idle' | 'tele' | 'active' = 'idle';
  private abTimer = 0;
  private abMult = 1;
  private defeated = 0;

  private stage(g: Game) {
    const i = g.level - 1;
    return { def: BOSSES[i % BOSSES.length], cycle: Math.floor(i / BOSSES.length) };
  }

  private boss(g: Game): Ghost {
    const id = this.stage(g).def.id;
    return g.ghosts.find((gh) => gh.id === id) ?? g.ghosts[0];
  }

  adjustParams(p: LevelParams, level: number, d: DifficultyConfig): LevelParams {
    const i = level - 1;
    const def = BOSSES[i % BOSSES.length];
    const cycle = Math.floor(i / BOSSES.length);
    return {
      ...p,
      pacSpeed: 0.9,
      pacFrightSpeed: 0.95,
      ghostSpeed: (def.speed + 0.03 * cycle) * d.ghostSpeedMul,
      elroy1Dots: -1,
      elroy2Dots: -1,
      frightTime: Math.max(3.5, 5 - 0.5 * cycle) * d.frightMul,
      frightFlashes: 5,
      modeSchedule: [4, 18, 4, Infinity],
      releaseDots: [0, 0, 0],
      releaseIdle: 0.5,
    };
  }

  onMazeCleared(): 'ignore' {
    return 'ignore';
  }

  onLevelStart(g: Game): void {
    g.maze.clearDots(true);
    this.pellets.clear();
    this.abPhase = 'idle';
    this.abMult = 1;
    const { def, cycle } = this.stage(g);
    this.abTimer = def.every;
    const boss = this.boss(g);
    boss.maxHp = def.hp + Math.min(BOSS.maxExtraHp, cycle);
    boss.hp = boss.maxHp;
  }

  onRoundReset(g: Game): void {
    const boss = this.boss(g);
    for (const gh of g.ghosts) {
      gh.present = gh === boss;
      gh.scale = gh === boss ? BOSS.scale : 1;
    }
    this.abPhase = 'idle';
    this.abMult = 1;
    this.abTimer = this.stage(g).def.every;
  }

  ghostSpeedMul(g: Game, ghost: Ghost): number {
    if (ghost !== this.boss(g) || ghost.frightened) return 1;
    const { def } = this.stage(g);
    if (def.ability === 'enrage') return 1 + 0.08 * (ghost.maxHp - ghost.hp);
    return this.abMult;
  }

  update(g: Game, dt: number): void {
    this.pellets.update(g, dt);
    const boss = this.boss(g);
    const { def } = this.stage(g);
    if (boss.state !== 'active' || boss.frightened) {
      this.abPhase = 'idle';
      this.abMult = 1;
      boss.scale = BOSS.scale;
      return;
    }
    if (def.ability === 'enrage') return;

    this.abTimer -= dt;
    if (this.abPhase === 'idle') {
      if (this.abTimer <= 0) {
        this.abPhase = 'tele';
        this.abTimer = def.tele;
        this.abMult = def.teleSpeed;
        g.bonus('telegraph', '!', boss.x, boss.y - 1.2);
      }
    } else if (this.abPhase === 'tele') {
      boss.scale = BOSS.scale * (1 + 0.1 * Math.sin(g.simTime * 40));
      if (this.abTimer <= 0) {
        boss.scale = BOSS.scale;
        if (def.ability === 'blink') {
          this.blink(g, boss);
          this.abPhase = 'idle';
          this.abTimer = def.every;
          this.abMult = 1;
        } else {
          this.abPhase = 'active';
          this.abTimer = def.dur;
          this.abMult = def.mult;
        }
      }
    } else if (this.abTimer <= 0) {
      this.abPhase = 'idle';
      this.abTimer = def.every;
      this.abMult = 1;
    }
  }

  private blink(g: Game, boss: Ghost): void {
    const m = g.maze;
    const px = g.player.x;
    const py = g.player.y;
    const spots: [number, number][] = [];
    for (let r = 0; r < m.height; r++) {
      for (let c = 0; c < m.width; c++) {
        if (!m.isPassable(c, r, false)) continue;
        if (r >= 12 && r <= 16 && c >= 10 && c <= 17) continue;
        if (Math.hypot(c + 0.5 - px, r + 0.5 - py) >= 9) spots.push([c, r]);
      }
    }
    if (spots.length === 0) return;
    const [c, r] = spots[g.rng.int(spots.length)];
    g.bonus('blink', '', boss.x, boss.y, false);
    const dir = DIRS.find((d) => m.isPassable(c + DX[d], r + DY[d], false)) ?? boss.dir;
    boss.teleport(c + 0.5, r + 0.5, dir);
    g.bonus('blink', '', c + 0.5, r + 0.5, false);
  }

  onCollect(_g: Game, kind: number, col: number, row: number): void {
    if (kind === DOT_PELLET) this.pellets.add(col, row);
  }

  captureScore(g: Game, ghost: Ghost): number {
    return ghost.hp <= 1
      ? BOSS.defeatPoints * (1 + Math.floor((g.level - 1) / BOSSES.length))
      : BOSS.hitPoints;
  }

  onGhostCaptured(g: Game, ghost: Ghost): void {
    ghost.hp = Math.max(0, ghost.hp - 1);
    g.comboChain = 0;
    g.cancelFright();
    if (ghost.hp === 0) {
      this.defeated++;
      g.stats.bosses++;
      g.bonus('defeat', `${this.stage(g).def.name} DEFEATED!`, ghost.x, ghost.y - 1.5);
      g.requestClear();
    } else {
      g.bonus('hit', `HIT! ${ghost.hp} LEFT`, ghost.x, ghost.y - 1.5);
    }
  }

  progress(g: Game): number {
    const b = this.boss(g);
    return b.maxHp > 0 ? 1 - b.hp / b.maxHp : 0;
  }

  readyText(g: Game): string {
    return `BOSS: ${this.stage(g).def.name}`;
  }

  hud(g: Game): HudExtra {
    const b = this.boss(g);
    return {
      label: `${this.stage(g).def.name} HP`,
      value: '●'.repeat(b.hp) + '○'.repeat(Math.max(0, b.maxHp - b.hp)),
    };
  }

  victory(g: Game) {
    const { def } = this.stage(g);
    const last = (g.level - 1) % BOSSES.length === BOSSES.length - 1;
    return {
      title: last ? 'RUSH CLEARED!' : `${def.name} DEFEATED`,
      button: last ? 'ANOTHER ROUND' : 'NEXT BOSS',
    };
  }

  gameOver() {
    return { title: 'GAME OVER', extra: { label: 'Bosses defeated', value: String(this.defeated) } };
  }
}

export const BEACON = {
  unlockLevel: 5,
  orangeRestore: 15,
  blueRestore: 40,
  blueChance: 0.18,
  blueSlowSec: 7.0,
  blueFrightSec: 3.5,
  maxActiveWisps: 4,
  carryCap: 4,
  spawnEvery: 2.5,
  baseDecayPerSec: 3.1,
  maxRampPerSec: 2.3,
  refillBonus: 400,
  pointsPerSecond: 4,
  orangePickupPts: 50,
  bluePickupPts: 150,
  orangeBankPts: 200,
  blueBankPts: 500,
};

class BeaconRules extends ModeRules {
  extraLife = false;
  private flame = 100;
  private slowTimer = 0;
  private wisps: BeaconWisp[] = [];
  private carried: WispKind[] = [];
  private nextWispId = 1;
  private spawnTimer = 1.6;
  private secondAcc = 0;
  private flameOut = false;

  mapFor(): MapDef {
    return BEACON_MAP;
  }

  onLevelStart(g: Game): void {
    this.flame = 100;
    this.slowTimer = 0;
    this.wisps = [];
    this.carried = [];
    this.spawnTimer = 1.8;
    this.secondAcc = 0;
    this.flameOut = false;
    this.spawnWisp(g, 'orange');
    this.spawnWisp(g);
  }

  onRoundReset(g: Game): void {
    if (this.wisps.length === 0) {
      this.spawnWisp(g, 'orange');
    }
  }

  onMazeCleared(): 'refill' {
    return 'refill';
  }

  onMazeRefilled(g: Game): void {
    g.award(BEACON.refillBonus);
    g.bonus('info', `WAVE CLEARED +${BEACON.refillBonus}`, g.map.fruitSpawn.x, g.map.fruitSpawn.y - 2);
  }

  private validWispTiles(g: Game, nearX?: number, nearY?: number, maxDist?: number): { col: number; row: number }[] {
    const m = g.maze;
    const p = g.map.pillar;
    const hc = g.map.house.center;
    const out: { col: number; row: number }[] = [];
    for (let r = 1; r < m.height - 1; r++) {
      for (let c = 1; c < m.width - 1; c++) {
        if (!m.isPassable(c, r, false)) continue;
        // Exclude inside/door of right-side ghost den
        if (Math.abs(c + 0.5 - hc.x) <= 3.6 && Math.abs(r + 0.5 - hc.y) <= 2.6) continue;
        // Exclude central stone pillar & immediate touching ring
        if (p && c >= p.col - 1 && c <= p.col + p.width && r >= p.row - 1 && r <= p.row + p.height) continue;
        const wx = c + 0.5;
        const wy = r + 0.5;
        if (this.wisps.some((w) => w.col === c && w.row === r)) continue;
        if (Math.hypot(wx - g.player.x, wy - g.player.y) < 2.2) continue;
        if (nearX !== undefined && nearY !== undefined && maxDist !== undefined) {
          if (Math.hypot(wx - nearX, wy - nearY) > maxDist) continue;
        }
        out.push({ col: c, row: r });
      }
    }
    return out;
  }

  private spawnWisp(g: Game, forcedKind?: WispKind): void {
    const spots = this.validWispTiles(g);
    if (spots.length === 0) return;
    const tile = spots[g.rng.int(spots.length)];
    const kind: WispKind = forcedKind ?? (g.rng.next() < BEACON.blueChance ? 'blue' : 'orange');
    const wisp: BeaconWisp = {
      id: this.nextWispId++,
      col: tile.col,
      row: tile.row,
      x: tile.col + 0.5,
      y: tile.row + 0.5,
      kind,
      age: 0,
    };
    this.wisps.push(wisp);
    g.events.emit('wispSpawn', { x: wisp.x, y: wisp.y, kind: wisp.kind });
  }

  update(g: Game, dt: number): void {
    if (this.slowTimer > 0) this.slowTimer = Math.max(0, this.slowTimer - dt);

    const diffMul = g.difficulty.id === 'easy' ? 0.82 : g.difficulty.id === 'hard' ? 1.2 : 1.0;
    const ramp = Math.min(BEACON.maxRampPerSec, g.stats.playTime * 0.015);
    const decay = (BEACON.baseDecayPerSec + ramp) * diffMul * (this.slowTimer > 0 ? 0.34 : 1);
    this.flame = Math.max(0, this.flame - decay * dt);

    if (this.flame <= 0) {
      this.flame = 0;
      this.flameOut = true;
      g.bonus('penalty', 'FLAME EXTINGUISHED', g.map.pillar?.x ?? g.map.fruitSpawn.x, (g.map.pillar?.y ?? g.map.fruitSpawn.y) - 1);
      g.endRun();
      return;
    }

    this.secondAcc += dt;
    while (this.secondAcc >= 1) {
      this.secondAcc -= 1;
      g.award(BEACON.pointsPerSecond);
    }

    for (const w of this.wisps) w.age += dt;
    if (this.wisps.length < BEACON.maxActiveWisps) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = BEACON.spawnEvery;
        this.spawnWisp(g);
      }
    }

    // Collect wisps on maze tiles
    const px = g.player.x;
    const py = g.player.y;
    for (let i = this.wisps.length - 1; i >= 0; i--) {
      if (this.carried.length >= BEACON.carryCap) break;
      const w = this.wisps[i];
      if (Math.hypot(px - w.x, py - w.y) <= 0.68) {
        this.wisps.splice(i, 1);
        this.carried.push(w.kind);
        g.award(w.kind === 'blue' ? BEACON.bluePickupPts : BEACON.orangePickupPts);
        g.events.emit('wispPickup', { x: w.x, y: w.y, kind: w.kind, carried: this.carried.length });
        g.bonus(
          w.kind === 'blue' ? 'wispBlue' : 'wispOrange',
          w.kind === 'blue' ? 'BLUE WISP!' : '+WISP',
          w.x,
          w.y - 0.8,
        );
      }
    }

    // Refuel central stone pillar on touching any adjacent floor tile
    const pillar = g.map.pillar;
    if (
      pillar &&
      this.carried.length > 0 &&
      px >= pillar.col - 0.65 &&
      px <= pillar.col + pillar.width + 0.65 &&
      py >= pillar.row - 0.65 &&
      py <= pillar.row + pillar.height + 0.65
    ) {
      let restored = 0;
      let blueCount = 0;
      let scoreGain = 0;
      const count = this.carried.length;
      for (const k of this.carried) {
        if (k === 'blue') {
          blueCount++;
          restored += BEACON.blueRestore;
          scoreGain += BEACON.blueBankPts;
        } else {
          restored += BEACON.orangeRestore;
          scoreGain += BEACON.orangeBankPts;
        }
      }
      this.carried = [];
      this.flame = Math.min(100, this.flame + restored);
      g.stats.wispsBanked += count;
      g.stats.blueWispsBanked += blueCount;
      g.stats.maxBlueWispBatch = Math.max(g.stats.maxBlueWispBatch, blueCount);
      g.award(scoreGain);
      if (blueCount > 0) {
        this.slowTimer = Math.max(this.slowTimer, BEACON.blueSlowSec);
        g.frightenFor(BEACON.blueFrightSec);
      }
      g.events.emit('wispBank', {
        x: pillar.x,
        y: pillar.y,
        count,
        blueCount,
        restored,
        flame: this.flame,
      });
      g.bonus(
        'wispBank',
        blueCount > 0 ? `+${restored}% SACRED FLAME!` : `+${restored}% FLAME`,
        pillar.x,
        pillar.y - 2.1,
      );
    }
  }

  onPlayerHit(g: Game): void {
    if (this.carried.length === 0) return;
    const dropped = [...this.carried];
    this.carried = [];
    const px = g.player.x;
    const py = g.player.y;
    let pool = this.validWispTiles(g, px, py, 6.5);
    if (pool.length < dropped.length) pool = this.validWispTiles(g);
    for (const kind of dropped) {
      if (pool.length === 0) break;
      const idx = g.rng.int(pool.length);
      const tile = pool.splice(idx, 1)[0];
      const w: BeaconWisp = {
        id: this.nextWispId++,
        col: tile.col,
        row: tile.row,
        x: tile.col + 0.5,
        y: tile.row + 0.5,
        kind,
        age: 0,
      };
      this.wisps.push(w);
    }
    g.events.emit('wispDrop', { x: px, y: py, count: dropped.length });
    g.bonus('penalty', `DROPPED ${dropped.length} WISP${dropped.length > 1 ? 'S' : ''}!`, px, py - 1.1);
  }

  isOver(): boolean {
    return this.flameOut;
  }

  progress(): number {
    return 1 - Math.max(0, Math.min(1, this.flame / 100));
  }

  endLabel(): string {
    return this.flameOut ? 'FLAME EXTINGUISHED' : 'GAME OVER';
  }

  hud(g: Game): HudExtra {
    return {
      label: 'Survived',
      value: formatClock(Math.floor(g.stats.playTime)),
      warn: this.flame <= 22,
    };
  }

  beaconState(): BeaconState {
    return {
      flame: this.flame,
      slowTimer: this.slowTimer,
      carried: this.carried,
      wisps: this.wisps,
      capacity: BEACON.carryCap,
    };
  }

  gameOver(g: Game) {
    return {
      title: this.flameOut ? 'FLAME EXTINGUISHED' : 'GAME OVER',
      extra: { label: 'Survived', value: formatClock(Math.floor(g.stats.playTime)) },
    };
  }
}

class CubeRules extends ModeRules {
  private pendingShift = false;
  private shifts = 0;

  mapFor(): MapDef {
    return CUBE_MAP;
  }

  onLevelStart(): void {
    this.pendingShift = false;
  }

  onPlayerHit(): void {
    this.pendingShift = true;
  }

  onRoundReset(g: Game): void {
    if (!this.pendingShift) return;
    this.pendingShift = false;
    const changed = g.maze.mutatePaths(g.rng, 14);
    if (changed > 0) {
      this.shifts++;
      g.bonus('blink', 'CUBE SHIFTED!', g.player.x, g.player.y - 1.2);
    }
  }

  gameOver(g: Game) {
    return {
      title: 'GAME OVER',
      extra: { label: 'Maze shifts', value: String(this.shifts) },
    };
  }
}

export const MODES: Record<ModeId, ModeInfo> = {
  classic: CLASSIC_INFO,
  nightmare: mk({
    id: 'nightmare',
    name: 'Nightmare',
    tagline: 'Pitch dark. Faster, angrier ghosts.',
    rules: [
      'You can only see a small circle around Pac-Man.',
      'Ghosts run about 12% faster and barely ever scatter.',
      'Power pellets last less than half as long, with one fewer life.',
    ],
    wall: '#ff2f45',
    levelLabel: 'Level',
  }),
  survival: mk({
    id: 'survival',
    name: 'Survival',
    tagline: 'No finish line. Last as long as you can.',
    rules: [
      'One life. Clear the maze and it refills (+500).',
      'You earn points for every second you stay alive.',
      'Ghosts speed up every 30 seconds. Eaten power pellets return after 20s.',
    ],
    wall: '#ff9a2f',
    levelLabel: 'Wave',
  }),
  timeAttack: mk({
    id: 'timeAttack',
    name: 'Time Attack',
    tagline: 'Beat the clock.',
    rules: [
      `${TIME_ATTACK.start} seconds. When it hits zero the run ends.`,
      `Capture a ghost +${TIME_ATTACK.ghost}s, eat fruit +${TIME_ATTACK.fruit}s, clear the maze +${TIME_ATTACK.clear}s.`,
      `No lives: getting caught costs ${TIME_ATTACK.death}s.`,
    ],
    wall: '#2fe0c0',
    levelLabel: 'Maze',
  }),
  endless: mk({
    id: 'endless',
    name: 'Endless',
    tagline: 'A new maze every level.',
    rules: [
      'Every level is a freshly generated maze.',
      'Normal rules: three lives, fruit, extra life at 10,000.',
      'Mazes get tighter as you climb, and the ghosts keep speeding up.',
    ],
    wall: '#a56bff',
    levelLabel: 'Maze',
  }),
  bossRush: mk({
    id: 'bossRush',
    name: 'Boss Rush',
    tagline: 'Four giants. One arena.',
    rules: [
      'Fight Blinky, Pinky, Inky and Clyde one at a time. Each is huge and has a special move.',
      `Eat a power pellet, then catch the boss to hurt it. Pellets return after ${BOSS.pelletDelay}s.`,
      'Beat all four to clear the rush. The next round is tougher.',
    ],
    wall: '#ff4fd8',
    levelLabel: 'Stage',
  }),
  infection: mk({
    id: 'infection',
    name: 'Infection',
    tagline: 'The ghosts are spoiling the dots.',
    rules: [
      'Ghosts turn dots green as they pass. Green dots score nothing and slow you down.',
      `Power pellets cure every infected dot (+${INFECTION.cureBonus} each) and pause the spread.`,
      `If ${Math.round(INFECTION.overrun * 100)}% of the maze is infected you lose a life.`,
    ],
    wall: '#55ff5e',
    levelLabel: 'Level',
  }),
  beacon: mk({
    id: 'beacon',
    category: 'extraordinary',
    name: 'Beacon',
    tagline: 'Feed the central fire before the darkness claims you.',
    rules: [
      'A sacred central fire pillar constantly fades. If Flame hits 0%, the run ends; ghosts emerge from the right den.',
      `Collect Orange Wisps (+${BEACON.orangeRestore}%) and Rare Blue Wisps (+${BEACON.blueRestore}%, slow decay & stun ghosts), then touch the central pillar to refuel.`,
      'Carry multiple wisps at once — getting caught by a ghost scatters any unbanked wisps.',
    ],
    wall: '#d9b47a',
    levelLabel: 'Wave',
    unlockLevel: BEACON.unlockLevel,
  }),
  cube: mk({
    id: 'cube',
    category: 'extraordinary',
    name: 'Cube',
    tagline: 'A 6-sided rotating 3D maze cube. Camera turns with every face.',
    rules: [
      'The maze itself IS a rotating 6-sided 3D cube — cross any edge seamlessly to another face while the cube spins.',
      'Your camera rotates smoothly onto whichever side of the cube you enter and shifts subtly as you walk.',
      'Every time you lose a life, cube corridors morph and re-route while keeping remaining dots.',
    ],
    wall: '#45d6ff',
    wallGl: [0.16, 0.62, 0.92],
    levelLabel: 'Level',
  }),
};

export function modesInCategory(category: ModeCategory): ModeInfo[] {
  return MODE_IDS.map((id) => MODES[id]).filter((m) => m.category === category);
}

export function createRules(id: ModeId): ModeRules {
  const i = MODES[id];
  switch (id) {
    case 'nightmare':
      return new NightmareRules(i);
    case 'survival':
      return new SurvivalRules(i);
    case 'timeAttack':
      return new TimeAttackRules(i);
    case 'endless':
      return new EndlessRules(i);
    case 'bossRush':
      return new BossRules(i);
    case 'infection':
      return new InfectionRules(i);
    case 'beacon':
      return new BeaconRules(i);
    case 'cube':
      return new CubeRules(i);
    default:
      return new ModeRules(i);
  }
}
