import { Direction, DX, DY } from '../game/Direction';
import { cubeFaceOf, cubeStepPos } from '../maps/CubeNet';

const EPS = 1e-7;

export interface CubeCrossInfo {
  fromFace: number;
  toFace: number;
  prevDir: Direction;
  newDir: Direction;
}

export class Mover {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  dir: Direction;
  wrappedThisTick = false;
  crossedThisTick: CubeCrossInfo | null = null;

  constructor(x: number, y: number, dir: Direction) {
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.dir = dir;
  }

  savePrev(): void {
    this.prevX = this.x;
    this.prevY = this.y;
    this.wrappedThisTick = false;
    this.crossedThisTick = null;
  }

  teleport(x: number, y: number, dir: Direction): void {
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.dir = dir;
    this.crossedThisTick = null;
  }

  get col(): number {
    return Math.floor(this.x);
  }

  get row(): number {
    return Math.floor(this.y);
  }

  isAtCenter(): boolean {
    return (
      Math.abs(this.x - Math.floor(this.x) - 0.5) < EPS &&
      Math.abs(this.y - Math.floor(this.y) - 0.5) < EPS
    );
  }

  distToNextCenter(): number {
    const horizontal = this.dir === 1 || this.dir === 3;
    const v = horizontal ? this.x : this.y;
    const positive = this.dir === 2 || this.dir === 3;
    const k = Math.floor(v - 0.5);
    const next = positive ? k + 1.5 : k + 0.5;
    return Math.abs(next - v);
  }

  stepGrid(
    dist: number,
    atCenter: (col: number, row: number) => boolean,
    width: number,
    isCube = false,
  ): void {
    this.crossedThisTick = null;
    let guard = 0;
    while (dist > EPS && guard++ < 16) {
      let toNext: number;
      if (this.isAtCenter()) {
        if (!atCenter(Math.floor(this.x), Math.floor(this.y))) return;
        toNext = 1;
      } else {
        toNext = this.distToNextCenter();
      }
      const step = Math.min(dist, toNext);
      const faceBefore = isCube ? cubeFaceOf(this.x) : 0;
      const dirBefore = this.dir;
      this.x += DX[this.dir] * step;
      this.y += DY[this.dir] * step;
      if (step >= toNext - EPS) {
        if (this.dir === 1 || this.dir === 3) this.x = Math.round(this.x - 0.5) + 0.5;
        else this.y = Math.round(this.y - 0.5) + 0.5;
      }
      if (isCube) {
        const res = cubeStepPos(this.x, this.y, this.dir, faceBefore);
        if (res.crossed) {
          this.x = res.x;
          this.y = res.y;
          this.dir = res.dir;
          this.crossedThisTick = {
            fromFace: res.fromFace,
            toFace: res.toFace,
            prevDir: dirBefore,
            newDir: res.dir,
          };
        }
      } else if (this.x < 0) {
        this.x += width;
        this.wrappedThisTick = true;
      } else if (this.x >= width) {
        this.x -= width;
        this.wrappedThisTick = true;
      }
      dist -= step;
    }
  }
}
