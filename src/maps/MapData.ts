import { Direction, LEFT } from '../game/Direction';

export type ClassicGhostId = 'blinky' | 'pinky' | 'inky' | 'clyde';
export type GhostId = ClassicGhostId | 'slinky' | 'sparky' | 'chasy' | 'linky' | 'boom';
export const CLASSIC_GHOST_IDS: readonly ClassicGhostId[] = ['blinky', 'pinky', 'inky', 'clyde'];
export const ALL_GHOST_IDS: readonly GhostId[] = [
  'blinky',
  'pinky',
  'inky',
  'clyde',
  'slinky',
  'sparky',
  'chasy',
  'linky',
  'boom',
];
export const GHOST_IDS: readonly ClassicGhostId[] = CLASSIC_GHOST_IDS;

export interface SpawnPoint {
  x: number;
  y: number;
  dir: Direction;
}

export interface TileCoord {
  col: number;
  row: number;
}

export interface PillarArea {
  col: number;
  row: number;
  width: number;
  height: number;
  x: number;
  y: number;
}

export interface MapDef {
  id: string;
  name: string;
  isCube?: boolean;
  rows: string[];
  pacStart: SpawnPoint;
  ghostStarts: Record<ClassicGhostId, SpawnPoint>;
  house: {
    exit: { x: number; y: number };
    center: { x: number; y: number };
    entryRow: number;
    entryCols: number[];
    entryTarget: TileCoord;
  };
  pillar?: PillarArea;
  scatterTargets: Record<GhostId, TileCoord>;
  noUpTiles: TileCoord[];
  fruitSpawn: { x: number; y: number };
  tunnelSlowCols: number;
}

export const CLASSIC_MAP: MapDef = {
  id: 'classic',
  name: 'Classic',
  rows: [
    '############################',
    '#............##............#',
    '#.####.#####.##.#####.####.#',
    '#o####.#####.##.#####.####o#',
    '#.####.#####.##.#####.####.#',
    '#..........................#',
    '#.####.##.########.##.####.#',
    '#.####.##.########.##.####.#',
    '#......##....##....##......#',
    '######.##### ## #####.######',
    'xxxxx#.##### ## #####.#xxxxx',
    'xxxxx#.##          ##.#xxxxx',
    'xxxxx#.## ###--### ##.#xxxxx',
    '######.## #      # ##.######',
    '      .   #      #   .      ',
    '######.## #      # ##.######',
    'xxxxx#.## ######## ##.#xxxxx',
    'xxxxx#.##          ##.#xxxxx',
    'xxxxx#.## ######## ##.#xxxxx',
    '######.## ######## ##.######',
    '#............##............#',
    '#.####.#####.##.#####.####.#',
    '#.####.#####.##.#####.####.#',
    '#o..##.......  .......##..o#',
    '###.##.##.########.##.##.###',
    '###.##.##.########.##.##.###',
    '#......##....##....##......#',
    '#.##########.##.##########.#',
    '#.##########.##.##########.#',
    '#..........................#',
    '############################',
  ],
  pacStart: { x: 14, y: 23.5, dir: LEFT },
  ghostStarts: {
    blinky: { x: 14, y: 11.5, dir: LEFT },
    pinky: { x: 14, y: 14.5, dir: LEFT },
    inky: { x: 12.5, y: 14.5, dir: LEFT },
    clyde: { x: 15.5, y: 14.5, dir: LEFT },
  },
  house: {
    exit: { x: 14, y: 11.5 },
    center: { x: 14, y: 14.5 },
    entryRow: 11,
    entryCols: [13, 14],
    entryTarget: { col: 13, row: 11 },
  },
  scatterTargets: {
    blinky: { col: 25, row: -3 },
    pinky: { col: 2, row: -3 },
    inky: { col: 27, row: 31 },
    clyde: { col: 0, row: 31 },
    slinky: { col: 2, row: 1 },
    sparky: { col: 26, row: 23 },
    chasy: { col: 14, row: 1 },
    linky: { col: 14, row: 31 },
    boom: { col: 2, row: 23 },
  },
  noUpTiles: [
    { col: 12, row: 11 },
    { col: 15, row: 11 },
    { col: 12, row: 23 },
    { col: 15, row: 23 },
  ],
  fruitSpawn: { x: 14, y: 17.5 },
  tunnelSlowCols: 6,
};

export const BEACON_MAP: MapDef = {
  id: 'beacon',
  name: 'Beacon',
  rows: [
    '############################',
    '#............##............#',
    '#.####.#####.##.#####.####.#',
    '#o####.#####.##.#####.####o#',
    '#.####.#####.##.#####.####.#',
    '#..........................#',
    '#.####.##.########.##.####.#',
    '#.####.##.########.##.####.#',
    '#......##....##....##......#',
    '      .#####.##.#####.      ',
    '######.#####.##.#####.######',
    '#......##..................#',
    '#.####.##.       .#.###--###',
    '#.####.##.       .#.#      #',
    '#.####.##.  #### .#.#      #',
    '#.........  #### .#.#      #',
    '#.####.##.  #### .#.########',
    '#......##..................#',
    '######.##.########.##.######',
    '######.##..........##.######',
    '#............##............#',
    '#.####.#####.##.#####.####.#',
    '#.####.#####.##.#####.####.#',
    '#o..##.......  .......##..o#',
    '###.##.##.########.##.##.###',
    '###.##.##.########.##.##.###',
    '#......##....##....##......#',
    '#.##########.##.##########.#',
    '#.##########.##.##########.#',
    '#..........................#',
    '############################',
  ],
  pacStart: { x: 14, y: 23.5, dir: LEFT },
  ghostStarts: {
    blinky: { x: 24, y: 11.5, dir: LEFT },
    pinky: { x: 24, y: 14.5, dir: LEFT },
    inky: { x: 22.5, y: 14.5, dir: LEFT },
    clyde: { x: 25.5, y: 14.5, dir: LEFT },
  },
  house: {
    exit: { x: 24, y: 11.5 },
    center: { x: 24, y: 14.5 },
    entryRow: 11,
    entryCols: [23, 24],
    entryTarget: { col: 23, row: 11 },
  },
  pillar: {
    col: 12,
    row: 14,
    width: 4,
    height: 3,
    x: 14,
    y: 15.5,
  },
  scatterTargets: {
    blinky: { col: 25, row: -3 },
    pinky: { col: 2, row: -3 },
    inky: { col: 27, row: 31 },
    clyde: { col: 0, row: 31 },
    slinky: { col: 2, row: 1 },
    sparky: { col: 26, row: 23 },
    chasy: { col: 14, row: 1 },
    linky: { col: 14, row: 31 },
    boom: { col: 2, row: 23 },
  },
  noUpTiles: [
    { col: 12, row: 23 },
    { col: 15, row: 23 },
  ],
  fruitSpawn: { x: 14, y: 17.5 },
  tunnelSlowCols: 5,
};
