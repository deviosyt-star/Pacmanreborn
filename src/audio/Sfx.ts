import { Game } from '../game/Game';
import { AudioEngine } from './AudioEngine';
import { LoopKind } from './Synth';

function ambienceFor(game: Game): { kind: LoopKind; rate: number } {
  if (game.phase !== 'playing') return { kind: null, rate: 0 };
  if (game.ghosts.some((g) => g.state === 'eaten')) return { kind: 'eyes', rate: 0 };
  if (game.frightActive) return { kind: 'fright', rate: 0 };
  return { kind: 'siren', rate: Math.min(1, Math.max(0, game.rules.progress(game))) };
}

export class SfxController {
  private unbinds: (() => void)[] = [];
  private wakaToggle = false;
  private lastFlashStep = -1;
  private kind: LoopKind = null;

  constructor(private readonly sink: AudioEngine) {}

  bind(game: Game): void {
    this.unbind();
    this.wakaToggle = false;
    this.lastFlashStep = -1;
    const ev = game.events;
    const s = this.sink;

    this.unbinds.push(
      ev.on('dot', () => {
        this.wakaToggle = !this.wakaToggle;
        const progress = Math.min(1, Math.max(0, game.rules.progress(game)));
        s.play(this.wakaToggle ? 'waka1' : 'waka2', { progress });
      }),
      ev.on('pellet', () => s.play('pellet')),
      ev.on('ghostEaten', ({ chain }) => s.play('ghost', { chain })),
      ev.on('fruit', () => s.play('fruit')),
      ev.on('extraLife', () => s.play('extraLife')),
      ev.on('death', () => s.play('death')),
      ev.on('frightEnd', () => s.play('frightEnd')),
      ev.on('gameOver', () => s.play('gameOver')),
      ev.on('tunnelWarp', ({ isPlayer }) => {
        if (isPlayer) s.play('warp');
      }),
      ev.on('ghostRelease', () => s.play('release')),
      ev.on('bonus', ({ kind }) => {
        if (kind === 'time' || kind === 'cure' || kind === 'respawn') s.play('bonus');
        else if (kind === 'penalty' || kind === 'sick') s.play('penalty');
        else if (kind === 'hit' || kind === 'defeat') s.play('bossHit');
        else if (kind === 'telegraph' || kind === 'tick' || kind === 'blink') s.play('warn');
      }),
      ev.on('phase', ({ phase }) => {
        if (phase === 'levelClear') s.play('levelClear');
      }),
      ev.on('slinkyTelegraph', () => s.play('slinkyCue')),
      ev.on('slinkyAppear', () => s.play('slinkyAppear')),
      ev.on('pelletFreeze', () => s.play('freeze')),
      ev.on('pelletThaw', () => s.play('thaw')),
      ev.on('wispPickup', ({ kind }) => s.play(kind === 'blue' ? 'wispBlue' : 'wispOrange')),
      ev.on('wispBank', ({ count, blueCount }) => s.play('wispBank', { chain: blueCount > 0 ? 3 : Math.min(3, count) })),
      ev.on('wispDrop', () => s.play('wispDrop')),
      ev.on('chasySpot', () => s.play('chasySpot')),
      ev.on('boomTick', ({ progress, gain }) => s.play('boomTick', { progress, gain })),
      ev.on('boomExplode', () => s.play('boomExplode')),
    );
  }

  unbind(): void {
    for (const u of this.unbinds) u();
    this.unbinds = [];
  }

  update(game: Game): void {
    const a = ambienceFor(game);
    if (a.kind !== this.kind) this.kind = a.kind;
    this.sink.setLoop(a.kind, a.rate);

    const flashes = game.params.frightFlashes;
    if (game.phase === 'playing' && game.frightActive && flashes > 0 && game.frightTimer < flashes * 0.5) {
      const step = Math.floor(game.frightTimer / 0.25);
      if (step !== this.lastFlashStep) {
        this.lastFlashStep = step;
        this.sink.play('warn');
      }
    } else {
      this.lastFlashStep = -1;
    }
  }

  stop(): void {
    this.kind = null;
    this.sink.setLoop(null);
  }
}
