export type DifficultyId = 'easy' | 'normal' | 'hard';

export interface DifficultyConfig {
  id: DifficultyId;
  label: string;
  startLives: number;
  ghostSpeedMul: number;
  frightMul: number;
  scatterMul: number;
  elroyDotsBonus: number;
}

export const DIFFICULTIES: Record<DifficultyId, DifficultyConfig> = {
  easy: {
    id: 'easy',
    label: 'Easy',
    startLives: 5,
    ghostSpeedMul: 0.93,
    frightMul: 1.3,
    scatterMul: 1.25,
    elroyDotsBonus: -10,
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    startLives: 3,
    ghostSpeedMul: 1,
    frightMul: 1,
    scatterMul: 1,
    elroyDotsBonus: 0,
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    startLives: 3,
    ghostSpeedMul: 1.05,
    frightMul: 0.8,
    scatterMul: 0.8,
    elroyDotsBonus: 10,
  },
};

export interface LevelParams {
  pacSpeed: number;
  pacFrightSpeed: number;
  ghostSpeed: number;
  ghostFrightSpeed: number;
  ghostTunnelSpeed: number;
  elroy1Dots: number;
  elroy1Speed: number;
  elroy2Dots: number;
  elroy2Speed: number;
  frightTime: number;
  frightFlashes: number;
  releaseDots: readonly [number, number, number];
  releaseIdle: number;
  modeSchedule: number[];
}

const FRIGHT_TIMES = [6, 5, 4, 3, 2, 5, 2, 2, 1, 5, 2, 1, 1, 3, 1, 1, 0, 1, 0];

function pick<T>(level: number, table: [number, T][]): T {
  let out = table[0][1];
  for (const [from, v] of table) if (level >= from) out = v;
  return out;
}

export function levelParams(level: number, diff: DifficultyConfig): LevelParams {
  const l = Math.max(1, Math.floor(level));
  const gMul = diff.ghostSpeedMul;
  const baseFright = FRIGHT_TIMES[l - 1] ?? 0;
  const frightTime = Math.round(baseFright * diff.frightMul * 10) / 10;
  const elroy1 = pick(l, [
    [1, 20],
    [2, 30],
    [3, 40],
    [6, 50],
    [9, 60],
    [12, 80],
    [15, 100],
    [19, 120],
  ]);
  const elroySpeeds = pick<[number, number]>(l, [
    [1, [0.8, 0.85]],
    [2, [0.9, 0.95]],
    [5, [1, 1.05]],
  ]);
  const scatter = (s: number) => s * diff.scatterMul;

  let schedule: number[];
  if (l === 1) schedule = [scatter(7), 20, scatter(7), 20, scatter(5), 20, scatter(5), Infinity];
  else if (l <= 4) schedule = [scatter(7), 20, scatter(7), 20, scatter(5), 1033, 1 / 60, Infinity];
  else schedule = [scatter(5), 20, scatter(5), 20, scatter(5), 1037, 1 / 60, Infinity];

  const release: [number, number, number] =
    l === 1 ? [0, 30, 60] : l === 2 ? [0, 0, 50] : [0, 0, 0];

  return {
    pacSpeed: pick(l, [
      [1, 0.8],
      [2, 0.9],
      [5, 1],
      [21, 0.9],
    ]),
    pacFrightSpeed: pick(l, [
      [1, 0.9],
      [2, 0.95],
      [5, 1],
    ]),
    ghostSpeed:
      pick(l, [
        [1, 0.75],
        [2, 0.85],
        [5, 0.95],
      ]) * gMul,
    ghostFrightSpeed: pick(l, [
      [1, 0.5],
      [2, 0.55],
      [5, 0.6],
    ]),
    ghostTunnelSpeed: pick(l, [
      [1, 0.4],
      [2, 0.45],
      [5, 0.5],
    ]),
    elroy1Dots: Math.max(1, elroy1 + diff.elroyDotsBonus),
    elroy1Speed: elroySpeeds[0] * gMul,
    elroy2Dots: Math.max(1, Math.floor(elroy1 / 2) + Math.floor(diff.elroyDotsBonus / 2)),
    elroy2Speed: elroySpeeds[1] * gMul,
    frightTime,
    frightFlashes: frightTime >= 2 ? 5 : frightTime >= 1 ? 3 : 0,
    releaseDots: release,
    releaseIdle: l >= 5 ? 3 : 4,
    modeSchedule: schedule,
  };
}
