function parseHexRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (!Number.isFinite(n)) return [47, 107, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export class TitleBackdrop {
  private ctx: CanvasRenderingContext2D | null;
  private raf = 0;
  private running = false;
  private stars: { x: number; y: number; z: number; s: number }[] = [];
  private accent = '#2f6bff';
  private accentRgb: [number, number, number] = [47, 107, 255];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly reducedMotion: () => boolean,
  ) {
    this.ctx = canvas.getContext('2d');
    for (let i = 0; i < 65; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random() * 0.65,
        z: 0.3 + Math.random() * 0.7,
        s: 0.7 + Math.random() * 1.4,
      });
    }
  }

  setAccent(hex: string): void {
    this.accent = hex;
    this.accentRgb = parseHexRgb(hex);
  }

  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    if (!this.running || this.reducedMotion()) this.draw(0);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.resize();
    const frame = (now: number) => {
      if (!this.running) return;
      this.draw(this.reducedMotion() ? 0 : now / 1000);
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private draw(t: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const [r, g, b] = this.accentRgb;
    const reduced = this.reducedMotion();
    ctx.clearRect(0, 0, W, H);

    // Smooth sliding background light tinted to current chosen map color
    const phase = reduced ? 0.55 : (t * 0.14) % 1;
    const slideX = (-0.35 + phase * 1.7) * W;
    const slideY = (0.42 + (reduced ? 0 : Math.sin(t * 0.55) * 0.08)) * H;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // Wide diagonal volumetric light sweep
    const beamHalf = Math.max(W * 0.28, 220);
    const tilt = H * 0.24;
    const beamGrad = ctx.createLinearGradient(
      slideX - beamHalf,
      0,
      slideX + beamHalf,
      tilt,
    );
    beamGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
    beamGrad.addColorStop(0.32, `rgba(${r}, ${g}, ${b}, 0.08)`);
    beamGrad.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.22)`);
    beamGrad.addColorStop(0.68, `rgba(${r}, ${g}, ${b}, 0.08)`);
    beamGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(slideX - beamHalf * 1.1, 0);
    ctx.lineTo(slideX + beamHalf * 1.1, 0);
    ctx.lineTo(slideX + beamHalf * 0.72, H);
    ctx.lineTo(slideX - beamHalf * 1.48, H);
    ctx.closePath();
    ctx.fill();

    // Soft radial light bloom sliding behind the UI
    const rad = Math.max(W, H) * 0.44;
    const halo = ctx.createRadialGradient(slideX, slideY, 0, slideX, slideY, rad);
    halo.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.24)`);
    halo.addColorStop(0.4, `rgba(${r}, ${g}, ${b}, 0.09)`);
    halo.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // Subtle twinkling starfield above the horizon (brightens slightly as the light sweeps past)
    for (const st of this.stars) {
      const sx = st.x * W;
      const sy = st.y * H;
      const dist = Math.abs(sx - slideX) / Math.max(W * 0.24, 140);
      const boost = Math.max(0, 1 - dist) * 0.35;
      const a = 0.2 + 0.4 * (0.5 + 0.5 * Math.sin(t * 2 * st.z + st.x * 25)) + boost;
      ctx.fillStyle =
        boost > 0.05
          ? `rgba(${Math.round(210 + (r - 210) * boost)}, ${Math.round(225 + (g - 225) * boost)}, ${Math.round(255 + (b - 255) * boost)}, ${Math.min(0.95, a).toFixed(3)})`
          : `rgba(210, 225, 255, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, st.s * (W > 900 ? 1.2 : 0.9) * (1 + boost * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }

    // Perspective neon arcade floor grid at bottom 38%
    const horizon = H * 0.62;
    const depth = H - horizon;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, horizon, W, depth);
    ctx.clip();

    const grad = ctx.createLinearGradient(0, horizon, 0, H);
    grad.addColorStop(0, 'rgba(4, 8, 30, 0)');
    grad.addColorStop(0.25, `rgba(${r}, ${g}, ${b}, 0.14)`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0.28)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, horizon, W, depth);

    // Horizon reflection where the sliding light hits the floor
    const floorGlow = ctx.createRadialGradient(slideX, horizon + depth * 0.22, 0, slideX, horizon + depth * 0.22, Math.max(W * 0.36, 220));
    floorGlow.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.26)`);
    floorGlow.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.08)`);
    floorGlow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = floorGlow;
    ctx.fillRect(0, horizon, W, depth);

    ctx.strokeStyle = this.accent;
    ctx.lineWidth = Math.max(1, W * 0.0008);

    // Horizontal perspective scanlines moving forward
    const rows = 10;
    const scroll = reduced ? 0 : (t * 0.65) % 1;
    for (let i = 0; i < rows; i++) {
      const u = (i + scroll) / rows;
      const y = horizon + Math.pow(u, 2.2) * depth;
      ctx.globalAlpha = Math.min(0.28, u * 0.3);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Radiating vertical perspective lines
    const cols = 16;
    const cx = W * 0.5;
    ctx.globalAlpha = 0.18;
    for (let i = -cols; i <= cols; i++) {
      const bx = cx + i * (W / cols) * 1.9;
      ctx.beginPath();
      ctx.moveTo(cx + i * (W / cols) * 0.22, horizon);
      ctx.lineTo(bx, H);
      ctx.stroke();
    }
    ctx.restore();
  }
}
