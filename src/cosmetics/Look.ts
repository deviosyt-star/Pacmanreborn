import { CLASSIC_GHOST_IDS, GhostId } from '../maps/MapData';
import { GHOST_COLORS, PAC_YELLOW } from '../render/palette';

export type TrailKind = 'pac' | 'none' | 'solid' | 'rainbow' | 'stars' | 'hellfire' | 'angelic' | 'beacon' | 'azure';
export type PacVariant = 'standard' | 'devil' | 'angel' | 'azure' | 'bomb';

export interface Look {
  pac: { color: string; rainbow: boolean; variant: PacVariant };
  ghosts: Record<GhostId, string>;
  ghostChaos?: boolean;
  ghostLineup: GhostId[];
  maze: { wall: string; wallGl: [number, number, number] } | null;
  trail: { kind: TrailKind; color: string };
}

export function defaultLook(): Look {
  return {
    pac: { color: PAC_YELLOW, rainbow: false, variant: 'standard' },
    ghosts: { ...GHOST_COLORS },
    ghostChaos: false,
    ghostLineup: [...CLASSIC_GHOST_IDS],
    maze: null,
    trail: { kind: 'pac', color: PAC_YELLOW },
  };
}

export function hexToRgb01(hex: string): [number, number, number] {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  const n = parseInt(h, 16);
  return Number.isFinite(n)
    ? [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
    : [1, 1, 1];
}

export function hueColor(hue: number, light = 0.58): string {
  const h = (((hue % 360) + 360) % 360) / 60;
  const s = 1;
  const c = (1 - Math.abs(2 * light - 1)) * s;
  const x = c * (1 - Math.abs((h % 2) - 1));
  const [r1, g1, b1] =
    h < 1
      ? [c, x, 0]
      : h < 2
        ? [x, c, 0]
        : h < 3
          ? [0, c, x]
          : h < 4
            ? [0, x, c]
            : h < 5
              ? [x, 0, c]
              : [c, 0, x];
  const m = light - c / 2;
  const to = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${to(r1)}${to(g1)}${to(b1)}`;
}

export function randomVividColor(): string {
  return hueColor(Math.random() * 360, 0.54 + Math.random() * 0.14);
}

export function randomChaosGhostColors(): Record<GhostId, string> {
  const baseHue = Math.random() * 360;
  const offsets = [0, 40, 80, 120, 160, 200, 240, 280, 320];
  for (let i = offsets.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = offsets[i];
    offsets[i] = offsets[j];
    offsets[j] = tmp;
  }
  const pick = (idx: number) =>
    hueColor(baseHue + offsets[idx] + (Math.random() - 0.5) * 26, 0.55 + Math.random() * 0.13);
  return {
    blinky: pick(0),
    pinky: pick(1),
    inky: pick(2),
    clyde: pick(3),
    slinky: pick(4),
    sparky: pick(5),
    chasy: pick(6),
    linky: pick(7),
    boom: pick(8),
  };
}

export function pacColor(look: Look, now: number): string {
  return look.pac.rainbow ? hueColor(now * 70) : look.pac.color;
}

export function trailColor(look: Look, i: number, now: number): string {
  switch (look.trail.kind) {
    case 'rainbow':
      return hueColor(now * 120 + i * 28);
    case 'pac':
    default:
      return look.trail.color;
  }
}
