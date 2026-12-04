import { Look, defaultLook, hueColor, pacColor, trailColor } from '../../cosmetics/Look';
import { Effects, TRAIL_LEN } from '../../effects/Effects';
import { DX, DY, Direction } from '../../game/Direction';
import { Game } from '../../game/Game';
import {
  CUBE_HALF,
  CUBE_SIZE,
  FACE_BASES,
  Vec3,
  cubeDistSq,
  cubeEntityAxes,
  cubeFaceOf,
  cubePoint3D,
  cubeScreenDirToFaceDir,
} from '../../maps/CubeNet';
import { DOT_DOT, DOT_INFECTED, DOT_PELLET, DOT_PELLET_FROZEN } from '../../maps/Maze';
import { Renderer } from '../CanvasRenderer';
import { drawFreezeTimerIcon } from '../FreezeTimerArt';
import { drawGhostEmote } from '../GhostEmoteArt';
import { drawPixelExplosion } from '../PixelExplosion';
import { drawBeaconFire2D, drawWispIcon } from '../WispArt';
import { drawStar4 } from '../drawPacSkin';
import { CHAIN_COLORS } from '../palette';
import { CameraRig, easeOutCubic, FOV_Y } from './CameraRig';
import {
  Quat,
  basisToQuat,
  quatToBasis,
  rotateVecShortestArc,
  slerpQuat,
  writeBasisTRS,
  writeTRS,
} from './Mat4';
import {
  angelHaloMesh,
  angelWingsMesh,
  azurePlumeMesh,
  BEACON_COLUMN_FIRE_Y,
  bombFuseMesh,
  buildCubeMazeMesh,
  buildMazeMesh,
  devilHornsMesh,
  devilTailMesh,
  devilWingsMesh,
  FLOATS_PER_VERTEX,
  ghostBodyMesh,
  ionicPillarMesh,
  quadMesh,
  sphereMesh,
  WALL_HEIGHT,
} from './Meshes';
import {
  BLUR_FS,
  BRIGHT_FS,
  COMPOSITE_FS,
  DECAL_FS,
  DECAL_VS,
  FLOOR_FS,
  FLOOR_VS,
  LIT_FS,
  LIT_VS,
  MAX_LIGHTS,
  POINT_FS,
  POINT_VS,
  POST_VS,
} from './shaders';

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
const KIND_PILLAR = 9;
const KIND_BOMB_FUSE = 10;
const CLEAR: [number, number, number] = [2 / 255, 3 / 255, 15 / 255];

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

  litBasis(
    px: number,
    py: number,
    pz: number,
    r: readonly [number, number, number],
    u: readonly [number, number, number],
    f: readonly [number, number, number],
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
    writeBasisTRS(
      this.data,
      o,
      px,
      py,
      pz,
      r[0],
      r[1],
      r[2],
      u[0],
      u[1],
      u[2],
      f[0],
      f[1],
      f[2],
      sx,
      sy,
      sz,
    );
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

interface RenderTargets {
  msaaFbo: WebGLFramebuffer;
  msaaColor: WebGLRenderbuffer;
  msaaDepth: WebGLRenderbuffer;
  resolveFbo: WebGLFramebuffer;
  resolveTex: WebGLTexture;
  bloomFbo: [WebGLFramebuffer, WebGLFramebuffer];
  bloomTex: [WebGLTexture, WebGLTexture];
  bw: number;
  bh: number;
}

export class GLRenderer implements Renderer {
  onContextLost: (() => void) | null = null;
  autoDowngraded = false;
  adaptive = true;

  private readonly gl: WebGL2RenderingContext;
  private readonly octx: CanvasRenderingContext2D;
  private game: Game | null = null;
  private fx: Effects | null = null;
  private look: Look = defaultLook();
  private ghostEmotes = true;
  private lost = false;
  private cssW = 560;
  private cssH = 620;
  private dpr = 1;
  private low = false;
  private pxW = 1;
  private pxH = 1;
  private readonly rig = new CameraRig();
  private readonly pose = { ox: 0, oz: 0, zoom: 1, tilt: 0, yaw: 0, roll: 0 };
  private followX = 0;
  private followZ = 0;
  private lastNow = -1;
  private slowFrames = 0;
  private cubeSpinRoll = 0;
  private cubeRollVel = 0;
  private cubeYawWob = 0;
  private cubePitchWob = 0;
  private cubeZoomCur = 1;
  private cubeWalk = 0;
  private cubeWalkSpeed = 0;
  private cubeLastPx = 0;
  private cubeLastPy = 0;
  private cubeTrackInit = false;
  private cubeFaceTracked = 0;
  private readonly cubeTargetR: Vec3 = [1, 0, 0];
  private readonly cubeTargetU: Vec3 = [0, 1, 0];
  private readonly cubeTargetB: Vec3 = [0, 0, 1];
  private readonly cubeTargetQuat: Quat = [0, 0, 0, 1];
  private readonly cubeSmoothQuat: Quat = [0, 0, 0, 1];
  private readonly cubeCurQuat: Quat = [0, 0, 0, 1];
  private readonly cubeBaseR: Vec3 = [1, 0, 0];
  private readonly cubeBaseU: Vec3 = [0, 1, 0];
  private readonly cubeBaseB: Vec3 = [0, 0, 1];

  private progs!: {
    lit: WebGLProgram;
    floor: WebGLProgram;
    decal: WebGLProgram;
    points: WebGLProgram;
    bright: WebGLProgram;
    blur: WebGLProgram;
    comp: WebGLProgram;
  };
  private uni = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private sphere!: MeshVao;
  private ghost!: MeshVao;
  private devilHorns!: MeshVao;
  private devilWings!: MeshVao;
  private devilTail!: MeshVao;
  private angelHalo!: MeshVao;
  private angelWings!: MeshVao;
  private azurePlume!: MeshVao;
  private ionicPillar!: MeshVao;
  private bombFuse!: MeshVao;
  private maze: MeshVao | null = null;
  private lastWallVersion = -1;
  private decalVao!: WebGLVertexArrayObject;
  private pointsVao!: WebGLVertexArrayObject;
  private emptyVao!: WebGLVertexArrayObject;
  private instBuf!: WebGLBuffer;
  private decalBuf!: WebGLBuffer;
  private pointBuf!: WebGLBuffer;
  private quadVbo!: WebGLBuffer;
  private quadIbo!: WebGLBuffer;
  private targets: RenderTargets | null = null;

  private readonly spheres = new InstanceBatch(1800);
  private readonly ghosts = new InstanceBatch(8);
  private readonly pacBatch = new InstanceBatch(2);
  private readonly hornsBatch = new InstanceBatch(2);
  private readonly dWingsBatch = new InstanceBatch(2);
  private readonly tailBatch = new InstanceBatch(2);
  private readonly haloBatch = new InstanceBatch(2);
  private readonly aWingsBatch = new InstanceBatch(2);
  private readonly azurePlumeBatch = new InstanceBatch(2);
  private readonly pillarBatch = new InstanceBatch(2);
  private readonly bombFuseBatch = new InstanceBatch(2);
  private readonly shadows = new InstanceBatch(16, 18);
  private readonly glows = new InstanceBatch(360, 18);
  private readonly pointData = new Float32Array(1024 * 8);
  private pointCount = 0;
  private readonly lightPos = new Float32Array(MAX_LIGHTS * 4);
  private readonly lightCol = new Float32Array(MAX_LIGHTS * 3);
  private readonly proj = { x: 0, y: 0, scale: 0, visible: false };
  private readonly projA = { x: 0, y: 0, scale: 0, visible: false };
  private readonly projB = { x: 0, y: 0, scale: 0, visible: false };
  private readonly tmpP: Vec3 = [0, 0, 0];
  private readonly tmpN: Vec3 = [0, 0, 0];
  private readonly tmpR: Vec3 = [0, 0, 0];
  private readonly tmpU: Vec3 = [0, 0, 0];
  private readonly tmpF: Vec3 = [0, 0, 0];
  private readonly tmpTU: Vec3 = [0, 0, 0];
  private readonly tmpTN: Vec3 = [0, 0, 0];
  private readonly tmpTV: Vec3 = [0, 0, 0];

  static isSupported(): boolean {
    try {
      const c = document.createElement('canvas');
      return !!c.getContext('webgl2');
    } catch {
      return false;
    }
  }

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly overlay: HTMLCanvasElement,
  ) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 is not available in this browser');
    const o = overlay.getContext('2d');
    if (!o) throw new Error('Canvas 2D is not available in this browser');
    this.gl = gl;
    this.octx = o;

    const q = new URLSearchParams(location.search).get('quality');
    if (q === 'low') this.low = true;
    if (q === 'high') this.adaptive = false;

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      this.onContextLost?.();
    });

    this.initGl();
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

  private initGl(): void {
    const gl = this.gl;
    this.progs = {
      lit: this.compile(LIT_VS, LIT_FS, 'lit'),
      floor: this.compile(FLOOR_VS, FLOOR_FS, 'floor'),
      decal: this.compile(DECAL_VS, DECAL_FS, 'decal'),
      points: this.compile(POINT_VS, POINT_FS, 'points'),
      bright: this.compile(POST_VS, BRIGHT_FS, 'bright'),
      blur: this.compile(POST_VS, BLUR_FS, 'blur'),
      comp: this.compile(POST_VS, COMPOSITE_FS, 'composite'),
    };
    this.instBuf = gl.createBuffer()!;
    this.decalBuf = gl.createBuffer()!;
    this.pointBuf = gl.createBuffer()!;
    this.sphere = this.makeMeshVao(sphereMesh(), this.instBuf);
    this.ghost = this.makeMeshVao(ghostBodyMesh(), this.instBuf);
    this.devilHorns = this.makeMeshVao(devilHornsMesh(), this.instBuf);
    this.devilWings = this.makeMeshVao(devilWingsMesh(), this.instBuf);
    this.devilTail = this.makeMeshVao(devilTailMesh(), this.instBuf);
    this.angelHalo = this.makeMeshVao(angelHaloMesh(), this.instBuf);
    this.angelWings = this.makeMeshVao(angelWingsMesh(), this.instBuf);
    this.azurePlume = this.makeMeshVao(azurePlumeMesh(), this.instBuf);
    this.ionicPillar = this.makeMeshVao(ionicPillarMesh(), this.instBuf);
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
    const ds = 18 * 4;
    const attr = (i: number, n: number, off: number) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, ds, off);
      gl.vertexAttribDivisor(i, 1);
    };
    attr(1, 4, 0);
    attr(2, 4, 16);
    attr(3, 4, 32);
    attr(4, 4, 48);
    attr(5, 2, 64);

    this.pointsVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.pointsVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);

    this.emptyVao = gl.createVertexArray()!;
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  private makeMeshVao(mesh: { vertices: Float32Array; indices: Uint16Array }, instBuf: WebGLBuffer): MeshVao {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
    const stride = FLOATS_PER_VERTEX * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);
    const ibo = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    const is = INST_FLOATS * 4;
    for (let k = 0; k < 4; k++) {
      gl.enableVertexAttribArray(3 + k);
      gl.vertexAttribPointer(3 + k, 4, gl.FLOAT, false, is, k * 16);
      gl.vertexAttribDivisor(3 + k, 1);
    }
    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 4, gl.FLOAT, false, is, 64);
    gl.vertexAttribDivisor(7, 1);
    gl.enableVertexAttribArray(8);
    gl.vertexAttribPointer(8, 4, gl.FLOAT, false, is, 80);
    gl.vertexAttribDivisor(8, 1);
    gl.bindVertexArray(null);
    return { vao, indexCount: mesh.indices.length, buffers: [vbo, ibo] };
  }

  private buildMaze(): void {
    const gl = this.gl;
    if (this.maze) {
      for (const b of this.maze.buffers) gl.deleteBuffer(b);
      gl.deleteVertexArray(this.maze.vao);
      this.maze = null;
    }
    if (!this.game) return;
    const buf = gl.createBuffer()!;
    const batch = new InstanceBatch(1);
    batch.lit(0, 0, 0, 0, 1, 1, 1, this.look.maze?.wallGl ?? this.game.rules.info.wallGl, 0, KIND_WALL);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, batch.data, gl.STATIC_DRAW);
    const meshData = this.game.maze.isCube
      ? buildCubeMazeMesh(this.game.maze)
      : buildMazeMesh(this.game.maze);
    const mv = this.makeMeshVao(meshData, buf);
    mv.buffers.push(buf);
    this.maze = mv;
    this.lastWallVersion = this.game.maze.wallVersion;
  }

  private buildTargets(): void {
    const gl = this.gl;
    this.freeTargets();
    const w = this.pxW;
    const h = this.pxH;
    if (this.low || w < 8 || h < 8) return;
    try {
      const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
      const msaaFbo = gl.createFramebuffer()!;
      const msaaColor = gl.createRenderbuffer()!;
      const msaaDepth = gl.createRenderbuffer()!;
      gl.bindRenderbuffer(gl.RENDERBUFFER, msaaColor);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h);
      gl.bindRenderbuffer(gl.RENDERBUFFER, msaaDepth);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, msaaFbo);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msaaColor);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, msaaDepth);
      const ok1 = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;

      const tex = (tw: number, th: number) => {
        const t = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return t;
      };
      const fboFor = (t: WebGLTexture) => {
        const f = gl.createFramebuffer()!;
        gl.bindFramebuffer(gl.FRAMEBUFFER, f);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        return { fbo: f, ok: gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE };
      };

      const resolveTex = tex(w, h);
      const r = fboFor(resolveTex);
      const bw = Math.max(2, w >> 1);
      const bh = Math.max(2, h >> 1);
      const bt0 = tex(bw, bh);
      const bt1 = tex(bw, bh);
      const b0 = fboFor(bt0);
      const b1 = fboFor(bt1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      if (!(ok1 && r.ok && b0.ok && b1.ok) || gl.getError() !== gl.NO_ERROR) {
        this.targets = {
          msaaFbo,
          msaaColor,
          msaaDepth,
          resolveFbo: r.fbo,
          resolveTex,
          bloomFbo: [b0.fbo, b1.fbo],
          bloomTex: [bt0, bt1],
          bw,
          bh,
        };
        this.freeTargets();
        return;
      }
      this.targets = {
        msaaFbo,
        msaaColor,
        msaaDepth,
        resolveFbo: r.fbo,
        resolveTex,
        bloomFbo: [b0.fbo, b1.fbo],
        bloomTex: [bt0, bt1],
        bw,
        bh,
      };
    } catch {
      this.freeTargets();
    }
  }

  private freeTargets(): void {
    const t = this.targets;
    if (!t) return;
    const gl = this.gl;
    gl.deleteFramebuffer(t.msaaFbo);
    gl.deleteRenderbuffer(t.msaaColor);
    gl.deleteRenderbuffer(t.msaaDepth);
    gl.deleteFramebuffer(t.resolveFbo);
    gl.deleteTexture(t.resolveTex);
    for (const f of t.bloomFbo) gl.deleteFramebuffer(f);
    for (const x of t.bloomTex) gl.deleteTexture(x);
    this.targets = null;
  }

  private resetCubeCameraBasis(snap = true): void {
    this.cubeFaceTracked = 0;
    this.cubeTargetR[0] = 1;
    this.cubeTargetR[1] = 0;
    this.cubeTargetR[2] = 0;
    this.cubeTargetU[0] = 0;
    this.cubeTargetU[1] = 1;
    this.cubeTargetU[2] = 0;
    this.cubeTargetB[0] = 0;
    this.cubeTargetB[1] = 0;
    this.cubeTargetB[2] = 1;
    this.cubeTargetQuat[0] = 0;
    this.cubeTargetQuat[1] = 0;
    this.cubeTargetQuat[2] = 0;
    this.cubeTargetQuat[3] = 1;
    if (snap) {
      this.cubeSmoothQuat[0] = 0;
      this.cubeSmoothQuat[1] = 0;
      this.cubeSmoothQuat[2] = 0;
      this.cubeSmoothQuat[3] = 1;
      this.cubeCurQuat[0] = 0;
      this.cubeCurQuat[1] = 0;
      this.cubeCurQuat[2] = 0;
      this.cubeCurQuat[3] = 1;
      this.followX = 0;
      this.followZ = 0;
      this.cubeYawWob = 0;
      this.cubePitchWob = 0;
      this.cubeRollVel = 0;
      this.cubeZoomCur = 1.02;
    }
  }

  attach(game: Game): void {
    this.game = game;
    this.cubeSpinRoll = 0;
    this.cubeWalk = 0;
    this.cubeWalkSpeed = 0;
    this.cubeTrackInit = false;
    this.resetCubeCameraBasis(true);
    this.buildMaze();
    this.layout();
  }

  setEffects(fx: Effects): void {
    this.fx = fx;
  }

  setLook(look: Look): void {
    this.look = look;
    if (this.game) this.buildMaze();
  }

  setGhostEmotes(enabled: boolean): void {
    this.ghostEmotes = enabled;
  }

  resize(w: number, h: number): void {
    this.cssW = Math.max(50, Math.floor(w));
    this.cssH = Math.max(50, Math.floor(h));
    this.layout();
  }

  setLowQuality(low: boolean): void {
    if (this.low === low) return;
    this.low = low;
    this.layout();
  }

  private layout(): void {
    let dpr = this.low ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const maxPixels = this.low ? 9e5 : 26e5;
    while (dpr > 0.5 && this.cssW * this.cssH * dpr * dpr > maxPixels) dpr -= 0.25;
    this.dpr = dpr;
    this.pxW = Math.max(2, Math.round(this.cssW * dpr));
    this.pxH = Math.max(2, Math.round(this.cssH * dpr));
    for (const c of [this.canvas, this.overlay]) {
      c.style.width = `${this.cssW}px`;
      c.style.height = `${this.cssH}px`;
    }
    this.canvas.width = this.pxW;
    this.canvas.height = this.pxH;
    this.overlay.width = Math.round(this.cssW * Math.min(window.devicePixelRatio || 1, 2));
    this.overlay.height = Math.round(this.cssH * Math.min(window.devicePixelRatio || 1, 2));
    const m = this.game?.maze;
    this.rig.configure({
      cols: m?.width ?? 28,
      rows: m?.height ?? 31,
      top: WALL_HEIGHT + 0.5,
      aspect: this.cssW / this.cssH,
      isCube: m?.isCube,
    });
    this.buildTargets();
  }

  dispose(): void {
    this.freeTargets();
    this.lastWallVersion = -1;
    this.game = null;
    this.fx = null;
  }

  mapCubeInput(screenDir: Direction, game: Game): Direction {
    const face = cubeFaceOf(game.player.x);
    const c = Math.cos(this.cubeSpinRoll);
    const s = Math.sin(this.cubeSpinRoll);
    const r = this.cubeTargetR;
    const u = this.cubeTargetU;
    const camRight: Vec3 = [r[0] * c + u[0] * s, r[1] * c + u[1] * s, r[2] * c + u[2] * s];
    const camUp: Vec3 = [u[0] * c - r[0] * s, u[1] * c - r[1] * s, u[2] * c - r[2] * s];
    return cubeScreenDirToFaceDir(screenDir, face, camRight, camUp);
  }

  private computePose(game: Game, alpha: number, now: number, dt: number): void {
    const fx = this.fx;
    const reduced = !!fx?.reduced;
    const cam = fx ? fx.camera() : { ox: 0, oy: 0, scale: 1 };
    const cols = game.maze.width;
    const rows = game.maze.height;
    const p = game.player;
    const motion = reduced ? 0 : 1;
    const prog = game.phaseProgress;

    if (game.maze.isCube) {
      const [px, py] = this.pos(p, alpha, cols, true);
      const nextFace = cubeFaceOf(p.x);
      if (nextFace !== this.cubeFaceTracked) {
        if (nextFace === 0 && Math.abs(p.x - p.prevX) > 4) {
          this.resetCubeCameraBasis(false);
        } else {
          const nFrom = FACE_BASES[this.cubeFaceTracked].n;
          const nTo = FACE_BASES[nextFace].n;
          rotateVecShortestArc(this.cubeTargetR[0], this.cubeTargetR[1], this.cubeTargetR[2], nFrom, nTo, this.cubeTargetR);
          rotateVecShortestArc(this.cubeTargetU[0], this.cubeTargetU[1], this.cubeTargetU[2], nFrom, nTo, this.cubeTargetU);
          this.cubeTargetB[0] = nTo[0];
          this.cubeTargetB[1] = nTo[1];
          this.cubeTargetB[2] = nTo[2];

          // Re-orthonormalize: R = normalize(U x B), U = B x R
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
          basisToQuat(R, U, B, this.cubeTargetQuat);
        }
        this.cubeFaceTracked = nextFace;
      }

      if (!this.cubeTrackInit) {
        this.cubeLastPx = px;
        this.cubeLastPy = py;
        this.cubeTrackInit = true;
      } else {
        const dSq = cubeDistSq(this.cubeLastPx, this.cubeLastPy, px, py);
        if (dSq < 16) {
          const step = Math.sqrt(dSq);
          this.cubeWalk += step;
          const instSpeed = dt > 1e-4 ? Math.min(20, step / dt) : 0;
          this.cubeWalkSpeed += (instSpeed - this.cubeWalkSpeed) * (1 - Math.exp(-5.5 * dt));
        }
        this.cubeLastPx = px;
        this.cubeLastPy = py;
      }

      // Two-stage cascaded SLERP yields smooth C^1 ease-in and ease-out on every face turn
      slerpQuat(this.cubeSmoothQuat, this.cubeTargetQuat, 1 - Math.exp(-5.4 * dt), this.cubeSmoothQuat);
      slerpQuat(this.cubeCurQuat, this.cubeSmoothQuat, 1 - Math.exp(-6.8 * dt), this.cubeCurQuat);
      quatToBasis(this.cubeCurQuat, this.cubeBaseR, this.cubeBaseU, this.cubeBaseB);

      const cubeMul = reduced ? 0.15 : 1;
      const spinScale = game.phase === 'playing' ? 1 : game.phase === 'ready' ? 0.45 : 0.25;
      const targetRollVel = (0.22 + 0.08 * Math.sin(now * 0.26) + 0.045 * Math.cos(now * 0.17)) * cubeMul * spinScale;
      this.cubeRollVel += (targetRollVel - this.cubeRollVel) * (1 - Math.exp(-3.0 * dt));
      this.cubeSpinRoll += this.cubeRollVel * dt;

      const cr = Math.cos(this.cubeSpinRoll);
      const sr = Math.sin(this.cubeSpinRoll);
      const bR = this.cubeBaseR;
      const bU = this.cubeBaseU;
      const bB = this.cubeBaseB;
      const sRx = bR[0] * cr + bU[0] * sr;
      const sRy = bR[1] * cr + bU[1] * sr;
      const sRz = bR[2] * cr + bU[2] * sr;
      const sUx = bU[0] * cr - bR[0] * sr;
      const sUy = bU[1] * cr - bR[1] * sr;
      const sUz = bU[2] * cr - bR[2] * sr;

      const walkNorm = Math.min(1, this.cubeWalkSpeed / 6);
      const targetYawWob = (0.20 * Math.sin(now * 0.42 + this.cubeWalk * 0.075) + 0.06 * Math.cos(now * 0.23)) * cubeMul;
      const targetPitchWob = (0.17 * Math.cos(now * 0.34 + this.cubeWalk * 0.065) - 0.05) * cubeMul;
      const wobK = 1 - Math.exp(-3.6 * dt);
      this.cubeYawWob += (targetYawWob - this.cubeYawWob) * wobK;
      this.cubePitchWob += (targetPitchWob - this.cubePitchWob) * wobK;

      let exDir = bB[0] + sRx * Math.sin(this.cubeYawWob) + sUx * Math.sin(this.cubePitchWob);
      let eyDir = bB[1] + sRy * Math.sin(this.cubeYawWob) + sUy * Math.sin(this.cubePitchWob);
      let ezDir = bB[2] + sRz * Math.sin(this.cubeYawWob) + sUz * Math.sin(this.cubePitchWob);
      const edl = Math.hypot(exDir, eyDir, ezDir) || 1;
      exDir /= edl;
      eyDir /= edl;
      ezDir /= edl;

      const p3 = cubePoint3D(px, py, 0.45);
      const pProjR = p3[0] * sRx + p3[1] * sRy + p3[2] * sRz;
      const pProjU = p3[0] * sUx + p3[1] * sUy + p3[2] * sUz;
      const goalOx = (pProjR * 0.16 + Math.sin(this.cubeWalk * 0.34) * 0.62 * walkNorm) * cubeMul;
      const goalOy = (pProjU * 0.16 + Math.cos(this.cubeWalk * 0.28) * 0.58 * walkNorm) * cubeMul;
      const k = 1 - Math.exp(-3.0 * dt);
      this.followX += (goalOx - this.followX) * k;
      this.followZ += (goalOy - this.followZ) * k;

      const tx = sRx * (this.followX + cam.ox) + sUx * (this.followZ + cam.oy);
      const ty = sRy * (this.followX + cam.ox) + sUy * (this.followZ + cam.oy);
      const tz = sRz * (this.followX + cam.ox) + sUz * (this.followZ + cam.oy);

      let targetZoom = 1.02 + 0.03 * Math.sin(this.cubeWalk * 0.26 + now * 0.28) * cubeMul;
      if (motion) {
        if (game.phase === 'ready') targetZoom *= 1 + 0.38 * (1 - easeOutCubic(prog));
        else if (game.phase === 'dying') targetZoom *= 1 - 0.12 * Math.sin(Math.min(1, prog) * Math.PI * 0.5);
        else if (game.phase === 'levelClear') targetZoom *= 1 + 0.14 * Math.sin(prog * Math.PI);
        else if (game.phase === 'gameOver') targetZoom *= 1 + 0.07 * Math.min(1, prog + 0.2);
      }
      this.cubeZoomCur += (targetZoom - this.cubeZoomCur) * (1 - Math.exp(-4.5 * dt));
      const zoom = (1 / cam.scale) * this.cubeZoomCur;

      const dist = this.rig.baseDistance * zoom;
      const ex = tx + exDir * dist;
      const ey = ty + eyDir * dist;
      const ez = tz + ezDir * dist;
      const dotUD = sUx * exDir + sUy * eyDir + sUz * ezDir;
      const upx = sUx - exDir * dotUD;
      const upy = sUy - eyDir * dotUD;
      const upz = sUz - ezDir * dotUD;
      this.rig.updateCube(ex, ey, ez, tx, ty, tz, upx, upy, upz);
      return;
    }

    const tx = (p.x - cols / 2) * 0.11 * motion;
    const tz = (p.y - rows / 2) * 0.09 * motion;
    let zoom = 1 / cam.scale;
    let tilt = 0;
    let yaw = (0.022 * Math.sin(now * 0.35) + this.followX * 0.014) * motion;
    const roll = 0;

    const k = 1 - Math.exp(-3.4 * dt);
    this.followX += (tx - this.followX) * k;
    this.followZ += (tz - this.followZ) * k;

    if (motion) {
      switch (game.phase) {
        case 'ready': {
          const e = 1 - easeOutCubic(prog);
          zoom *= 1 + 0.42 * e;
          tilt += 0.52 * e;
          yaw += 0.48 * e;
          break;
        }
        case 'dying': {
          const e = Math.sin(Math.min(1, prog) * Math.PI * 0.5);
          zoom *= 1 - 0.15 * e;
          tilt += 0.13 * e;
          break;
        }
        case 'levelClear':
          yaw += Math.sin(prog * Math.PI) * 0.34;
          tilt -= Math.sin(prog * Math.PI) * 0.14;
          zoom *= 1 + 0.16 * Math.sin(prog * Math.PI);
          break;
        case 'gameOver':
          zoom *= 1 + 0.08 * Math.min(1, prog + 0.2);
          yaw += 0.08 * Math.sin(now * 0.5);
          break;
        default:
          break;
      }
    }

    this.pose.ox = cam.ox + this.followX;
    this.pose.oz = cam.oy + this.followZ;
    this.pose.zoom = zoom;
    this.pose.tilt = tilt;
    this.pose.yaw = yaw;
    this.pose.roll = roll;
    this.rig.update(this.pose);
  }

  private pos(
    m: { x: number; y: number; prevX: number; prevY: number; crossedThisTick?: unknown },
    alpha: number,
    width: number,
    isCube = false,
  ): [number, number] {
    if (isCube && (m.crossedThisTick || cubeFaceOf(m.x) !== cubeFaceOf(m.prevX))) {
      return [m.x, m.y];
    }
    if (Math.abs(m.x - m.prevX) > width / 2) return [m.x, m.y];
    return [m.prevX + (m.x - m.prevX) * alpha, m.prevY + (m.y - m.prevY) * alpha];
  }

  private setLight(i: number, x: number, y: number, z: number, radius: number, color: [number, number, number], k: number): void {
    this.lightPos[i * 4] = x;
    this.lightPos[i * 4 + 1] = y;
    this.lightPos[i * 4 + 2] = z;
    this.lightPos[i * 4 + 3] = radius;
    this.lightCol[i * 3] = color[0] * k;
    this.lightCol[i * 3 + 1] = color[1] * k;
    this.lightCol[i * 3 + 2] = color[2] * k;
  }

  private buildScene(game: Game, alpha: number, now: number): void {
    const fx = this.fx;
    const maze = game.maze;
    const isCube = maze.isCube;
    const sph = this.spheres;
    const gh = this.ghosts;
    const pac = this.pacBatch;
    const sh = this.shadows;
    const gl_ = this.glows;

    sph.reset();
    gh.reset();
    pac.reset();
    this.hornsBatch.reset();
    this.dWingsBatch.reset();
    this.tailBatch.reset();
    this.haloBatch.reset();
    this.aWingsBatch.reset();
    this.azurePlumeBatch.reset();
    this.pillarBatch.reset();
    this.bombFuseBatch.reset();
    sh.reset();
    gl_.reset();
    this.lightPos.fill(0);
    this.lightCol.fill(0);

    const pt3 = (wx: number, wy: number, h: number): Vec3 => {
      if (isCube) return cubePoint3D(wx, wy, h, this.tmpP);
      this.tmpP[0] = wx;
      this.tmpP[1] = h;
      this.tmpP[2] = wy;
      return this.tmpP;
    };

    const dotCol = rgb('#ffd9a8');
    const pelCol = rgb('#fff2c8');
    const infCol = rgb('#6dff3b');
    const pulse = 0.85 + 0.16 * Math.sin(now * 7.5);

    for (let r = 0; r < maze.height; r++) {
      for (let c = 0; c < maze.width; c++) {
        const d = maze.dotAt(c, r);
        if (d === DOT_DOT) {
          const p = pt3(c + 0.5, r + 0.5, 0.17);
          sph.lit(p[0], p[1], p[2], 0, 0.21, 0.21, 0.21, dotCol, 0.95, KIND_PLAIN);
        } else if (d === DOT_INFECTED) {
          const s = 0.3 * (1 + 0.25 * Math.sin(now * 9 + c + r));
          const p = pt3(c + 0.5, r + 0.5, 0.2);
          sph.lit(p[0], p[1], p[2], 0, s, s, s, infCol, 1.2, KIND_PLAIN);
        } else if (d === DOT_PELLET) {
          const s = 0.6 * pulse;
          const p = pt3(c + 0.5, r + 0.5, 0.3 + 0.045 * Math.sin(now * 5 + c));
          sph.lit(p[0], p[1], p[2], 0, s, s, s, pelCol, 1.45, KIND_PLAIN);
          this.glowDecal(c + 0.5, r + 0.5, 0.92 * pulse, pelCol, 0.48, isCube);
        } else if (d === DOT_PELLET_FROZEN) {
          const frostCol = rgb('#5ce4ff');
          const prog = maze.frozenProgress(c, r);
          const p = pt3(c + 0.5, r + 0.5, 0.3);
          sph.lit(p[0], p[1], p[2], 0, 0.56, 0.56, 0.56, frostCol, 1.25, KIND_PLAIN);
          this.glowDecal(c + 0.5, r + 0.5, 0.88, frostCol, 0.42, isCube);
          this.ringDecal(c + 0.5, r + 0.5, 0.45 + 0.18 * prog, 0.09, rgb('#c8f9ff'), 0.85, isCube);
        }
      }
    }

    if (!isCube) {
      for (let r = 0; r < maze.height; r++) {
        if (!maze.isTunnelRow(r)) continue;
        const pCol = rgb('#37e6ff');
        const a = 0.28 + 0.14 * Math.sin(now * 5);
        this.glowDecal(0.3, r + 0.5, 0.95, pCol, a, false);
        this.glowDecal(maze.width - 0.3, r + 0.5, 0.95, pCol, a, false);
      }
    }

    if (game.fruit) {
      const f = game.fruit;
      const col = rgb(FRUIT_COLORS[f.name] ?? '#ff9bf2');
      const h = 0.4 + Math.sin(now * 5) * 0.06;
      if (isCube) {
        cubeEntityAxes(f.x, f.y, 0, this.tmpTU, this.tmpTN, this.tmpTV);
        const fp = cubePoint3D(f.x, f.y, h, this.tmpP);
        sph.lit(fp[0], fp[1], fp[2], 0, 0.62, 0.62, 0.62, col, 0.38, KIND_PLAIN);
        sph.lit(
          fp[0] + this.tmpTU[0] * 0.06 + this.tmpTN[0] * 0.34,
          fp[1] + this.tmpTU[1] * 0.06 + this.tmpTN[1] * 0.34,
          fp[2] + this.tmpTU[2] * 0.06 + this.tmpTN[2] * 0.34,
          0,
          0.12,
          0.2,
          0.12,
          rgb('#6dff6d'),
          0.5,
          KIND_PLAIN,
        );
      } else {
        sph.lit(f.x, h, f.y, 0, 0.62, 0.62, 0.62, col, 0.38, KIND_PLAIN);
        sph.lit(f.x + 0.06, h + 0.34, f.y, 0, 0.12, 0.2, 0.12, rgb('#6dff6d'), 0.5, KIND_PLAIN);
      }
      this.shadowDecal(f.x, f.y, 0.38, 0.45, isCube);
      this.glowDecal(f.x, f.y, 0.95, col, 0.28, isCube);
    }

    let lightIdx = 1;
    const beacon = game.rules.beaconState();
    if (beacon && game.map.pillar) {
      const pil = game.map.pillar;
      const fl = Math.max(0.05, Math.min(1, beacon.flame / 100));
      const slow = beacon.slowTimer > 0;
      const cx = pil.x;
      const cz = pil.y;

      const fireCol = slow ? rgb('#78ecff') : rgb('#ff9432');
      this.setLight(lightIdx++, cx, BEACON_COLUMN_FIRE_Y + 0.35, cz, 5.5 + 8.5 * fl, fireCol, 0.48 + 1.55 * fl);

      this.pillarBatch.lit(
        cx,
        WALL_HEIGHT - 0.02,
        cz,
        0,
        1.32,
        1.0,
        1.32,
        slow ? rgb('#7aefff') : rgb('#ff741c'),
        0.5 + 0.85 * fl,
        KIND_PILLAR,
      );

      this.glowDecal(cx, cz, 2.8 + 4.4 * fl, slow ? rgb('#6be8ff') : rgb('#ff9432'), 0.28 + 0.32 * fl, false);
      if (beacon.carried.length > 0) {
        const ringPulse = 2.4 + 0.24 * Math.sin(now * 7.5);
        this.ringDecal(cx, cz, ringPulse, 0.16, beacon.carried.includes('blue') ? rgb('#6be8ff') : rgb('#ffd25a'), 0.88, false);
      }

      for (const w of beacon.wisps) {
        const isBlue = w.kind === 'blue';
        const spawnS = Math.min(1, w.age * 4.5);
        const wCol = rgb(isBlue ? '#5ce8ff' : '#ff9a2e');
        this.glowDecal(w.x, w.y, (isBlue ? 1.15 : 0.92) * spawnS, wCol, 0.46 * spawnS, false);
        if (lightIdx < MAX_LIGHTS) {
          this.setLight(lightIdx++, w.x, 0.72, w.y, (isBlue ? 3.4 : 2.8) * spawnS, wCol, 0.65 * spawnS);
        }
      }
    }

    const showGhosts = game.phase !== 'levelClear' && game.phase !== 'dying';
    if (showGhosts) {
      game.ghosts.forEach((g, gi) => {
        if (!g.present || (game.phase === 'ghostEaten' && g === game.eatenGhost)) return;
        if (g.id === 'slinky' && (g.slinkyState === 'vanishing' || g.slinkyState === 'hidden') && g.slinkyTarget) {
          const tx = g.slinkyTarget.col + 0.5;
          const tz = g.slinkyTarget.row + 0.5;
          const pulseP = 0.5 + 0.5 * Math.sin(now * 16);
          this.glowDecal(tx, tz, 0.95, rgb(this.look.ghosts.slinky), 0.5, isCube);
          this.ringDecal(tx, tz, 0.45 + 0.25 * pulseP, 0.12, rgb('#e6c2ff'), 0.9, isCube);
        }
        if (g.id === 'slinky' && g.slinkyState === 'hidden') return;

        let phaseScale = 1;
        if (g.id === 'slinky') {
          if (g.slinkyState === 'vanishing') {
            phaseScale = 0.18 + 0.82 * Math.max(0, Math.min(1, g.slinkyPhaseTimer / 0.42));
          } else if (g.slinkyState === 'appearing') {
            phaseScale = 0.25 + 0.75 * (1 - Math.max(0, Math.min(1, g.slinkyPhaseTimer / 0.26)));
          }
        }

        const k = g.scale * phaseScale;
        const [x, z] = this.pos(g, alpha, maze.width, isCube);
        const eyesOnly = g.state === 'eaten' || g.state === 'entering';
        const frightened = g.frightened && !eyesOnly;
        const flashing =
          frightened &&
          game.params.frightFlashes > 0 &&
          game.frightTimer < game.params.frightFlashes * 0.5 &&
          Math.floor(now * 4.5) % 2 === 0;
        const bob = 0.035 * Math.sin(now * 6.5 + gi * 1.7);
        const cy = (eyesOnly ? 0.55 : 0.5) + bob;
        const dx = g.eyeX;
        const dz = g.eyeY;
        const sx = -dz;
        const sz = dx;
        const sq = g.squash;
        const sk = 0.94 * k;

        if (isCube) {
          cubeEntityAxes(x, z, 0, this.tmpR, this.tmpU, this.tmpF);
        } else {
          this.tmpR[0] = 1; this.tmpR[1] = 0; this.tmpR[2] = 0;
          this.tmpU[0] = 0; this.tmpU[1] = 1; this.tmpU[2] = 0;
          this.tmpF[0] = 0; this.tmpF[1] = 0; this.tmpF[2] = 1;
        }
        const gR = this.tmpR;
        const gU = this.tmpU;
        const gF = this.tmpF;
        const gp = isCube ? cubePoint3D(x, z, 0, this.tmpP) : ([x, 0, z] as Vec3);
        const gpX = gp[0];
        const gpY = gp[1];
        const gpZ = gp[2];
        const placeAt = (lx: number, ly: number, lz: number): [number, number, number] => [
          gpX + gR[0] * lx + gU[0] * ly + gF[0] * lz,
          gpY + gR[1] * lx + gU[1] * ly + gF[1] * lz,
          gpZ + gR[2] * lx + gU[2] * ly + gF[2] * lz,
        ];

        if (!eyesOnly) {
          const boomFlash = g.id === 'boom' && g.boomState === 'primed' && g.boomFlashOn();
          const css = frightened
            ? flashing
              ? '#ffffff'
              : '#2a3cff'
            : boomFlash
              ? g.boomProgress() > 0.78 && Math.floor(now * 22) % 2 === 0
                ? '#fff1f1'
                : '#ff1b1b'
              : this.look.ghosts[g.id];
          const col = rgb(css);
          const waveSpeed = frightened ? 17.0 : 11.5;
          const [bx, by, bz] = placeAt(0, cy + (k - 1) * 0.42, 0);
          gh.litBasis(
            bx,
            by,
            bz,
            gR,
            gU,
            gF,
            sk * (1 + sq * 0.12),
            sk * (1 - sq * 0.1),
            sk * (1 + sq * 0.12),
            col,
            flashing
              ? 0.65
              : frightened
                ? 0.2
                : boomFlash
                  ? 0.92
                  : g.id === 'chasy' && g.chasyState === 'chasing'
                    ? 0.55
                    : 0.32,
            KIND_GHOST,
            gi * 1.3,
            waveSpeed,
          );
          this.shadowDecal(x, z, 0.42 * k, 0.5, isCube);
          if (!frightened && g.id === 'sparky') {
            this.glowDecal(x, z, 0.78 * k, rgb('#6be8ff'), 0.26, isCube);
          } else if (!frightened && g.id === 'slinky') {
            this.glowDecal(x, z, 0.78 * k, rgb(this.look.ghosts.slinky), 0.24, isCube);
          } else if (!frightened && g.id === 'chasy') {
            const sprinting = g.chasyState === 'chasing';
            const glowR = (sprinting ? 1.18 : 0.8) * k;
            const glowA = sprinting ? 0.36 + 0.12 * Math.sin(now * 20) : 0.24;
            this.glowDecal(x, z, glowR, rgb(this.look.ghosts.chasy), glowA, isCube);
            for (const s of [-1, 1]) {
              const [fxp, fyp, fzp] = placeAt((-dx * 0.08 + sx * s * 0.16) * k, cy + 0.48 * k + (k - 1) * 0.42, (-dz * 0.08 + sz * s * 0.16) * k);
              sph.litBasis(
                fxp,
                fyp,
                fzp,
                gR,
                gU,
                gF,
                0.11 * k,
                (sprinting ? 0.26 : 0.2) * k,
                0.11 * k,
                rgb(sprinting ? '#fff0a8' : '#ff7ab0'),
                sprinting ? 1.45 : 0.85,
                KIND_PLAIN,
              );
            }
          } else if (!frightened && g.id === 'linky') {
            const laying = g.linkyState === 'laying';
            this.glowDecal(x, z, (laying ? 0.95 : 0.78) * k, rgb(this.look.ghosts.linky), laying ? 0.32 : 0.24, isCube);
            for (const s of [-1, 1]) {
              const lx = (-dx * 0.05 + sx * s * 0.21) * k;
              const ly = cy + 0.52 * k + (k - 1) * 0.42;
              const lz = (-dz * 0.05 + sz * s * 0.21) * k;
              const [ax, ay, az] = placeAt(lx, ly, lz);
              sph.litBasis(ax, ay, az, gR, gU, gF, 0.085 * k, 0.17 * k, 0.085 * k, rgb(laying ? '#f4ffd2' : '#a8ff2e'), laying ? 1.55 : 1.05, KIND_PLAIN);
              const [txp, typ, tzp] = placeAt(lx, ly + 0.12 * k, lz);
              sph.litBasis(txp, typ, tzp, gR, gU, gF, 0.105 * k, 0.105 * k, 0.105 * k, rgb(laying ? '#ffffff' : '#d2ff80'), laying ? 1.7 : 1.15, KIND_PLAIN);
            }
          } else if (!frightened && g.id === 'boom') {
            if (g.boomState === 'primed') {
              const bp = g.boomProgress();
              this.glowDecal(x, z, (0.9 + 0.55 * bp) * k, rgb('#ff2a1f'), 0.28 + 0.28 * bp, isCube);
              if (boomFlash) {
                this.ringDecal(x, z, (0.68 + 0.35 * bp) * k, 0.11 * k, rgb('#ff2a1f'), 0.86, isCube);
              }
            } else {
              this.glowDecal(x, z, 0.78 * k, rgb(this.look.ghosts.boom), 0.22, isCube);
            }
            const nubY = cy + 0.52 * k + (k - 1) * 0.42;
            const [nxp, nyp, nzp] = placeAt(0, nubY, 0);
            sph.litBasis(nxp, nyp, nzp, gR, gU, gF, 0.075 * k, 0.16 * k, 0.075 * k, rgb('#d99a5b'), 0.4, KIND_PLAIN);
            const [sxp, syp, szp] = placeAt(Math.sin(now * 16) * 0.03 * k, nubY + 0.12 * k, 0);
            const sr = (g.boomState === 'primed' ? 0.13 : 0.095) * k;
            sph.litBasis(sxp, syp, szp, gR, gU, gF, sr, sr, sr, rgb(boomFlash ? '#ffffff' : '#ff9a2e'), boomFlash ? 1.9 : 1.4, KIND_PLAIN);
          }
          if (lightIdx < MAX_LIGHTS) {
            const mapCol = rgb(this.look.maze?.wall ?? game.rules.info.wall);
            const [lx, ly, lz] = placeAt(0, 0.9, 0);
            this.setLight(lightIdx++, lx, ly, lz, (isCube ? 4.8 : 3.6) * k, frightened ? mapCol : col, 0.95);
          }
        }

        if (frightened) {
          const ec = rgb(flashing ? '#ff3b3b' : '#ffe0c2');
          for (const s of [-1, 1]) {
            const [ex, ey, ez] = placeAt((dx * 0.34 + sx * s * 0.17) * k, cy + 0.12 * k, (dz * 0.34 + sz * s * 0.17) * k);
            sph.lit(ex, ey, ez, 0, 0.13 * k, 0.13 * k, 0.13 * k, ec, 0.9, KIND_PLAIN);
          }
          for (let i = 0; i < 5; i++) {
            const lat = (i - 2) * 0.1;
            const wob = i % 2 === 0 ? 0.03 : -0.03;
            const [mx, my, mz] = placeAt((dx * (0.4 + wob) + sx * lat * 1.4) * k, cy - 0.12 * k, (dz * (0.4 + wob) + sz * lat * 1.4) * k);
            sph.lit(mx, my, mz, 0, 0.07 * k, 0.07 * k, 0.07 * k, ec, 0.9, KIND_PLAIN);
          }
        } else {
          const white: [number, number, number] = [1, 1, 1];
          const pup = rgb('#1a2cff');
          for (const s of [-1, 1]) {
            const exOff = (dx * 0.33 + sx * s * 0.17) * k;
            const eyOff = cy + 0.14 * k;
            const ezOff = (dz * 0.33 + sz * s * 0.17) * k;
            const [ex, ey, ez] = placeAt(exOff, eyOff, ezOff);
            sph.litBasis(ex, ey, ez, gR, gU, gF, 0.27 * k, 0.34 * k, 0.27 * k, white, 0.55, KIND_PLAIN);
            const [pxp, pyp, pzp] = placeAt(exOff + dx * 0.068 * k, eyOff + 0.01, ezOff + dz * 0.068 * k);
            sph.litBasis(pxp, pyp, pzp, gR, gU, gF, 0.185 * k, 0.235 * k, 0.185 * k, pup, 0.1, KIND_PLAIN);
          }
        }
      });
    }

    const pl = game.player;
    const pCss = pacColor(this.look, now);
    const pCol = rgb(pCss);
    const pacVariant = this.look.pac.variant;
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
    if (game.phase === 'dying') {
      const p = game.phaseProgress;
      if (p <= 0.92) {
        const mouth = Math.min(1, p * 1.05) * Math.PI;
        const shrink = 1 - Math.max(0, p - 0.75) * 3.2;
        const s = 0.92 * Math.max(1e-3, shrink);
        const deathH = 0.46 + 0.32 * p;
        const deathYaw = Math.PI / 2 + p * 8;
        if (isCube) {
          cubeEntityAxes(pl.x, pl.y, -deathYaw, this.tmpR, this.tmpU, this.tmpF);
          const dp = cubePoint3D(pl.x, pl.y, deathH, this.tmpP);
          pac.litBasis(dp[0], dp[1], dp[2], this.tmpR, this.tmpU, this.tmpF, s, s, s, pCol, 0.4, KIND_PAC, mouth, variantNum);
          const lp = cubePoint3D(pl.x, pl.y, 0.9, this.tmpN);
          this.setLight(0, lp[0], lp[1], lp[2], 6, pCol, 1.15 * (1 - p));
        } else {
          pac.lit(pl.x, deathH, pl.y, deathYaw, s, s, s, pCol, 0.4, KIND_PAC, mouth, variantNum);
          this.setLight(0, pl.x, 0.9, pl.y, 6, pCol, 1.15 * (1 - p));
        }
        this.shadowDecal(pl.x, pl.y, 0.4 * Math.max(0.1, shrink), 0.5, isCube);
      }
    } else if (game.phase !== 'ghostEaten' && game.phase !== 'gameOver') {
      const [x, z] = this.pos(pl, alpha, maze.width, isCube);
      const mouth = pl.moving
        ? (0.03 + 0.27 * Math.abs(Math.sin(pl.mouthPhase))) * Math.PI
        : (0.09 + 0.03 * Math.sin(now * 3)) * Math.PI;
      const pulseK = fx ? fx.eatPulse : 0;
      const readyScale = game.phase === 'ready' ? Math.min(1, game.phaseProgress * 3.5) : 1;
      const s = 0.92 * readyScale * (1 + pulseK * 0.1);
      const sx = s * (1 + pl.turnStretch * 0.16);
      const sy = s * (1 - pulseK * 0.06 - pl.turnStretch * 0.08);
      const sz = s * (1 - pl.turnStretch * 0.08);
      const yaw = -pl.visualAngle;

      if (isCube) {
        cubeEntityAxes(x, z, pl.visualAngle, this.tmpR, this.tmpU, this.tmpF);
        cubeEntityAxes(x, z, 0, this.tmpTU, this.tmpTN, this.tmpTV);
        cubePoint3D(x, z, 0.47, this.tmpP);
      } else {
        const fxv = Math.cos(pl.visualAngle);
        const fzv = Math.sin(pl.visualAngle);
        this.tmpR[0] = fxv; this.tmpR[1] = 0; this.tmpR[2] = fzv;
        this.tmpU[0] = 0; this.tmpU[1] = 1; this.tmpU[2] = 0;
        this.tmpF[0] = -fzv; this.tmpF[1] = 0; this.tmpF[2] = fxv;
        this.tmpTU[0] = 1; this.tmpTU[1] = 0; this.tmpTU[2] = 0;
        this.tmpTN[0] = 0; this.tmpTN[1] = 1; this.tmpTN[2] = 0;
        this.tmpTV[0] = 0; this.tmpTV[1] = 0; this.tmpTV[2] = 1;
        this.tmpP[0] = x; this.tmpP[1] = 0.47; this.tmpP[2] = z;
      }
      const pR = this.tmpR;
      const pU = this.tmpU;
      const pF = this.tmpF;
      const pX = this.tmpP[0];
      const pY = this.tmpP[1];
      const pZ = this.tmpP[2];
      const pacPlace = (fwd: number, up: number, side: number): [number, number, number] => [
        pX + pR[0] * fwd + pU[0] * up + pF[0] * side,
        pY + pR[1] * fwd + pU[1] * up + pF[1] * side,
        pZ + pR[2] * fwd + pU[2] * up + pF[2] * side,
      ];

      if (isCube) {
        pac.litBasis(pX, pY, pZ, pR, pU, pF, sx, sy, sz, pCol, game.frightActive ? 0.65 : 0.36, KIND_PAC, mouth, variantNum);
      } else {
        pac.lit(pX, pY, pZ, yaw, sx, sy, sz, pCol, game.frightActive ? 0.65 : 0.36, KIND_PAC, mouth, variantNum);
      }
      this.shadowDecal(x, z, 0.42 * readyScale, 0.55, isCube);

      if (pacVariant === 'devil') {
        const wingSpd = pl.moving ? 14 : 6.5;
        const wingAmp = pl.moving ? 0.3 : 0.15;
        if (isCube) {
          this.hornsBatch.litBasis(pX, pY, pZ, pR, pU, pF, sx, sy, sz, rgb('#9c0822'), 0.42, KIND_HORNS);
          this.dWingsBatch.litBasis(pX, pY, pZ, pR, pU, pF, sx, sy, sz, rgb('#bf0e29'), 0.36, KIND_WING, 0, wingSpd, wingAmp);
          this.tailBatch.litBasis(pX, pY, pZ, pR, pU, pF, sx, sy, sz, rgb('#d9142b'), 0.4, KIND_TAIL, 0, pl.moving ? 12 : 5.5, 0.26);
        } else {
          this.hornsBatch.lit(pX, pY, pZ, yaw, sx, sy, sz, rgb('#9c0822'), 0.42, KIND_HORNS);
          this.dWingsBatch.lit(pX, pY, pZ, yaw, sx, sy, sz, rgb('#bf0e29'), 0.36, KIND_WING, 0, wingSpd, wingAmp);
          this.tailBatch.lit(pX, pY, pZ, yaw, sx, sy, sz, rgb('#d9142b'), 0.4, KIND_TAIL, 0, pl.moving ? 12 : 5.5, 0.26);
        }
        const eyeCol = rgb('#ffe45e');
        for (const side of [-1, 1]) {
          const [ex, ey, ez] = pacPlace(0.27 * readyScale, 0.25 * readyScale, side * 0.17 * readyScale);
          sph.litBasis(ex, ey, ez, pR, pU, pF, 0.11 * readyScale, 0.075 * readyScale, 0.11 * readyScale, eyeCol, 1.35, KIND_PLAIN);
        }
        this.glowDecal(x, z, 0.94 * readyScale, rgb('#ff3b1f'), 0.28 + 0.08 * Math.sin(now * 9), isCube);
      } else if (pacVariant === 'angel') {
        const wingSpd = pl.moving ? 9.5 : 4.2;
        const wingAmp = pl.moving ? 0.28 : 0.14;
        const haloBob = 0.06 * Math.sin(now * 4.5);
        const [hx, hy, hz] = pacPlace(0, (0.64 + haloBob) * readyScale, 0);
        if (isCube) {
          const spin = -now * 0.9;
          const hc = Math.cos(spin);
          const hs = Math.sin(spin);
          const hR: Vec3 = [pR[0] * hc + pF[0] * hs, pR[1] * hc + pF[1] * hs, pR[2] * hc + pF[2] * hs];
          const hF: Vec3 = [pF[0] * hc - pR[0] * hs, pF[1] * hc - pR[1] * hs, pF[2] * hc - pR[2] * hs];
          this.haloBatch.litBasis(hx, hy, hz, hR, pU, hF, 0.95 * readyScale, 0.95 * readyScale, 0.95 * readyScale, rgb('#ffe866'), 1.25, KIND_PLAIN);
          this.aWingsBatch.litBasis(pX, pY, pZ, pR, pU, pF, sx, sy, sz, rgb('#fff6d6'), 0.52, KIND_ANGEL_WING, 0, wingSpd, wingAmp);
        } else {
          this.haloBatch.lit(hx, hy, hz, yaw + now * 0.9, 0.95 * readyScale, 0.95 * readyScale, 0.95 * readyScale, rgb('#ffe866'), 1.25, KIND_PLAIN);
          this.aWingsBatch.lit(pX, pY, pZ, yaw, sx, sy, sz, rgb('#fff6d6'), 0.52, KIND_ANGEL_WING, 0, wingSpd, wingAmp);
        }
        const eyeCol = rgb('#6be3ff');
        for (const side of [-1, 1]) {
          const [ex, ey, ez] = pacPlace(0.28 * readyScale, 0.25 * readyScale, side * 0.16 * readyScale);
          sph.litBasis(ex, ey, ez, pR, pU, pF, 0.095 * readyScale, 0.11 * readyScale, 0.095 * readyScale, eyeCol, 1.25, KIND_PLAIN);
        }
        this.glowDecal(x, z, 1.02 * readyScale, rgb('#fff2b0'), 0.32 + 0.08 * Math.sin(now * 6), isCube);
      } else if (pacVariant === 'azure') {
        const plumeSpd = pl.moving ? 13.0 : 7.0;
        const plumeAmp = pl.moving ? 0.22 : 0.13;
        if (isCube) {
          this.azurePlumeBatch.litBasis(pX, pY, pZ, pR, pU, pF, sx, sy, sz, rgb('#38d8ff'), 1.35, KIND_AZURE_FLAME, 0, plumeSpd, plumeAmp);
        } else {
          this.azurePlumeBatch.lit(pX, pY, pZ, yaw, sx, sy, sz, rgb('#38d8ff'), 1.35, KIND_AZURE_FLAME, 0, plumeSpd, plumeAmp);
        }
        const eyeCol = rgb('#eefcff');
        for (const side of [-1, 1]) {
          const [ex, ey, ez] = pacPlace(0.28 * readyScale, 0.24 * readyScale, side * 0.16 * readyScale);
          sph.litBasis(ex, ey, ez, pR, pU, pF, 0.105 * readyScale, 0.09 * readyScale, 0.105 * readyScale, eyeCol, 1.5, KIND_PLAIN);
        }
        for (let wi = 0; wi < 2; wi++) {
          const ang = now * 3.8 + wi * Math.PI;
          const ou = Math.cos(ang) * 0.72 * readyScale;
          const ov = Math.sin(ang) * 0.72 * readyScale;
          const oy = 0.09 + 0.12 * Math.sin(now * 6.5 + wi * Math.PI);
          const ox = pX + this.tmpTU[0] * ou + this.tmpTN[0] * oy + this.tmpTV[0] * ov;
          const oyy = pY + this.tmpTU[1] * ou + this.tmpTN[1] * oy + this.tmpTV[1] * ov;
          const oz = pZ + this.tmpTU[2] * ou + this.tmpTN[2] * oy + this.tmpTV[2] * ov;
          sph.lit(ox, oyy, oz, 0, 0.18 * readyScale, 0.24 * readyScale, 0.18 * readyScale, rgb('#38d8ff'), 1.65, KIND_PLAIN);
          sph.lit(
            ox + this.tmpTN[0] * 0.04,
            oyy + this.tmpTN[1] * 0.04,
            oz + this.tmpTN[2] * 0.04,
            0,
            0.095 * readyScale,
            0.12 * readyScale,
            0.095 * readyScale,
            rgb('#ffffff'),
            1.9,
            KIND_PLAIN,
          );
          if (!isCube) this.glowDecal(x + ou, z + ov, 0.45 * readyScale, rgb('#38d8ff'), 0.42, false);
          else this.glowDecal(x, z, 0.55 * readyScale, rgb('#38d8ff'), 0.24, true);
        }
        this.glowDecal(x, z, 1.18 * readyScale, rgb('#29beff'), 0.38 + 0.08 * Math.sin(now * 9), isCube);
        this.starDecal(x, z, 0.92 * readyScale, now * 2.2, rgb('#a8f8ff'), 0.52, isCube);
      } else if (pacVariant === 'bomb') {
        if (isCube) {
          this.bombFuseBatch.litBasis(pX, pY, pZ, pR, pU, pF, sx, sy, sz, rgb('#ff7b24'), 1.0, KIND_BOMB_FUSE);
        } else {
          this.bombFuseBatch.lit(pX, pY, pZ, yaw, sx, sy, sz, rgb('#ff7b24'), 1.0, KIND_BOMB_FUSE);
        }
        const eyeCol = rgb('#ffae38');
        for (const side of [-1, 1]) {
          const [ex, ey, ez] = pacPlace(0.28 * readyScale, 0.24 * readyScale, side * 0.16 * readyScale);
          sph.litBasis(ex, ey, ez, pR, pU, pF, 0.095 * readyScale, 0.085 * readyScale, 0.095 * readyScale, eyeCol, 1.45, KIND_PLAIN);
        }
        const [tipX, tipY, tipZ] = pacPlace(sx * -0.16, 0.96 * sy, sz * -0.04);
        const flick = 0.8 + 0.28 * Math.sin(now * 22);
        sph.lit(
          tipX + pU[0] * 0.06 * readyScale,
          tipY + pU[1] * 0.06 * readyScale,
          tipZ + pU[2] * 0.06 * readyScale,
          0,
          0.21 * readyScale * flick,
          0.28 * readyScale * flick,
          0.21 * readyScale * flick,
          rgb('#ff4a14'),
          1.65,
          KIND_PLAIN,
        );
        sph.lit(
          tipX + pU[0] * 0.08 * readyScale,
          tipY + pU[1] * 0.08 * readyScale,
          tipZ + pU[2] * 0.08 * readyScale,
          0,
          0.11 * readyScale,
          0.14 * readyScale,
          0.11 * readyScale,
          rgb('#fff6b0'),
          1.95,
          KIND_PLAIN,
        );
        for (let si = 0; si < 2; si++) {
          const ang = now * 7 + si * Math.PI;
          const spF = Math.cos(ang) * 0.18 * readyScale;
          const spU = (0.09 + 0.07 * Math.sin(now * 14 + si)) * readyScale;
          const spS = Math.sin(ang) * 0.18 * readyScale;
          sph.lit(
            tipX + pR[0] * spF + pU[0] * spU + pF[0] * spS,
            tipY + pR[1] * spF + pU[1] * spU + pF[1] * spS,
            tipZ + pR[2] * spF + pU[2] * spU + pF[2] * spS,
            0,
            0.075 * readyScale,
            0.075 * readyScale,
            0.075 * readyScale,
            rgb('#ffe266'),
            1.8,
            KIND_PLAIN,
          );
        }
        this.glowDecal(x, z, 0.96 * readyScale, rgb('#ff6b1a'), 0.3 + 0.08 * Math.sin(now * 12), isCube);
      }

      const mapRgb = rgb(this.look.maze?.wall ?? game.rules.info.wall);
      const frightLight: [number, number, number] = [
        mapRgb[0] + (1 - mapRgb[0]) * 0.45,
        mapRgb[1] + (1 - mapRgb[1]) * 0.45,
        mapRgb[2] + (1 - mapRgb[2]) * 0.45,
      ];
      const auraLight =
        pacVariant === 'devil'
          ? rgb('#ff4d24')
          : pacVariant === 'angel'
            ? rgb('#fff2b0')
            : pacVariant === 'azure'
              ? rgb('#38d8ff')
              : pacVariant === 'bomb'
                ? rgb('#ff7b24')
                : pCol;
      const [lpX, lpY, lpZ] = pacPlace(0, 0.43, 0);
      this.setLight(0, lpX, lpY, lpZ, isCube ? 9.0 : 6.8, game.frightActive ? frightLight : auraLight, 1.2 + pulseK * 0.8);

      if (beacon && beacon.carried.length > 0 && game.phase !== 'levelClear') {
        const n = beacon.carried.length;
        for (let ci = 0; ci < n; ci++) {
          const ang = now * 4.4 + (ci * Math.PI * 2) / n;
          const dist = 0.78;
          const ox = x + Math.cos(ang) * dist;
          const oz = z + Math.sin(ang) * dist;
          const isBlue = beacon.carried[ci] === 'blue';
          this.glowDecal(ox, oz, 0.48, rgb(isBlue ? '#6be8ff' : '#ff9e38'), 0.4, false);
        }
      }
    }

    const trailKind = this.look.trail.kind;
    if (fx && trailKind !== 'none') {
      if (trailKind === 'rainbow') {
        const nodes = fx.orderedTrail();
        for (let i = 0; i < nodes.length - 1; i++) {
          const a = nodes[i];
          const b = nodes[i + 1];
          if (isCube && cubeFaceOf(a.x) !== cubeFaceOf(b.x)) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 4 || dist < 1e-4) continue;
          const steps = 2;
          for (let s = 0; s < steps; s++) {
            const u = s / steps;
            const px = a.x + dx * u;
            const pz = a.y + dy * u;
            const t = a.t + (b.t - a.t) * u;
            const fade = Math.max(0, 1 - t);
            const tc = rgb(hueColor(now * 200 - (i + u) * 16, 0.6));
            this.glowDecal(px, pz, 0.52 * (1 - t * 0.45), tc, fade * 0.28, isCube);
          }
        }
      } else if (trailKind === 'stars') {
        const nodes = fx.orderedTrail();
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          const fade = Math.max(0, 1 - n.t);
          const twinkle = 0.6 + 0.4 * Math.sin(now * 14 + i * 2.3);
          const rot = now * 2.1 * (i % 2 === 0 ? 1 : -1) + i * 0.9;
          const tc = rgb(i % 3 === 0 ? '#9be8ff' : '#fff3ad');
          this.glowDecal(n.x, n.y, 0.46 * (1 - n.t * 0.4), tc, fade * 0.26, isCube);
          this.starDecal(n.x, n.y, 0.36 * (1 - n.t * 0.4) * twinkle, rot, tc, fade * 0.3, isCube);
        }
      } else if (trailKind === 'hellfire') {
        const nodes = fx.orderedTrail();
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          const fade = Math.max(0, 1 - n.t);
          const flicker = 0.78 + 0.26 * Math.sin(now * 20 + i * 1.7);
          const tc = rgb(i % 2 === 0 ? '#ff331f' : '#ff7b24');
          this.glowDecal(n.x, n.y, 0.56 * (1 - n.t * 0.45) * flicker, tc, fade * 0.34, isCube);
        }
      } else if (trailKind === 'angelic') {
        const nodes = fx.orderedTrail();
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          const fade = Math.max(0, 1 - n.t);
          this.glowDecal(n.x, n.y, 0.52 * (1 - n.t * 0.45), rgb('#fff6cc'), fade * 0.3, isCube);
        }
      } else if (trailKind === 'beacon' || trailKind === 'azure') {
        const isAzureTrail = trailKind === 'azure';
        const nodes = fx.orderedTrail();
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          const s = Math.max(n.t, i / Math.max(1, nodes.length - 1));
          const fade = Math.max(0, 1 - s);
          if (fade < 0.05) continue;
          const bulge = Math.sin(Math.min(1, s * 2.4) * Math.PI) * 0.3;
          const taper = Math.pow(fade, 0.72);
          const wScale = 0.72 * taper + bulge * (1 - s * 0.65);
          this.glowDecal(n.x, n.y, 0.92 * wScale, rgb(isAzureTrail ? '#22a6ff' : '#ff5818'), fade * 0.36, isCube);
        }
      } else {
        for (let i = 0; i < TRAIL_LEN; i++) {
          const age = fx.trail[i * 3 + 2];
          if (age < 0 || age > 0.4) continue;
          const t = age / 0.4;
          const tc = rgb(trailColor(this.look, i, now));
          this.glowDecal(fx.trail[i * 3], fx.trail[i * 3 + 1], 0.54 * (1 - t * 0.5), tc, (1 - t) * 0.3, isCube);
        }
      }
    }
    if (fx) {
      for (const r of fx.rings) {
        if (!r.active) continue;
        const t = r.age / r.life;
        const ease = 1 - (1 - t) * (1 - t) * (1 - t);
        const R = r.r0 + (r.r1 - r.r0) * ease;
        const w = Math.max(0.04, r.width * (1 - t) * 1.4);
        this.ringDecal(r.x, r.y, R, w, rgb(r.color), (1 - t) * 0.95, isCube);
      }
    }

    this.pointCount = 0;
    if (fx) {
      const pp = fx.particles;
      const n = Math.min(pp.count, this.pointData.length / 8);
      for (let i = 0; i < n; i++) {
        const t = pp.life[i] / pp.maxLife[i];
        const c = rgb(pp.cssColor(pp.color[i]));
        const o = this.pointCount++ * 8;
        const d = this.pointData;
        const p = pt3(pp.x[i], pp.y[i], 0.3 + (1 - t) * 0.55);
        d[o] = p[0];
        d[o + 1] = p[1];
        d[o + 2] = p[2];
        d[o + 3] = Math.max(0.05, pp.size[i] * 2 * (0.35 + 0.65 * t));
        d[o + 4] = c[0];
        d[o + 5] = c[1];
        d[o + 6] = c[2];
        d[o + 7] = Math.min(1, t * 1.6);
      }
    }
  }

  private pushDecal(
    batch: InstanceBatch,
    x: number,
    z: number,
    h: number,
    radius: number,
    kind: number,
    col: [number, number, number],
    alpha: number,
    p1: number,
    p2: number,
    isCube: boolean,
  ): void {
    const o = batch.next();
    if (o < 0) return;
    const d = batch.data;
    if (isCube) {
      cubeEntityAxes(x, z, 0, this.tmpTU, this.tmpTN, this.tmpTV);
      const cp = cubePoint3D(x, z, h, this.tmpP);
      d[o] = cp[0];
      d[o + 1] = cp[1];
      d[o + 2] = cp[2];
      d[o + 3] = radius;
      d[o + 4] = this.tmpTU[0];
      d[o + 5] = this.tmpTU[1];
      d[o + 6] = this.tmpTU[2];
      d[o + 7] = kind;
      d[o + 8] = this.tmpTV[0];
      d[o + 9] = this.tmpTV[1];
      d[o + 10] = this.tmpTV[2];
      d[o + 11] = p1;
    } else {
      d[o] = x;
      d[o + 1] = h;
      d[o + 2] = z;
      d[o + 3] = radius;
      d[o + 4] = 1;
      d[o + 5] = 0;
      d[o + 6] = 0;
      d[o + 7] = kind;
      d[o + 8] = 0;
      d[o + 9] = 0;
      d[o + 10] = 1;
      d[o + 11] = p1;
    }
    d[o + 12] = col[0];
    d[o + 13] = col[1];
    d[o + 14] = col[2];
    d[o + 15] = alpha;
    d[o + 16] = p1;
    d[o + 17] = p2;
  }

  private shadowDecal(x: number, z: number, radius: number, alpha: number, isCube = false): void {
    this.pushDecal(this.shadows, x, z, 0.02, radius, 0, [0, 0, 0], alpha, 0, 0, isCube);
  }

  private glowDecal(
    x: number,
    z: number,
    radius: number,
    col: [number, number, number],
    alpha: number,
    isCube = false,
  ): void {
    this.pushDecal(this.glows, x, z, 0.025, radius, 0, col, alpha, 0, 0, isCube);
  }

  private ringDecal(
    x: number,
    z: number,
    radius: number,
    width: number,
    col: [number, number, number],
    alpha: number,
    isCube = false,
  ): void {
    const quadR = radius + width * 1.3 + 0.05;
    this.pushDecal(this.glows, x, z, 0.028, quadR, 1, col, alpha, radius / quadR, width / quadR, isCube);
  }

  private starDecal(
    x: number,
    z: number,
    radius: number,
    rot: number,
    col: [number, number, number],
    alpha: number,
    isCube = false,
  ): void {
    this.pushDecal(this.glows, x, z, 0.028, radius, 2, col, alpha, rot, 0, isCube);
  }

  private setLighting(p: WebGLProgram, game: Game, ambientMul = 1): void {
    const gl = this.gl;
    const fright = game.frightActive ? 1 : 0;
    const mapRgb = rgb(this.look.maze?.wall ?? game.rules.info.wall);
    gl.uniform3f(this.loc(p, 'u_eye'), this.rig.eye.x, this.rig.eye.y, this.rig.eye.z);
    gl.uniform3f(
      this.loc(p, 'u_ambient'),
      (0.3 + mapRgb[0] * 0.11 * fright) * ambientMul,
      (0.33 + mapRgb[1] * 0.11 * fright) * ambientMul,
      (0.55 + mapRgb[2] * 0.11 * fright) * ambientMul,
    );
    gl.uniform3f(this.loc(p, 'u_sunDir'), -0.35, 0.85, 0.4);
    gl.uniform3f(this.loc(p, 'u_sunCol'), 0.45 * ambientMul, 0.5 * ambientMul, 0.75 * ambientMul);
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
    gl.bufferData(gl.ARRAY_BUFFER, batch.data.subarray(0, batch.count * 18), gl.DYNAMIC_DRAW);
    gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, batch.count);
  }

  render(alpha: number, now: number): void {
    const game = this.game;
    if (!game || this.lost) return;
    if (!this.maze || this.lastWallVersion !== game.maze.wallVersion) {
      this.buildMaze();
    }
    if (!this.maze) return;
    const gl = this.gl;
    const dt = this.lastNow < 0 ? 1 / 60 : Math.min(0.1, Math.max(0, now - this.lastNow));
    if (this.adaptive && !this.low && this.lastNow >= 0) {
      this.slowFrames = dt > 0.04 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 2);
      if (this.slowFrames > 90) {
        this.autoDowngraded = true;
        this.setLowQuality(true);
        this.slowFrames = 0;
      }
    }
    this.lastNow = now;
    this.computePose(game, alpha, now, dt);
    this.buildScene(game, alpha, now);

    const post = this.targets;
    gl.bindFramebuffer(gl.FRAMEBUFFER, post ? post.msaaFbo : null);
    gl.viewport(0, 0, this.pxW, this.pxH);
    gl.clearColor(CLEAR[0], CLEAR[1], CLEAR[2], 1);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const fright = game.frightActive ? 1 : 0;
    const flash = game.phase === 'levelClear' && Math.floor(game.phaseProgress * 8) % 2 === 1 ? 1 : 0;
    const intro = this.fx?.reduced
      ? -1
      : game.phase === 'ready'
        ? game.phaseProgress * 1.24 - 0.12
        : ((now * 0.45) % 1.24) - 0.12;
    const vp = this.rig.viewProj;
    const cols = game.maze.width;
    const rows = game.maze.height;

    const mapRgb = rgb(this.look.maze?.wall ?? game.rules.info.wall);
    const slidePhase = this.fx?.reduced ? 0.55 : (now * 0.16) % 1;
    const isNightmare = game.rules.id === 'nightmare' && game.phase !== 'levelClear';
    const [spotX, spotZ] = this.pos(game.player, alpha, cols);
    const spotInner = game.phase === 'dying' ? 1.8 : 2.3;
    const spotOuter = isNightmare ? (game.phase === 'dying' ? 3.8 : 4.8) : -1;

    const beacon = game.rules.beaconState();
    const beaconFrac = beacon && game.phase !== 'levelClear' ? Math.max(0, Math.min(1, beacon.flame / 100)) : 1;
    const beaconDim = beacon && game.phase !== 'levelClear' ? 0.28 + 0.72 * beaconFrac : 1;
    const beaconVigExtra = beacon && game.phase !== 'levelClear' ? (1 - beaconFrac) * 0.54 : 0;

    if (!game.maze.isCube) {
      gl.useProgram(this.progs.floor);
      gl.uniformMatrix4fv(this.loc(this.progs.floor, 'u_vp'), false, vp);
      gl.uniform4f(this.loc(this.progs.floor, 'u_rect'), cols / 2, rows / 2, cols / 2 + 3.5, rows / 2 + 3.5);
      gl.uniform2f(this.loc(this.progs.floor, 'u_maze'), cols, rows);
      gl.uniform1f(this.loc(this.progs.floor, 'u_time'), now);
      gl.uniform1f(this.loc(this.progs.floor, 'u_fright'), fright);
      gl.uniform1f(this.loc(this.progs.floor, 'u_flash'), flash);
      gl.uniform1f(this.loc(this.progs.floor, 'u_intro'), intro);
      gl.uniform1f(this.loc(this.progs.floor, 'u_beaconDim'), beaconDim);
      gl.uniform3f(this.loc(this.progs.floor, 'u_mapColor'), mapRgb[0], mapRgb[1], mapRgb[2]);
      gl.uniform1f(this.loc(this.progs.floor, 'u_slidePhase'), slidePhase);
      gl.uniform4f(this.loc(this.progs.floor, 'u_spotlight'), spotX, spotZ, spotInner, spotOuter);
      this.setLighting(this.progs.floor, game, beaconDim);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(this.decalVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    }

    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.progs.decal);
    gl.uniformMatrix4fv(this.loc(this.progs.decal, 'u_vp'), false, vp);
    gl.uniform4f(this.loc(this.progs.decal, 'u_spotlight'), spotX, spotZ, spotInner, spotOuter);
    gl.disable(gl.CULL_FACE);
    this.drawDecals(this.shadows);

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.useProgram(this.progs.lit);
    gl.uniformMatrix4fv(this.loc(this.progs.lit, 'u_vp'), false, vp);
    gl.uniform1f(this.loc(this.progs.lit, 'u_time'), now);
    gl.uniform1f(this.loc(this.progs.lit, 'u_fright'), fright);
    gl.uniform1f(this.loc(this.progs.lit, 'u_flash'), flash);
    gl.uniform1f(this.loc(this.progs.lit, 'u_intro'), intro);
    gl.uniform1f(this.loc(this.progs.lit, 'u_mazeH'), rows);
    gl.uniform1f(this.loc(this.progs.lit, 'u_beaconDim'), beaconDim);
    gl.uniform3f(this.loc(this.progs.lit, 'u_mapColor'), mapRgb[0], mapRgb[1], mapRgb[2]);
    gl.uniform4f(this.loc(this.progs.lit, 'u_spotlight'), spotX, spotZ, spotInner, spotOuter);
    this.setLighting(this.progs.lit, game, beaconDim);
    gl.enable(gl.CULL_FACE);
    gl.bindVertexArray(this.maze.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, this.maze.indexCount, gl.UNSIGNED_SHORT, 0, 1);

    this.drawLit(this.sphere, this.spheres, true);
    this.drawLit(this.ghost, this.ghosts, true);
    this.drawLit(this.sphere, this.pacBatch, false);
    this.drawLit(this.devilHorns, this.hornsBatch, true);
    this.drawLit(this.devilWings, this.dWingsBatch, false);
    this.drawLit(this.devilTail, this.tailBatch, true);
    this.drawLit(this.angelHalo, this.haloBatch, true);
    this.drawLit(this.angelWings, this.aWingsBatch, false);
    this.drawLit(this.azurePlume, this.azurePlumeBatch, false);
    this.drawLit(this.ionicPillar, this.pillarBatch, true);
    this.drawLit(this.bombFuse, this.bombFuseBatch, false);

    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.progs.decal);
    gl.disable(gl.CULL_FACE);
    this.drawDecals(this.glows);

    if (this.pointCount > 0) {
      gl.useProgram(this.progs.points);
      gl.uniformMatrix4fv(this.loc(this.progs.points, 'u_vp'), false, vp);
      gl.uniform1f(this.loc(this.progs.points, 'u_pxPerUnit'), this.pxH / (2 * Math.tan(FOV_Y / 2)));
      gl.uniform1f(this.loc(this.progs.points, 'u_maxPoint'), 120 * this.dpr);
      gl.uniform4f(this.loc(this.progs.points, 'u_spotlight'), spotX, spotZ, spotInner, spotOuter);
      gl.bindVertexArray(this.pointsVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.pointData.subarray(0, this.pointCount * 8), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.POINTS, 0, this.pointCount);
    }

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    if (post) this.postProcess(post, fright, beaconVigExtra);
    this.drawOverlay(game, alpha, now, beaconVigExtra, !post);
  }

  private postProcess(t: RenderTargets, fright: number, vigExtra = 0): void {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.emptyVao);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.msaaFbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.resolveFbo);
    gl.blitFramebuffer(0, 0, this.pxW, this.pxH, 0, 0, this.pxW, this.pxH, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    const bind = (unit: number, tex: WebGLTexture) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
    };

    gl.bindFramebuffer(gl.FRAMEBUFFER, t.bloomFbo[0]);
    gl.viewport(0, 0, t.bw, t.bh);
    gl.useProgram(this.progs.bright);
    bind(0, t.resolveTex);
    gl.uniform1i(this.loc(this.progs.bright, 'u_tex'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.useProgram(this.progs.blur);
    gl.uniform1i(this.loc(this.progs.blur, 'u_tex'), 0);
    for (let i = 0; i < 2; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.bloomFbo[1]);
      bind(0, t.bloomTex[0]);
      gl.uniform2f(this.loc(this.progs.blur, 'u_dir'), 1 / t.bw, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.bloomFbo[0]);
      bind(0, t.bloomTex[1]);
      gl.uniform2f(this.loc(this.progs.blur, 'u_dir'), 0, 1 / t.bh);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.pxW, this.pxH);
    gl.useProgram(this.progs.comp);
    bind(0, t.resolveTex);
    bind(1, t.bloomTex[0]);
    gl.uniform1i(this.loc(this.progs.comp, 'u_scene'), 0);
    gl.uniform1i(this.loc(this.progs.comp, 'u_bloom'), 1);
    gl.uniform1f(this.loc(this.progs.comp, 'u_bloomAmt'), 0.88 + 0.28 * fright);
    gl.uniform1f(this.loc(this.progs.comp, 'u_vigExtra'), vigExtra);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }

  private projectWorld(
    wx: number,
    wy: number,
    h: number,
    isCube: boolean,
    out: { x: number; y: number; scale: number; visible: boolean },
    cullBack = true,
  ): void {
    if (!isCube) {
      this.rig.toScreen(wx, h, wy, this.cssW, this.cssH, out);
      return;
    }
    cubePoint3D(wx, wy, h, this.tmpP, this.tmpN);
    if (cullBack) {
      const ex = this.rig.eye.x - this.tmpP[0];
      const ey = this.rig.eye.y - this.tmpP[1];
      const ez = this.rig.eye.z - this.tmpP[2];
      const el = Math.hypot(ex, ey, ez) || 1;
      if ((ex * this.tmpN[0] + ey * this.tmpN[1] + ez * this.tmpN[2]) / el < 0.02) {
        out.visible = false;
        return;
      }
    }
    this.rig.toScreen(this.tmpP[0], this.tmpP[1], this.tmpP[2], this.cssW, this.cssH, out);
  }

  private drawOverlay(game: Game, alpha: number, now: number, vigExtra = 0, fallbackVig = false): void {
    const ctx = this.octx;
    const fx = this.fx;
    const isCube = game.maze.isCube;
    const k = this.overlay.width / this.cssW;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const o = this.proj;
    const pad = 8;

    if (fallbackVig && vigExtra > 0.02) {
      const W = this.cssW;
      const H = this.cssH;
      const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, H * 0.72);
      vg.addColorStop(0, 'rgba(2, 4, 16, 0)');
      vg.addColorStop(1, `rgba(2, 4, 16, ${Math.min(0.75, vigExtra * 1.15).toFixed(3)})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    }

    this.drawLinkyLinesOverlay(game, alpha, now);
    if (fx) this.drawTrailOverlay(game, fx, alpha, now);

    // Draw crisp animated 2D Beacon top fire + spirit-flame wisps projected into 2.5D space
    const beacon = game.rules.beaconState();
    if (beacon && game.phase !== 'levelClear') {
      const pil = game.map.pillar;
      const fl = Math.max(0, Math.min(1, beacon.flame / 100));
      if (pil && fl > 0.01) {
        this.projectWorld(pil.x, pil.y, BEACON_COLUMN_FIRE_Y + 0.02, isCube, o, false);
        if (o.visible) {
          drawBeaconFire2D(
            ctx,
            o.x,
            o.y,
            Math.max(24, o.scale * 2.15),
            fl,
            beacon.slowTimer > 0,
            now,
          );
        }
      }
      for (const w of beacon.wisps) {
        const spawnS = Math.min(1, w.age * 4.5);
        const wy = 0.24 + 0.08 * Math.sin(now * 5.2 + w.id * 1.9);
        this.projectWorld(w.x, w.y, wy, isCube, o);
        if (!o.visible) continue;
        const sizePx = Math.max(18, o.scale * (w.kind === 'blue' ? 1.24 : 1.04));
        drawWispIcon(ctx, o.x, o.y, sizePx, w.kind, now, w.id * 1.7, spawnS);
      }

      if (
        beacon.carried.length > 0 &&
        game.phase !== 'dying' &&
        game.phase !== 'gameOver' &&
        game.phase !== 'ghostEaten'
      ) {
        const [px, pz] = this.pos(game.player, alpha, game.maze.width, isCube);
        const n = beacon.carried.length;
        for (let ci = 0; ci < n; ci++) {
          const ang = now * 4.4 + (ci * Math.PI * 2) / n;
          const dist = 0.78;
          const ox = px + Math.cos(ang) * dist;
          const oz = pz + Math.sin(ang) * dist;
          const oy = 0.56 + 0.08 * Math.sin(now * 6 + ci);
          this.projectWorld(ox, oz, oy, isCube, o);
          if (!o.visible) continue;
          drawWispIcon(ctx, o.x, o.y, Math.max(12, o.scale * 0.58), beacon.carried[ci], now, ci * 2.3 + 5, 1);
        }
      }
    }

    // Draw animated freeze timer icons floating over Sparky's frozen power pellets
    if (game.maze.frozenPellets.length > 0 && game.phase !== 'levelClear') {
      for (const fp of game.maze.frozenPellets) {
        const prog = game.maze.frozenProgress(fp.col, fp.row);
        const bob = 0.04 * Math.sin(now * 4.5 + fp.col + fp.row);
        this.projectWorld(fp.col + 0.5, fp.row + 0.5, 0.74 + bob, isCube, o);
        if (!o.visible) continue;
        drawFreezeTimerIcon(ctx, o.x, o.y, Math.max(10.5, o.scale * 0.5), prog, now);
      }
    }

    if (
      game.pacLinkyMeter > 0.01 &&
      game.phase !== 'dying' &&
      game.phase !== 'gameOver' &&
      game.phase !== 'ghostEaten'
    ) {
      this.drawLinkyDangerBarOverlay(game, alpha, now);
    }

    if (fx) {
      for (const ex of fx.explosions) {
        if (!ex.active || ex.delay > 0) continue;
        this.projectWorld(ex.x, ex.y, 0.45, isCube, o);
        if (!o.visible) continue;
        drawPixelExplosion(ctx, o.x, o.y, o.scale * ex.sizeTiles, ex.age / ex.life);
      }
    }

    if (this.ghostEmotes && game.phase !== 'levelClear' && game.phase !== 'dying') {
      this.drawGhostEmotesOverlay(game, alpha, now);
    }

    const label = (
      text: string,
      wx: number,
      wy: number,
      wz: number,
      sizeUnits: number,
      color: string,
      alphaV: number,
      lift: number,
      cullBack = true,
    ) => {
      this.projectWorld(wx, wz, wy, isCube, o, cullBack);
      if (!o.visible) return;
      const px = Math.max(11, Math.round(o.scale * sizeUnits));
      ctx.font = `bold ${px}px "Chakra Petch", monospace`;
      const half = ctx.measureText(text).width / 2 + pad;
      const x = Math.min(Math.max(o.x, half), Math.max(half, this.cssW - half));
      const y = o.y - lift * o.scale;
      ctx.globalAlpha = Math.max(0, Math.min(1, alphaV));
      ctx.lineWidth = Math.max(2, px * 0.16);
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.strokeText(text, x, y);
      ctx.shadowColor = color;
      ctx.shadowBlur = px * 0.6;
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
      ctx.shadowBlur = 0;
    };

    for (const p of game.popups) {
      const t = p.age / p.life;
      const color =
        p.kind === 'ghost'
          ? CHAIN_COLORS[Math.max(0, p.chain - 1)]
          : p.kind === 'bonus'
            ? (p.color ?? '#ffffff')
            : '#ff9bf2';
      const pop = 1 + 0.7 * Math.max(0, 1 - p.age / 0.16);
      const base = p.kind === 'ghost' ? 0.85 + p.chain * 0.12 : 0.85;
      label(p.text, p.x, 0.9, p.y, base * pop, color, 1 - Math.max(0, t - 0.6) / 0.4, t * 1.2 + 0.2);
    }

    if (fx) {
      for (const tx of fx.texts) {
        if (!tx.active) continue;
        const t = tx.age / tx.life;
        const pop = 1 + 0.6 * Math.max(0, 1 - tx.age / 0.14);
        label(tx.text, tx.x, 0.9, tx.y, 0.8 * tx.size * pop, tx.color, 1 - Math.max(0, t - 0.65) / 0.35, t * 1.2 + 0.2);
      }
    }

    const activeFaceOffset = isCube ? cubeFaceOf(game.player.x) * CUBE_SIZE : 0;
    const spX = isCube ? activeFaceOffset + CUBE_HALF : game.map.fruitSpawn.x;
    const spY = game.map.fruitSpawn.y;
    const spH = isCube ? 0.25 : 0.05;
    const bob = 1 + 0.04 * Math.sin(now * 6);
    if (game.phase === 'ready') {
      const lbl = game.phaseProgress > 0.78 ? 'GO!' : game.rules.readyText(game);
      const col = game.phaseProgress > 0.78 ? '#7dff6b' : '#ffe94a';
      label(lbl, spX, spH, spY, 1.02 * bob, col, 1, 0, false);
    }
    if (game.phase === 'gameOver') {
      label(game.rules.endLabel(game), spX, spH, spY, 1.02 * bob, '#ff3b3b', 1, 0, false);
    }

    ctx.globalAlpha = 1;
    if (fx && fx.flash > 0) {
      ctx.globalAlpha = fx.flash;
      ctx.fillStyle = fx.flashColor;
      ctx.fillRect(0, 0, this.cssW, this.cssH);
      ctx.globalAlpha = 1;
    }
    if (fx && fx.dangerTint > 0 && !fx.reduced) {
      const W = this.cssW;
      const H = this.cssH;
      const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.75);
      g.addColorStop(0, 'rgba(255,0,0,0)');
      g.addColorStop(1, `rgba(255,20,20,${0.38 * fx.dangerTint})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
  }

  private drawLinkyLinesOverlay(game: Game, alpha: number, now: number): void {
    if (game.linkyLines.length === 0) return;
    const ctx = this.octx;
    const isCube = game.maze.isCube;
    const lineCol = this.look.ghosts.linky ?? '#a8ff2e';
    const isNightmare = game.rules.id === 'nightmare' && game.phase !== 'levelClear';
    const [plx, plz] = this.pos(game.player, alpha, game.maze.width, isCube);
    const spotVis = (wx: number, wz: number): number => {
      if (!isNightmare) return 1;
      const d = Math.hypot(wx - plx, wz - plz);
      if (d <= 2.3) return 1;
      if (d >= 4.8) return 0;
      return 1 - (d - 2.3) / 2.5;
    };
    const pA = this.projA;
    const pB = this.projB;
    const wy = 0.16;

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

      for (let i = 1; i < l.pts.length; i++) {
        const a = l.pts[i - 1];
        const b = l.pts[i];
        if (isCube && cubeFaceOf(a.x) !== cubeFaceOf(b.x)) continue;
        if (Math.hypot(b.x - a.x, b.y - a.y) > 2.8) continue;
        const vis = Math.max(spotVis(a.x, a.y), spotVis(b.x, b.y)) * flickerAlpha;
        if (vis <= 0.01) continue;
        this.projectWorld(a.x, a.y, wy, isCube, pA);
        this.projectWorld(b.x, b.y, wy, isCube, pB);
        if (!pA.visible || !pB.visible) continue;
        const scale = (pA.scale + pB.scale) * 0.5;

        ctx.strokeStyle = lineCol;
        ctx.globalAlpha = 0.28 * vis;
        ctx.lineWidth = Math.max(2.5, scale * 0.36);
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();

        ctx.globalAlpha = 0.85 * vis;
        ctx.lineWidth = Math.max(1.5, scale * 0.16);
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();

        ctx.strokeStyle = '#f2ffd0';
        ctx.globalAlpha = 0.92 * vis;
        ctx.lineWidth = Math.max(0.8, scale * 0.065);
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawLinkyDangerBarOverlay(game: Game, alpha: number, now: number): void {
    const meter = Math.max(0, Math.min(1, game.pacLinkyMeter));
    if (meter <= 0.01) return;
    const isCube = game.maze.isCube;
    const [px, pz] = this.pos(game.player, alpha, game.maze.width, isCube);
    const o = this.proj;
    this.projectWorld(px, pz, 1.38, isCube, o);
    if (!o.visible) return;
    const ctx = this.octx;
    const scale = Math.max(10, o.scale);
    const barW = scale * 1.48;
    const barH = Math.max(4.5, scale * 0.24);
    const x0 = Math.max(6, Math.min(this.cssW - barW - 6, o.x - barW * 0.5));
    const y0 = Math.max(6, Math.min(this.cssH - barH - 6, o.y - barH * 0.5));

    ctx.save();
    ctx.fillStyle = 'rgba(4, 8, 22, 0.88)';
    ctx.strokeStyle = meter > 0.72 && Math.sin(now * 26) > 0 ? '#ff3b3b' : '#b8ff52';
    ctx.lineWidth = Math.max(1, scale * 0.075);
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

  private drawGhostEmotesOverlay(game: Game, alpha: number, now: number): void {
    const ctx = this.octx;
    const o = this.proj;
    const isCube = game.maze.isCube;
    const isNightmare = game.rules.id === 'nightmare' && game.phase !== 'levelClear';
    const [plx, plz] = this.pos(game.player, alpha, game.maze.width, isCube);
    const spotVis = (wx: number, wz: number): number => {
      if (!isNightmare) return 1;
      const d = Math.hypot(wx - plx, wz - plz);
      if (d <= 2.3) return 1;
      if (d >= 4.8) return 0;
      return 1 - (d - 2.3) / 2.5;
    };

    for (let gi = 0; gi < game.ghosts.length; gi++) {
      const g = game.ghosts[gi];
      if (!g.present || !g.emote || g.emoteLife <= 0) continue;
      if (game.phase === 'ghostEaten' && g === game.eatenGhost) continue;
      if (g.id === 'slinky' && g.slinkyState === 'hidden') continue;

      const [gx, gz] = this.pos(g, alpha, game.maze.width, isCube);
      const vis = spotVis(gx, gz);
      if (vis <= 0.05) continue;

      const k = g.scale;
      const bob = 0.035 * Math.sin(now * 6.5 + gi * 1.7);
      const wy = 0.52 + 0.94 * k + (k - 1) * 0.42 + bob;
      this.projectWorld(gx, gz, wy, isCube, o);
      if (!o.visible) continue;

      const sizePx = Math.max(17, o.scale * 0.92 * Math.min(1.28, Math.max(0.92, k)));
      const ex = Math.max(sizePx * 0.65, Math.min(this.cssW - sizePx * 0.65, o.x));
      const ey = Math.max(sizePx * 0.6, Math.min(this.cssH - sizePx * 0.6, o.y));
      drawGhostEmote(ctx, ex, ey, sizePx, g.emote, g.emoteAge / g.emoteLife, now, vis);
    }
  }

  private drawTrailOverlay(game: Game, fx: Effects, alpha: number, now: number): void {
    const kind = this.look.trail.kind;
    if (kind === 'none') return;
    const ctx = this.octx;
    const isCube = game.maze.isCube;
    const isNightmare = game.rules.id === 'nightmare' && game.phase !== 'levelClear';
    const [plx, plz] = this.pos(game.player, alpha, game.maze.width, isCube);
    const spotVis = (wx: number, wz: number): number => {
      if (!isNightmare) return 1;
      const d = Math.hypot(wx - plx, wz - plz);
      if (d <= 2.3) return 1;
      if (d >= 4.8) return 0;
      return 1 - (d - 2.3) / 2.5;
    };

    const pA = this.projA;
    const pB = this.projB;
    const wyTrail = 0.24;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    if (kind === 'rainbow') {
      const nodes = fx.orderedTrail();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        if (isCube && cubeFaceOf(a.x) !== cubeFaceOf(b.x)) continue;
        const dx = b.x - a.x;
        const dz = b.y - a.y;
        const dist = Math.hypot(dx, dz);
        if (dist > 4 || dist < 1e-4) continue;
        const fade = Math.max(0, 1 - a.t) * spotVis(a.x, a.y);
        if (fade <= 0.01) continue;

        this.projectWorld(a.x, a.y, wyTrail, isCube, pA);
        this.projectWorld(b.x, b.y, wyTrail, isCube, pB);
        if (!pA.visible || !pB.visible) continue;

        const T = (pA.scale + pB.scale) * 0.5;
        const nx = -dz / dist;
        const nz = dx / dist;
        const baseHue = now * 200 - i * 16;

        ctx.strokeStyle = hueColor(baseHue);
        ctx.globalAlpha = fade * 0.22;
        ctx.lineWidth = Math.max(1.5, T * 0.72 * (1 - a.t * 0.5));
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();

        const strandOffsets = [-0.19, 0, 0.19];
        const strandHueShifts = [-42, 0, 42];
        for (let s = 0; s < 3; s++) {
          const off = strandOffsets[s] * (1 - a.t * 0.45);
          if (isCube) {
            cubeEntityAxes(a.x, a.y, 0, this.tmpTU, this.tmpTN, this.tmpTV);
            cubePoint3D(a.x, a.y, wyTrail, this.tmpP);
            this.rig.toScreen(
              this.tmpP[0] + (nx * this.tmpTU[0] + nz * this.tmpTV[0]) * off,
              this.tmpP[1] + (nx * this.tmpTU[1] + nz * this.tmpTV[1]) * off,
              this.tmpP[2] + (nx * this.tmpTU[2] + nz * this.tmpTV[2]) * off,
              this.cssW,
              this.cssH,
              pA,
            );
            cubePoint3D(b.x, b.y, wyTrail, this.tmpP);
            this.rig.toScreen(
              this.tmpP[0] + (nx * this.tmpTU[0] + nz * this.tmpTV[0]) * off,
              this.tmpP[1] + (nx * this.tmpTU[1] + nz * this.tmpTV[1]) * off,
              this.tmpP[2] + (nx * this.tmpTU[2] + nz * this.tmpTV[2]) * off,
              this.cssW,
              this.cssH,
              pB,
            );
          } else {
            this.rig.toScreen(a.x + nx * off, wyTrail, a.y + nz * off, this.cssW, this.cssH, pA);
            this.rig.toScreen(b.x + nx * off, wyTrail, b.y + nz * off, this.cssW, this.cssH, pB);
          }
          if (!pA.visible || !pB.visible) continue;
          ctx.strokeStyle = hueColor(baseHue + strandHueShifts[s], 0.62);
          ctx.globalAlpha = fade * (s === 1 ? 0.62 : 0.46);
          ctx.lineWidth = Math.max(1, T * (s === 1 ? 0.23 : 0.15) * (1 - a.t * 0.5));
          ctx.beginPath();
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(pB.x, pB.y);
          ctx.stroke();
        }

        if (fade > 0.35) {
          this.projectWorld(a.x, a.y, wyTrail + 0.02, isCube, pA);
          this.projectWorld(b.x, b.y, wyTrail + 0.02, isCube, pB);
          if (pA.visible && pB.visible) {
            ctx.strokeStyle = '#ffffff';
            ctx.globalAlpha = (fade - 0.35) * 0.54;
            ctx.lineWidth = Math.max(0.8, T * 0.09 * (1 - a.t * 0.5));
            ctx.beginPath();
            ctx.moveTo(pA.x, pA.y);
            ctx.lineTo(pB.x, pB.y);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
      return;
    }

    if (kind === 'stars') {
      const nodes = fx.orderedTrail();
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const fade = Math.max(0, 1 - n.t) * spotVis(n.x, n.y);
        if (fade <= 0.01) continue;
        const wy = 0.25 + 0.06 * Math.sin(now * 5 + i * 1.3);
        this.projectWorld(n.x, n.y, wy, isCube, pA);
        if (!pA.visible) continue;

        const T = pA.scale;
        const twinkle = 0.6 + 0.4 * Math.sin(now * 14 + i * 2.3);
        const rot = now * 2.1 * (i % 2 === 0 ? 1 : -1) + i * 0.9;
        const starR = T * 0.41 * (1 - n.t * 0.45) * twinkle;

        const mistR = starR * 1.4;
        const grad = ctx.createRadialGradient(pA.x, pA.y, 0, pA.x, pA.y, mistR);
        grad.addColorStop(0, `rgba(255, 244, 184, ${0.3 * fade})`);
        grad.addColorStop(0.55, `rgba(155, 232, 255, ${0.12 * fade})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(pA.x, pA.y, mistR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = i % 3 === 0 ? '#9be8ff' : '#fff3ad';
        ctx.globalAlpha = fade * 0.88;
        drawStar4(ctx, pA.x, pA.y, starR, rot);

        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = fade * 0.76 * twinkle;
        drawStar4(ctx, pA.x, pA.y, starR * 0.56, rot + Math.PI / 4);

        const orbitAngle = now * 3.4 + i * 2.1;
        const orbitDist = (0.25 + 0.13 * Math.sin(i * 5.7)) * (1 - n.t * 0.2);
        const dOx = Math.cos(orbitAngle) * orbitDist;
        const dOz = Math.sin(orbitAngle) * orbitDist;
        if (isCube) {
          cubeEntityAxes(n.x, n.y, 0, this.tmpTU, this.tmpTN, this.tmpTV);
          cubePoint3D(n.x, n.y, wy + 0.08, this.tmpP);
          this.rig.toScreen(
            this.tmpP[0] + this.tmpTU[0] * dOx + this.tmpTV[0] * dOz,
            this.tmpP[1] + this.tmpTU[1] * dOx + this.tmpTV[1] * dOz,
            this.tmpP[2] + this.tmpTU[2] * dOx + this.tmpTV[2] * dOz,
            this.cssW,
            this.cssH,
            pB,
          );
        } else {
          this.rig.toScreen(n.x + dOx, wy + 0.08, n.y + dOz, this.cssW, this.cssH, pB);
        }
        if (pB.visible) {
          const microR = pB.scale * 0.18 * (1 - n.t * 0.45) * twinkle * (0.55 + 0.45 * Math.cos(now * 16 + i * 3.1));
          ctx.fillStyle = i % 2 === 0 ? '#ffd6ff' : '#fff9d6';
          ctx.globalAlpha = fade * 0.82;
          drawStar4(ctx, pB.x, pB.y, microR, -rot * 1.4);
        }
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
        if (isCube && cubeFaceOf(a.x) !== cubeFaceOf(b.x)) continue;
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        if (dist > 4 || dist < 1e-4) continue;
        const fade = Math.max(0, 1 - a.t) * spotVis(a.x, a.y);
        if (fade <= 0.01) continue;

        this.projectWorld(a.x, a.y, wyTrail, isCube, pA);
        this.projectWorld(b.x, b.y, wyTrail, isCube, pB);
        if (!pA.visible || !pB.visible) continue;

        const T = (pA.scale + pB.scale) * 0.5;
        const flicker = 0.82 + 0.28 * Math.sin(now * 20 + i * 1.7);

        ctx.strokeStyle = '#ff2233';
        ctx.globalAlpha = fade * 0.42;
        ctx.lineWidth = Math.max(1.5, T * 0.72 * (1 - a.t * 0.52) * flicker);
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();

        ctx.strokeStyle = '#ff7b24';
        ctx.globalAlpha = fade * 0.6;
        ctx.lineWidth = Math.max(1, T * 0.39 * (1 - a.t * 0.55));
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();

        if (fade > 0.35) {
          ctx.strokeStyle = '#ffe270';
          ctx.globalAlpha = (fade - 0.35) * 0.72;
          ctx.lineWidth = Math.max(0.8, T * 0.14 * (1 - a.t * 0.5));
          ctx.beginPath();
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(pB.x, pB.y);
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
        if (isCube && cubeFaceOf(a.x) !== cubeFaceOf(b.x)) continue;
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        if (dist > 4 || dist < 1e-4) continue;
        const fade = Math.max(0, 1 - a.t) * spotVis(a.x, a.y);
        if (fade <= 0.01) continue;

        this.projectWorld(a.x, a.y, wyTrail, isCube, pA);
        this.projectWorld(b.x, b.y, wyTrail, isCube, pB);
        if (!pA.visible || !pB.visible) continue;

        const T = (pA.scale + pB.scale) * 0.5;

        ctx.strokeStyle = '#9be8ff';
        ctx.globalAlpha = fade * 0.26;
        ctx.lineWidth = Math.max(1.5, T * 0.66 * (1 - a.t * 0.5));
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();

        ctx.strokeStyle = '#fff6cc';
        ctx.globalAlpha = fade * 0.62;
        ctx.lineWidth = Math.max(1, T * 0.29 * (1 - a.t * 0.45));
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();

        if (i % 2 === 0 && fade > 0.15) {
          const drift = Math.sin(now * 5 + i * 1.9) * 0.22;
          if (isCube) {
            cubeEntityAxes(a.x, a.y, 0, this.tmpTU, this.tmpTN, this.tmpTV);
            cubePoint3D(a.x, a.y, wyTrail + 0.09, this.tmpP);
            this.rig.toScreen(
              this.tmpP[0] + this.tmpTU[0] * drift * 0.4 + this.tmpTV[0] * drift,
              this.tmpP[1] + this.tmpTU[1] * drift * 0.4 + this.tmpTV[1] * drift,
              this.tmpP[2] + this.tmpTU[2] * drift * 0.4 + this.tmpTV[2] * drift,
              this.cssW,
              this.cssH,
              pA,
            );
          } else {
            this.rig.toScreen(a.x + drift * 0.4, wyTrail + 0.09, a.y + drift, this.cssW, this.cssH, pA);
          }
          if (pA.visible) {
            ctx.fillStyle = i % 4 === 0 ? '#ffe96b' : '#ffffff';
            ctx.globalAlpha = fade * 0.74;
            drawStar4(ctx, pA.x, pA.y, pA.scale * 0.2 * (1 - a.t * 0.4), now * 2 + i);
          }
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
      const nodes = raw.map((n) => ({ x: n.x, y: n.y, t: n.t }));
      if (game.phase === 'playing') {
        const bx = plx - DX[game.player.dir] * 0.45;
        const bz = plz - DY[game.player.dir] * 0.45;
        const d0 = Math.hypot(bx - nodes[0].x, bz - nodes[0].y);
        if (d0 > 0.04 && d0 < 1.8 && (!isCube || cubeFaceOf(bx) === cubeFaceOf(nodes[0].x))) {
          nodes.unshift({ x: bx, y: bz, t: 0 });
        }
      }

      const segments: { x: number; y: number; t: number }[][] = [];
      let cur: { x: number; y: number; t: number }[] = [nodes[0]];
      for (let i = 1; i < nodes.length; i++) {
        const prev = nodes[i - 1];
        const next = nodes[i];
        const jump = (isCube && cubeFaceOf(next.x) !== cubeFaceOf(prev.x)) || Math.hypot(next.x - prev.x, next.y - prev.y) > 2.8;
        if (jump) {
          if (cur.length >= 2) segments.push(cur);
          cur = [next];
        } else {
          cur.push(next);
        }
      }
      if (cur.length >= 2) segments.push(cur);

      const drawFlameLayer3D = (
        pts: { x: number; y: number; t: number }[],
        maxHalfW: number,
        lenCap: number,
        serration: number,
        swayAmp: number,
        phaseShift: number,
        fillHead: string,
        fillTail: string,
        alphaMul: number,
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
          const dz = b.y - a.y;
          const len = Math.hypot(dx, dz) || 1;
          const nx = -dz / len;
          const nz = dx / len;

          const sway = Math.sin(now * 16 - i * 0.85 + phaseShift) * swayAmp * Math.pow(s, 0.85) * (1 - s * 0.15);
          const cx = p.x + nx * sway;
          const cz = p.y + nz * sway;

          this.projectWorld(cx, cz, wyTrail, isCube, pA);
          if (!pA.visible) continue;
          if (!headPt) headPt = [pA.x, pA.y];
          tip = [pA.x, pA.y];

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
          if (isCube) {
            cubeEntityAxes(p.x, p.y, 0, this.tmpTU, this.tmpTN, this.tmpTV);
            cubePoint3D(p.x, p.y, wyTrail, this.tmpP);
            const sxu = nx * this.tmpTU[0] + nz * this.tmpTV[0];
            const syu = nx * this.tmpTU[1] + nz * this.tmpTV[1];
            const szu = nx * this.tmpTU[2] + nz * this.tmpTV[2];
            const offCenter = sway;
            const oL = offCenter + baseW * waveL;
            const oR = offCenter - baseW * waveR;
            this.rig.toScreen(this.tmpP[0] + sxu * oL, this.tmpP[1] + syu * oL, this.tmpP[2] + szu * oL, this.cssW, this.cssH, pA);
            this.rig.toScreen(this.tmpP[0] + sxu * oR, this.tmpP[1] + syu * oR, this.tmpP[2] + szu * oR, this.cssW, this.cssH, pB);
          } else {
            this.rig.toScreen(cx + nx * baseW * waveL, wyTrail, cz + nz * baseW * waveL, this.cssW, this.cssH, pA);
            this.rig.toScreen(cx - nx * baseW * waveR, wyTrail, cz - nz * baseW * waveR, this.cssW, this.cssH, pB);
          }
          if (pA.visible && pB.visible) {
            left.push([pA.x, pA.y]);
            right.push([pB.x, pB.y]);
          }
          if (s >= 0.995 && i >= 1) break;
        }

        if (!headPt || !tip || left.length < 2 || right.length < 2) return;
        const grad = ctx.createLinearGradient(headPt[0], headPt[1], tip[0], tip[1]);
        grad.addColorStop(0, fillHead);
        grad.addColorStop(0.55, fillHead);
        grad.addColorStop(1, fillTail);

        ctx.globalAlpha = alphaMul * Math.max(0, 1 - pts[0].t * 0.85) * spotVis(pts[0].x, pts[0].y);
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
          drawFlameLayer3D(seg, 0.68, 1.0, 1.0, 0.22, 0, '#0f66d9', '#38d8ff', 0.58);
          drawFlameLayer3D(seg, 0.45, 0.86, 0.85, 0.17, 0.8, '#38d8ff', '#a8f8ff', 0.74);
          drawFlameLayer3D(seg, 0.22, 0.62, 0.55, 0.1, 1.6, '#e8fcff', '#ffffff', 0.88);
        } else {
          drawFlameLayer3D(seg, 0.74, 1.0, 1.0, 0.22, 0, '#ff4814', '#ff9e22', 0.55);
          drawFlameLayer3D(seg, 0.49, 0.86, 0.85, 0.17, 0.8, '#ff981c', '#ffe266', 0.7);
          drawFlameLayer3D(seg, 0.24, 0.62, 0.55, 0.1, 1.6, '#fff8c4', '#ffffff', 0.84);
        }

        for (let i = 1; i < seg.length - 1; i += 2) {
          const p = seg[i];
          const prev = seg[i - 1];
          const dx = p.x - prev.x;
          const dz = p.y - prev.y;
          const len = Math.hypot(dx, dz) || 1;
          const nx = -dz / len;
          const nz = dx / len;
          const fade = Math.max(0, 1 - p.t) * spotVis(p.x, p.y);
          if (fade < 0.16) continue;

          const side = i % 4 === 1 ? 1 : -1;
          const flick = Math.sin(now * 19 + i * 2.1);
          const dist = (0.4 + 0.24 * Math.abs(flick)) * (1 - p.t * 0.45);
          const dOx = nx * side * dist - (dx / len) * 0.2;
          const dOz = nz * side * dist - (dz / len) * 0.2;
          if (isCube) {
            if (!this.cubeFacingCheck(p.x, p.y, wyTrail + 0.06)) continue;
            cubeEntityAxes(p.x, p.y, 0, this.tmpTU, this.tmpTN, this.tmpTV);
            cubePoint3D(p.x, p.y, wyTrail + 0.06, this.tmpP);
            this.rig.toScreen(
              this.tmpP[0] + this.tmpTU[0] * dOx + this.tmpTV[0] * dOz,
              this.tmpP[1] + this.tmpTU[1] * dOx + this.tmpTV[1] * dOz,
              this.tmpP[2] + this.tmpTU[2] * dOx + this.tmpTV[2] * dOz,
              this.cssW,
              this.cssH,
              pA,
            );
          } else {
            this.rig.toScreen(p.x + dOx, wyTrail + 0.06, p.y + dOz, this.cssW, this.cssH, pA);
          }
          if (!pA.visible) continue;

          const T = pA.scale;
          ctx.fillStyle = isAzure
            ? i % 6 === 1
              ? '#ffffff'
              : '#4be3ff'
            : i % 6 === 1
              ? '#6be8ff'
              : '#ffb838';
          ctx.globalAlpha = fade * (i % 6 === 1 ? 0.82 : 0.66);
          if (i % 6 === 1) {
            drawStar4(ctx, pA.x, pA.y, T * 0.18 * fade, now * 3.5 + i);
          } else {
            this.projectWorld(p.x, p.y, wyTrail, isCube, pB, false);
            const screenAngle = pB.visible ? Math.atan2(pA.y - pB.y, pA.x - pB.x) : 0;
            ctx.beginPath();
            ctx.ellipse(pA.x, pA.y, T * 0.21 * fade, T * 0.085 * fade, screenAngle, 0, Math.PI * 2);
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
      const wx = fx.trail[i * 3];
      const wz = fx.trail[i * 3 + 1];
      const vis = spotVis(wx, wz);
      if (vis <= 0.01) continue;
      this.projectWorld(wx, wz, 0.21, isCube, pA);
      if (!pA.visible) continue;
      const t = age / 0.4;
      ctx.fillStyle = trailColor(this.look, i, now);
      ctx.globalAlpha = (1 - t) * 0.28 * vis;
      ctx.beginPath();
      ctx.arc(pA.x, pA.y, pA.scale * 0.4 * (1 - t * 0.55), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private cubeFacingCheck(wx: number, wy: number, h: number): boolean {
    cubePoint3D(wx, wy, h, this.tmpP, this.tmpN);
    const ex = this.rig.eye.x - this.tmpP[0];
    const ey = this.rig.eye.y - this.tmpP[1];
    const ez = this.rig.eye.z - this.tmpP[2];
    const el = Math.hypot(ex, ey, ez) || 1;
    return (ex * this.tmpN[0] + ey * this.tmpN[1] + ez * this.tmpN[2]) / el >= 0.02;
  }
}
