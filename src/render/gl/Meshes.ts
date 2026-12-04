import { DOWN, LEFT, RIGHT, UP } from '../../game/Direction';
import { CUBE_FACES, CUBE_HALF, CUBE_SIZE, FACE_BASES } from '../../maps/CubeNet';
import { TILE_DOOR, TILE_FLOOR, TILE_WALL, Maze } from '../../maps/Maze';

export const FLOATS_PER_VERTEX = 8;
export const WALL_HEIGHT = 0.6;
const RIM_W = 0.11;

export interface MeshData {
  vertices: Float32Array;
  indices: Uint16Array;
}

class Builder {
  private v: number[] = [];
  private i: number[] = [];

  get count(): number {
    return this.v.length / FLOATS_PER_VERTEX;
  }

  vert(px: number, py: number, pz: number, nx: number, ny: number, nz: number, a0 = 0, a1 = 0): number {
    this.v.push(px, py, pz, nx, ny, nz, a0, a1);
    return this.count - 1;
  }

  quad(a: number, b: number, c: number, d: number): void {
    this.i.push(a, b, c, a, c, d);
  }

  tri(a: number, b: number, c: number): void {
    this.i.push(a, b, c);
  }

  build(): MeshData {
    if (this.count > 65535) throw new Error(`mesh has ${this.count} vertices; 16-bit indices exceeded`);
    return { vertices: new Float32Array(this.v), indices: new Uint16Array(this.i) };
  }
}

export function quadMesh(): MeshData {
  const b = new Builder();
  const a = b.vert(-1, 0, -1, 0, 1, 0);
  const c = b.vert(1, 0, -1, 0, 1, 0);
  const d = b.vert(1, 0, 1, 0, 1, 0);
  const e = b.vert(-1, 0, 1, 0, 1, 0);
  b.quad(a, e, d, c);
  return b.build();
}

export function sphereMesh(lat = 16, lon = 24): MeshData {
  const b = new Builder();
  for (let i = 0; i <= lat; i++) {
    const th = (i / lat) * Math.PI;
    for (let j = 0; j <= lon; j++) {
      const ph = (j / lon) * Math.PI * 2;
      const nx = Math.sin(th) * Math.cos(ph);
      const ny = Math.cos(th);
      const nz = Math.sin(th) * Math.sin(ph);
      b.vert(nx * 0.5, ny * 0.5, nz * 0.5, nx, ny, nz);
    }
  }
  const row = lon + 1;
  for (let i = 0; i < lat; i++) {
    for (let j = 0; j < lon; j++) {
      const a = i * row + j;
      b.quad(a, a + 1, a + row + 1, a + row);
    }
  }
  return b.build();
}

export function ghostBodyMesh(seg = 28): MeshData {
  const b = new Builder();
  const profile: [number, number, number, number, number][] = [];
  profile.push([0.5, -0.5, 1, 0, 1]);
  profile.push([0.5, -0.32, 1, 0, 0.6]);
  profile.push([0.5, 0, 1, 0, 0]);
  const domeRings = 8;
  for (let k = 1; k <= domeRings; k++) {
    const a = (k / domeRings) * (Math.PI / 2);
    profile.push([0.5 * Math.cos(a), 0.5 * Math.sin(a), Math.cos(a), Math.sin(a), 0]);
  }
  for (const [r, y, nr, ny, skirt] of profile) {
    for (let j = 0; j <= seg; j++) {
      const ph = (j / seg) * Math.PI * 2;
      b.vert(r * Math.cos(ph), y, r * Math.sin(ph), nr * Math.cos(ph), ny, nr * Math.sin(ph), skirt, ph);
    }
  }
  const row = seg + 1;
  for (let i = 0; i < profile.length - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * row + j;
      b.quad(a, a + row, a + row + 1, a + 1);
    }
  }
  return b.build();
}

export function buildMazeMesh(maze: Maze): MeshData {
  const b = new Builder();
  const H = WALL_HEIGHT;
  const walk = (c: number, r: number) => {
    const t = maze.tileAt(c, r);
    return t === TILE_FLOOR || t === TILE_DOOR;
  };
  for (let r = 0; r < maze.height; r++) {
    for (let c = 0; c < maze.width; c++) {
      const t = maze.tiles[r * maze.width + c];
      if (t === TILE_DOOR) {
        const y = 0.1;
        const z0 = r + 0.5 - 0.09;
        const z1 = r + 0.5 + 0.09;
        const a = b.vert(c, y, z0, 0, 1, 0, 0, 2);
        const d = b.vert(c + 1, y, z0, 0, 1, 0, 0, 2);
        const e = b.vert(c + 1, y, z1, 0, 1, 0, 0, 2);
        const f = b.vert(c, y, z1, 0, 1, 0, 0, 2);
        b.quad(a, f, e, d);
        continue;
      }
      if (t !== TILE_WALL) continue;
      const x0 = c;
      const x1 = c + 1;
      const z0 = r;
      const z1 = r + 1;
      {
        const a = b.vert(x0, H, z0, 0, 1, 0, 2, 0);
        const d = b.vert(x1, H, z0, 0, 1, 0, 2, 0);
        const e = b.vert(x1, H, z1, 0, 1, 0, 2, 0);
        const f = b.vert(x0, H, z1, 0, 1, 0, 2, 0);
        b.quad(a, f, e, d);
      }
      const side = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number, exposed: boolean) => {
        if (!exposed) return;
        const p = b.vert(ax, 0, az, nx, 0, nz, 0, 0);
        const q = b.vert(bx, 0, bz, nx, 0, nz, 0, 0);
        const s = b.vert(bx, H, bz, nx, 0, nz, 1, 0);
        const u = b.vert(ax, H, az, nx, 0, nz, 1, 0);
        b.quad(p, q, s, u);

        const ix = nx !== 0 ? -nx * RIM_W : 0;
        const iz = nz !== 0 ? -nz * RIM_W : 0;
        const y = H + 0.004;
        const r0 = b.vert(ax, y, az, 0, 1, 0, 1, 1);
        const r1 = b.vert(bx, y, bz, 0, 1, 0, 1, 1);
        const r2 = b.vert(bx + ix, y, bz + iz, 0, 1, 0, 1, 1);
        const r3 = b.vert(ax + ix, y, az + iz, 0, 1, 0, 1, 1);
        b.quad(r0, r1, r2, r3);
      };
      side(x1, z0, x0, z0, 0, -1, walk(c, r - 1));
      side(x0, z1, x1, z1, 0, 1, walk(c, r + 1));
      side(x0, z0, x0, z1, -1, 0, walk(c - 1, r));
      side(x1, z1, x1, z0, 1, 0, walk(c + 1, r));
    }
  }
  return b.build();
}

export function devilHornsMesh(rings = 10, seg = 10): MeshData {
  const b = new Builder();
  for (const side of [-1, 1]) {
    const startVert = b.count;
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      const cx = 0.08 - t * 0.42 - t * t * 0.08;
      const cy = 0.36 + t * 0.52 - t * t * 0.08;
      const cz = side * (0.18 + t * 0.24 + Math.sin(t * Math.PI) * 0.06);
      const rad = 0.115 * (1 - t * 0.88);
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        const nx = Math.cos(a);
        const nz = Math.sin(a);
        const ny = 0.28;
        const nl = Math.hypot(nx, ny, nz) || 1;
        b.vert(cx + nx * rad, cy, cz + nz * rad, nx / nl, ny / nl, nz / nl, t, side);
      }
    }
    const row = seg + 1;
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < seg; j++) {
        const p = startVert + i * row + j;
        b.quad(p, p + row, p + row + 1, p + 1);
      }
    }
  }
  return b.build();
}

export function devilWingsMesh(): MeshData {
  const b = new Builder();
  const addTri = (
    p0: [number, number, number, number],
    p1: [number, number, number, number],
    p2: [number, number, number, number],
    side: number,
  ) => {
    const ux = p1[0] - p0[0];
    const uy = p1[1] - p0[1];
    const uz = p1[2] - p0[2];
    const vx = p2[0] - p0[0];
    const vy = p2[1] - p0[1];
    const vz = p2[2] - p0[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    if (ny < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const i0 = b.vert(p0[0], p0[1], p0[2], nx, ny, nz, p0[3], side);
    const i1 = b.vert(p1[0], p1[1], p1[2], nx, ny, nz, p1[3], side);
    const i2 = b.vert(p2[0], p2[1], p2[2], nx, ny, nz, p2[3], side);
    b.quad(i0, i1, i2, i2);
  };

  for (const s of [-1, 1]) {
    const root: [number, number, number, number] = [-0.22, 0.1, s * 0.24, 0];
    const ridge: [number, number, number, number] = [-0.42, 0.34, s * 0.72, 0.55];
    const tipOuter: [number, number, number, number] = [-0.78, 0.42, s * 1.18, 1.0];
    const lob1: [number, number, number, number] = [-0.66, 0.16, s * 0.82, 0.68];
    const lob2: [number, number, number, number] = [-0.56, 0.08, s * 0.48, 0.38];
    const tailAnchor: [number, number, number, number] = [-0.36, 0.02, s * 0.24, 0.08];

    addTri(root, ridge, lob2, s);
    addTri(ridge, tipOuter, lob1, s);
    addTri(ridge, lob1, lob2, s);
    addTri(root, lob2, tailAnchor, s);
  }
  return b.build();
}

export function devilTailMesh(segs = 10, sides = 8): MeshData {
  const b = new Builder();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const cx = -0.42 - t * 0.62;
    const cy = -0.02 + Math.sin(t * Math.PI) * 0.16 + t * 0.06;
    const rad = 0.055 * (1 - t * 0.45);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const ny = Math.cos(a);
      const nz = Math.sin(a);
      b.vert(cx, cy + ny * rad, nz * rad, 0, ny, nz, t, 0);
    }
  }
  const row = sides + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < sides; j++) {
      const p = i * row + j;
      b.quad(p, p + row, p + row + 1, p + 1);
    }
  }
  // Spade tip at the end of the tail
  const bx = -1.04;
  const by = 0.04;
  const t0 = b.vert(bx, by + 0.06, 0, 0, 1, 0, 1, 0);
  const t1 = b.vert(bx, by - 0.06, 0, 0, -1, 0, 1, 0);
  const t2 = b.vert(bx - 0.06, by, -0.17, 0, 0.4, -0.9, 1, 0);
  const t3 = b.vert(bx - 0.06, by, 0.17, 0, 0.4, 0.9, 1, 0);
  const tip = b.vert(bx - 0.28, by + 0.02, 0, -0.6, 0.8, 0, 1, 0);
  b.quad(t0, t2, tip, t3);
  b.quad(t1, t3, tip, t2);
  return b.build();
}

export function angelHaloMesh(major = 0.36, minor = 0.055, segMaj = 28, segMin = 10): MeshData {
  const b = new Builder();
  for (let i = 0; i <= segMaj; i++) {
    const u = (i / segMaj) * Math.PI * 2;
    const cu = Math.cos(u);
    const su = Math.sin(u);
    for (let j = 0; j <= segMin; j++) {
      const v = (j / segMin) * Math.PI * 2;
      const cv = Math.cos(v);
      const sv = Math.sin(v);
      const r = major + minor * cv;
      b.vert(r * cu, minor * sv, r * su, cv * cu, sv, cv * su, 0, 0);
    }
  }
  const row = segMin + 1;
  for (let i = 0; i < segMaj; i++) {
    for (let j = 0; j < segMin; j++) {
      const p = i * row + j;
      b.quad(p, p + row, p + row + 1, p + 1);
    }
  }
  return b.build();
}

export function angelWingsMesh(): MeshData {
  const b = new Builder();

  const addFeather = (
    ax: number,
    ay: number,
    az: number,
    fx: number,
    fy: number,
    fz: number,
    len: number,
    wid: number,
    spanStart: number,
    spanEnd: number,
    tagOffset: number,
    tagScale: number,
  ) => {
    const fl = Math.hypot(fx, fy, fz) || 1;
    const ux = fx / fl;
    const uy = fy / fl;
    const uz = fz / fl;

    // Horizontal-ish lateral tangent perpendicular to feather axis
    let sx = -uz;
    let sy = 0;
    let sz = ux;
    const sl = Math.hypot(sx, sz);
    if (sl < 1e-4) {
      sx = 0;
      sz = 1;
    } else {
      sx /= sl;
      sz /= sl;
    }
    // Upward normal perpendicular to axis & lateral tangent
    let nx = sy * uz - sz * uy;
    let ny = sz * ux - sx * uz;
    let nz = sx * uy - sy * ux;
    if (ny < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }

    const stations = [0.0, 0.34, 0.7, 1.0];
    const startIdx = b.count;
    for (let k = 0; k < stations.length; k++) {
      const u = stations[k];
      const w = k === stations.length - 1 ? 0.008 : wid * Math.sin(Math.pow(u, 0.62) * Math.PI * 0.9 + 0.14);
      const arch = Math.sin(u * Math.PI) * 0.042;
      const camber = 0.024 * (1 - u * 0.65);
      const cx = ax + ux * len * u + nx * arch;
      const cy = ay + uy * len * u + ny * arch;
      const cz = az + uz * len * u + nz * arch;
      const span = spanStart + (spanEnd - spanStart) * u;
      const tag = tagOffset + u * tagScale;

      b.vert(cx - sx * w, cy - sy * w, cz - sz * w, nx - sx * 0.25, ny + 0.2, nz - sz * 0.25, span, tag);
      b.vert(cx + nx * camber, cy + ny * camber, cz + nz * camber, nx, ny, nz, span, tag);
      b.vert(cx + sx * w, cy + sy * w, cz + sz * w, nx + sx * 0.25, ny + 0.2, nz + sz * 0.25, span, tag);
    }

    for (let k = 0; k < stations.length - 1; k++) {
      const r0 = startIdx + k * 3;
      const r1 = r0 + 3;
      b.tri(r0, r1, r1 + 1);
      b.tri(r0, r1 + 1, r0 + 1);
      b.tri(r0 + 1, r1 + 1, r1 + 2);
      b.tri(r0 + 1, r1 + 2, r0 + 2);
    }
  };

  for (const s of [-1, 1]) {
    // 7 sculpted primary flight feathers radiating along the curved pinion
    const primaries: [number, number, number, number, number, number, number, number, number, number][] = [
      [-0.48, 0.36, s * 0.96, -0.58, 0.14, s * 0.44, 0.72, 0.115, 0.72, 1.18],
      [-0.41, 0.34, s * 0.84, -0.62, 0.1, s * 0.34, 0.66, 0.11, 0.62, 1.04],
      [-0.35, 0.31, s * 0.72, -0.64, 0.06, s * 0.24, 0.6, 0.105, 0.52, 0.92],
      [-0.29, 0.27, s * 0.59, -0.62, 0.02, s * 0.15, 0.54, 0.098, 0.42, 0.78],
      [-0.24, 0.23, s * 0.47, -0.58, -0.02, s * 0.08, 0.47, 0.092, 0.32, 0.64],
      [-0.2, 0.19, s * 0.36, -0.52, -0.04, s * 0.02, 0.4, 0.085, 0.24, 0.5],
      [-0.17, 0.15, s * 0.27, -0.44, -0.06, -s * 0.02, 0.32, 0.075, 0.16, 0.38],
    ];
    for (const [ax, ay, az, fx, fy, fz, len, wid, sp0, sp1] of primaries) {
      addFeather(ax, ay, az, fx, fy, fz, len, wid, sp0, sp1, 0.0, 0.95);
    }

    // 5 snow-pearl secondary covert feathers layered above the primary roots
    const coverts: [number, number, number, number, number, number, number, number, number, number][] = [
      [-0.43, 0.4, s * 0.86, -0.5, 0.12, s * 0.34, 0.4, 0.098, 0.64, 0.94],
      [-0.35, 0.36, s * 0.71, -0.52, 0.09, s * 0.24, 0.37, 0.094, 0.52, 0.8],
      [-0.28, 0.31, s * 0.56, -0.5, 0.05, s * 0.16, 0.34, 0.088, 0.4, 0.66],
      [-0.22, 0.26, s * 0.42, -0.46, 0.02, s * 0.08, 0.3, 0.082, 0.28, 0.52],
      [-0.18, 0.2, s * 0.3, -0.38, -0.01, s * 0.02, 0.25, 0.074, 0.18, 0.38],
    ];
    for (const [ax, ay, az, fx, fy, fz, len, wid, sp0, sp1] of coverts) {
      addFeather(ax, ay, az, fx, fy, fz, len, wid, sp0, sp1, -0.4, -0.5);
    }

    // Tapered golden pinion crest along the leading edge of each wing
    const segs = 6;
    const sides = 6;
    const startIdx = b.count;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const omt = 1 - t;
      const cx = omt * omt * -0.15 + 2 * omt * t * -0.32 + t * t * -0.56;
      const cy = omt * omt * 0.16 + 2 * omt * t * 0.44 + t * t * 0.39;
      const cz = s * (omt * omt * 0.23 + 2 * omt * t * 0.66 + t * t * 1.06);
      const rad = 0.052 * (1 - t * 0.72);
      const span = 0.12 + t * 0.78;
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2;
        const nx = Math.cos(a);
        const ny = Math.sin(a);
        b.vert(cx + nx * rad, cy + ny * rad, cz, nx, ny, s * 0.2, span, 2.0);
      }
    }
    const row = sides + 1;
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < sides; j++) {
        const p = startIdx + i * row + j;
        b.quad(p, p + row, p + row + 1, p + 1);
      }
    }
  }
  return b.build();
}

export function azurePlumeMesh(): MeshData {
  const b = new Builder();

  const addTongue = (
    pts: readonly [number, number, number, number][],
    layerTag: number,
  ) => {
    const segs = pts.length - 1;
    const sides = 6;
    const startIdx = b.count;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const [cx, cy, cz, rad] = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(segs, i + 1)];
      const tx = next[0] - prev[0];
      const ty = next[1] - prev[1];
      const tz = next[2] - prev[2];
      let sx = -tz;
      let sy = 0;
      let sz = tx;
      if (Math.hypot(sx, sz) < 1e-4) {
        sx = 0;
        sz = 1;
      } else {
        const l = Math.hypot(sx, sz);
        sx /= l;
        sz /= l;
      }
      let nx = sy * tz - sz * ty;
      let ny = sz * tx - sx * tz;
      let nz = sx * ty - sy * tx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;

      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const vx = cx + (sx * ca + nx * sa) * rad;
        const vy = cy + (sy * ca + ny * sa) * rad;
        const vz = cz + (sz * ca + nz * sa) * rad;
        b.vert(vx, vy, vz, sx * ca + nx * sa, sy * ca + ny * sa, sz * ca + nz * sa, t, layerTag);
      }
    }
    const row = sides + 1;
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < sides; j++) {
        const p = startIdx + i * row + j;
        b.quad(p, p + row, p + row + 1, p + 1);
      }
    }
  };

  // Crown spirit-flame crest (outer cyan & inner ice-white core)
  addTongue(
    [
      [-0.02, 0.34, 0, 0.22],
      [-0.1, 0.62, 0.04, 0.18],
      [-0.24, 0.9, -0.02, 0.11],
      [-0.42, 1.18, 0.03, 0.015],
    ],
    0,
  );
  addTongue(
    [
      [-0.04, 0.38, 0, 0.12],
      [-0.12, 0.64, 0.02, 0.095],
      [-0.26, 0.92, 0, 0.015],
    ],
    1,
  );

  // Secondary right crown lick
  addTongue(
    [
      [-0.08, 0.32, 0.18, 0.14],
      [-0.22, 0.58, 0.22, 0.1],
      [-0.36, 0.84, 0.18, 0.015],
    ],
    0,
  );

  // Sweeping rear flame mantle (3 tongues trailing along -X)
  addTongue(
    [
      [-0.26, 0.06, 0, 0.28],
      [-0.58, 0.14, 0, 0.22],
      [-0.96, 0.24, 0, 0.12],
      [-1.34, 0.32, 0, 0.015],
    ],
    0,
  );
  addTongue(
    [
      [-0.28, 0.08, 0, 0.16],
      [-0.6, 0.16, 0, 0.11],
      [-0.98, 0.24, 0, 0.015],
    ],
    1,
  );
  for (const s of [-1, 1]) {
    addTongue(
      [
        [-0.22, 0.02, s * 0.26, 0.2],
        [-0.54, 0.08, s * 0.34, 0.15],
        [-0.92, 0.18, s * 0.24, 0.08],
        [-1.18, 0.24, s * 0.16, 0.015],
      ],
      0,
    );
  }

  return b.build();
}

export const BEACON_COLUMN_FIRE_Y = WALL_HEIGHT + 1.36;

export function ionicPillarMesh(): MeshData {
  const b = new Builder();

  // a_aux.x: 0 = cream marble (#ebeae4), 1 = taupe-brown outline/grooves (#785b4a),
  //          2 = sage-grey flutes/recesses (#c7d2ce), 3 = ember stone dish (#38180c)
  const addBox = (
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    mat: number,
  ) => {
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const x0 = cx - hx;
    const x1 = cx + hx;
    const y0 = cy - hy;
    const y1 = cy + hy;
    const z0 = cz - hz;
    const z1 = cz + hz;
    const face = (
      ax: number, ay: number, az: number,
      bx: number, by: number, bz: number,
      ex: number, ey: number, ez: number,
      dx: number, dy: number, dz: number,
      nx: number, ny: number, nz: number,
    ) => {
      const i0 = b.vert(ax, ay, az, nx, ny, nz, mat, 0);
      const i1 = b.vert(bx, by, bz, nx, ny, nz, mat, 0);
      const i2 = b.vert(ex, ey, ez, nx, ny, nz, mat, 0);
      const i3 = b.vert(dx, dy, dz, nx, ny, nz, mat, 0);
      b.quad(i0, i1, i2, i3);
    };
    face(x0, y1, z0, x0, y1, z1, x1, y1, z1, x1, y1, z0, 0, 1, 0); // +Y
    face(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, 0, -1, 0); // -Y
    face(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1); // +Z
    face(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, -1); // -Z
    face(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 1, 0, 0); // +X
    face(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, -1, 0, 0); // -X
  };

  // Smooth rounded stadium / torus-like drum along Y
  const addOvalDrumY = (
    cx: number,
    y0: number,
    y1: number,
    cz: number,
    rx0: number,
    rz0: number,
    rx1: number,
    rz1: number,
    segs: number,
    mat: number,
  ) => {
    const baseIdx = b.count;
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      b.vert(cx + ca * rx0, y0, cz + sa * rz0, ca, -0.15, sa, mat, 0);
    }
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      b.vert(cx + ca * rx1, y1, cz + sa * rz1, ca, 0.15, sa, mat, 0);
    }
    const row = segs + 1;
    for (let j = 0; j < segs; j++) {
      b.quad(baseIdx + j, baseIdx + row + j, baseIdx + row + j + 1, baseIdx + j + 1);
    }
    // Top cap
    const topCenter = b.vert(cx, y1, cz, 0, 1, 0, mat, 0);
    for (let j = 0; j < segs; j++) {
      const a0 = (j / segs) * Math.PI * 2;
      const a1 = ((j + 1) / segs) * Math.PI * 2;
      const v0 = b.vert(cx + Math.cos(a0) * rx1, y1, cz + Math.sin(a0) * rz1, 0, 1, 0, mat, 0);
      const v1 = b.vert(cx + Math.cos(a1) * rx1, y1, cz + Math.sin(a1) * rz1, 0, 1, 0, mat, 0);
      b.tri(topCenter, v1, v0);
    }
  };

  // Cylindrical scroll drum oriented along Z (axis along Z so circular spirals face +Z camera)
  const addDrumZ = (
    cx: number,
    cy: number,
    z0: number,
    z1: number,
    r: number,
    segs: number,
    mat: number,
  ) => {
    const baseIdx = b.count;
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      b.vert(cx + ca * r, cy + sa * r, z0, ca, sa, 0, mat, 0);
    }
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      b.vert(cx + ca * r, cy + sa * r, z1, ca, sa, 0, mat, 0);
    }
    const row = segs + 1;
    for (let j = 0; j < segs; j++) {
      b.quad(baseIdx + j, baseIdx + j + 1, baseIdx + row + j + 1, baseIdx + row + j);
    }
    // +Z & -Z caps
    const fCenter = b.vert(cx, cy, z1, 0, 0, 1, mat, 0);
    const bCenter = b.vert(cx, cy, z0, 0, 0, -1, mat, 0);
    for (let j = 0; j < segs; j++) {
      const a0 = (j / segs) * Math.PI * 2;
      const a1 = ((j + 1) / segs) * Math.PI * 2;
      const vf0 = b.vert(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, z1, 0, 0, 1, mat, 0);
      const vf1 = b.vert(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, z1, 0, 0, 1, mat, 0);
      b.tri(fCenter, vf0, vf1);
      const vb0 = b.vert(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, z0, 0, 0, -1, mat, 0);
      const vb1 = b.vert(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, z0, 0, 0, -1, mat, 0);
      b.tri(bCenter, vb1, vb0);
    }
  };

  // Raised Archimedean spiral ribbon on +Z cap facing camera
  const addSpiralCapZ = (
    cx: number,
    cy: number,
    zFace: number,
    outerR: number,
    side: -1 | 1,
    mat: number,
  ) => {
    const steps = 32;
    const turns = 1.65;
    const halfW = 0.036;
    const startIdx = b.count;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const r = outerR * (0.76 - u * 0.67);
      const a = (side === 1 ? -Math.PI * 0.65 : -Math.PI * 0.35) - side * u * Math.PI * 2 * turns;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const rIn = Math.max(0.015, r - halfW);
      const rOut = r + halfW;
      b.vert(cx + ca * rIn, cy + sa * rIn, zFace, 0, 0, 1, mat, 0);
      b.vert(cx + ca * rOut, cy + sa * rOut, zFace, 0, 0, 1, mat, 0);
    }
    for (let i = 0; i < steps; i++) {
      const k = startIdx + i * 2;
      if (side === -1) b.quad(k, k + 1, k + 3, k + 2);
      else b.quad(k, k + 2, k + 3, k + 1);
    }
  };

  // 1. Stepped lower base plinth (brown rim + sage recess)
  addBox(0, 0.035, 0, 1.96, 0.07, 1.32, 1);
  addBox(0, 0.11, 0, 1.72, 0.1, 1.12, 2);

  // 2. Rounded cream marble torus base collar with brown trim seams
  addOvalDrumY(0, 0.15, 0.19, 0, 0.98, 0.62, 1.04, 0.66, 28, 1);
  addOvalDrumY(0, 0.19, 0.31, 0, 1.04, 0.66, 1.01, 0.64, 28, 0);
  addOvalDrumY(0, 0.31, 0.35, 0, 1.01, 0.64, 0.84, 0.54, 28, 1);

  // 3. Fluted cream marble column shaft (y = 0.35 .. 1.04)
  addOvalDrumY(0, 0.35, 1.04, 0, 0.72, 0.48, 0.7, 0.46, 28, 0);
  // Subtle rounded vertical flutes & crisp brown borders around front & back
  for (const xOff of [-0.26, 0.26]) {
    for (const zSide of [-1, 1]) {
      addBox(xOff, 0.695, zSide * 0.455, 0.22, 0.58, 0.055, 1);
      addBox(xOff, 0.695, zSide * 0.472, 0.13, 0.52, 0.045, 2);
    }
  }
  // Crisp brown vertical edge pilasters on left/right shaft profile
  for (const s of [-1, 1]) {
    addBox(s * 0.69, 0.695, 0, 0.07, 0.68, 0.32, 1);
  }

  // 4. Necking collar below capital
  addBox(0, 1.06, 0, 1.48, 0.055, 0.98, 1);
  addBox(0, 1.105, 0, 1.42, 0.05, 0.94, 2);
  addBox(0, 1.145, 0, 1.54, 0.05, 1.02, 1);

  // 5. Ionic capital core saddle & horizontal waist band
  addBox(0, 1.25, 0, 1.98, 0.18, 0.98, 0);
  addBox(0, 1.23, 0, 1.56, 0.055, 1.02, 1);
  addBox(0, 1.36, 0, 2.02, 0.06, 1.02, 0);

  // 6. Twin coiled Ionic volute bolster drums on left & right (facing +Z camera & tilted top)
  for (const side of [-1, 1] as const) {
    const vx = side * 0.98;
    const vy = 1.26;
    const vr = 0.28;
    // Outer brown volute cushion outline
    addDrumZ(vx, vy, -0.5, 0.5, vr + 0.045, 22, 1);
    // Cream marble volute face drum slightly proud of outline
    addDrumZ(vx, vy, -0.515, 0.515, vr, 22, 0);
    // Bold Archimedean spiral volute curl facing camera (+Z)
    addSpiralCapZ(vx, vy, 0.528, vr, side, 1);
    // Center volute eye bead
    addDrumZ(vx, vy, 0.52, 0.54, 0.045, 10, 1);
  }

  // 7. Recessed top stone fire basin between the volutes (y = 1.38 .. 1.44)
  addOvalDrumY(0, 1.36, 1.42, 0, 0.72, 0.46, 0.76, 0.49, 24, 1);
  addOvalDrumY(0, 1.38, 1.43, 0, 0.6, 0.37, 0.64, 0.4, 24, 2);
  addOvalDrumY(0, 1.39, 1.438, 0, 0.48, 0.28, 0.5, 0.3, 24, 3);

  return b.build();
}

export function bombFuseMesh(): MeshData {
  const b = new Builder();

  // Steel collar cap seated on crown of Pac-Man sphere (a_aux.x = 0)
  const capSeg = 16;
  const baseIdx = b.count;
  const rBot = 0.23;
  const rTop = 0.19;
  const y0 = 0.42;
  const y1 = 0.55;
  for (let j = 0; j <= capSeg; j++) {
    const a = (j / capSeg) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    b.vert(ca * rBot, y0, sa * rBot, ca, 0.1, sa, 0, 0);
  }
  for (let j = 0; j <= capSeg; j++) {
    const a = (j / capSeg) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    b.vert(ca * rTop, y1, sa * rTop, ca, 0.25, sa, 0, 0);
  }
  const capRow = capSeg + 1;
  for (let j = 0; j < capSeg; j++) {
    b.quad(baseIdx + j, baseIdx + capRow + j, baseIdx + capRow + j + 1, baseIdx + j + 1);
  }
  const capCenter = b.vert(0, y1, 0, 0, 1, 0, 0, 0);
  for (let j = 0; j < capSeg; j++) {
    const a0 = (j / capSeg) * Math.PI * 2;
    const a1 = ((j + 1) / capSeg) * Math.PI * 2;
    const v0 = b.vert(Math.cos(a0) * rTop, y1, Math.sin(a0) * rTop, 0, 1, 0, 0, 0);
    const v1 = b.vert(Math.cos(a1) * rTop, y1, Math.sin(a1) * rTop, 0, 1, 0, 0, 0);
    b.tri(capCenter, v1, v0);
  }

  // Curved S-shaped braided fuse cord rising from cap (a_aux.x = 1, a_aux.y = t)
  const cordSegs = 8;
  const cordSides = 8;
  const cordStart = b.count;
  let tipX = 0;
  let tipY = 0;
  let tipZ = 0;
  for (let i = 0; i <= cordSegs; i++) {
    const t = i / cordSegs;
    const cx = -0.02 - 0.14 * t * t + 0.08 * Math.sin(t * Math.PI);
    const cy = 0.54 + t * 0.42;
    const cz = Math.sin(t * Math.PI * 1.4) * 0.04;
    tipX = cx;
    tipY = cy;
    tipZ = cz;
    const rad = 0.058 * (1 - t * 0.22);
    for (let j = 0; j <= cordSides; j++) {
      const a = (j / cordSides) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      b.vert(cx + ca * rad, cy, cz + sa * rad, ca, 0.2, sa, 1, t);
    }
  }
  const cordRow = cordSides + 1;
  for (let i = 0; i < cordSegs; i++) {
    for (let j = 0; j < cordSides; j++) {
      const p = cordStart + i * cordRow + j;
      b.quad(p, p + cordRow, p + cordRow + 1, p + 1);
    }
  }

  // Burning ember tip bead at fuse end (a_aux.x = 2, a_aux.y = 1)
  const lat = 6;
  const lon = 8;
  const beadStart = b.count;
  const br = 0.072;
  for (let i = 0; i <= lat; i++) {
    const th = (i / lat) * Math.PI;
    for (let j = 0; j <= lon; j++) {
      const ph = (j / lon) * Math.PI * 2;
      const nx = Math.sin(th) * Math.cos(ph);
      const ny = Math.cos(th);
      const nz = Math.sin(th) * Math.sin(ph);
      b.vert(tipX + nx * br, tipY + ny * br, tipZ + nz * br, nx, ny, nz, 2, 1);
    }
  }
  const beadRow = lon + 1;
  for (let i = 0; i < lat; i++) {
    for (let j = 0; j < lon; j++) {
      const p = beadStart + i * beadRow + j;
      b.quad(p, p + 1, p + beadRow + 1, p + beadRow);
    }
  }

  return b.build();
}

export function buildCubeMazeMesh(maze: Maze): MeshData {
  const b = new Builder();
  const H = WALL_HEIGHT;
  const S = CUBE_SIZE;

  const vertFace = (
    B: (typeof FACE_BASES)[number],
    u: number,
    v: number,
    h: number,
    nx: number,
    ny: number,
    nz: number,
    a0: number,
    a1: number,
  ): number => {
    const px = B.n[0] * (CUBE_HALF + h) + B.u[0] * (u - CUBE_HALF) + B.v[0] * (v - CUBE_HALF);
    const py = B.n[1] * (CUBE_HALF + h) + B.u[1] * (u - CUBE_HALF) + B.v[1] * (v - CUBE_HALF);
    const pz = B.n[2] * (CUBE_HALF + h) + B.u[2] * (u - CUBE_HALF) + B.v[2] * (v - CUBE_HALF);
    return b.vert(px, py, pz, nx, ny, nz, a0, a1);
  };

  for (let f = 0; f < CUBE_FACES; f++) {
    const B = FACE_BASES[f];
    const xBase = f * S;

    // Solid face base floor (v_aux.y = -1 signals cube surface shader)
    const f0 = vertFace(B, 0, 0, 0, B.n[0], B.n[1], B.n[2], 0, -1);
    const f1 = vertFace(B, S, 0, 0, B.n[0], B.n[1], B.n[2], 0, -1);
    const f2 = vertFace(B, S, S, 0, B.n[0], B.n[1], B.n[2], 0, -1);
    const f3 = vertFace(B, 0, S, 0, B.n[0], B.n[1], B.n[2], 0, -1);
    b.quad(f0, f3, f2, f1);

    for (let r = 0; r < S; r++) {
      for (let lc = 0; lc < S; lc++) {
        const col = xBase + lc;
        const t = maze.tiles[r * maze.width + col];
        if (t === TILE_DOOR) {
          const v0 = r + 0.5 - 0.09;
          const v1 = r + 0.5 + 0.09;
          const a = vertFace(B, lc, v0, 0.1, B.n[0], B.n[1], B.n[2], 0, 2);
          const d = vertFace(B, lc + 1, v0, 0.1, B.n[0], B.n[1], B.n[2], 0, 2);
          const e = vertFace(B, lc + 1, v1, 0.1, B.n[0], B.n[1], B.n[2], 0, 2);
          const g = vertFace(B, lc, v1, 0.1, B.n[0], B.n[1], B.n[2], 0, 2);
          b.quad(a, g, e, d);
          continue;
        }
        if (t !== TILE_WALL) continue;

        const u0 = lc;
        const u1 = lc + 1;
        const v0 = r;
        const v1 = r + 1;
        const t0 = vertFace(B, u0, v0, H, B.n[0], B.n[1], B.n[2], 2, 0);
        const t1 = vertFace(B, u1, v0, H, B.n[0], B.n[1], B.n[2], 2, 0);
        const t2 = vertFace(B, u1, v1, H, B.n[0], B.n[1], B.n[2], 2, 0);
        const t3 = vertFace(B, u0, v1, H, B.n[0], B.n[1], B.n[2], 2, 0);
        b.quad(t0, t3, t2, t1);

        const addSide = (au: number, av: number, bu: number, bv: number, nu: number, nv: number, exposed: boolean) => {
          if (!exposed) return;
          const nx = nu * B.u[0] + nv * B.v[0];
          const ny = nu * B.u[1] + nv * B.v[1];
          const nz = nu * B.u[2] + nv * B.v[2];
          const p = vertFace(B, au, av, 0, nx, ny, nz, 0, 0);
          const q = vertFace(B, bu, bv, 0, nx, ny, nz, 0, 0);
          const s = vertFace(B, bu, bv, H, nx, ny, nz, 1, 0);
          const u = vertFace(B, au, av, H, nx, ny, nz, 1, 0);
          b.quad(p, q, s, u);

          const iu = nu !== 0 ? -nu * RIM_W : 0;
          const iv = nv !== 0 ? -nv * RIM_W : 0;
          const hr = H + 0.004;
          const r0 = vertFace(B, au, av, hr, B.n[0], B.n[1], B.n[2], 1, 1);
          const r1 = vertFace(B, bu, bv, hr, B.n[0], B.n[1], B.n[2], 1, 1);
          const r2 = vertFace(B, bu + iu, bv + iv, hr, B.n[0], B.n[1], B.n[2], 1, 1);
          const r3 = vertFace(B, au + iu, av + iv, hr, B.n[0], B.n[1], B.n[2], 1, 1);
          b.quad(r0, r1, r2, r3);
        };

        addSide(u1, v0, u0, v0, 0, -1, maze.isPassableDir(col, r, UP, true));
        addSide(u0, v1, u1, v1, 0, 1, maze.isPassableDir(col, r, DOWN, true));
        addSide(u0, v0, u0, v1, -1, 0, maze.isPassableDir(col, r, LEFT, true));
        addSide(u1, v1, u1, v0, 1, 0, maze.isPassableDir(col, r, RIGHT, true));
      }
    }
  }

  // Subtle glowing corner rails along the 12 seams of the cube core
  const addBox = (
    bx: number,
    by: number,
    bz: number,
    sx: number,
    sy: number,
    sz: number,
  ) => {
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const x0 = bx - hx, x1 = bx + hx;
    const y0 = by - hy, y1 = by + hy;
    const z0 = bz - hz, z1 = bz + hz;
    const face = (
      ax: number, ay: number, az: number,
      ex: number, ey: number, ez: number,
      fx: number, fy: number, fz: number,
      dx: number, dy: number, dz: number,
      nx: number, ny: number, nz: number,
    ) => {
      const i0 = b.vert(ax, ay, az, nx, ny, nz, 1, 1);
      const i1 = b.vert(ex, ey, ez, nx, ny, nz, 1, 1);
      const i2 = b.vert(fx, fy, fz, nx, ny, nz, 1, 1);
      const i3 = b.vert(dx, dy, dz, nx, ny, nz, 1, 1);
      b.quad(i0, i1, i2, i3);
    };
    face(x0, y1, z0, x0, y1, z1, x1, y1, z1, x1, y1, z0, 0, 1, 0);
    face(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, 0, -1, 0);
    face(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1);
    face(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, -1);
    face(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 1, 0, 0);
    face(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, -1, 0, 0);
  };

  const full = CUBE_SIZE + 0.08;
  const rail = 0.08;
  for (const sy of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(0, sy * CUBE_HALF, sz * CUBE_HALF, full, rail, rail);
    }
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(sx * CUBE_HALF, 0, sz * CUBE_HALF, rail, full, rail);
    }
  }
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      addBox(sx * CUBE_HALF, sy * CUBE_HALF, 0, rail, rail, full);
    }
  }

  return b.build();
}
