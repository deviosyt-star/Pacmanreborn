export const mat4 = (): Float32Array => {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
};

export function perspective(out: Float32Array, fovY: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fovY / 2);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

export function lookAtUp(
  out: Float32Array,
  ex: number,
  ey: number,
  ez: number,
  tx: number,
  ty: number,
  tz: number,
  uxIn: number,
  uyIn: number,
  uzIn: number,
): Float32Array {
  let fx = tx - ex;
  let fy = ty - ey;
  let fz = tz - ez;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl;
  fy /= fl;
  fz /= fl;

  let rx = fy * uzIn - fz * uyIn;
  let ry = fz * uxIn - fx * uzIn;
  let rz = fx * uyIn - fy * uxIn;
  let rl = Math.hypot(rx, ry, rz);
  if (rl < 1e-5) {
    const ax = Math.abs(fz) < 0.9 ? 0 : 1;
    const az = Math.abs(fz) < 0.9 ? 1 : 0;
    rx = fy * az;
    ry = fz * ax - fx * az;
    rz = -fy * ax;
    rl = Math.hypot(rx, ry, rz) || 1;
  }
  rx /= rl;
  ry /= rl;
  rz /= rl;

  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;

  out[0] = rx;
  out[1] = ux;
  out[2] = -fx;
  out[3] = 0;
  out[4] = ry;
  out[5] = uy;
  out[6] = -fy;
  out[7] = 0;
  out[8] = rz;
  out[9] = uz;
  out[10] = -fz;
  out[11] = 0;
  out[12] = -(rx * ex + ry * ey + rz * ez);
  out[13] = -(ux * ex + uy * ey + uz * ez);
  out[14] = fx * ex + fy * ey + fz * ez;
  out[15] = 1;
  return out;
}

export function lookAt(
  out: Float32Array,
  ex: number,
  ey: number,
  ez: number,
  tx: number,
  ty: number,
  tz: number,
): Float32Array {
  return lookAtUp(out, ex, ey, ez, tx, ty, tz, 0, 1, 0);
}

export function multiply(out: Float32Array, a: Float32Array, b: Float32Array): Float32Array {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

export function writeTRS(
  out: Float32Array,
  offset: number,
  tx: number,
  ty: number,
  tz: number,
  yaw: number,
  sx: number,
  sy: number,
  sz: number,
): void {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const o = offset;
  out[o] = c * sx;
  out[o + 1] = 0;
  out[o + 2] = -s * sx;
  out[o + 3] = 0;
  out[o + 4] = 0;
  out[o + 5] = sy;
  out[o + 6] = 0;
  out[o + 7] = 0;
  out[o + 8] = s * sz;
  out[o + 9] = 0;
  out[o + 10] = c * sz;
  out[o + 11] = 0;
  out[o + 12] = tx;
  out[o + 13] = ty;
  out[o + 14] = tz;
  out[o + 15] = 1;
}

export function writeBasisTRS(
  out: Float32Array,
  o: number,
  px: number,
  py: number,
  pz: number,
  rx: number,
  ry: number,
  rz: number,
  ux: number,
  uy: number,
  uz: number,
  fx: number,
  fy: number,
  fz: number,
  sx: number,
  sy: number,
  sz: number,
): void {
  out[o] = rx * sx;
  out[o + 1] = ry * sx;
  out[o + 2] = rz * sx;
  out[o + 3] = 0;
  out[o + 4] = ux * sy;
  out[o + 5] = uy * sy;
  out[o + 6] = uz * sy;
  out[o + 7] = 0;
  out[o + 8] = fx * sz;
  out[o + 9] = fy * sz;
  out[o + 10] = fz * sz;
  out[o + 11] = 0;
  out[o + 12] = px;
  out[o + 13] = py;
  out[o + 14] = pz;
  out[o + 15] = 1;
}

export function rotateVecAxisAngle(
  vx: number,
  vy: number,
  vz: number,
  ax: number,
  ay: number,
  az: number,
  angle: number,
  out: [number, number, number] = [0, 0, 0],
): [number, number, number] {
  const len = Math.hypot(ax, ay, az) || 1;
  const kx = ax / len;
  const ky = ay / len;
  const kz = az / len;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const d = kx * vx + ky * vy + kz * vz;
  const cx = ky * vz - kz * vy;
  const cy = kz * vx - kx * vz;
  const cz = kx * vy - ky * vx;
  const omc = (1 - c) * d;
  out[0] = vx * c + cx * s + kx * omc;
  out[1] = vy * c + cy * s + ky * omc;
  out[2] = vz * c + cz * s + kz * omc;
  return out;
}

export function rotateVecShortestArc(
  vx: number,
  vy: number,
  vz: number,
  nFrom: readonly [number, number, number],
  nTo: readonly [number, number, number],
  out: [number, number, number] = [0, 0, 0],
): [number, number, number] {
  const c = nFrom[0] * nTo[0] + nFrom[1] * nTo[1] + nFrom[2] * nTo[2];
  if (c > 0.9999) {
    out[0] = vx;
    out[1] = vy;
    out[2] = vz;
    return out;
  }
  const kx = nFrom[1] * nTo[2] - nFrom[2] * nTo[1];
  const ky = nFrom[2] * nTo[0] - nFrom[0] * nTo[2];
  const kz = nFrom[0] * nTo[1] - nFrom[1] * nTo[0];
  const kl = Math.hypot(kx, ky, kz);
  if (c < -0.9999 || kl < 1e-5) {
    // 180 deg flip around orthogonal axis
    let ax = Math.abs(nFrom[0]) < 0.8 ? 1 : 0;
    let ay = Math.abs(nFrom[0]) < 0.8 ? 0 : 1;
    let az = 0;
    const tx = nFrom[1] * az - nFrom[2] * ay;
    const ty = nFrom[2] * ax - nFrom[0] * az;
    const tz = nFrom[0] * ay - nFrom[1] * ax;
    return rotateVecAxisAngle(vx, vy, vz, tx, ty, tz, Math.PI, out);
  }
  const inv = 1 / (1 + c);
  const kxvX = ky * vz - kz * vy;
  const kxvY = kz * vx - kx * vz;
  const kxvZ = kx * vy - ky * vx;
  const kkxX = (ky * kxvZ - kz * kxvY) * inv;
  const kkxY = (kz * kxvX - kx * kxvZ) * inv;
  const kkxZ = (kx * kxvY - ky * kxvX) * inv;
  out[0] = vx + kxvX + kkxX;
  out[1] = vy + kxvY + kkxY;
  out[2] = vz + kxvZ + kkxZ;
  return out;
}

export type Quat = [number, number, number, number];

export function basisToQuat(
  r: readonly [number, number, number],
  u: readonly [number, number, number],
  b: readonly [number, number, number],
  out: Quat = [0, 0, 0, 1],
): Quat {
  const m00 = r[0], m01 = u[0], m02 = b[0];
  const m10 = r[1], m11 = u[1], m12 = b[1];
  const m20 = r[2], m21 = u[2], m22 = b[2];
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    out[3] = 0.25 * s;
    out[0] = (m21 - m12) / s;
    out[1] = (m02 - m20) / s;
    out[2] = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    out[3] = (m21 - m12) / s;
    out[0] = 0.25 * s;
    out[1] = (m01 + m10) / s;
    out[2] = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    out[3] = (m02 - m20) / s;
    out[0] = (m01 + m10) / s;
    out[1] = 0.25 * s;
    out[2] = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    out[3] = (m10 - m01) / s;
    out[0] = (m02 + m20) / s;
    out[1] = (m12 + m21) / s;
    out[2] = 0.25 * s;
  }
  const len = Math.hypot(out[0], out[1], out[2], out[3]) || 1;
  out[0] /= len;
  out[1] /= len;
  out[2] /= len;
  out[3] /= len;
  return out;
}

export function slerpQuat(a: Quat, b: Quat, t: number, out: Quat = [0, 0, 0, 1]): Quat {
  let bx = b[0], by = b[1], bz = b[2], bw = b[3];
  let cosom = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
  if (cosom < 0) {
    cosom = -cosom;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  let s0: number;
  let s1: number;
  if (1 - cosom > 1e-5) {
    const omega = Math.acos(Math.min(1, cosom));
    const sinom = Math.sin(omega);
    s0 = Math.sin((1 - t) * omega) / sinom;
    s1 = Math.sin(t * omega) / sinom;
  } else {
    s0 = 1 - t;
    s1 = t;
  }
  out[0] = s0 * a[0] + s1 * bx;
  out[1] = s0 * a[1] + s1 * by;
  out[2] = s0 * a[2] + s1 * bz;
  out[3] = s0 * a[3] + s1 * bw;
  const len = Math.hypot(out[0], out[1], out[2], out[3]) || 1;
  out[0] /= len;
  out[1] /= len;
  out[2] /= len;
  out[3] /= len;
  return out;
}

export function quatToBasis(
  q: Quat,
  outR: [number, number, number],
  outU: [number, number, number],
  outB: [number, number, number],
): void {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  outR[0] = 1 - (yy + zz);
  outR[1] = xy + wz;
  outR[2] = xz - wy;
  outU[0] = xy - wz;
  outU[1] = 1 - (xx + zz);
  outU[2] = yz + wx;
  outB[0] = xz + wy;
  outB[1] = yz - wx;
  outB[2] = 1 - (xx + yy);
}

export function project(
  m: Float32Array,
  x: number,
  y: number,
  z: number,
  out: { x: number; y: number; z: number; w: number },
): void {
  const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
  const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
  const cz = m[2] * x + m[6] * y + m[10] * z + m[14];
  const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
  out.w = cw;
  const inv = cw !== 0 ? 1 / cw : 0;
  out.x = cx * inv;
  out.y = cy * inv;
  out.z = cz * inv;
}
