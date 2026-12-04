import { Direction } from './Direction';
import { DifficultyId } from '../config/difficulty';
import { GhostId } from '../maps/MapData';

export type ModeId =
  | 'classic'
  | 'nightmare'
  | 'survival'
  | 'timeAttack'
  | 'endless'
  | 'bossRush'
  | 'infection'
  | 'beacon'
  | 'cube';

export type GamePhase =
  | 'ready'
  | 'playing'
  | 'ghostEaten'
  | 'dying'
  | 'levelClear'
  | 'levelComplete'
  | 'gameOver';

export interface RunStats {
  dots: number;
  pellets: number;
  ghostsEaten: number;
  fruitEaten: number;
  deaths: number;
  levelsCleared: number;
  maxChain: number;
  fourGhostChains: number;
  bosses: number;
  cured: number;
  playTime: number;
  wispsBanked: number;
  blueWispsBanked: number;
  maxBlueWispBatch: number;
  slinkyEaten: number;
  sparkyEaten: number;
  chasyEaten: number;
  linkyEaten: number;
  boomEaten: number;
  pelletsFrozen: number;
  chasyEscapes: number;
  boomSurvived: number;
  boomWallsBroken: number;
  boomExplosions: number;
}

export function newRunStats(): RunStats {
  return {
    dots: 0,
    pellets: 0,
    ghostsEaten: 0,
    fruitEaten: 0,
    deaths: 0,
    levelsCleared: 0,
    maxChain: 0,
    fourGhostChains: 0,
    bosses: 0,
    cured: 0,
    playTime: 0,
    wispsBanked: 0,
    blueWispsBanked: 0,
    maxBlueWispBatch: 0,
    slinkyEaten: 0,
    sparkyEaten: 0,
    chasyEaten: 0,
    linkyEaten: 0,
    boomEaten: 0,
    pelletsFrozen: 0,
    chasyEscapes: 0,
    boomSurvived: 0,
    boomWallsBroken: 0,
    boomExplosions: 0,
  };
}

export interface Popup {
  x: number;
  y: number;
  text: string;
  kind: 'ghost' | 'fruit' | 'bonus';
  chain: number;
  age: number;
  life: number;
  color?: string;
}

export interface LevelResult {
  level: number;
  score: number;
  dots: number;
  pellets: number;
  ghostsEaten: number;
  perfect: boolean;
  timeSeconds: number;
}

export interface InputSource {
  getDesired(): Direction | null;
}

export interface GameOptions {
  mode?: ModeId;
  difficulty?: DifficultyId;
  level?: number;
  seed?: number;
  startLives?: number;
  map?: import('../maps/MapData').MapDef;
  input?: InputSource;
  ai?: Partial<import('../ai/GhostBehaviors').AiConfig>;
  ghostsEnabled?: boolean;
  ghostLineup?: GhostId[];
  readyDuration?: number;
}

export interface GameEvents {
  dot: { col: number; row: number };
  pellet: { col: number; row: number };
  ghostEaten: { id: GhostId; points: number; chain: number; x: number; y: number };
  fruit: { points: number; x: number; y: number };
  extraLife: { lives: number };
  death: { lives: number };
  frightStart: { duration: number };
  frightEnd: Record<string, never>;
  levelComplete: LevelResult;
  levelStart: { level: number; refill: boolean };
  phase: { phase: GamePhase; previous: GamePhase };
  bonus: { kind: string; text: string; x: number; y: number };
  gameOver: { score: number };
  tunnelWarp: { x: number; y: number; isPlayer: boolean; id?: GhostId };
  ghostRelease: { id: GhostId; x: number; y: number };
  turn: { x: number; y: number; dir: Direction };
  slinkyTelegraph: { fromX: number; fromY: number; toX: number; toY: number };
  slinkyAppear: { x: number; y: number };
  pelletFreeze: { col: number; row: number };
  pelletThaw: { col: number; row: number };
  wispSpawn: { x: number; y: number; kind: 'orange' | 'blue' };
  wispPickup: { x: number; y: number; kind: 'orange' | 'blue'; carried: number };
  wispBank: { x: number; y: number; count: number; blueCount: number; restored: number; flame: number };
  wispDrop: { x: number; y: number; count: number };
  chasySpot: { x: number; y: number };
  chasyEnd: { x: number; y: number; escaped: boolean };
  linkyLineStart: { x: number; y: number };
  boomTick: { x: number; y: number; progress: number; gain: number };
  boomExplode: { x: number; y: number; walls: { col: number; row: number }[] };
}
