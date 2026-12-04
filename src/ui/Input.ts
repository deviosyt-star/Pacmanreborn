import { Direction, DOWN, LEFT, RIGHT, UP } from '../game/Direction';
import { InputSource } from '../game/GameState';

const KEYMAP: Record<string, Direction> = {
  ArrowUp: UP,
  KeyW: UP,
  ArrowLeft: LEFT,
  KeyA: LEFT,
  ArrowDown: DOWN,
  KeyS: DOWN,
  ArrowRight: RIGHT,
  KeyD: RIGHT,
};

const SWIPE_THRESHOLD = 18;

export class InputController implements InputSource {
  private holds = new Map<string, Direction>();
  private tap: { dir: Direction; at: number } | null = null;
  private cleanups: (() => void)[] = [];
  onPause: (() => void) | null = null;

  constructor(
    private readonly now: () => number = () => performance.now(),
    private readonly bufferMs = 450,
  ) {}

  getDesired(): Direction | null {
    if (this.holds.size > 0) {
      let last: Direction | null = null;
      for (const d of this.holds.values()) last = d;
      return last;
    }
    if (this.tap && this.now() - this.tap.at <= this.bufferMs) return this.tap.dir;
    return null;
  }

  clear(): void {
    this.holds.clear();
    this.tap = null;
  }

  press(dir: Direction): void {
    this.tap = { dir, at: this.now() };
  }

  holdPad(key: string, dir: Direction | null): void {
    if (dir === null) {
      this.holds.delete(key);
    } else {
      this.holds.set(key, dir);
      this.tap = { dir, at: this.now() };
    }
  }

  attachKeyboard(): void {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (!e.repeat) this.onPause?.();
        e.preventDefault();
        return;
      }
      const dir = KEYMAP[e.code];
      if (dir === undefined) return;
      e.preventDefault();
      this.holds.delete(e.code);
      this.holds.set(e.code, dir);
      this.tap = { dir, at: this.now() };
    };
    const up = (e: KeyboardEvent) => {
      this.holds.delete(e.code);
    };
    const blur = () => this.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    this.cleanups.push(() => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    });
  }

  attachSwipe(el: HTMLElement): () => void {
    let start: { id: number; x: number; y: number } | null = null;
    const downH = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      start = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const move = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_THRESHOLD) return;
      const dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? LEFT : RIGHT) : dy < 0 ? UP : DOWN;
      this.tap = { dir, at: this.now() };
      start = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const end = (e: PointerEvent) => {
      if (start && e.pointerId === start.id) start = null;
    };
    el.addEventListener('pointerdown', downH);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    const cleanup = () => {
      el.removeEventListener('pointerdown', downH);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
    };
    this.cleanups.push(cleanup);
    return cleanup;
  }

  dispose(): void {
    for (const c of this.cleanups) c();
    this.cleanups.length = 0;
    this.clear();
  }
}
