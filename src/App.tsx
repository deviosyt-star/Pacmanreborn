import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  Clock,
  Coins,
  Flame,
  Lock,
  LogIn,
  LogOut,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Search,
  Settings,
  Shield,
  ShoppingBag,
  Shuffle,
  Sparkles,
  Target,
  Trophy,
  Unlock,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DIFFICULTIES, DifficultyId } from './config/difficulty';
import {
  CATALOG,
  CATEGORIES,
  CosmeticCategory,
  CosmeticItem,
  GHOST_ROSTER,
  GHOST_SLOT_PRICES,
  MAX_GHOST_SLOTS,
  MIN_GHOST_SLOTS,
  affordableCount,
  canBuy,
  cosmeticById,
  equippedItem,
  ghostDefById,
  isGhostUnlocked,
  isOwned,
  itemsIn,
  itemsRequiringAchievement,
  matchingTrailForPac,
  nextGhostSlotPrice,
  requiredAchievementFor,
  unmetRequirement,
  visibleTrailsForProfile,
} from './cosmetics/Cosmetics';
import { DOWN, Direction, LEFT, RIGHT, UP } from './game/Direction';
import { ModeId } from './game/GameState';
import { GhostId } from './maps/MapData';
import {
  isModeUnlocked,
  MODES,
  MODE_CATEGORIES,
  MODE_IDS,
  ModeCategory,
  modesInCategory,
} from './modes/ModeRules';
import {
  formatResetCountdown,
  missionViews,
  msUntilNextLocalDay,
} from './progress/DailyMissions';
import {
  ACHIEVEMENTS,
  AchievementDef,
  LifetimeStats,
  MAX_LEVEL,
  MAX_SESSION_HISTORY,
  SessionHistoryEntry,
  levelFromXp,
  titleForLevel,
  xpForLevel,
} from './progress/Progress';
import { CubeShowcase } from './ui/CubeShowcase';
import { PacGameController, UIState } from './ui/PacGameController';
import { ShopPreview, ShopPreviewMode } from './ui/ShopPreview';
import { TitleBackdrop } from './ui/TitleBackdrop';

const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];

const BTN_BASE =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl font-semibold transition-all duration-150 cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pac)] active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed disabled:active:scale-100';

const BTN_PRIMARY = `${BTN_BASE} min-h-[44px] px-5 py-2.5 bg-[var(--pac)] text-[#06091c] font-display tracking-wide shadow-[0_0_24px_rgba(255,233,74,0.3)] hover:brightness-105 hover:shadow-[0_0_32px_rgba(255,233,74,0.48)]`;

const BTN_SECONDARY = `${BTN_BASE} min-h-[42px] px-4 py-2 bg-[#0d153d]/85 text-[var(--ink)] border border-[var(--border)] hover:border-[var(--border-bright)] hover:bg-[#142059]/90`;

const BTN_GHOST = `${BTN_BASE} min-h-[40px] px-3.5 py-2 bg-white/[0.04] text-[var(--muted)] border border-white/10 hover:text-[var(--ink)] hover:border-white/25 hover:bg-white/[0.08]`;

const PANEL_CLASS =
  'relative w-full rounded-2xl bg-[var(--surface-strong)] border border-[var(--border)] shadow-[0_24px_70px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md';

function formatPlayTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}h ${m % 60}m`;
  if (m > 0) return `${m}m ${Math.floor(sec % 60)}s`;
  return `${Math.floor(sec)}s`;
}

function swatchStyle(item: CosmeticItem): React.CSSProperties {
  switch (item.category) {
    case 'pac':
      if (item.rainbow) {
        return { background: 'conic-gradient(#ff4a4a, #ffe94a, #4aff7a, #4ab8ff, #c04aff, #ff4a4a)' };
      }
      if (item.variant === 'devil') {
        return {
          background: 'radial-gradient(circle at 35% 35%, #ff8533 0%, #ff2138 55%, #750416 100%)',
          boxShadow: '0 0 10px rgba(255,43,61,0.45)',
        };
      }
      if (item.variant === 'angel') {
        return {
          background: 'radial-gradient(circle at 35% 35%, #ffffff 0%, #fff4b8 55%, #8ee8ff 100%)',
          boxShadow: '0 0 10px rgba(255,243,184,0.45)',
        };
      }
      if (item.variant === 'azure') {
        return {
          background: 'radial-gradient(circle at 50% 62%, rgba(56,216,255,0.45) 0%, #091d46 64%, #03091a 100%)',
          boxShadow: '0 0 14px rgba(56,216,255,0.52)',
          borderColor: 'rgba(130, 232, 255, 0.55)',
        };
      }
      if (item.variant === 'bomb') {
        return {
          background: 'radial-gradient(circle at 38% 36%, #3f4a60 0%, #1b2130 58%, #070a12 100%)',
          boxShadow: '0 0 12px rgba(255, 118, 32, 0.5)',
          borderColor: 'rgba(255, 154, 66, 0.55)',
        };
      }
      return { background: item.color };
    case 'ghost': {
      if (item.random) {
        return {
          background: 'conic-gradient(from 25deg, #ff3b6b, #ffd83b, #38f59a, #3bd4ff, #b84dff, #ff3b6b)',
          boxShadow: '0 0 12px rgba(184, 77, 255, 0.45)',
        };
      }
      const c = item.colors;
      return {
        background: `linear-gradient(135deg, ${c.blinky} 0 25%, ${c.pinky} 25% 50%, ${c.inky} 50% 75%, ${c.clyde} 75% 100%)`,
      };
    }
    case 'maze':
      return item.wall
        ? { background: item.wall, boxShadow: `inset 0 0 0 3px rgba(3,6,20,0.72), 0 0 10px ${item.wall}55` }
        : { background: 'conic-gradient(#2f6bff, #ff2f45, #2fe0c0, #a56bff, #55ff5e, #2f6bff)' };
    case 'trail':
      switch (item.kind) {
        case 'none':
          return { background: 'repeating-linear-gradient(135deg, rgba(255,255,255,0.12) 0 4px, transparent 4px 8px)' };
        case 'rainbow':
          return { background: 'linear-gradient(90deg, #ff4a4a, #ffe94a, #4aff7a, #4ab8ff, #c04aff)' };
        case 'stars':
          return { background: 'radial-gradient(circle, #fff 0 25%, #ffe94a 26% 52%, #1b2458 55%)' };
        case 'hellfire':
          return { background: 'linear-gradient(90deg, #750416, #ff2138, #ff7b24, #ffe270)' };
        case 'angelic':
          return { background: 'linear-gradient(90deg, #9be8ff, #fff6cc, #ffffff)' };
        case 'beacon':
          return {
            background: 'radial-gradient(circle at 50% 64%, rgba(255,146,38,0.5) 0%, #2a1508 62%, #120804 100%)',
            boxShadow: '0 0 12px rgba(255, 138, 36, 0.42)',
            borderColor: 'rgba(245, 180, 98, 0.45)',
          };
        case 'azure':
          return {
            background: 'radial-gradient(circle at 50% 64%, rgba(56,216,255,0.45) 0%, #091d46 64%, #03091a 100%)',
            boxShadow: '0 0 12px rgba(56, 216, 255, 0.48)',
            borderColor: 'rgba(130, 232, 255, 0.5)',
          };
        default:
          return { background: item.color };
      }
  }
}

function AzureFlameIcon({ className = 'w-5.5 h-5.5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <defs>
        <radialGradient id="az-halo" cx="50%" cy="62%" r="48%">
          <stop offset="0%" stopColor="#38d8ff" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#0e4fff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="az-outer" x1="12" y1="2" x2="12" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9cf2ff" />
          <stop offset="45%" stopColor="#26b8ff" />
          <stop offset="100%" stopColor="#0f4eff" />
        </linearGradient>
        <linearGradient id="az-inner" x1="12" y1="6.5" x2="12" y2="19.5" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor="#8ceeff" />
          <stop offset="100%" stopColor="#26b8ff" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="14" r="8.5" fill="url(#az-halo)" />
      {/* Outer undulating blue spirit flame */}
      <g className="azure-anim-outer">
        <path
          d="M11.6 2.2C11.9 5.3 15.6 7.4 16.5 11.1C16.7 12.1 16.5 12.7 17.5 12.2C18 13.3 18.2 14.5 17.8 15.9C17 18.8 14.7 20.6 12 20.6C8.8 20.6 6.4 18.2 6.4 14.6C6.4 11.4 8.2 9.4 9.5 7.7C9.6 9 10.4 9.6 11.1 9.1C10.9 6.6 11 4.2 11.6 2.2Z"
          fill="url(#az-outer)"
        />
      </g>
      {/* Inner flickering cyan-white wisp */}
      <g className="azure-anim-inner">
        <path
          d="M12.2 6.8C13.5 9.2 15.3 11 15.3 13.9C15.3 16.3 13.8 18.4 12 18.4C10.1 18.4 8.7 16.5 8.7 14C8.7 12.2 9.7 10.8 10.6 9.6C10.7 10.4 11.2 10.7 11.7 10.2C11.7 9.1 11.9 7.9 12.2 6.8Z"
          fill="url(#az-inner)"
        />
      </g>
      {/* Incandescent ice-white core */}
      <g className="azure-anim-core">
        <ellipse cx="12" cy="15.3" rx="2.1" ry="2.6" fill="#ffffff" />
      </g>
      {/* Rising azure sparks */}
      <g className="azure-anim-spark-a">
        <path d="M7.2 4.6L7.7 5.8L8.9 6.3L7.7 6.8L7.2 8L6.7 6.8L5.5 6.3L6.7 5.8Z" fill="#bff7ff" />
      </g>
      <g className="azure-anim-spark-b">
        <circle cx="17.2" cy="7.2" r="1.15" fill="#76e8ff" />
      </g>
    </svg>
  );
}

function BombPacIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <defs>
        <radialGradient id="bomb-shell" cx="36%" cy="38%" r="64%">
          <stop offset="0%" stopColor="#8595b5" />
          <stop offset="32%" stopColor="#3c475d" />
          <stop offset="72%" stopColor="#1a202e" />
          <stop offset="100%" stopColor="#090c14" />
        </radialGradient>
        <radialGradient id="bomb-mouth" cx="35%" cy="50%" r="60%">
          <stop offset="0%" stopColor="#ffd770" />
          <stop offset="100%" stopColor="#ff5c18" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* Bolted steel fuse cap */}
      <rect x="8.6" y="6.8" width="4.8" height="2.4" rx="0.8" fill="#536079" stroke="#a6b5d4" strokeWidth="0.7" />
      <circle cx="9.8" cy="8" r="0.45" fill="#f0c164" />
      <circle cx="12.2" cy="8" r="0.45" fill="#f0c164" />
      {/* Braided curved fuse */}
      <path d="M11 6.8C11.1 4.8 9.2 4.4 8.3 3.2" stroke="#b98450" strokeWidth="1.5" strokeLinecap="round" />
      {/* Burning wick flame & sparks */}
      <g className="azure-anim-outer">
        <path d="M8.1 3.3C6.8 2.2 7.2 0.7 8.4 0.5C9.2 1.3 9.2 2.4 8.1 3.3Z" fill="#ff5414" />
        <circle cx="8.2" cy="2.3" r="1.2" fill="#ffe266" />
      </g>
      <g className="azure-anim-spark-a">
        <path d="M5.4 1.6L5.8 2.5L6.7 2.9L5.8 3.3L5.4 4.2L5 3.3L4.1 2.9L5 2.5Z" fill="#fff3a8" />
      </g>
      {/* Molten mouth glow */}
      <path d="M12 14.4L19 10.7A7.2 7.2 0 0 1 19 18.1Z" fill="url(#bomb-mouth)" />
      {/* Cast-iron Pac-Man body */}
      <path d="M12 14.4L18.4 11A7.1 7.1 0 1 0 18.4 17.8Z" fill="url(#bomb-shell)" />
      <path d="M6.4 10.6A6.3 6.3 0 0 1 11.4 8.2" stroke="rgba(210,228,255,0.52)" strokeWidth="0.9" strokeLinecap="round" />
      {/* Fiery ember eye */}
      <ellipse cx="13.4" cy="11.6" rx="1.25" ry="0.95" transform="rotate(-12 13.4 11.6)" fill="#ffae38" />
      <circle cx="13.6" cy="11.4" r="0.45" fill="#fff9d6" />
    </svg>
  );
}

function SacredBrazierIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id="sb-flame-outer" x1="12" y1="3" x2="12" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ff4a14" />
          <stop offset="55%" stopColor="#ff8e22" />
          <stop offset="100%" stopColor="#ffd147" />
        </linearGradient>
        <linearGradient id="sb-flame-inner" x1="12" y1="6.5" x2="12" y2="15.5" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fff9d6" />
          <stop offset="100%" stopColor="#ffcf48" />
        </linearGradient>
      </defs>
      {/* Sculpted outer flame */}
      <path
        d="M12.2 2.8C13.6 5.5 16.9 7.5 16.9 11.1C16.9 13.7 14.9 15.6 12 15.6C9.1 15.6 7.1 13.7 7.1 11C7.1 8.8 8.3 7.2 9.4 6C9.5 7.4 10.3 8.1 11.1 7.6C11.1 5.9 11.5 4.2 12.2 2.8Z"
        fill="url(#sb-flame-outer)"
      />
      {/* Bright inner core flame */}
      <path
        d="M12 7.2C13.1 8.8 14.6 10 14.6 11.9C14.6 13.5 13.5 14.8 12 14.8C10.5 14.8 9.4 13.5 9.4 11.9C9.4 10.6 10.2 9.7 10.9 8.9C11.1 9.6 11.5 9.9 11.9 9.5C11.9 8.7 11.9 7.9 12 7.2Z"
        fill="url(#sb-flame-inner)"
      />
      {/* Azure spirit spark */}
      <path d="M18.2 4.3L18.8 5.8L20.3 6.4L18.8 7L18.2 8.5L17.6 7L16.1 6.4L17.6 5.8Z" fill="#6be8ff" />
      {/* Brazier rim, bronze bowl & stone pedestal */}
      <rect x="4.6" y="15.2" width="14.8" height="1.9" rx="0.9" fill="#eec27a" />
      <path d="M5.8 17.1H18.2L16.2 19.7H7.8L5.8 17.1Z" fill="#b47232" />
      <path d="M9.4 19.7H14.6L15.6 21.6H8.4L9.4 19.7Z" fill="#7d4e24" />
    </svg>
  );
}

function TempleColumn({ className = 'w-3.5 h-3.5 text-[#d9b47a]' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 20"
      fill="none"
      aria-hidden="true"
      className={`inline-block shrink-0 ${className}`}
    >
      <rect x="2" y="1.5" width="12" height="2.4" rx="0.8" fill="currentColor" />
      <path d="M3 4.1h10l-1.1 1.4H4.1L3 4.1Z" fill="currentColor" opacity="0.82" />
      <rect x="4.5" y="5.6" width="1.6" height="9.2" fill="currentColor" opacity="0.92" />
      <rect x="7.2" y="5.6" width="1.6" height="9.2" fill="currentColor" />
      <rect x="9.9" y="5.6" width="1.6" height="9.2" fill="currentColor" opacity="0.92" />
      <path d="M4.1 15h7.8l1.1 1.3H3L4.1 15Z" fill="currentColor" opacity="0.82" />
      <rect x="2" y="16.5" width="12" height="2.4" rx="0.8" fill="currentColor" />
    </svg>
  );
}

function CubeModeIcon({ className = 'w-3.5 h-3.5 text-[#45d6ff]' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`inline-block shrink-0 ${className}`}
    >
      {/* Outer isometric cube */}
      <polygon
        points="12,2.2 20.6,7.1 12,12 3.4,7.1"
        fill="currentColor"
        fillOpacity="0.26"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <polygon
        points="3.4,7.1 12,12 12,21.8 3.4,16.9"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <polygon
        points="20.6,7.1 12,12 12,21.8 20.6,16.9"
        fill="currentColor"
        fillOpacity="0.34"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* 3x3 cell subdivisions across visible faces */}
      <path
        d="M6.27 5.47L14.87 10.37 M9.13 3.83L17.73 8.73 M6.27 8.73L14.87 3.83 M9.13 10.37L17.73 5.47 M6.27 8.73V18.53 M9.13 10.37V20.17 M3.4 10.37L12 15.27 M3.4 13.63L12 18.53 M14.87 10.37V20.17 M17.73 8.73V18.53 M20.6 10.37L12 15.27 M20.6 13.63L12 18.53"
        stroke="currentColor"
        strokeWidth="0.72"
        strokeOpacity="0.72"
      />
    </svg>
  );
}

function ModeTitle({
  modeId,
  name,
  colClassName = 'w-3.5 h-3.5 text-[#d9b47a]',
}: {
  modeId: ModeId;
  name: string;
  colClassName?: string;
}) {
  if (modeId === 'beacon') {
    return (
      <span className="inline-flex items-center gap-1.5 min-w-0">
        <TempleColumn className={colClassName} />
        <span className="truncate">{name}</span>
        <TempleColumn className={colClassName} />
      </span>
    );
  }
  if (modeId === 'cube') {
    const cubeClass = colClassName.includes('text-[#06091c')
      ? colClassName
      : colClassName.replace(/text-\[[^\]]+\]/, 'text-[#45d6ff]');
    return (
      <span className="inline-flex items-center gap-1.5 min-w-0">
        <CubeModeIcon className={cubeClass} />
        <span className="truncate">{name}</span>
      </span>
    );
  }
  return <>{name}</>;
}

export default function App() {
  const [controller] = useState(() => new PacGameController());
  const [ui, setUi] = useState<UIState>(() => controller.getState());
  const [howToOpen, setHowToOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const classicCanvasRef = useRef<HTMLCanvasElement>(null);
  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const glOverlayRef = useRef<HTMLCanvasElement>(null);
  const backdropCanvasRef = useRef<HTMLCanvasElement>(null);
  const backdropRef = useRef<TitleBackdrop | null>(null);

  useEffect(() => controller.subscribe(setUi), [controller]);

  useEffect(() => {
    if (!stageRef.current || !classicCanvasRef.current || !glCanvasRef.current || !glOverlayRef.current) return;
    return controller.mountCanvases(
      stageRef.current,
      classicCanvasRef.current,
      glCanvasRef.current,
      glOverlayRef.current,
    );
  }, [controller]);

  useEffect(() => {
    document.body.classList.toggle('reduced-effects', ui.effectiveReduced);
  }, [ui.effectiveReduced]);

  useEffect(() => {
    if (ui.inGame) {
      requestAnimationFrame(() => controller.fit());
    }
  }, [ui.inGame, ui.save.settings.graphics, controller]);

  useEffect(() => {
    if (ui.recoveredFromCorruption) {
      controller.toast('Corrupted save data was reset to defaults.');
    }
  }, [ui.recoveredFromCorruption, controller]);

  // Title backdrop lifecycle
  useEffect(() => {
    const canvas = backdropCanvasRef.current;
    if (!canvas) return;
    const bd = new TitleBackdrop(canvas, () => ui.effectiveReduced);
    backdropRef.current = bd;
    const onResize = () => bd.resize();
    window.addEventListener('resize', onResize);
    if (!ui.inGame) bd.start();
    return () => {
      window.removeEventListener('resize', onResize);
      bd.stop();
      backdropRef.current = null;
    };
  }, [controller, ui.effectiveReduced]);

  const activeMapColor = ui.look.maze?.wall ?? controller.modeWall(ui.save.settings.mode);

  useEffect(() => {
    const bd = backdropRef.current;
    if (!bd) return;
    bd.setAccent(activeMapColor);
    if (ui.inGame) bd.stop();
    else bd.start();
  }, [ui.inGame, activeMapColor]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      controller.toast('Fullscreen is unavailable in this window.');
    }
  };

  const use3d = ui.save.settings.graphics === '3d' && ui.glSupported && !ui.glFailed;
  const frightActive = ui.inGame && ui.hud.powerPct > 0;
  const nightmareDim = ui.inGame && ui.save.settings.mode === 'nightmare';
  const beaconSweepOpacity =
    ui.inGame && ui.hud.beacon
      ? Math.max(0.14, 0.22 + 0.78 * (ui.hud.beacon.flame / 100))
      : nightmareDim
        ? 0.2
        : 1;

  return (
    <MotionConfig reducedMotion={ui.effectiveReduced ? 'always' : 'user'}>
      <div
        className="relative w-full h-[100dvh] overflow-hidden select-none"
        style={{ '--map-accent': activeMapColor } as React.CSSProperties}
      >
        {/* Sliding ambient background light tinted to chosen map color (or steep blue shimmer during fright) */}
        <div
          aria-hidden="true"
          style={{ opacity: beaconSweepOpacity }}
          className={`bg-light-sweep transition-opacity duration-300 ${frightActive ? 'fright-shimmer' : ''}`}
        >
          <span className="bg-light-sweep-band bg-light-sweep-dark" />
          <span className="bg-light-sweep-band bg-light-sweep-mid" />
          <span className="bg-light-sweep-band bg-light-sweep-light" />
        </div>

        {/* Animated Title / Menu Backdrop */}
        <canvas
          ref={backdropCanvasRef}
          aria-hidden="true"
          className={`fixed inset-0 pointer-events-none transition-opacity duration-500 ${
            ui.inGame ? 'opacity-0' : 'opacity-100'
          }`}
        />

        {/* Game Viewport (kept mounted so canvas refs persist) */}
        <section
          id="game"
          className={`relative z-10 w-full h-[100dvh] flex-col items-center justify-between px-3 py-2.5 sm:px-5 sm:py-3 ${
            ui.inGame ? 'flex' : 'hidden'
          }`}
          aria-label="Game Arena"
        >
          {/* HUD Bar */}
          <header className="w-full max-w-[920px] flex items-center justify-between gap-2 sm:gap-4 px-3.5 py-2 rounded-2xl bg-[#070c26]/85 border border-[var(--border)] backdrop-blur-md shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
            <div className="flex items-center gap-4 sm:gap-6 min-w-0 flex-wrap">
              <div className="flex flex-col">
                <span className="text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">Score</span>
                <span className="font-mono-num text-lg sm:text-xl font-bold text-[var(--ink)] leading-tight">
                  {ui.hud.score.toLocaleString()}
                </span>
              </div>

              <div className="flex flex-col">
                <span className="text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">Best</span>
                <span className="font-mono-num text-sm sm:text-base font-semibold text-[#c5d2ff] leading-tight">
                  {ui.hud.best.toLocaleString()}
                </span>
              </div>

              <div className="flex flex-col">
                <span className="text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">
                  {ui.hud.levelLabel}
                </span>
                <span className="font-mono-num text-sm sm:text-base font-bold text-[var(--pac)] leading-tight">
                  {ui.hud.level}
                </span>
              </div>

              {ui.hud.showDots && (
                <div className="hidden xs:flex sm:flex flex-col">
                  <span className="text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">Dots</span>
                  <span className="font-mono-num text-sm sm:text-base font-semibold text-[#ffd9a8] leading-tight">
                    {ui.hud.dots}
                  </span>
                </div>
              )}

              {ui.hud.extra && (
                <div className={`flex flex-col ${ui.hud.extra.warn ? 'hud-warn-pulse' : ''}`}>
                  <span className="text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">
                    {ui.hud.extra.label}
                  </span>
                  <span
                    className={`font-mono-num text-sm sm:text-base font-bold leading-tight ${
                      ui.hud.extra.warn ? 'text-[var(--danger)]' : 'text-[var(--inky)]'
                    }`}
                  >
                    {ui.hud.extra.value}
                  </span>
                </div>
              )}

              {ui.hud.beacon && (
                <>
                  <div className="flex flex-col min-w-[104px] sm:min-w-[128px]">
                    <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-[0.12em]">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          ui.hud.beacon.slowTimer > 0
                            ? 'text-[#7eeeff]'
                            : ui.hud.beacon.flame <= 22
                              ? 'text-[var(--danger)] hud-warn-pulse'
                              : 'text-[#f3cfa0]'
                        }`}
                      >
                        <Flame className="w-3 h-3" />
                        <span>{ui.hud.beacon.slowTimer > 0 ? 'Cryo Flame' : 'Flame'}</span>
                      </span>
                      <span
                        className={`font-mono-num font-bold ${
                          ui.hud.beacon.flame <= 22
                            ? 'text-[var(--danger)]'
                            : ui.hud.beacon.slowTimer > 0
                              ? 'text-[#7eeeff]'
                              : 'text-[#ffd479]'
                        }`}
                      >
                        {Math.ceil(ui.hud.beacon.flame)}%
                      </span>
                    </div>
                    <div className="mt-1 h-2 w-full rounded-full bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-[width] duration-100 ${
                          ui.hud.beacon.slowTimer > 0
                            ? 'bg-gradient-to-r from-[#3ac7ff] via-[#7eeeff] to-[#ffe680]'
                            : ui.hud.beacon.flame <= 22
                              ? 'bg-gradient-to-r from-[#ff293f] to-[#ff6f3c]'
                              : 'bg-gradient-to-r from-[#ff6a1a] via-[#ffae38] to-[#ffe478]'
                        }`}
                        style={{ width: `${Math.max(0, Math.min(100, ui.hud.beacon.flame))}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-col">
                    <span className="text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">Wisps</span>
                    <div className="mt-1 flex items-center gap-1.5" aria-label={`Carrying ${ui.hud.beacon.carried.length} of ${ui.hud.beacon.capacity} wisps`}>
                      {Array.from({ length: ui.hud.beacon.capacity }).map((_, wi) => {
                        const kind = ui.hud.beacon!.carried[wi];
                        return (
                          <span
                            key={wi}
                            className={`w-2.5 h-2.5 rounded-full border transition-all ${
                              kind === 'blue'
                                ? 'bg-[#6be8ff] border-[#e0fcff] shadow-[0_0_8px_#5ce8ff]'
                                : kind === 'orange'
                                  ? 'bg-[#ff9e38] border-[#fff0a8] shadow-[0_0_8px_#ff9e38]'
                                  : 'bg-white/5 border-white/20'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {ui.hud.powerPct > 0 && (
                <div className="flex flex-col min-w-[78px] sm:min-w-[96px]">
                  <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-[0.12em] text-[#8ab4ff]">
                    <span>Power</span>
                    {ui.hud.comboChain > 0 && (
                      <span className="font-mono-num font-bold text-[var(--pac)] hud-pop">
                        x{1 << Math.min(4, ui.hud.comboChain)}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 h-2 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#4b7cff] to-[#3af0ff] transition-[width] duration-75"
                      style={{ width: `${ui.hud.powerPct}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {ui.hud.usesLives && (
                <div className="flex items-center gap-1.5 pr-1" aria-label={`${ui.hud.lives} lives remaining`}>
                  {Array.from({ length: Math.max(0, Math.min(8, ui.hud.lives)) }).map((_, idx) => (
                    <span key={idx} className="life-pip" />
                  ))}
                  {ui.hud.lives > 8 && (
                    <span className="font-mono-num text-xs text-[var(--pac)] font-bold">+{ui.hud.lives - 8}</span>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() =>
                  controller.updateSettings({ muted: !ui.save.settings.muted })
                }
                aria-label={ui.save.settings.muted ? 'Unmute audio' : 'Mute audio'}
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-white/[0.05] border border-white/10 text-[var(--muted)] hover:text-[var(--ink)] hover:border-white/25 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--pac)]"
              >
                {ui.save.settings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => controller.pause()}
                aria-label="Pause game"
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-[#101a4a] border border-[var(--border)] text-xs font-semibold text-[var(--ink)] hover:border-[var(--border-bright)] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--pac)]"
              >
                <Pause className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Pause</span>
              </button>
            </div>
          </header>

          {/* Maze Stage */}
          <div
            ref={stageRef}
            className="relative flex-1 min-h-0 w-full flex items-center justify-center touch-none my-1"
          >
            <canvas
              ref={classicCanvasRef}
              className={`rounded-xl shadow-[0_0_48px_rgba(47,107,255,0.18)] ${use3d ? 'hidden' : 'block'}`}
            />
            <canvas
              ref={glCanvasRef}
              className={`rounded-xl shadow-[0_0_54px_rgba(47,107,255,0.22)] ${use3d ? 'block' : 'hidden'}`}
            />
            <canvas
              ref={glOverlayRef}
              className={`absolute pointer-events-none ${use3d ? 'block' : 'hidden'}`}
            />

            {/* Mode Banner on Run Start */}
            <AnimatePresence>
              {ui.banner && (
                <motion.div
                  key={ui.banner.key}
                  initial={{ opacity: 0, y: -16, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -12, scale: 0.96 }}
                  transition={{ duration: 0.28, ease: EASE_OUT }}
                  className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 px-5 py-2.5 rounded-2xl bg-[#070d2b]/90 border border-[var(--border-bright)] shadow-[0_12px_36px_rgba(0,0,0,0.65)] text-center"
                >
                  <div className="font-display text-base sm:text-lg font-bold tracking-wider uppercase text-[var(--pac)] flex items-center justify-center">
                    <ModeTitle
                      modeId={ui.banner.modeId}
                      name={ui.banner.name}
                      colClassName="w-4 h-4 text-[#d9b47a]"
                    />
                  </div>
                  <div className="text-xs text-[var(--muted)]">{ui.banner.tag}</div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Touch D-Pad (shown on coarse pointers) */}
          <TouchDpad onHold={(key, dir) => controller.holdDpad(key, dir)} />
        </section>

        {/* Full-screen Screens & Overlays */}
        <AnimatePresence mode="wait">
          {ui.screen === 'title' && (
            <TitleScreen
              key="title"
              ui={ui}
              controller={controller}
              howToOpen={howToOpen}
              setHowToOpen={setHowToOpen}
              isFullscreen={isFullscreen}
              onToggleFullscreen={toggleFullscreen}
            />
          )}

          {ui.screen === 'pause' && (
            <PauseOverlay
              key="pause"
              ui={ui}
              controller={controller}
              isFullscreen={isFullscreen}
              onToggleFullscreen={toggleFullscreen}
            />
          )}

          {ui.screen === 'settings' && (
            <SettingsOverlay key="settings" ui={ui} controller={controller} />
          )}

          {ui.screen === 'profile' && (
            <ProfileOverlay key="profile" ui={ui} controller={controller} />
          )}

          {ui.screen === 'missions' && (
            <DailyMissionsOverlay key="missions" ui={ui} controller={controller} />
          )}

          {ui.screen === 'shop' && (
            <ShopOverlay key="shop" ui={ui} controller={controller} />
          )}

          {ui.screen === 'admin' && ui.auth.isAdmin && (
            <AdminOverlay key="admin" ui={ui} controller={controller} />
          )}

          {ui.screen === 'victory' && ui.victory && (
            <VictoryOverlay key="victory" ui={ui} controller={controller} />
          )}

          {ui.screen === 'gameover' && ui.gameOver && (
            <GameOverOverlay key="gameover" ui={ui} controller={controller} />
          )}

          {ui.screen === 'sessionSummary' && ui.session.lastRun && (
            <SessionSummaryOverlay key="sessionSummary" ui={ui} controller={controller} />
          )}
        </AnimatePresence>

        {/* Global Floating Toast */}
        <AnimatePresence>
          {ui.toast && (
            <motion.div
              key={ui.toast}
              initial={{ opacity: 0, y: -14, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.96 }}
              transition={{ duration: 0.22, ease: EASE_OUT }}
              role="status"
              aria-live="polite"
              className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[#0d1642]/95 border border-[var(--border-bright)] text-sm font-medium text-[var(--ink)] shadow-[0_14px_34px_rgba(0,0,0,0.65)] backdrop-blur-md pointer-events-none whitespace-nowrap"
            >
              {ui.toast}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Achievement Unlock Slide-Out Popup */}
        <AnimatePresence>
          {ui.achievementPopup && (
            <motion.div
              key={ui.achievementPopup.key}
              initial={{ x: 'calc(100% + 28px)', opacity: 0, scale: 0.96 }}
              animate={{
                x: 0,
                opacity: 1,
                scale: 1,
                transition: { duration: 0.34, ease: EASE_OUT },
              }}
              exit={{
                x: 'calc(100% + 28px)',
                opacity: 0,
                scale: 0.96,
                transition: { duration: 0.28, ease: [0.4, 0, 1, 1] },
              }}
              role="status"
              aria-live="polite"
              className={`fixed ${
                ui.inGame && !ui.screen ? 'top-16 sm:top-5' : 'top-4 sm:top-5'
              } right-3 sm:right-5 z-[60] w-[min(330px,calc(100vw-24px))] rounded-2xl bg-[#0a1238]/95 border border-[#ffe94a]/55 shadow-[0_14px_38px_rgba(0,0,0,0.78),0_0_24px_rgba(255,233,74,0.2)] backdrop-blur-md pointer-events-none overflow-hidden`}
            >
              <div className="p-3.5 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#ffe94a]/16 border border-[#ffe94a]/45 flex items-center justify-center shrink-0 shadow-[0_0_16px_rgba(255,233,74,0.25)]">
                  <Trophy className="w-5 h-5 text-[#ffe94a]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] uppercase tracking-[0.14em] font-semibold text-[#ffe94a]">
                      Achievement Unlocked
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono-num text-[11px] font-bold text-[#ffd85c] shrink-0">
                      <span className="coin-pip" />+{ui.achievementPopup.achievement.coins}
                    </span>
                  </div>
                  <div className="font-display text-sm font-bold text-[var(--ink)] truncate">
                    {ui.achievementPopup.achievement.name}
                  </div>
                  <div className="text-xs text-[var(--muted)] truncate">
                    {ui.achievementPopup.achievement.desc}
                  </div>
                </div>
              </div>
              <motion.div
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: 3.3, ease: 'linear' }}
                style={{ transformOrigin: 'left center' }}
                className="h-[2.5px] w-full bg-gradient-to-r from-[#ffe94a] via-[#ffd85c] to-[#3af0ff]"
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

// -----------------------------------------------------------------------------
// Touch D-Pad
// -----------------------------------------------------------------------------

function TouchDpad({ onHold }: { onHold: (key: string, dir: Direction | null) => void }) {
  const mkBtn = (dir: Direction, label: string, Icon: React.ComponentType<{ className?: string }>, area: string) => (
    <button
      type="button"
      aria-label={label}
      style={{ gridArea: area }}
      onPointerDown={(e) => {
        e.preventDefault();
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        onHold(`pad-${dir}`, dir);
      }}
      onPointerUp={() => onHold(`pad-${dir}`, null)}
      onPointerCancel={() => onHold(`pad-${dir}`, null)}
      onLostPointerCapture={() => onHold(`pad-${dir}`, null)}
      className="w-12 h-12 rounded-xl bg-[#0d1642]/85 border border-[var(--border)] active:bg-[var(--pac)] active:text-[#06091c] flex items-center justify-center text-[var(--ink)] touch-none"
    >
      <Icon className="w-5 h-5" />
    </button>
  );

  return (
    <div
      className="dpad-shell grid-cols-3 grid-rows-3 gap-1.5 pt-1 pb-2"
      style={{
        gridTemplateAreas: `". up ." "left . right" ". down ."`,
      }}
    >
      {mkBtn(UP, 'Move up', ArrowUp, 'up')}
      {mkBtn(LEFT, 'Move left', ArrowLeft, 'left')}
      {mkBtn(RIGHT, 'Move right', ArrowRight, 'right')}
      {mkBtn(DOWN, 'Move down', ArrowDown, 'down')}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Title Screen
// -----------------------------------------------------------------------------

function TitleScreen({
  ui,
  controller,
  howToOpen,
  setHowToOpen,
  isFullscreen,
  onToggleFullscreen,
}: {
  ui: UIState;
  controller: PacGameController;
  howToOpen: boolean;
  setHowToOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}) {
  const modeId = ui.save.settings.mode;
  const diffId = ui.save.settings.difficulty;
  const modeInfo = MODES[modeId];
  const [modeCategory, setModeCategory] = useState<ModeCategory>(() => modeInfo.category);
  const [cubeWhooshKey, setCubeWhooshKey] = useState(() => (modeId === 'cube' ? 1 : 0));
  const prevModeRef = useRef<ModeId>(modeId);
  const profile = ui.save.profile;
  const lvl = levelFromXp(profile.xp);
  const titleName = titleForLevel(lvl.level);
  const bestScore = ui.save.bestScores[modeId] ?? 0;
  const affordable = affordableCount(profile);
  const dailyMissions = useMemo(() => missionViews(profile.dailyMissions), [profile.dailyMissions]);
  const claimableMissions = useMemo(
    () => dailyMissions.filter((m) => m.claimable).length,
    [dailyMissions],
  );

  useEffect(() => {
    setModeCategory(MODES[modeId].category);
    if (modeId === 'cube' && prevModeRef.current !== 'cube') {
      setCubeWhooshKey((k) => k + 1);
    }
    prevModeRef.current = modeId;
  }, [modeId]);

  const categoryModes = useMemo(() => modesInCategory(modeCategory), [modeCategory]);

  return (
    <motion.main
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.28, ease: EASE_OUT }}
      className="relative z-20 w-full h-[100dvh] overflow-y-auto arcade-scroll flex flex-col items-center justify-start lg:justify-center px-4 py-6 sm:px-6"
    >
      <div className="w-full max-w-[960px] flex flex-col items-center gap-4 sm:gap-5">
        {/* Marquee Chase + Hero Header */}
        <div className="flex flex-col items-center text-center gap-2">
          <div className="chase-track" aria-hidden="true">
            <div className="chase-runner">
              <span className="pac-icon" />
              {ui.look.ghostLineup.map((id, idx) => (
                <span
                  key={`${id}-${idx}`}
                  className="ghost-icon"
                  style={{ '--c': ui.look.ghosts[id], animationDelay: `${idx * 0.12}s` } as React.CSSProperties}
                />
              ))}
            </div>
          </div>

          <h1
            className="font-display text-4xl sm:text-5xl md:text-6xl font-bold tracking-[0.06em] uppercase text-[var(--pac)] leading-none"
            style={{
              textShadow: '0 0 28px rgba(255, 233, 74, 0.35), 0 4px 18px rgba(0, 0, 0, 0.7)',
            }}
          >
            PAC-MAN: REBORN
          </h1>
          <p className="text-xs sm:text-sm text-[var(--muted)] tracking-wide">
            Nine arcade modes · 3D &amp; Classic 2D graphics · Reactive synth sound
          </p>
        </div>

        {/* Two-Column Main Panel */}
        <div className="w-full grid grid-cols-1 lg:grid-cols-[1.12fr_0.88fr] gap-4 items-stretch">
          {/* Left Column: Modes + Active Mode Rules */}
          <section className={`${PANEL_CLASS} p-4 sm:p-5 flex flex-col gap-3.5`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm uppercase tracking-[0.14em] text-[var(--muted)]">
                Select Mode
              </h2>
              <span className="font-mono-num text-xs text-[var(--muted)]">
                Best: <strong className="text-[var(--ink)]">{bestScore.toLocaleString()}</strong>
              </span>
            </div>

            {/* Mode Category Tabs */}
            <div
              className="grid grid-cols-2 gap-1.5"
              role="tablist"
              aria-label="Game mode categories"
            >
              {MODE_CATEGORIES.map((cat) => {
                const active = cat.id === modeCategory;
                const count = modesInCategory(cat.id).length;
                const hasSelectedMode = modeInfo.category === cat.id;
                const isExtraordinary = cat.id === 'extraordinary';
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      controller.playUiSound('click');
                      setModeCategory(cat.id);
                    }}
                    className={`min-h-[38px] px-3 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--pac)] ${
                      active
                        ? isExtraordinary
                          ? 'bg-[#c59348] text-[#06091c] shadow-[0_0_16px_rgba(217,180,122,0.34)]'
                          : 'bg-[#2f6bff] text-white shadow-[0_0_14px_rgba(47,107,255,0.35)]'
                        : 'bg-[#070d2b]/80 text-[var(--muted)] border border-white/10 hover:text-[var(--ink)] hover:border-white/25'
                    }`}
                  >
                    {isExtraordinary && <Sparkles className="w-3.5 h-3.5 shrink-0" />}
                    <span>{cat.label}</span>
                    <span
                      className={`font-mono-num text-[11px] ${
                        active ? (isExtraordinary ? 'text-[#06091c]/75' : 'text-white/80') : 'text-[var(--muted)]'
                      }`}
                    >
                      ({count})
                    </span>
                    {!active && hasSelectedMode && (
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ background: modeInfo.wall, boxShadow: `0 0 8px ${modeInfo.wall}` }}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div
              className={`grid gap-2 ${
                categoryModes.length === 1 ? 'grid-cols-1' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-2'
              }`}
              role="radiogroup"
              aria-label={`${modeCategory === 'extraordinary' ? 'Extraordinary' : 'Classic'} game modes`}
            >
              {categoryModes.map((m) => {
                const id = m.id;
                const unlocked = isModeUnlocked(id, lvl.level);
                const selected = id === modeId;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-disabled={!unlocked}
                    onClick={() => {
                      controller.setMode(id);
                      if (id === 'cube' && unlocked) {
                        setCubeWhooshKey((k) => k + 1);
                      }
                    }}
                    className={`group relative text-left rounded-xl px-3 py-2.5 border transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--pac)] ${
                      !unlocked
                        ? 'bg-[#060b24]/60 border-white/10 opacity-75 hover:border-white/20'
                        : selected
                          ? 'bg-[#121e54] border-[var(--border-bright)] shadow-[0_0_20px_rgba(47,107,255,0.22)]'
                          : 'bg-[#080f30]/75 border-white/10 hover:border-white/25 hover:bg-[#0e1742]/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{
                            background: m.wall,
                            boxShadow: `0 0 10px ${m.wall}`,
                          }}
                        />
                        <span className="font-display text-sm font-bold text-[var(--ink)] truncate">
                          <ModeTitle modeId={id} name={m.name} colClassName="w-3.5 h-3.5 text-[#d9b47a]" />
                        </span>
                      </div>
                      {!unlocked && m.unlockLevel && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono-num font-semibold text-[#d9b47a] shrink-0">
                          <Lock className="w-2.5 h-2.5" />
                          Lv {m.unlockLevel}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-[11px] leading-snug text-[var(--muted)] line-clamp-1">
                      {!unlocked && m.unlockLevel ? `Unlocks at Level ${m.unlockLevel} · ${m.tagline}` : m.tagline}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Mode Details */}
            <div
              className="mt-auto rounded-xl bg-[#050920]/85 border border-white/10 p-3.5"
              style={{ borderLeft: `3px solid ${modeInfo.wall}` }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2 flex-wrap">
                    <span className="font-display text-base font-bold text-[var(--ink)]">
                      <ModeTitle modeId={modeId} name={modeInfo.name} colClassName="w-4 h-4 text-[#d9b47a]" />
                    </span>
                    <span className="text-xs text-[var(--muted)]">{modeInfo.tagline}</span>
                  </div>
                  <ul className="mt-2 space-y-1 text-xs text-[#c7d3ff] leading-relaxed">
                    {modeInfo.rules.map((rule, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 w-1 h-1 rounded-full shrink-0" style={{ background: modeInfo.wall }} />
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                {modeId === 'cube' && (
                  <CubeShowcase
                    triggerKey={cubeWhooshKey}
                    color={modeInfo.wall}
                    reducedMotion={ui.effectiveReduced}
                  />
                )}
              </div>
            </div>
          </section>

          {/* Right Column: Profile, Difficulty, Primary Play CTA */}
          <section className={`${PANEL_CLASS} p-4 sm:p-5 flex flex-col justify-between gap-4`}>
            {/* Compact Profile Strip */}
            <button
              type="button"
              onClick={() => {
                controller.playUiSound('click');
                controller.setScreen('profile');
              }}
              className="w-full text-left rounded-xl bg-[#070d2b]/85 border border-white/10 hover:border-[var(--border-bright)] p-3.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--pac)]"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs uppercase tracking-[0.12em] text-[var(--muted)]">Player Profile</div>
                  <div className="mt-0.5 font-display text-base font-bold text-[var(--ink)] truncate">
                    Level <span className="font-mono-num text-[var(--pac)]">{lvl.level}</span> · {titleName}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 font-mono-num text-sm font-bold text-[#ffd85c] shrink-0">
                  <span className="coin-pip" />
                  <span>{profile.coins.toLocaleString()}</span>
                </div>
              </div>
              <div className="mt-2.5 h-2 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#2f6bff] via-[#3af0ff] to-[var(--pac)] transition-all duration-300"
                  style={{ width: `${Math.round(lvl.progress * 100)}%` }}
                />
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono-num text-[var(--muted)]">
                <span>{lvl.maxed ? 'MAX LEVEL' : `${lvl.into.toLocaleString()} / ${lvl.needed.toLocaleString()} XP`}</span>
                <span>{Object.keys(profile.achievements).length} / {ACHIEVEMENTS.length} achievements</span>
              </div>
            </button>

            {/* Difficulty Selector */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="font-display text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
                  Difficulty
                </span>
                <span className="text-xs text-[#c7d3ff]">{DIFFICULTIES[diffId].label}</span>
              </div>
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Difficulty">
                {(['easy', 'normal', 'hard'] as DifficultyId[]).map((d) => {
                  const selected = d === diffId;
                  return (
                    <button
                      key={d}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => controller.setDifficulty(d)}
                      className={`min-h-[40px] rounded-xl text-sm font-semibold transition-all cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--pac)] ${
                        selected
                          ? 'bg-[var(--pac)] text-[#06091c] shadow-[0_0_16px_rgba(255,233,74,0.28)]'
                          : 'bg-[#080f30]/80 text-[var(--muted)] border border-white/10 hover:text-[var(--ink)] hover:border-white/25'
                      }`}
                    >
                      {DIFFICULTIES[d].label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-[var(--muted)] leading-relaxed">
                {controller.difficultyHint(modeId, diffId)}
              </p>
            </div>

            {/* Primary Play CTA */}
            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => controller.startRun()}
                className={`${BTN_PRIMARY} w-full min-h-[52px] text-base sm:text-lg`}
              >
                <Play className="w-5 h-5 fill-current" />
                <span className="inline-flex items-center gap-1.5">
                  <span>PLAY</span>
                  <ModeTitle
                    modeId={modeId}
                    name={modeInfo.name.toUpperCase()}
                    colClassName="w-4 h-4 text-[#06091c]/85"
                  />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setHowToOpen((v) => !v)}
                aria-expanded={howToOpen}
                className="flex items-center justify-between w-full px-3 py-2 rounded-xl text-xs text-[var(--muted)] hover:text-[var(--ink)] hover:bg-white/[0.04] transition-colors cursor-pointer"
              >
                <span>Controls &amp; Ghost Tactics</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${howToOpen ? 'rotate-180' : ''}`}
                />
              </button>

              <AnimatePresence>
                {howToOpen && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2, ease: EASE_OUT }}
                    className="overflow-hidden"
                  >
                    <div className="rounded-xl bg-[#050920]/85 border border-white/10 p-3 text-xs text-[#c7d3ff] space-y-1.5 leading-relaxed">
                      <div>
                        <strong className="text-[var(--ink)]">Move:</strong> Arrow keys, WASD, swipe anywhere on the board, or use the touch pad.
                      </div>
                      <div>
                        <strong className="text-[var(--ink)]">Pause:</strong> Press P or Esc at any time.
                      </div>
                      <div>
                        <strong className="text-[var(--ink)]">Chain bonus:</strong> Power pellets turn ghosts vulnerable — capture all four in one burst for 200 · 400 · 800 · 1,600 points.
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </section>
        </div>

        {/* Bottom Utility Row */}
        <nav className="flex flex-wrap items-center justify-center gap-2.5" aria-label="Menu navigation">
          <button
            type="button"
            onClick={() => {
              controller.playUiSound('click');
              controller.setScreen('profile');
            }}
            className={BTN_SECONDARY}
          >
            <User className="w-4 h-4 text-[var(--inky)]" />
            <span>Profile</span>
          </button>

          <button
            type="button"
            onClick={() => {
              controller.playUiSound('click');
              controller.setScreen('missions');
            }}
            className={BTN_SECONDARY}
          >
            <Target className="w-4 h-4 text-[var(--ok)]" />
            <span>Missions</span>
            {claimableMissions > 0 && (
              <span className="font-mono-num text-xs font-bold text-[#ffd85c]">({claimableMissions})</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              controller.playUiSound('click');
              controller.setScreen('shop');
            }}
            className={BTN_SECONDARY}
          >
            <ShoppingBag className="w-4 h-4 text-[var(--pac)]" />
            <span>Shop</span>
            {affordable > 0 && (
              <span className="font-mono-num text-xs font-bold text-[var(--pac)]">({affordable})</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              controller.playUiSound('click');
              controller.setScreen('settings', 'title');
            }}
            className={BTN_SECONDARY}
          >
            <Settings className="w-4 h-4 text-[#a9bbff]" />
            <span>Settings</span>
          </button>

          {ui.session.runsCount > 0 && ui.session.lastRun && (
            <button
              type="button"
              onClick={() => {
                controller.playUiSound('click');
                controller.setScreen('sessionSummary');
              }}
              className={BTN_SECONDARY}
            >
              <Clock className="w-4 h-4 text-[var(--inky)]" />
              <span>Last Session</span>
            </button>
          )}

          {ui.auth.uid ? (
            <button
              type="button"
              disabled={ui.auth.busy}
              onClick={() => void controller.signOut()}
              className={BTN_GHOST}
              title={ui.auth.email ?? undefined}
            >
              <LogOut className="w-4 h-4 text-[#9ec4ff]" />
              <span className="max-w-[140px] truncate">{ui.auth.email ?? 'Sign out'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={ui.auth.busy}
              onClick={() => void controller.signIn()}
              className={BTN_SECONDARY}
            >
              <LogIn className="w-4 h-4 text-[#7eeeff]" />
              <span>{ui.auth.busy ? 'Signing in...' : 'Sign in'}</span>
            </button>
          )}

          {ui.auth.isAdmin && (
            <button
              type="button"
              onClick={() => {
                controller.playUiSound('click');
                controller.setScreen('admin');
              }}
              className={`${BTN_BASE} min-h-[42px] px-4 py-2 bg-[#2b1a07]/90 text-[#ffd85c] border border-[#ffd85c]/50 hover:border-[#ffd85c] hover:bg-[#3c2409]`}
            >
              <Shield className="w-4 h-4 text-[#ffd85c]" />
              <span>Admin</span>
            </button>
          )}

          <button type="button" onClick={onToggleFullscreen} className={BTN_GHOST}>
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
          </button>
        </nav>
      </div>
    </motion.main>
  );
}

// -----------------------------------------------------------------------------
// Pause Overlay
// -----------------------------------------------------------------------------

function PauseOverlay({
  ui,
  controller,
  isFullscreen,
  onToggleFullscreen,
}: {
  ui: UIState;
  controller: PacGameController;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}) {
  return (
    <OverlayShell maxWidth="max-w-[420px]">
      <div className="p-6 text-center flex flex-col gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-wider uppercase text-[var(--pac)]">
            PAUSED
          </h2>
          <p className="mt-1 text-xs font-mono-num text-[var(--muted)]">{ui.pauseInfo}</p>
        </div>

        <div className="flex flex-col gap-2.5">
          <button type="button" onClick={() => controller.resume()} className={BTN_PRIMARY}>
            <Play className="w-4 h-4 fill-current" />
            <span>Resume</span>
          </button>

          <button type="button" onClick={() => controller.restartRun()} className={BTN_SECONDARY}>
            <RotateCcw className="w-4 h-4" />
            <span>Restart run</span>
          </button>

          <button
            type="button"
            onClick={() => {
              controller.playUiSound('click');
              controller.setScreen('settings', 'pause');
            }}
            className={BTN_SECONDARY}
          >
            <Settings className="w-4 h-4" />
            <span>Settings</span>
          </button>

          <button type="button" onClick={onToggleFullscreen} className={BTN_SECONDARY}>
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
          </button>

          <button
            type="button"
            onClick={() => controller.endSession()}
            className={BTN_GHOST}
          >
            <span>End session</span>
          </button>
        </div>
      </div>
    </OverlayShell>
  );
}

// -----------------------------------------------------------------------------
// Settings Overlay
// -----------------------------------------------------------------------------

function SettingsOverlay({ ui, controller }: { ui: UIState; controller: PacGameController }) {
  const s = ui.save.settings;
  const [confirmErase, setConfirmErase] = useState(false);

  const eraseTimeoutRef = useRef<number>(0);
  useEffect(() => () => window.clearTimeout(eraseTimeoutRef.current), []);

  const handleErase = () => {
    if (!confirmErase) {
      setConfirmErase(true);
      eraseTimeoutRef.current = window.setTimeout(() => setConfirmErase(false), 4000);
      return;
    }
    setConfirmErase(false);
    controller.resetSavedData();
  };

  return (
    <OverlayShell maxWidth="max-w-[500px]">
      <div className="p-5 sm:p-6 flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-bold uppercase tracking-wider text-[var(--ink)]">
            Settings
          </h2>
          <button
            type="button"
            onClick={() => controller.setScreen(ui.settingsReturn)}
            className={BTN_GHOST}
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
        </div>

        {/* Audio Sliders */}
        <div className="rounded-xl bg-[#060b24]/85 border border-white/10 p-4 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <span className="font-display text-xs uppercase tracking-[0.14em] text-[var(--muted)]">Audio</span>
            <button
              type="button"
              onClick={() => {
                controller.playUiSound('click');
                controller.updateSettings({ muted: !s.muted });
              }}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                s.muted
                  ? 'bg-[#361124] border-[#ff4b5c]/50 text-[#ff8f9b]'
                  : 'bg-[#0e2636] border-[#38e89a]/40 text-[#72f5ba]'
              }`}
            >
              {s.muted ? 'Sound: OFF' : 'Sound: ON'}
            </button>
          </div>

          <label className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#d6e0ff] font-medium">Sound effects</span>
              <div className="flex items-center gap-2.5">
                <output className="font-mono-num text-[var(--pac)]">{Math.round(s.sfxVolume * 100)}%</output>
                <button
                  type="button"
                  onClick={() => controller.previewSfx()}
                  className="text-[11px] px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[var(--ink)] cursor-pointer"
                >
                  Test
                </button>
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(s.sfxVolume * 100)}
              onChange={(e) => controller.updateSettings({ sfxVolume: Number(e.target.value) / 100 })}
              className="arcade-range"
            />
          </label>

          <label className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#d6e0ff] font-medium">Ambience &amp; Sirens</span>
              <div className="flex items-center gap-2.5">
                <output className="font-mono-num text-[var(--inky)]">{Math.round(s.musicVolume * 100)}%</output>
                {!ui.inGame && (
                  <button
                    type="button"
                    onClick={() => controller.previewAmbience()}
                    className="text-[11px] px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[var(--ink)] cursor-pointer"
                  >
                    Test
                  </button>
                )}
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(s.musicVolume * 100)}
              onChange={(e) => controller.updateSettings({ musicVolume: Number(e.target.value) / 100 })}
              className="arcade-range"
            />
          </label>
        </div>

        {/* Graphics & Visual Effects */}
        <div className="rounded-xl bg-[#060b24]/85 border border-white/10 p-4 flex flex-col gap-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-[#d6e0ff]">Graphics Renderer</span>
              {(!ui.glSupported || ui.glFailed) && (
                <span className="text-[11px] text-[var(--danger)]">WebGL2 unavailable — using Classic 2D</span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: '3d', label: '3D Bloom (WebGL2)' },
                  { id: 'classic', label: 'Classic 2D Neon' },
                ] as const
              ).map((opt) => {
                const disabled = opt.id === '3d' && (!ui.glSupported || ui.glFailed);
                const selected = s.graphics === opt.id && !disabled;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      controller.playUiSound('click');
                      controller.updateSettings({ graphics: opt.id });
                    }}
                    className={`min-h-[40px] rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                      selected
                        ? 'bg-[#2f6bff] text-white shadow-[0_0_16px_rgba(47,107,255,0.4)]'
                        : 'bg-white/[0.04] text-[var(--muted)] border border-white/10 hover:text-[var(--ink)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-[#d6e0ff] mb-2">Visual Effects &amp; Motion</div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'full', label: 'Full Effects' },
                  { id: 'reduced', label: 'Reduced Motion' },
                ] as const
              ).map((opt) => {
                const selected = s.effects === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      controller.playUiSound('click');
                      controller.updateSettings({ effects: opt.id });
                    }}
                    className={`min-h-[40px] rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      selected
                        ? 'bg-[#2f6bff] text-white shadow-[0_0_16px_rgba(47,107,255,0.4)]'
                        : 'bg-white/[0.04] text-[var(--muted)] border border-white/10 hover:text-[var(--ink)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/10">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-medium text-[#d6e0ff]">Ghost Emotes</span>
              <span className="text-[11px] text-[var(--muted)]">
                Show floating reaction icons above ghosts during near-misses and power pellets
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                controller.playUiSound('click');
                controller.updateSettings({ ghostEmotes: !s.ghostEmotes });
              }}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                s.ghostEmotes
                  ? 'bg-[#0e2636] border-[#38e89a]/40 text-[#72f5ba]'
                  : 'bg-[#361124] border-[#ff4b5c]/50 text-[#ff8f9b]'
              }`}
            >
              {s.ghostEmotes ? 'Emotes: ON' : 'Emotes: OFF'}
            </button>
          </div>
        </div>

        {/* Erase Data */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={handleErase}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              confirmErase
                ? 'bg-[var(--danger)] border-transparent text-white'
                : 'bg-[#250a18] border-[#ff4b5c]/35 text-[#ff939e] hover:border-[#ff4b5c]/70'
            }`}
          >
            {confirmErase ? 'Click again to confirm erase' : 'Erase all saved data'}
          </button>

          <button
            type="button"
            onClick={() => controller.setScreen(ui.settingsReturn)}
            className={BTN_PRIMARY}
          >
            Done
          </button>
        </div>
      </div>
    </OverlayShell>
  );
}

// -----------------------------------------------------------------------------
// Profile Overlay
// -----------------------------------------------------------------------------

const LIFETIME_LABELS: { key: keyof LifetimeStats; label: string; fmt?: (n: number) => string }[] = [
  { key: 'runs', label: 'Runs played' },
  { key: 'levelsCleared', label: 'Mazes cleared' },
  { key: 'dots', label: 'Dots eaten' },
  { key: 'pellets', label: 'Power pellets' },
  { key: 'ghosts', label: 'Ghosts captured' },
  { key: 'fourGhostChains', label: 'All-four chains' },
  { key: 'fruit', label: 'Fruit eaten' },
  { key: 'bosses', label: 'Bosses defeated' },
  { key: 'cured', label: 'Dots cured' },
  { key: 'wispsBanked', label: 'Wisps banked' },
  { key: 'playTimeSec', label: 'Time played', fmt: formatPlayTime },
];

function ProfileOverlay({ ui, controller }: { ui: UIState; controller: PacGameController }) {
  const p = ui.save.profile;
  const lvl = levelFromXp(p.xp);
  const titleName = titleForLevel(lvl.level);
  const [tab, setTab] = useState<'overview' | 'history'>('overview');

  const sortedAchievements = useMemo(() => {
    return [...ACHIEVEMENTS].sort((a, b) => {
      const ua = p.achievements[a.id] !== undefined ? 1 : 0;
      const ub = p.achievements[b.id] !== undefined ? 1 : 0;
      return ub - ua;
    });
  }, [p.achievements]);

  return (
    <OverlayShell maxWidth="max-w-[780px]">
      <div className="p-5 sm:p-6 flex flex-col gap-5 max-h-[88dvh]">
        <div className="flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold uppercase tracking-wider text-[var(--ink)]">
              Player Profile
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Level <span className="font-mono-num text-[var(--pac)]">{lvl.level}</span> of {MAX_LEVEL} · {titleName}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            {ui.auth.uid ? (
              <button
                type="button"
                disabled={ui.auth.busy}
                onClick={() => void controller.signOut()}
                className={BTN_GHOST}
              >
                <LogOut className="w-4 h-4 text-[#9ec4ff]" />
                <span className="max-w-[140px] truncate">{ui.auth.email ?? 'Sign out'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={ui.auth.busy}
                onClick={() => void controller.signIn()}
                className={BTN_SECONDARY}
              >
                <LogIn className="w-4 h-4 text-[#7eeeff]" />
                <span>{ui.auth.busy ? 'Signing in...' : 'Google Sign in'}</span>
              </button>
            )}
            {ui.auth.isAdmin && (
              <button
                type="button"
                onClick={() => {
                  controller.playUiSound('click');
                  controller.setScreen('admin');
                }}
                className={`${BTN_BASE} min-h-[42px] px-3.5 py-2 bg-[#2b1a07]/90 text-[#ffd85c] border border-[#ffd85c]/50 hover:border-[#ffd85c]`}
              >
                <Shield className="w-4 h-4" />
                <span>Admin</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                controller.playUiSound('click');
                controller.setScreen('missions');
              }}
              className={BTN_SECONDARY}
            >
              <Target className="w-4 h-4 text-[var(--ok)]" />
              <span>Missions</span>
            </button>
            <button
              type="button"
              onClick={() => {
                controller.playUiSound('click');
                controller.setScreen('shop');
              }}
              className={BTN_SECONDARY}
            >
              <ShoppingBag className="w-4 h-4 text-[var(--pac)]" />
              <span>Open shop</span>
            </button>
            <button
              type="button"
              onClick={() => controller.setScreen('title')}
              className={BTN_GHOST}
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          </div>
        </div>

        {/* Profile Section Tabs */}
        <div
          className="grid grid-cols-2 gap-1.5 shrink-0"
          role="tablist"
          aria-label="Profile sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'overview'}
            onClick={() => {
              controller.playUiSound('click');
              setTab('overview');
            }}
            className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center justify-center gap-2 focus-visible:outline-2 focus-visible:outline-[var(--pac)] ${
              tab === 'overview'
                ? 'bg-[#2f6bff] text-white shadow-[0_0_14px_rgba(47,107,255,0.35)]'
                : 'bg-[#070d2b]/80 text-[var(--muted)] border border-white/10 hover:text-[var(--ink)] hover:border-white/25'
            }`}
          >
            <span>Overview</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'history'}
            onClick={() => {
              controller.playUiSound('click');
              setTab('history');
            }}
            className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center justify-center gap-2 focus-visible:outline-2 focus-visible:outline-[var(--pac)] ${
              tab === 'history'
                ? 'bg-[#2f6bff] text-white shadow-[0_0_14px_rgba(47,107,255,0.35)]'
                : 'bg-[#070d2b]/80 text-[var(--muted)] border border-white/10 hover:text-[var(--ink)] hover:border-white/25'
            }`}
          >
            <span>Session History</span>
            <span
              className={`font-mono-num text-[11px] ${
                tab === 'history' ? 'text-white/80' : 'text-[var(--muted)]'
              }`}
            >
              ({p.sessionHistory.length})
            </span>
          </button>
        </div>

        <div className="overflow-y-auto arcade-scroll pr-1 flex flex-col gap-5">
          {tab === 'history' ? (
            <SessionHistoryPanel history={p.sessionHistory} controller={controller} />
          ) : (
            <>
              {/* XP & Coins Hero Card */}
              <div className="rounded-xl bg-[#060b24]/85 border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--ink)]">
                  Total XP: <span className="font-mono-num">{p.xp.toLocaleString()}</span>
                </span>
                <span className="font-mono-num text-[var(--muted)]">
                  {lvl.maxed ? 'MAX LEVEL' : `${lvl.into.toLocaleString()} / ${lvl.needed.toLocaleString()} to Lv ${lvl.level + 1}`}
                </span>
              </div>
              <div className="mt-2 h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#2f6bff] via-[#3af0ff] to-[var(--pac)]"
                  style={{ width: `${Math.round(lvl.progress * 100)}%` }}
                />
              </div>
            </div>
            <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0e1745] border border-white/10 shrink-0">
              <span className="coin-pip" />
              <span className="font-mono-num text-base font-bold text-[#ffd85c]">
                {p.coins.toLocaleString()}
              </span>
              <span className="text-xs text-[var(--muted)]">coins</span>
            </div>
          </div>

          {/* Lifetime Stats */}
          <div>
            <h3 className="font-display text-xs uppercase tracking-[0.14em] text-[var(--muted)] mb-2.5">
              Lifetime Stats
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {LIFETIME_LABELS.map((item) => {
                const raw = p.stats[item.key];
                const text = item.fmt ? item.fmt(raw) : raw.toLocaleString();
                return (
                  <div
                    key={item.key}
                    className="rounded-xl bg-[#060b24]/80 border border-white/10 px-3 py-2.5"
                  >
                    <div className="text-[11px] text-[var(--muted)] truncate">{item.label}</div>
                    <div className="mt-0.5 font-mono-num text-base font-bold text-[var(--ink)]">{text}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Best Scores by Mode */}
          <div>
            <h3 className="font-display text-xs uppercase tracking-[0.14em] text-[var(--muted)] mb-2.5">
              Best Scores by Mode
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {MODE_IDS.map((m) => (
                <div
                  key={m}
                  className="rounded-xl bg-[#060b24]/80 border border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                >
                  <span className="text-xs text-[#c7d3ff] truncate">
                    <ModeTitle modeId={m} name={MODES[m].name} colClassName="w-3 h-3 text-[#d9b47a]" />
                  </span>
                  <span className="font-mono-num text-xs font-bold text-[var(--pac)]">
                    {(ui.save.bestScores[m] ?? 0).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Achievements */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="font-display text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
                Achievements
              </h3>
              <span className="font-mono-num text-xs text-[var(--muted)]">
                {Object.keys(p.achievements).length} / {ACHIEVEMENTS.length} unlocked
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {sortedAchievements.map((a) => {
                const unlocked = p.achievements[a.id] !== undefined;
                const prog = !unlocked && a.progress ? a.progress(p) : null;
                return (
                  <div
                    key={a.id}
                    className={`rounded-xl border p-3 flex flex-col gap-1.5 ${
                      unlocked
                        ? 'bg-[#0e1c47]/85 border-[var(--border-bright)]'
                        : 'bg-[#060b24]/70 border-white/10 opacity-85'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {unlocked ? (
                          <Trophy className="w-4 h-4 text-[var(--pac)] shrink-0" />
                        ) : (
                          <Lock className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" />
                        )}
                        <span className="font-display text-sm font-bold text-[var(--ink)] truncate">
                          {a.name}
                        </span>
                      </div>
                      <span className="flex items-center gap-1 font-mono-num text-xs font-semibold text-[#ffd85c] shrink-0">
                        <span className="coin-pip" />+{a.coins}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--muted)]">{a.desc}</div>
                    {prog && (
                      <div className="mt-1 flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#4b7cff]"
                            style={{ width: `${Math.min(100, Math.round((prog[0] / prog[1]) * 100))}%` }}
                          />
                        </div>
                        <span className="font-mono-num text-[11px] text-[var(--muted)]">
                          {prog[0].toLocaleString()}/{prog[1].toLocaleString()}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
            </>
          )}
        </div>
      </div>
    </OverlayShell>
  );
}

interface SessionChartDatum {
  sessionNumber: number;
  label: string;
  score: number;
  ghosts: number;
  timeSec: number;
  mode: ModeId;
  modeName: string;
  level: number;
  endedAt: number;
  isPeak: boolean;
}

function formatAxisScore(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (value >= 1000) return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(value);
}

function SessionHistoryTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: SessionChartDatum }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  const dateText =
    d.endedAt > 0
      ? new Date(d.endedAt).toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        })
      : '';

  return (
    <div className="rounded-xl bg-[#070d2b]/95 border border-[var(--border-bright)] px-3.5 py-2.5 shadow-[0_14px_34px_rgba(0,0,0,0.72)] text-xs">
      <div className="flex items-center justify-between gap-4">
        <span className="font-display font-bold text-[var(--ink)]">{d.modeName}</span>
        <span className="font-mono-num text-[11px] text-[var(--muted)]">{d.label}</span>
      </div>
      <div className="mt-1.5 font-mono-num text-sm font-bold text-[var(--pac)]">
        {d.score.toLocaleString()} pts
      </div>
      <div className="mt-1 flex items-center gap-2 font-mono-num text-[11px] text-[#c7d3ff]">
        <span>{d.ghosts.toLocaleString()} ghosts</span>
        <span aria-hidden="true">·</span>
        <span>{formatPlayTime(d.timeSec)}</span>
        <span aria-hidden="true">·</span>
        <span>Lv {d.level}</span>
      </div>
      {dateText && <div className="mt-1 text-[10px] text-[var(--muted)]">{dateText}</div>}
    </div>
  );
}

function SessionHistoryPanel({
  history,
  controller,
}: {
  history: SessionHistoryEntry[];
  controller: PacGameController;
}) {
  const recent = useMemo(() => history.slice(-MAX_SESSION_HISTORY), [history]);

  const stats = useMemo(() => {
    if (recent.length === 0) {
      return { avgScore: 0, peakScore: 0, totalGhosts: 0, totalTimeSec: 0 };
    }
    let totalScore = 0;
    let peakScore = 0;
    let totalGhosts = 0;
    let totalTimeSec = 0;
    for (const item of recent) {
      totalScore += item.score;
      if (item.score > peakScore) peakScore = item.score;
      totalGhosts += item.ghosts;
      totalTimeSec += item.timeSec;
    }
    return {
      avgScore: Math.round(totalScore / recent.length),
      peakScore,
      totalGhosts,
      totalTimeSec,
    };
  }, [recent]);

  const chartData: SessionChartDatum[] = useMemo(() => {
    return recent.map((entry, idx) => ({
      sessionNumber: idx + 1,
      label: `#${idx + 1}`,
      score: entry.score,
      ghosts: entry.ghosts,
      timeSec: entry.timeSec,
      mode: entry.mode,
      modeName: MODES[entry.mode]?.name ?? entry.mode,
      level: entry.level,
      endedAt: entry.endedAt,
      isPeak: stats.peakScore > 0 && entry.score === stats.peakScore,
    }));
  }, [recent, stats.peakScore]);

  if (recent.length === 0) {
    return (
      <div className="rounded-xl bg-[#060b24]/85 border border-white/10 p-8 text-center flex flex-col items-center gap-3">
        <div className="font-display text-lg font-bold text-[var(--ink)]">No Session History Yet</div>
        <p className="max-w-[380px] text-xs sm:text-sm text-[var(--muted)] leading-relaxed">
          Finish a game run to record your score here. Your last {MAX_SESSION_HISTORY} game sessions will be charted automatically.
        </p>
        <button
          type="button"
          onClick={() => controller.startRun()}
          className={`${BTN_PRIMARY} mt-1`}
        >
          <Play className="w-4 h-4 fill-current" />
          <span>Play Now</span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Unboxed Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-1">
        <div>
          <div className="text-[11px] text-[var(--muted)]">Sessions charted</div>
          <div className="mt-0.5 font-mono-num text-base font-bold text-[var(--ink)]">
            {recent.length} / {MAX_SESSION_HISTORY}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-[var(--muted)]">Average score</div>
          <div className="mt-0.5 font-mono-num text-base font-bold text-[var(--inky)]">
            {stats.avgScore.toLocaleString()}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-[var(--muted)]">Best in last {recent.length}</div>
          <div className="mt-0.5 font-mono-num text-base font-bold text-[var(--pac)]">
            {stats.peakScore.toLocaleString()}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-[var(--muted)]">Total time</div>
          <div className="mt-0.5 font-mono-num text-base font-bold text-[var(--ink)]">
            {formatPlayTime(stats.totalTimeSec)}
          </div>
        </div>
      </div>

      {/* Recharts Bar Chart */}
      <div className="rounded-xl bg-[#060b24]/85 border border-white/10 p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
            Scores Across Last {recent.length} {recent.length === 1 ? 'Session' : 'Sessions'}
          </h3>
          <div className="flex items-center gap-4 text-[11px] text-[var(--muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#3af0ff]" aria-hidden="true" />
              <span>Session score</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[var(--pac)]" aria-hidden="true" />
              <span>Peak score</span>
            </span>
          </div>
        </div>

        <div className="w-full h-[260px] sm:h-[290px]" aria-label="Bar chart of last 10 game session scores">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 8, left: 0, bottom: 2 }}>
              <CartesianGrid stroke="rgba(138, 165, 255, 0.14)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: '#8d9bd1', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                axisLine={{ stroke: 'rgba(138, 165, 255, 0.24)' }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={formatAxisScore}
                width={48}
                tick={{ fill: '#8d9bd1', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(255, 255, 255, 0.05)' }}
                content={<SessionHistoryTooltip />}
              />
              <Bar dataKey="score" radius={[6, 6, 0, 0]} maxBarSize={42}>
                {chartData.map((entry) => (
                  <Cell
                    key={`${entry.sessionNumber}-${entry.endedAt}`}
                    fill={entry.isPeak ? '#ffe94a' : '#3af0ff'}
                    fillOpacity={entry.isPeak ? 0.95 : 0.82}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Chronological Session Breakdown (Newest First) */}
      <div>
        <h3 className="font-display text-xs uppercase tracking-[0.14em] text-[var(--muted)] mb-2">
          Recent Sessions
        </h3>
        <div className="divide-y divide-white/10 border-t border-white/10">
          {[...chartData].reverse().map((d) => (
            <div
              key={`${d.sessionNumber}-${d.endedAt}`}
              className="py-2.5 px-1 flex items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-mono-num text-[11px] text-[var(--muted)] w-6 shrink-0">
                  {d.label}
                </span>
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--ink)] truncate">
                    <ModeTitle modeId={d.mode} name={d.modeName} colClassName="w-3 h-3 text-[#d9b47a]" />
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] font-mono-num text-[var(--muted)]">
                    <span>Lv {d.level}</span>
                    <span aria-hidden="true">·</span>
                    <span>{d.ghosts.toLocaleString()} ghosts</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatPlayTime(d.timeSec)}</span>
                  </div>
                </div>
              </div>
              <div
                className={`font-mono-num text-sm font-bold shrink-0 ${
                  d.isPeak ? 'text-[var(--pac)]' : 'text-[var(--ink)]'
                }`}
              >
                {d.score.toLocaleString()} pts
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Daily Missions Overlay
// -----------------------------------------------------------------------------

function DailyMissionsOverlay({ ui, controller }: { ui: UIState; controller: PacGameController }) {
  const p = ui.save.profile;
  const lvl = levelFromXp(p.xp);
  const titleName = titleForLevel(lvl.level);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      controller.save.refreshDailyMissions(t);
    }, 30000);
    return () => window.clearInterval(id);
  }, [controller]);

  const views = useMemo(() => missionViews(p.dailyMissions, now), [p.dailyMissions, now]);
  const completedCount = views.filter((m) => m.completed).length;
  const claimable = views.filter((m) => m.claimable);
  const totalClaimCoins = claimable.reduce((sum, m) => sum + m.def.coins, 0);
  const totalClaimXp = claimable.reduce((sum, m) => sum + m.def.xp, 0);
  const resetCountdown = formatResetCountdown(msUntilNextLocalDay(now));

  return (
    <OverlayShell maxWidth="max-w-[620px]">
      <div className="p-5 sm:p-6 flex flex-col gap-5 max-h-[88dvh]">
        <div className="flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold uppercase tracking-wider text-[var(--ink)]">
              Daily Missions
            </h2>
            <p className="text-xs text-[var(--muted)] flex items-center gap-1.5 mt-0.5">
              <Clock className="w-3.5 h-3.5 text-[var(--inky)]" />
              <span>
                Resets in <span className="font-mono-num text-[var(--ink)]">{resetCountdown}</span> ·{' '}
                <span className="font-mono-num text-[var(--ok)]">{completedCount}/3</span> done
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap justify-end">
            {claimable.length > 1 && (
              <button
                type="button"
                onClick={() => controller.claimAllDailyMissions()}
                className={`${BTN_PRIMARY} min-h-[38px] px-3.5 py-2 text-xs`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Claim All</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                controller.playUiSound('click');
                controller.setScreen('profile');
              }}
              className={BTN_SECONDARY}
            >
              <User className="w-4 h-4 text-[var(--inky)]" />
              <span>Profile</span>
            </button>
            <button
              type="button"
              onClick={() => controller.setScreen('title')}
              className={BTN_GHOST}
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          </div>
        </div>

        <div className="overflow-y-auto arcade-scroll pr-1 flex flex-col gap-4">
          {/* Level & Coin Summary */}
          <div className="rounded-xl bg-[#060b24]/85 border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--ink)]">
                  Level <span className="font-mono-num text-[var(--pac)]">{lvl.level}</span> · {titleName}
                </span>
                <span className="font-mono-num text-[var(--muted)]">
                  {lvl.maxed
                    ? 'MAX LEVEL'
                    : `${lvl.into.toLocaleString()} / ${lvl.needed.toLocaleString()} to Lv ${lvl.level + 1}`}
                </span>
              </div>
              <div className="mt-2 h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#2f6bff] via-[#3af0ff] to-[var(--pac)] transition-[width] duration-500 ease-out"
                  style={{ width: `${Math.round(lvl.progress * 100)}%` }}
                />
              </div>
            </div>
            <div className="flex items-center gap-4 shrink-0 sm:border-l sm:border-white/10 sm:pl-4">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[var(--muted)]">Coins</div>
                <div className="font-mono-num text-lg font-bold text-[#ffd85c] flex items-center gap-1.5">
                  <span className="coin-pip" />
                  <span>{p.coins.toLocaleString()}</span>
                </div>
              </div>
              {claimable.length > 0 && (
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[var(--muted)]">Ready</div>
                  <div className="font-mono-num text-xs font-bold text-[var(--ok)]">
                    +{totalClaimXp} XP · +{totalClaimCoins}c
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3 Daily Mission Cards */}
          <div className="flex flex-col gap-2.5">
            {views.map((m) => {
              const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
              const unit = m.def.unit ?? '';
              return (
                <div
                  key={m.def.id}
                  className={`rounded-xl p-4 border transition-colors ${
                    m.claimable
                      ? 'bg-[#101c48]/95 border-[#ffd85c]/55'
                      : m.claimed
                        ? 'bg-[#061428]/70 border-[#38e89a]/30'
                        : 'bg-[#060b24]/85 border-white/10'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2 flex-wrap">
                        <h3 className="font-display text-sm sm:text-base font-bold text-[var(--ink)]">
                          {m.def.name}
                        </h3>
                        <span className="font-mono-num text-xs font-bold flex items-center gap-2 shrink-0">
                          <span className="text-[var(--inky)]">+{m.def.xp} XP</span>
                          <span className="text-[#ffd85c] inline-flex items-center gap-1">
                            <span className="coin-pip" />+{m.def.coins}
                          </span>
                        </span>
                      </div>
                      <p className="text-xs text-[var(--muted)] mt-0.5">{m.def.desc}</p>
                    </div>

                    <div className="shrink-0 flex items-center justify-end">
                      {m.claimable ? (
                        <button
                          type="button"
                          onClick={() => controller.claimDailyMission(m.def.id)}
                          className={`${BTN_PRIMARY} min-h-[38px] px-4 py-1.5 text-xs`}
                        >
                          <span>Claim</span>
                        </button>
                      ) : m.claimed ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ok)] whitespace-nowrap px-2">
                          <Check className="w-4 h-4" />
                          <span>Claimed</span>
                        </span>
                      ) : (
                        <span className="font-mono-num text-xs font-semibold text-[var(--muted)] whitespace-nowrap px-2">
                          {pct}%
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-3">
                    <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-[width] duration-300 ease-out ${
                          m.completed
                            ? 'bg-gradient-to-r from-[#38e89a] to-[var(--pac)]'
                            : 'bg-gradient-to-r from-[#2f6bff] to-[#3af0ff]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="font-mono-num text-xs text-[#c7d3ff] shrink-0">
                      {m.progress.toLocaleString()}
                      {unit} / {m.target.toLocaleString()}
                      {unit}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="text-[11px] text-[var(--muted)] text-center">
            Play any mode to advance your daily objectives and level up faster.
          </p>
        </div>
      </div>
    </OverlayShell>
  );
}

// -----------------------------------------------------------------------------
// Shop Overlay
// -----------------------------------------------------------------------------

type ShopTab = CosmeticCategory | 'roster';

const SHOP_TABS: { id: ShopTab; label: string }[] = [
  { id: 'pac', label: 'Pac-Man' },
  { id: 'roster', label: 'Ghost Squad' },
  { id: 'ghost', label: 'Ghost Colors' },
  { id: 'maze', label: 'Mazes' },
  { id: 'trail', label: 'Trails' },
];

function ShopOverlay({ ui, controller }: { ui: UIState; controller: PacGameController }) {
  const profile = ui.save.profile;
  const lvl = levelFromXp(profile.xp).level;
  const modeWall = controller.modeWall(ui.save.settings.mode);
  const [tab, setTab] = useState<ShopTab>('pac');
  const [selectedId, setSelectedId] = useState<string>(() => equippedItem(profile, 'pac').id);
  const [activeSlot, setActiveSlot] = useState<number>(1);
  const [inspectedGhostId, setInspectedGhostId] = useState<GhostId>(
    () => profile.ghostLineup[1] ?? 'pinky',
  );
  const [colorTrayOpen, setColorTrayOpen] = useState(false);
  const [previewMatchedTrail, setPreviewMatchedTrail] = useState(false);
  const [previewMode, setPreviewMode] = useState<ShopPreviewMode>(() =>
    ui.save.settings.graphics === '3d' && ui.glSupported && !ui.glFailed ? '2.5d' : '2d',
  );
  const [chaosRoll, setChaosRoll] = useState(0);
  const [achievementDetail, setAchievementDetail] = useState<AchievementDef | null>(null);
  const [hoverTip, setHoverTip] = useState<{
    text: string;
    rect: { left: number; top: number; bottom: number; width: number };
  } | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<ShopPreview | null>(null);

  const showHoverTip = (el: HTMLElement, text: string) => {
    const r = el.getBoundingClientRect();
    setHoverTip({ text, rect: { left: r.left, top: r.top, bottom: r.bottom, width: r.width } });
  };
  const clearHoverTip = () => setHoverTip(null);

  const cosmeticTab: CosmeticCategory = tab === 'roster' ? 'ghost' : tab;
  const items = useMemo(
    () => (tab === 'trail' ? visibleTrailsForProfile(profile) : tab === 'roster' ? [] : itemsIn(cosmeticTab)),
    [tab, cosmeticTab, profile],
  );
  const activeItem = useMemo(() => {
    const found = cosmeticById(selectedId);
    if (found && found.category === cosmeticTab) return found;
    return equippedItem(profile, cosmeticTab);
  }, [selectedId, cosmeticTab, profile]);

  const matchedTrail = useMemo(
    () => (tab === 'pac' ? matchingTrailForPac(activeItem.id) : undefined),
    [tab, activeItem.id],
  );
  const showTrailMenu = tab === 'pac' && colorTrayOpen && !!matchedTrail;

  useEffect(() => {
    if (tab === 'roster') {
      const safeSlot = Math.max(1, Math.min(activeSlot, Math.max(1, profile.ghostSlots - 1)));
      setActiveSlot(safeSlot);
      setInspectedGhostId(profile.ghostLineup[safeSlot] ?? 'pinky');
    } else {
      setSelectedId(equippedItem(profile, tab).id);
    }
    setColorTrayOpen(false);
    setPreviewMatchedTrail(false);
    setHoverTip(null);
  }, [tab]);

  useEffect(() => {
    const maxSlot = Math.max(1, profile.ghostSlots - 1);
    if (activeSlot < 1 || activeSlot > maxSlot) {
      setActiveSlot(maxSlot);
    }
  }, [profile.ghostSlots, activeSlot]);

  useEffect(() => {
    if (!achievementDetail) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        setAchievementDetail(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [achievementDetail]);

  const previewLook = useMemo(() => {
    void chaosRoll;
    if (tab === 'roster') {
      const lineupPreview = [...profile.ghostLineup];
      if (inspectedGhostId && !lineupPreview.includes(inspectedGhostId) && activeSlot >= 1 && activeSlot < lineupPreview.length) {
        lineupPreview[activeSlot] = inspectedGhostId;
      }
      return controller.cosmeticLookPreview({}, undefined, lineupPreview);
    }
    const overrides: Partial<Record<CosmeticCategory, string>> = { [tab]: activeItem.id };
    if (showTrailMenu && matchedTrail && previewMatchedTrail) {
      overrides.trail = matchedTrail.id;
    }
    return controller.cosmeticLookPreview(overrides, undefined, profile.ghostLineup);
  }, [tab, inspectedGhostId, activeSlot, activeItem.id, showTrailMenu, matchedTrail, previewMatchedTrail, ui.look, profile.ghostLineup, controller, chaosRoll]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const sp = new ShopPreview(
      canvas,
      () => ui.effectiveReduced,
      (ev) => controller.playPortalSound(ev),
      previewMode,
    );
    previewRef.current = sp;
    sp.setLook(previewLook, modeWall);
    sp.start();
    return () => {
      sp.stop();
      previewRef.current = null;
    };
  }, [ui.effectiveReduced, controller]);

  useEffect(() => {
    previewRef.current?.setLook(previewLook, modeWall);
  }, [previewLook, modeWall]);

  useEffect(() => {
    previewRef.current?.setViewMode(previewMode);
  }, [previewMode]);

  const owned = isOwned(profile, activeItem.id);
  const equipped = equippedItem(profile, cosmeticTab).id === activeItem.id;
  const reqText = !owned ? unmetRequirement(profile, activeItem) : null;
  const reqAch = requiredAchievementFor(activeItem);
  const reqAchUnlocked = reqAch ? profile.achievements[reqAch.id] !== undefined : false;
  const lockedByAch = !owned && !!reqAch && !reqAchUnlocked;
  const buyCheck = canBuy(profile, activeItem.id);

  let actionLabel: React.ReactNode = 'Equipped';
  let actionDisabled = true;
  let actionPrimary = false;
  if (!owned) {
    if (lockedByAch && reqAch) {
      actionLabel = (
        <>
          <Lock className="w-3.5 h-3.5 text-[var(--muted)]" />
          <span>Locked ·</span>
          <span className="text-[#ffe94a] underline decoration-[#ffe94a]/70 underline-offset-2">
            {reqAch.name}
          </span>
        </>
      );
      actionDisabled = false;
      actionPrimary = false;
    } else if (reqText) {
      actionLabel = `Locked · ${reqText}`;
      actionDisabled = true;
    } else if (!buyCheck.ok) {
      actionLabel = `Need ${activeItem.price.toLocaleString()} coins`;
      actionDisabled = true;
    } else {
      actionLabel = `Buy & Equip · ${activeItem.price.toLocaleString()} coins`;
      actionDisabled = false;
      actionPrimary = true;
    }
  } else if (!equipped) {
    actionLabel = 'Equip';
    actionDisabled = false;
    actionPrimary = true;
  }

  // Matching trail status for the slide-out drawer
  const matchedOwned = matchedTrail ? isOwned(profile, matchedTrail.id) : false;
  const matchedEquipped = matchedTrail ? equippedItem(profile, 'trail').id === matchedTrail.id : false;
  const matchedReq = matchedTrail && !matchedOwned ? unmetRequirement(profile, matchedTrail) : null;
  const matchedBuy = matchedTrail ? canBuy(profile, matchedTrail.id) : { ok: false as const, reason: 'unknown' };

  let matchedActionLabel = 'Equipped';
  let matchedActionDisabled = true;
  if (matchedTrail) {
    if (!matchedOwned) {
      if (matchedReq) {
        matchedActionLabel = 'Own skin first';
        matchedActionDisabled = true;
      } else if (!matchedBuy.ok) {
        matchedActionLabel = `Need ${matchedTrail.price.toLocaleString()}`;
        matchedActionDisabled = true;
      } else {
        matchedActionLabel = `Buy & Equip · ${matchedTrail.price.toLocaleString()}`;
        matchedActionDisabled = false;
      }
    } else if (!matchedEquipped) {
      matchedActionLabel = 'Equip';
      matchedActionDisabled = false;
    }
  }

  const openAchievement = (ach: AchievementDef) => {
    controller.playUiSound('click');
    setAchievementDetail(ach);
  };

  const nextSlotCost = nextGhostSlotPrice(profile);
  const inspectedGhost = ghostDefById(inspectedGhostId);
  const activeSlotGhostId = profile.ghostLineup[activeSlot] ?? 'pinky';

  // Satisfy unused import guard for CATEGORIES if kept
  void CATEGORIES;

  return (
    <>
      <OverlayShell maxWidth="max-w-[760px]">
        <div className="p-5 sm:p-6 flex flex-col gap-3.5 max-h-[92dvh] overflow-y-auto arcade-scroll">
          {/* Header */}
          <div className="flex items-center justify-between gap-2.5 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="font-display text-xl sm:text-2xl font-bold uppercase tracking-wider text-[var(--ink)]">
                Shop
              </h2>
              <span className="text-xs font-mono-num text-[var(--muted)]">
                Level {lvl} · <span className="coin-pip" />{' '}
                <strong className="text-[#ffd85c]">{profile.coins.toLocaleString()}</strong> coins
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div
                className="inline-flex items-center p-0.5 rounded-xl bg-[#060b24]/90 border border-white/10 shrink-0"
                role="group"
                aria-label="Preview view mode"
              >
                {(['2d', '2.5d'] as const).map((m) => {
                  const active = previewMode === m;
                  const disabled = m === '2.5d' && (!ui.glSupported || ui.glFailed);
                  return (
                    <button
                      key={m}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        controller.playUiSound('click');
                        setPreviewMode(m);
                      }}
                      className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-[#2f6bff] text-white shadow-[0_0_12px_rgba(47,107,255,0.4)]'
                          : 'text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {m === '2.5d' ? '2.5D' : '2D'}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => controller.setScreen('title')}
                className={BTN_GHOST}
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
            </div>
          </div>

          {/* Live Animated Preview Canvas */}
          <div className="w-full rounded-xl bg-[#04071a] border border-[var(--border)] overflow-hidden shadow-inner shrink-0">
            <canvas ref={previewCanvasRef} className="w-full h-auto block" />
          </div>

          {/* Category Tabs */}
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 shrink-0" role="tablist" aria-label="Shop categories">
            {SHOP_TABS.map((c) => {
              const active = c.id === tab;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    controller.playUiSound('click');
                    setTab(c.id);
                  }}
                  className={`min-h-[38px] px-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#2f6bff] text-white shadow-[0_0_14px_rgba(47,107,255,0.35)]'
                      : 'bg-[#070d2b]/80 text-[var(--muted)] border border-white/10 hover:text-[var(--ink)]'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          {tab === 'roster' ? (
            <>
              {/* Active Run Ghost Slots (4 starter + 2 extra purchasable) */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-display uppercase tracking-[0.12em] text-[var(--muted)]">
                    Run Slots ({profile.ghostSlots}/{MAX_GHOST_SLOTS})
                  </span>
                  <span className="text-[11px] text-[#9eb0f0]">
                    Slot 1 locked to Blinky · pick Slots 2–{profile.ghostSlots} below
                  </span>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {Array.from({ length: MAX_GHOST_SLOTS }).map((_, idx) => {
                    const unlocked = idx < profile.ghostSlots;
                    if (!unlocked) {
                      const isNextUnlock = idx === profile.ghostSlots;
                      const slotPrice = GHOST_SLOT_PRICES[idx - MIN_GHOST_SLOTS];
                      const canAfford = isNextUnlock && profile.coins >= slotPrice;
                      const slotTip = isNextUnlock
                        ? `Add another stalker to the maze for ${slotPrice} coins. Ghost unions hate unpaid overtime.`
                        : `Unlock Slot ${idx} first — ghosts insist on strict seniority.`;
                      return (
                        <button
                          key={`slot-${idx}`}
                          type="button"
                          disabled={!isNextUnlock}
                          onMouseEnter={(e) => showHoverTip(e.currentTarget, slotTip)}
                          onMouseLeave={clearHoverTip}
                          onFocus={(e) => showHoverTip(e.currentTarget, slotTip)}
                          onBlur={clearHoverTip}
                          onClick={() => {
                            if (isNextUnlock) controller.buyExtraGhostSlot();
                          }}
                          className={`rounded-xl p-2 border border-dashed text-left flex flex-col justify-between gap-1.5 min-h-[64px] transition-all ${
                            isNextUnlock
                              ? canAfford
                                ? 'bg-[#101c4a]/80 border-[#ffd85c]/65 hover:border-[#ffd85c] cursor-pointer shadow-[0_0_14px_rgba(255,216,92,0.16)]'
                                : 'bg-[#070d2b]/65 border-white/20 hover:border-white/35 cursor-pointer'
                              : 'bg-[#05081d]/60 border-white/10 opacity-55 cursor-not-allowed'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                              Slot {idx + 1}
                            </span>
                            <Lock className="w-3 h-3 text-[var(--muted)] shrink-0" />
                          </div>
                          <div className="text-[11px] font-mono-num font-bold text-[#ffd85c] truncate">
                            {isNextUnlock ? `Unlock · ${slotPrice}` : `Slot ${idx} req`}
                          </div>
                        </button>
                      );
                    }

                    const isLeadLocked = idx === 0;
                    const ghostId = isLeadLocked ? 'blinky' : (profile.ghostLineup[idx] ?? 'pinky');
                    const def = ghostDefById(ghostId);
                    const ghostCol = ui.look.ghosts[ghostId];
                    const selected = !isLeadLocked && activeSlot === idx;
                    const equippedSlotTip = isLeadLocked
                      ? `Slot 1 (${def.name} · Locked Lead): Always hunts from the front. ${def.tooltip}`
                      : `Slot ${idx + 1} (${def.name}): ${def.tooltip}`;
                    return (
                      <button
                        key={`slot-${idx}`}
                        type="button"
                        onMouseEnter={(e) => showHoverTip(e.currentTarget, equippedSlotTip)}
                        onMouseLeave={clearHoverTip}
                        onFocus={(e) => showHoverTip(e.currentTarget, equippedSlotTip)}
                        onBlur={clearHoverTip}
                        onClick={() => {
                          controller.playUiSound('click');
                          if (!isLeadLocked) setActiveSlot(idx);
                          setInspectedGhostId(ghostId);
                        }}
                        className={`rounded-xl p-2 border text-left flex flex-col justify-between gap-1.5 min-h-[64px] transition-all cursor-pointer ${
                          isLeadLocked
                            ? 'bg-[#0a102c]/90 border-[#ff5268]/35 hover:border-[#ff5268]/60'
                            : selected
                              ? 'bg-[#13205a] border-[var(--pac)]/85 shadow-[0_0_16px_rgba(255,233,74,0.2)]'
                              : 'bg-[#060b24]/85 border-white/15 hover:border-white/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] uppercase tracking-wider text-[var(--muted)] flex items-center gap-1">
                            Slot {idx + 1}
                            {isLeadLocked && <Lock className="w-2.5 h-2.5 text-[#ff7c8e]" />}
                          </span>
                          <span
                            className="w-3.5 h-3.5 rounded-t-full rounded-b-sm shrink-0 border border-white/20"
                            style={{ background: ghostCol, boxShadow: `0 0 8px ${ghostCol}88` }}
                          />
                        </div>
                        <div className="text-xs font-bold text-[var(--ink)] truncate">{def.name}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Ghost Roster Grid */}
              <div
                onScroll={clearHoverTip}
                className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 overflow-y-auto arcade-scroll pr-1 max-h-[168px]"
              >
                {GHOST_ROSTER.map((g) => {
                  const isLockedLead = g.id === 'blinky';
                  const ghostUnlocked = isGhostUnlocked(g.id, lvl);
                  const slotIdx = isLockedLead ? 0 : profile.ghostLineup.indexOf(g.id);
                  const inLineup = ghostUnlocked && slotIdx >= 0;
                  const inSelectedSlot = ghostUnlocked && !isLockedLead && slotIdx === activeSlot;
                  const ghostCol = ui.look.ghosts[g.id];
                  const selectedInfo = inspectedGhostId === g.id;
                  const cardTip = isLockedLead
                    ? `Always locked in Slot 1 — ${g.tooltip}`
                    : !ghostUnlocked
                      ? `Unlocks at Level ${g.unlockLevel} — ${g.tooltip}`
                      : g.tooltip;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onMouseEnter={(e) => showHoverTip(e.currentTarget, cardTip)}
                      onMouseLeave={clearHoverTip}
                      onFocus={(e) => showHoverTip(e.currentTarget, cardTip)}
                      onBlur={clearHoverTip}
                      onClick={() => {
                        setInspectedGhostId(g.id);
                        if (isLockedLead) {
                          controller.playUiSound('click');
                          return;
                        }
                        if (!ghostUnlocked || activeSlotGhostId !== g.id) {
                          controller.assignGhostSlot(activeSlot, g.id);
                        } else {
                          controller.playUiSound('click');
                        }
                      }}
                      className={`text-left rounded-xl p-2.5 border transition-all flex flex-col gap-1.5 ${
                        isLockedLead
                          ? selectedInfo
                            ? 'bg-[#141432]/90 border-[#ff7c8e]/65 cursor-default'
                            : 'bg-[#080d26]/75 border-[#ff5268]/25 opacity-85 cursor-default'
                          : !ghostUnlocked
                            ? selectedInfo
                              ? 'bg-[#0c1438]/90 border-white/30 opacity-85 cursor-pointer'
                              : 'bg-[#060b24]/60 border-white/10 opacity-70 hover:opacity-90 cursor-pointer'
                            : inSelectedSlot
                              ? 'bg-[#121e56] border-[var(--pac)]/80 shadow-[0_0_16px_rgba(255,233,74,0.22)] cursor-pointer'
                              : selectedInfo
                                ? 'bg-[#0e1948] border-[var(--border-bright)] cursor-pointer'
                                : 'bg-[#060b24]/80 border-white/10 hover:border-white/25 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="w-7 h-7 rounded-t-full rounded-b-md border border-white/20 shrink-0 flex items-center justify-center gap-0.5"
                          style={{ background: ghostCol, boxShadow: `0 0 12px ${ghostCol}55` }}
                        >
                          <span className="w-1.5 h-2 rounded-full bg-white" />
                          <span className="w-1.5 h-2 rounded-full bg-white" />
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {isLockedLead ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#ff5268]/18 text-[#ff8a99] text-[10px] font-mono-num font-bold">
                              <Lock className="w-3 h-3" />
                              S1 Fixed
                            </span>
                          ) : !ghostUnlocked ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/8 text-[var(--muted)] text-[10px] font-mono-num font-bold">
                              <Lock className="w-3 h-3" />
                              Lv {g.unlockLevel}
                            </span>
                          ) : inLineup ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#38e89a]/18 text-[#72f5ba] text-[10px] font-mono-num font-bold">
                              <Check className="w-3 h-3" />
                              S{slotIdx + 1}
                            </span>
                          ) : g.isNew ? (
                            <span className="px-1.5 py-0.5 rounded bg-[#3af0ff]/18 text-[#7eeeff] text-[10px] font-bold uppercase tracking-wider">
                              New · Free
                            </span>
                          ) : (
                            <span className="text-[11px] text-[var(--muted)]">Free</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-baseline justify-between gap-1.5">
                        <span className="text-xs font-semibold text-[var(--ink)] truncate">{g.name}</span>
                        <span className="text-[10px] text-[var(--muted)] truncate">{g.role}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Detail & Extra Slot Purchase Bar */}
              <div className="rounded-xl bg-[#060b24]/95 border border-white/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-sm font-bold text-[var(--ink)]">
                      {inspectedGhost.name}
                    </span>
                    <span className="text-[11px] font-medium text-[#7eeeff]">{inspectedGhost.role}</span>
                    {!isGhostUnlocked(inspectedGhost.id, lvl) ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#ffd85c]">
                        <Lock className="w-3 h-3" />
                        Level {inspectedGhost.unlockLevel}
                      </span>
                    ) : (
                      inspectedGhost.isNew && (
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--ok)]">
                          Free
                        </span>
                      )
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--muted)] leading-relaxed">{inspectedGhost.blurb}</p>
                  <p className="mt-0.5 text-[11px] italic text-[#9ec4ff]/80">“{inspectedGhost.tooltip}”</p>
                </div>
                {nextSlotCost !== null ? (
                  <button
                    type="button"
                    disabled={profile.coins < nextSlotCost}
                    onMouseEnter={(e) =>
                      showHoverTip(
                        e.currentTarget,
                        `More ghosts = more chaos = more ghosts to chomp per power pellet (${nextSlotCost} coins).`,
                      )
                    }
                    onMouseLeave={clearHoverTip}
                    onFocus={(e) =>
                      showHoverTip(
                        e.currentTarget,
                        `More ghosts = more chaos = more ghosts to chomp per power pellet (${nextSlotCost} coins).`,
                      )
                    }
                    onBlur={clearHoverTip}
                    onClick={() => controller.buyExtraGhostSlot()}
                    className={profile.coins >= nextSlotCost ? BTN_PRIMARY : BTN_SECONDARY}
                  >
                    <span>
                      {profile.coins >= nextSlotCost
                        ? `Buy Slot ${profile.ghostSlots + 1} · ${nextSlotCost}`
                        : `Slot ${profile.ghostSlots + 1} · ${nextSlotCost} coins`}
                    </span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#102446] border border-[#38e89a]/35 text-xs font-semibold text-[#72f5ba] whitespace-nowrap shrink-0">
                    <Check className="w-3.5 h-3.5" />
                    <span>All 6 slots unlocked</span>
                  </span>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Items Grid */}
              <div
                onScroll={clearHoverTip}
                className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 overflow-y-auto arcade-scroll pr-1 max-h-[190px]"
              >
                {items.map((item) => {
                  const itemOwned = isOwned(profile, item.id);
                  const itemEquipped = equippedItem(profile, cosmeticTab).id === item.id;
                  const itemReq = !itemOwned ? unmetRequirement(profile, item) : null;
                  const selected = item.id === activeItem.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={(e) => showHoverTip(e.currentTarget, item.tooltip)}
                      onMouseLeave={clearHoverTip}
                      onFocus={(e) => showHoverTip(e.currentTarget, item.tooltip)}
                      onBlur={clearHoverTip}
                      onClick={() => {
                        controller.playUiSound('click');
                        setSelectedId(item.id);
                        if (item.category === 'ghost' && item.random) {
                          setChaosRoll((n) => n + 1);
                        }
                        if (tab === 'pac') {
                          setColorTrayOpen(true);
                          setPreviewMatchedTrail(false);
                        }
                      }}
                      className={`text-left rounded-xl p-2.5 border transition-all cursor-pointer flex flex-col gap-2 ${
                        selected
                          ? 'bg-[#121e56] border-[var(--border-bright)] shadow-[0_0_16px_rgba(84,128,255,0.28)]'
                          : 'bg-[#060b24]/80 border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="w-7 h-7 rounded-lg border border-white/20 shrink-0 flex items-center justify-center overflow-hidden"
                          style={swatchStyle(item)}
                        >
                          {item.category === 'pac' && item.variant === 'azure' && (
                            <AzureFlameIcon className="w-6 h-6" />
                          )}
                          {item.category === 'pac' && item.variant === 'bomb' && (
                            <BombPacIcon className="w-6 h-6" />
                          )}
                          {item.category === 'ghost' && item.random && (
                            <Shuffle className="w-3.5 h-3.5 text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]" />
                          )}
                          {item.category === 'trail' && item.kind === 'beacon' && (
                            <SacredBrazierIcon className="w-5.5 h-5.5" />
                          )}
                          {item.category === 'trail' && item.kind === 'azure' && (
                            <AzureFlameIcon className="w-5.5 h-5.5" />
                          )}
                        </span>
                        {itemEquipped ? (
                          <Check className="w-4 h-4 text-[var(--ok)] shrink-0" />
                        ) : itemReq ? (
                          <Lock className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" />
                        ) : !itemOwned ? (
                          <span className="font-mono-num text-[11px] font-bold text-[#ffd85c]">
                            {item.price}
                          </span>
                        ) : (
                          <span className="text-[11px] text-[var(--muted)]">Owned</span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-[var(--ink)] truncate">{item.name}</div>
                    </button>
                  );
                })}
              </div>

              {/* Detail & Action Bar + Slide-Out Matching Trail Menu */}
              <div className="flex flex-col shrink-0">
                <div className="relative z-10 rounded-xl bg-[#060b24]/95 border border-white/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-display text-sm font-bold text-[var(--ink)]">{activeItem.name}</div>
                    <div className="text-xs text-[var(--muted)] flex flex-wrap items-center gap-x-1.5 gap-y-1">
                      <span>{activeItem.blurb}</span>
                      {reqAch ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{reqAchUnlocked ? 'Achievement:' : 'Requires:'}</span>
                          <button
                            type="button"
                            onClick={() => openAchievement(reqAch)}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#ffe94a]/14 hover:bg-[#ffe94a]/24 text-[#ffe94a] font-semibold underline decoration-[#ffe94a]/70 underline-offset-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ffe94a]"
                          >
                            <Trophy className="w-3 h-3 shrink-0" />
                            <span>{reqAch.name}</span>
                          </button>
                        </>
                      ) : reqText ? (
                        <span>· Requires: {reqText}</span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 text-[11px] italic text-[#9ec4ff]/80 truncate">
                      “{activeItem.tooltip}”
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={actionDisabled}
                    onClick={() => {
                      if (lockedByAch && reqAch) openAchievement(reqAch);
                      else controller.buyOrEquipCosmetic(activeItem.id);
                    }}
                    className={actionPrimary ? BTN_PRIMARY : BTN_SECONDARY}
                  >
                    {actionLabel}
                  </button>
                </div>

                <AnimatePresence>
                  {showTrailMenu && matchedTrail && (
                    <motion.div
                      key="pac-trail-drawer"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2, ease: EASE_OUT }}
                      className="overflow-hidden px-2"
                    >
                      <motion.div
                        initial={{ y: -22 }}
                        animate={{ y: 0 }}
                        exit={{ y: -18 }}
                        transition={{ duration: 0.2, ease: EASE_OUT }}
                        onMouseEnter={(e) => {
                          setPreviewMatchedTrail(true);
                          showHoverTip(e.currentTarget, matchedTrail.tooltip);
                        }}
                        onMouseLeave={() => {
                          setPreviewMatchedTrail(false);
                          clearHoverTip();
                        }}
                        onFocus={(e) => {
                          setPreviewMatchedTrail(true);
                          showHoverTip(e.currentTarget, matchedTrail.tooltip);
                        }}
                        onBlur={() => {
                          setPreviewMatchedTrail(false);
                          clearHoverTip();
                        }}
                        className="pt-2.5 pb-2.5 px-3.5 rounded-b-xl bg-[#09123b]/95 border border-t-0 border-[var(--border)] shadow-[0_12px_28px_rgba(0,0,0,0.5)] flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="w-10 h-5 rounded-md border border-white/15 shrink-0"
                            style={{
                              background:
                                matchedTrail.kind === 'rainbow'
                                  ? 'linear-gradient(90deg, rgba(255,74,74,0.2) 0%, #ff4a4a 25%, #ffe94a 45%, #4aff7a 65%, #4ab8ff 85%, #c04aff 100%)'
                                  : matchedTrail.kind === 'hellfire'
                                    ? 'linear-gradient(90deg, rgba(117,4,22,0.2) 0%, #ff2138 35%, #ff7b24 72%, #ffe270 100%)'
                                    : matchedTrail.kind === 'angelic'
                                      ? 'linear-gradient(90deg, rgba(155,232,255,0.2) 0%, #9be8ff 35%, #fff6cc 72%, #ffffff 100%)'
                                      : matchedTrail.kind === 'azure'
                                        ? 'linear-gradient(90deg, rgba(15,78,255,0.2) 0%, #26b8ff 42%, #9cf2ff 78%, #ffffff 100%)'
                                        : `linear-gradient(90deg, transparent 0%, ${matchedTrail.color}55 48%, ${matchedTrail.color} 100%)`,
                              boxShadow:
                                matchedTrail.kind === 'rainbow'
                                  ? '0 0 12px rgba(255,255,255,0.28)'
                                  : `0 0 12px ${matchedTrail.color}55`,
                            }}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[var(--ink)] truncate">
                              {matchedTrail.name}
                            </div>
                            <div className="text-[11px] font-mono-num text-[var(--muted)] truncate">
                              {matchedTrail.price > 0
                                ? `Matching trail · ${matchedTrail.price} coins (1.5× cheaper)`
                                : 'Matching trail · Free'}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={matchedActionDisabled}
                          onClick={() => controller.buyOrEquipCosmetic(matchedTrail.id)}
                          className={`${
                            matchedActionDisabled ? BTN_SECONDARY : BTN_PRIMARY
                          } min-h-[38px] px-3.5 py-1.5 text-xs`}
                        >
                          {matchedReq && <Lock className="w-3.5 h-3.5 text-[var(--muted)]" />}
                          {matchedEquipped && <Check className="w-3.5 h-3.5 text-[var(--ok)]" />}
                          <span>{matchedActionLabel}</span>
                        </button>
                      </motion.div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </>
          )}
        </div>
      </OverlayShell>

      {/* Funny Floating Shop Tooltip */}
      <AnimatePresence>
        {hoverTip && (() => {
          const showBelow = hoverTip.rect.top < 88;
          const centerX = hoverTip.rect.left + hoverTip.rect.width / 2;
          const clampedLeft =
            typeof window !== 'undefined'
              ? Math.min(Math.max(centerX, 136), window.innerWidth - 136)
              : centerX;
          return (
            <motion.div
              key={hoverTip.text}
              initial={{ opacity: 0, y: showBelow ? -4 : 4, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: showBelow ? -4 : 4, scale: 0.96 }}
              transition={{ duration: 0.14, ease: EASE_OUT }}
              className="fixed z-50 pointer-events-none max-w-[255px]"
              style={{
                left: clampedLeft,
                top: showBelow ? hoverTip.rect.bottom + 8 : hoverTip.rect.top - 8,
                transform: showBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
              }}
            >
              <div className="rounded-xl bg-[#071033]/96 border border-[#76c6ff]/50 px-3 py-2 shadow-[0_12px_30px_rgba(0,0,0,0.85),0_0_16px_rgba(56,216,255,0.22)] backdrop-blur-md text-[11px] leading-snug text-[#eef6ff] text-center">
                {hoverTip.text}
              </div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* Achievement Requirement Details Menu */}
      <AnimatePresence>
        {achievementDetail && (
          <AchievementDetailModal
            achievement={achievementDetail}
            profile={profile}
            onClose={() => {
              controller.playUiSound('click');
              setAchievementDetail(null);
            }}
          />
        )}
      </AnimatePresence>
    </>
  );
}

function AchievementDetailModal({
  achievement,
  profile,
  onClose,
}: {
  achievement: AchievementDef;
  profile: UIState['save']['profile'];
  onClose: () => void;
}) {
  const unlocked = profile.achievements[achievement.id] !== undefined;
  const prog = !unlocked && achievement.progress ? achievement.progress(profile) : null;
  const unlocks = itemsRequiringAchievement(achievement.id);
  const remainingModes =
    !unlocked && achievement.id === 'wellRounded'
      ? MODE_IDS.filter((m) => (profile.modeRuns[m] ?? 0) === 0).map((m) => MODES[m].name)
      : [];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onClick={onClose}
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#020512]/78 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shop-achievement-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 6 }}
        transition={{ duration: 0.18, ease: EASE_OUT }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[400px] rounded-2xl bg-[#0a1133] border border-[var(--border-bright)] shadow-[0_24px_64px_rgba(0,0,0,0.85)] p-5 flex flex-col gap-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#ffe94a]/14 border border-[#ffe94a]/35 flex items-center justify-center shrink-0">
              <Trophy className="w-4.5 h-4.5 text-[#ffe94a]" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">
                Required Achievement
              </div>
              <h3
                id="shop-achievement-title"
                className="font-display text-lg font-bold text-[#ffe94a] truncate"
              >
                {achievement.name}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close achievement details"
            className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
          <span className={unlocked ? 'text-[var(--ok)] font-semibold' : 'text-[#ff8f9b] font-semibold'}>
            {unlocked ? 'Unlocked' : 'Locked'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1 font-mono-num text-[#ffd85c] font-semibold">
            <span className="coin-pip" />+{achievement.coins} coins reward
          </span>
        </div>

        <div className="rounded-xl bg-[#060b24]/90 border border-white/10 p-3.5 flex flex-col gap-2">
          <div className="text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">
            How to get it
          </div>
          <p className="text-sm text-[var(--ink)] leading-relaxed">{achievement.desc}</p>

          {prog && (
            <div className="pt-1 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs font-mono-num text-[var(--muted)]">
                <span>Progress</span>
                <span className="text-[var(--ink)] font-semibold">
                  {prog[0].toLocaleString()} / {prog[1].toLocaleString()}
                </span>
              </div>
              <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#2f6bff] via-[#3af0ff] to-[#ffe94a]"
                  style={{ width: `${Math.min(100, Math.round((prog[0] / prog[1]) * 100))}%` }}
                />
              </div>
            </div>
          )}

          {remainingModes.length > 0 && (
            <div className="pt-1 text-xs text-[#c7d3ff] leading-relaxed">
              <span className="text-[var(--muted)]">Modes remaining: </span>
              {remainingModes.join(', ')}
            </div>
          )}
        </div>

        {unlocks.length > 0 && (
          <div className="text-xs text-[var(--muted)]">
            Unlocks in Shop:{' '}
            <span className="text-[var(--ink)] font-semibold">
              {unlocks.map((u) => u.name).join(', ')}
            </span>
          </div>
        )}

        <button type="button" onClick={onClose} className={`${BTN_PRIMARY} w-full`}>
          Got it
        </button>
      </motion.div>
    </motion.div>
  );
}

// -----------------------------------------------------------------------------
// Admin Panel Overlay (Strictly restricted to sodaghost30@gmail.com)
// -----------------------------------------------------------------------------

type AdminUnlockTab = CosmeticCategory | 'achievements' | 'slots';

const ADMIN_UNLOCK_TABS: { id: AdminUnlockTab; label: string }[] = [
  { id: 'pac', label: 'Pac-Man' },
  { id: 'ghost', label: 'Ghost Colors' },
  { id: 'maze', label: 'Mazes' },
  { id: 'trail', label: 'Trails' },
  { id: 'achievements', label: 'Achievements' },
  { id: 'slots', label: 'Ghost Slots' },
];

function AdminOverlay({ ui, controller }: { ui: UIState; controller: PacGameController }) {
  const p = ui.save.profile;
  const lvl = levelFromXp(p.xp).level;
  const [giveCoinsInput, setGiveCoinsInput] = useState('500');
  const [setCoinsInput, setSetCoinsInput] = useState(() => String(p.coins));
  const [giveLevelInput, setGiveLevelInput] = useState('1');
  const [setLevelInput, setSetLevelInput] = useState(() => String(lvl));
  const [unlockTab, setUnlockTab] = useState<AdminUnlockTab>('ghost');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const resetTimeoutRef = useRef<number>(0);
  useEffect(() => () => window.clearTimeout(resetTimeoutRef.current), []);

  useEffect(() => {
    setSetCoinsInput(String(p.coins));
  }, [p.coins]);

  useEffect(() => {
    setSetLevelInput(String(lvl));
  }, [lvl]);

  if (!ui.auth.isAdmin) return null;

  const totalPaidCosmetics = CATALOG.filter((c) => c.price > 0).length;
  const ownedPaidCount = CATALOG.filter((c) => c.price > 0 && isOwned(p, c.id)).length;
  const achUnlockedCount = Object.keys(p.achievements).length;
  const query = searchQuery.trim().toLowerCase();

  const filteredCosmetics =
    unlockTab === 'achievements' || unlockTab === 'slots'
      ? []
      : itemsIn(unlockTab).filter(
          (item) =>
            !query ||
            item.name.toLowerCase().includes(query) ||
            item.id.toLowerCase().includes(query) ||
            item.blurb.toLowerCase().includes(query),
        );

  const filteredAchievements =
    unlockTab === 'achievements'
      ? ACHIEVEMENTS.filter(
          (a) =>
            !query ||
            a.name.toLowerCase().includes(query) ||
            a.desc.toLowerCase().includes(query) ||
            a.id.toLowerCase().includes(query),
        )
      : [];

  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      resetTimeoutRef.current = window.setTimeout(() => setConfirmReset(false), 4000);
      return;
    }
    setConfirmReset(false);
    controller.resetSavedData();
  };

  return (
    <OverlayShell maxWidth="max-w-[820px]">
      <div className="p-5 sm:p-6 flex flex-col gap-4 max-h-[90dvh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 shrink-0 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#ffd85c]/15 border border-[#ffd85c]/45 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-[#ffd85c]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xl sm:text-2xl font-bold uppercase tracking-wider text-[#ffd85c]">
                Admin Panel
              </h2>
              <p className="text-xs text-[var(--muted)] truncate">
                Verified Owner · <span className="text-[var(--ink)]">{ui.auth.email}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => controller.setScreen('title')}
            className={BTN_GHOST}
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
        </div>

        <div className="overflow-y-auto arcade-scroll pr-1 flex flex-col gap-4">
          {/* Live Profile Snapshot */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <StatTile label="Level" value={`${lvl} / ${MAX_LEVEL}`} accent="text-[var(--pac)]" />
            <StatTile label="Coins" value={p.coins.toLocaleString()} accent="text-[#ffd85c]" />
            <StatTile label="Cosmetics" value={`${ownedPaidCount} / ${totalPaidCosmetics}`} accent="text-[#7eeeff]" />
            <StatTile
              label="Achievements / Slots"
              value={`${achUnlockedCount}/${ACHIEVEMENTS.length} · ${p.ghostSlots}S`}
            />
          </div>

          {/* One-Click Mega Unlocks */}
          <div className="rounded-xl bg-[#060b24]/90 border border-[#ffd85c]/25 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-display text-xs uppercase tracking-[0.14em] text-[#ffd85c]">
                Quick Unlocks
              </span>
              <span className="text-[11px] text-[var(--muted)]">
                Syncs automatically to your cloud profile
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => controller.adminUnlockEverything()}
                className={BTN_PRIMARY}
              >
                <Unlock className="w-4 h-4" />
                <span>Unlock Everything</span>
              </button>
              <button
                type="button"
                onClick={() => controller.adminUnlockAllCosmetics()}
                className={BTN_SECONDARY}
              >
                <Sparkles className="w-4 h-4 text-[#7eeeff]" />
                <span>All Cosmetics</span>
              </button>
              <button
                type="button"
                onClick={() => controller.adminUnlockAllAchievements()}
                className={BTN_SECONDARY}
              >
                <Trophy className="w-4 h-4 text-[#ffe94a]" />
                <span>All Achievements</span>
              </button>
              <button
                type="button"
                onClick={() => controller.adminSetGhostSlots(MAX_GHOST_SLOTS)}
                className={BTN_SECONDARY}
              >
                <span>Max Ghost Slots (6)</span>
              </button>
              <button
                type="button"
                onClick={() => controller.adminCompleteDailyMissions()}
                className={BTN_SECONDARY}
              >
                <Target className="w-4 h-4 text-[var(--ok)]" />
                <span>Complete Missions</span>
              </button>
              <button
                type="button"
                onClick={() => controller.adminResetDailyMissions()}
                className={BTN_SECONDARY}
              >
                <RotateCcw className="w-4 h-4 text-[#ff9db4]" />
                <span>Reset Missions</span>
              </button>
            </div>
          </div>

          {/* Money & Level Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Coins Panel */}
            <div className="rounded-xl bg-[#060b24]/90 border border-white/10 p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="font-display text-xs uppercase tracking-[0.14em] text-[#ffd85c] flex items-center gap-1.5">
                  <Coins className="w-3.5 h-3.5" />
                  <span>Money (Coins)</span>
                </span>
                <span className="font-mono-num text-xs text-[var(--ink)] font-bold">
                  {p.coins.toLocaleString()}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {[100, 500, 2500, 10000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => controller.adminGiveCoins(amt)}
                    className="min-h-[34px] px-2 rounded-lg bg-[#0d1745] border border-white/15 hover:border-[#ffd85c]/60 text-xs font-mono-num font-bold text-[#ffd85c] cursor-pointer"
                  >
                    +{amt >= 1000 ? `${amt / 1000}k` : amt}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={1000000000}
                  value={giveCoinsInput}
                  onChange={(e) => setGiveCoinsInput(e.target.value)}
                  aria-label="Give coins amount"
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#04071a] border border-white/15 text-xs font-mono-num text-[var(--ink)] focus:outline-none focus:border-[#ffd85c]"
                />
                <button
                  type="button"
                  onClick={() => controller.adminGiveCoins(Number(giveCoinsInput))}
                  className={`${BTN_SECONDARY} min-h-[36px] px-3 text-xs`}
                >
                  Give Coins
                </button>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={1000000000}
                  value={setCoinsInput}
                  onChange={(e) => setSetCoinsInput(e.target.value)}
                  aria-label="Set exact coins amount"
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#04071a] border border-white/15 text-xs font-mono-num text-[var(--ink)] focus:outline-none focus:border-[#7eeeff]"
                />
                <button
                  type="button"
                  onClick={() => controller.adminSetCoins(Number(setCoinsInput))}
                  className={`${BTN_SECONDARY} min-h-[36px] px-3 text-xs`}
                >
                  Set Coins
                </button>
                <button
                  type="button"
                  onClick={() => controller.adminSetCoins(0)}
                  className="h-9 px-2.5 rounded-lg bg-white/[0.04] border border-white/10 hover:border-white/25 text-xs font-mono-num text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                >
                  0
                </button>
              </div>
            </div>

            {/* Level Panel */}
            <div className="rounded-xl bg-[#060b24]/90 border border-white/10 p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="font-display text-xs uppercase tracking-[0.14em] text-[#7eeeff]">
                  Level &amp; Progression
                </span>
                <span className="font-mono-num text-xs text-[var(--pac)] font-bold">
                  Lv {lvl} · {titleForLevel(lvl)}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => controller.adminGiveLevels(1)}
                  className="min-h-[34px] px-2 rounded-lg bg-[#0d1745] border border-white/15 hover:border-[#7eeeff]/60 text-xs font-mono-num font-bold text-[#7eeeff] cursor-pointer"
                >
                  +1 Lv
                </button>
                <button
                  type="button"
                  onClick={() => controller.adminGiveLevels(5)}
                  className="min-h-[34px] px-2 rounded-lg bg-[#0d1745] border border-white/15 hover:border-[#7eeeff]/60 text-xs font-mono-num font-bold text-[#7eeeff] cursor-pointer"
                >
                  +5 Lv
                </button>
                <button
                  type="button"
                  onClick={() => controller.adminSetLevel(8)}
                  className="min-h-[34px] px-2 rounded-lg bg-[#0d1745] border border-white/15 hover:border-[#7eeeff]/60 text-xs font-mono-num font-bold text-[var(--ink)] cursor-pointer"
                >
                  Lv 8
                </button>
                <button
                  type="button"
                  onClick={() => controller.adminSetLevel(MAX_LEVEL)}
                  className="min-h-[34px] px-2 rounded-lg bg-[#0d1745] border border-white/15 hover:border-[var(--pac)]/60 text-xs font-mono-num font-bold text-[var(--pac)] cursor-pointer"
                >
                  Max ({MAX_LEVEL})
                </button>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={-49}
                  max={50}
                  value={giveLevelInput}
                  onChange={(e) => setGiveLevelInput(e.target.value)}
                  aria-label="Give levels amount"
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#04071a] border border-white/15 text-xs font-mono-num text-[var(--ink)] focus:outline-none focus:border-[#7eeeff]"
                />
                <button
                  type="button"
                  onClick={() => controller.adminGiveLevels(Number(giveLevelInput))}
                  className={`${BTN_SECONDARY} min-h-[36px] px-3 text-xs`}
                >
                  Give Level
                </button>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={MAX_LEVEL}
                  value={setLevelInput}
                  onChange={(e) => setSetLevelInput(e.target.value)}
                  aria-label="Set exact level"
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#04071a] border border-white/15 text-xs font-mono-num text-[var(--ink)] focus:outline-none focus:border-[var(--pac)]"
                />
                <button
                  type="button"
                  onClick={() => controller.adminSetLevel(Number(setLevelInput))}
                  className={`${BTN_SECONDARY} min-h-[36px] px-3 text-xs`}
                >
                  Set Level
                </button>
                <button
                  type="button"
                  onClick={() => controller.adminSetLevel(1)}
                  className="h-9 px-2.5 rounded-lg bg-white/[0.04] border border-white/10 hover:border-white/25 text-xs font-mono-num text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                >
                  1
                </button>
              </div>
            </div>
          </div>

          {/* Unlock Something (Granular Picker) */}
          <div className="rounded-xl bg-[#060b24]/90 border border-white/10 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-display text-xs uppercase tracking-[0.14em] text-[var(--ink)]">
                Unlock Something
              </span>
              {unlockTab !== 'slots' && (
                <div className="relative w-full sm:w-56">
                  <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by name..."
                    className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-[#04071a] border border-white/15 text-xs text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--border-bright)]"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {ADMIN_UNLOCK_TABS.map((t) => {
                const active = t.id === unlockTab;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      controller.playUiSound('click');
                      setUnlockTab(t.id);
                    }}
                    className={`min-h-[34px] px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#2f6bff] text-white'
                        : 'bg-[#04071a]/80 text-[var(--muted)] border border-white/10 hover:text-[var(--ink)]'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {unlockTab === 'slots' ? (
              <div className="grid grid-cols-3 gap-2 pt-1">
                {[4, 5, 6].map((slots) => {
                  const active = p.ghostSlots === slots;
                  return (
                    <button
                      key={slots}
                      type="button"
                      onClick={() => controller.adminSetGhostSlots(slots)}
                      className={`min-h-[44px] rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                        active
                          ? 'bg-[#12225a] border-[var(--pac)] text-[var(--pac)]'
                          : 'bg-[#080f30] border-white/10 text-[var(--ink)] hover:border-white/30'
                      }`}
                    >
                      {slots} Ghost Slots {active ? '(Active)' : ''}
                    </button>
                  );
                })}
              </div>
            ) : unlockTab === 'achievements' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[220px] overflow-y-auto arcade-scroll pr-1">
                {filteredAchievements.map((ach) => {
                  const unlocked = p.achievements[ach.id] !== undefined;
                  return (
                    <div
                      key={ach.id}
                      className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 ${
                        unlocked ? 'bg-[#0d1c45]/80 border-[#38e89a]/35' : 'bg-[#04071a]/80 border-white/10'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--ink)] truncate">{ach.name}</div>
                        <div className="text-[11px] text-[var(--muted)] truncate">{ach.desc}</div>
                      </div>
                      {unlocked ? (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#38e89a]/15 text-[#72f5ba] text-[11px] font-semibold shrink-0">
                          <Check className="w-3 h-3" />
                          Done
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => controller.adminUnlockAchievement(ach.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#ffe94a]/18 border border-[#ffe94a]/45 text-[#ffe94a] text-[11px] font-semibold hover:bg-[#ffe94a]/28 cursor-pointer shrink-0"
                        >
                          Unlock
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[220px] overflow-y-auto arcade-scroll pr-1">
                {filteredCosmetics.map((item) => {
                  const owned = isOwned(p, item.id);
                  const equipped = equippedItem(p, item.category).id === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 ${
                        equipped
                          ? 'bg-[#122056] border-[var(--ok)]/50'
                          : owned
                            ? 'bg-[#0d1842]/80 border-white/15'
                            : 'bg-[#04071a]/80 border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-6 h-6 rounded-md border border-white/20 shrink-0"
                          style={swatchStyle(item)}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--ink)] truncate">{item.name}</div>
                          <div className="text-[11px] text-[var(--muted)] truncate">
                            {item.price === 0 ? 'Free' : `${item.price} coins`}
                            {item.requires?.level ? ` · Lv ${item.requires.level}` : ''}
                            {item.requires?.achievement ? ` · Ach` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!owned && (
                          <button
                            type="button"
                            onClick={() => controller.adminUnlockCosmetic(item.id, false)}
                            className="px-2.5 py-1 rounded-lg bg-[#2f6bff]/25 border border-[#2f6bff]/55 text-[#9ec4ff] text-[11px] font-semibold hover:bg-[#2f6bff]/40 cursor-pointer"
                          >
                            Unlock
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={equipped}
                          onClick={() => controller.adminUnlockCosmetic(item.id, true)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                            equipped
                              ? 'bg-[#38e89a]/15 text-[#72f5ba] cursor-default'
                              : 'bg-[var(--pac)] text-[#06091c] hover:brightness-105'
                          }`}
                        >
                          {equipped ? 'Equipped' : owned ? 'Equip' : 'Unlock + Equip'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer Reset & Done */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={handleReset}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                confirmReset
                  ? 'bg-[var(--danger)] border-transparent text-white'
                  : 'bg-[#250a18] border-[#ff4b5c]/35 text-[#ff939e] hover:border-[#ff4b5c]/70'
              }`}
            >
              {confirmReset ? 'Click again to reset profile' : 'Reset profile to defaults'}
            </button>

            <button
              type="button"
              onClick={() => controller.setScreen('title')}
              className={BTN_PRIMARY}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </OverlayShell>
  );
}

// -----------------------------------------------------------------------------
// Victory Overlay
// -----------------------------------------------------------------------------

function VictoryOverlay({ ui, controller }: { ui: UIState; controller: PacGameController }) {
  const v = ui.victory!;
  return (
    <OverlayShell maxWidth="max-w-[460px]">
      <div className="p-6 text-center flex flex-col gap-5">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wider uppercase text-[var(--ok)]">
            {v.title}
          </h2>
          {v.perfect && (
            <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--pac)]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Perfect: no life lost!</span>
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-left">
          <StatTile label="Score" value={v.score.toLocaleString()} accent="text-[var(--pac)]" />
          <StatTile label="Dots cleared" value={v.dots.toLocaleString()} />
          <StatTile label="Ghosts eaten" value={v.ghosts.toLocaleString()} />
          <StatTile label="Time" value={`${v.timeSeconds.toFixed(1)}s`} />
        </div>

        <div className="flex flex-col gap-2.5">
          <button type="button" onClick={() => controller.nextLevel()} className={BTN_PRIMARY}>
            <Play className="w-4 h-4 fill-current" />
            <span>{v.button}</span>
          </button>
          <button type="button" onClick={() => controller.endSession()} className={BTN_GHOST}>
            <span>End session</span>
          </button>
        </div>
      </div>
    </OverlayShell>
  );
}

// -----------------------------------------------------------------------------
// Game Over Overlay (with animated XP / Rewards breakdown)
// -----------------------------------------------------------------------------

function GameOverOverlay({ ui, controller }: { ui: UIState; controller: PacGameController }) {
  const g = ui.gameOver!;
  const outcome = g.outcome;
  const xpNow = ui.save.profile.xp;

  const [barPct, setBarPct] = useState<number>(() => {
    if (!outcome || !outcome.counted) return 0;
    const xpBefore = Math.max(0, xpNow - outcome.rewards.xp);
    return Math.round(levelFromXp(xpBefore).progress * 100);
  });

  useEffect(() => {
    if (!outcome || !outcome.counted) return;
    const afterPct = Math.round(levelFromXp(xpNow).progress * 100);
    const id = window.setTimeout(() => setBarPct(afterPct), 160);
    return () => window.clearTimeout(id);
  }, [outcome, xpNow]);

  const lvlAfterInfo = levelFromXp(xpNow);

  return (
    <OverlayShell maxWidth="max-w-[500px]">
      <div className="p-5 sm:p-6 flex flex-col gap-4 max-h-[90dvh] overflow-y-auto arcade-scroll">
        <div className="text-center">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wider uppercase text-[var(--danger)]">
            {g.title}
          </h2>
          {g.isBest && (
            <p className="mt-1 font-display text-sm font-bold tracking-wide text-[var(--pac)]">
              New best score!
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          <StatTile label="Final score" value={g.score.toLocaleString()} accent="text-[var(--pac)]" />
          <StatTile label="Best score" value={g.best.toLocaleString()} />
          <StatTile label={g.levelLabel} value={String(g.level)} />
          <StatTile label="Ghosts captured" value={g.ghosts.toLocaleString()} />
          <StatTile label="Time played" value={formatPlayTime(g.timeSeconds)} />
          {g.extra && <StatTile label={g.extra.label} value={g.extra.value} />}
        </div>

        {/* Rewards Breakdown */}
        {outcome && (
          <div className="rounded-xl bg-[#060b24]/90 border border-white/10 p-4 flex flex-col gap-3">
            {!outcome.counted ? (
              <p className="text-xs text-[var(--muted)] text-center">
                Runs under 5 seconds are not recorded for XP or stats.
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
                    Run Rewards
                  </span>
                  <div className="flex items-center gap-3 font-mono-num text-xs font-bold">
                    <span className="text-[var(--inky)]">+{outcome.rewards.xp.toLocaleString()} XP</span>
                    <span className="flex items-center gap-1 text-[#ffd85c]">
                      <span className="coin-pip" />+{outcome.coinsGained.toLocaleString()}
                    </span>
                  </div>
                </div>

                {outcome.rewards.lines.length > 0 && (
                  <div className="space-y-1 border-t border-white/10 pt-2">
                    {outcome.rewards.lines.map((line, i) => (
                      <div key={i} className="flex items-center justify-between text-xs text-[#c7d3ff]">
                        <span>{line.label}</span>
                        <span className="font-mono-num text-[var(--ink)]">
                          {line.xp >= 0 ? `+${line.xp}` : line.xp} XP
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Animated Level Progress Bar */}
                <div className="pt-1">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-[var(--ink)]">
                      Level {outcome.levelAfter} · {titleForLevel(outcome.levelAfter)}
                    </span>
                    <span className="font-mono-num text-[var(--muted)]">
                      {lvlAfterInfo.maxed
                        ? 'MAX'
                        : `${lvlAfterInfo.into.toLocaleString()} / ${lvlAfterInfo.needed.toLocaleString()}`}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#2f6bff] via-[#3af0ff] to-[var(--pac)] transition-[width] duration-700 ease-out"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>

                {outcome.levelUps.length > 0 && (
                  <div className="rounded-lg bg-[#14255c] border border-[var(--border-bright)] px-3 py-2 text-xs font-semibold text-[var(--pac)]">
                    Level up! Reached level {outcome.levelAfter} (+{outcome.levelCoins} bonus coins)
                  </div>
                )}

                {outcome.achievements.length > 0 && (
                  <div className="space-y-1.5">
                    {outcome.achievements.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between rounded-lg bg-[#102446] border border-[#38e89a]/35 px-3 py-1.5 text-xs"
                      >
                        <span className="flex items-center gap-1.5 font-semibold text-[var(--ok)]">
                          <Trophy className="w-3.5 h-3.5" />
                          <span>{a.name}</span>
                        </span>
                        <span className="font-mono-num text-[#ffd85c]">+{a.coins} coins</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Daily Missions Progress */}
        <GameOverMissionsCard ui={ui} controller={controller} />

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button type="button" onClick={() => controller.startRun()} className={`${BTN_PRIMARY} flex-1`}>
            <RotateCcw className="w-4 h-4" />
            <span>PLAY AGAIN</span>
          </button>
          <button
            type="button"
            onClick={() => controller.quitToMenu('shop')}
            className={BTN_SECONDARY}
          >
            <ShoppingBag className="w-4 h-4 text-[var(--pac)]" />
            <span>Shop{g.affordable > 0 ? ` (${g.affordable})` : ''}</span>
          </button>
          <button
            type="button"
            onClick={() => controller.endSession()}
            className={BTN_GHOST}
          >
            <span>End session</span>
          </button>
        </div>
      </div>
    </OverlayShell>
  );
}

// -----------------------------------------------------------------------------
// End-of-Session Summary Modal
// -----------------------------------------------------------------------------

function SessionSummaryOverlay({ ui, controller }: { ui: UIState; controller: PacGameController }) {
  const session = ui.session;
  const last = session.lastRun!;
  const outcome = last.outcome;
  const diffLabel = DIFFICULTIES[last.difficulty].label;

  return (
    <OverlayShell maxWidth="max-w-[520px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="session-summary-title"
        className="p-5 sm:p-6 flex flex-col gap-5 max-h-[90dvh] overflow-y-auto arcade-scroll"
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="session-summary-title"
              className="font-display text-2xl sm:text-3xl font-bold tracking-wider uppercase text-[var(--pac)]"
              style={{ textWrap: 'balance' }}
            >
              Session Summary
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--muted)]">
              <span className="font-semibold text-[var(--ink)]">
                <ModeTitle modeId={last.mode} name={last.modeName} colClassName="w-3.5 h-3.5 text-[#d9b47a]" />
              </span>
              <span aria-hidden="true">·</span>
              <span>{diffLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">
                {last.levelLabel} {last.level}
              </span>
              {last.isBest && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[var(--pac)]">New personal best</span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            aria-label="Close session summary"
            onClick={() => {
              controller.playUiSound('click');
              controller.setScreen('title');
            }}
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-white/[0.04] border border-white/10 text-[var(--muted)] hover:text-[var(--ink)] hover:border-white/25 transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--pac)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Last Run Performance */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
              Last Run Performance
            </span>
            <span className="font-mono-num text-xs text-[var(--muted)]">
              Best: <strong className="text-[var(--ink)]">{last.best.toLocaleString()}</strong>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <StatTile label="Total points" value={last.score.toLocaleString()} accent="text-[var(--pac)]" />
            <StatTile
              label="Ghosts captured"
              value={last.ghostsCaptured.toLocaleString()}
              accent="text-[var(--inky)]"
            />
            <StatTile label="Time played" value={formatPlayTime(last.timePlayedSec)} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[var(--muted)]">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono-num">
              <span>{last.dotsCleared.toLocaleString()} dots cleared</span>
              {last.extra && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {last.extra.label}: <strong className="text-[var(--ink)]">{last.extra.value}</strong>
                  </span>
                </>
              )}
            </div>

            {outcome && (
              <div className="font-mono-num font-semibold">
                {outcome.counted ? (
                  <span className="inline-flex items-center gap-2.5">
                    <span className="text-[var(--inky)]">+{outcome.rewards.xp.toLocaleString()} XP</span>
                    <span className="inline-flex items-center gap-1 text-[#ffd85c]">
                      <span className="coin-pip" />+{outcome.coinsGained.toLocaleString()}
                    </span>
                  </span>
                ) : (
                  <span>Under 5s · not recorded</span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Overall Session Totals */}
        <div className="border-t border-white/10 pt-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
              This Session Overall
            </span>
            <span className="font-mono-num text-xs text-[var(--muted)]">
              Peak run: <strong className="text-[var(--ink)]">{session.bestRunScore.toLocaleString()}</strong>
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <div className="text-[11px] text-[var(--muted)]">Runs played</div>
              <div className="mt-0.5 font-mono-num text-base font-bold text-[var(--ink)]">
                {session.runsCount.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--muted)]">Session points</div>
              <div className="mt-0.5 font-mono-num text-base font-bold text-[var(--pac)]">
                {session.totalPoints.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--muted)]">Ghosts captured</div>
              <div className="mt-0.5 font-mono-num text-base font-bold text-[var(--inky)]">
                {session.totalGhostsCaptured.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--muted)]">Total time</div>
              <div className="mt-0.5 font-mono-num text-base font-bold text-[var(--ink)]">
                {formatPlayTime(session.totalTimePlayedSec)}
              </div>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button type="button" onClick={() => controller.startRun()} className={`${BTN_PRIMARY} flex-1`}>
            <RotateCcw className="w-4 h-4" />
            <span>Play Again</span>
          </button>
          <button
            type="button"
            onClick={() => {
              controller.playUiSound('click');
              controller.setScreen('title');
            }}
            className={BTN_SECONDARY}
          >
            <span>Back to Menu</span>
          </button>
        </div>
      </div>
    </OverlayShell>
  );
}

function GameOverMissionsCard({ ui, controller }: { ui: UIState; controller: PacGameController }) {
  const views = useMemo(
    () => missionViews(ui.save.profile.dailyMissions),
    [ui.save.profile.dailyMissions],
  );
  const claimableCount = views.filter((m) => m.claimable).length;

  return (
    <div className="rounded-xl bg-[#060b24]/90 border border-white/10 p-3.5 flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-display text-xs uppercase tracking-[0.14em] text-[var(--muted)] flex items-center gap-1.5">
          <Target className="w-3.5 h-3.5 text-[var(--ok)]" />
          <span>Daily Missions</span>
        </span>
        {claimableCount > 1 ? (
          <button
            type="button"
            onClick={() => controller.claimAllDailyMissions()}
            className="text-xs font-semibold text-[#ffd85c] hover:underline cursor-pointer"
          >
            Claim All ({claimableCount})
          </button>
        ) : (
          <button
            type="button"
            onClick={() => controller.quitToMenu('missions')}
            className="text-xs text-[var(--inky)] hover:underline cursor-pointer"
          >
            View Details
          </button>
        )}
      </div>

      <div className="space-y-2">
        {views.map((m) => {
          const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
          const unit = m.def.unit ?? '';
          return (
            <div key={m.def.id} className="flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-[var(--ink)] truncate">{m.def.name}</span>
                  <span className="font-mono-num text-[11px] text-[var(--muted)] shrink-0">
                    {m.progress.toLocaleString()}
                    {unit}/{m.target.toLocaleString()}
                    {unit}
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ${
                      m.completed ? 'bg-[var(--ok)]' : 'bg-[#3af0ff]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>

              <div className="shrink-0">
                {m.claimable ? (
                  <button
                    type="button"
                    onClick={() => controller.claimDailyMission(m.def.id)}
                    className="min-h-[28px] px-2.5 rounded-lg bg-[var(--pac)] text-[#06091c] font-display text-[11px] font-bold uppercase tracking-wide cursor-pointer hover:brightness-105"
                  >
                    Claim
                  </button>
                ) : m.claimed ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ok)]">
                    <Check className="w-3.5 h-3.5" />
                    <span>Done</span>
                  </span>
                ) : (
                  <span className="font-mono-num text-[11px] text-[#ffd85c]">+{m.def.xp} XP</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Shared Layout Primitives
// -----------------------------------------------------------------------------

function OverlayShell({
  children,
  maxWidth = 'max-w-[460px]',
}: {
  children: React.ReactNode;
  maxWidth?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#020512]/72 backdrop-blur-sm"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8 }}
        transition={{ duration: 0.22, ease: EASE_OUT }}
        className={`${PANEL_CLASS} ${maxWidth}`}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

function StatTile({
  label,
  value,
  accent = 'text-[var(--ink)]',
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl bg-[#060b24]/85 border border-white/10 px-3 py-2.5">
      <div className="text-[11px] text-[var(--muted)] truncate">{label}</div>
      <div className={`mt-0.5 font-mono-num text-base font-bold ${accent}`}>{value}</div>
    </div>
  );
}

// Sanity-check unused import guard
void xpForLevel;
