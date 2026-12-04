import { User } from 'firebase/auth';
import { AudioEngine } from '../audio/AudioEngine';
import { SfxController } from '../audio/Sfx';
import {
  affordableCount,
  buy,
  buyGhostSlot,
  CATALOG,
  CosmeticCategory,
  cosmeticById,
  equip,
  ghostDefById,
  lookFor,
  MAX_GHOST_SLOTS,
  MIN_GHOST_SLOTS,
  sanitizeGhostLoadout,
  setGhostInSlot,
} from '../cosmetics/Cosmetics';
import { Look } from '../cosmetics/Look';
import { DIFFICULTIES, DifficultyId } from '../config/difficulty';
import { Effects } from '../effects/Effects';
import { isAdminAccount, loadCloudSave, signInWithGoogle, signOutUser, subscribeAuth, syncCloudSave } from '../firebase';
import { Direction } from '../game/Direction';
import { Game } from '../game/Game';
import { GameLoop } from '../game/GameLoop';
import { LevelResult, ModeId } from '../game/GameState';
import { GhostId } from '../maps/MapData';
import { Maze } from '../maps/Maze';
import { createRules, isModeUnlocked, MODES, WispKind } from '../modes/ModeRules';
import {
  dailyMissionById,
  defaultDailyMissions,
  sanitizeDailyMissions,
} from '../progress/DailyMissions';
import {
  ACHIEVEMENTS,
  AchievementDef,
  levelFromXp,
  MAX_LEVEL,
  MissionClaimOutcome,
  RunOutcome,
  RunSummary,
  titleForLevel,
  xpForLevel,
} from '../progress/Progress';
import { CanvasRenderer, Renderer } from '../render/CanvasRenderer';
import { GLRenderer } from '../render/gl/GLRenderer';
import { browserStorage, SaveData, SaveStore } from '../storage/SaveStore';
import { InputController } from './Input';

export type ScreenId =
  | 'title'
  | 'pause'
  | 'victory'
  | 'gameover'
  | 'sessionSummary'
  | 'settings'
  | 'profile'
  | 'missions'
  | 'shop'
  | 'admin'
  | null;

export interface AuthSnapshot {
  ready: boolean;
  uid: string | null;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  isAdmin: boolean;
  busy: boolean;
  syncing: boolean;
}

export interface HudSnapshot {
  score: number;
  best: number;
  level: number;
  levelLabel: string;
  dots: number;
  showDots: boolean;
  lives: number;
  usesLives: boolean;
  powerPct: number;
  comboChain: number;
  extra: { label: string; value: string; warn?: boolean } | null;
  beacon: { flame: number; slowTimer: number; carried: WispKind[]; capacity: number } | null;
}

export interface VictorySnapshot {
  title: string;
  button: string;
  score: number;
  dots: number;
  ghosts: number;
  timeSeconds: number;
  perfect: boolean;
}

export interface GameOverSnapshot {
  title: string;
  score: number;
  best: number;
  isBest: boolean;
  levelLabel: string;
  level: number;
  ghosts: number;
  timeSeconds: number;
  dotsCleared: number;
  extra: { label: string; value: string } | null;
  outcome: RunOutcome | null;
  affordable: number;
}

export interface LastRunSummarySnapshot {
  mode: ModeId;
  modeName: string;
  modeWall: string;
  difficulty: DifficultyId;
  title: string;
  score: number;
  best: number;
  isBest: boolean;
  level: number;
  levelLabel: string;
  dotsCleared: number;
  ghostsCaptured: number;
  timePlayedSec: number;
  extra: { label: string; value: string } | null;
  outcome: RunOutcome | null;
  endedReason: 'gameover' | 'quit';
}

export interface SessionSummarySnapshot {
  runsCount: number;
  totalPoints: number;
  totalGhostsCaptured: number;
  totalTimePlayedSec: number;
  bestRunScore: number;
  lastRun: LastRunSummarySnapshot | null;
}

export interface AchievementPopup {
  achievement: AchievementDef;
  key: number;
}

export interface UIState {
  screen: ScreenId;
  inGame: boolean;
  paused: boolean;
  settingsReturn: 'title' | 'pause';
  save: SaveData;
  recoveredFromCorruption: boolean;
  glSupported: boolean;
  glFailed: boolean;
  effectiveReduced: boolean;
  hud: HudSnapshot;
  victory: VictorySnapshot | null;
  gameOver: GameOverSnapshot | null;
  session: SessionSummarySnapshot;
  pauseInfo: string;
  banner: { modeId: ModeId; name: string; tag: string; key: number } | null;
  toast: string | null;
  achievementPopup: AchievementPopup | null;
  look: Look;
  auth: AuthSnapshot;
}

export class PacGameController {
  readonly save = new SaveStore(browserStorage());
  readonly input = new InputController();
  readonly audio = new AudioEngine();
  readonly sfx = new SfxController(this.audio);
  readonly fx = new Effects();

  private classic: CanvasRenderer | null = null;
  private glRenderer: GLRenderer | null = null;
  private renderer: Renderer | null = null;
  private stageEl: HTMLElement | null = null;
  private glCanvasEl: HTMLCanvasElement | null = null;
  private glOverlayEl: HTMLCanvasElement | null = null;

  private loop: GameLoop;
  private game: Game | null = null;
  private attachedMaze: Maze | null = null;
  private glSupported = GLRenderer.isSupported();
  private glFailed = false;
  private inGame = false;
  private paused = false;
  private runCommitted = true;
  private runDifficulty: DifficultyId = 'normal';
  private screen: ScreenId = 'title';
  private settingsReturn: 'title' | 'pause' = 'title';
  private lastFrame = 0;
  private reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  private shownScore = 0;
  private bannerKey = 0;
  private banner: { modeId: ModeId; name: string; tag: string; key: number } | null = null;
  private bannerTimer = 0;
  private toastQueue: string[] = [];
  private activeToast: string | null = null;
  private toastTimer = 0;
  private achievementQueue: AchievementDef[] = [];
  private activeAchievementPopup: AchievementPopup | null = null;
  private achievementTimer = 0;
  private achievementKey = 0;
  private liveAchAccum = 0;
  private notifiedMissionsThisRun = new Set<string>();
  private victorySnap: VictorySnapshot | null = null;
  private gameOverSnap: GameOverSnapshot | null = null;
  private sessionRunsCount = 0;
  private sessionTotalPoints = 0;
  private sessionTotalGhosts = 0;
  private sessionTotalTimeSec = 0;
  private sessionBestScore = 0;
  private sessionLastRun: LastRunSummarySnapshot | null = null;
  private look: Look;
  private listeners = new Set<(state: UIState) => void>();
  private resizeObserver: ResizeObserver | null = null;
  private swipeCleanup: (() => void) | null = null;
  private hudCacheKey = '';
  private cachedState: UIState | null = null;
  private currentUser: User | null = null;
  private authReady = false;
  private authBusy = false;
  private cloudSyncing = false;
  private cloudSyncTimer = 0;
  private unsubAuth: (() => void) | null = null;

  constructor() {
    this.save.load();
    const lvl = levelFromXp(this.save.data.profile.xp).level;
    if (!isModeUnlocked(this.save.data.settings.mode, lvl)) {
      this.save.setSettings({ mode: 'classic' });
    }
    this.save.onSave = () => this.scheduleCloudSync();
    this.unsubAuth = subscribeAuth((user) => {
      void this.handleAuthChanged(user);
    });
    this.look = lookFor(this.save.data.profile);
    this.loop = new GameLoop(
      (dt) => this.game?.update(dt),
      (alpha, now) => this.frame(alpha, now),
    );
  }

  subscribe(fn: (state: UIState) => void): () => void {
    this.listeners.add(fn);
    fn(this.getState());
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emitState(): void {
    this.cachedState = null;
    const snap = this.getState();
    for (const fn of this.listeners) fn(snap);
  }

  get effectiveReduced(): boolean {
    return this.save.data.settings.effects === 'reduced' || this.reducedMotionQuery.matches;
  }

  getState(): UIState {
    if (this.cachedState) return this.cachedState;
    const g = this.game;
    const bestMode = g ? g.rules.id : this.save.data.settings.mode;
    const bestSaved = this.save.getBest(bestMode);
    const bState = g ? g.rules.beaconState() : null;
    const hud: HudSnapshot = g
      ? {
          score: this.shownScore,
          best: Math.max(bestSaved, this.shownScore),
          level: g.level,
          levelLabel: g.rules.info.levelLabel,
          dots: g.dotsRemaining,
          showDots: g.rules.showDots,
          lives: g.lives,
          usesLives: g.rules.usesLives,
          powerPct: g.frightActive && g.frightDuration > 0 ? Math.round((g.frightTimer / g.frightDuration) * 100) : 0,
          comboChain: g.comboChain,
          extra: g.rules.hud(g),
          beacon: bState
            ? {
                flame: bState.flame,
                slowTimer: bState.slowTimer,
                carried: [...bState.carried],
                capacity: bState.capacity,
              }
            : null,
        }
      : {
          score: 0,
          best: bestSaved,
          level: 1,
          levelLabel: 'Level',
          dots: 244,
          showDots: true,
          lives: 3,
          usesLives: true,
          powerPct: 0,
          comboChain: 0,
          extra: null,
          beacon: null,
        };

    this.cachedState = {
      screen: this.screen,
      inGame: this.inGame,
      paused: this.paused,
      settingsReturn: this.settingsReturn,
      save: { ...this.save.data, settings: { ...this.save.data.settings }, profile: { ...this.save.data.profile } },
      recoveredFromCorruption: this.save.recoveredFromCorruption,
      glSupported: this.glSupported,
      glFailed: this.glFailed,
      effectiveReduced: this.effectiveReduced,
      hud,
      victory: this.victorySnap,
      gameOver: this.gameOverSnap,
      session: {
        runsCount: this.sessionRunsCount,
        totalPoints: this.sessionTotalPoints,
        totalGhostsCaptured: this.sessionTotalGhosts,
        totalTimePlayedSec: this.sessionTotalTimeSec,
        bestRunScore: this.sessionBestScore,
        lastRun: this.sessionLastRun,
      },
      pauseInfo: g
        ? `${g.rules.info.name} · ${g.rules.info.levelLabel} ${g.level} · ${g.score.toLocaleString()} pts`
        : '',
      banner: this.banner,
      toast: this.activeToast,
      achievementPopup: this.activeAchievementPopup,
      look: this.look,
      auth: {
        ready: this.authReady,
        uid: this.currentUser?.uid ?? null,
        email: this.currentUser?.email ?? null,
        displayName: this.currentUser?.displayName ?? null,
        photoURL: this.currentUser?.photoURL ?? null,
        emailVerified: Boolean(this.currentUser?.emailVerified),
        isAdmin: isAdminAccount(this.currentUser),
        busy: this.authBusy,
        syncing: this.cloudSyncing,
      },
    };
    return this.cachedState;
  }

  mountCanvases(
    stageEl: HTMLElement,
    classicCanvas: HTMLCanvasElement,
    glCanvas: HTMLCanvasElement,
    glOverlay: HTMLCanvasElement,
  ): () => void {
    this.stageEl = stageEl;
    this.glCanvasEl = glCanvas;
    this.glOverlayEl = glOverlay;
    this.classic = new CanvasRenderer(classicCanvas);
    this.classic.setEffects(this.fx);
    this.classic.setLook(this.look);
    this.classic.setGhostEmotes(this.save.data.settings.ghostEmotes);
    this.renderer = this.classic;

    this.input.attachKeyboard();
    this.swipeCleanup = this.input.attachSwipe(stageEl);
    this.input.onPause = () => {
      if (this.screen === 'settings') this.setScreen(this.settingsReturn);
      else if (
        this.screen === 'shop' ||
        this.screen === 'profile' ||
        this.screen === 'missions' ||
        this.screen === 'admin' ||
        this.screen === 'sessionSummary'
      ) {
        this.setScreen('title');
      }
      else if (this.paused) this.resume();
      else if (this.inGame) this.pause();
    };

    const unlock = () => {
      this.audio.unlock();
      if (this.audio.running) {
        for (const t of ['pointerdown', 'keydown', 'touchend']) window.removeEventListener(t, unlock, true);
      }
    };
    for (const t of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(t, unlock, true);

    this.resizeObserver = new ResizeObserver(() => this.fit());
    this.resizeObserver.observe(stageEl);
    const onResize = () => this.fit();
    const onVis = () => {
      if (document.hidden) this.pause();
    };
    const onMotion = () => this.applySettings();
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVis);
    this.reducedMotionQuery.addEventListener?.('change', onMotion);

    this.applySettings();
    this.applyLook();

    return () => {
      this.loop.stop();
      this.sfx.stop();
      this.sfx.unbind();
      this.fx.unbind();
      this.input.dispose();
      this.swipeCleanup?.();
      this.resizeObserver?.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      this.reducedMotionQuery.removeEventListener?.('change', onMotion);
      window.clearTimeout(this.bannerTimer);
      window.clearTimeout(this.toastTimer);
      window.clearTimeout(this.achievementTimer);
      window.clearTimeout(this.cloudSyncTimer);
      this.unsubAuth?.();
      this.unsubAuth = null;
      this.classic?.dispose();
      this.glRenderer?.dispose();
    };
  }

  private frame(alpha: number, now: number): void {
    const dt = Math.min(0.05, Math.max(0, now - this.lastFrame));
    this.lastFrame = now;
    const g = this.game;
    if (g && !this.loop.paused) {
      this.fx.update(dt, g);
      this.sfx.update(g);
      this.liveAchAccum += dt;
      if (this.liveAchAccum >= 0.25) {
        this.liveAchAccum = 0;
        this.evaluateLiveAchievements();
      }
    }
    this.renderer?.render(alpha, now);

    if (g) {
      if (g.score < this.shownScore) this.shownScore = g.score;
      else if (this.shownScore < g.score) {
        this.shownScore += Math.max(1, Math.ceil((g.score - this.shownScore) * 0.32));
      }
      const extra = g.rules.hud(g);
      const bState = g.rules.beaconState();
      const bKey = bState
        ? `${Math.round(bState.flame)}|${bState.slowTimer > 0 ? 1 : 0}|${bState.carried.join(',')}`
        : '';
      const pct = g.frightActive && g.frightDuration > 0 ? Math.round((g.frightTimer / g.frightDuration) * 100) : 0;
      const key = `${this.shownScore}|${g.level}|${g.dotsRemaining}|${g.lives}|${pct}|${g.comboChain}|${extra?.value ?? ''}|${extra?.warn ? 1 : 0}|${bKey}`;
      if (key !== this.hudCacheKey) {
        this.hudCacheKey = key;
        this.emitState();
      }
    }
  }

  fit(): void {
    if (!this.inGame || !this.stageEl || !this.renderer) return;
    const w = this.stageEl.clientWidth - 12;
    const h = this.stageEl.clientHeight - 12;
    if (w < 50 || h < 50) return;
    this.renderer.resize(w, h);
  }

  applySettings(): void {
    const s = this.save.data.settings;
    this.audio.setVolumes({ sfx: s.sfxVolume, music: s.musicVolume, muted: s.muted });
    this.fx.reduced = this.effectiveReduced;
    this.classic?.setGhostEmotes(s.ghostEmotes);
    this.glRenderer?.setGhostEmotes(s.ghostEmotes);
    this.applyGraphics();
    this.emitState();
  }

  private applyGraphics(): void {
    const want = this.save.data.settings.graphics;
    const usable = this.glSupported && !this.glFailed;
    if (want === '3d' && usable && !this.glRenderer && this.glCanvasEl && this.glOverlayEl) {
      try {
        const gl = new GLRenderer(this.glCanvasEl, this.glOverlayEl);
        gl.setEffects(this.fx);
        gl.setLook(this.look);
        gl.setGhostEmotes(this.save.data.settings.ghostEmotes);
        gl.onContextLost = () => {
          this.glFailed = true;
          this.applyGraphics();
          this.emitState();
        };
        this.glRenderer = gl;
      } catch {
        this.glFailed = true;
      }
    }
    const useGl = want === '3d' && this.glSupported && !this.glFailed && this.glRenderer !== null;
    const next = useGl ? this.glRenderer! : this.classic;
    if (next && next !== this.renderer) {
      this.renderer = next;
      next.setEffects(this.fx);
      next.setLook(this.look);
      next.setGhostEmotes(this.save.data.settings.ghostEmotes);
      if (this.game) next.attach(this.game);
      this.fit();
    }
  }

  applyLook(): void {
    this.look = lookFor(this.save.data.profile);
    this.fx.setTrailKind(this.look.trail.kind);
    this.fx.setPacVariant(this.look.pac.variant);
    this.fx.setMapColor(this.look.maze?.wall ?? MODES[this.save.data.settings.mode].wall);
    this.classic?.setLook(this.look);
    this.glRenderer?.setLook(this.look);
    const root = document.documentElement.style;
    root.setProperty('--pac', this.look.pac.rainbow ? '#ffffff' : this.look.pac.color);
    root.setProperty(
      '--pac-bg',
      this.look.pac.rainbow
        ? 'conic-gradient(#ff4a4a, #ffe94a, #4aff7a, #4ab8ff, #c04aff, #ff4a4a)'
        : this.look.pac.color,
    );
    this.emitState();
  }

  // ------------------------------------------------------------------ Actions
  playUiSound(kind: 'click' | 'confirm' | 'unlock' | 'whoosh' = 'click'): void {
    this.audio.unlock();
    this.audio.play(kind);
  }

  playPortalSound(kind: 'enter' | 'exit'): void {
    if (this.screen !== 'shop' || this.save.data.settings.muted || !this.audio.running) return;
    this.audio.play(kind === 'enter' ? 'portalEnter' : 'portalExit');
  }

  setMode(mode: ModeId): void {
    const lvl = levelFromXp(this.save.data.profile.xp).level;
    if (!isModeUnlocked(mode, lvl)) {
      this.audio.unlock();
      this.audio.play('penalty');
      this.toast(`Unlock ${MODES[mode].name} at Level ${MODES[mode].unlockLevel ?? 5}`);
      return;
    }
    this.playUiSound(mode === 'cube' ? 'whoosh' : 'click');
    this.save.setSettings({ mode });
    this.fx.setMapColor(this.look.maze?.wall ?? MODES[mode].wall);
    this.emitState();
  }

  setDifficulty(difficulty: DifficultyId): void {
    this.playUiSound('click');
    this.save.setDifficulty(difficulty);
    this.emitState();
  }

  updateSettings(patch: Partial<SaveData['settings']>): void {
    this.save.setSettings(patch);
    this.applySettings();
  }

  previewSfx(): void {
    this.audio.unlock();
    this.audio.play('fruit');
  }

  previewAmbience(): void {
    if (this.inGame) return;
    this.audio.unlock();
    this.audio.setLoop('siren', 0.4);
    window.setTimeout(() => {
      if (!this.inGame) this.audio.setLoop(null);
    }, 700);
  }

  resetSavedData(): void {
    window.clearTimeout(this.achievementTimer);
    this.achievementTimer = 0;
    this.achievementQueue = [];
    this.activeAchievementPopup = null;
    this.save.reset();
    this.applySettings();
    this.applyLook();
    this.toast('Saved data erased');
    this.emitState();
  }

  setScreen(screen: ScreenId, settingsReturn?: 'title' | 'pause'): void {
    if (screen === 'admin' && !this.isAdmin()) {
      this.toast('Admin access restricted');
      return;
    }
    if (screen === 'missions' || screen === 'title' || screen === 'profile') {
      this.save.refreshDailyMissions();
    }
    if (settingsReturn) this.settingsReturn = settingsReturn;
    this.screen = screen;
    if (screen !== null) this.banner = null;
    this.emitState();
  }

  claimDailyMission(missionId: string): void {
    const res = this.save.claimMission(missionId);
    this.handleMissionClaimOutcome(res);
  }

  claimAllDailyMissions(): void {
    const res = this.save.claimAllMissions();
    this.handleMissionClaimOutcome(res);
  }

  private handleMissionClaimOutcome(res: MissionClaimOutcome): void {
    if (!res.ok) return;
    this.playUiSound('unlock');
    const title = res.missions.length === 1 ? res.missions[0].name : `${res.missions.length} Daily Missions`;
    this.toast(`Claimed ${title}: +${res.xpGained} XP, +${res.coinsGained} coins`);
    if (res.levelUps.length > 0) {
      this.toast(`Level up! You are now level ${res.levelAfter}, ${titleForLevel(res.levelAfter)}`);
    }
    if (res.achievements.length > 0) {
      this.triggerAchievementPopups(res.achievements);
    }
    this.emitState();
  }

  // ------------------------------------------------------------------ Auth & Cloud Sync
  isAdmin(): boolean {
    return isAdminAccount(this.currentUser);
  }

  private async handleAuthChanged(user: User | null): Promise<void> {
    this.currentUser = user;
    this.authReady = true;
    if (!user || !user.emailVerified) {
      if (this.screen === 'admin') this.screen = 'title';
      this.emitState();
      return;
    }

    this.cloudSyncing = true;
    this.emitState();
    try {
      const cloudDoc = await loadCloudSave(user.uid);
      if (cloudDoc) {
        if (this.save.replaceFromCloud(cloudDoc)) {
          const lvl = levelFromXp(this.save.data.profile.xp).level;
          if (!isModeUnlocked(this.save.data.settings.mode, lvl)) {
            this.save.setSettings({ mode: 'classic' });
          }
          this.applySettings();
          this.applyLook();
        }
      } else {
        await syncCloudSave(user, this.save.data);
      }
    } catch (err) {
      console.error('Cloud save sync failed:', err);
      this.toast('Cloud sync unavailable right now');
    } finally {
      this.cloudSyncing = false;
      this.emitState();
    }
  }

  private scheduleCloudSync(): void {
    const user = this.currentUser;
    if (!user || !user.emailVerified) return;
    window.clearTimeout(this.cloudSyncTimer);
    this.cloudSyncTimer = window.setTimeout(() => {
      void this.flushCloudSync();
    }, 350);
  }

  private async flushCloudSync(): Promise<void> {
    const user = this.currentUser;
    if (!user || !user.emailVerified) return;
    this.cloudSyncing = true;
    this.emitState();
    try {
      await syncCloudSave(user, this.save.data);
    } catch (err) {
      console.error('Cloud save write failed:', err);
    } finally {
      this.cloudSyncing = false;
      this.emitState();
    }
  }

  async signIn(): Promise<void> {
    if (this.authBusy) return;
    this.playUiSound('click');
    this.authBusy = true;
    this.emitState();
    try {
      const user = await signInWithGoogle();
      this.toast(`Signed in as ${user.email ?? user.displayName ?? 'Player'}`);
    } catch (err) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        this.toast('Google sign-in failed');
      }
    } finally {
      this.authBusy = false;
      this.emitState();
    }
  }

  async signOut(): Promise<void> {
    if (this.authBusy) return;
    this.playUiSound('click');
    this.authBusy = true;
    this.emitState();
    try {
      await signOutUser();
      if (this.screen === 'admin') this.screen = 'title';
      this.toast('Signed out');
    } catch {
      this.toast('Could not sign out');
    } finally {
      this.authBusy = false;
      this.emitState();
    }
  }

  // ------------------------------------------------------------------ Admin Actions (sodaghost30@gmail.com only)
  private normalizeProfileAfterAdminEdit(): void {
    const p = this.save.data.profile;
    const lvl = levelFromXp(p.xp).level;
    const ghostLoadout = sanitizeGhostLoadout(p.ghostSlots, p.ghostLineup, lvl);
    p.ghostSlots = ghostLoadout.ghostSlots;
    p.ghostLineup = ghostLoadout.ghostLineup;
    if (!isModeUnlocked(this.save.data.settings.mode, lvl)) {
      this.save.data.settings.mode = 'classic';
    }
    this.save.save();
    this.applySettings();
    this.applyLook();
  }

  adminGiveCoins(delta: number): void {
    if (!this.isAdmin()) return;
    const add = Math.floor(Number(delta));
    if (!Number.isFinite(add) || add <= 0) return;
    const p = this.save.data.profile;
    p.coins = Math.min(1_000_000_000, p.coins + add);
    this.playUiSound('unlock');
    this.save.save();
    this.toast(`Admin: +${add.toLocaleString()} coins`);
    this.emitState();
  }

  adminSetCoins(amount: number): void {
    if (!this.isAdmin()) return;
    const val = Math.floor(Number(amount));
    if (!Number.isFinite(val) || val < 0) return;
    this.save.data.profile.coins = Math.min(1_000_000_000, Math.max(0, val));
    this.playUiSound('confirm');
    this.save.save();
    this.toast(`Admin: Coins set to ${this.save.data.profile.coins.toLocaleString()}`);
    this.emitState();
  }

  adminGiveLevels(delta: number): void {
    if (!this.isAdmin()) return;
    const add = Math.floor(Number(delta));
    if (!Number.isFinite(add) || add === 0) return;
    const cur = levelFromXp(this.save.data.profile.xp).level;
    this.adminSetLevel(cur + add);
  }

  adminSetLevel(targetLevel: number): void {
    if (!this.isAdmin()) return;
    const raw = Math.floor(Number(targetLevel));
    if (!Number.isFinite(raw)) return;
    const clamped = Math.min(MAX_LEVEL, Math.max(1, raw));
    this.save.data.profile.xp = xpForLevel(clamped);
    this.playUiSound('unlock');
    this.normalizeProfileAfterAdminEdit();
    this.toast(`Admin: Level set to ${clamped}`);
  }

  adminUnlockCosmetic(id: string, alsoEquip = false): void {
    if (!this.isAdmin()) return;
    const item = cosmeticById(id);
    if (!item) return;
    const p = this.save.data.profile;
    if (item.price > 0 && !p.owned.includes(id)) {
      p.owned.push(id);
    }
    if (item.requires?.achievement && p.achievements[item.requires.achievement] === undefined) {
      p.achievements[item.requires.achievement] = Date.now();
    }
    if (item.category === 'trail' && item.matchedPacId) {
      const pacItem = cosmeticById(item.matchedPacId);
      if (pacItem && pacItem.price > 0 && !p.owned.includes(pacItem.id)) {
        p.owned.push(pacItem.id);
      }
      if (pacItem?.requires?.achievement && p.achievements[pacItem.requires.achievement] === undefined) {
        p.achievements[pacItem.requires.achievement] = Date.now();
      }
    }
    if (alsoEquip) {
      equip(p, id);
    }
    this.playUiSound('unlock');
    this.normalizeProfileAfterAdminEdit();
    this.toast(`Admin: Unlocked ${item.name}`);
  }

  adminUnlockAchievement(id: string): void {
    if (!this.isAdmin()) return;
    const ach = ACHIEVEMENTS.find((a) => a.id === id);
    if (!ach) return;
    const p = this.save.data.profile;
    if (p.achievements[id] === undefined) {
      p.achievements[id] = Date.now();
    }
    this.playUiSound('unlock');
    this.save.save();
    this.toast(`Admin: Unlocked achievement "${ach.name}"`);
    this.emitState();
  }

  adminSetGhostSlots(slots: number): void {
    if (!this.isAdmin()) return;
    const clamped = Math.min(MAX_GHOST_SLOTS, Math.max(MIN_GHOST_SLOTS, Math.floor(slots)));
    this.save.data.profile.ghostSlots = clamped;
    this.playUiSound('unlock');
    this.normalizeProfileAfterAdminEdit();
    this.toast(`Admin: Ghost slots set to ${clamped}`);
  }

  adminUnlockAllCosmetics(): void {
    if (!this.isAdmin()) return;
    const p = this.save.data.profile;
    const now = Date.now();
    for (const item of CATALOG) {
      if (item.price > 0 && !p.owned.includes(item.id)) {
        p.owned.push(item.id);
      }
      if (item.requires?.achievement && p.achievements[item.requires.achievement] === undefined) {
        p.achievements[item.requires.achievement] = now;
      }
    }
    if (levelFromXp(p.xp).level < 10) {
      p.xp = xpForLevel(10);
    }
    this.playUiSound('unlock');
    this.normalizeProfileAfterAdminEdit();
    this.toast('Admin: All shop cosmetics unlocked');
  }

  adminUnlockAllAchievements(): void {
    if (!this.isAdmin()) return;
    const p = this.save.data.profile;
    const now = Date.now();
    for (const a of ACHIEVEMENTS) {
      if (p.achievements[a.id] === undefined) {
        p.achievements[a.id] = now;
      }
    }
    this.playUiSound('unlock');
    this.save.save();
    this.toast('Admin: All achievements unlocked');
    this.emitState();
  }

  adminUnlockEverything(): void {
    if (!this.isAdmin()) return;
    const p = this.save.data.profile;
    const now = Date.now();
    p.xp = Math.max(p.xp, xpForLevel(MAX_LEVEL));
    for (const a of ACHIEVEMENTS) {
      if (p.achievements[a.id] === undefined) {
        p.achievements[a.id] = now;
      }
    }
    for (const item of CATALOG) {
      if (item.price > 0 && !p.owned.includes(item.id)) {
        p.owned.push(item.id);
      }
    }
    p.ghostSlots = MAX_GHOST_SLOTS;
    this.playUiSound('unlock');
    this.normalizeProfileAfterAdminEdit();
    this.toast('Admin: Everything unlocked');
  }

  adminCompleteDailyMissions(): void {
    if (!this.isAdmin()) return;
    const p = this.save.data.profile;
    p.dailyMissions = sanitizeDailyMissions(p.dailyMissions);
    for (const entry of p.dailyMissions.missions) {
      const def = dailyMissionById(entry.id);
      if (def) entry.progress = def.target;
    }
    this.playUiSound('unlock');
    this.save.save();
    this.toast('Admin: All daily missions completed (ready to claim)');
    this.emitState();
  }

  adminResetDailyMissions(): void {
    if (!this.isAdmin()) return;
    this.save.data.profile.dailyMissions = defaultDailyMissions();
    this.playUiSound('confirm');
    this.save.save();
    this.toast('Admin: Daily missions reset');
    this.emitState();
  }

  buyOrEquipCosmetic(id: string): void {
    const p = this.save.data.profile;
    const item = cosmeticById(id);
    if (!item) return;
    const isOwned = item.price === 0 || p.owned.includes(id);
    if (!isOwned) {
      const r = buy(p, id);
      if (!r.ok) {
        this.toast(r.reason === 'coins' ? 'Not enough coins' : r.reason === 'locked' ? 'Still locked' : 'Cannot buy that');
        this.emitState();
        return;
      }
      equip(p, id);
      this.playUiSound('unlock');
      this.toast(`Bought and equipped ${item.name}`);
    } else {
      equip(p, id);
      this.playUiSound('confirm');
      this.toast(`Equipped ${item.name}`);
    }
    this.save.save();
    this.applyLook();
  }

  buyExtraGhostSlot(): void {
    const p = this.save.data.profile;
    const r = buyGhostSlot(p);
    if (!r.ok) {
      this.toast(r.reason === 'maxed' ? 'All 6 ghost slots unlocked' : 'Not enough coins');
      this.emitState();
      return;
    }
    this.save.save();
    this.playUiSound('unlock');
    this.toast(`Unlocked Slot ${r.slotIndex + 1} · ${ghostDefById(r.added).name} added`);
    this.applyLook();
  }

  assignGhostSlot(slotIndex: number, ghostId: GhostId): void {
    const p = this.save.data.profile;
    const def = ghostDefById(ghostId);
    const lvl = levelFromXp(p.xp).level;
    if (def.unlockLevel && lvl < def.unlockLevel) {
      this.audio.unlock();
      this.audio.play('penalty');
      this.toast(`Unlock ${def.name} at Level ${def.unlockLevel}`);
      return;
    }
    if (!setGhostInSlot(p, slotIndex, ghostId)) return;
    this.save.save();
    this.playUiSound('confirm');
    this.toast(`Slot ${slotIndex + 1}: ${def.name}`);
    this.applyLook();
  }

  // ------------------------------------------------------------------ Run lifecycle
  startRun(): void {
    const s = this.save.data.settings;
    const lvl = levelFromXp(this.save.data.profile.xp).level;
    if (!isModeUnlocked(s.mode, lvl)) {
      this.audio.unlock();
      this.audio.play('penalty');
      this.toast(`Unlock ${MODES[s.mode].name} at Level ${MODES[s.mode].unlockLevel ?? 5}`);
      return;
    }
    this.audio.unlock();
    this.audio.resume();
    if (this.look.ghostChaos) {
      this.applyLook();
    }
    this.game?.events.clear();
    const cubeAwareInput = {
      getDesired: () => {
        const raw = this.input.getDesired();
        if (raw !== null && this.game?.maze.isCube && this.renderer?.mapCubeInput) {
          return this.renderer.mapCubeInput(raw, this.game);
        }
        return raw;
      },
    };
    const game = new Game({
      difficulty: s.difficulty,
      seed: (Date.now() & 0x7fffffff) >>> 0,
      input: cubeAwareInput,
      mode: s.mode,
      ghostLineup: this.save.data.profile.ghostLineup,
      readyDuration: this.audio.getReadyDuration(),
    });
    this.game = game;
    this.shownScore = 0;
    this.hudCacheKey = '';
    this.runCommitted = false;
    this.liveAchAccum = 0;
    this.notifiedMissionsThisRun.clear();
    this.runDifficulty = s.difficulty;
    this.victorySnap = null;
    this.gameOverSnap = null;

    game.events.on('levelComplete', (r) => this.onLevelComplete(r));
    game.events.on('gameOver', () => this.onGameOver());
    game.events.on('levelStart', () => this.onLevelStart());
    game.events.on('death', () => this.haptic([60, 40, 140]));
    game.events.on('ghostEaten', () => {
      this.haptic(28);
      this.evaluateLiveAchievements();
    });
    game.events.on('boomExplode', () => {
      this.haptic([70, 30, 110]);
      this.evaluateLiveAchievements();
    });
    game.events.on('pellet', () => this.haptic(14));
    game.events.on('phase', ({ phase }) => {
      if (phase === 'levelClear') this.evaluateLiveAchievements();
      if (phase === 'ready' && this.look.ghostChaos) this.applyLook();
    });

    this.fx.bind(game);
    this.fx.setMapColor(this.look.maze?.wall ?? MODES[s.mode].wall);
    this.sfx.bind(game);
    this.audio.playReady((dur) => {
      if (this.game === game) game.syncReadyDuration(dur);
    });
    this.input.clear();

    this.inGame = true;
    this.paused = false;
    this.screen = null;
    this.renderer?.attach(game);
    this.attachedMaze = game.maze;
    this.showBanner(game);
    this.loop.paused = false;
    this.lastFrame = performance.now() / 1000;
    this.loop.start();
    this.emitState();
    requestAnimationFrame(() => this.fit());
  }

  private showBanner(g: Game): void {
    window.clearTimeout(this.bannerTimer);
    if (g.rules.id === 'classic') {
      this.banner = null;
      return;
    }
    this.banner = {
      modeId: g.rules.id,
      name: g.rules.info.name,
      tag: g.rules.info.tagline,
      key: ++this.bannerKey,
    };
    this.bannerTimer = window.setTimeout(() => {
      this.banner = null;
      this.emitState();
    }, 2600);
  }

  private finishRun(): boolean {
    const g = this.game;
    if (!g) return false;
    return this.save.submitScore(g.rules.id, g.score);
  }

  private buildRunSummary(g: Game): RunSummary {
    return {
      mode: g.rules.id,
      difficulty: this.runDifficulty,
      score: g.score,
      level: g.level,
      durationSec: g.stats.playTime,
      stats: { ...g.stats },
    };
  }

  private evaluateLiveAchievements(): void {
    const g = this.game;
    if (!g || this.runCommitted) return;
    const summary = this.buildRunSummary(g);
    const unlocked = this.save.checkLiveAchievements(summary);
    if (unlocked.length > 0) this.triggerAchievementPopups(unlocked);

    if (summary.durationSec >= 5) {
      const dm = sanitizeDailyMissions(this.save.data.profile.dailyMissions);
      for (const m of dm.missions) {
        if (m.claimed || this.notifiedMissionsThisRun.has(m.id)) continue;
        const def = dailyMissionById(m.id);
        if (!def || m.progress >= def.target) continue;
        const delta = Math.max(0, Math.floor(def.deltaFromRun(summary)));
        if (m.progress + delta >= def.target) {
          this.notifiedMissionsThisRun.add(m.id);
          this.toast(`Daily Mission ready: ${def.name} (+${def.coins} coins, +${def.xp} XP)`);
        }
      }
    }
  }

  private commitRun(): RunOutcome | null {
    const g = this.game;
    if (!g || this.runCommitted) return null;
    this.runCommitted = true;
    return this.save.commitRun(this.buildRunSummary(g));
  }

  private announce(o: RunOutcome | null): void {
    if (!o || !o.counted) return;
    if (o.rewards.xp > 0) this.toast(`Run saved: +${o.rewards.xp} XP, +${o.coinsGained} coins`);
    if (o.levelUps.length) this.toast(`Level up! You are now level ${o.levelAfter}, ${titleForLevel(o.levelAfter)}`);
    if (o.completedMissions.length > 0) {
      this.toast(
        o.completedMissions.length === 1
          ? `Daily Mission ready to claim: ${o.completedMissions[0].name}`
          : `${o.completedMissions.length} Daily Missions ready to claim!`,
      );
    }
    if (o.achievements.length > 0) this.triggerAchievementPopups(o.achievements);
  }

  pause(): void {
    const g = this.game;
    if (!this.inGame || this.paused || !g) return;
    if (g.phase === 'levelComplete' || g.phase === 'gameOver') return;
    this.paused = true;
    this.loop.pause();
    this.input.clear();
    this.sfx.stop();
    this.audio.suspend();
    this.screen = 'pause';
    this.emitState();
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.input.clear();
    this.audio.resume();
    this.loop.resume();
    this.lastFrame = performance.now() / 1000;
    this.screen = null;
    this.emitState();
  }

  private recordSessionRun(
    g: Game,
    isBest: boolean,
    outcome: RunOutcome | null,
    endedReason: 'gameover' | 'quit',
  ): void {
    const end = g.rules.gameOver(g);
    this.sessionRunsCount += 1;
    this.sessionTotalPoints += g.score;
    this.sessionTotalGhosts += g.stats.ghostsEaten;
    this.sessionTotalTimeSec += g.stats.playTime;
    this.sessionBestScore = Math.max(this.sessionBestScore, g.score);
    this.sessionLastRun = {
      mode: g.rules.id,
      modeName: g.rules.info.name,
      modeWall: g.rules.info.wall,
      difficulty: this.runDifficulty,
      title: endedReason === 'gameover' ? end.title : 'Session Ended',
      score: g.score,
      best: this.save.getBest(g.rules.id),
      isBest,
      level: g.level,
      levelLabel: g.rules.info.levelLabel,
      dotsCleared: g.stats.dots + g.stats.pellets,
      ghostsCaptured: g.stats.ghostsEaten,
      timePlayedSec: g.stats.playTime,
      extra: end.extra,
      outcome,
      endedReason,
    };
    if (endedReason === 'gameover' || g.stats.playTime > 0 || g.score > 0) {
      this.save.recordSessionHistory({
        score: Math.max(0, Math.floor(g.score)),
        ghosts: Math.max(0, Math.floor(g.stats.ghostsEaten)),
        timeSec: Math.max(0, Math.round(g.stats.playTime * 10) / 10),
        mode: g.rules.id,
        level: Math.max(1, Math.floor(g.level)),
        endedAt: Date.now(),
      });
    }
  }

  restartRun(): void {
    const g = this.game;
    const shouldRecord = Boolean(g && !this.runCommitted);
    const isBest = this.finishRun();
    const outcome = this.commitRun();
    if (shouldRecord && g) {
      this.recordSessionRun(g, isBest, outcome, 'quit');
    }
    this.announce(outcome);
    this.startRun();
  }

  endSession(): void {
    this.playUiSound('click');
    this.quitToMenu('sessionSummary');
  }

  quitToMenu(openScreen: ScreenId = 'title'): void {
    const g = this.game;
    const shouldRecord = Boolean(g && !this.runCommitted);
    const isBest = this.finishRun();
    const outcome = this.commitRun();
    if (shouldRecord && g) {
      this.recordSessionRun(g, isBest, outcome, 'quit');
    }
    this.sfx.stop();
    this.sfx.unbind();
    this.fx.unbind();
    this.audio.stopReady();
    this.audio.resume();
    this.loop.stop();
    this.loop.paused = false;
    this.inGame = false;
    this.paused = false;
    this.game?.events.clear();
    this.game = null;
    this.screen = openScreen;
    this.emitState();
    this.announce(outcome);
  }

  nextLevel(): void {
    const g = this.game;
    if (!g) return;
    g.startNextLevel(this.audio.getReadyDuration());
    this.fx.reset();
    this.audio.playReady((dur) => {
      if (this.game === g) g.syncReadyDuration(dur);
    });
    this.input.clear();
    this.victorySnap = null;
    this.screen = null;
    this.emitState();
  }

  private onLevelStart(): void {
    const g = this.game;
    if (!g || g.maze === this.attachedMaze) return;
    this.attachedMaze = g.maze;
    this.renderer?.attach(g);
    this.fit();
  }

  private onLevelComplete(r: LevelResult): void {
    this.finishRun();
    this.evaluateLiveAchievements();
    this.sfx.stop();
    const g = this.game!;
    const v = g.rules.victory(g, r);
    this.victorySnap = {
      title: v.title,
      button: v.button,
      score: r.score,
      dots: r.dots + r.pellets,
      ghosts: r.ghostsEaten,
      timeSeconds: r.timeSeconds,
      perfect: r.perfect,
    };
    this.screen = 'victory';
    this.emitState();
  }

  private onGameOver(): void {
    const g = this.game!;
    const isBest = this.finishRun();
    const outcome = this.commitRun();
    this.recordSessionRun(g, isBest, outcome, 'gameover');
    this.sfx.stop();
    const end = g.rules.gameOver(g);
    this.gameOverSnap = {
      title: end.title,
      score: g.score,
      best: this.save.getBest(g.rules.id),
      isBest,
      levelLabel: `${g.rules.info.levelLabel} reached`,
      level: g.level,
      ghosts: g.stats.ghostsEaten,
      timeSeconds: g.stats.playTime,
      dotsCleared: g.stats.dots + g.stats.pellets,
      extra: end.extra,
      outcome,
      affordable: affordableCount(this.save.data.profile),
    };
    this.screen = 'gameover';
    this.emitState();
    if (outcome?.counted && outcome.achievements.length > 0) {
      this.triggerAchievementPopups(outcome.achievements, 450);
    }
  }

  holdDpad(key: string, dir: Direction | null): void {
    this.input.holdPad(key, dir);
  }

  private haptic(pattern: number | number[]): void {
    if (this.fx.reduced) return;
    try {
      navigator.vibrate?.(pattern);
    } catch {
      // ignore
    }
  }

  toast(text: string): void {
    this.toastQueue.push(text);
    if (!this.toastTimer) this.nextToast();
  }

  private nextToast(): void {
    const text = this.toastQueue.shift();
    if (text === undefined) {
      this.activeToast = null;
      this.toastTimer = 0;
      this.emitState();
      return;
    }
    this.activeToast = text;
    this.emitState();
    this.toastTimer = window.setTimeout(() => {
      this.activeToast = null;
      this.emitState();
      this.toastTimer = window.setTimeout(() => this.nextToast(), 220);
    }, 3100);
  }

  private triggerAchievementPopups(list: AchievementDef[], delayMs = 0): void {
    if (list.length === 0) return;
    this.achievementQueue.push(...list);
    if (this.activeAchievementPopup || this.achievementTimer) return;
    if (delayMs > 0) {
      this.achievementTimer = window.setTimeout(() => {
        this.achievementTimer = 0;
        this.nextAchievementPopup();
      }, delayMs);
    } else {
      this.nextAchievementPopup();
    }
  }

  private nextAchievementPopup(): void {
    const achievement = this.achievementQueue.shift();
    if (!achievement) {
      this.activeAchievementPopup = null;
      this.achievementTimer = 0;
      this.emitState();
      return;
    }
    this.activeAchievementPopup = { achievement, key: ++this.achievementKey };
    if (!this.paused) {
      this.audio.unlock();
      this.audio.play('achievement');
    }
    this.emitState();
    this.achievementTimer = window.setTimeout(() => {
      this.activeAchievementPopup = null;
      this.emitState();
      this.achievementTimer = window.setTimeout(() => {
        this.achievementTimer = 0;
        this.nextAchievementPopup();
      }, 380);
    }, 3300);
  }

  difficultyHint(mode: ModeId, diff: DifficultyId): string {
    const hints: Record<DifficultyId, string> = {
      easy: 'longer power pellets, calmer ghosts.',
      normal: 'the arcade experience.',
      hard: 'faster ghosts, short power pellets, Blinky turns aggressive early.',
    };
    const rules = createRules(mode);
    const lives = rules.usesLives ? rules.startLives(DIFFICULTIES[diff].startLives) : 0;
    const prefix = lives > 0 ? `${lives} ${lives === 1 ? 'life' : 'lives'}, ` : 'No lives, ';
    return prefix + hints[diff];
  }

  cosmeticLookPreview(
    catOrOverrides: CosmeticCategory | Partial<Record<CosmeticCategory, string>>,
    id?: string,
    ghostLineupOverride?: GhostId[],
  ): Look {
    const overrides = typeof catOrOverrides === 'string' ? { [catOrOverrides]: id } : catOrOverrides;
    return lookFor(this.save.data.profile, overrides, ghostLineupOverride);
  }

  modeWall(id: ModeId): string {
    return MODES[id].wall;
  }
}
