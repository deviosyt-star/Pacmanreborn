import { SIM_DT } from '../config/constants';

export class GameLoop {
  paused = false;
  private acc = 0;
  private raf = 0;
  private last = 0;
  private running = false;

  constructor(
    private readonly update: (dt: number) => void,
    private readonly render: (alpha: number, now: number) => void,
    private readonly step = SIM_DT,
    private readonly maxFrame = 0.1,
  ) {}

  advance(frameSeconds: number): number {
    if (this.paused) {
      this.acc = 0;
      return 0;
    }
    this.acc += Math.min(Math.max(frameSeconds, 0), this.maxFrame);
    let steps = 0;
    while (this.acc >= this.step) {
      this.update(this.step);
      this.acc -= this.step;
      steps++;
    }
    return steps;
  }

  get alpha(): number {
    return this.acc / this.step;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const frame = (now: number) => {
      if (!this.running) return;
      this.advance((now - this.last) / 1000);
      this.last = now;
      this.render(this.alpha, now / 1000);
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.acc = 0;
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
    this.last = performance.now();
  }
}
