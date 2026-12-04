import { DifficultyId } from '../config/difficulty';
import { ModeId, RunStats } from '../game/GameState';
import { CLASSIC_GHOST_IDS, GhostId } from '../maps/MapData';
import { isModeId, MODE_IDS } from '../modes/ModeRules';
import {
  dailyMissionById,
  DailyMissionDef,
  DailyMissionsState,
  defaultDailyMissions,
  sanitizeDailyMissions,
} from './DailyMissions';

export const MAX_LEVEL = 50;
export const MIN_RUN_SECONDS = 5;
export const MAX_RUN_XP = 5000;
export const MAX_SESSION_HISTORY = 10;

export interface LifetimeStats {
  runs: number;
  dots: number;
  pellets: number;
  ghosts: number;
  fruit: number;
  deaths: number;
  levelsCleared: number;
  fourGhostChains: number;
  bosses: number;
  cured: number;
  wispsBanked: number;
  playTimeSec: number;
  bestChain: number;
}

export interface SessionHistoryEntry {
  score: number;
  ghosts: number;
  timeSec: number;
  mode: ModeId;
  level: number;
  endedAt: number;
}

export interface Profile {
  xp: number;
  coins: number;
  stats: LifetimeStats;
  achievements: Record<string, number>;
  modeRuns: Partial<Record<ModeId, number>>;
  owned: string[];
  equipped: Record<string, string>;
  ghostSlots: number;
  ghostLineup: GhostId[];
  dailyMissions: DailyMissionsState;
  sessionHistory: SessionHistoryEntry[];
}

export interface RunSummary {
  mode: ModeId;
  difficulty: DifficultyId;
  score: number;
  level: number;
  durationSec: number;
  stats: RunStats;
}

export interface RewardLine {
  label: string;
  xp: number;
}

export interface RunOutcome {
  rewards: { xp: number; coins: number; lines: RewardLine[] };
  levelBefore: number;
  levelAfter: number;
  levelUps: number[];
  levelCoins: number;
  achievements: AchievementDef[];
  achievementCoins: number;
  coinsGained: number;
  completedMissions: DailyMissionDef[];
  counted: boolean;
}

export interface MissionClaimOutcome {
  ok: boolean;
  missions: DailyMissionDef[];
  xpGained: number;
  coinsGained: number;
  levelBefore: number;
  levelAfter: number;
  levelUps: number[];
  achievements: AchievementDef[];
}

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  coins: number;
  check: (p: Profile, r: RunSummary) => boolean;
  progress?: (p: Profile) => [number, number];
}

export function defaultStats(): LifetimeStats {
  return {
    runs: 0,
    dots: 0,
    pellets: 0,
    ghosts: 0,
    fruit: 0,
    deaths: 0,
    levelsCleared: 0,
    fourGhostChains: 0,
    bosses: 0,
    cured: 0,
    wispsBanked: 0,
    playTimeSec: 0,
    bestChain: 0,
  };
}

export function sanitizeSessionHistory(raw: unknown): SessionHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: SessionHistoryEntry[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
    const r = item as Record<string, unknown>;
    const score =
      typeof r.score === 'number' && Number.isFinite(r.score) && r.score >= 0
        ? Math.min(1_000_000_000_000, Math.floor(r.score))
        : null;
    const ghosts =
      typeof r.ghosts === 'number' && Number.isFinite(r.ghosts) && r.ghosts >= 0
        ? Math.min(1_000_000_000, Math.floor(r.ghosts))
        : 0;
    const timeSec =
      typeof r.timeSec === 'number' && Number.isFinite(r.timeSec) && r.timeSec >= 0
        ? Math.min(1_000_000_000, Math.round(r.timeSec * 10) / 10)
        : 0;
    const mode = isModeId(r.mode) ? r.mode : 'classic';
    const level =
      typeof r.level === 'number' && Number.isFinite(r.level) && r.level >= 1
        ? Math.min(1_000_000, Math.floor(r.level))
        : 1;
    const endedAt =
      typeof r.endedAt === 'number' && Number.isFinite(r.endedAt) && r.endedAt >= 0
        ? Math.min(100_000_000_000_000, Math.floor(r.endedAt))
        : 0;
    if (score === null) continue;
    out.push({ score, ghosts, timeSec, mode, level, endedAt });
  }
  return out.slice(-MAX_SESSION_HISTORY);
}

export function appendSessionHistory(p: Profile, entry: SessionHistoryEntry): void {
  const sanitized = sanitizeSessionHistory([...(p.sessionHistory ?? []), entry]);
  p.sessionHistory = sanitized.slice(-MAX_SESSION_HISTORY);
}

export function defaultProfile(): Profile {
  return {
    xp: 0,
    coins: 0,
    stats: defaultStats(),
    achievements: {},
    modeRuns: {},
    owned: [],
    equipped: {},
    ghostSlots: 4,
    ghostLineup: [...CLASSIC_GHOST_IDS],
    dailyMissions: defaultDailyMissions(),
    sessionHistory: [],
  };
}

export function xpForLevel(level: number): number {
  const n = Math.min(MAX_LEVEL, Math.max(1, Math.floor(level)));
  let total = 0;
  for (let k = 1; k < n; k++) total += 80 + 40 * k;
  return total;
}

export function levelFromXp(xp: number) {
  const x = Math.max(0, Math.floor(xp));
  let level = 1;
  while (level < MAX_LEVEL && x >= xpForLevel(level + 1)) level++;
  if (level >= MAX_LEVEL) {
    return { level, into: x - xpForLevel(level), needed: 0, progress: 1, maxed: true };
  }
  const base = xpForLevel(level);
  const needed = xpForLevel(level + 1) - base;
  return { level, into: x - base, needed, progress: (x - base) / needed, maxed: false };
}

const TITLES: [number, string][] = [
  [1, 'Rookie'],
  [3, 'Dot Muncher'],
  [6, 'Ghost Chaser'],
  [10, 'Maze Runner'],
  [15, 'Power Player'],
  [20, 'Arcade Ace'],
  [30, 'Maze Master'],
  [40, 'Ghost Whisperer'],
  [50, 'Legend'],
];

export function titleForLevel(level: number): string {
  let t = TITLES[0][1];
  for (const [l, name] of TITLES) if (level >= l) t = name;
  return t;
}

export function levelUpCoins(level: number): number {
  return 25 + 5 * level;
}

const MODE_XP_MUL: Record<ModeId, number> = {
  classic: 1,
  nightmare: 1.5,
  survival: 1,
  timeAttack: 1,
  endless: 1.1,
  bossRush: 1.25,
  infection: 1.15,
  beacon: 1.2,
  cube: 1.35,
};

const DIFF_XP_MUL: Record<DifficultyId, number> = {
  easy: 0.8,
  normal: 1,
  hard: 1.25,
};

const CLEAR_LABEL: Record<ModeId, string> = {
  classic: 'Levels cleared',
  nightmare: 'Levels cleared',
  survival: 'Mazes cleared',
  timeAttack: 'Mazes cleared',
  endless: 'Mazes cleared',
  bossRush: 'Stages cleared',
  infection: 'Levels cleared',
  beacon: 'Waves cleared',
  cube: 'Levels cleared',
};

export function computeRewards(s: RunSummary): { xp: number; coins: number; lines: RewardLine[] } {
  if (!(s.durationSec >= MIN_RUN_SECONDS)) return { xp: 0, coins: 0, lines: [] };
  const lines: RewardLine[] = [];
  const add = (label: string, xp: number) => {
    xp = Math.floor(xp);
    if (xp > 0) lines.push({ label, xp });
  };
  const st = s.stats;
  add('Score', Math.min(s.score, 200000) / 50);
  add(`${CLEAR_LABEL[s.mode]} x${st.levelsCleared}`, st.levelsCleared * 25);
  add(`Ghosts captured x${st.ghostsEaten}`, st.ghostsEaten * 5);
  add(`All-four chains x${st.fourGhostChains}`, st.fourGhostChains * 30);
  add(`Fruit x${st.fruitEaten}`, st.fruitEaten * 4);
  add(`Bosses defeated x${st.bosses}`, st.bosses * 60);
  add(`Dots cured x${st.cured}`, st.cured / 2);
  add(`Wisps banked x${st.wispsBanked ?? 0}`, (st.wispsBanked ?? 0) * 6);
  if (s.mode === 'survival') add('Time survived', s.durationSec / 3);
  if (s.mode === 'beacon') add('Flame tended', s.durationSec / 2.5);

  const base = lines.reduce((a, l) => a + l.xp, 0);
  const mul = MODE_XP_MUL[s.mode] * DIFF_XP_MUL[s.difficulty];
  const bonus = Math.floor(base * mul) - base;
  if (bonus > 0) lines.push({ label: `Mode & difficulty bonus x${mul.toFixed(2).replace(/0$/, '')}`, xp: bonus });
  else if (bonus < 0) lines.push({ label: `Difficulty adjustment x${mul.toFixed(2)}`, xp: bonus });

  const xp = Math.min(MAX_RUN_XP, Math.max(0, base + bonus));
  return { xp, coins: Math.floor(xp * 0.25), lines };
}

const lifetime = (get: (p: Profile) => number, goal: number) => ({
  check: (p: Profile) => get(p) >= goal,
  progress: (p: Profile): [number, number] => [Math.min(goal, get(p)), goal],
});

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'firstRun', name: 'First Steps', desc: 'Finish your first run.', coins: 10, check: (p) => p.stats.runs >= 1 },
  { id: 'score5k', name: 'Warming Up', desc: 'Score 5,000 in one run.', coins: 15, check: (_p, r) => r.score >= 5000 },
  { id: 'score20k', name: 'High Roller', desc: 'Score 20,000 in one run.', coins: 40, check: (_p, r) => r.score >= 20000 },
  { id: 'ghosts100', name: 'Ghost Hunter', desc: 'Capture 100 ghosts in total.', coins: 30, ...lifetime((p) => p.stats.ghosts, 100) },
  { id: 'fourChain', name: 'All Four!', desc: 'Capture all four ghosts with a single power pellet.', coins: 25, check: (_p, r) => r.stats.fourGhostChains > 0 },
  {
    id: 'untouchable',
    name: 'Untouchable',
    desc: 'Clear a level without losing a life.',
    coins: 25,
    check: (_p, r) => r.stats.levelsCleared > 0 && r.stats.deaths === 0 && r.mode !== 'timeAttack',
  },
  { id: 'nightOwl', name: 'Night Owl', desc: 'Clear a level in Nightmare.', coins: 40, check: (_p, r) => r.mode === 'nightmare' && r.stats.levelsCleared > 0 },
  { id: 'survivor', name: 'Survivor', desc: 'Survive for 3 minutes in Survival.', coins: 35, check: (_p, r) => r.mode === 'survival' && r.durationSec >= 180 },
  { id: 'beatClock', name: 'Beat the Clock', desc: 'Clear 3 mazes in one Time Attack run.', coins: 35, check: (_p, r) => r.mode === 'timeAttack' && r.stats.levelsCleared >= 3 },
  { id: 'cartographer', name: 'Cartographer', desc: 'Clear 5 generated mazes in one Endless run.', coins: 40, check: (_p, r) => r.mode === 'endless' && r.stats.levelsCleared >= 5 },
  { id: 'giantSlayer', name: 'Giant Slayer', desc: 'Defeat a boss.', coins: 30, check: (p) => p.stats.bosses >= 1 },
  { id: 'rushMaster', name: 'Rush Master', desc: 'Defeat all four bosses in one run.', coins: 80, check: (_p, r) => r.mode === 'bossRush' && r.stats.bosses >= 4 },
  { id: 'medic', name: 'Medic', desc: 'Cure 30 infected dots in one Infection run.', coins: 30, check: (_p, r) => r.mode === 'infection' && r.stats.cured >= 30 },
  {
    id: 'wellRounded',
    name: 'Well Rounded',
    desc: 'Finish a run in every game mode.',
    coins: 50,
    check: (p) => MODE_IDS.every((m) => (p.modeRuns[m] ?? 0) > 0),
    progress: (p) => [MODE_IDS.filter((m) => (p.modeRuns[m] ?? 0) > 0).length, MODE_IDS.length],
  },
  { id: 'dotMuncher', name: 'Dot Muncher', desc: 'Eat 5,000 dots in total.', coins: 30, ...lifetime((p) => p.stats.dots, 5000) },
  { id: 'fruitBasket', name: 'Fruit Basket', desc: 'Eat 25 pieces of fruit in total.', coins: 20, ...lifetime((p) => p.stats.fruit, 25) },
  { id: 'marathon', name: 'Marathon', desc: 'Play for one hour in total.', coins: 40, ...lifetime((p) => Math.floor(p.stats.playTimeSec), 3600) },
  {
    id: 'veteran',
    name: 'Veteran',
    desc: 'Reach player level 10.',
    coins: 50,
    check: (p) => levelFromXp(p.xp).level >= 10,
    progress: (p) => [Math.min(10, levelFromXp(p.xp).level), 10],
  },
  { id: 'infernal', name: 'Infernal', desc: 'Capture 20 ghosts in one run.', coins: 45, check: (_p, r) => r.stats.ghostsEaten >= 20 },
  {
    id: 'guardianAngel',
    name: 'Guardian Angel',
    desc: 'Clear 2 levels in one run without losing a life.',
    coins: 60,
    check: (_p, r) => r.stats.levelsCleared >= 2 && r.stats.deaths === 0 && r.mode !== 'timeAttack',
  },
  {
    id: 'beaconKeeper',
    name: 'Torchbearer',
    desc: 'Bank 10 wisps into the central pillar in one Beacon run.',
    coins: 40,
    check: (_p, r) => r.mode === 'beacon' && (r.stats.wispsBanked ?? 0) >= 10,
  },
  {
    id: 'eternalFlame',
    name: 'Eternal Flame',
    desc: 'Keep the Beacon burning for 2 minutes in one run.',
    coins: 55,
    check: (_p, r) => r.mode === 'beacon' && r.durationSec >= 120,
  },
  {
    id: 'azureBlaze',
    name: 'Azure Blaze',
    desc: 'Bank 3 Rare Blue Wisps in one Beacon run.',
    coins: 45,
    check: (_p, r) => r.mode === 'beacon' && (r.stats.blueWispsBanked ?? 0) >= 3,
  },
  {
    id: 'azureTrinity',
    name: 'Azure Trinity',
    desc: 'Deliver 3 Rare Blue Wisps to the Beacon pillar in a single light-up.',
    coins: 75,
    check: (_p, r) => r.mode === 'beacon' && (r.stats.maxBlueWispBatch ?? 0) >= 3,
  },
  {
    id: 'slinkyCatcher',
    name: 'Phase Catcher',
    desc: 'Capture Slinky 3 times in one run.',
    coins: 40,
    check: (_p, r) => (r.stats.slinkyEaten ?? 0) >= 3,
  },
  {
    id: 'sparkyDefrost',
    name: 'Short Circuit',
    desc: 'Capture Sparky after it freezes a power pellet in one run.',
    coins: 40,
    check: (_p, r) => (r.stats.pelletsFrozen ?? 0) >= 1 && (r.stats.sparkyEaten ?? 0) >= 1,
  },
  {
    id: 'chasyEscape',
    name: 'Ankle Breaker',
    desc: "Survive 4 of Chasy's full-speed chases in one run.",
    coins: 55,
    check: (_p, r) => (r.stats.chasyEscapes ?? 0) >= 4,
  },
  {
    id: 'linkyDodger',
    name: 'Line Walker',
    desc: 'Capture Linky 3 times in one run.',
    coins: 35,
    check: (_p, r) => (r.stats.linkyEaten ?? 0) >= 3,
  },
  {
    id: 'boomDodger',
    name: 'Bomb Squad',
    desc: "Survive 3 of Boom's explosions in one run.",
    coins: 60,
    check: (_p, r) => (r.stats.boomSurvived ?? 0) >= 3,
  },
  {
    id: 'boomShatter',
    name: 'Demolition Expert',
    desc: 'Have Boom blow up 10 maze walls in one run.',
    coins: 55,
    check: (_p, r) => (r.stats.boomWallsBroken ?? 0) >= 10,
  },
  {
    id: 'cubeNavigator',
    name: 'Cube Navigator',
    desc: 'Clear a level inside the spinning 3D Cube.',
    coins: 45,
    check: (_p, r) => r.mode === 'cube' && r.stats.levelsCleared >= 1,
  },
];

export function applyRun(p: Profile, s: RunSummary, now = Date.now()): RunOutcome {
  p.dailyMissions = sanitizeDailyMissions(p.dailyMissions, now);
  const rewards = computeRewards(s);
  const before = levelFromXp(p.xp).level;
  if (!(s.durationSec >= MIN_RUN_SECONDS)) {
    return {
      rewards,
      levelBefore: before,
      levelAfter: before,
      levelUps: [],
      levelCoins: 0,
      achievements: [],
      achievementCoins: 0,
      coinsGained: 0,
      completedMissions: [],
      counted: false,
    };
  }

  const st = p.stats;
  st.runs++;
  st.dots += s.stats.dots;
  st.pellets += s.stats.pellets;
  st.ghosts += s.stats.ghostsEaten;
  st.fruit += s.stats.fruitEaten;
  st.deaths += s.stats.deaths;
  st.levelsCleared += s.stats.levelsCleared;
  st.fourGhostChains += s.stats.fourGhostChains;
  st.bosses += s.stats.bosses;
  st.cured += s.stats.cured;
  st.wispsBanked += s.stats.wispsBanked ?? 0;
  st.playTimeSec += s.durationSec;
  st.bestChain = Math.max(st.bestChain, s.stats.maxChain);
  p.modeRuns[s.mode] = (p.modeRuns[s.mode] ?? 0) + 1;
  p.xp += rewards.xp;

  const after = levelFromXp(p.xp).level;
  const levelUps: number[] = [];
  let levelCoins = 0;
  for (let l = before + 1; l <= after; l++) {
    levelUps.push(l);
    levelCoins += levelUpCoins(l);
  }

  const achievements: AchievementDef[] = [];
  let achievementCoins = 0;
  for (const a of ACHIEVEMENTS) {
    if (p.achievements[a.id] !== undefined) continue;
    if (a.check(p, s)) {
      p.achievements[a.id] = now;
      achievements.push(a);
      achievementCoins += a.coins;
    }
  }

  const completedMissions: DailyMissionDef[] = [];
  for (const m of p.dailyMissions.missions) {
    const def = dailyMissionById(m.id);
    if (!def) continue;
    const prev = m.progress;
    const delta = Math.max(0, Math.floor(def.deltaFromRun(s)));
    if (delta > 0) {
      m.progress = Math.min(def.target, prev + delta);
      if (prev < def.target && m.progress >= def.target && !m.claimed) {
        completedMissions.push(def);
      }
    }
  }

  const coinsGained = rewards.coins + levelCoins + achievementCoins;
  p.coins = Math.min(1_000_000_000, p.coins + coinsGained);
  return {
    rewards,
    levelBefore: before,
    levelAfter: after,
    levelUps,
    levelCoins,
    achievements,
    achievementCoins,
    coinsGained,
    completedMissions,
    counted: true,
  };
}

export function claimDailyMission(p: Profile, missionId: string, now = Date.now()): MissionClaimOutcome {
  p.dailyMissions = sanitizeDailyMissions(p.dailyMissions, now);
  const before = levelFromXp(p.xp).level;
  const entry = p.dailyMissions.missions.find((m) => m.id === missionId);
  const def = entry ? dailyMissionById(entry.id) : undefined;
  if (!entry || !def || entry.claimed || entry.progress < def.target) {
    return {
      ok: false,
      missions: [],
      xpGained: 0,
      coinsGained: 0,
      levelBefore: before,
      levelAfter: before,
      levelUps: [],
      achievements: [],
    };
  }

  entry.claimed = true;
  p.xp = Math.min(1_000_000_000, p.xp + def.xp);
  const after = levelFromXp(p.xp).level;
  const levelUps: number[] = [];
  let levelCoins = 0;
  for (let l = before + 1; l <= after; l++) {
    levelUps.push(l);
    levelCoins += levelUpCoins(l);
  }

  const achievements: AchievementDef[] = [];
  let achievementCoins = 0;
  const veteran = ACHIEVEMENTS.find((a) => a.id === 'veteran');
  if (veteran && p.achievements[veteran.id] === undefined && after >= 10) {
    p.achievements[veteran.id] = now;
    achievements.push(veteran);
    achievementCoins += veteran.coins;
  }

  const coinsGained = def.coins + levelCoins + achievementCoins;
  p.coins = Math.min(1_000_000_000, p.coins + coinsGained);
  return {
    ok: true,
    missions: [def],
    xpGained: def.xp,
    coinsGained,
    levelBefore: before,
    levelAfter: after,
    levelUps,
    achievements,
  };
}

export function claimAllDailyMissions(p: Profile, now = Date.now()): MissionClaimOutcome {
  p.dailyMissions = sanitizeDailyMissions(p.dailyMissions, now);
  const before = levelFromXp(p.xp).level;
  const claimedDefs: DailyMissionDef[] = [];
  let totalXp = 0;
  let baseCoins = 0;

  for (const entry of p.dailyMissions.missions) {
    const def = dailyMissionById(entry.id);
    if (!def || entry.claimed || entry.progress < def.target) continue;
    entry.claimed = true;
    claimedDefs.push(def);
    totalXp += def.xp;
    baseCoins += def.coins;
  }

  if (claimedDefs.length === 0) {
    return {
      ok: false,
      missions: [],
      xpGained: 0,
      coinsGained: 0,
      levelBefore: before,
      levelAfter: before,
      levelUps: [],
      achievements: [],
    };
  }

  p.xp = Math.min(1_000_000_000, p.xp + totalXp);
  const after = levelFromXp(p.xp).level;
  const levelUps: number[] = [];
  let levelCoins = 0;
  for (let l = before + 1; l <= after; l++) {
    levelUps.push(l);
    levelCoins += levelUpCoins(l);
  }

  const achievements: AchievementDef[] = [];
  let achievementCoins = 0;
  const veteran = ACHIEVEMENTS.find((a) => a.id === 'veteran');
  if (veteran && p.achievements[veteran.id] === undefined && after >= 10) {
    p.achievements[veteran.id] = now;
    achievements.push(veteran);
    achievementCoins += veteran.coins;
  }

  const coinsGained = baseCoins + levelCoins + achievementCoins;
  p.coins = Math.min(1_000_000_000, p.coins + coinsGained);
  return {
    ok: true,
    missions: claimedDefs,
    xpGained: totalXp,
    coinsGained,
    levelBefore: before,
    levelAfter: after,
    levelUps,
    achievements,
  };
}

export function checkLiveAchievements(p: Profile, s: RunSummary, now = Date.now()): AchievementDef[] {
  if (!(s.durationSec >= MIN_RUN_SECONDS)) return [];
  const projected: Profile = {
    ...p,
    stats: {
      runs: p.stats.runs,
      dots: p.stats.dots + s.stats.dots,
      pellets: p.stats.pellets + s.stats.pellets,
      ghosts: p.stats.ghosts + s.stats.ghostsEaten,
      fruit: p.stats.fruit + s.stats.fruitEaten,
      deaths: p.stats.deaths + s.stats.deaths,
      levelsCleared: p.stats.levelsCleared + s.stats.levelsCleared,
      fourGhostChains: p.stats.fourGhostChains + s.stats.fourGhostChains,
      bosses: p.stats.bosses + s.stats.bosses,
      cured: p.stats.cured + s.stats.cured,
      wispsBanked: p.stats.wispsBanked + (s.stats.wispsBanked ?? 0),
      playTimeSec: p.stats.playTimeSec + s.durationSec,
      bestChain: Math.max(p.stats.bestChain, s.stats.maxChain),
    },
  };
  const unlocked: AchievementDef[] = [];
  for (const a of ACHIEVEMENTS) {
    if (p.achievements[a.id] !== undefined) continue;
    if (a.check(projected, s)) {
      p.achievements[a.id] = now;
      p.coins += a.coins;
      unlocked.push(a);
    }
  }
  return unlocked;
}
