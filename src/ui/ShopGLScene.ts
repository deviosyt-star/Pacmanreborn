import { Look, hueColor, pacColor, trailColor } from '../cosmetics/Look';
import { GhostId } from '../maps/MapData';
import { lookAt, mat4, multiply, perspective, project, writeTRS } from '../render/gl/Mat4';
import {
  angelHaloMesh,
  angelWingsMesh,
  azurePlumeMesh,
  bombFuseMesh,
  devilHornsMesh,
  devilTailMesh,
  devilWingsMesh,
  FLOATS_PER_VERTEX,
  ghostBodyMesh,
  MeshData,
  quadMesh,
  sphereMesh,
} from '../render/gl/Meshes';
import {
  DECAL_FS,
  DECAL_VS,
  FLOOR_FS,
  FLOOR_VS,
  LIT_FS,
  LIT_VS,
  MAX_LIGHTS,
} from '../render/gl/shaders';

const INST_FLOATS = 24;
const KIND_PLAIN = 0;
const KIND_WALL = 1;
const KIND_PAC = 2;
const KIND_GHOST = 3;
const KIND_WING = 4;
const KIND_TAIL = 5;
const KIND_HORNS = 6;
const KIND_ANGEL_WING = 7;
const KIND_AZURE_FLAME = 8;
const KIND_BOMB_FUSE = 10;

const STAGE_W = 19;
const STAGE_H = 7;
const WALL_H = 0.54;
const RIM_W = 0.11;

const colorCache = new Map<string, [number, number, number]>();
function rgb(css: string): [number, number, number] {
  let c = colorCache.get(css);
  if (!c) {
    let h = css.replace('#', '');
    if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    const n = parseInt(h, 16);
    c = Number.isFinite(n)
      ? [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
      : [1, 1, 1];
    colorCache.set(css, c);
  }
  return c;
}

class InstanceBatch {
  readonly data: Float32Array;
  count = 0;

  constructor(
    readonly capacity: number,
    readonly stride = INST_FLOATS,
  ) {
    this.data = new Float32Array(capacity * stride);
  }

  reset(): void {
    this.count = 0;
  }

  next(): number {
    if (this.count >= this.capacity) return -1;
    return this.count++ * this.stride;
  }

  lit(
    tx: number,
    ty: number,
    tz: number,
    yaw: number,
    sx: number,
    sy: number,
    sz: number,
    color: [number, number, number],
    emis: number,
    kind: number,
    p1 = 0,
    p2 = 0,
    p3 = 0,
  ): void {
    const o = this.next();
    if (o < 0) return;
    writeTRS(this.data, o, tx, ty, tz, yaw, sx, sy, sz);
    this.data[o + 16] = color[0];
    this.data[o + 17] = color[1];
    this.data[o + 18] = color[2];
    this.data[o + 19] = emis;
    this.data[o + 20] = kind;
    this.data[o + 21] = p1;
    this.data[o + 22] = p2;
    this.data[o + 23] = p3;
  }
}

interface MeshVao {
  vao: WebGLVertexArrayObject;
  indexCount: number;
  buffers: WebGLBuffer[];
}

export interface ShopPacPose {
  x: number;
  z: number;
  yOffset: number;
  mouth: number;
  sx: number;
  sy: number;
  sz: number;
  visible: boolean;
}

export interface ShopGhostPose {
  id: GhostId;
  x: number;
  z: number;
  yOffset: number;
  sx: number;
  sy: number;
  sz: number;
  blink: number;
  lookY: number;
  phaseAlpha: number;
  visible: boolean;
  index: number;
}

export interface ShopGLFrameInput {
  time: number;
  reduced: boolean;
  look: Look;
  wallColor: string;
  pelletsX: readonly number[];
  pac: ShopPacPose;
  ghosts: readonly ShopGhostPose[];
  trailPoints: readonly { x: number; z: number; t: number }[];
  portalFlash: {
    topLeft: number;
    topRight: number;
    botLeft: number;
    botRight: number;
  };
  portals: {
    leftX: number;
    rightX: number;
    topZ: number;
    botZ: number;
  };
}

/**
 * Builds the 3D twin-corridor showcase stage walls (top Pac-Man lane & bottom
 * Ghost lane) with glowing neon rim highlights matching in-game walls.
 */
function buildShowcaseWallsMesh(): MeshData {
  const v: number[] = [];
  const idx: number[] = [];
  const vert = (px: number, py: number, pz: number, nx: number, ny: number, nz: number, a0: number, a1: number) => {
    v.push(px, py, pz, nx, ny, nz, a0, a1);
    return v.length / FLOATS_PER_VERTEX - 1;
  };
  const quad = (a: number, b: number, c: number, d: number) => {
    idx.push(a, b, c, a, c, d);
  };

  // Three horizontal wall rails + two subtle outer endcaps
  const blocks: [number, number, number, number][] = [
    [0.4, 0.4, 18.2, 0.45], // Top outer rail
    [0.4, 3.22, 18.2, 0.56], // Center divider rail
    [0.4, 6.15, 18.2, 0.45], // Bottom outer rail
    [0.4, 0.85, 0.55, 2.37], // Top-left post
    [18.05, 0.85, 0.55, 2.37], // Top-right post
    [0.4, 3.78, 0.55, 2.37], // Bot-left post
    [18.05, 3.78, 0.55, 2.37], // Bot-right post
  ];

  for (const [bx, bz, bw, bd] of blocks) {
    const x0 = bx;
    const x1 = bx + bw;
    const z0 = bz;
    const z1 = bz + bd;
    const a = vert(x0, WALL_H, z0, 0, 1, 0, 1, 0);
    const b = vert(x1, WALL_H, z0, 0, 1, 0, 1, 0);
    const c = vert(x1, WALL_H, z1, 0, 1, 0, 1, 0);
    const d = vert(x0, WALL_H, z1, 0, 1, 0, 1, 0);
    quad(a, d, c, b);

    const side = (ax: number, az: number, bx2: number, bz2: number, nx: number, nz: number) => {
      const p = vert(ax, 0, az, nx, 0, nz, 0, 0);
      const q = vert(bx2, 0, bz2, nx, 0, nz, 0, 0);
      const s = vert(bx2, WALL_H, bz2, nx, 0, nz, 1, 0);
      const u = vert(ax, WALL_H, az, nx, 0, nz, 1, 0);
      quad(p, q, s, u);

      const ix = nx !== 0 ? -nx * RIM_W : 0;
      const iz = nz !== 0 ? -nz * RIM_W : 0;
      const y = WALL_H + 0.004;
      const r0 = vert(ax, y, az, 0, 1, 0, 1, 1);
      const r1 = vert(bx2, y, bz2, 0, 1, 0, 1, 1);
      const r2 = vert(bx2 + ix, y, bz2 + iz, 0, 1, 0, 1, 1);
      const r3 = vert(ax + ix, y, az + iz, 0, 1, 0, 1, 1);
      quad(r0, r1, r2, r3);
    };
    side(x1, z0, x0, z0, 0, -1);
    side(x0, z1, x1, z1, 0, 1);
    side(x0, z0, x0, z1, -1, 0);
    side(x1, z1, x1, z0, 1, 0);
  }

  return { vertices: new Float32Array(v), indices: new Uint16Array(idx) };
}

export class ShopGLScene {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private lost = false;

  private readonly pxW = 960;
  private readonly pxH = 330;
  private readonly fovY = (30 * Math.PI) / 180;

  private readonly projM = mat4();
  private readonly viewM = mat4();
  private readonly vp = mat4();
  private readonly eye = { x: 9.5, y: 11.4, z: 10.6 };
  private readonly tmpProj = { x: 0, y: 0, z: 0, w: 0 };

  private progs!: {
    lit: WebGLProgram;
    floor: WebGLProgram;
    decal: WebGLProgram;
  };
  private uni = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();

  private walls!: MeshVao;
  private sphere!: MeshVao;
  private ghost!: MeshVao;
  private devilHorns!: MeshVao;
  private devilWings!: MeshVao;
  private devilTail!: MeshVao;
  private angelHalo!: MeshVao;
  private angelWings!: MeshVao;
  private azurePlume!: MeshVao;
  private bombFuse!: MeshVao;

  private decalVao!: WebGLVertexArrayObject;
  private instBuf!: WebGLBuffer;
  private wallInstBuf!: WebGLBuffer;
  private decalBuf!: WebGLBuffer;
  private quadVbo!: WebGLBuffer;
  private quadIbo!: WebGLBuffer;

  private readonly spheres = new InstanceBatch(96);
  private readonly ghosts = new InstanceBatch(12);
  private readonly pacBatch = new InstanceBatch(2);
  private readonly hornsBatch = new InstanceBatch(2);
  private readonly dWingsBatch = new InstanceBatch(2);
  private readonly tailBatch = new InstanceBatch(2);
  private readonly haloBatch = new InstanceBatch(2);
  private readonly aWingsBatch = new InstanceBatch(2);
  private readonly azurePlumeBatch = new InstanceBatch(2);
  private readonly bombFuseBatch = new InstanceBatch(2);
  private readonly shadows = new InstanceBatch(16, 10);
  private readonly glows = new InstanceBatch(96, 10);
  private readonly wallInst = new Float32Array(INST_FLOATS);
  private readonly lightPos = new Float32Array(MAX_LIGHTS * 4);
  private readonly lightCol = new Float32Array(MAX_LIGHTS * 3);

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas;
    this.gl = gl;
    canvas.width = this.pxW;
    canvas.height = this.pxH;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    this.init();
  }

  static create(): ShopGLScene | null {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2', {
        alpha: false,
        antialias: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
      if (!gl) return null;
      return new ShopGLScene(c, gl);
    } catch {
      return null;
    }
  }

  get available(): boolean {
    return !this.lost;
  }

  private compile(vs: string, fs: string, name: string): WebGLProgram {
    const gl = this.gl;
    const mk = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error(`${name} shader: ${gl.getShaderInfoLog(sh)}`);
      }
      return sh;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(`${name} link: ${gl.getProgramInfoLog(p)}`);
    }
    return p;
  }

  private loc(p: WebGLProgram, name: string): WebGLUniformLocation | null {
    let m = this.uni.get(p);
    if (!m) this.uni.set(p, (m = new Map()));
    let l = m.get(name);
    if (l === undefined) {
      l = this.gl.getUniformLocation(p, name);
      m.set(name, l);
    }
    return l;
  }

  private makeMeshVao(m: MeshData, instBuf: WebGLBuffer): MeshVao {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, m.vertices, gl.STATIC_DRAW);
    const s = FLOATS_PER_VERTEX * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, s, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, s, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, s, 24);
    const ibo = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.indices, gl.STATIC_DRAW);

    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    const is = INST_FLOATS * 4;
    for (let i = 0; i < 6; i++) {
      gl.enableVertexAttribArray(3 + i);
      gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, is, i * 16);
      gl.vertexAttribDivisor(3 + i, 1);
    }
    gl.bindVertexArray(null);
    return { vao, indexCount: m.indices.length, buffers: [vbo, ibo] };
  }

  private init(): void {
    const gl = this.gl;
    this.progs = {
      lit: this.compile(LIT_VS, LIT_FS, 'shop_lit'),
      floor: this.compile(FLOOR_VS, FLOOR_FS, 'shop_floor'),
      decal: this.compile(DECAL_VS, DECAL_FS, 'shop_decal'),
    };
    this.instBuf = gl.createBuffer()!;
    this.wallInstBuf = gl.createBuffer()!;
    this.decalBuf = gl.createBuffer()!;

    this.walls = this.makeMeshVao(buildShowcaseWallsMesh(), this.wallInstBuf);
    this.sphere = this.makeMeshVao(sphereMesh(), this.instBuf);
    this.ghost = this.makeMeshVao(ghostBodyMesh(), this.instBuf);
    this.devilHorns = this.makeMeshVao(devilHornsMesh(), this.instBuf);
    this.devilWings = this.makeMeshVao(devilWingsMesh(), this.instBuf);
    this.devilTail = this.makeMeshVao(devilTailMesh(), this.instBuf);
    this.angelHalo = this.makeMeshVao(angelHaloMesh(), this.instBuf);
    this.angelWings = this.makeMeshVao(angelWingsMesh(), this.instBuf);
    this.azurePlume = this.makeMeshVao(azurePlumeMesh(), this.instBuf);
    this.bombFuse = this.makeMeshVao(bombFuseMesh(), this.instBuf);

    const q = quadMesh();
    this.quadVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, q.vertices, gl.STATIC_DRAW);
    this.quadIbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.quadIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, q.indices, gl.STATIC_DRAW);

    this.decalVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.decalVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, FLOATS_PER_VERTEX * 4, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.quadIbo);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.decalBuf);
    const ds = 10 * 4;
    const attr = (i: number, n: number, off: number) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, ds, off);
      gl.vertexAttribDivisor(i, 1);
    };
    attr(1, 4, 0);
    attr(2, 4, 16);
    attr(3, 2, 32);
    gl.bindVertexArray(null);

    perspective(this.projM, this.fovY, this.pxW / this.pxH, 1, 100);
    this.updateCamera(1.4, true);
  }

  updateCamera(t: number, reduced: boolean): void {
    const motion = reduced ? 0 : 1;
    const tx = STAGE_W * 0.5 + Math.sin(t * 0.65) * 0.14 * motion;
    const tz = STAGE_H * 0.5 + 0.04;
    const dist = 13.7;
    const tilt = (56 * Math.PI) / 180;
    const horiz = Math.cos(tilt) * dist;
    const yaw = Math.sin(t * 0.45) * 0.03 * motion;
    this.eye.x = tx + Math.sin(yaw) * horiz;
    this.eye.y = 0.2 + Math.sin(tilt) * dist;
    this.eye.z = tz + Math.cos(yaw) * horiz;
    lookAt(this.viewM, this.eye.x, this.eye.y, this.eye.z, tx, 0.2, tz);
    multiply(this.vp, this.projM, this.viewM);
  }

  toScreen(
    wx: number,
    wy: number,
    wz: number,
    cssW: number,
    cssH: number,
    out: { x: number; y: number; scale: number; visible: boolean },
  ): void {
    project(this.vp, wx, wy, wz, this.tmpProj);
    out.visible = this.tmpProj.w > 0;
    out.x = (this.tmpProj.x * 0.5 + 0.5) * cssW;
    out.y = (1 - (this.tmpProj.y * 0.5 + 0.5)) * cssH;
    out.scale = this.tmpProj.w > 0 ? cssH / (2 * Math.tan(this.fovY / 2) * this.tmpProj.w) : 0;
  }

  private setLight(
    i: number,
    x: number,
    y: number,
    z: number,
    radius: number,
    color: [number, number, number],
    k: number,
  ): void {
    this.lightPos[i * 4] = x;
    this.lightPos[i * 4 + 1] = y;
    this.lightPos[i * 4 + 2] = z;
    this.lightPos[i * 4 + 3] = radius;
    this.lightCol[i * 3] = color[0] * k;
    this.lightCol[i * 3 + 1] = color[1] * k;
    this.lightCol[i * 3 + 2] = color[2] * k;
  }

  private shadowDecal(x: number, z: number, r: number, a: number): void {
    const o = this.shadows.next();
    if (o < 0) return;
    const d = this.shadows.data;
    d[o] = x;
    d[o + 1] = z;
    d[o + 2] = r;
    d[o + 3] = 0;
    d[o + 4] = 0;
    d[o + 5] = 0;
    d[o + 6] = 0;
    d[o + 7] = a;
    d[o + 8] = 0;
    d[o + 9] = 0;
  }

  private glowDecal(x: number, z: number, radius: number, col: [number, number, number], alpha: number): void {
    const o = this.glows.next();
    if (o < 0) return;
    const d = this.glows.data;
    d[o] = x;
    d[o + 1] = z;
    d[o + 2] = radius;
    d[o + 3] = 0;
    d[o + 4] = col[0];
    d[o + 5] = col[1];
    d[o + 6] = col[2];
    d[o + 7] = alpha;
    d[o + 8] = 0;
    d[o + 9] = 0;
  }

  private starDecal(
    x: number,
    z: number,
    radius: number,
    rot: number,
    col: [number, number, number],
    alpha: number,
  ): void {
    const o = this.glows.next();
    if (o < 0) return;
    const d = this.glows.data;
    d[o] = x;
    d[o + 1] = z;
    d[o + 2] = radius;
    d[o + 3] = 2;
    d[o + 4] = col[0];
    d[o + 5] = col[1];
    d[o + 6] = col[2];
    d[o + 7] = alpha;
    d[o + 8] = rot;
    d[o + 9] = 0;
  }

  private setLighting(p: WebGLProgram): void {
    const gl = this.gl;
    gl.uniform3f(this.loc(p, 'u_eye'), this.eye.x, this.eye.y, this.eye.z);
    gl.uniform3f(this.loc(p, 'u_ambient'), 0.34, 0.37, 0.58);
    gl.uniform3f(this.loc(p, 'u_sunDir'), -0.35, 0.85, 0.4);
    gl.uniform3f(this.loc(p, 'u_sunCol'), 0.48, 0.52, 0.78);
    gl.uniform4fv(this.loc(p, 'u_lightPos[0]'), this.lightPos);
    gl.uniform3fv(this.loc(p, 'u_lightCol[0]'), this.lightCol);
  }

  private drawLit(mesh: MeshVao, batch: InstanceBatch, cull: boolean): void {
    if (batch.count === 0) return;
    const gl = this.gl;
    if (cull) gl.enable(gl.CULL_FACE);
    else gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(mesh.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, batch.data.subarray(0, batch.count * INST_FLOATS), gl.DYNAMIC_DRAW);
    gl.drawElementsInstanced(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0, batch.count);
  }

  private drawDecals(batch: InstanceBatch): void {
    if (batch.count === 0) return;
    const gl = this.gl;
    gl.bindVertexArray(this.decalVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.decalBuf);
    gl.bufferData(gl.ARRAY_BUFFER, batch.data.subarray(0, batch.count * 10), gl.DYNAMIC_DRAW);
    gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, batch.count);
  }

  render(inp: ShopGLFrameInput): void {
    if (this.lost) return;
    const gl = this.gl;
    const { time: now, reduced, look, pac, ghosts, pelletsX, portals, portalFlash, trailPoints } = inp;
    this.updateCamera(now, reduced);

    this.spheres.reset();
    this.ghosts.reset();
    this.pacBatch.reset();
    this.hornsBatch.reset();
    this.dWingsBatch.reset();
    this.tailBatch.reset();
    this.haloBatch.reset();
    this.aWingsBatch.reset();
    this.azurePlumeBatch.reset();
    this.bombFuseBatch.reset();
    this.shadows.reset();
    this.glows.reset();
    this.lightPos.fill(0);
    this.lightCol.fill(0);

    // 1. Dots along Top Pac-Man corridor
    const dotCol = rgb('#ffd9a8');
    for (const px of pelletsX) {
      this.spheres.lit(px, 0.2, portals.topZ, 0, 0.23, 0.23, 0.23, dotCol, 1.0, KIND_PLAIN);
    }

    // 2. Floor glow pools under all 4 portals (left = Cyan, right = Amber-Gold)
    const cyan = rgb('#3af0ff');
    const amber = rgb('#ff9432');
    this.glowDecal(portals.leftX, portals.topZ, 1.05 + portalFlash.topLeft * 0.45, cyan, 0.55 + portalFlash.topLeft * 0.4);
    this.glowDecal(portals.rightX, portals.topZ, 1.05 + portalFlash.topRight * 0.45, amber, 0.55 + portalFlash.topRight * 0.4);
    this.glowDecal(portals.leftX, portals.botZ, 1.05 + portalFlash.botLeft * 0.45, cyan, 0.55 + portalFlash.botLeft * 0.4);
    this.glowDecal(portals.rightX, portals.botZ, 1.05 + portalFlash.botRight * 0.45, amber, 0.55 + portalFlash.botRight * 0.4);

    // 3. Pac-Man + Skin Accessories
    const pCss = pacColor(look, now);
    const pCol = rgb(pCss);
    const pacVariant = look.pac.variant;
    const variantNum =
      pacVariant === 'devil'
        ? 1
        : pacVariant === 'angel'
          ? 2
          : pacVariant === 'azure'
            ? 3
            : pacVariant === 'bomb'
              ? 4
              : 0;

    if (pac.visible) {
      const x = pac.x;
      const z = pac.z;
      const cy = 0.5 + pac.yOffset;
      const yaw = 0; // moving +X
      const sx = 0.96 * pac.sx;
      const sy = 0.96 * pac.sy;
      const sz = 0.96 * pac.sz;

      this.pacBatch.lit(x, cy, z, yaw, sx, sy, sz, pCol, 0.42, KIND_PAC, pac.mouth, variantNum);
      this.shadowDecal(x, z, 0.44 * pac.sz, 0.52);

      if (pacVariant === 'devil') {
        this.hornsBatch.lit(x, cy, z, yaw, sx, sy, sz, rgb('#9c0822'), 0.44, KIND_HORNS);
        this.dWingsBatch.lit(x, cy, z, yaw, sx, sy, sz, rgb('#bf0e29'), 0.38, KIND_WING, 0, 14, 0.3);
        this.tailBatch.lit(x, cy, z, yaw, sx, sy, sz, rgb('#d9142b'), 0.42, KIND_TAIL, 0, 12, 0.26);
        for (const side of [-1, 1]) {
          this.spheres.lit(x + 0.27 * pac.sx, cy + 0.25 * pac.sy, z + side * 0.17 * pac.sz, 0, 0.11, 0.08, 0.11, rgb('#ffe45e'), 1.35, KIND_PLAIN);
        }
        this.glowDecal(x, z, 0.95, rgb('#ff3b1f'), 0.32);
      } else if (pacVariant === 'angel') {
        const haloBob = 0.06 * Math.sin(now * 4.5);
        this.haloBatch.lit(x, cy + (0.66 + haloBob) * pac.sy, z, now * 0.9, 0.95 * pac.sx, 0.95 * pac.sy, 0.95 * pac.sz, rgb('#ffe866'), 1.3, KIND_PLAIN);
        this.aWingsBatch.lit(x, cy, z, yaw, sx, sy, sz, rgb('#fff6d6'), 0.54, KIND_ANGEL_WING, 0, 9.5, 0.28);
        for (const side of [-1, 1]) {
          this.spheres.lit(x + 0.28 * pac.sx, cy + 0.25 * pac.sy, z + side * 0.16 * pac.sz, 0, 0.1, 0.11, 0.1, rgb('#6be3ff'), 1.25, KIND_PLAIN);
        }
        this.glowDecal(x, z, 1.05, rgb('#fff2b0'), 0.34);
      } else if (pacVariant === 'azure') {
        this.azurePlumeBatch.lit(x, cy, z, yaw, sx, sy, sz, rgb('#38d8ff'), 1.38, KIND_AZURE_FLAME, 0, 13.0, 0.22);
        for (const side of [-1, 1]) {
          this.spheres.lit(x + 0.28 * pac.sx, cy + 0.24 * pac.sy, z + side * 0.16 * pac.sz, 0, 0.11, 0.095, 0.11, rgb('#eefcff'), 1.5, KIND_PLAIN);
        }
        for (let wi = 0; wi < 2; wi++) {
          const ang = now * 3.8 + wi * Math.PI;
          const ox = x + Math.cos(ang) * 0.72 * pac.sx;
          const oz = z + Math.sin(ang) * 0.72 * pac.sz;
          const oy = cy + 0.08 + 0.1 * Math.sin(now * 6.5 + wi * Math.PI);
          this.spheres.lit(ox, oy, oz, 0, 0.18, 0.24, 0.18, rgb('#38d8ff'), 1.65, KIND_PLAIN);
          this.spheres.lit(ox, oy + 0.04, oz, 0, 0.095, 0.12, 0.095, rgb('#ffffff'), 1.9, KIND_PLAIN);
          this.glowDecal(ox, oz, 0.45, rgb('#38d8ff'), 0.42);
        }
        this.glowDecal(x, z, 1.15, rgb('#29beff'), 0.4);
        this.starDecal(x, z, 0.9, now * 2.2, rgb('#a8f8ff'), 0.5);
      } else if (pacVariant === 'bomb') {
        this.bombFuseBatch.lit(x, cy, z, yaw, sx, sy, sz, rgb('#ff7b24'), 1.0, KIND_BOMB_FUSE);
        for (const side of [-1, 1]) {
          this.spheres.lit(x + 0.28 * pac.sx, cy + 0.24 * pac.sy, z + side * 0.16 * pac.sz, 0, 0.095, 0.085, 0.095, rgb('#ffae38'), 1.45, KIND_PLAIN);
        }
        const tipX = x - 0.16 * sx;
        const tipY = cy + 0.96 * sy;
        const tipZ = z - 0.04 * sz;
        const flick = 0.8 + 0.28 * Math.sin(now * 22);
        this.spheres.lit(tipX, tipY + 0.06, tipZ, 0, 0.21 * flick, 0.28 * flick, 0.21 * flick, rgb('#ff4a14'), 1.65, KIND_PLAIN);
        this.spheres.lit(tipX, tipY + 0.08, tipZ, 0, 0.11, 0.14, 0.11, rgb('#fff6b0'), 1.95, KIND_PLAIN);
        for (let si = 0; si < 2; si++) {
          const ang = now * 7 + si * Math.PI;
          this.spheres.lit(
            tipX + Math.cos(ang) * 0.18,
            tipY + 0.09 + 0.07 * Math.sin(now * 14 + si),
            tipZ + Math.sin(ang) * 0.18,
            0,
            0.075,
            0.075,
            0.075,
            rgb('#ffe266'),
            1.8,
            KIND_PLAIN,
          );
        }
        this.glowDecal(x, z, 0.98, rgb('#ff6b1a'), 0.34);
      }

      this.setLight(
        0,
        x,
        1.0,
        z,
        6.2,
        pacVariant === 'devil'
          ? rgb('#ff4d24')
          : pacVariant === 'angel'
            ? rgb('#fff2b0')
            : pacVariant === 'azure'
              ? rgb('#38d8ff')
              : pacVariant === 'bomb'
                ? rgb('#ff7b24')
                : pCol,
        1.15,
      );
    }

    // Portal Lights (Slots 1..4)
    this.setLight(1, portals.leftX, 0.85, portals.topZ, 3.6 + portalFlash.topLeft * 2, cyan, 0.85 + portalFlash.topLeft * 0.9);
    this.setLight(2, portals.rightX, 0.85, portals.topZ, 3.6 + portalFlash.topRight * 2, amber, 0.85 + portalFlash.topRight * 0.9);
    this.setLight(3, portals.leftX, 0.85, portals.botZ, 3.6 + portalFlash.botLeft * 2, cyan, 0.85 + portalFlash.botLeft * 0.9);
    this.setLight(4, portals.rightX, 0.85, portals.botZ, 3.6 + portalFlash.botRight * 2, amber, 0.85 + portalFlash.botRight * 0.9);

    // 4. Trail floor glow decals behind Pac-Man
    if (look.trail.kind !== 'none' && trailPoints.length > 0) {
      for (let i = 0; i < trailPoints.length; i++) {
        const pt = trailPoints[i];
        const fade = Math.max(0, 1 - pt.t);
        if (fade <= 0.05) continue;
        const c =
          look.trail.kind === 'rainbow'
            ? rgb(hueColor(now * 200 - i * 16, 0.6))
            : look.trail.kind === 'stars'
              ? rgb(i % 3 === 0 ? '#9be8ff' : '#fff3ad')
              : rgb(trailColor(look, i, now));
        this.glowDecal(pt.x, pt.z, 0.56 * (1 - pt.t * 0.4), c, fade * 0.34);
      }
    }

    // 5. Ghosts along Bottom Corridor
    for (const g of ghosts) {
      if (!g.visible) continue;
      const gCol = rgb(look.ghosts[g.id]);
      const cy = 0.47 + g.yOffset;
      const sx = 0.88 * g.sx;
      const sy = 0.92 * g.sy;
      const sz = 0.88 * g.sz;
      this.ghosts.lit(g.x, cy, g.z, 0, sx, sy, sz, gCol, g.id === 'slinky' ? 0.3 + (1 - g.phaseAlpha) * 0.3 : 0.24, KIND_GHOST, g.index * 1.4, 9.0);
      this.shadowDecal(g.x, g.z, 0.44 * g.sz, 0.48);

      if (g.id === 'sparky') {
        this.glowDecal(g.x, g.z, 0.8, rgb('#6be8ff'), 0.3);
        // Cute lightning antenna spikes
        for (const side of [-1, 1]) {
          this.spheres.lit(g.x + side * 0.14 * g.sx, cy + 0.52 * g.sy, g.z, 0, 0.1, 0.22, 0.1, rgb('#7eeeff'), 1.5, KIND_PLAIN);
        }
      } else if (g.id === 'slinky') {
        this.glowDecal(g.x, g.z, 0.82, rgb(look.ghosts.slinky), 0.28);
      } else if (g.id === 'chasy') {
        this.glowDecal(g.x, g.z, 0.86, rgb(look.ghosts.chasy), 0.3);
        for (const side of [-1, 1]) {
          this.spheres.lit(
            g.x - 0.08 * g.sx,
            cy + 0.49 * g.sy,
            g.z + side * 0.16 * g.sz,
            0,
            0.11 * g.sx,
            0.22 * g.sy,
            0.11 * g.sz,
            rgb('#ff7ab0'),
            1.1,
            KIND_PLAIN,
          );
        }
      } else if (g.id === 'linky') {
        this.glowDecal(g.x, g.z, 0.82, rgb(look.ghosts.linky), 0.28);
        for (const side of [-1, 1]) {
          this.spheres.lit(
            g.x - 0.04 * g.sx,
            cy + 0.5 * g.sy,
            g.z + side * 0.18 * g.sz,
            0,
            0.09 * g.sx,
            0.17 * g.sy,
            0.09 * g.sz,
            rgb('#a8ff2e'),
            1.15,
            KIND_PLAIN,
          );
        }
      } else if (g.id === 'boom') {
        this.glowDecal(g.x, g.z, 0.84, rgb(look.ghosts.boom), 0.28);
        this.spheres.lit(g.x, cy + 0.5 * g.sy, g.z, 0, 0.075 * g.sx, 0.16 * g.sy, 0.075 * g.sz, rgb('#d99a5b'), 0.4, KIND_PLAIN);
        this.spheres.lit(
          g.x + Math.sin(now * 16) * 0.03,
          cy + 0.61 * g.sy,
          g.z,
          0,
          0.1 * g.sx,
          0.1 * g.sy,
          0.1 * g.sz,
          rgb('#ff9a2e'),
          1.45,
          KIND_PLAIN,
        );
      }

      // Expressive Ghost Eyes (+X forward direction)
      const eyeH = 0.32 * g.sy * (1 - g.blink * 0.78);
      const pupH = 0.225 * g.sy * (1 - g.blink * 0.78);
      for (const s of [-1, 1]) {
        const ex = g.x + 0.29 * g.sx;
        const ez = g.z + s * 0.16 * g.sz;
        this.spheres.lit(ex, cy + 0.13 * g.sy, ez, 0, 0.25 * g.sx, eyeH, 0.25 * g.sz, [1, 1, 1], 0.55, KIND_PLAIN);
        this.spheres.lit(
          ex + 0.072 * g.sx,
          cy + (0.14 + g.lookY * 0.04) * g.sy,
          ez,
          0,
          0.17 * g.sx,
          pupH,
          0.17 * g.sz,
          rgb('#1a2cff'),
          0.1,
          KIND_PLAIN,
        );
      }
    }

    // 6. Execute WebGL2 render passes
    const wallHex = look.maze?.wall ?? inp.wallColor;
    const isRainbowMaze = look.maze ? look.maze.wall === null : false;
    const mapRgb = rgb(wallHex);
    const introSweep = reduced ? -1 : ((now * 0.45) % 1.24) - 0.12;
    const slidePhase = reduced ? 0.55 : (now * 0.22) % 1;

    gl.viewport(0, 0, this.pxW, this.pxH);
    gl.clearColor(2 / 255, 3 / 255, 15 / 255, 1);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Floor pass
    gl.useProgram(this.progs.floor);
    gl.uniformMatrix4fv(this.loc(this.progs.floor, 'u_vp'), false, this.vp);
    gl.uniform4f(this.loc(this.progs.floor, 'u_rect'), STAGE_W / 2, STAGE_H / 2, STAGE_W / 2 + 2.5, STAGE_H / 2 + 2.5);
    gl.uniform2f(this.loc(this.progs.floor, 'u_maze'), STAGE_W, STAGE_H);
    gl.uniform1f(this.loc(this.progs.floor, 'u_time'), now);
    gl.uniform1f(this.loc(this.progs.floor, 'u_fright'), isRainbowMaze ? 0.85 : 0);
    gl.uniform1f(this.loc(this.progs.floor, 'u_flash'), 0);
    gl.uniform1f(this.loc(this.progs.floor, 'u_intro'), introSweep);
    gl.uniform1f(this.loc(this.progs.floor, 'u_beaconDim'), 1);
    gl.uniform3f(this.loc(this.progs.floor, 'u_mapColor'), mapRgb[0], mapRgb[1], mapRgb[2]);
    gl.uniform1f(this.loc(this.progs.floor, 'u_slidePhase'), slidePhase);
    gl.uniform4f(this.loc(this.progs.floor, 'u_spotlight'), 0, 0, 1, -1);
    this.setLighting(this.progs.floor);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.decalVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);

    // Shadows
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.progs.decal);
    gl.uniformMatrix4fv(this.loc(this.progs.decal, 'u_vp'), false, this.vp);
    gl.uniform4f(this.loc(this.progs.decal, 'u_spotlight'), 0, 0, 1, -1);
    gl.disable(gl.CULL_FACE);
    this.drawDecals(this.shadows);

    // Lit walls & entities
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.useProgram(this.progs.lit);
    gl.uniformMatrix4fv(this.loc(this.progs.lit, 'u_vp'), false, this.vp);
    gl.uniform1f(this.loc(this.progs.lit, 'u_time'), now);
    gl.uniform1f(this.loc(this.progs.lit, 'u_fright'), isRainbowMaze ? 0.85 : 0);
    gl.uniform1f(this.loc(this.progs.lit, 'u_flash'), 0);
    gl.uniform1f(this.loc(this.progs.lit, 'u_intro'), introSweep);
    gl.uniform1f(this.loc(this.progs.lit, 'u_mazeH'), STAGE_H);
    gl.uniform1f(this.loc(this.progs.lit, 'u_beaconDim'), 1);
    gl.uniform3f(this.loc(this.progs.lit, 'u_mapColor'), mapRgb[0], mapRgb[1], mapRgb[2]);
    gl.uniform4f(this.loc(this.progs.lit, 'u_spotlight'), 0, 0, 1, -1);
    this.setLighting(this.progs.lit);

    // Single instanced wall mesh
    writeTRS(this.wallInst, 0, 0, 0, 0, 0, 1, 1, 1);
    this.wallInst[16] = mapRgb[0];
    this.wallInst[17] = mapRgb[1];
    this.wallInst[18] = mapRgb[2];
    this.wallInst[19] = 0;
    this.wallInst[20] = KIND_WALL;
    this.wallInst[21] = 0;
    this.wallInst[22] = 0;
    this.wallInst[23] = 0;
    gl.enable(gl.CULL_FACE);
    gl.bindVertexArray(this.walls.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.wallInstBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.wallInst, gl.DYNAMIC_DRAW);
    gl.drawElementsInstanced(gl.TRIANGLES, this.walls.indexCount, gl.UNSIGNED_SHORT, 0, 1);

    this.drawLit(this.sphere, this.spheres, true);
    this.drawLit(this.ghost, this.ghosts, true);
    this.drawLit(this.sphere, this.pacBatch, false);
    this.drawLit(this.devilHorns, this.hornsBatch, true);
    this.drawLit(this.devilWings, this.dWingsBatch, false);
    this.drawLit(this.devilTail, this.tailBatch, true);
    this.drawLit(this.angelHalo, this.haloBatch, true);
    this.drawLit(this.angelWings, this.aWingsBatch, false);
    this.drawLit(this.azurePlume, this.azurePlumeBatch, false);
    this.drawLit(this.bombFuse, this.bombFuseBatch, false);

    // Additive floor glows
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.progs.decal);
    gl.disable(gl.CULL_FACE);
    this.drawDecals(this.glows);

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    gl.flush();
  }

  dispose(): void {
    const gl = this.gl;
    for (const p of Object.values(this.progs)) gl.deleteProgram(p);
    for (const m of [
      this.walls,
      this.sphere,
      this.ghost,
      this.devilHorns,
      this.devilWings,
      this.devilTail,
      this.angelHalo,
      this.angelWings,
      this.azurePlume,
      this.bombFuse,
    ]) {
      gl.deleteVertexArray(m.vao);
      for (const b of m.buffers) gl.deleteBuffer(b);
    }
    gl.deleteVertexArray(this.decalVao);
    for (const b of [this.instBuf, this.wallInstBuf, this.decalBuf, this.quadVbo, this.quadIbo]) {
      gl.deleteBuffer(b);
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
