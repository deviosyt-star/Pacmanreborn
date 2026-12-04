import { lookAt, lookAtUp, mat4, multiply, perspective, project } from './Mat4';

export const FOV_Y = (38 * Math.PI) / 180;
const BASE_TILT = (60 * Math.PI) / 180;
const NEAR = 1;
const FAR = 200;

export interface RigInput {
  cols: number;
  rows: number;
  top: number;
  aspect: number;
  isCube?: boolean;
}

export interface CameraPose {
  ox: number;
  oz: number;
  zoom: number;
  tilt: number;
  yaw: number;
  roll?: number;
}

const tmp = { x: 0, y: 0, z: 0, w: 0 };

function fits(inp: RigInput, dist: number, margin: number): boolean {
  const proj = perspective(mat4(), FOV_Y, inp.aspect, NEAR, FAR);
  const cx = inp.cols / 2;
  const cz = inp.rows / 2;
  const ey = Math.sin(BASE_TILT) * dist;
  const ez = cz + Math.cos(BASE_TILT) * dist;
  const view = lookAt(mat4(), cx, ey, ez, cx, 0, cz);
  const vp = multiply(mat4(), proj, view);
  for (const x of [0, inp.cols]) {
    for (const z of [0, inp.rows]) {
      for (const y of [0, inp.top]) {
        project(vp, x, y, z, tmp);
        if (tmp.w <= 0 || Math.abs(tmp.x) > margin || Math.abs(tmp.y) > margin) return false;
      }
    }
  }
  return true;
}

function fitDistance(inp: RigInput, margin = 0.97): number {
  if (inp.isCube) {
    const r = (inp.rows * 0.5 + inp.top) * Math.SQRT2 * 1.15;
    const halfTan = Math.tan(FOV_Y * 0.5);
    const minTan = halfTan * Math.min(1, inp.aspect);
    return r / minTan;
  }
  let lo = 4;
  let hi = 400;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (fits(inp, mid, margin)) hi = mid;
    else lo = mid;
  }
  return hi;
}

export class CameraRig {
  readonly proj = mat4();
  readonly view = mat4();
  readonly viewProj = mat4();
  readonly eye = { x: 0, y: 0, z: 0 };
  baseDistance = 40;
  private inp: RigInput = { cols: 28, rows: 31, top: 0.8, aspect: 1 };

  configure(inp: RigInput): void {
    this.inp = inp;
    this.baseDistance = fitDistance(inp);
    perspective(this.proj, FOV_Y, inp.aspect, NEAR, FAR);
  }

  updateCube(
    ex: number,
    ey: number,
    ez: number,
    tx: number,
    ty: number,
    tz: number,
    ux: number,
    uy: number,
    uz: number,
  ): void {
    this.eye.x = ex;
    this.eye.y = ey;
    this.eye.z = ez;
    lookAtUp(this.view, ex, ey, ez, tx, ty, tz, ux, uy, uz);
    multiply(this.viewProj, this.proj, this.view);
  }

  update(pose: CameraPose): void {
    const { cols, rows } = this.inp;
    const tx = cols / 2 + pose.ox;
    const tz = rows / 2 + pose.oz;
    const dist = this.baseDistance * pose.zoom;
    const tilt = Math.min(1.45, Math.max(0.35, BASE_TILT + pose.tilt));
    const horiz = Math.cos(tilt) * dist;
    this.eye.x = tx + Math.sin(pose.yaw) * horiz;
    this.eye.y = Math.sin(tilt) * dist;
    this.eye.z = tz + Math.cos(pose.yaw) * horiz;
    const roll = pose.roll ?? 0;
    if (Math.abs(roll) > 1e-5) {
      let fx = tx - this.eye.x;
      let fy = -this.eye.y;
      let fz = tz - this.eye.z;
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl;
      fy /= fl;
      fz /= fl;
      const c = Math.cos(roll);
      const s = Math.sin(roll);
      const omc = 1 - c;
      const ux = -fz * s + fx * fy * omc;
      const uy = c + fy * fy * omc;
      const uz = fx * s + fz * fy * omc;
      lookAtUp(this.view, this.eye.x, this.eye.y, this.eye.z, tx, 0, tz, ux, uy, uz);
    } else {
      lookAt(this.view, this.eye.x, this.eye.y, this.eye.z, tx, 0, tz);
    }
    multiply(this.viewProj, this.proj, this.view);
  }

  toScreen(
    x: number,
    y: number,
    z: number,
    cssW: number,
    cssH: number,
    out: { x: number; y: number; scale: number; visible: boolean },
  ): void {
    project(this.viewProj, x, y, z, tmp);
    out.visible = tmp.w > 0;
    out.x = (tmp.x * 0.5 + 0.5) * cssW;
    out.y = (1 - (tmp.y * 0.5 + 0.5)) * cssH;
    out.scale = tmp.w > 0 ? cssH / (2 * Math.tan(FOV_Y / 2) * tmp.w) : 0;
  }
}

export function easeOutCubic(t: number): number {
  const k = 1 - Math.min(1, Math.max(0, t));
  return 1 - k * k * k;
}
