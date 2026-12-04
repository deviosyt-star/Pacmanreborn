import { hueColor, PacVariant, TrailKind } from '../cosmetics/Look';
import { DX, DY } from '../game/Direction';
import { Game } from '../game/Game';
import { CHAIN_COLORS, GHOST_COLORS, PAC_YELLOW, PELLET_CREAM } from '../render/palette';
import { PARTICLE_ORB, PARTICLE_SPARK, PARTICLE_STAR, ParticlePool } from './Particles';

export interface Ring {
  active: boolean;
  x: number;
  y: number;
  r0: number;
  r1: number;
  age: number;
  life: number;
  width: number;
  color: string;
}

export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  life: number;
  size: number;
}

export interface PixelExplosion {
  active: boolean;
  x: number;
  y: number;
  age: number;
  delay: number;
  life: number;
  sizeTiles: number;
}

const MAX_RINGS = 32;
const MAX_TEXTS = 12;
const MAX_EXPLOSIONS = 24;
export const TRAIL_LEN = 26;
export const TRAIL_LIFE = 0.54;

export class Effects {
  readonly particles: ParticlePool;
  readonly rings: Ring[] = Array.from({ length: MAX_RINGS }, () => ({
    active: false,
    x: 0,
    y: 0,
    r0: 0,
    r1: 0,
    age: 0,
    life: 1,
    width: 0.1,
    color: '#fff',
  }));
  readonly texts: FloatingText[] = Array.from({ length: MAX_TEXTS }, () => ({
    active: false,
    x: 0,
    y: 0,
    text: '',
    color: '#fff',
    age: 0,
    life: 1,
    size: 1,
  }));
  readonly explosions: PixelExplosion[] = Array.from({ length: MAX_EXPLOSIONS }, () => ({
    active: false,
    x: 0,
    y: 0,
    age: 0,
    delay: 0,
    life: 0.78,
    sizeTiles: 4.5,
  }));

  reduced = false;
  shake = 0;
  zoom = 0;
  flash = 0;
  flashColor = '#ffffff';
  eatPulse = 0;
  dangerTint = 0;
  introPulse = 0; // 0..1 sweep during READY
  trailKind: TrailKind = 'pac';
  pacVariant: PacVariant = 'standard';
  mapColor = '#2f6bff';
  trail = new Float32Array(TRAIL_LEN * 3);
  private trailHead = 0;
  private lastTrailX = NaN;
  private lastTrailY = NaN;
  private fireworkTimer = 0;
  private deathPopped = false;
  private ringCursor = 0;
  private textCursor = 0;
  private explosionCursor = 0;
  private unbinds: (() => void)[] = [];
  time = 0;

  constructor(private readonly rnd: () => number = Math.random, capacity = 1000) {
    this.particles = new ParticlePool(capacity);
    this.trail.fill(-1);
  }

  setTrailKind(kind: TrailKind): void {
    this.trailKind = kind;
  }

  setPacVariant(variant: PacVariant): void {
    this.pacVariant = variant;
  }

  setMapColor(hex: string): void {
    this.mapColor = hex;
  }

  private mapTint(whiteMix: number): string {
    let h = this.mapColor.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    if (!Number.isFinite(n)) return '#9be8ff';
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    const mr = Math.round(r + (255 - r) * whiteMix);
    const mg = Math.round(g + (255 - g) * whiteMix);
    const mb = Math.round(b + (255 - b) * whiteMix);
    return `#${mr.toString(16).padStart(2, '0')}${mg.toString(16).padStart(2, '0')}${mb.toString(16).padStart(2, '0')}`;
  }

  orderedTrail(): { x: number; y: number; age: number; t: number }[] {
    const out: { x: number; y: number; age: number; t: number }[] = [];
    for (let k = 0; k < TRAIL_LEN; k++) {
      const idx = (this.trailHead - k + TRAIL_LEN) % TRAIL_LEN;
      const age = this.trail[idx * 3 + 2];
      if (age < 0) continue;
      out.push({
        x: this.trail[idx * 3],
        y: this.trail[idx * 3 + 1],
        age,
        t: age / TRAIL_LIFE,
      });
    }
    return out;
  }

  get q(): number {
    return this.reduced ? 0.35 : 1;
  }

  bind(game: Game): void {
    this.unbind();
    this.reset();
    const ev = game.events;

    this.unbinds.push(
      ev.on('dot', ({ col, row }) => {
        this.eatPulse = 1;
        const dotSparkCol =
          this.pacVariant === 'devil'
            ? '#ff6a33'
            : this.pacVariant === 'angel'
              ? '#fff4b8'
              : this.pacVariant === 'bomb'
                ? '#ff9e38'
                : '#ffd9a8';
        const dotKind = this.pacVariant === 'angel' ? PARTICLE_STAR : PARTICLE_ORB;
        this.particles.burst(col + 0.5, row + 0.5, this.n(4), dotSparkCol, 1.4, 3.6, 0.34, 0.11, this.rnd, dotKind);
      }),
      ev.on('turn', ({ x, y, dir }) => {
        if (this.reduced) return;
        const vx = -DX[dir] * 3.5;
        const vy = -DY[dir] * 3.5;
        const turnCol =
          this.pacVariant === 'devil' ? '#ff5522' : this.pacVariant === 'angel' ? '#fff7cc' : '#fff4a3';
        const turnKind = this.pacVariant === 'angel' ? PARTICLE_STAR : PARTICLE_SPARK;
        for (let k = 0; k < (this.pacVariant === 'standard' ? 2 : 4); k++) {
          this.particles.spawn(
            x,
            y,
            vx + (this.rnd() - 0.5) * 2.8,
            vy + (this.rnd() - 0.5) * 2.8,
            0.25,
            0.095,
            turnCol,
            4.5,
            turnKind,
          );
        }
      }),
      ev.on('tunnelWarp', ({ x, y, isPlayer, id }) => {
        const col = isPlayer ? '#59d8ff' : (id ? GHOST_COLORS[id] : '#ffffff');
        const otherX = x < game.maze.width / 2 ? game.maze.width - 0.5 : 0.5;
        this.addRing(x, y, 0.2, 2.4, 0.38, 0.12, col);
        this.addRing(otherX, y, 0.2, 2.4, 0.38, 0.12, col);
        this.particles.burst(x, y, this.n(14), col, 2.5, 8, 0.45, 0.14, this.rnd, PARTICLE_SPARK);
        this.particles.burst(otherX, y, this.n(14), col, 2.5, 8, 0.45, 0.14, this.rnd, PARTICLE_SPARK);
        if (isPlayer) this.kick(0.15, 0.18, 0.08, '#59d8ff');
      }),
      ev.on('ghostRelease', ({ id, x, y }) => {
        const col = GHOST_COLORS[id];
        this.addRing(x, y - 0.5, 0.2, 2.2, 0.45, 0.1, col);
        this.particles.burst(x, y - 0.5, this.n(10), col, 1.5, 4.5, 0.55, 0.13, this.rnd, PARTICLE_STAR);
      }),
      ev.on('pellet', ({ col, row }) => {
        const x = col + 0.5;
        const y = row + 0.5;
        const glowMid = this.mapTint(0.28);
        const glowLight = this.mapTint(0.55);
        this.eatPulse = 1;
        this.addRing(x, y, 0.3, 11, 0.6, 0.18, glowMid);
        this.addRing(x, y, 0.2, 6, 0.42, 0.12, PELLET_CREAM);
        this.particles.burst(x, y, this.n(26), glowLight, 3.5, 11.5, 0.65, 0.18, this.rnd, PARTICLE_SPARK);
        this.particles.burst(x, y, this.n(12), PELLET_CREAM, 1.5, 5, 0.85, 0.16, this.rnd, PARTICLE_STAR);
        this.kick(0.4, 0.52, 0.2, glowMid);
      }),
      ev.on('ghostEaten', ({ id, chain, x, y }) => {
        const c = GHOST_COLORS[id];
        const big = chain >= 3;
        this.addRing(x, y, 0.3, 3.6 + chain, 0.48, 0.16, '#ffffff');
        this.addRing(x, y, 0.2, 2.5 + chain * 1.5, 0.65, 0.18, c);
        this.particles.burst(x, y, this.n(18 + chain * 7), c, 3.5, 11 + chain * 1.5, 0.72, 0.2, this.rnd, PARTICLE_SPARK);
        this.particles.burst(x, y, this.n(12), '#ffffff', 2, 7, 0.52, 0.15, this.rnd, PARTICLE_STAR);
        this.kick(0.4 + chain * 0.15, 0.75 + chain * 0.22, 0.24 + chain * 0.04, '#ffffff');
        this.addText(
          x,
          y - 1.3,
          chain === 4 ? 'ALL FOUR!' : `COMBO x${chain}`,
          CHAIN_COLORS[Math.min(chain, 4) - 1],
          1.35,
          chain === 4 ? 1.38 : 1.05,
        );
        if (big) {
          this.particles.burst(x, y, this.n(24), CHAIN_COLORS[chain - 1], 4, 13, 0.9, 0.22, this.rnd, PARTICLE_STAR);
        }
        if (this.pacVariant === 'devil') {
          this.addRing(x, y, 0.3, 4.2 + chain, 0.55, 0.16, '#ff3b1f');
          this.particles.burst(x, y, this.n(16), '#ff6a28', 3, 10, 0.65, 0.16, this.rnd, PARTICLE_SPARK);
        } else if (this.pacVariant === 'angel') {
          this.addRing(x, y, 0.3, 4.4 + chain, 0.58, 0.16, '#ffe96b');
          this.particles.burst(x, y, this.n(14), '#fff7cc', 2.5, 9, 0.72, 0.17, this.rnd, PARTICLE_STAR);
        }
      }),
      ev.on('fruit', ({ x, y }) => {
        this.addRing(x, y, 0.2, 4, 0.52, 0.14, '#ff9bf2');
        this.particles.burst(x, y, this.n(20), '#ff9bf2', 2.5, 9, 0.75, 0.18, this.rnd, PARTICLE_STAR);
        this.particles.burst(x, y, this.n(10), '#7dff6b', 1.5, 5.5, 0.7, 0.15, this.rnd, PARTICLE_ORB);
        this.kick(0.18, 0.32, 0.12, '#ff9bf2');
      }),
      ev.on('extraLife', () => {
        const p = game.player;
        this.addText(p.x, p.y - 1.4, '1UP!', '#7dff6b', 1.6, 1.4);
        this.addRing(p.x, p.y, 0.3, 7, 0.85, 0.16, '#7dff6b');
        this.particles.burst(p.x, p.y, this.n(36), '#7dff6b', 3.5, 12, 1, 0.22, this.rnd, PARTICLE_STAR);
        this.kick(0.24, 0.45, 0.22, '#7dff6b');
      }),
      ev.on('death', () => {
        this.kick(1.05, 0.95, 0.16, '#ff2a2a');
        this.deathPopped = false;
      }),
      ev.on('frightEnd', () => {
        this.addRing(game.player.x, game.player.y, 0.3, 4.5, 0.42, 0.09, this.mapTint(0.42));
      }),
      ev.on('phase', ({ phase }) => {
        if (phase === 'levelClear') {
          this.fireworkTimer = 0;
          this.addRing(game.player.x, game.player.y, 0.3, 24, 0.9, 0.22, '#ffe94a');
          this.kick(0.35, 0.5, 0.18, '#ffffff');
        } else if (phase === 'ready') {
          this.introPulse = 1;
        }
      }),
      ev.on('bonus', ({ kind, x, y }) => this.onBonus(kind, x, y)),
      ev.on('slinkyTelegraph', ({ fromX, fromY, toX, toY }) => {
        const col = GHOST_COLORS.slinky;
        this.addRing(fromX, fromY, 0.2, 2.2, 0.42, 0.12, col);
        this.addRing(toX, toY, 1.4, 0.2, 0.72, 0.12, '#e2b8ff');
        this.particles.burst(fromX, fromY, this.n(14), col, 2, 7.5, 0.45, 0.13, this.rnd, PARTICLE_SPARK);
        this.particles.burst(toX, toY, this.n(10), '#e2b8ff', 1.2, 4.5, 0.55, 0.12, this.rnd, PARTICLE_STAR);
      }),
      ev.on('slinkyAppear', ({ x, y }) => {
        const col = GHOST_COLORS.slinky;
        this.addRing(x, y, 0.15, 2.6, 0.4, 0.14, col);
        this.particles.burst(x, y, this.n(16), '#e2b8ff', 2.5, 8.5, 0.45, 0.14, this.rnd, PARTICLE_SPARK);
      }),
      ev.on('pelletFreeze', ({ col, row }) => {
        const x = col + 0.5;
        const y = row + 0.5;
        this.addRing(x, y, 0.2, 2.8, 0.52, 0.13, '#6be8ff');
        this.particles.burst(x, y, this.n(16), '#9bf4ff', 2, 7, 0.55, 0.14, this.rnd, PARTICLE_STAR);
        this.addText(x, y - 0.9, 'FROZEN', '#7eeeff', 0.95, 0.78);
      }),
      ev.on('pelletThaw', ({ col, row }) => {
        const x = col + 0.5;
        const y = row + 0.5;
        this.addRing(x, y, 0.15, 2.1, 0.38, 0.1, '#fff2c8');
        this.particles.burst(x, y, this.n(8), '#fff2c8', 1.2, 4.5, 0.42, 0.12, this.rnd, PARTICLE_ORB);
      }),
      ev.on('wispSpawn', ({ x, y, kind }) => {
        const col = kind === 'blue' ? '#5ce8ff' : '#ff9e38';
        this.addRing(x, y, 0.1, 1.8, 0.42, 0.09, col);
        this.particles.burst(x, y, this.n(10), col, 1.0, 3.8, 0.45, 0.12, this.rnd, PARTICLE_STAR);
      }),
      ev.on('wispPickup', ({ x, y, kind }) => {
        const col = kind === 'blue' ? '#5ce8ff' : '#ff9e38';
        const inner = kind === 'blue' ? '#e0fbff' : '#ffe48a';
        this.addRing(x, y, 0.15, 2.4, 0.38, 0.12, col);
        this.particles.burst(x, y, this.n(kind === 'blue' ? 18 : 12), col, 2.0, 7.0, 0.48, 0.14, this.rnd, PARTICLE_SPARK);
        this.particles.burst(x, y, this.n(8), inner, 1.2, 4.5, 0.42, 0.12, this.rnd, PARTICLE_STAR);
      }),
      ev.on('wispBank', ({ x, y, blueCount }) => {
        const mainCol = blueCount > 0 ? '#5ce8ff' : '#ff9e38';
        this.addRing(x, y, 0.6, 5.5, 0.58, 0.18, '#ffe270');
        this.addRing(x, y, 0.4, 4.0, 0.45, 0.14, mainCol);
        this.particles.burst(x, y, this.n(28), '#ffe270', 2.6, 10.5, 0.72, 0.18, this.rnd, PARTICLE_SPARK);
        this.particles.burst(x, y, this.n(16), mainCol, 2.0, 8.0, 0.78, 0.17, this.rnd, PARTICLE_STAR);
        this.kick(0.28, 0.36, 0.14, mainCol);
      }),
      ev.on('wispDrop', ({ x, y }) => {
        this.addRing(x, y, 0.2, 2.6, 0.4, 0.11, '#ff7b3b');
        this.particles.burst(x, y, this.n(14), '#ff7b3b', 1.8, 6.0, 0.45, 0.13, this.rnd, PARTICLE_SPARK);
      }),
      ev.on('chasySpot', ({ x, y }) => {
        const col = GHOST_COLORS.chasy;
        this.addRing(x, y, 0.2, 3.0, 0.36, 0.14, col);
        this.addRing(x, y, 0.12, 1.8, 0.26, 0.1, '#ffffff');
        this.particles.burst(x, y, this.n(16), col, 2.5, 9.5, 0.42, 0.14, this.rnd, PARTICLE_SPARK);
        this.addText(x, y - 0.95, 'SPOTTED!', '#ff6ca3', 0.75, 0.95);
      }),
      ev.on('chasyEnd', ({ x, y, escaped }) => {
        const col = escaped ? '#7eeeff' : GHOST_COLORS.chasy;
        this.addRing(x, y, 0.15, 2.2, 0.35, 0.09, col);
        if (escaped) {
          this.particles.burst(x, y, this.n(10), '#7eeeff', 1.6, 5.5, 0.38, 0.12, this.rnd, PARTICLE_STAR);
        }
      }),
      ev.on('linkyLineStart', ({ x, y }) => {
        const col = GHOST_COLORS.linky;
        this.addRing(x, y, 0.12, 1.7, 0.34, 0.08, col);
        this.particles.burst(x, y, this.n(8), col, 1.2, 4.2, 0.35, 0.09, this.rnd, PARTICLE_SPARK);
      }),
      ev.on('boomExplode', ({ x, y, walls }) => {
        this.addExplosion(x, y, 4.7, 0.78, 0);
        this.addRing(x, y, 0.35, 5.2, 0.42, 0.14, '#ff7b08');
        this.particles.burst(x, y, this.n(26), '#ff7b08', 3.5, 13.5, 0.68, 0.18, this.rnd, PARTICLE_SPARK);
        this.particles.burst(x, y, this.n(18), '#ffe636', 2.4, 10.2, 0.56, 0.15, this.rnd, PARTICLE_SPARK);
        this.particles.burst(x, y, this.n(14), '#df2904', 2.0, 8.6, 0.76, 0.16, this.rnd, PARTICLE_ORB);
        for (const w of walls) {
          const wx = w.col + 0.5;
          const wy = w.row + 0.5;
          this.addExplosion(wx, wy, 1.65, 0.46, 0.03 + this.rnd() * 0.08);
          this.particles.burst(wx, wy, this.n(8), this.mapTint(0.35), 2.2, 8.2, 0.56, 0.14, this.rnd, PARTICLE_SPARK);
          this.particles.burst(wx, wy, this.n(4), '#ff7b08', 1.4, 5.4, 0.44, 0.12, this.rnd, PARTICLE_ORB);
        }
        this.addText(x, y - 1.1, 'KABOOM!', '#ff9b42', 1.05, 1.15);
        this.kick(1.25, 0.9, 0.3, '#ff6e24');
      }),
    );
  }

  private onBonus(kind: string, x: number, y: number): void {
    switch (kind) {
      case 'time':
        this.addRing(x, y, 0.3, 4, 0.5, 0.12, '#7dff6b');
        this.particles.burst(x, y, this.n(16), '#7dff6b', 2, 7, 0.7, 0.18, this.rnd, PARTICLE_STAR);
        break;
      case 'penalty':
        this.addRing(x, y, 0.3, 3.5, 0.45, 0.12, '#ff5a5a');
        this.particles.burst(x, y, this.n(14), '#ff5a5a', 2, 6, 0.6, 0.18, this.rnd, PARTICLE_SPARK);
        this.kick(0.3, 0.2, 0.1, '#ff2a2a');
        break;
      case 'cure':
        this.addRing(x, y, 0.3, 14, 0.8, 0.16, '#7dff6b');
        this.particles.burst(x, y, this.n(30), '#b6ff9b', 3, 11, 0.9, 0.2, this.rnd, PARTICLE_STAR);
        break;
      case 'infect':
        this.particles.burst(x, y, this.n(4), '#55ff5e', 0.6, 1.8, 0.5, 0.14, this.rnd, PARTICLE_ORB);
        break;
      case 'sick':
        this.addRing(x, y, 0.2, 2.5, 0.4, 0.1, '#b6ff3b');
        this.particles.burst(x, y, this.n(8), '#b6ff3b', 1, 3, 0.6, 0.16, this.rnd, PARTICLE_ORB);
        break;
      case 'hit':
        this.addRing(x, y, 0.4, 7.5, 0.55, 0.2, '#ffe94a');
        this.particles.burst(x, y, this.n(36), '#ffe94a', 3.5, 13, 0.9, 0.24, this.rnd, PARTICLE_SPARK);
        this.kick(0.85, 0.85, 0.32, '#ffffff');
        break;
      case 'defeat':
        this.addRing(x, y, 0.4, 13, 0.95, 0.24, '#ff6bf5');
        this.addRing(x, y, 0.3, 7.5, 0.72, 0.16, '#ffffff');
        this.particles.burst(x, y, this.n(70), '#ff6bf5', 4, 15, 1.2, 0.26, this.rnd, PARTICLE_SPARK);
        this.particles.burst(x, y, this.n(40), '#ffffff', 3, 11, 1, 0.2, this.rnd, PARTICLE_STAR);
        this.kick(1.05, 1.05, 0.45, '#ffffff');
        break;
      case 'telegraph':
        this.addRing(x, y + 1.2, 0.6, 1.4, 0.35, 0.1, '#ff5a5a');
        this.kick(0.15, 0, 0, '#ff5a5a');
        break;
      case 'blink':
        this.addRing(x, y, 0.2, 4, 0.4, 0.1, '#35e8ff');
        this.particles.burst(x, y, this.n(18), '#35e8ff', 2, 8, 0.6, 0.18, this.rnd, PARTICLE_SPARK);
        break;
      case 'respawn':
        this.addRing(x, y, 0.2, 2.5, 0.4, 0.08, '#9be8ff');
        break;
      default:
        break;
    }
  }

  unbind(): void {
    for (const u of this.unbinds) u();
    this.unbinds = [];
  }

  reset(): void {
    this.particles.clear();
    for (const r of this.rings) r.active = false;
    for (const t of this.texts) t.active = false;
    for (const ex of this.explosions) ex.active = false;
    this.trail.fill(-1);
    this.lastTrailX = NaN;
    this.lastTrailY = NaN;
    this.shake = this.zoom = this.flash = this.eatPulse = this.dangerTint = 0;
    this.introPulse = 1;
    this.deathPopped = false;
    this.fireworkTimer = 0;
  }

  n(count: number): number {
    return Math.max(1, Math.round(count * this.q));
  }

  kick(shake: number, zoom: number, flash: number, color: string): void {
    if (this.reduced) return;
    this.shake = Math.min(1.5, this.shake + shake);
    this.zoom = Math.min(1.5, this.zoom + zoom);
    this.flash = Math.min(0.5, Math.max(this.flash, flash));
    this.flashColor = color;
  }

  addRing(x: number, y: number, r0: number, r1: number, life: number, width: number, color: string): void {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % MAX_RINGS;
    r.active = true;
    r.x = x;
    r.y = y;
    r.r0 = r0;
    r.r1 = r1;
    r.age = 0;
    r.life = life;
    r.width = width;
    r.color = color;
  }

  addText(x: number, y: number, text: string, color: string, life: number, size: number): void {
    const t = this.texts[this.textCursor];
    this.textCursor = (this.textCursor + 1) % MAX_TEXTS;
    t.active = true;
    t.x = x;
    t.y = y;
    t.text = text;
    t.color = color;
    t.age = 0;
    t.life = life;
    t.size = size;
  }

  addExplosion(x: number, y: number, sizeTiles: number, life: number, delay = 0): void {
    const ex = this.explosions[this.explosionCursor];
    this.explosionCursor = (this.explosionCursor + 1) % MAX_EXPLOSIONS;
    ex.active = true;
    ex.x = x;
    ex.y = y;
    ex.age = 0;
    ex.delay = delay;
    ex.life = life;
    ex.sizeTiles = sizeTiles;
  }

  update(dt: number, game: Game): void {
    this.time += dt;
    this.particles.update(dt);
    for (const r of this.rings) if (r.active && (r.age += dt) >= r.life) r.active = false;
    for (const t of this.texts) if (t.active && (t.age += dt) >= t.life) t.active = false;
    for (const ex of this.explosions) {
      if (!ex.active) continue;
      if (ex.delay > 0) {
        ex.delay -= dt;
        continue;
      }
      ex.age += dt;
      if (ex.age >= ex.life) ex.active = false;
    }

    this.shake *= Math.exp(-dt * 9);
    this.zoom *= Math.exp(-dt * 7);
    this.flash *= Math.exp(-dt * 9);
    this.eatPulse *= Math.exp(-dt * 14);
    this.introPulse *= Math.exp(-dt * 2.5);
    if (this.shake < 2e-3) this.shake = 0;
    if (this.zoom < 2e-3) this.zoom = 0;
    if (this.flash < 4e-3) this.flash = 0;

    for (let i = 0; i < TRAIL_LEN; i++) {
      const a = this.trail[i * 3 + 2];
      if (a >= 0) this.trail[i * 3 + 2] = a + dt > TRAIL_LIFE ? -1 : a + dt;
    }

    const p = game.player;
    if (game.phase === 'playing' && p.moving) {
      const px = -DX[p.dir];
      const py = -DY[p.dir];
      const tx = p.x + px * 0.45;
      const ty = p.y + py * 0.45;
      const dx = tx - this.lastTrailX;
      const dy = ty - this.lastTrailY;
      const stepThresh = this.trailKind === 'rainbow' ? 0.032 : 0.055;
      const movedEnough =
        Number.isNaN(dx) ||
        (game.maze.isCube
          ? game.maze.distSq(tx, ty, this.lastTrailX, this.lastTrailY) > stepThresh
          : dx * dx + dy * dy > stepThresh && Math.abs(dx) < 10);
      if (movedEnough) {
        this.trailHead = (this.trailHead + 1) % TRAIL_LEN;
        this.trail[this.trailHead * 3] = tx;
        this.trail[this.trailHead * 3 + 1] = ty;
        this.trail[this.trailHead * 3 + 2] = 0;
        this.lastTrailX = tx;
        this.lastTrailY = ty;

        if (!this.reduced) {
          if (this.trailKind === 'rainbow') {
            const hue = this.time * 210;
            const perpX = -py;
            const perpY = px;
            const lat = (this.rnd() - 0.5) * 0.42;
            this.particles.spawn(
              tx + px * 0.1 + perpX * lat,
              ty + py * 0.1 + perpY * lat,
              px * (1.2 + this.rnd() * 1.4) + perpX * lat * 2.2,
              py * (1.2 + this.rnd() * 1.4) + perpY * lat * 2.2,
              0.38,
              0.085,
              hueColor(hue + lat * 90),
              3.5,
              PARTICLE_SPARK,
            );
          } else if (this.trailKind === 'stars') {
            const starPalette = ['#fff7c2', '#ffe066', '#9be8ff', '#ffd6ff'];
            const col = starPalette[Math.floor(this.rnd() * starPalette.length)];
            this.particles.spawn(
              tx + (this.rnd() - 0.5) * 0.55,
              ty + (this.rnd() - 0.5) * 0.55,
              px * 0.9 + (this.rnd() - 0.5) * 2.1,
              py * 0.9 + (this.rnd() - 0.5) * 2.1,
              0.52 + this.rnd() * 0.28,
              0.11 + this.rnd() * 0.07,
              col,
              2.2,
              PARTICLE_STAR,
            );
            if (this.rnd() < 0.6) {
              this.particles.spawn(
                tx + (this.rnd() - 0.5) * 0.65,
                ty + (this.rnd() - 0.5) * 0.65,
                (this.rnd() - 0.5) * 1.5,
                (this.rnd() - 0.5) * 1.5,
                0.45,
                0.055,
                '#ffffff',
                1.8,
                PARTICLE_ORB,
              );
            }
          } else if (this.trailKind === 'hellfire') {
            const firePalette = ['#ff2b3d', '#ff6e24', '#ffc84a'];
            const col = firePalette[Math.floor(this.rnd() * firePalette.length)];
            this.particles.spawn(
              tx + (this.rnd() - 0.5) * 0.45,
              ty + (this.rnd() - 0.5) * 0.45,
              px * (1.2 + this.rnd() * 1.6) + (this.rnd() - 0.5) * 1.8,
              py * (1.2 + this.rnd() * 1.6) - 0.6 + (this.rnd() - 0.5) * 1.4,
              0.42 + this.rnd() * 0.18,
              0.095,
              col,
              3.2,
              PARTICLE_SPARK,
            );
          } else if (this.trailKind === 'angelic') {
            const col = this.rnd() < 0.35 ? '#9be8ff' : '#fff6c2';
            this.particles.spawn(
              tx + (this.rnd() - 0.5) * 0.55,
              ty + (this.rnd() - 0.5) * 0.55,
              px * 0.7 + (this.rnd() - 0.5) * 1.6,
              py * 0.7 + (this.rnd() - 0.5) * 1.6,
              0.5 + this.rnd() * 0.25,
              0.1 + this.rnd() * 0.05,
              col,
              2.2,
              PARTICLE_STAR,
            );
          } else if (this.trailKind === 'beacon') {
            const perpX = -py;
            const perpY = px;
            for (let k = 0; k < 2; k++) {
              const col = k === 0 ? (this.rnd() < 0.5 ? '#ff5818' : '#ffb838') : (this.rnd() < 0.35 ? '#6be8ff' : '#ffe47a');
              const kind = col === '#6be8ff' ? PARTICLE_STAR : PARTICLE_SPARK;
              const lat = (this.rnd() - 0.5) * 0.64;
              this.particles.spawn(
                tx + px * 0.14 + perpX * lat,
                ty + py * 0.14 + perpY * lat,
                px * (1.3 + this.rnd() * 1.4) + perpX * lat * 1.8,
                py * (1.3 + this.rnd() * 1.4) + perpY * lat * 1.8 - 0.45,
                0.44 + this.rnd() * 0.22,
                0.11 + this.rnd() * 0.045,
                col,
                3.0,
                kind,
              );
            }
          } else if (this.trailKind === 'azure') {
            const perpX = -py;
            const perpY = px;
            const col = this.rnd() < 0.3 ? '#eefcff' : this.rnd() < 0.65 ? '#38d8ff' : '#1b78ff';
            const lat = (this.rnd() - 0.5) * 0.58;
            this.particles.spawn(
              tx + px * 0.12 + perpX * lat,
              ty + py * 0.12 + perpY * lat,
              px * (1.2 + this.rnd() * 1.5) + perpX * lat * 1.7,
              py * (1.2 + this.rnd() * 1.5) + perpY * lat * 1.7 - 0.4,
              0.46 + this.rnd() * 0.2,
              0.1 + this.rnd() * 0.045,
              col,
              2.6,
              this.rnd() < 0.35 ? PARTICLE_STAR : PARTICLE_SPARK,
            );
          }
        }
      }
      // Built-in ambient skin particles for Devil, Angel & Azure Pac-Man skins
      if (!this.reduced && this.pacVariant === 'devil' && this.rnd() < 0.35) {
        this.particles.spawn(
          p.x + (this.rnd() - 0.5) * 0.55,
          p.y + (this.rnd() - 0.5) * 0.55,
          -DX[p.dir] * 0.9 + (this.rnd() - 0.5) * 1.4,
          -DY[p.dir] * 0.9 - 0.8 - this.rnd() * 1.0,
          0.32,
          0.08,
          this.rnd() < 0.5 ? '#ff4a24' : '#ffbf3b',
          3.2,
          PARTICLE_SPARK,
        );
      } else if (!this.reduced && this.pacVariant === 'angel' && this.rnd() < 0.32) {
        this.particles.spawn(
          p.x + (this.rnd() - 0.5) * 0.65,
          p.y + (this.rnd() - 0.5) * 0.65,
          (this.rnd() - 0.5) * 1.3,
          (this.rnd() - 0.5) * 1.3 - 0.3,
          0.42,
          0.09,
          this.rnd() < 0.35 ? '#9be8ff' : '#fff6b8',
          2.0,
          PARTICLE_STAR,
        );
      } else if (!this.reduced && this.pacVariant === 'azure' && this.rnd() < 0.42) {
        const col = this.rnd() < 0.32 ? '#ffffff' : this.rnd() < 0.72 ? '#5ae4ff' : '#1d88ff';
        this.particles.spawn(
          p.x + (this.rnd() - 0.5) * 0.68,
          p.y + (this.rnd() - 0.5) * 0.68,
          -DX[p.dir] * 0.8 + (this.rnd() - 0.5) * 1.5,
          -DY[p.dir] * 0.8 - 0.75 - this.rnd() * 0.8,
          0.4,
          0.095,
          col,
          2.8,
          this.rnd() < 0.38 ? PARTICLE_STAR : PARTICLE_SPARK,
        );
      } else if (!this.reduced && this.pacVariant === 'bomb' && this.rnd() < 0.45) {
        const col = this.rnd() < 0.35 ? '#fff3a8' : this.rnd() < 0.7 ? '#ff9d2e' : '#ff4018';
        this.particles.spawn(
          p.x + (this.rnd() - 0.5) * 0.35,
          p.y - 0.55 + (this.rnd() - 0.5) * 0.2,
          (this.rnd() - 0.5) * 2.1,
          -1.4 - this.rnd() * 1.6,
          0.34,
          0.085,
          col,
          3.4,
          this.rnd() < 0.42 ? PARTICLE_STAR : PARTICLE_SPARK,
        );
      }
      if (!this.reduced && game.frightActive && this.rnd() < 0.25) {
        this.particles.spawn(
          p.x + (this.rnd() - 0.5) * 0.5,
          p.y + (this.rnd() - 0.5) * 0.5,
          (this.rnd() - 0.5) * 2.2,
          (this.rnd() - 0.5) * 2.2,
          0.26,
          0.09,
          this.mapTint(0.55),
          3,
          PARTICLE_STAR,
        );
      }
    }

    if (game.phase === 'playing') {
      for (const g of game.ghosts) {
        if (!g.present) continue;
        if (g.state === 'eaten' && this.rnd() < 0.55) {
          this.particles.spawn(
            g.x,
            g.y,
            (this.rnd() - 0.5) * 1.5,
            (this.rnd() - 0.5) * 1.5,
            0.35,
            0.1,
            '#bfe9ff',
            4,
            PARTICLE_SPARK,
          );
        } else if (g.id === 'blinky' && game.elroyLevel > 0 && !g.frightened && this.rnd() < 0.35 * game.elroyLevel) {
          this.particles.spawn(
            g.x + (this.rnd() - 0.5) * 0.4,
            g.y + (this.rnd() - 0.5) * 0.4,
            (this.rnd() - 0.5) * 1.6,
            -0.8 - this.rnd() * 1.6,
            0.32,
            0.09,
            game.elroyLevel === 2 ? '#ffe94a' : '#ff4d2a',
            3,
            PARTICLE_SPARK,
          );
        } else if (!this.reduced && g.state === 'active' && !g.frightened) {
          if (g.id === 'slinky' && g.slinkyState !== 'hidden' && this.rnd() < (g.slinkyState === 'vanishing' ? 0.85 : 0.18)) {
            this.particles.spawn(
              g.x + (this.rnd() - 0.5) * 0.45,
              g.y + (this.rnd() - 0.5) * 0.45,
              (this.rnd() - 0.5) * 1.8,
              (this.rnd() - 0.5) * 1.8,
              0.28,
              0.075,
              this.rnd() < 0.5 ? GHOST_COLORS.slinky : '#e4b8ff',
              2.6,
              PARTICLE_SPARK,
            );
          } else if (g.id === 'sparky' && this.rnd() < 0.22) {
            this.particles.spawn(
              g.x + (this.rnd() - 0.5) * 0.5,
              g.y + (this.rnd() - 0.5) * 0.5,
              (this.rnd() - 0.5) * 2.1,
              (this.rnd() - 0.5) * 2.1,
              0.24,
              0.07,
              this.rnd() < 0.45 ? '#6be8ff' : GHOST_COLORS.sparky,
              2.8,
              PARTICLE_STAR,
            );
          } else if (g.id === 'chasy' && g.chasyState === 'chasing' && this.rnd() < 0.65) {
            const col = this.rnd() < 0.35 ? '#fff0a8' : this.rnd() < 0.7 ? GHOST_COLORS.chasy : '#ff7b3b';
            this.particles.spawn(
              g.x + (this.rnd() - 0.5) * 0.42,
              g.y + (this.rnd() - 0.5) * 0.42,
              -DX[g.dir] * 2.2 + (this.rnd() - 0.5) * 1.4,
              -DY[g.dir] * 2.2 + (this.rnd() - 0.5) * 1.4,
              0.26,
              0.085,
              col,
              3.4,
              PARTICLE_SPARK,
            );
          } else if (g.id === 'linky' && g.linkyState === 'laying' && this.rnd() < 0.45) {
            this.particles.spawn(
              g.x + (this.rnd() - 0.5) * 0.35,
              g.y + (this.rnd() - 0.5) * 0.35,
              (this.rnd() - 0.5) * 1.6,
              (this.rnd() - 0.5) * 1.6,
              0.3,
              0.08,
              this.rnd() < 0.4 ? '#e8ff9e' : GHOST_COLORS.linky,
              2.5,
              PARTICLE_SPARK,
            );
          } else if (g.id === 'boom' && g.boomState === 'primed') {
            const bp = g.boomProgress();
            if (this.rnd() < 0.25 + bp * 0.65) {
              this.particles.spawn(
                g.x + (this.rnd() - 0.5) * 0.4,
                g.y - 0.4 + (this.rnd() - 0.5) * 0.28,
                (this.rnd() - 0.5) * 2.4,
                -1.1 - this.rnd() * 1.9,
                0.28,
                0.085,
                this.rnd() < 0.45 ? '#fff0a8' : '#ff3b1f',
                3.2,
                PARTICLE_SPARK,
              );
            }
          }
        }
      }

      // Beacon mode ambient brazier embers & field wisp sparkles
      const beacon = game.rules.beaconState();
      if (beacon && !this.reduced) {
        const pil = game.map.pillar;
        const fl = beacon.flame / 100;
        if (pil && fl > 0.02 && this.rnd() < 0.25 + fl * 0.45) {
          const emberCol = beacon.slowTimer > 0 && this.rnd() < 0.45 ? '#6be8ff' : this.rnd() < 0.5 ? '#ff9e38' : '#ffe47a';
          this.particles.spawn(
            pil.x + (this.rnd() - 0.5) * 1.1,
            pil.y + (this.rnd() - 0.5) * 0.9,
            (this.rnd() - 0.5) * 1.4,
            -0.9 - this.rnd() * (1.2 + fl * 1.6),
            0.35 + fl * 0.3,
            0.09,
            emberCol,
            3.0,
            PARTICLE_SPARK,
          );
        }
        for (const w of beacon.wisps) {
          if (this.rnd() < 0.18) {
            const col = w.kind === 'blue' ? '#7eeeff' : '#ffb84d';
            this.particles.spawn(
              w.x + (this.rnd() - 0.5) * 0.4,
              w.y + (this.rnd() - 0.5) * 0.4,
              (this.rnd() - 0.5) * 0.9,
              -0.6 - this.rnd() * 1.1,
              0.36,
              0.075,
              col,
              2.2,
              w.kind === 'blue' ? PARTICLE_STAR : PARTICLE_ORB,
            );
          }
        }
      }
    }

    if (game.phase === 'dying') {
      this.dangerTint = Math.min(1, game.phaseProgress * 1.5);
      if (!this.deathPopped && game.phaseProgress > 0.88) {
        this.deathPopped = true;
        const burstCol =
          this.pacVariant === 'devil'
            ? '#ff3824'
            : this.pacVariant === 'angel'
              ? '#fff4b8'
              : this.pacVariant === 'bomb'
                ? '#ff6e24'
                : PAC_YELLOW;
        this.particles.burst(p.x, p.y, this.n(44), burstCol, 3.5, 13, 0.95, 0.22, this.rnd, PARTICLE_SPARK);
        this.particles.burst(p.x, p.y, this.n(18), '#ffffff', 2, 7, 0.7, 0.16, this.rnd, PARTICLE_STAR);
        this.addRing(p.x, p.y, 0.3, 6, 0.65, 0.16, burstCol);
        this.kick(0.55, 0.25, 0.14, '#ffffff');
      }
    } else {
      this.dangerTint *= Math.exp(-dt * 6);
      if (this.dangerTint < 0.01) this.dangerTint = 0;
    }

    if (game.phase === 'levelClear') {
      this.fireworkTimer -= dt;
      if (this.fireworkTimer <= 0) {
        this.fireworkTimer = this.reduced ? 0.38 : 0.13;
        const x = 2 + this.rnd() * (game.maze.width - 4);
        const y = 2 + this.rnd() * (game.maze.height - 4);
        const col = ['#ffe94a', '#ff6bf5', '#35e8ff', '#7dff6b', '#ffb347'][Math.floor(this.rnd() * 5)];
        this.particles.burst(x, y, this.n(22), col, 2.5, 10, 0.9, 0.2, this.rnd, PARTICLE_SPARK);
        this.particles.burst(x, y, this.n(8), '#ffffff', 1.2, 5, 0.6, 0.14, this.rnd, PARTICLE_STAR);
        this.addRing(x, y, 0.2, 2.8, 0.45, 0.08, col);
      }
    }
  }

  camera(): { ox: number; oy: number; scale: number } {
    if (this.reduced || (this.shake === 0 && this.zoom === 0)) return { ox: 0, oy: 0, scale: 1 };
    const amp = this.shake * 0.3;
    return {
      ox: (this.rnd() - 0.5) * 2 * amp,
      oy: (this.rnd() - 0.5) * 2 * amp,
      scale: 1 + this.zoom * 0.025,
    };
  }

  get activeParticles(): number {
    return this.particles.count;
  }
}
