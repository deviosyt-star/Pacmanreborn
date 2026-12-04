import { Look, hueColor, pacColor, randomVividColor, trailColor } from '../cosmetics/Look';
import { CLASSIC_GHOST_IDS, GhostId } from '../maps/MapData';
import { drawStar4, drawStyledPac } from '../render/drawPacSkin';
import { ShopGhostPose, ShopGLScene } from './ShopGLScene';

const W = 640;
const H = 220;

const PORTAL_L = 38;
const PORTAL_R = W - 38;
const TRACK_SPAN = PORTAL_R - PORTAL_L;
const TOP_Y = 53;
const BOT_Y = 162;

// 2.5D World track coordinates inside the 19x7 stage
const W_LEFT_X = 2.15;
const W_RIGHT_X = 16.85;
const W_SPAN = W_RIGHT_X - W_LEFT_X;
const W_TOP_Z = 2.0;
const W_BOT_Z = 4.95;

export type ShopPreviewMode = '2d' | '2.5d';
export type PortalAudioEvent = 'enter' | 'exit';

interface GhostRunner {
  id: GhostId;
  u: number;
  transit: number;
  exitFlash: number;
  blinkTimer: number;
}

interface PortalRing {
  lane: 'top' | 'bot';
  side: 'left' | 'right';
  color: string;
  age: number;
  life: number;
  mode: PortalAudioEvent;
}

interface PortalSpark {
  lane: 'top' | 'bot';
  u: number;
  dy: number;
  vu: number;
  vy: number;
  color: string;
  size: number;
  age: number;
  life: number;
  star: boolean;
}

export class ShopPreview {
  static readonly MODE_WALL = '#2f6bff';
  private readonly ctx: CanvasRenderingContext2D | null;
  private look: Look | null = null;
  private modeWall = ShopPreview.MODE_WALL;
  private viewMode: ShopPreviewMode = '2d';
  private glScene: ShopGLScene | null = null;
  private glUnavailable = false;

  private raf = 0;
  private running = false;
  private lastStamp = 0;
  private simTime = 1.4;

  // Normalized travel state (shared identically across 2D & 2.5D views)
  private pacU = 0.24;
  private pacTransit = 0;
  private pacExitFlash = 0;
  private ghostRunners: GhostRunner[] = [];
  private rings: PortalRing[] = [];
  private sparks: PortalSpark[] = [];
  private portalFlash = {
    topLeft: 0,
    topRight: 0,
    botLeft: 0,
    botRight: 0,
  };
  private readonly proj = { x: 0, y: 0, scale: 0, visible: false };
  private readonly projA = { x: 0, y: 0, scale: 0, visible: false };
  private readonly projB = { x: 0, y: 0, scale: 0, visible: false };

  constructor(
    canvas: HTMLCanvasElement,
    private readonly reducedMotion: () => boolean,
    private readonly onPortal?: (event: PortalAudioEvent, who: 'pac' | 'ghost') => void,
    initialMode: ShopPreviewMode = '2d',
  ) {
    canvas.width = W;
    canvas.height = H;
    this.ctx = canvas.getContext('2d');
    this.viewMode = initialMode;
  }

  get canUse25D(): boolean {
    return !this.glUnavailable;
  }

  setViewMode(mode: ShopPreviewMode): void {
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    if (mode === '2.5d') this.ensureGL();
    if (!this.running || this.reducedMotion()) this.renderCurrent();
  }

  setLook(look: Look, modeWall?: string): void {
    this.look = { ...look, ghosts: { ...look.ghosts } };
    if (modeWall) this.modeWall = modeWall;
    this.syncGhostRunners(this.look);
    if (!this.running || this.reducedMotion()) this.renderCurrent();
  }

  private ensureGL(): ShopGLScene | null {
    if (this.glUnavailable) return null;
    if (!this.glScene) {
      this.glScene = ShopGLScene.create();
      if (!this.glScene) {
        this.glUnavailable = true;
      }
    }
    if (this.glScene && !this.glScene.available) {
      this.glScene.dispose();
      this.glScene = null;
      this.glUnavailable = true;
    }
    return this.glScene;
  }

  private syncGhostRunners(look: Look): void {
    const lineup: GhostId[] = look.ghostLineup.length > 0 ? look.ghostLineup : [...CLASSIC_GHOST_IDS];
    if (this.ghostRunners.length === lineup.length) {
      for (let i = 0; i < lineup.length; i++) {
        this.ghostRunners[i].id = lineup[i];
      }
      return;
    }
    this.ghostRunners = lineup.map((id, i) => ({
      id,
      u: (i / lineup.length + 0.14) % 1,
      transit: 0,
      exitFlash: 0,
      blinkTimer: (i * 1.37) % 3.8,
    }));
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastStamp = performance.now();
    if (this.viewMode === '2.5d') this.ensureGL();
    const tick = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(0.05, Math.max(0, (now - this.lastStamp) / 1000));
      this.lastStamp = now;
      if (!this.reducedMotion()) {
        this.step(dt);
      }
      this.renderCurrent();
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
    this.renderCurrent();
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    if (this.glScene) {
      this.glScene.dispose();
      this.glScene = null;
    }
  }

  private spawnPortalFx(lane: 'top' | 'bot', side: 'left' | 'right', color: string, mode: PortalAudioEvent): void {
    if (side === 'left') {
      if (lane === 'top') this.portalFlash.topLeft = 1;
      else this.portalFlash.botLeft = 1;
    } else {
      if (lane === 'top') this.portalFlash.topRight = 1;
      else this.portalFlash.botRight = 1;
    }

    this.rings.push({ lane, side, color, age: 0, life: mode === 'exit' ? 0.52 : 0.42, mode });
    if (this.rings.length > 14) this.rings.shift();

    const baseU = side === 'left' ? 0 : 1;
    const count = mode === 'exit' ? 14 : 11;
    for (let i = 0; i < count; i++) {
      const ang =
        mode === 'exit'
          ? (Math.random() - 0.5) * 1.45
          : Math.PI + (Math.random() - 0.5) * 1.85;
      const spdU = (0.14 + Math.random() * 0.24) * (mode === 'exit' ? 1 : -1);
      const vy = Math.sin(ang) * (32 + Math.random() * 44);
      this.sparks.push({
        lane,
        u: baseU + (mode === 'enter' ? -0.025 : 0.015),
        dy: (Math.random() - 0.5) * (mode === 'enter' ? 28 : 10),
        vu: mode === 'enter' ? -spdU * 0.65 : spdU,
        vy: mode === 'enter' ? -Math.sign(Math.random() - 0.5) * 18 : vy,
        color: i % 4 === 0 ? '#ffffff' : i % 3 === 0 ? (side === 'left' ? '#5ef2ff' : '#ffb84d') : color,
        size: 2.2 + Math.random() * 2.8,
        age: 0,
        life: 0.34 + Math.random() * 0.24,
        star: i % 3 === 0,
      });
    }
    if (this.sparks.length > 90) this.sparks.splice(0, this.sparks.length - 90);
  }

  private step(dt: number): void {
    if (dt <= 0) return;
    this.simTime += dt;
    const look = this.look;
    if (!look) return;
    if (this.ghostRunners.length === 0) this.syncGhostRunners(look);

    const decay = dt * 3.4;
    this.portalFlash.topLeft = Math.max(0, this.portalFlash.topLeft - decay);
    this.portalFlash.topRight = Math.max(0, this.portalFlash.topRight - decay);
    this.portalFlash.botLeft = Math.max(0, this.portalFlash.botLeft - decay);
    this.portalFlash.botRight = Math.max(0, this.portalFlash.botRight - decay);
    this.pacExitFlash = Math.max(0, this.pacExitFlash - dt * 2.8);

    // Step Pac-Man along Top Lane
    const pacSpeed = 0.29;
    if (this.pacTransit > 0) {
      this.pacTransit -= dt;
      if (this.pacTransit <= 0) {
        this.pacTransit = 0;
        this.pacU = 0;
        this.pacExitFlash = 1;
        this.spawnPortalFx('top', 'left', pacColor(look, this.simTime), 'exit');
        this.onPortal?.('exit', 'pac');
      }
    } else {
      const pull = this.pacU > 0.9 ? 1.18 : 1;
      this.pacU += pacSpeed * pull * dt;
      if (this.pacU >= 1) {
        this.pacU = 1;
        this.pacTransit = 0.2;
        this.spawnPortalFx('top', 'right', pacColor(look, this.simTime), 'enter');
        this.onPortal?.('enter', 'pac');
      }
    }

    // Step Ghosts along Bottom Lane
    const ghostSpeed = 0.145;
    for (const g of this.ghostRunners) {
      g.exitFlash = Math.max(0, g.exitFlash - dt * 2.6);
      g.blinkTimer = (g.blinkTimer + dt) % 4.1;
      if (g.transit > 0) {
        g.transit -= dt;
        if (g.transit <= 0) {
          g.transit = 0;
          g.u = 0;
          g.exitFlash = 1;
          if (look.ghostChaos) {
            look.ghosts[g.id] = randomVividColor();
          }
          this.spawnPortalFx('bot', 'left', look.ghosts[g.id], 'exit');
          this.onPortal?.('exit', 'ghost');
        }
      } else {
        const pull = g.u > 0.91 ? 1.2 : 1;
        g.u += ghostSpeed * pull * dt;
        if (g.u >= 1) {
          g.u = 1;
          g.transit = 0.18;
          this.spawnPortalFx('bot', 'right', look.ghosts[g.id], 'enter');
          this.onPortal?.('enter', 'ghost');
        }
      }
    }

    // Step active rings & sparks
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].age += dt;
      if (this.rings[i].age >= this.rings[i].life) this.rings.splice(i, 1);
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.age += dt;
      if (sp.age >= sp.life) {
        this.sparks.splice(i, 1);
        continue;
      }
      sp.u += sp.vu * dt;
      sp.dy += sp.vy * dt;
      sp.vy *= 0.96;
    }
  }

  private pacWarpPose(t: number): {
    visible: boolean;
    u: number;
    sx: number;
    sy: number;
    yBob: number;
    mouth: number;
  } {
    if (this.pacTransit > 0) {
      return { visible: false, u: 1, sx: 1, sy: 1, yBob: 0, mouth: 0.2 };
    }
    const u = this.pacU;
    let sx = 1;
    let sy = 1;
    if (u < 0.09) {
      const p = 1 - u / 0.09;
      sx = 1 + p * 0.42;
      sy = 1 - p * 0.26;
      const pop = 0.56 + 0.44 * (1 - p);
      sx *= pop;
      sy *= pop;
    } else if (u > 0.91) {
      const p = (u - 0.91) / 0.09;
      sx = (1 + p * 0.46) * (1 - p * 0.55);
      sy = (1 - p * 0.34) * (1 - p * 0.55);
    }
    const yBob = -Math.abs(Math.sin(t * 7.8)) * 2.4;
    const mouth = (0.05 + 0.26 * Math.abs(Math.sin(t * 11.8))) * Math.PI;
    return { visible: true, u, sx, sy, yBob, mouth };
  }

  private ghostWarpPose(g: GhostRunner, i: number, t: number): {
    visible: boolean;
    sx: number;
    sy: number;
    yBob: number;
    tilt: number;
    blink: number;
    lookY: number;
    phaseAlpha: number;
  } {
    if (g.transit > 0) {
      return { visible: false, sx: 1, sy: 1, yBob: 0, tilt: 0, blink: 0, lookY: 0, phaseAlpha: 1 };
    }
    let sx = 1;
    let sy = 1;
    if (g.u < 0.085) {
      const p = 1 - g.u / 0.085;
      const pop = 0.55 + 0.45 * (1 - p);
      sx = (1 + p * 0.38) * pop;
      sy = (1 - p * 0.26) * pop;
    } else if (g.u > 0.915) {
      const p = (g.u - 0.915) / 0.085;
      const shrink = 1 - p * 0.56;
      sx = (1 + p * 0.44) * shrink;
      sy = (1 - p * 0.34) * shrink;
    } else if (g.exitFlash > 0.05) {
      const wobble = Math.sin((1 - g.exitFlash) * Math.PI * 3) * g.exitFlash * 0.1;
      sx = 1 - wobble;
      sy = 1 + wobble;
    }

    const bobFreq = g.id === 'pinky' ? 7.2 : g.id === 'clyde' ? 5.2 : 6.0;
    const yBob = Math.sin(t * bobFreq + i * 1.65) * 3.8;
    const tilt = Math.cos(t * bobFreq + i * 1.65) * 0.075;
    const blink = g.blinkTimer < 0.14 ? Math.sin((g.blinkTimer / 0.14) * Math.PI) : 0;
    const lookY = Math.sin(t * 2.4 + i * 2.3) * 0.7;
    const phaseAlpha = g.id === 'slinky' ? 0.68 + 0.32 * Math.sin(t * 7.5 + i) : 1;
    return { visible: true, sx, sy, yBob, tilt, blink, lookY, phaseAlpha };
  }

  private renderCurrent(): void {
    const ctx = this.ctx;
    const look = this.look;
    if (!ctx || !look) return;
    if (this.ghostRunners.length === 0) this.syncGhostRunners(look);

    if (this.viewMode === '2.5d') {
      const gl = this.ensureGL();
      if (gl) {
        this.draw25D(ctx, gl, look, this.simTime);
        return;
      }
    }
    this.draw2D(ctx, look, this.simTime);
  }

  draw(t: number): void {
    this.simTime = t;
    this.renderCurrent();
  }

  // ---------------------------------------------------------------------------
  // 2.5D Preview Render (Real WebGL2 3D Stage + Crisp 2D Portals / Trails / FX)
  // ---------------------------------------------------------------------------
  private draw25D(
    ctx: CanvasRenderingContext2D,
    glScene: ShopGLScene,
    look: Look,
    t: number,
  ): void {
    const pacPose = this.pacWarpPose(t);
    const pacX = W_LEFT_X + pacPose.u * W_SPAN;

    // Collect pellet positions in Top Lane (eaten as Pac-Man passes)
    const pelletsX: number[] = [];
    for (let px = W_LEFT_X + 0.9; px <= W_RIGHT_X - 0.75; px += 1.02) {
      if (pacPose.visible && px < pacX - 0.2) continue;
      if (!pacPose.visible && this.pacTransit > 0) continue;
      pelletsX.push(px);
    }

    // Collect trail positions clamped strictly after Left Portal
    const trailPoints: { x: number; z: number; t: number }[] = [];
    if (look.trail.kind !== 'none') {
      const count = look.trail.kind === 'beacon' || look.trail.kind === 'azure' ? 18 : 14;
      const headX = Math.max(W_LEFT_X, pacX - 0.48);
      for (let i = 0; i < count; i++) {
        const frac = i / Math.max(1, count - 1);
        const wx = headX - i * 0.25;
        if (wx < W_LEFT_X) break;
        trailPoints.push({ x: wx, z: W_TOP_Z, t: frac });
      }
    }

    // Build Ghost poses for WebGL
    const ghosts: ShopGhostPose[] = this.ghostRunners.map((g, i) => {
      const gp = this.ghostWarpPose(g, i, t);
      return {
        id: g.id,
        x: W_LEFT_X + g.u * W_SPAN,
        z: W_BOT_Z,
        yOffset: gp.yBob * 0.015,
        sx: gp.sx,
        sy: gp.sy,
        sz: gp.sy,
        blink: gp.blink,
        lookY: gp.lookY,
        phaseAlpha: gp.phaseAlpha,
        visible: gp.visible,
        index: i,
      };
    });

    glScene.render({
      time: t,
      reduced: this.reducedMotion(),
      look,
      wallColor: this.modeWall,
      pelletsX,
      pac: {
        x: pacX,
        z: W_TOP_Z,
        yOffset: -pacPose.yBob * 0.025,
        mouth: pacPose.mouth,
        sx: pacPose.sx,
        sy: pacPose.sy,
        sz: pacPose.sy,
        visible: pacPose.visible,
      },
      ghosts,
      trailPoints,
      portalFlash: this.portalFlash,
      portals: {
        leftX: W_LEFT_X,
        rightX: W_RIGHT_X,
        topZ: W_TOP_Z,
        botZ: W_BOT_Z,
      },
    });

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(glScene.canvas, 0, 0, W, H);

    // Subtle overlay pass: 2.5D-projected stylized trails + swirling dimensional portals + sparks
    if (look.trail.kind !== 'none' && trailPoints.length >= 2) {
      this.draw25DTrailOverlay(ctx, glScene, look, trailPoints, t);
    }

    // Swirling Portals at Start & End of both 2.5D corridors
    const draw3DPortal = (wx: number, wz: number, side: 'left' | 'right', flash: number) => {
      glScene.toScreen(wx, 0.56, wz, W, H, this.proj);
      if (!this.proj.visible) return;
      const rx = Math.max(7, this.proj.scale * 0.25 * (1 + flash * 0.28));
      const ry = Math.max(18, this.proj.scale * 0.8 * (1 + flash * 0.16));
      this.drawPortalGate(ctx, this.proj.x, this.proj.y, rx, ry, side, flash, t);
    };

    draw3DPortal(W_LEFT_X, W_TOP_Z, 'left', this.portalFlash.topLeft);
    draw3DPortal(W_RIGHT_X, W_TOP_Z, 'right', this.portalFlash.topRight);
    draw3DPortal(W_LEFT_X, W_BOT_Z, 'left', this.portalFlash.botLeft);
    draw3DPortal(W_RIGHT_X, W_BOT_Z, 'right', this.portalFlash.botRight);

    // Expanding Portal Shockwave Rings in 2.5D space
    for (const r of this.rings) {
      const wx = r.side === 'left' ? W_LEFT_X : W_RIGHT_X;
      const wz = r.lane === 'top' ? W_TOP_Z : W_BOT_Z;
      glScene.toScreen(wx, 0.56, wz, W, H, this.proj);
      if (!this.proj.visible) continue;
      const p = r.age / r.life;
      const rx = this.proj.scale * (0.28 + p * 0.72);
      const ry = this.proj.scale * (0.8 + p * 0.92);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = (1 - p) * 0.85;
      ctx.lineWidth = Math.max(1.5, (1 - p) * 4.2);
      ctx.beginPath();
      ctx.ellipse(this.proj.x, this.proj.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Sparks in 2.5D space
    for (const sp of this.sparks) {
      const wx = W_LEFT_X + sp.u * W_SPAN;
      const wz = sp.lane === 'top' ? W_TOP_Z : W_BOT_Z;
      const wy = 0.56 - sp.dy * 0.015;
      glScene.toScreen(wx, wy, wz, W, H, this.proj);
      if (!this.proj.visible) continue;
      const p = sp.age / sp.life;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = sp.color;
      ctx.globalAlpha = Math.max(0, (1 - p) * 0.92);
      if (sp.star) {
        drawStar4(ctx, this.proj.x, this.proj.y, sp.size * (1.25 - p * 0.45), t * 5 + sp.dy);
      } else {
        ctx.beginPath();
        ctx.arc(this.proj.x, this.proj.y, sp.size * (1 - p * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(176, 198, 255, 0.85)';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('2.5D LIVE PREVIEW', W - 18, H - 14);
  }

  private draw25DTrailOverlay(
    ctx: CanvasRenderingContext2D,
    glScene: ShopGLScene,
    look: Look,
    pts: readonly { x: number; z: number; t: number }[],
    t: number,
  ): void {
    const kind = look.trail.kind;
    const wy = 0.34;
    const pA = this.projA;
    const pB = this.projB;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    if (kind === 'beacon' || kind === 'azure') {
      const isAzure = kind === 'azure';
      const drawFlameLayer = (
        maxW: number,
        lenFrac: number,
        serr: number,
        swayAmp: number,
        phaseShift: number,
        cHead: string,
        cTail: string,
        alpha: number,
      ) => {
        const n = Math.min(pts.length, Math.max(2, Math.round(pts.length * lenFrac)));
        if (n < 2) return;
        const top: [number, number][] = [];
        const bot: [number, number][] = [];
        let headPx: [number, number] = [0, 0];
        let tipPx: [number, number] = [0, 0];

        for (let i = 0; i < n; i++) {
          const nd = pts[i];
          if (!nd) continue;
          const s = i / (n - 1);
          const sway = Math.sin(t * 16 - i * 0.85 + phaseShift) * swayAmp * Math.pow(s, 0.85);
          const bulge = Math.sin(Math.min(1, s * 2.4) * Math.PI) * 0.28;
          const taper = Math.pow(Math.max(0, 1 - s), 0.72);
          const wWorld = maxW * (0.78 * taper + bulge * (1 - s * 0.7));
          const waveT =
            1 +
            (Math.sin(t * 22 - i * 1.35 + phaseShift) * 0.22 + Math.cos(t * 14 + i * 2.1) * 0.12) *
              serr *
              (0.35 + 0.65 * s);
          const waveB =
            1 +
            (Math.sin(t * 20 - i * 1.35 + 2.1 + phaseShift) * 0.22 + Math.sin(t * 15 + i * 1.9) * 0.12) *
              serr *
              (0.35 + 0.65 * s);

          glScene.toScreen(nd.x, wy, nd.z + sway, W, H, this.proj);
          if (!this.proj.visible) continue;
          const halfPxT = this.proj.scale * wWorld * waveT;
          const halfPxB = this.proj.scale * wWorld * waveB;
          if (i === 0) headPx = [this.proj.x, this.proj.y];
          tipPx = [this.proj.x, this.proj.y];
          top.push([this.proj.x, this.proj.y - halfPxT]);
          bot.push([this.proj.x, this.proj.y + halfPxB]);
        }
        if (top.length < 2) return;
        const grad = ctx.createLinearGradient(headPx[0], headPx[1], tipPx[0], tipPx[1]);
        grad.addColorStop(0, cHead);
        grad.addColorStop(0.55, cHead);
        grad.addColorStop(1, cTail);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(top[0][0], top[0][1]);
        for (let i = 1; i < top.length; i++) {
          const p = top[i - 1];
          const c = top[i];
          ctx.quadraticCurveTo(p[0], p[1], (p[0] + c[0]) * 0.5, (p[1] + c[1]) * 0.5);
        }
        ctx.lineTo(tipPx[0], tipPx[1]);
        for (let i = bot.length - 1; i >= 1; i--) {
          const c = bot[i];
          const p = bot[i - 1];
          ctx.quadraticCurveTo(c[0], c[1], (c[0] + p[0]) * 0.5, (c[1] + p[1]) * 0.5);
        }
        ctx.lineTo(bot[0][0], bot[0][1]);
        ctx.closePath();
        ctx.fill();
      };

      if (isAzure) {
        drawFlameLayer(0.68, 1.0, 1.0, 0.16, 0, '#0f66d9', '#38d8ff', 0.62);
        drawFlameLayer(0.45, 0.86, 0.85, 0.12, 0.8, '#38d8ff', '#a8f8ff', 0.76);
        drawFlameLayer(0.22, 0.62, 0.55, 0.08, 1.6, '#e8fcff', '#ffffff', 0.88);
      } else {
        drawFlameLayer(0.72, 1.0, 1.0, 0.18, 0, '#ff4814', '#ff9e22', 0.58);
        drawFlameLayer(0.48, 0.86, 0.85, 0.14, 0.8, '#ff981c', '#ffe266', 0.72);
        drawFlameLayer(0.24, 0.62, 0.55, 0.08, 1.6, '#fff8c4', '#ffffff', 0.86);
      }
      ctx.restore();
      return;
    }

    if (kind === 'stars') {
      for (let i = 0; i < pts.length; i++) {
        const nd = pts[i];
        glScene.toScreen(nd.x, wy, nd.z, W, H, pA);
        if (!pA.visible) continue;
        const fade = 1 - nd.t;
        const twinkle = 0.6 + 0.4 * Math.sin(t * 14 + i * 2.3);
        const rot = t * 2.1 * (i % 2 === 0 ? 1 : -1) + i * 0.9;
        const r = pA.scale * 0.34 * (1 - nd.t * 0.42) * twinkle;
        ctx.fillStyle = i % 3 === 0 ? '#9be8ff' : '#fff3ad';
        ctx.globalAlpha = fade * 0.85;
        drawStar4(ctx, pA.x, pA.y, r, rot);
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = fade * 0.72 * twinkle;
        drawStar4(ctx, pA.x, pA.y, r * 0.54, rot + Math.PI / 4);
      }
      ctx.restore();
      return;
    }

    ctx.lineCap = 'round';
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      glScene.toScreen(a.x, wy, a.z, W, H, pA);
      glScene.toScreen(b.x, wy, b.z, W, H, pB);
      if (!pA.visible || !pB.visible) continue;
      const fade = Math.max(0, 1 - a.t);
      const scale = (pA.scale + pB.scale) * 0.5;
      if (kind === 'rainbow') {
        const baseHue = t * 200 - i * 16;
        ctx.strokeStyle = hueColor(baseHue, 0.62);
        ctx.globalAlpha = fade * 0.62;
        ctx.lineWidth = Math.max(1.5, scale * 0.44 * (1 - a.t * 0.45));
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();
      } else if (kind === 'hellfire') {
        const flick = 0.82 + 0.25 * Math.sin(t * 20 + i * 1.7);
        ctx.strokeStyle = '#ff2233';
        ctx.globalAlpha = fade * 0.46;
        ctx.lineWidth = Math.max(1.5, scale * 0.55 * (1 - a.t * 0.45) * flick);
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();
        ctx.strokeStyle = '#ff981c';
        ctx.globalAlpha = fade * 0.7;
        ctx.lineWidth = Math.max(1.2, scale * 0.28 * (1 - a.t * 0.45));
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();
      } else if (kind === 'angelic') {
        ctx.strokeStyle = '#9be8ff';
        ctx.globalAlpha = fade * 0.36;
        ctx.lineWidth = Math.max(1.5, scale * 0.5 * (1 - a.t * 0.45));
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();
        ctx.strokeStyle = '#fff6cc';
        ctx.globalAlpha = fade * 0.72;
        ctx.lineWidth = Math.max(1.2, scale * 0.22 * (1 - a.t * 0.45));
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();
      } else {
        ctx.fillStyle = trailColor(look, i, t);
        ctx.globalAlpha = fade * 0.3;
        ctx.beginPath();
        ctx.arc(pA.x, pA.y, scale * 0.42 * (1 - a.t * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Classic 2D Neon Preview Render
  // ---------------------------------------------------------------------------
  private draw2D(ctx: CanvasRenderingContext2D, look: Look, t: number): void {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const wall = look.maze?.wall ?? this.modeWall;
    ctx.save();
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.strokeStyle = wall;
    ctx.shadowColor = wall;
    ctx.shadowBlur = 12;
    for (const [y, h] of [
      [10, 86],
      [112, 98],
    ]) {
      ctx.beginPath();
      ctx.roundRect(10, y, W - 20, h, 18);
      ctx.stroke();
    }
    ctx.restore();

    const pacPose = this.pacWarpPose(t);
    const x = PORTAL_L + pacPose.u * TRACK_SPAN;
    const pacY = TOP_Y + pacPose.yBob;

    // Subtle warp conduit flash connecting Right -> Left portal during transit
    if (this.pacTransit > 0) {
      this.drawConduitBeam(ctx, TOP_Y, pacColor(look, t), 1 - this.pacTransit / 0.2);
    }
    for (const g of this.ghostRunners) {
      if (g.transit > 0) {
        this.drawConduitBeam(ctx, BOT_Y, look.ghosts[g.id], 1 - g.transit / 0.18);
      }
    }

    // Pellets along Top Tunnel (disappearing cleanly into Pac-Man's chomp)
    ctx.fillStyle = '#ffd9a8';
    for (let dx = PORTAL_L + 30; dx < PORTAL_R - 22; dx += 36) {
      if (pacPose.visible && dx < x - 8) continue;
      if (!pacPose.visible && this.pacTransit > 0) continue;
      const pop = pacPose.u < 0.06 ? Math.min(1, pacPose.u / 0.06) : 1;
      ctx.beginPath();
      ctx.arc(dx, TOP_Y, 3 * pop, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw Left & Right Portals underneath emerging characters cleanly
    this.drawPortalGate(ctx, PORTAL_L, TOP_Y, 11, 29, 'left', this.portalFlash.topLeft, t);
    this.drawPortalGate(ctx, PORTAL_R, TOP_Y, 11, 29, 'right', this.portalFlash.topRight, t);
    this.drawPortalGate(ctx, PORTAL_L, BOT_Y, 11, 31, 'left', this.portalFlash.botLeft, t);
    this.drawPortalGate(ctx, PORTAL_R, BOT_Y, 11, 31, 'right', this.portalFlash.botRight, t);

    // Trails behind Pac-Man (clamped strictly inside Left Portal boundary!)
    const kind = look.trail.kind;
    if (kind !== 'none') {
      const tx = Math.max(PORTAL_L, x - 14);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (kind === 'rainbow') {
        const count = 16;
        const step = 9.5;
        ctx.lineCap = 'round';
        for (let i = 0; i < count; i++) {
          const ax = tx - i * step;
          const bx = tx - (i + 1) * step;
          if (ax <= PORTAL_L) break;
          const clampedBx = Math.max(PORTAL_L, bx);
          const fade = Math.max(0, 1 - i / count);
          const baseHue = t * 200 - i * 16;
          ctx.strokeStyle = hueColor(baseHue);
          ctx.globalAlpha = fade * 0.26;
          ctx.lineWidth = Math.max(2, 24 * (1 - (i / count) * 0.5));
          ctx.beginPath();
          ctx.moveTo(ax, TOP_Y);
          ctx.lineTo(clampedBx, TOP_Y);
          ctx.stroke();

          for (const [off, shift, w, al] of [
            [-6.2, -42, 4.8, 0.52],
            [0, 0, 7.2, 0.68],
            [6.2, 42, 4.8, 0.52],
          ] as const) {
            const o = off * (1 - (i / count) * 0.45);
            ctx.strokeStyle = hueColor(baseHue + shift, 0.62);
            ctx.globalAlpha = fade * al;
            ctx.lineWidth = Math.max(1.2, w * (1 - (i / count) * 0.45));
            ctx.beginPath();
            ctx.moveTo(ax, TOP_Y + o);
            ctx.lineTo(clampedBx, TOP_Y + o);
            ctx.stroke();
          }

          if (fade > 0.35) {
            ctx.strokeStyle = '#ffffff';
            ctx.globalAlpha = (fade - 0.35) * 0.58;
            ctx.lineWidth = Math.max(1, 2.6 * (1 - (i / count) * 0.45));
            ctx.beginPath();
            ctx.moveTo(ax, TOP_Y);
            ctx.lineTo(clampedBx, TOP_Y);
            ctx.stroke();
          }
        }
      } else if (kind === 'stars') {
        const count = 13;
        for (let i = 0; i < count; i++) {
          const age = i / count;
          const px = tx - i * 12;
          if (px <= PORTAL_L) continue;
          const fade = 1 - age;
          const twinkle = 0.6 + 0.4 * Math.sin(t * 14 + i * 2.3);
          const rot = t * 2.1 * (i % 2 === 0 ? 1 : -1) + i * 0.9;
          const r = 13.5 * (1 - age * 0.45) * twinkle;

          const mist = ctx.createRadialGradient(px, TOP_Y, 0, px, TOP_Y, r * 1.45);
          mist.addColorStop(0, `rgba(255, 244, 184, ${0.32 * fade})`);
          mist.addColorStop(0.55, `rgba(155, 232, 255, ${0.12 * fade})`);
          mist.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = mist;
          ctx.globalAlpha = 1;
          ctx.beginPath();
          ctx.arc(px, TOP_Y, r * 1.45, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = i % 3 === 0 ? '#9be8ff' : '#fff3ad';
          ctx.globalAlpha = fade * 0.9;
          drawStar4(ctx, px, TOP_Y, r, rot);

          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = fade * 0.78 * twinkle;
          drawStar4(ctx, px, TOP_Y, r * 0.56, rot + Math.PI / 4);

          const orbitAngle = t * 3.4 + i * 2.1;
          const orbitDist = (8 + 4 * Math.sin(i * 5.7)) * (1 - age * 0.2);
          const ox = px + Math.cos(orbitAngle) * orbitDist;
          const oy = TOP_Y + Math.sin(orbitAngle) * orbitDist;
          ctx.fillStyle = i % 2 === 0 ? '#ffd6ff' : '#fff9d6';
          ctx.globalAlpha = fade * 0.85;
          drawStar4(ctx, ox, oy, r * 0.44 * (0.55 + 0.45 * Math.cos(t * 16 + i * 3.1)), -rot * 1.4);
        }
      } else if (kind === 'hellfire') {
        const count = 14;
        const step = 10;
        ctx.lineCap = 'round';
        for (let i = 0; i < count; i++) {
          const ax = tx - i * step;
          const bx = tx - (i + 1) * step;
          if (ax <= PORTAL_L) break;
          const clampedBx = Math.max(PORTAL_L, bx);
          const fade = Math.max(0, 1 - i / count);
          const flicker = 0.8 + 0.28 * Math.sin(t * 20 + i * 1.7);

          ctx.strokeStyle = '#ff2233';
          ctx.globalAlpha = fade * 0.46;
          ctx.lineWidth = Math.max(2, 22 * (1 - (i / count) * 0.5) * flicker);
          ctx.beginPath();
          ctx.moveTo(ax, TOP_Y);
          ctx.lineTo(clampedBx, TOP_Y);
          ctx.stroke();

          ctx.strokeStyle = '#ff7b24';
          ctx.globalAlpha = fade * 0.68;
          ctx.lineWidth = Math.max(1.5, 11 * (1 - (i / count) * 0.55));
          ctx.beginPath();
          ctx.moveTo(ax, TOP_Y);
          ctx.lineTo(clampedBx, TOP_Y);
          ctx.stroke();

          if (fade > 0.35) {
            ctx.strokeStyle = '#ffe270';
            ctx.globalAlpha = (fade - 0.35) * 0.72;
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.moveTo(ax, TOP_Y);
            ctx.lineTo(clampedBx, TOP_Y);
            ctx.stroke();
          }
        }
      } else if (kind === 'angelic') {
        const count = 14;
        const step = 10;
        ctx.lineCap = 'round';
        for (let i = 0; i < count; i++) {
          const ax = tx - i * step;
          const bx = tx - (i + 1) * step;
          if (ax <= PORTAL_L) break;
          const clampedBx = Math.max(PORTAL_L, bx);
          const fade = Math.max(0, 1 - i / count);

          ctx.strokeStyle = '#9be8ff';
          ctx.globalAlpha = fade * 0.32;
          ctx.lineWidth = Math.max(2, 20 * (1 - (i / count) * 0.5));
          ctx.beginPath();
          ctx.moveTo(ax, TOP_Y);
          ctx.lineTo(clampedBx, TOP_Y);
          ctx.stroke();

          ctx.strokeStyle = '#fff6cc';
          ctx.globalAlpha = fade * 0.7;
          ctx.lineWidth = Math.max(1.5, 8.5 * (1 - (i / count) * 0.45));
          ctx.beginPath();
          ctx.moveTo(ax, TOP_Y);
          ctx.lineTo(clampedBx, TOP_Y);
          ctx.stroke();

          if (i % 2 === 0 && fade > 0.15) {
            const drift = Math.sin(t * 5 + i * 1.9) * 7;
            ctx.fillStyle = i % 4 === 0 ? '#ffe96b' : '#ffffff';
            ctx.globalAlpha = fade * 0.85;
            drawStar4(ctx, ax + drift * 0.4, TOP_Y + drift, 5.5 * (1 - (i / count) * 0.4), t * 2 + i);
          }
        }
      } else if (kind === 'beacon' || kind === 'azure') {
        const isAzure = kind === 'azure';
        const count = 20;
        const step = 9.5;
        const drawLayer = (
          maxHalfW: number,
          lenFrac: number,
          serration: number,
          swayAmp: number,
          phaseShift: number,
          cHead: string,
          cTail: string,
          alpha: number,
        ) => {
          const n = Math.max(3, Math.round(count * lenFrac));
          const left: [number, number][] = [];
          const right: [number, number][] = [];
          let tip: [number, number] = [tx, TOP_Y];
          for (let i = 0; i < n; i++) {
            const s = i / (n - 1);
            const px = tx - i * step;
            if (px <= PORTAL_L) {
              tip = [PORTAL_L, TOP_Y];
              break;
            }
            const sway = Math.sin(t * 16 - i * 0.85 + phaseShift) * swayAmp * Math.pow(s, 0.85);
            const yMid = TOP_Y + sway;
            const bulge = Math.sin(Math.min(1, s * 2.4) * Math.PI) * 0.28;
            const taper = Math.pow(Math.max(0, 1 - s), 0.72);
            const baseW = maxHalfW * (0.78 * taper + bulge * (1 - s * 0.7));
            const waveTop =
              1 +
              (Math.sin(t * 22 - i * 1.35 + phaseShift) * 0.22 + Math.cos(t * 14 + i * 2.1) * 0.12) *
                serration *
                (0.35 + 0.65 * s);
            const waveBot =
              1 +
              (Math.sin(t * 20 - i * 1.35 + 2.1 + phaseShift) * 0.22 + Math.sin(t * 15 + i * 1.9) * 0.12) *
                serration *
                (0.35 + 0.65 * s);
            left.push([px, yMid - baseW * waveTop]);
            right.push([px, yMid + baseW * waveBot]);
            tip = [px, yMid];
          }
          if (left.length < 2) return;
          const grad = ctx.createLinearGradient(tx, TOP_Y, tip[0], tip[1]);
          grad.addColorStop(0, cHead);
          grad.addColorStop(0.55, cHead);
          grad.addColorStop(1, cTail);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(left[0][0], left[0][1]);
          for (let i = 1; i < left.length; i++) {
            const p = left[i - 1];
            const c = left[i];
            ctx.quadraticCurveTo(p[0], p[1], (p[0] + c[0]) * 0.5, (p[1] + c[1]) * 0.5);
          }
          ctx.lineTo(tip[0], tip[1]);
          for (let i = right.length - 1; i >= 1; i--) {
            const c = right[i];
            const p = right[i - 1];
            ctx.quadraticCurveTo(c[0], c[1], (c[0] + p[0]) * 0.5, (c[1] + p[1]) * 0.5);
          }
          ctx.lineTo(right[0][0], right[0][1]);
          ctx.closePath();
          ctx.fill();
        };

        if (isAzure) {
          drawLayer(25, 1.0, 1.0, 6.2, 0, '#0f66d9', '#38d8ff', 0.64);
          drawLayer(17, 0.85, 0.85, 4.6, 0.8, '#38d8ff', '#a8f8ff', 0.78);
          drawLayer(9, 0.62, 0.55, 2.7, 1.6, '#e8fcff', '#ffffff', 0.9);
        } else {
          drawLayer(27, 1.0, 1.0, 6.5, 0, '#ff4814', '#ff9e22', 0.6);
          drawLayer(18, 0.85, 0.85, 4.8, 0.8, '#ff981c', '#ffe266', 0.74);
          drawLayer(9.5, 0.62, 0.55, 2.8, 1.6, '#fff8c4', '#ffffff', 0.88);
        }

        for (let i = 1; i < count - 1; i += 2) {
          const px = tx - i * step;
          if (px <= PORTAL_L + 4) break;
          const fade = Math.max(0, 1 - i / count);
          const side = i % 4 === 1 ? -1 : 1;
          const flick = Math.sin(t * 19 + i * 2.1);
          const wy = TOP_Y + side * (14 + 9 * Math.abs(flick)) * (1 - (i / count) * 0.45);
          if (i % 6 === 1) {
            ctx.fillStyle = isAzure ? '#ffffff' : '#6be8ff';
            ctx.globalAlpha = fade * 0.9;
            drawStar4(ctx, px, wy, 5.5 * fade, t * 3.5 + i);
          } else {
            ctx.fillStyle = isAzure ? '#4be3ff' : '#ffb838';
            ctx.globalAlpha = fade * 0.72;
            ctx.beginPath();
            ctx.ellipse(px, wy, 7 * fade, 2.8 * fade, side * -0.35, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else {
        for (let i = 0; i < 12; i++) {
          const age = i / 12;
          const px = tx - i * 11;
          if (px <= PORTAL_L) continue;
          ctx.fillStyle = trailColor(look, i, t);
          ctx.globalAlpha = (1 - age) * 0.32;
          ctx.beginPath();
          ctx.arc(px, TOP_Y, 17 * (1 - age * 0.55), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Ambient skin particles behind Pac-Man when visible
    if (pacPose.visible && look.pac.variant !== 'standard') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 8; i++) {
        const phase = (t * 1.35 + i * 0.125) % 1;
        const px = x - 8 - phase * 46 + Math.sin(t * 6 + i * 2.1) * 4;
        if (px <= PORTAL_L) continue;
        const py = pacY + Math.sin(i * 3.7 + t * 5) * 19 - phase * (look.pac.variant === 'angel' ? 6 : 11);
        const a = (1 - phase) * 0.88;
        if (look.pac.variant === 'devil') {
          ctx.fillStyle = i % 2 === 0 ? '#ff6a28' : '#ffe066';
          ctx.globalAlpha = a;
          ctx.beginPath();
          ctx.arc(px, py, 2.8 * (1 - phase * 0.5), 0, Math.PI * 2);
          ctx.fill();
        } else if (look.pac.variant === 'azure') {
          ctx.fillStyle = i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? '#4be3ff' : '#1b78ff';
          ctx.globalAlpha = a;
          if (i % 2 === 0) {
            drawStar4(ctx, px, py, 5.5 * (1 - phase * 0.4), t * 3 + i);
          } else {
            ctx.beginPath();
            ctx.arc(px, py, 3.0 * (1 - phase * 0.45), 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (look.pac.variant === 'bomb') {
          ctx.fillStyle = i % 3 === 0 ? '#fff3a8' : i % 2 === 0 ? '#ff9d2e' : '#ff4018';
          ctx.globalAlpha = a;
          const bPx = x - 8 - phase * 22 + Math.sin(t * 9 + i * 2.1) * 5;
          const bPy = pacY - 26 - phase * 18 + Math.cos(t * 7 + i) * 3;
          if (bPx > PORTAL_L) {
            if (i % 2 === 0) {
              drawStar4(ctx, bPx, bPy, 4.4 * (1 - phase * 0.45), t * 5 + i);
            } else {
              ctx.beginPath();
              ctx.arc(bPx, bPy, 2.5 * (1 - phase * 0.45), 0, Math.PI * 2);
              ctx.fill();
            }
          }
        } else {
          ctx.fillStyle = i % 2 === 0 ? '#fff6b8' : '#9be8ff';
          ctx.globalAlpha = a;
          drawStar4(ctx, px, py, 5.2 * (1 - phase * 0.4), t * 2.5 + i);
        }
      }
      ctx.restore();
    }

    // Pac-Man with portal squash & stretch
    if (pacPose.visible) {
      const pc = pacColor(look, t);
      ctx.save();
      ctx.translate(x, pacY);
      ctx.scale(pacPose.sx, pacPose.sy);
      drawStyledPac({
        ctx,
        x: 0,
        y: 0,
        r: 21,
        angle: 0,
        mouth: pacPose.mouth,
        color: pc,
        variant: look.pac.variant,
        now: t,
        moving: true,
      });
      ctx.restore();
    }

    // Ghosts with expressive motion, blinks, and portal warp
    const radius = this.ghostRunners.length >= 6 ? 18.5 : 21;
    this.ghostRunners.forEach((gr, i) => {
      const gp = this.ghostWarpPose(gr, i, t);
      if (!gp.visible) return;
      const gx = PORTAL_L + gr.u * TRACK_SPAN;
      const gy = BOT_Y + gp.yBob;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(gp.tilt);
      ctx.scale(gp.sx, gp.sy);
      ctx.globalAlpha = gp.phaseAlpha;
      this.ghost2D(ctx, 0, 0, radius, look.ghosts[gr.id], t, i, gr.id, gp.blink, gp.lookY);
      ctx.restore();
    });

    // Portal Shockwave Rings & Sparks rendered crisp on top
    for (const r of this.rings) {
      const px = r.side === 'left' ? PORTAL_L : PORTAL_R;
      const py = r.lane === 'top' ? TOP_Y : BOT_Y;
      const p = r.age / r.life;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = (1 - p) * 0.88;
      ctx.lineWidth = Math.max(1.4, (1 - p) * 3.8);
      ctx.beginPath();
      ctx.ellipse(px, py, 12 + p * 22, 28 + p * 26, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const sp of this.sparks) {
      const px = PORTAL_L + sp.u * TRACK_SPAN;
      const py = (sp.lane === 'top' ? TOP_Y : BOT_Y) + sp.dy;
      const p = sp.age / sp.life;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = sp.color;
      ctx.globalAlpha = Math.max(0, (1 - p) * 0.92);
      if (sp.star) {
        drawStar4(ctx, px, py, sp.size * (1.25 - p * 0.45), t * 5 + sp.dy);
      } else {
        ctx.beginPath();
        ctx.arc(px, py, sp.size * (1 - p * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(141,155,209,0.9)';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('2D LIVE PREVIEW', W - 18, H - 14);
  }

  private drawConduitBeam(ctx: CanvasRenderingContext2D, y: number, color: string, prog: number): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const xPos = PORTAL_R - prog * TRACK_SPAN;
    const grad = ctx.createLinearGradient(xPos - 55, y, xPos + 55, y);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.strokeStyle = grad;
    ctx.globalAlpha = Math.sin(prog * Math.PI) * 0.42;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(Math.max(PORTAL_L, xPos - 55), y);
    ctx.lineTo(Math.min(PORTAL_R, xPos + 55), y);
    ctx.stroke();
    ctx.restore();
  }

  private drawPortalGate(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rxBase: number,
    ryBase: number,
    side: 'left' | 'right',
    flash: number,
    t: number,
  ): void {
    const isLeft = side === 'left';
    const pulse = 1 + 0.06 * Math.sin(t * 7 + (isLeft ? 0 : 2.1)) + flash * 0.16;
    const rx = rxBase * pulse;
    const ry = ryBase * (1 + flash * 0.08);
    const outerCol = isLeft ? '#3af0ff' : '#ff9c38';
    const midCol = isLeft ? '#2f6bff' : '#ff3ef2';
    const coreCol = isLeft ? '#d6fbff' : '#fff0cf';

    ctx.save();
    ctx.translate(cx, cy);

    // Outer ambient bloom
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const aura = ctx.createRadialGradient(0, 0, rx * 0.25, 0, 0, ry * 1.25);
    aura.addColorStop(0, isLeft ? `rgba(58,240,255,${0.36 + flash * 0.45})` : `rgba(255,156,56,${0.36 + flash * 0.45})`);
    aura.addColorStop(0.55, isLeft ? 'rgba(47,107,255,0.18)' : 'rgba(255,62,242,0.18)');
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 2.1, ry * 1.25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Deep dimensional void core
    const voidGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, Math.max(rx, ry));
    voidGrad.addColorStop(0, '#020618');
    voidGrad.addColorStop(0.65, isLeft ? '#071c4a' : '#2a0936');
    voidGrad.addColorStop(1, midCol);
    ctx.fillStyle = voidGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Spinning inner vortex arcs
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const spin = t * (isLeft ? 5.2 : -5.2) + flash * 4;
    for (let k = 0; k < 3; k++) {
      const a0 = spin + (k * Math.PI * 2) / 3;
      ctx.strokeStyle = k === 0 ? coreCol : outerCol;
      ctx.globalAlpha = 0.68 + flash * 0.25;
      ctx.lineWidth = Math.max(1.4, rx * 0.16);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 0.72, ry * 0.74, 0, a0, a0 + 1.15);
      ctx.stroke();
    }

    // Crisp neon outer oval portal rim
    ctx.strokeStyle = outerCol;
    ctx.shadowColor = outerCol;
    ctx.shadowBlur = 12 + flash * 12;
    ctx.lineWidth = Math.max(2.2, rx * 0.26);
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Incandescent inner flash gleam when triggered
    if (flash > 0.04) {
      ctx.fillStyle = coreCol;
      ctx.globalAlpha = flash * 0.62;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 0.65, ry * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.restore();
  }

  private ghost2D(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    color: string,
    t: number,
    i: number,
    id: GhostId,
    blink: number,
    lookY: number,
  ): void {
    if (id === 'slinky') {
      const alphaPulse = 0.72 + 0.28 * Math.sin(t * 7);
      ctx.save();
      ctx.strokeStyle = '#e6c2ff';
      ctx.globalAlpha = 0.58 * alphaPulse;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.32, t * 3, t * 3 + Math.PI * 1.25);
      ctx.stroke();
      ctx.restore();
    } else if (id === 'sparky') {
      ctx.save();
      ctx.strokeStyle = '#7eeeff';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      const j = Math.sin(t * 24) * 2.5;
      ctx.beginPath();
      ctx.moveTo(x - r * 0.25, y - r * 0.92);
      ctx.lineTo(x + j, y - r * 1.28);
      ctx.lineTo(x + r * 0.25, y - r * 0.92);
      ctx.stroke();
      ctx.restore();
    } else if (id === 'chasy') {
      ctx.save();
      ctx.strokeStyle = '#ff9cc2';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - r * 0.32, y - r * 0.86);
      ctx.lineTo(x - r * 0.54, y - r * 1.2);
      ctx.moveTo(x + r * 0.32, y - r * 0.86);
      ctx.lineTo(x + r * 0.54, y - r * 1.2);
      ctx.stroke();
      ctx.restore();
    } else if (id === 'linky') {
      ctx.save();
      ctx.strokeStyle = '#a8ff2e';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - r * 0.24, y - r * 0.88);
      ctx.lineTo(x - r * 0.34, y - r * 1.2);
      ctx.moveTo(x + r * 0.24, y - r * 0.88);
      ctx.lineTo(x + r * 0.34, y - r * 1.2);
      ctx.stroke();
      ctx.fillStyle = '#e8ff9e';
      ctx.beginPath();
      ctx.arc(x - r * 0.34, y - r * 1.2, r * 0.1, 0, Math.PI * 2);
      ctx.arc(x + r * 0.34, y - r * 1.2, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (id === 'boom') {
      ctx.save();
      const tipX = x + r * 0.18 + Math.sin(t * 16) * r * 0.06;
      const tipY = y - r * 1.3;
      ctx.strokeStyle = '#d99a5b';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y - r * 0.92);
      ctx.quadraticCurveTo(x + r * 0.05, y - r * 1.16, tipX, tipY);
      ctx.stroke();
      ctx.fillStyle = '#ffae38';
      drawStar4(ctx, tipX, tipY, r * 0.22, t * 6);
      ctx.restore();
    }
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - r, y + r);
    ctx.lineTo(x - r, y);
    ctx.arc(x, y, r, Math.PI, 0);
    ctx.lineTo(x + r, y + r);
    const steps = 12;
    for (let k = 1; k <= steps; k++) {
      const u = k / steps;
      const sx = x + r - u * 2 * r;
      const wave = Math.sin(u * Math.PI * 3 + t * 11 + i);
      ctx.lineTo(sx, y + r - (0.14 + 0.12 * wave) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    const eyeH = Math.max(1.2, 6.8 * (1 - blink * 0.85));
    const pupR = Math.max(0.8, 2.9 * (1 - blink * 0.8));
    ctx.fillStyle = '#fff';
    for (const ex of [-7.5, 7.5]) {
      ctx.beginPath();
      ctx.ellipse(x + ex, y - 3, 5.2, eyeH, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#1a2cff';
    for (const ex of [-7.5, 7.5]) {
      ctx.beginPath();
      ctx.ellipse(x + ex + 2, y - 2 + lookY, pupR, Math.min(eyeH, pupR * 1.15), 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
