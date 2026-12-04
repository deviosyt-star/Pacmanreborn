import { ALL_GHOST_IDS, CLASSIC_GHOST_IDS, GhostId } from '../maps/MapData';
import { ACHIEVEMENTS, AchievementDef, levelFromXp, Profile } from '../progress/Progress';
import { GHOST_COLORS, PAC_YELLOW } from '../render/palette';
import { defaultLook, hexToRgb01, Look, PacVariant, randomChaosGhostColors, TrailKind } from './Look';

export type CosmeticCategory = 'pac' | 'ghost' | 'maze' | 'trail';

export interface CosmeticRequirement {
  level?: number;
  achievement?: string;
}

interface BaseItem {
  id: string;
  category: CosmeticCategory;
  name: string;
  price: number;
  blurb: string;
  tooltip: string;
  requires?: CosmeticRequirement;
}

export interface PacItem extends BaseItem {
  category: 'pac';
  color: string;
  rainbow?: boolean;
  variant?: PacVariant;
}

export interface GhostItem extends BaseItem {
  category: 'ghost';
  colors: Record<GhostId, string>;
  random?: boolean;
}

export interface MazeItem extends BaseItem {
  category: 'maze';
  wall: string | null;
}

export interface TrailItem extends BaseItem {
  category: 'trail';
  kind: TrailKind;
  color: string;
  matchedPacId?: string;
}

export type CosmeticItem = PacItem | GhostItem | MazeItem | TrailItem;

export const CATEGORIES: { id: CosmeticCategory; label: string; singular: string }[] = [
  { id: 'pac', label: 'Pac-Man', singular: 'Pac-Man skin' },
  { id: 'ghost', label: 'Ghosts', singular: 'Ghost set' },
  { id: 'maze', label: 'Mazes', singular: 'Maze theme' },
  { id: 'trail', label: 'Trails', singular: 'Trail' },
];

const pac = (
  id: string,
  name: string,
  color: string,
  price: number,
  blurb: string,
  tooltip: string,
  requires?: CosmeticRequirement,
  rainbow = false,
  variant: PacVariant = 'standard',
): PacItem => ({ id: `pac.${id}`, category: 'pac', name, color, price, blurb, tooltip, requires, rainbow, variant });

const ghost = (
  id: string,
  name: string,
  c: [string, string, string, string, string, string, string, string, string],
  price: number,
  blurb: string,
  tooltip: string,
  requires?: CosmeticRequirement,
  random = false,
): GhostItem => ({
  id: `ghost.${id}`,
  category: 'ghost',
  name,
  colors: {
    blinky: c[0],
    pinky: c[1],
    inky: c[2],
    clyde: c[3],
    slinky: c[4],
    sparky: c[5],
    chasy: c[6],
    linky: c[7],
    boom: c[8],
  },
  price,
  blurb,
  tooltip,
  requires,
  random,
});

const maze = (
  id: string,
  name: string,
  wall: string | null,
  price: number,
  blurb: string,
  tooltip: string,
  requires?: CosmeticRequirement,
): MazeItem => ({ id: `maze.${id}`, category: 'maze', name, wall, price, blurb, tooltip, requires });

const trail = (
  id: string,
  name: string,
  kind: TrailKind,
  color: string,
  price: number,
  blurb: string,
  tooltip: string,
  requires?: CosmeticRequirement,
  matchedPacId?: string,
): TrailItem => ({ id: `trail.${id}`, category: 'trail', name, kind, color, price, blurb, tooltip, requires, matchedPacId });

const PAC_ITEMS: PacItem[] = [
  pac(
    'classic',
    'Classic Yellow',
    PAC_YELLOW,
    0,
    'The original.',
    'Legal disclaimer: may cause spontaneous waka-waka noises.',
  ),
  pac(
    'sunset',
    'Sunset',
    '#ff9a3c',
    80,
    'Warm orange.',
    'Looks like an orange, tastes like pure 1980s neon.',
  ),
  pac(
    'mint',
    'Mint',
    '#62ffb3',
    80,
    'Cool and fresh.',
    'Certified 99% fresher than ghost breath.',
  ),
  pac(
    'bubblegum',
    'Bubblegum',
    '#ff7ad9',
    120,
    'Loud pink.',
    'Now 40% stickier on tight maze corners.',
  ),
  pac(
    'ice',
    'Frostbite',
    '#8fe8ff',
    120,
    'Icy blue.',
    'Warning: may freeze your brain instead of the power pellets.',
  ),
  pac(
    'crimson',
    'Crimson',
    '#ff4a5a',
    200,
    'Red alert.',
    "For when you want Blinky to think you're one of his.",
    { level: 5 },
  ),
  pac(
    'gold',
    'Solid Gold',
    '#ffc400',
    350,
    'Rich and shiny.',
    'Flex so hard the ghosts ask for your autograph.',
    { level: 10 },
  ),
  pac(
    'aurora',
    'Aurora',
    '#ffffff',
    600,
    'Cycles through every colour.',
    'RGB gaming Pac-Man: adds +0 FPS, +100 style.',
    { achievement: 'wellRounded' },
    true,
  ),
  pac(
    'devil',
    'Devil',
    '#ff2b3d',
    500,
    'Horns, bat wings & hellfire aura.',
    'Sold his soul for sharper turns and spicy vibes.',
    { achievement: 'infernal' },
    false,
    'devil',
  ),
  pac(
    'angel',
    'Angel',
    '#fff3b8',
    650,
    'Golden halo, feathered wings & radiant glow.',
    'Totally innocent. Ignore the 400 ghosts he just devoured.',
    { achievement: 'guardianAngel' },
    false,
    'angel',
  ),
  pac(
    'azure',
    'Azure',
    '#38d8ff',
    450,
    'Living blue spirit-flame crest, blazing plumes & twin orbiting wisps.',
    '100% pure weaponized blue fire. Do not try to blow it out.',
    { achievement: 'azureTrinity' },
    false,
    'azure',
  ),
  pac(
    'bomb',
    'Bomb',
    '#2c3444',
    500,
    'Cast-iron spherical bomb with bolted collar & crackling lit fuse.',
    'Handle with care. Definitely voids the maze insurance policy.',
    { achievement: 'boomDodger' },
    false,
    'bomb',
  ),
];

const PAC_MATCHED_TRAILLINES: Record<string, string> = {
  sunset: 'Leaves a trail of citrus-scented stardust behind.',
  mint: 'Toothpaste-approved streak of wintery speed.',
  bubblegum: "Definitely won't get stuck to the ghosts' shoes.",
  ice: 'Please watch your step; corridors may be slippery.',
  crimson: 'Like brake lights, except you never slow down.',
  gold: 'Leaving 24-karat crumbs everywhere like a rich pigeon.',
  aurora: 'A full disco floor following you around 24/7.',
  devil: 'Guaranteed to toast any ghost tailgating you.',
  angel: 'So shiny the maze asks you to turn down your high beams.',
  azure: 'Hotter than normal fire, cooler than an ice cube.',
};

const PAC_MATCHED_TRAILS: TrailItem[] = PAC_ITEMS.filter((p) => p.id !== 'pac.classic' && p.variant !== 'bomb').map(
  (p) => {
  const shortId = p.id.replace('pac.', '');
  const kind: TrailKind = p.rainbow
    ? 'rainbow'
    : p.variant === 'devil'
      ? 'hellfire'
      : p.variant === 'angel'
        ? 'angelic'
        : p.variant === 'azure'
          ? 'azure'
          : 'solid';
  const blurb = p.rainbow
    ? `Prismatic trail matching ${p.name}.`
    : p.variant === 'devil'
      ? 'Blazing hellfire embers matching Devil.'
      : p.variant === 'angel'
        ? 'Radiant light plumes matching Angel.'
        : p.variant === 'azure'
          ? 'Cyan spirit-flame ribbon matching Azure.'
          : `Glowing streak matching ${p.name}.`;
  return trail(
    `pac_${shortId}`,
    `${p.name} Trail`,
    kind,
    p.color,
    Math.round(p.price / 1.5),
    blurb,
    PAC_MATCHED_TRAILLINES[shortId] ?? `Matching wake for ${p.name}.`,
    undefined,
    p.id,
  );
});

export const CATALOG: CosmeticItem[] = [
  ...PAC_ITEMS,
  ghost(
    'classic',
    'Arcade',
    [
      GHOST_COLORS.blinky,
      GHOST_COLORS.pinky,
      GHOST_COLORS.inky,
      GHOST_COLORS.clyde,
      GHOST_COLORS.slinky,
      GHOST_COLORS.sparky,
      GHOST_COLORS.chasy,
      GHOST_COLORS.linky,
      GHOST_COLORS.boom,
    ],
    0,
    'Classic arcade colours + Linky, Slinky, Sparky, Chasy & Boom.',
    'Four classic troublemakers, plus a full roster of chaotic newcomers.',
  ),
  ghost(
    'pastel',
    'Pastel',
    ['#ff8a8a', '#ffd0f7', '#8af0ff', '#ffcf8a', '#c9a0ff', '#98ffc8', '#ff8cb8', '#c6ff8a', '#ffa478'],
    100,
    'Soft and sweet.',
    'Too cute to be scary. Until they corner you.',
  ),
  ghost(
    'candy',
    'Candy',
    ['#ff4d6d', '#ff9ef0', '#6de0ff', '#ffd166', '#b56bff', '#5cffb0', '#ff5e9c', '#b7ff4a', '#ff7b3b'],
    150,
    'Sugar rush.',
    'Looks delicious. Still fatal on contact.',
  ),
  ghost(
    'warm',
    'Warm',
    ['#ff4d2e', '#ff7a90', '#ffb833', '#ff8524', '#e05278', '#ffe066', '#ff3d57', '#f2a65a', '#d9381e'],
    200,
    'Sunbaked amber, coral, gold, and terracotta tones.',
    'Toasty enough to turn the maze into a beach sunset.',
  ),
  ghost(
    'blinkysFriends',
    "Blinky's Friends",
    ['#ff2638', '#ff5978', '#d91b42', '#ff572b', '#c42764', '#ff7a70', '#e60026', '#ff3e55', '#b81420'],
    125,
    'Nine shades of crimson — Blinky finally got the whole squad to match.',
    'Wait, which one is Blinky? Yes.',
  ),
  ghost(
    'shady',
    'Shady',
    ['#9e2a4b', '#7b4397', '#2e5a88', '#8a5c3c', '#554d8a', '#447872', '#8d2a5a', '#638038', '#99482e'],
    180,
    'Darkened twilight shades lurking in the shadows.',
    'Looks suspicious in dark alleys. Definitely up to no good.',
    { level: 5 },
  ),
  ghost(
    'accents',
    'Accents',
    ['#ff2e63', '#ff9e00', '#00f5d4', '#ffe600', '#9b5de5', '#00bbf9', '#ff0054', '#70e000', '#ff5400'],
    200,
    'High-contrast electric accent tones built to pop against dark walls.',
    'Maximum contrast so you never miss the ghost right behind you.',
    { level: 6 },
  ),
  ghost(
    'deep',
    'Deep',
    ['#9e1330', '#7a2878', '#124878', '#8f4219', '#3b2575', '#116466', '#801848', '#215e3b', '#782218'],
    50,
    'Abyssal midnight tones from the deepest trenches of the maze.',
    'Turned down the brightness, turned up the ominous.',
    { level: 7 },
  ),
  ghost(
    'jewel',
    'Jewels',
    ['#e0115f', '#9b5de5', '#00c9a7', '#ffb300', '#7c3aed', '#00f5a0', '#ff1e6e', '#9ef01a', '#ff5400'],
    250,
    'Ruby, amethyst, jade, topaz, obsidian, emerald.',
    'Expensive rocks with an appetite for yellow circles.',
    { level: 8 },
  ),
  ghost(
    'chaos',
    'Chaos',
    ['#ff3b6b', '#ffd83b', '#38f59a', '#3bd4ff', '#b84dff', '#ff8c38', '#ff2975', '#a8ff2e', '#ff5e1a'],
    250,
    'Random vivid colours every single time.',
    'Even the ghosts have no idea what colour they are today.',
    undefined,
    true,
  ),
  ghost(
    'toxic',
    'Toxic',
    ['#ff2d6f', '#c8ff00', '#00e5ff', '#ff7b00', '#a64dff', '#42ff8c', '#ff008c', '#8cff00', '#ff4500'],
    300,
    'Hazard colours.',
    'Glows in the dark so you can regret your route faster.',
    { achievement: 'medic' },
  ),
  maze(
    'mode',
    'Mode colours',
    null,
    0,
    'Each mode keeps its own colour.',
    'Let each mode dress itself like an independent maze.',
  ),
  maze(
    'cobalt',
    'Cobalt',
    '#2f6bff',
    60,
    'The classic blue, in every mode.',
    'Classic electric blue — timeless and slightly judging your turns.',
  ),
  maze(
    'magenta',
    'Magenta',
    '#ff4fd8',
    60,
    'Club neon.',
    'Feels like an 80s roller rink with zero speed limits.',
  ),
  maze(
    'emerald',
    'Emerald',
    '#2fe0a0',
    60,
    'Green glow.',
    'Night-vision chic for professional dot connoisseurs.',
  ),
  maze(
    'amber',
    'Amber',
    '#ffb02f',
    100,
    'Old terminal.',
    'Approved by 1979 monochrome CRT monitors.',
  ),
  maze(
    'ice',
    'Glacier',
    '#7fdcff',
    100,
    'Pale cyan.',
    'So frosty even Sparky feels slightly underdressed.',
  ),
  maze(
    'crimson',
    'Crimson',
    '#ff2f45',
    150,
    'Danger red.',
    'Looks menacing enough to make walls feel threatening.',
    { level: 4 },
  ),
  maze(
    'chrome',
    'Chrome',
    '#d6defa',
    250,
    'Cold white metal.',
    'Everything is chrome in the future.',
    { level: 8 },
  ),
  trail(
    'glow',
    'Glow',
    'pac',
    PAC_YELLOW,
    0,
    'Soft classic golden glow.',
    'Subtle, classy, and not compensating for missed turns.',
    undefined,
    'pac.classic',
  ),
  trail(
    'none',
    'No trail',
    'none',
    '#000000',
    0,
    'Clean and plain.',
    'Stealth mode: leave zero evidence at the dot buffet.',
  ),
  trail(
    'ember',
    'Embers',
    'solid',
    '#ff7a2a',
    90,
    'Hot orange.',
    'Hot enough to roast pellets on the fly.',
  ),
  trail(
    'comet',
    'Comet',
    'solid',
    '#59d8ff',
    120,
    'Icy streak.',
    'Moving fast enough to void your maze warranty.',
  ),
  trail(
    'rainbow',
    'Rainbow',
    'rainbow',
    '#ffffff',
    400,
    'A ribbon of colour.',
    'Taste the rainbow. Actually, stick to the dots.',
    { level: 6 },
  ),
  trail(
    'stars',
    'Stardust',
    'stars',
    '#fff7c2',
    300,
    'Twinkling sparks.',
    'Dropped straight from your pocket after eating 4 ghosts.',
    { achievement: 'fourChain' },
  ),
  trail(
    'beacon',
    'Sacred Brazier',
    'beacon',
    '#ff9e38',
    320,
    'Flickering temple fire & azure spirit embers.',
    'Borrowed from the central temple. Return if flame hits 0%.',
    { achievement: 'eternalFlame' },
  ),
  ...PAC_MATCHED_TRAILS,
];

const BY_ID = new Map<string, CosmeticItem>(CATALOG.map((c) => [c.id, c]));
const TRAIL_BY_PAC_ID = new Map<string, TrailItem>(
  CATALOG.filter((c): c is TrailItem => c.category === 'trail' && !!c.matchedPacId).map((t) => [t.matchedPacId!, t]),
);

export const cosmeticById = (id: string) => BY_ID.get(id);
export const itemsIn = (cat: CosmeticCategory) => CATALOG.filter((c) => c.category === cat);
export const matchingTrailForPac = (pacId: string): TrailItem | undefined => TRAIL_BY_PAC_ID.get(pacId);
export const visibleTrailsForProfile = (p: Profile): TrailItem[] =>
  CATALOG.filter(
    (c): c is TrailItem => c.category === 'trail' && (!c.matchedPacId || c.matchedPacId === 'pac.classic' || isOwned(p, c.id)),
  );
export const defaultItem = (cat: CosmeticCategory) => itemsIn(cat)[0];

export const isOwned = (p: Profile, id: string): boolean => {
  const item = BY_ID.get(id);
  return !!item && (item.price === 0 || p.owned.includes(id));
};

export function equippedItem(p: Profile, cat: CosmeticCategory): CosmeticItem {
  const id = p.equipped[cat];
  const item = id ? BY_ID.get(id) : undefined;
  return item && item.category === cat && isOwned(p, item.id) ? item : defaultItem(cat);
}

export function requiredAchievementFor(item: CosmeticItem): AchievementDef | undefined {
  const id = item.requires?.achievement;
  return id ? ACHIEVEMENTS.find((x) => x.id === id) : undefined;
}

export function itemsRequiringAchievement(achievementId: string): CosmeticItem[] {
  return CATALOG.filter((c) => c.requires?.achievement === achievementId);
}

export function unmetRequirement(p: Profile, item: CosmeticItem): string | null {
  if (item.category === 'trail' && item.matchedPacId && !isOwned(p, item.matchedPacId)) {
    const pacSkin = BY_ID.get(item.matchedPacId);
    return `Own ${pacSkin ? pacSkin.name : item.matchedPacId} skin`;
  }
  const r = item.requires;
  if (!r) return null;
  if (r.level !== undefined && levelFromXp(p.xp).level < r.level) return `Reach level ${r.level}`;
  if (r.achievement !== undefined && p.achievements[r.achievement] === undefined) {
    const a = ACHIEVEMENTS.find((x) => x.id === r.achievement);
    return `Achievement: ${a ? a.name : r.achievement}`;
  }
  return null;
}

export function canBuy(p: Profile, id: string): { ok: true } | { ok: false; reason: string } {
  const item = BY_ID.get(id);
  if (!item) return { ok: false, reason: 'unknown' };
  if (isOwned(p, id)) return { ok: false, reason: 'owned' };
  if (unmetRequirement(p, item)) return { ok: false, reason: 'locked' };
  if (p.coins < item.price) return { ok: false, reason: 'coins' };
  return { ok: true };
}

export function buy(p: Profile, id: string): { ok: true } | { ok: false; reason: string } {
  const can = canBuy(p, id);
  if (!can.ok) return can;
  const item = BY_ID.get(id)!;
  p.coins -= item.price;
  p.owned.push(id);
  return { ok: true };
}

export function equip(p: Profile, id: string): { ok: true } | { ok: false; reason: string } {
  const item = BY_ID.get(id);
  if (!item) return { ok: false, reason: 'unknown' };
  if (!isOwned(p, id)) return { ok: false, reason: 'notOwned' };
  p.equipped[item.category] = id;
  return { ok: true };
}

export function sanitizeLoadout(rawOwned: unknown, rawEquipped: unknown) {
  const owned: string[] = [];
  if (Array.isArray(rawOwned)) {
    for (const id of rawOwned) {
      if (typeof id !== 'string' || owned.includes(id)) continue;
      const item = BY_ID.get(id);
      if (item && item.price > 0) owned.push(id);
    }
  }
  const equipped: Record<string, string> = {};
  if (typeof rawEquipped === 'object' && rawEquipped !== null && !Array.isArray(rawEquipped)) {
    for (const [cat, id] of Object.entries(rawEquipped)) {
      const item = typeof id === 'string' ? BY_ID.get(id) : undefined;
      if (!item || item.category !== cat) continue;
      if (item.price === 0 || owned.includes(item.id)) equipped[cat] = item.id;
    }
  }
  return { owned, equipped };
}

export interface GhostRosterDef {
  id: GhostId;
  name: string;
  role: string;
  blurb: string;
  tooltip: string;
  price: number;
  unlockLevel?: number;
  isNew?: boolean;
}

export const MIN_GHOST_SLOTS = 4;
export const MAX_GHOST_SLOTS = 6;
export const GHOST_SLOT_PRICES = [250, 500] as const;

export const GHOST_ROSTER: readonly GhostRosterDef[] = [
  {
    id: 'blinky',
    name: 'Blinky',
    role: 'Relentless Chaser',
    blurb: 'Hunts straight toward Pac-Man and accelerates as dots run low.',
    tooltip: 'Zero chill. Has held a personal vendetta since 1980.',
    price: 0,
  },
  {
    id: 'pinky',
    name: 'Pinky',
    role: 'Ambusher',
    blurb: 'Targets 4 tiles ahead of Pac-Man to cut off escape lanes.',
    tooltip: 'Thinks four steps ahead and still bumps into walls.',
    price: 0,
  },
  {
    id: 'inky',
    name: 'Inky',
    role: 'Flanker',
    blurb: 'Coordinates with Blinky to pincer Pac-Man from unexpected angles.',
    tooltip: "Needs Blinky's help just to figure out where you are.",
    price: 0,
  },
  {
    id: 'clyde',
    name: 'Clyde',
    role: 'Wildcard',
    blurb: 'Chases from afar, then peels back toward his home corner when close.',
    tooltip: 'Gets shy the moment you actually look at him.',
    price: 0,
  },
  {
    id: 'slinky',
    name: 'Slinky',
    role: 'Tunnel Jumper',
    blurb: 'Does not chase down corridors. Periodically vanishes into a corner and teleports ahead of Pac-Man after a short audio cue.',
    tooltip: 'Skipped cardio day and just teleports ahead of you instead.',
    price: 0,
    isNew: true,
  },
  {
    id: 'sparky',
    name: 'Sparky',
    role: 'Energizer Saboteur',
    blurb: 'Rarely hunts Pac-Man directly. Targets corner power pellets and temporarily freezes them on contact.',
    tooltip: 'Unplugs your corner power pellets like a petty roommate.',
    price: 0,
    isNew: true,
  },
  {
    id: 'chasy',
    name: 'Chasy',
    role: 'Pack Sprinter',
    blurb: 'Hunts fellow ghosts around the maze, then dashes at Pac-Man on sight for 2 seconds while bleeding speed on tight turns.',
    tooltip: 'Follows his squad until eye contact triggers turbo zoomies.',
    price: 0,
    unlockLevel: 6,
    isNew: true,
  },
  {
    id: 'linky',
    name: 'Linky',
    role: 'Line Trap Stalker',
    blurb: 'Slow stalker who periodically pauses to string a 5-second glowing hazard line behind itself. Stay inside the line too long and it is game over.',
    tooltip: 'Leaves tripwires around corners like an aggressive spider.',
    price: 0,
    unlockLevel: 2,
    isNew: true,
  },
  {
    id: 'boom',
    name: 'Boom',
    role: 'Walking Powder Keg',
    blurb: 'Stalks slightly slower than Blinky, then ticks faster and faster when close before detonating interior maze walls — disappearing until death or the next round.',
    tooltip: 'Has serious anger issues. Stand back when the beeping speeds up.',
    price: 0,
    unlockLevel: 8,
    isNew: true,
  },
];

export function ghostDefById(id: GhostId): GhostRosterDef {
  return GHOST_ROSTER.find((g) => g.id === id) ?? GHOST_ROSTER[0];
}

export function isGhostUnlocked(id: GhostId, playerLevel: number): boolean {
  const req = ghostDefById(id).unlockLevel ?? 1;
  return playerLevel >= req;
}

export function sanitizeGhostLoadout(
  rawSlots: unknown,
  rawLineup: unknown,
  playerLevel = 1,
): { ghostSlots: number; ghostLineup: GhostId[] } {
  const slots =
    typeof rawSlots === 'number' && Number.isFinite(rawSlots)
      ? Math.min(MAX_GHOST_SLOTS, Math.max(MIN_GHOST_SLOTS, Math.floor(rawSlots)))
      : MIN_GHOST_SLOTS;

  // Slot 1 is always locked to Blinky
  const lineup: GhostId[] = ['blinky'];
  if (Array.isArray(rawLineup)) {
    for (const id of rawLineup) {
      if (typeof id !== 'string' || id === 'blinky') continue;
      if (
        (ALL_GHOST_IDS as readonly string[]).includes(id) &&
        isGhostUnlocked(id as GhostId, playerLevel) &&
        !lineup.includes(id as GhostId)
      ) {
        lineup.push(id as GhostId);
      }
      if (lineup.length >= slots) break;
    }
  }
  for (const fallback of ALL_GHOST_IDS) {
    if (lineup.length >= slots) break;
    if (isGhostUnlocked(fallback, playerLevel) && !lineup.includes(fallback)) lineup.push(fallback);
  }
  return { ghostSlots: slots, ghostLineup: lineup };
}

export function nextGhostSlotPrice(p: Profile): number | null {
  const extraIdx = p.ghostSlots - MIN_GHOST_SLOTS;
  if (extraIdx < 0 || extraIdx >= GHOST_SLOT_PRICES.length) return null;
  return GHOST_SLOT_PRICES[extraIdx];
}

export function buyGhostSlot(p: Profile): { ok: true; slotIndex: number; added: GhostId } | { ok: false; reason: string } {
  const price = nextGhostSlotPrice(p);
  if (price === null) return { ok: false, reason: 'maxed' };
  if (p.coins < price) return { ok: false, reason: 'coins' };
  p.coins -= price;
  p.ghostSlots += 1;
  const lvl = levelFromXp(p.xp).level;
  const nextGhost: GhostId =
    ALL_GHOST_IDS.find((id) => id !== 'blinky' && isGhostUnlocked(id, lvl) && !p.ghostLineup.includes(id)) ?? 'pinky';
  p.ghostLineup = (['blinky', ...p.ghostLineup.filter((id) => id !== 'blinky'), nextGhost] as GhostId[]).slice(
    0,
    p.ghostSlots,
  );
  return { ok: true, slotIndex: p.ghostSlots - 1, added: nextGhost };
}

export function setGhostInSlot(p: Profile, slotIndex: number, ghostId: GhostId): boolean {
  if (slotIndex < 1 || slotIndex >= p.ghostSlots) return false;
  if (ghostId === 'blinky') return false;
  if (!isGhostUnlocked(ghostId, levelFromXp(p.xp).level)) return false;
  const next = [...p.ghostLineup];
  next[0] = 'blinky';
  const existingIdx = next.indexOf(ghostId);
  if (existingIdx === slotIndex) return false;
  if (existingIdx >= 1) {
    next[existingIdx] = next[slotIndex];
  }
  next[slotIndex] = ghostId;
  p.ghostLineup = next;
  return true;
}

export function lookFor(
  p: Profile,
  overrides: Partial<Record<CosmeticCategory, string>> = {},
  ghostLineupOverride?: GhostId[],
): Look {
  const pick = <T extends CosmeticItem>(cat: CosmeticCategory): T => {
    const oid = overrides[cat];
    const o = oid ? BY_ID.get(oid) : undefined;
    return (o && o.category === cat ? o : equippedItem(p, cat)) as T;
  };
  const look = defaultLook();
  const pc = pick<PacItem>('pac');
  look.pac = { color: pc.color, rainbow: !!pc.rainbow, variant: pc.variant ?? 'standard' };
  const gh = pick<GhostItem>('ghost');
  look.ghostChaos = !!gh.random;
  look.ghosts = gh.random ? randomChaosGhostColors() : { ...gh.colors };
  look.ghostLineup =
    ghostLineupOverride && ghostLineupOverride.length > 0
      ? [...ghostLineupOverride]
      : p.ghostLineup.length > 0
        ? [...p.ghostLineup]
        : [...CLASSIC_GHOST_IDS];
  const mz = pick<MazeItem>('maze');
  look.maze = mz.wall ? { wall: mz.wall, wallGl: hexToRgb01(mz.wall) } : null;
  const tr = pick<TrailItem>('trail');
  look.trail = { kind: tr.kind, color: tr.color };
  return look;
}

export function affordableCount(p: Profile): number {
  const cosmeticHits = CATALOG.filter((c) => canBuy(p, c.id).ok).length;
  const slotPrice = nextGhostSlotPrice(p);
  return cosmeticHits + (slotPrice !== null && p.coins >= slotPrice ? 1 : 0);
}
