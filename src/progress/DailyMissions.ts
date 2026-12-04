import { RunStats } from '../game/GameState';

export interface DailyMissionDef {
  id: string;
  slot: 0 | 1 | 2;
  name: string;
  desc: string;
  target: number;
  coins: number;
  xp: number;
  unit?: string;
  deltaFromRun: (run: { score: number; durationSec: number; stats: RunStats }) => number;
}

export interface DailyMissionProgress {
  id: string;
  progress: number;
  claimed: boolean;
}

export interface DailyMissionsState {
  date: string;
  missions: DailyMissionProgress[];
}

export interface DailyMissionView {
  def: DailyMissionDef;
  progress: number;
  target: number;
  claimed: boolean;
  completed: boolean;
  claimable: boolean;
}

export const DAILY_MISSION_POOL: readonly DailyMissionDef[] = [
  // Slot 0: Ghost Hunting & Power Pellets
  {
    id: 'ghosts_35',
    slot: 0,
    name: 'Ghost Buster',
    desc: 'Eat 35 ghosts across your runs today.',
    target: 35,
    coins: 35,
    xp: 140,
    deltaFromRun: (r) => r.stats.ghostsEaten,
  },
  {
    id: 'ghosts_50',
    slot: 0,
    name: 'Ghost Feast',
    desc: 'Eat 50 ghosts across your runs today.',
    target: 50,
    coins: 50,
    xp: 200,
    deltaFromRun: (r) => r.stats.ghostsEaten,
  },
  {
    id: 'pellets_12',
    slot: 0,
    name: 'Power Hungry',
    desc: 'Eat 12 power pellets today.',
    target: 12,
    coins: 30,
    xp: 130,
    deltaFromRun: (r) => r.stats.pellets,
  },
  {
    id: 'chains_1',
    slot: 0,
    name: 'Quadruple Combo',
    desc: 'Capture all 4 ghosts on one power pellet.',
    target: 1,
    coins: 45,
    xp: 180,
    deltaFromRun: (r) => r.stats.fourGhostChains,
  },

  // Slot 1: Mazes & Dots
  {
    id: 'mazes_2',
    slot: 1,
    name: 'Maze Sweeper',
    desc: 'Clear 2 mazes in any mode today.',
    target: 2,
    coins: 40,
    xp: 160,
    deltaFromRun: (r) => r.stats.levelsCleared,
  },
  {
    id: 'mazes_3',
    slot: 1,
    name: 'Board Master',
    desc: 'Clear 3 mazes in any mode today.',
    target: 3,
    coins: 60,
    xp: 240,
    deltaFromRun: (r) => r.stats.levelsCleared,
  },
  {
    id: 'dots_600',
    slot: 1,
    name: 'Pac Appetite',
    desc: 'Eat 600 dots across your runs today.',
    target: 600,
    coins: 30,
    xp: 130,
    deltaFromRun: (r) => r.stats.dots,
  },
  {
    id: 'dots_1000',
    slot: 1,
    name: 'Dot Vacuum',
    desc: 'Eat 1,000 dots across your runs today.',
    target: 1000,
    coins: 50,
    xp: 210,
    deltaFromRun: (r) => r.stats.dots,
  },

  // Slot 2: Score, Fruit & Endurance
  {
    id: 'runs_3',
    slot: 2,
    name: 'Arcade Regular',
    desc: 'Complete 3 runs today.',
    target: 3,
    coins: 30,
    xp: 120,
    deltaFromRun: () => 1,
  },
  {
    id: 'fruit_4',
    slot: 2,
    name: 'Sweet Tooth',
    desc: 'Collect 4 bonus fruits today.',
    target: 4,
    coins: 35,
    xp: 150,
    deltaFromRun: (r) => r.stats.fruitEaten,
  },
  {
    id: 'score_15k',
    slot: 2,
    name: 'High Scorer',
    desc: 'Score 15,000 total points today.',
    target: 15000,
    coins: 40,
    xp: 175,
    deltaFromRun: (r) => Math.max(0, Math.floor(r.score)),
  },
  {
    id: 'time_180',
    slot: 2,
    name: 'Night Shift',
    desc: 'Play for 3 minutes total today.',
    target: 180,
    unit: 's',
    coins: 35,
    xp: 150,
    deltaFromRun: (r) => Math.max(0, Math.floor(r.durationSec)),
  },
];

const MISSION_MAP = new Map<string, DailyMissionDef>(DAILY_MISSION_POOL.map((m) => [m.id, m]));

export function dailyMissionById(id: string): DailyMissionDef | undefined {
  return MISSION_MAP.get(id);
}

export function localDayKey(now = Date.now()): string {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function msUntilNextLocalDay(now = Date.now()): number {
  const d = new Date(now);
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0);
  return Math.max(0, next.getTime() - now);
}

export function formatResetCountdown(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function hashDateString(dateKey: string): number {
  let h = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function pickDailyMissionsForDate(dateKey: string): DailyMissionDef[] {
  const seed = hashDateString(dateKey);
  const slots: (0 | 1 | 2)[] = [0, 1, 2];
  return slots.map((slot) => {
    const pool = DAILY_MISSION_POOL.filter((m) => m.slot === slot);
    const mixed = Math.imul(seed ^ (slot * 2654435761), 2246822519) >>> 0;
    return pool[mixed % pool.length];
  });
}

export function defaultDailyMissions(now = Date.now()): DailyMissionsState {
  const date = localDayKey(now);
  const defs = pickDailyMissionsForDate(date);
  return {
    date,
    missions: defs.map((d) => ({
      id: d.id,
      progress: 0,
      claimed: false,
    })),
  };
}

export function sanitizeDailyMissions(raw: unknown, now = Date.now()): DailyMissionsState {
  const today = localDayKey(now);
  const expected = pickDailyMissionsForDate(today);
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return defaultDailyMissions(now);
  }
  const r = raw as Record<string, unknown>;
  if (r.date !== today || !Array.isArray(r.missions) || r.missions.length !== 3) {
    return defaultDailyMissions(now);
  }

  const byId = new Map<string, DailyMissionProgress>();
  for (const item of r.missions) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.id !== 'string') continue;
    const def = dailyMissionById(rec.id);
    if (!def) continue;
    const rawProg =
      typeof rec.progress === 'number' && Number.isFinite(rec.progress) && rec.progress >= 0
        ? Math.min(def.target, Math.floor(rec.progress))
        : 0;
    byId.set(def.id, {
      id: def.id,
      progress: rawProg,
      claimed: Boolean(rec.claimed),
    });
  }

  return {
    date: today,
    missions: expected.map((def) => byId.get(def.id) ?? { id: def.id, progress: 0, claimed: false }),
  };
}

export function missionViews(state: DailyMissionsState, now = Date.now()): DailyMissionView[] {
  const sanitized = sanitizeDailyMissions(state, now);
  return sanitized.missions
    .map((m) => {
      const def = dailyMissionById(m.id);
      if (!def) return null;
      const progress = Math.min(def.target, Math.max(0, Math.floor(m.progress)));
      const completed = progress >= def.target;
      return {
        def,
        progress,
        target: def.target,
        claimed: m.claimed,
        completed,
        claimable: completed && !m.claimed,
      };
    })
    .filter((v): v is DailyMissionView => v !== null);
}
