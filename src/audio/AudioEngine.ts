import { LoopHandle, LoopKind, SoundName, SoundOpts, SOUNDS, startLoop } from './Synth';

const MIN_GAP: Partial<Record<SoundName, number>> = {
  waka1: 0.055,
  waka2: 0.055,
  warn: 0.1,
  click: 0.03,
  ghost: 0.05,
  warp: 0.25,
  release: 0.2,
  portalEnter: 0.22,
  portalExit: 0.22,
  boomTick: 0.055,
};

const BASE_ASSET_URL = typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : '/';
const INTRO_SAMPLE_URL = `${BASE_ASSET_URL}assets/aistudio/pacman_introduction_music-kp-826387403_1fa58727.mp3`;
const MUNCH_SAMPLE_URL = `${BASE_ASSET_URL}assets/aistudio/munch_1_a2fc5b7c.mp3`;

const INTRO_RATE = 1.06;
const INTRO_FALLBACK_DURATION = 4.02;
const INTRO_GAIN = 0.24;
const MUNCH_GAIN = 0.44;

interface MunchSample {
  buffer: AudioBuffer;
  start1: number;
  dur1: number;
  start2: number;
  dur2: number;
}

interface IntroSample {
  buffer: AudioBuffer;
  start: number;
  dur: number;
  effectiveDuration: number;
}

function analyzeTrim(buf: AudioBuffer, threshold: number): { start: number; end: number } {
  const ch = buf.getChannelData(0);
  const sr = buf.sampleRate;
  const n = ch.length;
  let first = 0;
  while (first < n && Math.abs(ch[first]) < threshold) first++;
  let last = n - 1;
  while (last > first && Math.abs(ch[last]) < threshold) last--;
  const pad = Math.floor(0.004 * sr);
  const start = Math.max(0, first - pad) / sr;
  const end = Math.min(n, last + 1 + pad) / sr;
  if (end <= start + 0.02) return { start: 0, end: buf.duration };
  return { start, end };
}

function analyzeMunch(buf: AudioBuffer): MunchSample {
  const { start, end } = analyzeTrim(buf, 0.006);
  const ch = buf.getChannelData(0);
  const sr = buf.sampleRate;
  const activeDur = end - start;

  // Locate the quiet valley between the two munch syllables ("wa" and "ka")
  const winSamples = Math.max(1, Math.floor(0.006 * sr));
  const searchFrom = Math.floor((start + activeDur * 0.34) * sr);
  const searchTo = Math.min(ch.length - winSamples, Math.floor((start + activeDur * 0.66) * sr));
  let bestIdx = Math.floor((start + activeDur * 0.48) * sr);
  let bestEnergy = Number.POSITIVE_INFINITY;
  for (let i = searchFrom; i < searchTo; i += 8) {
    let sum = 0;
    for (let k = 0; k < winSamples; k++) {
      const s = ch[i + k] ?? 0;
      sum += s * s;
    }
    if (sum < bestEnergy) {
      bestEnergy = sum;
      bestIdx = i + Math.floor(winSamples * 0.5);
    }
  }

  const split = bestIdx / sr;
  const dur1 = Math.max(0.055, split - start);
  // Skip forward slightly past the quiet valley into syllable 2's onset
  let onset2 = split;
  const maxOnset = Math.min(end - 0.04, split + 0.032);
  let p = Math.floor(split * sr);
  const pMax = Math.floor(maxOnset * sr);
  while (p < pMax && Math.abs(ch[p]) < 0.01) p++;
  onset2 = p / sr;
  const dur2 = Math.max(0.055, end - onset2);
  return { buffer: buf, start1: start, dur1, start2: onset2, dur2 };
}

function analyzeIntro(buf: AudioBuffer): IntroSample {
  const { start, end } = analyzeTrim(buf, 0.004);
  const dur = Math.max(0.5, end - start);
  return {
    buffer: buf,
    start,
    dur,
    effectiveDuration: dur / INTRO_RATE + 0.06,
  };
}

function defaultFactory(): AudioContext | null {
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  return Ctor ? new Ctor({ latencyHint: 'interactive' }) : null;
}

export interface Volumes {
  sfx: number;
  music: number;
  muted: boolean;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private wetBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private loop: { kind: Exclude<LoopKind, null>; handle: LoopHandle } | null = null;
  private lastPlayed = new Map<SoundName, number>();
  private volumes: Volumes = { sfx: 0.7, music: 0.5, muted: false };

  private rawMunch: Promise<ArrayBuffer | null> | null = null;
  private rawIntro: Promise<ArrayBuffer | null> | null = null;
  private munchSample: MunchSample | null = null;
  private introSample: IntroSample | null = null;
  private munchDecode: Promise<MunchSample | null> | null = null;
  private introDecode: Promise<IntroSample | null> | null = null;
  private readySession = 0;
  private activeReadySource: AudioBufferSourceNode | null = null;
  private activeReadyGain: GainNode | null = null;

  constructor(private readonly factory: () => AudioContext | null = defaultFactory) {
    this.prefetchSamples();
  }

  private prefetchSamples(): void {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return;
    if (!this.rawMunch) {
      this.rawMunch = fetch(MUNCH_SAMPLE_URL)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null);
    }
    if (!this.rawIntro) {
      this.rawIntro = fetch(INTRO_SAMPLE_URL)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null);
    }
  }

  private ensureSamplesDecoded(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.prefetchSamples();
    if (!this.munchDecode && this.rawMunch) {
      this.munchDecode = this.rawMunch
        .then((ab) => (ab ? ctx.decodeAudioData(ab.slice(0)) : null))
        .then((buf) => {
          if (!buf) return null;
          this.munchSample = analyzeMunch(buf);
          return this.munchSample;
        })
        .catch(() => null);
    }
    if (!this.introDecode && this.rawIntro) {
      this.introDecode = this.rawIntro
        .then((ab) => (ab ? ctx.decodeAudioData(ab.slice(0)) : null))
        .then((buf) => {
          if (!buf) return null;
          this.introSample = analyzeIntro(buf);
          return this.introSample;
        })
        .catch(() => null);
    }
  }

  getReadyDuration(): number {
    return this.introSample?.effectiveDuration ?? INTRO_FALLBACK_DURATION;
  }

  unlock(): boolean {
    if (!this.ctx) {
      try {
        this.ctx = this.factory();
      } catch {
        this.ctx = null;
      }
      if (!this.ctx) return false;
      const ctx = this.ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.15;

      this.master = ctx.createGain();
      this.sfxBus = ctx.createGain();
      this.wetBus = ctx.createGain();
      this.musicBus = ctx.createGain();

      // Subtle arcade delay echo send for dramatic stingers
      const delay = ctx.createDelay(0.5);
      delay.delayTime.value = 0.14;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.28;
      const echoFilter = ctx.createBiquadFilter();
      echoFilter.type = 'lowpass';
      echoFilter.frequency.value = 2600;
      const echoGain = ctx.createGain();
      echoGain.gain.value = 0.3;

      this.wetBus.connect(this.sfxBus);
      this.wetBus.connect(delay);
      delay.connect(echoFilter);
      echoFilter.connect(feedback);
      feedback.connect(delay);
      echoFilter.connect(echoGain);
      echoGain.connect(this.sfxBus);

      this.sfxBus.connect(this.master);
      this.musicBus.connect(this.master);
      this.master.connect(comp);
      comp.connect(ctx.destination);
      this.applyVolumes(true);
      this.ensureSamplesDecoded();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return true;
  }

  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  setVolumes(v: Partial<Volumes>): void {
    this.volumes = { ...this.volumes, ...v };
    this.applyVolumes(false);
  }

  getVolumes(): Volumes {
    return { ...this.volumes };
  }

  private applyVolumes(immediate: boolean): void {
    if (!this.ctx || !this.sfxBus || !this.musicBus || !this.master) return;
    const t = this.ctx.currentTime;
    const m = this.volumes.muted ? 0 : 0.55;
    const set = (g: GainNode, v: number) => {
      if (immediate) g.gain.setValueAtTime(v, t);
      else g.gain.setTargetAtTime(v, t, 0.02);
    };
    set(this.master, m);
    set(this.sfxBus, this.volumes.sfx * this.volumes.sfx * 0.9);
    set(this.musicBus, this.volumes.music * this.volumes.music * 0.9);
  }

  private playMunchSlice(second: boolean, opts: SoundOpts): boolean {
    const ctx = this.ctx;
    const s = this.munchSample;
    if (!ctx || !this.sfxBus || !s) return false;
    const now = ctx.currentTime + 0.003;
    const rate = (second ? 0.98 : 1.04) + (opts.progress ?? 0) * 0.16;
    const srcOffset = second ? s.start2 : s.start1;
    const rawDur = second ? s.dur2 : s.dur1;
    const playDur = rawDur / rate;

    const src = ctx.createBufferSource();
    src.buffer = s.buffer;
    src.playbackRate.setValueAtTime(rate, now);

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(4600, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(1e-4, now);
    g.gain.linearRampToValueAtTime(MUNCH_GAIN, now + 0.004);
    g.gain.setValueAtTime(MUNCH_GAIN, now + Math.max(0.005, playDur - 0.018));
    g.gain.exponentialRampToValueAtTime(1e-4, now + playDur);

    src.connect(flt);
    flt.connect(g);
    g.connect(this.sfxBus);
    src.start(now, srcOffset, rawDur + 0.004);
    src.stop(now + playDur + 0.01);
    return true;
  }

  stopReady(): void {
    this.readySession++;
    const ctx = this.ctx;
    const src = this.activeReadySource;
    const gain = this.activeReadyGain;
    this.activeReadySource = null;
    this.activeReadyGain = null;
    if (!ctx || !src) return;
    try {
      const t = ctx.currentTime;
      if (gain) {
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(Math.max(1e-4, gain.gain.value), t);
        gain.gain.linearRampToValueAtTime(1e-4, t + 0.04);
      }
      src.stop(t + 0.05);
    } catch {
      // ignore already-stopped node
    }
  }

  private startIntroBuffer(sample: IntroSample, skipElapsedSec = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.wetBus || ctx.state !== 'running' || this.volumes.muted) return;

    const srcOffset = sample.start + skipElapsedSec * INTRO_RATE;
    const remainingRaw = sample.dur - skipElapsedSec * INTRO_RATE;
    if (remainingRaw <= 0.05) return;
    const playDur = remainingRaw / INTRO_RATE;
    const now = ctx.currentTime + 0.004;

    const src = ctx.createBufferSource();
    src.buffer = sample.buffer;
    src.playbackRate.setValueAtTime(INTRO_RATE, now);

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(6500, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(1e-4, now);
    g.gain.linearRampToValueAtTime(INTRO_GAIN, now + 0.012);
    g.gain.setValueAtTime(INTRO_GAIN, now + Math.max(0.02, playDur - 0.09));
    g.gain.exponentialRampToValueAtTime(1e-4, now + playDur);

    const wetSend = ctx.createGain();
    wetSend.gain.setValueAtTime(0.18, now);

    src.connect(flt);
    flt.connect(g);
    g.connect(this.sfxBus);
    g.connect(wetSend);
    wetSend.connect(this.wetBus);

    src.onended = () => {
      if (this.activeReadySource === src) {
        this.activeReadySource = null;
        this.activeReadyGain = null;
      }
    };
    this.activeReadySource = src;
    this.activeReadyGain = g;
    src.start(now, srcOffset, remainingRaw + 0.01);
    src.stop(now + playDur + 0.02);
  }

  playReady(onDuration?: (durationSec: number) => void): void {
    this.stopReady();
    const session = this.readySession;
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.wetBus) return;
    this.ensureSamplesDecoded();

    if (this.introSample) {
      onDuration?.(this.introSample.effectiveDuration);
      if (ctx.state === 'running' && !this.volumes.muted) {
        this.startIntroBuffer(this.introSample, 0);
      }
      return;
    }

    const startedAt = performance.now();
    if (this.introDecode) {
      void this.introDecode.then((sample) => {
        if (session !== this.readySession) return;
        if (sample) {
          onDuration?.(sample.effectiveDuration);
          const elapsedSec = Math.max(0, (performance.now() - startedAt) / 1000);
          if (ctx.state === 'running' && !this.volumes.muted && elapsedSec < sample.effectiveDuration - 0.15) {
            this.startIntroBuffer(sample, elapsedSec);
          }
        } else if (ctx.state === 'running' && !this.volumes.muted) {
          try {
            SOUNDS.ready(ctx, this.sfxBus!, this.wetBus!, ctx.currentTime + 0.004, {});
          } catch {
            // ignore
          }
        }
      });
      return;
    }

    if (ctx.state === 'running' && !this.volumes.muted) {
      try {
        SOUNDS.ready(ctx, this.sfxBus, this.wetBus, ctx.currentTime + 0.004, {});
      } catch {
        // ignore
      }
    }
  }

  play(name: SoundName, opts: SoundOpts = {}): void {
    if (name === 'ready') {
      this.playReady();
      return;
    }
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.wetBus || ctx.state !== 'running' || this.volumes.muted) return;
    const gap = MIN_GAP[name];
    const now = ctx.currentTime;
    if (gap !== undefined) {
      const last = this.lastPlayed.get(name);
      if (last !== undefined && now - last < gap) return;
      this.lastPlayed.set(name, now);
    }
    if (name === 'waka1' || name === 'waka2') {
      if (this.playMunchSlice(name === 'waka2', opts)) return;
    }
    try {
      SOUNDS[name](ctx, this.sfxBus, this.wetBus, now + 0.004, opts);
    } catch {
      // ignore audio glitches
    }
  }

  setLoop(kind: LoopKind, rate = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    if (this.loop && this.loop.kind === kind) {
      this.loop.handle.setRate(rate);
      return;
    }
    if (this.loop) {
      this.loop.handle.stop(0.12);
      this.loop = null;
    }
    if (kind && ctx.state === 'running') {
      this.loop = { kind, handle: startLoop(ctx, this.musicBus, kind, rate) };
    }
  }

  suspend(): void {
    void this.ctx?.suspend().catch(() => {});
  }

  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }
}
