import { Look, defaultLook, hueColor, pacColor, trailColor } from '../cosmetics/Look';
import { Effects, TRAIL_LEN } from '../effects/Effects';
import { Ghost } from '../entities/Ghost';
import { DOWN, DX, DY, Direction, LEFT, RIGHT, UP } from '../game/Direction';
import { Game } from '../game/Game';
import {
  CUBE_FACES,
  CUBE_HALF,
  CUBE_SIZE,
  FACE_BASES,
  Vec3,
  cubeDistSq,
  cubeFaceOf,
  cubeScreenDirToFaceDir,
  cubeTileStep,
} from '../maps/CubeNet';
import { DOT_INFECTED, DOT_PELLET, DOT_PELLET_FROZEN, TILE_DOOR, TILE_WALL } from '../maps/Maze';
import { BeaconState, BeaconWisp } from '../modes/ModeRules';
import { rotateVecShortestArc } from './gl/Mat4';
import { drawFreezeTimerIcon } from './FreezeTimerArt';
import { drawGhostEmote } from './GhostEmoteArt';
import { drawPixelExplosion } from './PixelExplosion';
import { drawBeaconFire2D, drawWispIcon } from './WispArt';
import { drawStar4, drawStyledPac } from './drawPacSkin';
import { CHAIN_COLORS } from './palette';

const FRIGHT_BLUE = '#2a3cff';
const FRUIT_COLORS: Record<string, string> = {
  cherry: '#ff3b3b',
  strawberry: '#ff4d6d',
  orange: '#ff9f1c',
  apple: '#ff2e2e',
  melon: '#7be25b',
  galaxian: '#4dd2ff',
  bell: '#ffd84d',
  key: '#4dffd2',
};

export interface Renderer {
  attach(game: Game): void;
  setEffects(fx: Effects): void;
  setLook(look: Look): void;
  setGhostEmotes(enabled: boolean): void;
  resize(w: number, h: number): void;
  render(alpha: number, now: number): void;
  dispose(): void;
  mapCubeInput?(screenDir: Direction, game: Game): Direction;
}

export class CanvasRenderer implements Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private game: Game | null = null;
  private fx: Effects | null = null;
  private tile = 16;
  private dpr = 1;
  private walls: {
    blue: HTMLCanvasElement[];
    darkBlue: HTMLCanvasElement[];
    midBlue: HTMLCanvasElement[];
    lightBlue: HTMLCanvasElement[];
    white: HTMLCanvasElement[];
  } | null = null;
  private look: Look = defaultLook();
  private ghostEmotes = true;
  private pacNow = '#ffe94a';
  private lastW = 560;
  private lastH = 620;
  private lastWallVersion = -1;
  private lastRenderNow = -1;
  private cubeAngle = 0;
  private cubeRollVel = 0;
  private cubePitch = 0.55;
  private cubeYaw2d = 0.35;
  private cubeWalk = 0;
  private cubeLastPx = 0;
  private cubeLastPy = 0;
  private cubeTrackInit = false;
  private cubeFaceTracked = 0;
  private cubeFaceRoll = 0;
  private cubeSmoothRoll = 0;
  private cubeTargetRoll = 0;
  private cubeShiftX = 0;
  private cubeShiftY = 0;
  private readonly cubeTargetR: Vec3 = [1, 0, 0];
  private readonly cubeTargetU: Vec3 = [0, 1, 0];
  private readonly cubeTargetB: Vec3 = [0, 0, 1];
  private curFace = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available in this browser');
    this.ctx = ctx;
  }

  private resetCubeBasis(snap = true): void {
    this.cubeFaceTracked = 0;
    this.cubeTargetRoll = 0;
    if (snap) {
      this.cubeFaceRoll = 0;
      this.cubeSmoothRoll = 0;
      this.cubeRollVel = 0;
      this.cubeShiftX = 0;
      this.cubeShiftY = 0;
    }
    this.cubeTargetR[0] = 1;
    this.cubeTargetR[1] = 0;
    this.cubeTargetR[2] = 0;
    this.cubeTargetU[0] = 0;
    this.cubeTargetU[1] = 1;
    this.cubeTargetU[2] = 0;
    this.cubeTargetB[0] = 0;
    this.cubeTargetB[1] = 0;
    this.cubeTargetB[2] = 1;
  }

  attach(game: Game): void {
    this.game = game;
    this.cubeAngle = 0;
    this.cubePitch = 0.55;
    this.cubeYaw2d = 0.35;
    this.cubeWalk = 0;
    this.cubeTrackInit = false;
    this.curFace = 0;
    this.resetCubeBasis(true);
    this.layout(this.lastW, this.lastH);
  }

  setEffects(fx: Effects): void {
    this.fx = fx;
  }

  setLook(look: Look): void {
    this.look = look;
    if (this.game) this.layout(this.lastW, this.lastH);
  }

  setGhostEmotes(enabled: boolean): void {
    this.ghostEmotes = enabled;
  }

  resize(w: number, h: number): void {
    this.lastW = w;
    this.lastH = h;
    this.layout(w, h);
  }

  mapCubeInput(screenDir: Direction, game: Game): Direction {
    const face = cubeFaceOf(game.player.x);
    const c = Math.cos(this.cubeAngle);
    const s = Math.sin(this.cubeAngle);
    const r = this.cubeTargetR;
    const u = this.cubeTargetU;
    const camRight: Vec3 = [r[0] * c + u[0] * s, r[1] * c + u[1] * s, r[2] * c + u[2] * s];
    const camUp: Vec3 = [u[0] * c - r[0] * s, u[1] * c - r[1] * s, u[2] * c - r[2] * s];
    return cubeScreenDirToFaceDir(screenDir, face, camRight, camUp);
  }

  private mapRgb: [number, number, number] = [47, 107, 255];

  private parseRgb(hex: string): [number, number, number] {
    let h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    if (!Number.isFinite(n)) return [47, 107, 255];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  private mixRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t),
    ];
  }

  private rgbHex(c: [number, number, number]): string {
    return `#${c.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;
  }

  private layout(w: number, h: number): void {
    const isCube = !!this.game?.maze.isCube;
    const cols = isCube ? CUBE_SIZE : (this.game?.maze.width ?? 28);
    const rows = isCube ? CUBE_SIZE : (this.game?.maze.height ?? 31);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (isCube) {
      this.tile = Math.max(8, Math.floor(Math.min(w, h) / (CUBE_SIZE * 1.48)));
      const box = Math.max(cols * this.tile, Math.floor(Math.min(w, h)));
      this.canvas.width = Math.round(box * this.dpr);
      this.canvas.height = Math.round(box * this.dpr);
      this.canvas.style.width = `${box}px`;
      this.canvas.style.height = `${box}px`;
    } else {
      this.tile = Math.max(8, Math.floor(Math.min(w / cols, h / rows)));
      this.canvas.width = Math.round(cols * this.tile * this.dpr);
      this.canvas.height = Math.round(rows * this.tile * this.dpr);
      this.canvas.style.width = `${cols * this.tile}px`;
      this.canvas.style.height = `${rows * this.tile}px`;
    }
    if (this.game) {
      this.rebuildWalls();
    } else {
      this.walls = null;
      this.lastWallVersion = -1;
    }
  }

  private rebuildWalls(): void {
    const g = this.game;
    if (!g) return;
    const baseHex = this.look.maze?.wall ?? g.rules.info.wall;
    this.mapRgb = this.parseRgb(baseHex);
    const darkHex = this.rgbHex(this.mixRgb([4, 8, 28], this.mapRgb, 0.38));
    const lightHex = this.rgbHex(this.mixRgb(this.mapRgb, [255, 255, 255], 0.56));
    this.walls = {
      blue: this.buildWalls(baseHex),
      darkBlue: this.buildWalls(darkHex),
      midBlue: this.buildWalls(baseHex),
      lightBlue: this.buildWalls(lightHex),
      white: this.buildWalls('#ffffff'),
    };
    this.lastWallVersion = g.maze.wallVersion;
  }

  dispose(): void {
    this.walls = null;
    this.game = null;
    this.fx = null;
  }

  private buildWalls(color: string): HTMLCanvasElement[] {
    const maze = this.game!.maze;
    if (!maze.isCube) {
      return [this.buildWallLayer(color, 0, maze.width, maze.height, false)];
    }
    return Array.from({ length: CUBE_FACES }, (_, face) =>
      this.buildWallLayer(color, face * CUBE_SIZE, CUBE_SIZE, CUBE_SIZE, true),
    );
  }

  private buildWallLayer(
    color: string,
    colOffset: number,
    cols: number,
    rows: number,
    isCubeFace: boolean,
  ): HTMLCanvasElement {
    const g = this.game!;
    const maze = g.maze;
    const T = this.tile * this.dpr;
    const layer = document.createElement('canvas');
    layer.width = Math.round(cols * T);
    layer.height = Math.round(rows * T);
    const c = layer.getContext('2d')!;

    const localKind = (col: number, row: number): number =>
      col < 0 || row < 0 || col >= cols || row >= rows
        ? -1
        : maze.tiles[row * maze.width + colOffset + col];

    const neighborKind = (col: number, row: number, dir: Direction): number => {
      const nc = col + DX[dir];
      const nr = row + DY[dir];
      if (nc >= 0 && nr >= 0 && nc < cols && nr < rows) {
        return maze.tiles[nr * maze.width + colOffset + nc];
      }
      if (!isCubeFace) return -1;
      const step = cubeTileStep(colOffset + col, row, dir);
      return maze.tiles[step.row * maze.width + step.col];
    };

    // Subtle floor micro-grid tinted to active map color
    c.strokeStyle = `rgba(${this.mapRgb[0]}, ${this.mapRgb[1]}, ${this.mapRgb[2]}, 0.075)`;
    c.lineWidth = Math.max(0.5, T * 0.04);
    c.beginPath();
    for (let col = 1; col < cols; col++) {
      c.moveTo(col * T, 0);
      c.lineTo(col * T, rows * T);
    }
    for (let row = 1; row < rows; row++) {
      c.moveTo(0, row * T);
      c.lineTo(cols * T, row * T);
    }
    c.stroke();

    // Wall interior fill
    c.fillStyle = '#05092d';
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        if (localKind(col, r) === TILE_WALL) c.fillRect(col * T, r * T, T + 0.5, T + 0.5);
      }
    }

    // Glowing wall outlines
    c.beginPath();
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        if (localKind(col, r) !== TILE_WALL) continue;
        const x = col * T;
        const y = r * T;
        if (neighborKind(col, r, UP) !== TILE_WALL) {
          c.moveTo(x, y);
          c.lineTo(x + T, y);
        }
        if (neighborKind(col, r, DOWN) !== TILE_WALL) {
          c.moveTo(x, y + T);
          c.lineTo(x + T, y + T);
        }
        if (neighborKind(col, r, LEFT) !== TILE_WALL) {
          c.moveTo(x, y);
          c.lineTo(x, y + T);
        }
        if (neighborKind(col, r, RIGHT) !== TILE_WALL) {
          c.moveTo(x + T, y);
          c.lineTo(x + T, y + T);
        }
      }
    }
    c.lineWidth = Math.max(1.5, T * 0.13);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.strokeStyle = color;
    c.shadowColor = color;
    c.shadowBlur = T * 0.6;
    c.stroke();
    c.stroke();

    // Ghost house energy door
    c.shadowBlur = T * 0.45;
    c.shadowColor = '#ff9bf2';
    c.fillStyle = '#ff9bf2';
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        if (localKind(col, r) === TILE_DOOR) {
          c.fillRect(col * T, r * T + T * 0.36, T, T * 0.28);
        }
      }
    }
    return layer;
  }

  private onFace(wx: number, isCube: boolean): boolean {
    return !isCube || cubeFaceOf(wx) === this.curFace;
  }

  private localX(wx: number, isCube: boolean): number {
    return isCube ? wx - this.curFace * CUBE_SIZE : wx;
  }

  render(alpha: number, now: number): void {
    const game = this.game;
    if (!game) return;
    if (!this.walls || this.lastWallVersion !== game.maze.wallVersion) {
      this.rebuildWalls();
    }
    const walls = this.walls;
    if (!walls) return;
    const ctx = this.ctx;
    const fx = this.fx;
    const T = this.tile;
    const dpr = this.dpr;
    const W = this.canvas.width;
    const H = this.canvas.height;
    this.pacNow = pacColor(this.look, now);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#020412';
    ctx.fillRect(0, 0, W, H);

    const darkRgb = this.mixRgb([4, 8, 28], this.mapRgb, 0.38);
    const midRgb = this.mapRgb;
    const lightRgb = this.mixRgb(this.mapRgb, [255, 255, 255], 0.56);
    const frightShimmerRgb = (phaseOffset = 0): [number, number, number] => {
      const w = 0.5 + 0.5 * Math.sin(now * 6.0 + phaseOffset);
      const s = Math.max(0, Math.min(1, (w - 0.5) * 2.4 + 0.5));
      if (s < 0.5) return this.mixRgb(darkRgb, midRgb, s * 2);
      return this.mixRgb(midRgb, lightRgb, (s - 0.5) * 2);
    };

    {
      const [r, gCol, b] = game.frightActive ? frightShimmerRgb(0.4) : midRgb;

      const phase = fx?.reduced ? 0.55 : (now * 0.16) % 1;
      const cx = (-0.3 + phase * 1.6) * W;
      const half = W * (game.frightActive ? 0.15 : 0.22);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const sweep = ctx.createLinearGradient(cx - half, 0, cx + half, H * 0.45);
      sweep.addColorStop(0, `rgba(${r}, ${gCol}, ${b}, 0)`);
      sweep.addColorStop(0.35, `rgba(${r}, ${gCol}, ${b}, ${game.frightActive ? 0.06 : 0.08})`);
      sweep.addColorStop(0.5, `rgba(${r}, ${gCol}, ${b}, ${game.frightActive ? 0.14 : 0.18})`);
      sweep.addColorStop(0.65, `rgba(${r}, ${gCol}, ${b}, ${game.frightActive ? 0.06 : 0.08})`);
      sweep.addColorStop(1, `rgba(${r}, ${gCol}, ${b}, 0)`);
      ctx.fillStyle = sweep;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    const dt = this.lastRenderNow < 0 ? 1 / 60 : Math.min(0.1, Math.max(0, now - this.lastRenderNow));
    this.lastRenderNow = now;
    const isCube = game.maze.isCube;
    const cam = fx ? fx.camera() : { ox: 0, oy: 0, scale: 1 };
    let boardScale = cam.scale;
    let boardRot = 0;
    let shiftX = cam.ox * T * dpr;
    let shiftY = cam.oy * T * dpr;

    if (isCube) {
      const p = game.player;
      const [pxSub, pySub] = this.pos(p, alpha, game.maze.width, true);
      const nextFace = cubeFaceOf(p.x);
      if (nextFace !== this.cubeFaceTracked) {
        if (nextFace === 0 && Math.abs(p.x - p.prevX) > 4) {
          this.resetCubeBasis(false);
        } else {
          const nFrom = FACE_BASES[this.cubeFaceTracked].n;
          const nTo = FACE_BASES[nextFace].n;
          rotateVecShortestArc(this.cubeTargetR[0], this.cubeTargetR[1], this.cubeTargetR[2], nFrom, nTo, this.cubeTargetR);
          rotateVecShortestArc(this.cubeTargetU[0], this.cubeTargetU[1], this.cubeTargetU[2], nFrom, nTo, this.cubeTargetU);
          this.cubeTargetB[0] = nTo[0];
          this.cubeTargetB[1] = nTo[1];
          this.cubeTargetB[2] = nTo[2];

          const R = this.cubeTargetR;
          const U = this.cubeTargetU;
          const B = this.cubeTargetB;
          const rx = U[1] * B[2] - U[2] * B[1];
          const ry = U[2] * B[0] - U[0] * B[2];
          const rz = U[0] * B[1] - U[1] * B[0];
          const rl = Math.hypot(rx, ry, rz) || 1;
          R[0] = rx / rl;
          R[1] = ry / rl;
          R[2] = rz / rl;
          U[0] = B[1] * R[2] - B[2] * R[1];
          U[1] = B[2] * R[0] - B[0] * R[2];
          U[2] = B[0] * R[1] - B[1] * R[0];

          const fb = FACE_BASES[nextFace];
          const dotU = R[0] * fb.u[0] + R[1] * fb.u[1] + R[2] * fb.u[2];
          const dotNegV = -(R[0] * fb.v[0] + R[1] * fb.v[1] + R[2] * fb.v[2]);
          this.cubeTargetRoll = Math.atan2(dotNegV, dotU);
          this.cubeFaceTracked = nextFace;
        }
      }
      this.curFace = this.cubeFaceTracked;

      const wrapAngle = (a: number): number => {
        while (a > Math.PI) a -= Math.PI * 2;
        while (a < -Math.PI) a += Math.PI * 2;
        return a;
      };
      this.cubeSmoothRoll += wrapAngle(this.cubeTargetRoll - this.cubeSmoothRoll) * (1 - Math.exp(-5.4 * dt));
      this.cubeFaceRoll += wrapAngle(this.cubeSmoothRoll - this.cubeFaceRoll) * (1 - Math.exp(-6.8 * dt));

      if (!this.cubeTrackInit) {
        this.cubeLastPx = pxSub;
        this.cubeLastPy = pySub;
        this.cubeTrackInit = true;
      } else {
        const dSq = cubeDistSq(this.cubeLastPx, this.cubeLastPy, pxSub, pySub);
        if (dSq < 16) {
          this.cubeWalk += Math.sqrt(dSq);
        }
        this.cubeLastPx = pxSub;
        this.cubeLastPy = pySub;
      }
      const mul = fx?.reduced ? 0.2 : 1;
      const spd = game.phase === 'playing' ? 1 : 0.4;
      const targetRollVel = (0.22 + 0.08 * Math.sin(now * 0.26)) * mul * spd;
      this.cubeRollVel += (targetRollVel - this.cubeRollVel) * (1 - Math.exp(-3.0 * dt));
      this.cubeAngle += this.cubeRollVel * dt;
      this.cubeYaw2d += (0.24 * Math.cos(now * 0.24) + 0.09 * Math.sin(now * 0.41)) * mul * spd * dt;
      const targetPitch = 0.52 + 0.16 * Math.sin(now * 0.34 + this.cubeWalk * 0.07) * mul;
      this.cubePitch += (targetPitch - this.cubePitch) * (1 - Math.exp(-3.6 * dt));
      boardRot = this.cubeFaceRoll + this.cubeAngle;
      boardScale = cam.scale * 0.94;
      const lx = this.localX(pxSub, true);
      const goalShiftX = (Math.sin(this.cubeWalk * 0.34) * 0.65 - (lx - CUBE_HALF) * 0.14) * T * dpr * mul;
      const goalShiftY = (Math.cos(this.cubeWalk * 0.28) * 0.6 - (pySub - CUBE_HALF) * 0.14) * T * dpr * mul;
      const sk = 1 - Math.exp(-3.4 * dt);
      this.cubeShiftX += (goalShiftX - this.cubeShiftX) * sk;
      this.cubeShiftY += (goalShiftY - this.cubeShiftY) * sk;
      shiftX += this.cubeShiftX;
      shiftY += this.cubeShiftY;
      this.drawCubeCage2D(W, H, now, fx?.reduced ?? false);
    } else {
      this.curFace = 0;
    }

    const faceIdx = isCube ? this.curFace : 0;
    const faceLayer = walls.blue[faceIdx];
    const layerW = faceLayer.width;
    const layerH = faceLayer.height;
    const colsView = isCube ? CUBE_SIZE : game.maze.width;
    const rowsView = isCube ? CUBE_SIZE : game.maze.height;

    const applyBoardTransform = (unitScale: number) => {
      const localW = layerW / (dpr / unitScale);
      const localH = layerH / (dpr / unitScale);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.translate(W / 2 + shiftX, H / 2 + shiftY);
      ctx.rotate(boardRot);
      ctx.scale(boardScale * unitScale, boardScale * unitScale);
      ctx.translate(-localW / 2, -localH / 2);
    };

    applyBoardTransform(1);
    if (game.phase === 'levelClear' && Math.floor(game.phaseProgress * 8) % 2 === 1) {
      ctx.drawImage(walls.white[faceIdx], 0, 0);
    } else if (game.frightActive) {
      ctx.drawImage(walls.darkBlue[faceIdx], 0, 0);
      const bands = 14;
      const bandH = layerH / bands;
      for (let i = 0; i < bands; i++) {
        const y0 = Math.floor(i * bandH);
        const y1 = i === bands - 1 ? layerH : Math.floor((i + 1) * bandH);
        const sh = y1 - y0;
        if (sh <= 0) continue;
        const w = 0.5 + 0.5 * Math.sin(now * 6.0 + i * 0.72);
        const s = Math.max(0, Math.min(1, (w - 0.5) * 2.4 + 0.5));
        if (s > 0.02) {
          ctx.globalAlpha = Math.min(1, s * 2);
          ctx.drawImage(walls.midBlue[faceIdx], 0, y0, layerW, sh, 0, y0, layerW, sh);
        }
        if (s > 0.5) {
          ctx.globalAlpha = (s - 0.5) * 2;
          ctx.drawImage(walls.lightBlue[faceIdx], 0, y0, layerW, sh, 0, y0, layerW, sh);
        }
      }
      ctx.globalAlpha = 1;
    } else {
      ctx.drawImage(faceLayer, 0, 0);
    }

    applyBoardTransform(dpr);

    // Permanent top-to-bottom scanline light sweep in active mode/map color
    if (!fx?.reduced) {
      const scanPhase =
        game.phase === 'ready'
          ? game.phaseProgress * 1.18 - 0.09
          : ((now * 0.45) % 1.24) - 0.12;
      const sweepY = scanPhase * rowsView * T;
      const [sr, sg, sb] = game.frightActive
        ? frightShimmerRgb(1.2)
        : this.mixRgb(midRgb, [255, 255, 255], 0.35);
      const [er, eg, eb] = lightRgb;
      const bandLen = game.frightActive ? T * 2.6 : T * 3.6;
      const g = ctx.createLinearGradient(0, sweepY - bandLen, 0, sweepY + T * 0.45);
      g.addColorStop(0, `rgba(${sr}, ${sg}, ${sb}, 0)`);
      g.addColorStop(0.82, `rgba(${sr}, ${sg}, ${sb}, ${game.frightActive ? 0.12 : 0.14})`);
      g.addColorStop(1, game.frightActive ? `rgba(${er}, ${eg}, ${eb}, 0.22)` : 'rgba(255, 255, 255, 0.28)');
      ctx.fillStyle = g;
      ctx.fillRect(0, Math.max(0, sweepY - bandLen), colsView * T, bandLen + T * 0.45);
    }

    // Frightened electric wash synced to steep mode/map shimmer
    if (game.frightActive) {
      const [fr, fg, fb] = frightShimmerRgb(0.8);
      ctx.fillStyle = `rgba(${fr}, ${fg}, ${fb}, ${0.03 + 0.02 * (0.5 + 0.5 * Math.sin(now * 6.0))})`;
      ctx.fillRect(0, 0, colsView * T, rowsView * T);
    }

    // Tunnel energy portals
    this.drawTunnelPortals(game, T, now);

    // Dynamic ambient floor glow under Pac-Man
    if (game.phase !== 'dying' && game.phase !== 'gameOver') {
      const [pxRaw, py] = this.pos(game.player, alpha, game.maze.width, isCube);
      const px = this.localX(pxRaw, isCube);
      const v = this.look.pac.variant;
      const rad = T * (game.frightActive ? 3.2 : v === 'standard' ? 2.2 : 2.8);
      const glow = ctx.createRadialGradient(px * T, py * T, 0, px * T, py * T, rad);
      const pacAuraRgba =
        v === 'devil'
          ? 'rgba(255, 58, 32, 0.2)'
          : v === 'angel'
            ? 'rgba(255, 244, 184, 0.2)'
            : v === 'bomb'
              ? 'rgba(255, 116, 28, 0.22)'
              : 'rgba(255, 233, 74, 0.12)';
      glow.addColorStop(
        0,
        game.frightActive ? `rgba(${lightRgb[0]}, ${lightRgb[1]}, ${lightRgb[2]}, 0.16)` : pacAuraRgba,
      );
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(px * T - rad, py * T - rad, rad * 2, rad * 2);
    }

    this.drawDots(game, now);
    this.drawLinkyLines(game, T, now);
    const beacon = game.rules.beaconState();
    if (beacon) {
      this.drawBeaconPillar(game, beacon, T, now);
      this.drawBeaconWisps(beacon.wisps, T, now);
    }
    if (fx) this.drawTrail(fx, T, now);
    this.drawFruit(game, now);

    if (game.phase !== 'levelClear' && game.phase !== 'dying') {
      for (const g of game.ghosts) {
        if (!g.present) continue;
        if (g.id === 'slinky' && (g.slinkyState === 'vanishing' || g.slinkyState === 'hidden') && g.slinkyTarget) {
          if (this.onFace(g.slinkyTarget.col + 0.5, isCube)) {
            this.drawSlinkyPortal(
              this.localX(g.slinkyTarget.col + 0.5, isCube),
              g.slinkyTarget.row + 0.5,
              this.look.ghosts.slinky,
              T,
              now,
            );
          }
        }
      }
      for (const g of game.ghosts) {
        if (!g.present || (game.phase === 'ghostEaten' && g === game.eatenGhost)) continue;
        this.drawGhost(g, alpha, now);
      }
    }

    if (game.phase === 'dying') this.drawDeath(game);
    else if (game.phase !== 'ghostEaten' && game.phase !== 'gameOver') {
      this.drawPac(game, alpha, now);
      if (game.pacLinkyMeter > 0.01) {
        this.drawLinkyDangerBar(game, alpha, T, now);
      }
      if (beacon && beacon.carried.length > 0 && game.phase !== 'levelClear') {
        const [px, py] = this.pos(game.player, alpha, game.maze.width, isCube);
        this.drawCarriedWisps(this.localX(px, isCube), py, beacon.carried, T, now);
      }
    }

    if (fx) {
      this.drawRings(fx, T);
      const faceOffset = isCube ? this.curFace * CUBE_SIZE : 0;
      const minX = isCube ? faceOffset : -Infinity;
      const maxX = isCube ? faceOffset + CUBE_SIZE : Infinity;
      fx.particles.draw(ctx, T, faceOffset, minX, maxX);
      this.drawPixelExplosions(fx, T);
    }

    if (this.ghostEmotes && game.phase !== 'levelClear' && game.phase !== 'dying') {
      this.drawGhostEmotes(game, alpha, T, now);
    }

    // Beacon mode: smoothly dim outer maze corridors as the central pillar flame fades
    if (beacon && game.phase !== 'levelClear') {
      const fl = Math.max(0, Math.min(1, beacon.flame / 100));
      const darkness = (1 - fl) * 0.68;
      if (darkness > 0.02) {
        const pil = game.map.pillar;
        const cx = (pil ? pil.x : colsView / 2) * T;
        const cy = (pil ? pil.y : rowsView / 2) * T;
        const litInner = T * (1.8 + 4.5 * fl);
        const litOuter = T * (7 + 14 * fl);
        const dim = ctx.createRadialGradient(cx, cy, litInner, cx, cy, litOuter);
        dim.addColorStop(0, `rgba(2, 4, 16, ${(darkness * 0.12).toFixed(3)})`);
        dim.addColorStop(0.5, `rgba(2, 4, 16, ${(darkness * 0.58).toFixed(3)})`);
        dim.addColorStop(1, `rgba(2, 4, 16, ${darkness.toFixed(3)})`);
        ctx.fillStyle = dim;
        ctx.fillRect(-T * 3, -T * 3, (colsView + 6) * T, (rowsView + 6) * T);
      }
    }

    this.drawPopups(game);
    if (fx) this.drawTexts(fx, T);

    // Nightmare mode: only a small circle around Pac-Man is visible
    if (game.rules.id === 'nightmare' && game.phase !== 'levelClear') {
      const [px, py] = this.pos(game.player, alpha, game.maze.width, isCube);
      const cx = this.localX(px, isCube) * T;
      const cy = py * T;
      const outerR = (game.phase === 'dying' ? 3.8 : 4.8) * T;
      const innerR = (game.phase === 'dying' ? 1.8 : 2.3) * T;
      const mask = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
      mask.addColorStop(0, 'rgba(2, 4, 18, 0)');
      mask.addColorStop(0.58, 'rgba(2, 4, 18, 0.72)');
      mask.addColorStop(1, 'rgba(2, 4, 18, 1)');
      ctx.fillStyle = mask;
      ctx.fillRect(-T * 3, -T * 3, (colsView + 6) * T, (rowsView + 6) * T);
    }

    const lblX = isCube ? CUBE_HALF : game.map.fruitSpawn.x;
    const lblY = game.map.fruitSpawn.y;
    if (game.phase === 'ready') {
      const label = game.phaseProgress > 0.78 ? 'GO!' : game.rules.readyText(game);
      const col = game.phaseProgress > 0.78 ? '#7dff6b' : '#ffe94a';
      this.drawLabel(label, col, lblX, lblY, T, now);
    }
    if (game.phase === 'gameOver') {
      this.drawLabel(game.rules.endLabel(game), '#ff3b3b', lblX, lblY, T, now);
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (fx && fx.flash > 0) {
      ctx.globalAlpha = fx.flash;
      ctx.fillStyle = fx.flashColor;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    if (fx && fx.dangerTint > 0 && !fx.reduced) {
      const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.75);
      g.addColorStop(0, 'rgba(255,0,0,0)');
      g.addColorStop(1, `rgba(255,20,20,${0.38 * fx.dangerTint})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    if (beacon && game.phase !== 'levelClear') {
      const fl = Math.max(0, Math.min(1, beacon.flame / 100));
      const vigAlpha = (1 - fl) * 0.62;
      if (vigAlpha > 0.02) {
        const vg = ctx.createRadialGradient(W / 2, H / 2, H * (0.34 * fl + 0.12), W / 2, H / 2, H * 0.74);
        vg.addColorStop(0, 'rgba(2, 4, 16, 0)');
        vg.addColorStop(1, `rgba(2, 4, 16, ${vigAlpha.toFixed(3)})`);
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, W, H);
      }
    }
  }

  private drawTunnelPortals(game: Game, T: number, now: number): void {
    const ctx = this.ctx;
    const maze = game.maze;
    if (maze.isCube) return;
    for (let r = 0; r < maze.height; r++) {
      if (!maze.isTunnelRow(r)) continue;
      const cy = (r + 0.5) * T;
      const pulse = 0.5 + 0.5 * Math.sin(now * 5);
      for (const x of [0.12 * T, (maze.width - 0.12) * T]) {
        const g = ctx.createRadialGradient(x, cy, 0, x, cy, T * 0.9);
        g.addColorStop(0, `rgba(55, 230, 255, ${0.28 + 0.18 * pulse})`);
        g.addColorStop(1, 'rgba(55, 230, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, cy, T * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private pos(
    m: { x: number; y: number; prevX: number; prevY: number },
    alpha: number,
    width: number,
    isCube = false,
  ): [number, number] {
    if (isCube) {
      if (cubeFaceOf(m.x) !== cubeFaceOf(m.prevX)) return [m.x, m.y];
      return [m.prevX + (m.x - m.prevX) * alpha, m.prevY + (m.y - m.prevY) * alpha];
    }
    if (Math.abs(m.x - m.prevX) > width / 2) return [m.x, m.y];
    return [m.prevX + (m.x - m.prevX) * alpha, m.prevY + (m.y - m.prevY) * alpha];
  }

  private drawDots(game: Game, now: number): void {
    const ctx = this.ctx;
    const T = this.tile;
    const maze = game.maze;
    const isCube = maze.isCube;
    const cStart = isCube ? this.curFace * CUBE_SIZE : 0;
    const cEnd = isCube ? cStart + CUBE_SIZE : maze.width;
    ctx.save();
    ctx.fillStyle = '#ffd9a8';
    ctx.beginPath();
    for (let r = 0; r < maze.height; r++) {
      for (let c = cStart; c < cEnd; c++) {
        if (maze.dotAt(c, r) === 1) {
          const lx = c - cStart;
          ctx.moveTo((lx + 0.5) * T + T * 0.11, (r + 0.5) * T);
          ctx.arc((lx + 0.5) * T, (r + 0.5) * T, T * 0.11, 0, Math.PI * 2);
        }
      }
    }
    ctx.fill();

    if (maze.infected > 0) {
      const throb = 1 + 0.25 * Math.sin(now * 9);
      ctx.fillStyle = '#6dff3b';
      ctx.shadowColor = '#3dff2a';
      ctx.shadowBlur = T * 0.55;
      ctx.beginPath();
      for (let r = 0; r < maze.height; r++) {
        for (let c = cStart; c < cEnd; c++) {
          if (maze.dotAt(c, r) === DOT_INFECTED) {
            const lx = c - cStart;
            const rad = T * 0.16 * throb;
            ctx.moveTo((lx + 0.5) * T + rad, (r + 0.5) * T);
            ctx.arc((lx + 0.5) * T, (r + 0.5) * T, rad, 0, Math.PI * 2);
          }
        }
      }
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    const pulse = 0.8 + 0.22 * Math.sin(now * 7.5);
    ctx.shadowColor = '#fff2c8';
    ctx.shadowBlur = T * 0.9;
    ctx.fillStyle = '#fff2c8';
    for (let r = 0; r < maze.height; r++) {
      for (let c = cStart; c < cEnd; c++) {
        if (maze.dotAt(c, r) === DOT_PELLET) {
          const lx = c - cStart;
          ctx.beginPath();
          ctx.arc((lx + 0.5) * T, (r + 0.5) * T, T * 0.31 * pulse, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    if (maze.frozenPellets.length > 0) {
      for (const fp of maze.frozenPellets) {
        if (!this.onFace(fp.col + 0.5, isCube)) continue;
        const cx = (this.localX(fp.col + 0.5, isCube)) * T;
        const cy = (fp.row + 0.5) * T;
        const prog = maze.frozenProgress(fp.col, fp.row);
        const cr = T * 0.27;

        ctx.shadowColor = '#5ce4ff';
        ctx.shadowBlur = T * 0.85;
        ctx.fillStyle = '#4ad8ff';
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + now * 0.6;
          const px = cx + Math.cos(a) * cr;
          const py = cy + Math.sin(a) * cr;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;

        drawFreezeTimerIcon(ctx, cx, cy, T * 0.48, prog, now);
      }
    }
    ctx.restore();
  }

  private drawSlinkyPortal(x: number, y: number, color: string, T: number, now: number): void {
    const ctx = this.ctx;
    const cx = x * T;
    const cy = y * T;
    const pulse = 0.5 + 0.5 * Math.sin(now * 16);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, T * 0.95);
    g.addColorStop(0, `${color}88`);
    g.addColorStop(0.55, `${color}33`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, T * 0.95, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#e6c2ff';
    ctx.lineWidth = Math.max(1.5, T * 0.09);
    ctx.beginPath();
    ctx.arc(cx, cy, T * (0.45 + 0.16 * pulse), now * 5, now * 5 + Math.PI * 1.3);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, T * (0.68 - 0.12 * pulse), -now * 6, -now * 6 + Math.PI * 1.1);
    ctx.stroke();
    ctx.restore();
  }

  private drawTrail(fx: Effects, T: number, now: number): void {
    const kind = this.look.trail.kind;
    if (kind === 'none') return;
    const isCube = !!this.game?.maze.isCube;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    if (kind === 'rainbow') {
      const nodes = fx.orderedTrail();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        if (isCube && (!this.onFace(a.x, true) || !this.onFace(b.x, true))) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 4 || dist < 1e-4) continue;
        const fade = Math.max(0, 1 - a.t);
        const ax = this.localX(a.x, isCube) * T;
        const ay = a.y * T;
        const bx = this.localX(b.x, isCube) * T;
        const by = b.y * T;
        const nx = -dy / dist;
        const ny = dx / dist;
        const baseHue = now * 200 - i * 16;

        ctx.strokeStyle = hueColor(baseHue);
        ctx.globalAlpha = fade * 0.24;
        ctx.lineWidth = Math.max(1.5, T * 0.78 * (1 - a.t * 0.5));
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        const strandOffsets = [-0.19, 0, 0.19];
        const strandHueShifts = [-42, 0, 42];
        for (let s = 0; s < 3; s++) {
          const off = strandOffsets[s] * T * (1 - a.t * 0.45);
          ctx.strokeStyle = hueColor(baseHue + strandHueShifts[s], 0.62);
          ctx.globalAlpha = fade * (s === 1 ? 0.65 : 0.5);
          ctx.lineWidth = Math.max(1, T * (s === 1 ? 0.24 : 0.16) * (1 - a.t * 0.5));
          ctx.beginPath();
          ctx.moveTo(ax + nx * off, ay + ny * off);
          ctx.lineTo(bx + nx * off, by + ny * off);
          ctx.stroke();
        }

        if (fade > 0.35) {
          ctx.strokeStyle = '#ffffff';
          ctx.globalAlpha = (fade - 0.35) * 0.55;
          ctx.lineWidth = Math.max(0.8, T * 0.09 * (1 - a.t * 0.5));
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }
      }
      ctx.restore();
      return;
    }

    if (kind === 'stars') {
      const nodes = fx.orderedTrail();
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (!this.onFace(n.x, isCube)) continue;
        const fade = Math.max(0, 1 - n.t);
        const x = this.localX(n.x, isCube) * T;
        const y = n.y * T;
        const twinkle = 0.6 + 0.4 * Math.sin(now * 14 + i * 2.3);
        const rot = now * 2.1 * (i % 2 === 0 ? 1 : -1) + i * 0.9;
        const starR = T * 0.42 * (1 - n.t * 0.45) * twinkle;

        const mistR = starR * 1.45;
        const grad = ctx.createRadialGradient(x, y, 0, x, y, mistR);
        grad.addColorStop(0, `rgba(255, 244, 184, ${0.32 * fade})`);
        grad.addColorStop(0.55, `rgba(155, 232, 255, ${0.12 * fade})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(x, y, mistR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = i % 3 === 0 ? '#9be8ff' : '#fff3ad';
        ctx.globalAlpha = fade * 0.9;
        drawStar4(ctx, x, y, starR, rot);

        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = fade * 0.78 * twinkle;
        drawStar4(ctx, x, y, starR * 0.56, rot + Math.PI / 4);

        const orbitAngle = now * 3.4 + i * 2.1;
        const orbitDist = T * (0.26 + 0.14 * Math.sin(i * 5.7)) * (1 - n.t * 0.2);
        const ox = x + Math.cos(orbitAngle) * orbitDist;
        const oy = y + Math.sin(orbitAngle) * orbitDist;
        const microR = starR * 0.44 * (0.55 + 0.45 * Math.cos(now * 16 + i * 3.1));
        ctx.fillStyle = i % 2 === 0 ? '#ffd6ff' : '#fff9d6';
        ctx.globalAlpha = fade * 0.85;
        drawStar4(ctx, ox, oy, microR, -rot * 1.4);
      }
      ctx.restore();
      return;
    }

    if (kind === 'hellfire') {
      const nodes = fx.orderedTrail();
      ctx.lineCap = 'round';
      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        if (isCube && (!this.onFace(a.x, true) || !this.onFace(b.x, true))) continue;
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        if (dist > 4 || dist < 1e-4) continue;
        const fade = Math.max(0, 1 - a.t);
        const flicker = 0.82 + 0.28 * Math.sin(now * 20 + i * 1.7);
        const ax = this.localX(a.x, isCube) * T;
        const ay = a.y * T;
        const bx = this.localX(b.x, isCube) * T;
        const by = b.y * T;

        ctx.strokeStyle = '#ff2233';
        ctx.globalAlpha = fade * 0.44;
        ctx.lineWidth = Math.max(1.5, T * 0.74 * (1 - a.t * 0.52) * flicker);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        ctx.strokeStyle = '#ff7b24';
        ctx.globalAlpha = fade * 0.62;
        ctx.lineWidth = Math.max(1, T * 0.4 * (1 - a.t * 0.55));
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        if (fade > 0.35) {
          ctx.strokeStyle = '#ffe270';
          ctx.globalAlpha = (fade - 0.35) * 0.72;
          ctx.lineWidth = Math.max(0.8, T * 0.14 * (1 - a.t * 0.5));
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }
      }
      ctx.restore();
      return;
    }

    if (kind === 'angelic') {
      const nodes = fx.orderedTrail();
      ctx.lineCap = 'round';
      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        if (isCube && (!this.onFace(a.x, true) || !this.onFace(b.x, true))) continue;
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        if (dist > 4 || dist < 1e-4) continue;
        const fade = Math.max(0, 1 - a.t);
        const ax = this.localX(a.x, isCube) * T;
        const ay = a.y * T;
        const bx = this.localX(b.x, isCube) * T;
        const by = b.y * T;

        ctx.strokeStyle = '#9be8ff';
        ctx.globalAlpha = fade * 0.28;
        ctx.lineWidth = Math.max(1.5, T * 0.68 * (1 - a.t * 0.5));
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        ctx.strokeStyle = '#fff6cc';
        ctx.globalAlpha = fade * 0.65;
        ctx.lineWidth = Math.max(1, T * 0.3 * (1 - a.t * 0.45));
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        if (i % 2 === 0 && fade > 0.15) {
          const drift = Math.sin(now * 5 + i * 1.9) * T * 0.22;
          ctx.fillStyle = i % 4 === 0 ? '#ffe96b' : '#ffffff';
          ctx.globalAlpha = fade * 0.75;
          drawStar4(ctx, ax + drift * 0.4, ay + drift, T * 0.2 * (1 - a.t * 0.4), now * 2 + i);
        }
      }
      ctx.restore();
      return;
    }

    if (kind === 'beacon' || kind === 'azure') {
      const isAzure = kind === 'azure';
      const raw = fx.orderedTrail();
      if (raw.length === 0) {
        ctx.restore();
        return;
      }
      const nodes = raw
        .filter((n) => this.onFace(n.x, isCube))
        .map((n) => ({ x: this.localX(n.x, isCube), y: n.y, t: n.t }));
      if (nodes.length === 0) {
        ctx.restore();
        return;
      }
      const g = this.game;
      if (g && g.phase === 'playing') {
        const [pxRaw, py] = this.pos(g.player, 1, g.maze.width, isCube);
        const px = this.localX(pxRaw, isCube);
        const bx = px - DX[g.player.dir] * 0.45;
        const by = py - DY[g.player.dir] * 0.45;
        const d0 = Math.hypot(bx - nodes[0].x, by - nodes[0].y);
        if (d0 > 0.04 && d0 < 1.8) {
          nodes.unshift({ x: bx, y: by, t: 0 });
        }
      }

      const segments: { x: number; y: number; t: number }[][] = [];
      let cur: { x: number; y: number; t: number }[] = [nodes[0]];
      for (let i = 1; i < nodes.length; i++) {
        const prev = nodes[i - 1];
        const next = nodes[i];
        if (Math.hypot(next.x - prev.x, next.y - prev.y) > 2.8) {
          if (cur.length >= 2) segments.push(cur);
          cur = [next];
        } else {
          cur.push(next);
        }
      }
      if (cur.length >= 2) segments.push(cur);

      const drawFlameLayer = (
        pts: { x: number; y: number; t: number }[],
        maxHalfW: number,
        lenCap: number,
        serration: number,
        swayAmp: number,
        phaseShift: number,
        fillHead: string,
        fillTail: string,
        alpha: number,
      ) => {
        const n = pts.length;
        if (n < 2) return;
        const left: [number, number][] = [];
        const right: [number, number][] = [];
        let tip: [number, number] | null = null;
        let headPt: [number, number] | null = null;

        for (let i = 0; i < n; i++) {
          const p = pts[i];
          const s = Math.min(1, Math.max(p.t, i / Math.max(1, n - 1)) / lenCap);
          const a = pts[Math.max(0, i - 1)];
          const b = pts[Math.min(n - 1, i + 1)];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len;
          const ny = dx / len;

          const sway =
            Math.sin(now * 16 - i * 0.85 + phaseShift) * swayAmp * T * Math.pow(s, 0.85) * (1 - s * 0.15);
          const cx = p.x * T + nx * sway;
          const cy = p.y * T + ny * sway;
          if (i === 0) headPt = [cx, cy];

          const bulge = Math.sin(Math.min(1, s * 2.4) * Math.PI) * 0.28;
          const taper = Math.pow(Math.max(0, 1 - s), 0.72);
          const waveL =
            1 +
            (Math.sin(now * 22 - i * 1.35 + phaseShift) * 0.22 + Math.cos(now * 14 + i * 2.1) * 0.12) *
              serration *
              (0.35 + 0.65 * s);
          const waveR =
            1 +
            (Math.sin(now * 20 - i * 1.35 + 2.1 + phaseShift) * 0.22 + Math.sin(now * 15 + i * 1.9) * 0.12) *
              serration *
              (0.35 + 0.65 * s);

          const baseW = maxHalfW * (0.78 * taper + bulge * (1 - s * 0.7)) * Math.max(0, 1 - pts[0].t * 0.9);
          left.push([cx + nx * baseW * waveL, cy + ny * baseW * waveL]);
          right.push([cx - nx * baseW * waveR, cy - ny * baseW * waveR]);
          tip = [cx, cy];
          if (s >= 0.995 && i >= 1) break;
        }

        if (!headPt || !tip || left.length < 2) return;
        const grad = ctx.createLinearGradient(headPt[0], headPt[1], tip[0], tip[1]);
        grad.addColorStop(0, fillHead);
        grad.addColorStop(0.55, fillHead);
        grad.addColorStop(1, fillTail);

        ctx.globalAlpha = alpha * Math.max(0, 1 - pts[0].t * 0.85);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(left[0][0], left[0][1]);
        for (let i = 1; i < left.length; i++) {
          const prev = left[i - 1];
          const curr = left[i];
          ctx.quadraticCurveTo(prev[0], prev[1], (prev[0] + curr[0]) * 0.5, (prev[1] + curr[1]) * 0.5);
        }
        ctx.lineTo(tip[0], tip[1]);
        for (let i = right.length - 1; i >= 1; i--) {
          const curr = right[i];
          const prev = right[i - 1];
          ctx.quadraticCurveTo(curr[0], curr[1], (curr[0] + prev[0]) * 0.5, (curr[1] + prev[1]) * 0.5);
        }
        ctx.lineTo(right[0][0], right[0][1]);
        ctx.closePath();
        ctx.fill();
      };

      for (const seg of segments) {
        if (isAzure) {
          drawFlameLayer(seg, T * 0.72, 1.0, 1.0, 0.24, 0, '#0f66d9', '#38d8ff', 0.62);
          drawFlameLayer(seg, T * 0.48, 0.86, 0.85, 0.18, 0.8, '#38d8ff', '#a8f8ff', 0.78);
          drawFlameLayer(seg, T * 0.24, 0.62, 0.55, 0.1, 1.6, '#e8fcff', '#ffffff', 0.9);
        } else {
          drawFlameLayer(seg, T * 0.78, 1.0, 1.0, 0.24, 0, '#ff4814', '#ff9e22', 0.58);
          drawFlameLayer(seg, T * 0.52, 0.86, 0.85, 0.18, 0.8, '#ff981c', '#ffe266', 0.72);
          drawFlameLayer(seg, T * 0.26, 0.62, 0.55, 0.1, 1.6, '#fff8c4', '#ffffff', 0.86);
        }

        for (let i = 1; i < seg.length - 1; i += 2) {
          const p = seg[i];
          const prev = seg[i - 1];
          const dx = p.x - prev.x;
          const dy = p.y - prev.y;
          const len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len;
          const ny = dx / len;
          const fade = Math.max(0, 1 - p.t);
          if (fade < 0.16) continue;

          const side = i % 4 === 1 ? 1 : -1;
          const flick = Math.sin(now * 19 + i * 2.1);
          const dist = T * (0.42 + 0.26 * Math.abs(flick)) * (1 - p.t * 0.45);
          const wx = p.x * T + nx * side * dist - (dx / len) * T * 0.22;
          const wy = p.y * T + ny * side * dist - (dy / len) * T * 0.22;

          ctx.fillStyle = isAzure
            ? i % 6 === 1
              ? '#ffffff'
              : '#4be3ff'
            : i % 6 === 1
              ? '#6be8ff'
              : '#ffb838';
          ctx.globalAlpha = fade * (i % 6 === 1 ? 0.85 : 0.68);
          if (i % 6 === 1) {
            drawStar4(ctx, wx, wy, T * 0.18 * fade, now * 3.5 + i);
          } else {
            ctx.beginPath();
            ctx.ellipse(
              wx,
              wy,
              T * 0.22 * fade,
              T * 0.09 * fade,
              Math.atan2(dy, dx) + side * 0.42,
              0,
              Math.PI * 2,
            );
            ctx.fill();
          }
        }
      }
      ctx.restore();
      return;
    }

    for (let i = 0; i < TRAIL_LEN; i++) {
      const age = fx.trail[i * 3 + 2];
      if (age < 0 || age > 0.4) continue;
      const rx = fx.trail[i * 3];
      if (!this.onFace(rx, isCube)) continue;
      const t = age / 0.4;
      const x = this.localX(rx, isCube) * T;
      const y = fx.trail[i * 3 + 1] * T;
      ctx.fillStyle = trailColor(this.look, i, now);
      ctx.globalAlpha = (1 - t) * 0.3;
      ctx.beginPath();
      ctx.arc(x, y, T * 0.42 * (1 - t * 0.55), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawRings(fx: Effects, T: number): void {
    const isCube = !!this.game?.maze.isCube;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const r of fx.rings) {
      if (!r.active || !this.onFace(r.x, isCube)) continue;
      const t = r.age / r.life;
      const ease = 1 - (1 - t) * (1 - t) * (1 - t);
      ctx.globalAlpha = (1 - t) * 0.92;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(0.5, r.width * T * (1 - t));
      ctx.beginPath();
      ctx.arc(this.localX(r.x, isCube) * T, r.y * T, (r.r0 + (r.r1 - r.r0) * ease) * T, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawPixelExplosions(fx: Effects, T: number): void {
    const isCube = !!this.game?.maze.isCube;
    const ctx = this.ctx;
    for (const ex of fx.explosions) {
      if (!ex.active || ex.delay > 0 || !this.onFace(ex.x, isCube)) continue;
      drawPixelExplosion(ctx, this.localX(ex.x, isCube) * T, ex.y * T, ex.sizeTiles * T, ex.age / ex.life);
    }
  }

  private clampX(text: string, x: number, T: number): number {
    const isCube = !!this.game?.maze.isCube;
    const half = this.ctx.measureText(text).width / 2 + T * 0.25;
    const w = (isCube ? CUBE_SIZE : (this.game?.maze.width ?? 28)) * T;
    return Math.min(Math.max(x * T, half), Math.max(half, w - half));
  }

  private drawTexts(fx: Effects, T: number): void {
    const isCube = !!this.game?.maze.isCube;
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of fx.texts) {
      if (!t.active || !this.onFace(t.x, isCube)) continue;
      const k = t.age / t.life;
      const pop = 1 + 0.6 * Math.max(0, 1 - t.age / 0.14);
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, k - 0.65) / 0.35);
      ctx.font = `bold ${Math.round(T * 0.8 * t.size * pop)}px "Chakra Petch", monospace`;
      const y = (t.y - k * 1.2) * T;
      ctx.lineWidth = Math.max(2, T * 0.14);
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      const tx = this.clampX(t.text, this.localX(t.x, isCube), T);
      ctx.strokeText(t.text, tx, y);
      ctx.shadowColor = t.color;
      ctx.shadowBlur = T * 0.6;
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, tx, y);
    }
    ctx.restore();
  }

  private drawFruit(game: Game, now: number): void {
    const f = game.fruit;
    const isCube = game.maze.isCube;
    if (!f || !this.onFace(f.x, isCube)) return;
    const ctx = this.ctx;
    const T = this.tile;
    const x = this.localX(f.x, isCube) * T;
    const y = f.y * T + Math.sin(now * 5) * T * 0.08;
    const color = FRUIT_COLORS[f.name] ?? '#ff9bf2';
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = T * 0.7;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y + T * 0.05, T * 0.39, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#6dff6d';
    ctx.lineWidth = T * 0.09;
    ctx.beginPath();
    ctx.moveTo(x, y - T * 0.3);
    ctx.quadraticCurveTo(x + T * 0.1, y - T * 0.55, x + T * 0.3, y - T * 0.5);
    ctx.stroke();
    ctx.restore();
  }

  private drawPac(game: Game, alpha: number, now: number): void {
    const p = game.player;
    const isCube = game.maze.isCube;
    const [xRaw, y] = this.pos(p, alpha, game.maze.width, isCube);
    const x = this.localX(xRaw, isCube);
    const T = this.tile;
    const mouth = p.moving
      ? (0.03 + 0.27 * Math.abs(Math.sin(p.mouthPhase))) * Math.PI
      : (0.09 + 0.03 * Math.sin(now * 3)) * Math.PI;
    const pulse = this.fx ? this.fx.eatPulse : 0;
    const stretch = p.turnStretch;
    const readyScale = game.phase === 'ready' ? Math.min(1, game.phaseProgress * 3.5) : 1;
    const rBase = T * 0.49 * readyScale * (1 + pulse * 0.1);

    drawStyledPac({
      ctx: this.ctx,
      x: x * T,
      y: y * T,
      r: rBase,
      angle: p.visualAngle,
      mouth,
      sx: 1 + stretch * 0.16,
      sy: 1 - stretch * 0.12,
      color: this.pacNow,
      variant: this.look.pac.variant,
      now,
      pulse,
      frightGlow: game.frightActive,
      moving: p.moving,
    });
  }

  private drawDeath(game: Game): void {
    const p = game.phaseProgress;
    if (p > 0.92) return;
    const T = this.tile;
    const ctx = this.ctx;
    const px = this.localX(game.player.x, game.maze.isCube);
    const mouth = Math.min(1, p * 1.08) * Math.PI;
    const a = -Math.PI / 2 + p * Math.PI * 2;
    const r = T * 0.49 * (1 - Math.max(0, p - 0.72) * 3.2);
    ctx.save();
    ctx.shadowColor = this.pacNow;
    ctx.shadowBlur = T * 0.85;
    ctx.fillStyle = this.pacNow;
    ctx.beginPath();
    ctx.moveTo(px * T, game.player.y * T);
    ctx.arc(px * T, game.player.y * T, Math.max(0, r), a + mouth, a + Math.PI * 2 - mouth);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawGhost(g: Ghost, alpha: number, now: number): void {
    if (g.id === 'slinky' && g.slinkyState === 'hidden') return;
    const game = this.game!;
    const isCube = game.maze.isCube;
    const [gxRaw, gy] = this.pos(g, alpha, game.maze.width, isCube);
    if (!this.onFace(gxRaw, isCube)) return;
    const gx = this.localX(gxRaw, isCube);
    const T = this.tile;
    const ctx = this.ctx;
    const bob = Math.sin(now * 8 + g.spawn.x) * T * 0.04;
    const x = gx * T;
    const y = gy * T + bob;

    let phaseScale = 1;
    let phaseAlpha = 1;
    let phaseSpin = 0;
    if (g.id === 'slinky') {
      if (g.slinkyState === 'vanishing') {
        const u = Math.max(0, Math.min(1, g.slinkyPhaseTimer / 0.42));
        phaseScale = 0.18 + 0.82 * u;
        phaseAlpha = Math.max(0.2, u);
        phaseSpin = (1 - u) * Math.PI * 1.8;
      } else if (g.slinkyState === 'appearing') {
        const u = 1 - Math.max(0, Math.min(1, g.slinkyPhaseTimer / 0.26));
        phaseScale = 0.25 + 0.75 * u;
        phaseAlpha = 0.35 + 0.65 * u;
      }
    }

    const r = T * 0.51 * g.scale * phaseScale;
    const eyesOnly = g.state === 'eaten' || g.state === 'entering';
    const frightened = g.frightened && !eyesOnly;
    const flashing =
      frightened &&
      game.params.frightFlashes > 0 &&
      game.frightTimer < game.params.frightFlashes * 0.5 &&
      Math.floor(now * 4.5) % 2 === 0;

    const jitterX = flashing ? Math.sin(now * 45) * T * 0.04 : 0;
    const sx = 1 + g.squash * 0.14;
    const sy = 1 - g.squash * 0.12;

    ctx.save();
    ctx.globalAlpha *= phaseAlpha;
    ctx.translate(x + jitterX, y);
    if (phaseSpin !== 0) ctx.rotate(phaseSpin);
    ctx.scale(sx, sy);

    if (!eyesOnly) {
      if (g.id === 'chasy' && g.chasyState === 'chasing' && !frightened) {
        const pulse = 0.5 + 0.5 * Math.sin(now * 24);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = '#ff6ca3';
        ctx.globalAlpha = 0.45 + 0.3 * pulse;
        ctx.lineWidth = Math.max(1.5, T * 0.1);
        ctx.beginPath();
        ctx.arc(0, 0, r * (1.28 + pulse * 0.14), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (g.id === 'boom' && g.boomState === 'primed' && !frightened) {
        const bp = g.boomProgress();
        const pulse = g.boomFlashOn() ? 1 : 0.25;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = '#ff2a1f';
        ctx.globalAlpha = (0.35 + 0.45 * bp) * pulse;
        ctx.lineWidth = Math.max(1.6, T * 0.11);
        ctx.beginPath();
        ctx.arc(0, 0, r * (1.22 + 0.48 * bp), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      const boomFlash = g.id === 'boom' && g.boomState === 'primed' && g.boomFlashOn();
      const color = frightened
        ? flashing
          ? '#ffffff'
          : FRIGHT_BLUE
        : boomFlash
          ? g.boomProgress() > 0.78 && Math.floor(now * 22) % 2 === 0
            ? '#fff1f1'
            : '#ff1b1b'
          : this.look.ghosts[g.id];
      ctx.save();
      ctx.shadowColor = boomFlash ? '#ff2a1f' : color;
      ctx.shadowBlur = boomFlash || (g.id === 'chasy' && g.chasyState === 'chasing') ? T * 1.15 : T * 0.7;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-r, r);
      ctx.lineTo(-r, 0);
      ctx.arc(0, 0, r, Math.PI, 0, false);
      ctx.lineTo(r, r);
      // Smooth animated scalloped skirt
      const steps = 16;
      for (let i = 1; i <= steps; i++) {
        const u = i / steps;
        const px = r - u * 2 * r;
        const wave = Math.sin(u * Math.PI * 3 + now * (frightened ? 16 : 11) + g.spawn.x);
        const py = r - (0.14 + 0.14 * wave) * r;
        ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    if (frightened) {
      ctx.fillStyle = flashing ? '#ff3b3b' : '#ffe0c2';
      const e = r * 0.16;
      ctx.fillRect(-r * 0.38 - e, -r * 0.25 - e, e * 2, e * 2);
      ctx.fillRect(r * 0.38 - e, -r * 0.25 - e, e * 2, e * 2);
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = Math.max(1, T * 0.07);
      ctx.beginPath();
      const my = r * 0.35;
      ctx.moveTo(-r * 0.6, my);
      for (let i = 0; i < 4; i++) {
        ctx.lineTo(-r * 0.6 + ((i + 1) * r * 1.2) / 4, my + (i % 2 === 0 ? -1 : 1) * r * 0.12);
      }
      ctx.stroke();
      ctx.restore();
      return;
    }

    const dx = g.eyeX;
    const dy = g.eyeY;
    const ex = r * 0.38;
    const ey = -r * 0.18;
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(s * ex + dx * r * 0.08, ey + dy * r * 0.08, r * 0.27, r * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1a2cff';
      ctx.beginPath();
      ctx.arc(s * ex + dx * r * 0.2, ey + dy * r * 0.2, r * 0.15, 0, Math.PI * 2);
      ctx.fill();
    }

    // Angry brows on Elroy Blinky, sprinting Chasy, or Boss Rush giants
    if (!eyesOnly && ((g.id === 'blinky' && game.elroyLevel > 0) || (g.id === 'chasy' && g.chasyState === 'chasing') || g.scale > 1.2)) {
      ctx.strokeStyle = '#07091f';
      ctx.lineWidth = Math.max(1.5, r * 0.12);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-ex - r * 0.24, ey - r * 0.42);
      ctx.lineTo(-ex + r * 0.18, ey - r * 0.26);
      ctx.moveTo(ex + r * 0.24, ey - r * 0.42);
      ctx.lineTo(ex - r * 0.18, ey - r * 0.26);
      ctx.stroke();
    }

    // Electric cryo spark crest on Sparky
    if (!eyesOnly && g.id === 'sparky') {
      ctx.strokeStyle = '#7eeeff';
      ctx.lineWidth = Math.max(1.2, r * 0.11);
      ctx.lineCap = 'round';
      const j = Math.sin(now * 26) * r * 0.12;
      ctx.beginPath();
      ctx.moveTo(-r * 0.25, -r * 0.92);
      ctx.lineTo(j, -r * 1.26);
      ctx.lineTo(r * 0.25, -r * 0.92);
      ctx.stroke();
    } else if (!eyesOnly && g.id === 'chasy') {
      // Swept speed horns / predator crest on Chasy
      ctx.strokeStyle = g.chasyState === 'chasing' ? '#fff0a8' : '#ff9cc2';
      ctx.lineWidth = Math.max(1.3, r * 0.12);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.34, -r * 0.86);
      ctx.lineTo(-r * 0.56, -r * 1.2);
      ctx.moveTo(r * 0.34, -r * 0.86);
      ctx.lineTo(r * 0.56, -r * 1.2);
      ctx.stroke();
    } else if (!eyesOnly && g.id === 'linky') {
      // Paired hazard antennae nodes on Linky
      const pulse = 0.5 + 0.5 * Math.sin(now * 12);
      ctx.strokeStyle = g.linkyState === 'laying' ? '#f4ffd2' : '#a8ff2e';
      ctx.lineWidth = Math.max(1.2, r * 0.1);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.24, -r * 0.9);
      ctx.lineTo(-r * 0.34, -r * 1.22);
      ctx.moveTo(r * 0.24, -r * 0.9);
      ctx.lineTo(r * 0.34, -r * 1.22);
      ctx.stroke();
      ctx.fillStyle = g.linkyState === 'laying' ? '#ffffff' : `rgba(180, 255, 70, ${0.7 + 0.3 * pulse})`;
      ctx.beginPath();
      ctx.arc(-r * 0.34, -r * 1.22, r * 0.1, 0, Math.PI * 2);
      ctx.arc(r * 0.34, -r * 1.22, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
    } else if (!eyesOnly && g.id === 'boom') {
      // Lit bomb fuse nub atop Boom's dome
      const tipX = r * 0.18 + Math.sin(now * 16) * r * 0.06;
      const tipY = -r * 1.32;
      ctx.strokeStyle = '#d99a5b';
      ctx.lineWidth = Math.max(1.4, r * 0.13);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.94);
      ctx.quadraticCurveTo(r * 0.05, -r * 1.18, tipX, tipY);
      ctx.stroke();
      ctx.fillStyle = g.boomState === 'primed' && g.boomFlashOn() ? '#ffffff' : '#ffae38';
      drawStar4(ctx, tipX, tipY, r * (g.boomState === 'primed' ? 0.28 : 0.18), now * 6);
    }

    ctx.restore();
  }

  private drawGhostEmotes(game: Game, alpha: number, T: number, now: number): void {
    const ctx = this.ctx;
    const isCube = game.maze.isCube;
    const wPx = (isCube ? CUBE_SIZE : game.maze.width) * T;
    for (const g of game.ghosts) {
      if (!g.present || !g.emote || g.emoteLife <= 0) continue;
      if (game.phase === 'ghostEaten' && g === game.eatenGhost) continue;
      if (g.id === 'slinky' && g.slinkyState === 'hidden') continue;
      const [gxRaw, gy] = this.pos(g, alpha, game.maze.width, isCube);
      if (!this.onFace(gxRaw, isCube)) continue;
      const gx = this.localX(gxRaw, isCube);
      const bob = Math.sin(now * 8 + g.spawn.x) * T * 0.04;
      const r = T * 0.51 * g.scale;
      const sizePx = Math.max(15, T * 0.94 * Math.min(1.28, Math.max(0.92, g.scale)));
      const ex = Math.max(sizePx * 0.65, Math.min(wPx - sizePx * 0.65, gx * T));
      const ey = Math.max(sizePx * 0.6, gy * T + bob - r * 1.56 - T * 0.14);
      drawGhostEmote(ctx, ex, ey, sizePx, g.emote, g.emoteAge / g.emoteLife, now);
    }
  }

  private drawLinkyLines(game: Game, T: number, now: number): void {
    if (game.linkyLines.length === 0) return;
    const isCube = game.maze.isCube;
    const ctx = this.ctx;
    const lineCol = this.look.ghosts.linky ?? '#a8ff2e';
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const l of game.linkyLines) {
      if (l.pts.length < 2) continue;
      let flickerAlpha = 1;
      if (!l.active && l.timer < 1.6) {
        const urg = 1 - Math.max(0, l.timer) / 1.6;
        const wave = Math.sin(now * (18 + urg * 28));
        if (wave < -0.35 * urg) continue;
        flickerAlpha = (0.38 + 0.62 * (0.5 + 0.5 * wave)) * Math.min(1, l.timer * 1.4);
      }

      const traceSubPaths = () => {
        ctx.beginPath();
        let penDown = false;
        for (let i = 0; i < l.pts.length; i++) {
          const cur = l.pts[i];
          if (isCube && !this.onFace(cur.x, true)) {
            penDown = false;
            continue;
          }
          const lx = this.localX(cur.x, isCube) * T;
          const ly = cur.y * T;
          if (!penDown || (i > 0 && Math.hypot(cur.x - l.pts[i - 1].x, cur.y - l.pts[i - 1].y) > 2.8)) {
            ctx.moveTo(lx, ly);
            penDown = true;
          } else {
            ctx.lineTo(lx, ly);
          }
        }
      };

      ctx.globalAlpha = 0.28 * flickerAlpha;
      ctx.strokeStyle = lineCol;
      ctx.shadowColor = lineCol;
      ctx.shadowBlur = T * 0.7;
      ctx.lineWidth = Math.max(2.5, T * 0.36);
      traceSubPaths();
      ctx.stroke();

      ctx.globalAlpha = 0.85 * flickerAlpha;
      ctx.shadowBlur = T * 0.25;
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = Math.max(1.5, T * 0.16);
      traceSubPaths();
      ctx.stroke();

      ctx.globalAlpha = 0.92 * flickerAlpha;
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#f2ffd0';
      ctx.lineWidth = Math.max(0.8, T * 0.065);
      traceSubPaths();
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawLinkyDangerBar(game: Game, alpha: number, T: number, now: number): void {
    const meter = Math.max(0, Math.min(1, game.pacLinkyMeter));
    if (meter <= 0.01) return;
    const isCube = game.maze.isCube;
    const ctx = this.ctx;
    const [pxRaw, py] = this.pos(game.player, alpha, game.maze.width, isCube);
    const px = this.localX(pxRaw, isCube);
    const wPx = (isCube ? CUBE_SIZE : game.maze.width) * T;
    const barW = T * 1.48;
    const barH = Math.max(4, T * 0.24);
    const x0 = Math.max(T * 0.3, Math.min(wPx - barW - T * 0.3, px * T - barW * 0.5));
    const y0 = Math.max(T * 0.25, py * T - T * 1.15);

    ctx.save();
    ctx.fillStyle = 'rgba(4, 8, 22, 0.88)';
    ctx.strokeStyle = meter > 0.72 && Math.sin(now * 26) > 0 ? '#ff3b3b' : '#b8ff52';
    ctx.lineWidth = Math.max(1, T * 0.075);
    ctx.beginPath();
    ctx.roundRect(x0, y0, barW, barH, barH * 0.45);
    ctx.fill();
    ctx.stroke();

    const pad = Math.max(1, barH * 0.18);
    const fillW = Math.max(0, (barW - pad * 2) * meter);
    if (fillW > 0.5) {
      const grad = ctx.createLinearGradient(x0 + pad, 0, x0 + barW - pad, 0);
      grad.addColorStop(0, '#a8ff2e');
      grad.addColorStop(0.55, '#ffb82e');
      grad.addColorStop(1, '#ff2a2a');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x0 + pad, y0 + pad, fillW, Math.max(1, barH - pad * 2), Math.max(1, (barH - pad * 2) * 0.4));
      ctx.fill();
    }
    ctx.restore();
  }

  private drawPopups(game: Game): void {
    const isCube = game.maze.isCube;
    const ctx = this.ctx;
    const T = this.tile;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of game.popups) {
      if (!this.onFace(p.x, isCube)) continue;
      const t = p.age / p.life;
      const color =
        p.kind === 'ghost'
          ? CHAIN_COLORS[Math.max(0, p.chain - 1)]
          : p.kind === 'bonus'
            ? (p.color ?? '#ffffff')
            : '#ff9bf2';
      const pop = 1 + 0.7 * Math.max(0, 1 - p.age / 0.16);
      const base = p.kind === 'ghost' ? 0.85 + p.chain * 0.12 : 0.85;
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, t - 0.6) / 0.4);
      ctx.font = `bold ${Math.round(T * base * pop)}px "Chakra Petch", monospace`;
      const y = (p.y - t * 1.2) * T;
      ctx.lineWidth = Math.max(2, T * 0.14);
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      const px = this.clampX(p.text, this.localX(p.x, isCube), T);
      ctx.strokeText(p.text, px, y);
      ctx.shadowColor = color;
      ctx.shadowBlur = T * 0.6;
      ctx.fillStyle = color;
      ctx.fillText(p.text, px, y);
    }
    ctx.restore();
  }

  private drawBeaconPillar(game: Game, beacon: BeaconState, T: number, now: number): void {
    const pil = game.map.pillar;
    if (!pil) return;
    const ctx = this.ctx;
    const fl = Math.max(0, Math.min(1, beacon.flame / 100));
    const slow = beacon.slowTimer > 0;
    const x = pil.col * T;
    const y = pil.row * T;
    const w = pil.width * T;
    const h = pil.height * T;
    const cx = pil.x * T;
    const cy = pil.y * T;

    ctx.save();
    // Warm firelight pool radiating across nearby tiles
    const lightR = T * (2.6 + 5.8 * fl);
    const lightGrad = ctx.createRadialGradient(cx, cy, T * 0.4, cx, cy, lightR);
    if (slow) {
      lightGrad.addColorStop(0, `rgba(120, 238, 255, ${(0.28 * (0.4 + 0.6 * fl)).toFixed(3)})`);
      lightGrad.addColorStop(0.55, `rgba(255, 180, 72, ${(0.14 * (0.3 + 0.7 * fl)).toFixed(3)})`);
      lightGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      lightGrad.addColorStop(0, `rgba(255, 168, 56, ${(0.34 * (0.3 + 0.7 * fl)).toFixed(3)})`);
      lightGrad.addColorStop(0.55, `rgba(255, 92, 24, ${(0.14 * (0.2 + 0.8 * fl)).toFixed(3)})`);
      lightGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    ctx.fillStyle = lightGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, lightR, 0, Math.PI * 2);
    ctx.fill();

    // Pulsing deposit ring when player carries wisps
    if (beacon.carried.length > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 7.5);
      const hasBlue = beacon.carried.includes('blue');
      ctx.strokeStyle = hasBlue ? 'rgba(107, 232, 255, 0.75)' : 'rgba(255, 204, 86, 0.72)';
      ctx.lineWidth = Math.max(1.5, T * (0.1 + 0.06 * pulse));
      ctx.strokeRect(
        x - T * (0.16 + 0.08 * pulse),
        y - T * (0.16 + 0.08 * pulse),
        w + T * (0.32 + 0.16 * pulse),
        h + T * (0.32 + 0.16 * pulse),
      );
    }

    // Subtle carved sandy dais marking the 4x3 collision plinth beneath the column
    ctx.fillStyle = '#332517';
    ctx.strokeStyle = slow ? 'rgba(140, 239, 255, 0.72)' : 'rgba(222, 188, 134, 0.58)';
    ctx.lineWidth = Math.max(1.2, T * 0.09);
    ctx.beginPath();
    ctx.roundRect(x + T * 0.14, y + T * 0.24, w - T * 0.28, h - T * 0.34, T * 0.22);
    ctx.fill();
    ctx.stroke();

    // Classical Ionic Marble Column matching reference silhouette
    const colMarble = '#ebeae4';
    const colRecess = '#c7d2ce';
    const colTrim = '#785b4a';
    const lw = Math.max(1.6, T * 0.11);

    const botY = y + h - T * 0.16;
    const capTopY = y + T * 0.24;
    const shaftW = T * 1.32;
    const plinthH = T * 0.22;
    const torusH = T * 0.28;
    const torusY = botY - plinthH - torusH;
    const neckH = T * 0.22;
    const volR = T * 0.42;
    const capBarTop = capTopY;
    const shaftTop = capBarTop + volR * 1.45 + neckH;
    const shaftBot = torusY;
    const shaftH = Math.max(T * 0.4, shaftBot - shaftTop);

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // 1. Lower rectangular stone plinth foot
    ctx.fillStyle = colRecess;
    ctx.strokeStyle = colTrim;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.rect(cx - shaftW * 0.56, botY - plinthH, shaftW * 1.12, plinthH);
    ctx.fill();
    ctx.stroke();

    // 2. Column shaft body + two pill-ended vertical recessed flutes
    ctx.fillStyle = colMarble;
    ctx.beginPath();
    ctx.rect(cx - shaftW * 0.5, shaftTop, shaftW, shaftH + T * 0.04);
    ctx.fill();
    ctx.stroke();

    const fluteW = shaftW * 0.19;
    const fluteXOff = shaftW * 0.2;
    const flutePadY = shaftH * 0.09;
    const fluteH = Math.max(fluteW, shaftH - flutePadY * 2);
    for (const side of [-1, 1]) {
      ctx.fillStyle = colRecess;
      ctx.beginPath();
      ctx.roundRect(cx + side * fluteXOff - fluteW * 0.5, shaftTop + flutePadY, fluteW, fluteH, fluteW * 0.5);
      ctx.fill();
      ctx.stroke();
    }

    // 3. Rounded torus base collar overlapping plinth & shaft base
    ctx.fillStyle = colMarble;
    ctx.beginPath();
    ctx.roundRect(cx - shaftW * 0.69, torusY, shaftW * 1.38, torusH, torusH * 0.5);
    ctx.fill();
    ctx.stroke();

    // 4. Horizontal necking collar under the Ionic capital
    ctx.fillStyle = colRecess;
    ctx.beginPath();
    ctx.rect(cx - shaftW * 0.56, shaftTop - neckH * 0.55, shaftW * 1.12, neckH * 0.55);
    ctx.fill();
    ctx.stroke();

    // 5. Ionic capital body with twin circular volutes & recessed top fire basin
    const volCenterY = capBarTop + volR;
    const volCenterXOff = shaftW * 0.5 + volR * 0.42;

    // Central capital slab between volutes (leaving concave basin dip at top)
    ctx.fillStyle = colMarble;
    ctx.beginPath();
    ctx.moveTo(cx - volCenterXOff, shaftTop - neckH * 0.55);
    ctx.lineTo(cx - volCenterXOff, capBarTop);
    ctx.lineTo(cx - volCenterXOff * 0.48, capBarTop);
    ctx.quadraticCurveTo(cx, capBarTop + T * 0.24, cx + volCenterXOff * 0.48, capBarTop);
    ctx.lineTo(cx + volCenterXOff, capBarTop);
    ctx.lineTo(cx + volCenterXOff, shaftTop - neckH * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Recessed sage-grey basin dish cradling the embers
    ctx.fillStyle = colRecess;
    ctx.beginPath();
    ctx.moveTo(cx - volCenterXOff * 0.46, capBarTop);
    ctx.quadraticCurveTo(cx, capBarTop + T * 0.24, cx + volCenterXOff * 0.46, capBarTop);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Horizontal middle echinus band across capital waist
    ctx.strokeStyle = colTrim;
    ctx.beginPath();
    ctx.moveTo(cx - shaftW * 0.52, volCenterY + volR * 0.22);
    ctx.lineTo(cx + shaftW * 0.52, volCenterY + volR * 0.22);
    ctx.stroke();

    // Left & right scrolled Ionic volutes
    for (const side of [-1, 1]) {
      const vx = cx + side * volCenterXOff;
      ctx.fillStyle = colMarble;
      ctx.strokeStyle = colTrim;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(vx, volCenterY, volR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Archimedean spiral curve curling inward cleanly like reference art
      ctx.beginPath();
      const turns = 1.65;
      const steps = 26;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const r = volR * (0.64 - u * 0.56);
        const a = (side === 1 ? -Math.PI * 0.72 : -Math.PI * 0.28) + side * u * Math.PI * 2 * turns;
        const px = vx + Math.cos(a) * r;
        const py = volCenterY + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      ctx.fillStyle = colTrim;
      ctx.beginPath();
      ctx.arc(vx, volCenterY, Math.max(1.2, lw * 0.52), 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing ember bed inside recessed top basin
    const emberY = capBarTop + T * 0.08;
    const emberGrad = ctx.createRadialGradient(cx, emberY, 0, cx, emberY, T * 0.48);
    emberGrad.addColorStop(0, slow ? '#d8fbff' : '#fff2a6');
    emberGrad.addColorStop(0.55, slow ? '#38c8ff' : '#ff7b24');
    emberGrad.addColorStop(1, 'rgba(120, 26, 8, 0)');
    ctx.fillStyle = emberGrad;
    ctx.beginPath();
    ctx.ellipse(cx, emberY, T * 0.48, T * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp animated 2D fire roaring upward from the Ionic basin
    drawBeaconFire2D(ctx, cx, emberY + T * 0.04, T * 1.48, fl, slow, now);
    ctx.restore();
  }

  private drawBeaconWisps(wisps: readonly BeaconWisp[], T: number, now: number): void {
    if (wisps.length === 0) return;
    const ctx = this.ctx;
    for (const w of wisps) {
      const isBlue = w.kind === 'blue';
      const spawnScale = Math.min(1, w.age * 4.5);
      drawWispIcon(ctx, w.x * T, w.y * T + T * 0.22, T * (isBlue ? 1.2 : 1.0), w.kind, now, w.id * 1.7, spawnScale);
    }
  }

  private drawCarriedWisps(px: number, py: number, carried: readonly ('orange' | 'blue')[], T: number, now: number): void {
    const ctx = this.ctx;
    const n = carried.length;
    for (let i = 0; i < n; i++) {
      const ang = now * 4.4 + (i * Math.PI * 2) / n;
      const dist = T * 0.74;
      const ox = px * T + Math.cos(ang) * dist;
      const oy = py * T + Math.sin(ang) * dist + T * 0.08;
      drawWispIcon(ctx, ox, oy, T * 0.54, carried[i], now, i * 2.3 + 5, 1);
    }
  }

  private drawLabel(text: string, color: string, x: number, y: number, T: number, now: number): void {
    const ctx = this.ctx;
    const bob = 1 + 0.04 * Math.sin(now * 6);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.round(T * 1.02 * bob)}px "Chakra Petch", monospace`;
    ctx.lineWidth = Math.max(2, T * 0.16);
    ctx.strokeStyle = 'rgba(2, 4, 20, 0.85)';
    ctx.strokeText(text, x * T, y * T);
    ctx.shadowColor = color;
    ctx.shadowBlur = T * 0.7;
    ctx.fillStyle = color;
    ctx.fillText(text, x * T, y * T);
    ctx.restore();
  }

  private drawCubeCage2D(W: number, H: number, _now: number, _reduced: boolean): void {
    const ctx = this.ctx;
    const size = Math.min(W, H) * 0.44;
    const cy = Math.cos(this.cubeYaw2d);
    const sy = Math.sin(this.cubeYaw2d);
    const cp = Math.cos(this.cubePitch);
    const sp = Math.sin(this.cubePitch);
    const cr = Math.cos(this.cubeAngle);
    const sr = Math.sin(this.cubeAngle);
    const proj = (x: number, y: number, z: number): [number, number] => {
      const x1 = x * cy - z * sy;
      const z1 = x * sy + z * cy;
      const y2 = y * cp - z1 * sp;
      const z2 = y * sp + z1 * cp;
      const x3 = x1 * cr - y2 * sr;
      const y3 = x1 * sr + y2 * cr;
      const persp = 3.2 / (3.2 - z2 * 0.55);
      return [W / 2 + x3 * size * persp, H / 2 + y3 * size * persp];
    };
    const [r, g, b] = this.mapRgb;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.lineCap = 'round';
    const seg = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      const [x0, y0] = proj(ax, ay, az);
      const [x1, y1] = proj(bx, by, bz);
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
    };

    // Inner 3x3 cell lattice bars
    ctx.beginPath();
    for (const t of [-1 / 3, 1 / 3]) {
      for (const s of [-1, 1]) {
        seg(-1, s, t, 1, s, t);
        seg(t, s, -1, t, s, 1);
        seg(-1, t, s, 1, t, s);
        seg(t, -1, s, t, 1, s);
        seg(s, -1, t, s, 1, t);
        seg(s, t, -1, s, t, 1);
      }
    }
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.24)`;
    ctx.lineWidth = Math.max(1, this.dpr * 1.1);
    ctx.stroke();

    // Outer cube frame
    ctx.beginPath();
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) {
        seg(-1, s, t, 1, s, t);
        seg(s, -1, t, s, 1, t);
        seg(s, t, -1, s, t, 1);
      }
    }
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.65)`;
    ctx.lineWidth = Math.max(1.8, this.dpr * 2.1);
    ctx.stroke();
    ctx.restore();
  }
}
