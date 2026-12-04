import { sanitizeGhostLoadout, sanitizeLoadout } from '../cosmetics/Cosmetics';
import { DifficultyId } from '../config/difficulty';
import { ModeId } from '../game/GameState';
import { isModeId, MODE_IDS } from '../modes/ModeRules';
import {
  ACHIEVEMENTS,
  AchievementDef,
  appendSessionHistory,
  applyRun,
  checkLiveAchievements as evaluateLiveAchievements,
  claimAllDailyMissions,
  claimDailyMission,
  defaultProfile,
  defaultStats,
  levelFromXp,
  MissionClaimOutcome,
  Profile,
  RunOutcome,
  RunSummary,
  sanitizeSessionHistory,
  SessionHistoryEntry,
} from '../progress/Progress';
import { localDayKey, sanitizeDailyMissions } from '../progress/DailyMissions';

const SAVE_KEY = 'pacman-reborn:save';
const SAVE_VERSION = 3;
const DIFFICULTY_IDS: readonly DifficultyId[] = ['easy', 'normal', 'hard'];

export interface Settings {
  difficulty: DifficultyId;
  sfxVolume: number;
  musicVolume: number;
  muted: boolean;
  effects: 'full' | 'reduced';
  graphics: '3d' | 'classic';
  mode: ModeId;
  ghostEmotes: boolean;
}

export interface SaveData {
  version: number;
  bestScores: Partial<Record<ModeId, number>>;
  settings: Settings;
  profile: Profile;
}

export function defaultSettings(): Settings {
  return {
    difficulty: 'normal',
    sfxVolume: 0.7,
    musicVolume: 0.5,
    muted: false,
    effects: 'full',
    graphics: '3d',
    mode: 'classic',
    ghostEmotes: true,
  };
}

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    bestScores: {},
    settings: defaultSettings(),
    profile: defaultProfile(),
  };
}

const finiteCount = (v: unknown, max = 1e12): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(max, Math.floor(v)) : null;

function validateProfile(raw: unknown): Profile {
  const out = defaultProfile();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  out.xp = finiteCount(r.xp, 1e9) ?? 0;
  out.coins = finiteCount(r.coins, 1e9) ?? 0;
  if (typeof r.stats === 'object' && r.stats !== null) {
    const s = r.stats as Record<string, unknown>;
    for (const k of Object.keys(defaultStats()) as (keyof typeof out.stats)[]) {
      out.stats[k] = finiteCount(s[k]) ?? 0;
    }
  }
  if (typeof r.achievements === 'object' && r.achievements !== null && !Array.isArray(r.achievements)) {
    const known = new Set(ACHIEVEMENTS.map((a) => a.id));
    for (const [id, t] of Object.entries(r.achievements)) {
      const n = finiteCount(t, 1e14);
      if (known.has(id) && n !== null) out.achievements[id] = n;
    }
  }
  if (typeof r.modeRuns === 'object' && r.modeRuns !== null && !Array.isArray(r.modeRuns)) {
    for (const [m, v] of Object.entries(r.modeRuns)) {
      const n = finiteCount(v);
      if ((MODE_IDS as readonly string[]).includes(m) && n !== null) out.modeRuns[m as ModeId] = n;
    }
  }
  const loadout = sanitizeLoadout(r.owned, r.equipped);
  out.owned = loadout.owned;
  out.equipped = loadout.equipped;
  const ghostLoadout = sanitizeGhostLoadout(r.ghostSlots, r.ghostLineup, levelFromXp(out.xp).level);
  out.ghostSlots = ghostLoadout.ghostSlots;
  out.ghostLineup = ghostLoadout.ghostLineup;
  out.dailyMissions = sanitizeDailyMissions(r.dailyMissions);
  out.sessionHistory = sanitizeSessionHistory(r.sessionHistory);
  return out;
}

export function validateSave(raw: unknown): SaveData | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (o.version !== 1 && o.version !== 2 && o.version !== SAVE_VERSION) return null;
  const out = defaultSave();
  if (typeof o.bestScores === 'object' && o.bestScores !== null && !Array.isArray(o.bestScores)) {
    for (const [mode, v] of Object.entries(o.bestScores)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e12 && isModeId(mode)) {
        out.bestScores[mode] = Math.floor(v);
      }
    }
  }
  const s = o.settings;
  if (typeof s === 'object' && s !== null) {
    const r = s as Record<string, unknown>;
    if (typeof r.difficulty === 'string' && (DIFFICULTY_IDS as readonly string[]).includes(r.difficulty)) {
      out.settings.difficulty = r.difficulty as DifficultyId;
    }
    const vol = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : null);
    out.settings.sfxVolume = vol(r.sfxVolume) ?? out.settings.sfxVolume;
    out.settings.musicVolume = vol(r.musicVolume) ?? out.settings.musicVolume;
    if (typeof r.muted === 'boolean') out.settings.muted = r.muted;
    if (r.effects === 'full' || r.effects === 'reduced') out.settings.effects = r.effects;
    if (r.graphics === '3d' || r.graphics === 'classic') out.settings.graphics = r.graphics;
    if (isModeId(r.mode)) out.settings.mode = r.mode;
    if (typeof r.ghostEmotes === 'boolean') out.settings.ghostEmotes = r.ghostEmotes;
  }
  out.profile = validateProfile(o.profile);
  return out;
}

export function browserStorage(): Storage | null {
  try {
    const s = window.localStorage;
    const probe = `${SAVE_KEY}:probe`;
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

export class SaveStore {
  data: SaveData = defaultSave();
  recoveredFromCorruption = false;
  onSave?: (data: SaveData) => void;

  constructor(private readonly storage: Storage | null) {}

  load(): SaveData {
    this.recoveredFromCorruption = false;
    if (!this.storage) return (this.data = defaultSave());
    let text: string | null = null;
    try {
      text = this.storage.getItem(SAVE_KEY);
    } catch {
      return (this.data = defaultSave());
    }
    if (text === null) return (this.data = defaultSave());
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    const valid = validateSave(parsed);
    if (valid) return (this.data = valid);

    this.recoveredFromCorruption = true;
    try {
      this.storage.setItem(`${SAVE_KEY}:corrupt`, text);
    } catch {
      // ignore
    }
    this.data = defaultSave();
    this.saveLocalOnly();
    return this.data;
  }

  private saveLocalOnly(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      // ignore
    }
  }

  save(): void {
    this.saveLocalOnly();
    this.onSave?.(this.data);
  }

  replaceFromCloud(raw: unknown): boolean {
    const valid = validateSave(raw);
    if (!valid) return false;
    this.data = valid;
    this.saveLocalOnly();
    return true;
  }

  getBest(mode: ModeId): number {
    return this.data.bestScores[mode] ?? 0;
  }

  submitScore(mode: ModeId, score: number): boolean {
    if (!Number.isFinite(score) || score <= this.getBest(mode)) return false;
    this.data.bestScores[mode] = Math.floor(score);
    this.save();
    return true;
  }

  commitRun(summary: RunSummary, now = Date.now()): RunOutcome {
    const outcome = applyRun(this.data.profile, summary, now);
    if (outcome.counted) this.save();
    return outcome;
  }

  checkLiveAchievements(summary: RunSummary, now = Date.now()): AchievementDef[] {
    const unlocked = evaluateLiveAchievements(this.data.profile, summary, now);
    if (unlocked.length > 0) this.save();
    return unlocked;
  }

  reset(): void {
    this.data = defaultSave();
    this.save();
  }

  setDifficulty(d: DifficultyId): void {
    this.setSettings({ difficulty: d });
  }

  setSettings(patch: Partial<Settings>): void {
    this.data.settings = { ...this.data.settings, ...patch };
    this.save();
  }

  refreshDailyMissions(now = Date.now()): boolean {
    const today = localDayKey(now);
    if (this.data.profile.dailyMissions.date === today) return false;
    this.data.profile.dailyMissions = sanitizeDailyMissions(this.data.profile.dailyMissions, now);
    this.save();
    return true;
  }

  claimMission(missionId: string, now = Date.now()): MissionClaimOutcome {
    const res = claimDailyMission(this.data.profile, missionId, now);
    if (res.ok) this.save();
    return res;
  }

  claimAllMissions(now = Date.now()): MissionClaimOutcome {
    const res = claimAllDailyMissions(this.data.profile, now);
    if (res.ok) this.save();
    return res;
  }

  recordSessionHistory(entry: SessionHistoryEntry): void {
    appendSessionHistory(this.data.profile, entry);
    this.save();
  }
}
