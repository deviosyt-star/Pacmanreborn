export const PARTICLE_ORB = 0;
export const PARTICLE_SPARK = 1;
export const PARTICLE_STAR = 2;

export class ParticlePool {
  readonly capacity: number;
  count = 0;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly life: Float32Array;
  readonly maxLife: Float32Array;
  readonly size: Float32Array;
  readonly drag: Float32Array;
  readonly color: Uint8Array;
  readonly shape: Uint8Array;
  private palette: string[] = [];
  private paletteIndex = new Map<string, number>();
  private recycle = 0;

  constructor(capacity = 1000) {
    this.capacity = capacity;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.color = new Uint8Array(capacity);
    this.shape = new Uint8Array(capacity);
  }

  private colorIndex(css: string): number {
    let i = this.paletteIndex.get(css);
    if (i === undefined) {
      if (this.palette.length >= 255) return 0;
      i = this.palette.length;
      this.palette.push(css);
      this.paletteIndex.set(css, i);
    }
    return i;
  }

  cssColor(index: number): string {
    return this.palette[index] ?? '#ffffff';
  }

  spawn(
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    css: string,
    drag = 2.5,
    shape = PARTICLE_ORB,
  ): void {
    let i: number;
    if (this.count < this.capacity) {
      i = this.count++;
    } else {
      i = this.recycle;
      this.recycle = (this.recycle + 1) % this.capacity;
    }
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.drag[i] = drag;
    this.color[i] = this.colorIndex(css);
    this.shape[i] = shape;
  }

  burst(
    x: number,
    y: number,
    n: number,
    css: string,
    minSpeed: number,
    maxSpeed: number,
    life: number,
    size: number,
    rnd = Math.random,
    shape = PARTICLE_ORB,
  ): void {
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2;
      const s = minSpeed + rnd() * (maxSpeed - minSpeed);
      this.spawn(
        x,
        y,
        Math.cos(a) * s,
        Math.sin(a) * s,
        life * (0.6 + rnd() * 0.4),
        size * (0.6 + rnd() * 0.6),
        css,
        shape === PARTICLE_SPARK ? 3.2 : 2.5,
        shape,
      );
    }
  }

  update(dt: number): void {
    let n = this.count;
    for (let i = 0; i < n; ) {
      const l = this.life[i] - dt;
      if (l <= 0) {
        n--;
        if (i !== n) this.copy(n, i);
        continue;
      }
      this.life[i] = l;
      const damp = Math.exp(-this.drag[i] * dt);
      this.vx[i] *= damp;
      this.vy[i] *= damp;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      i++;
    }
    this.count = n;
    if (this.recycle >= n) this.recycle = 0;
  }

  private copy(from: number, to: number): void {
    this.x[to] = this.x[from];
    this.y[to] = this.y[from];
    this.vx[to] = this.vx[from];
    this.vy[to] = this.vy[from];
    this.life[to] = this.life[from];
    this.maxLife[to] = this.maxLife[from];
    this.size[to] = this.size[from];
    this.drag[to] = this.drag[from];
    this.color[to] = this.color[from];
    this.shape[to] = this.shape[from];
  }

  clear(): void {
    this.count = 0;
    this.recycle = 0;
  }

  draw(ctx: CanvasRenderingContext2D, T: number, offsetX = 0, minX = -Infinity, maxX = Infinity): void {
    if (this.count === 0) return;
    const prevOp = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = 'lighter';
    let lastColor = -1;

    for (let i = 0; i < this.count; i++) {
      const rx = this.x[i];
      if (rx < minX || rx >= maxX) continue;
      const t = this.life[i] / this.maxLife[i];
      const c = this.color[i];
      const css = this.palette[c];
      if (c !== lastColor) {
        ctx.fillStyle = css;
        ctx.strokeStyle = css;
        lastColor = c;
      }
      ctx.globalAlpha = Math.min(1, t * 1.6);
      const px = (rx - offsetX) * T;
      const py = this.y[i] * T;
      const s = this.shape[i];

      if (s === PARTICLE_SPARK) {
        const vx = this.vx[i];
        const vy = this.vy[i];
        const spd = Math.hypot(vx, vy);
        const len = Math.max(2, Math.min(T * 0.9, spd * T * 0.055)) * t;
        const ux = spd > 0.01 ? vx / spd : 1;
        const uy = spd > 0.01 ? vy / spd : 0;
        ctx.lineWidth = Math.max(1, this.size[i] * T * 0.75 * t);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px - ux * len, py - uy * len);
        ctx.lineTo(px + ux * len * 0.4, py + uy * len * 0.4);
        ctx.stroke();
      } else if (s === PARTICLE_STAR) {
        const r = Math.max(1, this.size[i] * T * (0.5 + 0.8 * t));
        ctx.beginPath();
        ctx.moveTo(px, py - r);
        ctx.quadraticCurveTo(px, py, px + r, py);
        ctx.quadraticCurveTo(px, py, px, py + r);
        ctx.quadraticCurveTo(px, py, px - r, py);
        ctx.quadraticCurveTo(px, py, px, py - r);
        ctx.fill();
      } else {
        const r = Math.max(0.4, this.size[i] * T * (0.35 + 0.65 * t));
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = prevOp;
  }
}
