export type SoundName =
  | 'waka1'
  | 'waka2'
  | 'pellet'
  | 'ghost'
  | 'fruit'
  | 'death'
  | 'extraLife'
  | 'ready'
  | 'levelClear'
  | 'gameOver'
  | 'frightEnd'
  | 'warn'
  | 'click'
  | 'confirm'
  | 'bonus'
  | 'penalty'
  | 'bossHit'
  | 'warp'
  | 'release'
  | 'unlock'
  | 'achievement'
  | 'slinkyCue'
  | 'slinkyAppear'
  | 'freeze'
  | 'thaw'
  | 'wispOrange'
  | 'wispBlue'
  | 'wispBank'
  | 'wispDrop'
  | 'portalEnter'
  | 'portalExit'
  | 'chasySpot'
  | 'boomTick'
  | 'boomExplode'
  | 'whoosh';

export type LoopKind = 'siren' | 'fright' | 'eyes' | null;

export interface SoundOpts {
  chain?: number;
  progress?: number;
  gain?: number;
}

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

interface ToneOpts {
  type?: OscillatorType;
  freq: number;
  freqEnd?: number;
  dur: number;
  gain?: number;
  attack?: number;
  release?: number;
  filterFreq?: number;
  vibrato?: { rate: number; depth: number };
}

function tone(ctx: AudioContext, dest: AudioNode, t: number, o: ToneOpts) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = o.type ?? 'square';
  osc.frequency.setValueAtTime(o.freq, t);
  if (o.freqEnd !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.freqEnd), t + o.dur);
  }
  const a = Math.min(o.attack ?? 0.004, o.dur * 0.4);
  const r = Math.min(o.release ?? 0.06, o.dur * 0.6);
  const peak = o.gain ?? 0.25;
  g.gain.setValueAtTime(1e-4, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + Math.max(a, o.dur - r));
  g.gain.exponentialRampToValueAtTime(1e-4, t + o.dur);

  if (o.vibrato) {
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = o.vibrato.rate;
    depth.gain.value = o.vibrato.depth;
    lfo.connect(depth);
    depth.connect(osc.frequency);
    lfo.start(t);
    lfo.stop(t + o.dur + 0.02);
  }

  if (o.filterFreq) {
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(o.filterFreq, t);
    osc.connect(flt);
    flt.connect(g);
  } else {
    osc.connect(g);
  }

  g.connect(dest);
  osc.start(t);
  osc.stop(t + o.dur + 0.02);
}

const noiseBuffers = new WeakMap<AudioContext, AudioBuffer>();

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  let b = noiseBuffers.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1), ctx.sampleRate);
    const d = b.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < d.length; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      d[i] = (s / 4294967296) * 2 - 1;
    }
    noiseBuffers.set(ctx, b);
  }
  return b;
}

interface NoiseOpts {
  dur: number;
  gain: number;
  type?: BiquadFilterType;
  freq: number;
  freqEnd?: number;
  q?: number;
}

function noise(ctx: AudioContext, dest: AudioNode, t: number, o: NoiseOpts) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const f = ctx.createBiquadFilter();
  f.type = o.type ?? 'bandpass';
  f.Q.value = o.q ?? 1;
  f.frequency.setValueAtTime(o.freq, t);
  if (o.freqEnd !== undefined) {
    f.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), t + o.dur);
  }
  const g = ctx.createGain();
  g.gain.setValueAtTime(1e-4, t);
  g.gain.exponentialRampToValueAtTime(o.gain, t + 0.006);
  g.gain.exponentialRampToValueAtTime(1e-4, t + o.dur);
  src.connect(f);
  f.connect(g);
  g.connect(dest);
  src.start(t);
  src.stop(t + Math.min(o.dur + 0.02, 0.98));
}

export const SOUNDS: Record<
  SoundName,
  (c: AudioContext, dry: AudioNode, wet: AudioNode, t: number, o: SoundOpts) => number
> = {
  waka1: (c, dry, _wet, t, o) => {
    const lift = 1 + (o.progress ?? 0) * 0.22;
    tone(c, dry, t, { type: 'triangle', freq: 440 * lift, freqEnd: 255 * lift, dur: 0.072, gain: 0.24 });
    tone(c, dry, t, { type: 'sine', freq: 220 * lift, freqEnd: 130 * lift, dur: 0.068, gain: 0.09 });
    return 0.09;
  },
  waka2: (c, dry, _wet, t, o) => {
    const lift = 1 + (o.progress ?? 0) * 0.22;
    tone(c, dry, t, { type: 'triangle', freq: 265 * lift, freqEnd: 485 * lift, dur: 0.072, gain: 0.24 });
    tone(c, dry, t, { type: 'sine', freq: 132 * lift, freqEnd: 242 * lift, dur: 0.068, gain: 0.09 });
    return 0.09;
  },
  pellet: (c, dry, wet, t) => {
    tone(c, wet, t, { type: 'sawtooth', freq: 130, freqEnd: 920, dur: 0.34, gain: 0.14, release: 0.14, filterFreq: 3200 });
    tone(c, dry, t, { type: 'sine', freq: 80, freqEnd: 38, dur: 0.36, gain: 0.22 });
    noise(c, wet, t, { dur: 0.34, gain: 0.08, type: 'highpass', freq: 800, freqEnd: 4800 });
    [1319, 1568, 2093].forEach((f, idx) => {
      tone(c, wet, t + 0.06 + idx * 0.055, { type: 'triangle', freq: f, dur: 0.2, gain: 0.1 });
    });
    return 0.45;
  },
  ghost: (c, dry, wet, t, o) => {
    const chain = Math.min(4, Math.max(1, o.chain ?? 1));
    const base = 392 * Math.pow(2, (chain - 1) / 3);
    tone(c, dry, t, { type: 'sine', freq: 110, freqEnd: 42, dur: 0.18, gain: 0.24 });
    tone(c, wet, t, { type: 'square', freq: base, freqEnd: base * 2.5, dur: 0.22, gain: 0.16, filterFreq: 3600 });
    tone(c, wet, t, { type: 'triangle', freq: base * 2, freqEnd: base * 3.1, dur: 0.18, gain: 0.14 });
    noise(c, wet, t, { dur: 0.11, gain: 0.1, type: 'bandpass', freq: 1900, freqEnd: 700, q: 0.9 });
    if (chain >= 2) {
      tone(c, wet, t + 0.1, { type: 'triangle', freq: base * 1.25, dur: 0.22, gain: 0.13 });
    }
    if (chain >= 3) {
      tone(c, wet, t + 0.14, { type: 'triangle', freq: base, dur: 0.3, gain: 0.14 });
      tone(c, wet, t + 0.14, { type: 'triangle', freq: base * 1.26, dur: 0.3, gain: 0.12 });
      tone(c, wet, t + 0.14, { type: 'triangle', freq: base * 1.5, dur: 0.3, gain: 0.12 });
    }
    if (chain >= 4) {
      tone(c, wet, t + 0.2, { type: 'sine', freq: base * 2, dur: 0.35, gain: 0.16 });
    }
    return chain >= 3 ? 0.5 : 0.28;
  },
  fruit: (c, _dry, wet, t) => {
    tone(c, wet, t, { type: 'triangle', freq: 988, dur: 0.09, gain: 0.2 });
    tone(c, wet, t + 0.075, { type: 'triangle', freq: 1319, dur: 0.26, gain: 0.22, release: 0.15 });
    tone(c, wet, t + 0.075, { type: 'sine', freq: 2637, dur: 0.22, gain: 0.09 });
    return 0.38;
  },
  death: (c, dry, wet, t) => {
    tone(c, wet, t, {
      type: 'triangle',
      freq: 760,
      freqEnd: 88,
      dur: 1.22,
      gain: 0.26,
      release: 0.25,
      vibrato: { rate: 10, depth: 26 },
    });
    tone(c, dry, t, { type: 'sawtooth', freq: 380, freqEnd: 44, dur: 1.22, gain: 0.08, release: 0.25, filterFreq: 1200 });
    noise(c, wet, t + 1.22, { dur: 0.24, gain: 0.22, type: 'lowpass', freq: 2000, freqEnd: 110 });
    tone(c, dry, t + 1.22, { type: 'sine', freq: 150, freqEnd: 34, dur: 0.34, gain: 0.32 });
    return 1.6;
  },
  extraLife: (c, _dry, wet, t) => {
    [72, 76, 79, 84].forEach((n, i) => {
      tone(c, wet, t + i * 0.085, { type: 'square', freq: midi(n), dur: 0.12, gain: 0.12, filterFreq: 3500 });
      tone(c, wet, t + i * 0.085, { type: 'triangle', freq: midi(n + 12), dur: 0.14, gain: 0.1 });
    });
    tone(c, wet, t + 0.34, { type: 'triangle', freq: midi(84), dur: 0.38, gain: 0.16, release: 0.2 });
    return 0.72;
  },
  ready: (c, dry, wet, t) => {
    [64, 67, 71, 76, 71, 67, 76].forEach((n, i) => {
      tone(c, wet, t + i * 0.095, { type: 'triangle', freq: midi(n), dur: 0.1, gain: 0.15 });
      tone(c, dry, t + i * 0.095, { type: 'sine', freq: midi(n - 12), dur: 0.11, gain: 0.14 });
    });
    tone(c, wet, t + 0.66, { type: 'sine', freq: midi(88), dur: 0.22, gain: 0.1, release: 0.15 });
    return 0.85;
  },
  levelClear: (c, dry, wet, t) => {
    [60, 64, 67, 72, 76, 79, 84].forEach((n, i) => {
      tone(c, wet, t + i * 0.085, { type: 'triangle', freq: midi(n), dur: 0.13, gain: 0.15 });
      tone(c, dry, t + i * 0.085, { type: 'sine', freq: midi(n - 12), dur: 0.13, gain: 0.14 });
    });
    const end = t + 7 * 0.085;
    for (const n of [72, 76, 79, 84]) {
      tone(c, wet, end, { type: 'triangle', freq: midi(n), dur: 0.78, gain: 0.11, release: 0.45 });
    }
    noise(c, wet, end, { dur: 0.55, gain: 0.06, type: 'highpass', freq: 5200, freqEnd: 9600 });
    return 1.45;
  },
  gameOver: (c, dry, wet, t) => {
    [67, 64, 60, 55].forEach((n, i) => {
      tone(c, wet, t + i * 0.24, { type: 'triangle', freq: midi(n), freqEnd: midi(n) * 0.965, dur: 0.28, gain: 0.2, release: 0.12 });
      tone(c, dry, t + i * 0.24, { type: 'sine', freq: midi(n - 12), dur: 0.24, gain: 0.1 });
    });
    tone(c, wet, t + 0.96, { type: 'triangle', freq: midi(43), freqEnd: midi(40), dur: 0.95, gain: 0.22, release: 0.5 });
    return 1.9;
  },
  frightEnd: (c, _dry, wet, t) => {
    tone(c, wet, t, { type: 'sawtooth', freq: 440, freqEnd: 105, dur: 0.3, gain: 0.12, filterFreq: 1600 });
    return 0.32;
  },
  warn: (c, dry, _wet, t) => {
    tone(c, dry, t, { type: 'square', freq: 1320, dur: 0.035, gain: 0.065, attack: 0.002, release: 0.02, filterFreq: 2800 });
    return 0.05;
  },
  click: (c, dry, _wet, t) => {
    tone(c, dry, t, { type: 'triangle', freq: 920, freqEnd: 680, dur: 0.036, gain: 0.09, release: 0.015 });
    return 0.05;
  },
  confirm: (c, _dry, wet, t) => {
    tone(c, wet, t, { type: 'triangle', freq: 660, dur: 0.055, gain: 0.11 });
    tone(c, wet, t + 0.05, { type: 'triangle', freq: 990, dur: 0.11, gain: 0.11 });
    return 0.18;
  },
  bonus: (c, _dry, wet, t) => {
    tone(c, wet, t, { type: 'triangle', freq: 784, dur: 0.09, gain: 0.16 });
    tone(c, wet, t + 0.07, { type: 'triangle', freq: 1175, dur: 0.16, gain: 0.16 });
    tone(c, wet, t + 0.07, { type: 'sine', freq: 2349, dur: 0.16, gain: 0.06 });
    return 0.24;
  },
  penalty: (c, dry, wet, t) => {
    tone(c, wet, t, { type: 'sawtooth', freq: 300, freqEnd: 105, dur: 0.24, gain: 0.14, release: 0.08, filterFreq: 1400 });
    tone(c, dry, t, { type: 'square', freq: 150, freqEnd: 68, dur: 0.22, gain: 0.08 });
    return 0.26;
  },
  bossHit: (c, dry, wet, t) => {
    tone(c, dry, t, { type: 'sine', freq: 145, freqEnd: 36, dur: 0.42, gain: 0.34 });
    noise(c, wet, t, { dur: 0.24, gain: 0.16, type: 'lowpass', freq: 2600, freqEnd: 280 });
    tone(c, wet, t + 0.02, { type: 'square', freq: 523, freqEnd: 1047, dur: 0.18, gain: 0.12, filterFreq: 3200 });
    tone(c, wet, t + 0.12, { type: 'triangle', freq: 784, dur: 0.32, gain: 0.12 });
    tone(c, wet, t + 0.12, { type: 'triangle', freq: 988, dur: 0.32, gain: 0.1 });
    return 0.52;
  },
  warp: (c, _dry, wet, t) => {
    tone(c, wet, t, { type: 'sine', freq: 340, freqEnd: 920, dur: 0.16, gain: 0.11, release: 0.06 });
    noise(c, wet, t, { dur: 0.16, gain: 0.045, type: 'bandpass', freq: 1200, freqEnd: 3200, q: 2.2 });
    return 0.18;
  },
  release: (c, _dry, wet, t) => {
    tone(c, wet, t, { type: 'sine', freq: 523, freqEnd: 784, dur: 0.14, gain: 0.075, release: 0.08 });
    return 0.16;
  },
  unlock: (c, _dry, wet, t) => {
    [65, 69, 72, 77, 81].forEach((n, i) => {
      tone(c, wet, t + i * 0.06, { type: 'triangle', freq: midi(n), dur: 0.18, gain: 0.12 });
    });
    return 0.5;
  },
  achievement: (c, dry, wet, t) => {
    const notes = [72, 76, 79, 84];
    notes.forEach((n, i) => {
      const start = t + i * 0.068;
      const last = i === notes.length - 1;
      tone(c, wet, start, {
        type: 'triangle',
        freq: midi(n),
        dur: last ? 0.48 : 0.14,
        gain: last ? 0.16 : 0.13,
        release: last ? 0.28 : 0.06,
      });
      tone(c, dry, start, {
        type: 'sine',
        freq: midi(n + 12),
        dur: last ? 0.42 : 0.11,
        gain: last ? 0.08 : 0.06,
        release: last ? 0.24 : 0.05,
      });
    });
    tone(c, wet, t + 3 * 0.068, { type: 'sine', freq: midi(79), dur: 0.44, gain: 0.09, release: 0.26 });
    noise(c, wet, t + 3 * 0.068, { dur: 0.26, gain: 0.045, type: 'highpass', freq: 4800, freqEnd: 9200 });
    return 0.72;
  },
  slinkyCue: (c, dry, wet, t) => {
    tone(c, wet, t, { type: 'sine', freq: 520, freqEnd: 1180, dur: 0.12, gain: 0.13, release: 0.04 });
    tone(c, dry, t + 0.09, { type: 'triangle', freq: 980, freqEnd: 620, dur: 0.14, gain: 0.11, release: 0.05 });
    noise(c, wet, t, { dur: 0.18, gain: 0.04, type: 'bandpass', freq: 1800, freqEnd: 3400, q: 2.5 });
    return 0.26;
  },
  slinkyAppear: (c, dry, wet, t) => {
    tone(c, wet, t, { type: 'triangle', freq: 290, freqEnd: 880, dur: 0.14, gain: 0.15, release: 0.05 });
    tone(c, dry, t, { type: 'sine', freq: 180, freqEnd: 90, dur: 0.12, gain: 0.14 });
    return 0.18;
  },
  freeze: (c, _dry, wet, t) => {
    [1760, 1397, 1047].forEach((f, i) => {
      tone(c, wet, t + i * 0.04, { type: 'triangle', freq: f, dur: 0.16, gain: 0.12, release: 0.08 });
    });
    noise(c, wet, t, { dur: 0.2, gain: 0.075, type: 'highpass', freq: 3400, freqEnd: 7800 });
    return 0.3;
  },
  thaw: (c, _dry, wet, t) => {
    tone(c, wet, t, { type: 'sine', freq: 784, freqEnd: 1175, dur: 0.14, gain: 0.09, release: 0.06 });
    return 0.18;
  },
  wispOrange: (c, _dry, wet, t) => {
    tone(c, wet, t, { type: 'triangle', freq: 620, freqEnd: 980, dur: 0.14, gain: 0.14, release: 0.05 });
    tone(c, wet, t + 0.05, { type: 'sine', freq: 1240, freqEnd: 1560, dur: 0.12, gain: 0.08 });
    return 0.2;
  },
  wispBlue: (c, dry, wet, t) => {
    [784, 1175, 1568].forEach((f, i) => {
      tone(c, wet, t + i * 0.045, { type: 'triangle', freq: f, dur: 0.22, gain: 0.13, release: 0.12 });
    });
    tone(c, dry, t, { type: 'sine', freq: 392, freqEnd: 784, dur: 0.18, gain: 0.12 });
    return 0.34;
  },
  wispBank: (c, dry, wet, t, o) => {
    const rich = Math.min(3, Math.max(1, o.chain ?? 1));
    tone(c, dry, t, { type: 'sine', freq: 140, freqEnd: 58, dur: 0.3, gain: 0.22 });
    noise(c, wet, t, { dur: 0.28, gain: 0.09, type: 'bandpass', freq: 900, freqEnd: 3200, q: 1.4 });
    [523, 659, 784, 1047].slice(0, 2 + rich).forEach((f, i) => {
      tone(c, wet, t + i * 0.045, { type: 'triangle', freq: f, dur: 0.28, gain: 0.14, release: 0.15 });
    });
    return 0.42;
  },
  wispDrop: (c, _dry, wet, t) => {
    tone(c, wet, t, { type: 'sawtooth', freq: 540, freqEnd: 180, dur: 0.24, gain: 0.11, filterFreq: 1800 });
    return 0.28;
  },
  portalEnter: (c, dry, wet, t) => {
    // Dimensional suction pull: soft downward warp whoosh + subtle harmonic shimmer
    tone(c, wet, t, { type: 'sine', freq: 620, freqEnd: 190, dur: 0.2, gain: 0.068, release: 0.08 });
    tone(c, wet, t + 0.03, { type: 'triangle', freq: 440, freqEnd: 980, dur: 0.17, gain: 0.042, release: 0.06 });
    tone(c, dry, t, { type: 'sine', freq: 160, freqEnd: 68, dur: 0.14, gain: 0.06 });
    noise(c, wet, t, { dur: 0.19, gain: 0.026, type: 'bandpass', freq: 2400, freqEnd: 520, q: 2.6 });
    return 0.22;
  },
  portalExit: (c, dry, wet, t) => {
    // Sparkling dimensional exit: crisp upward phase sweep + gentle chime pop
    tone(c, wet, t, { type: 'sine', freq: 260, freqEnd: 960, dur: 0.18, gain: 0.068, release: 0.07 });
    tone(c, wet, t + 0.025, { type: 'triangle', freq: 880, dur: 0.14, gain: 0.042, release: 0.08 });
    tone(c, wet, t + 0.055, { type: 'triangle', freq: 1319, dur: 0.18, gain: 0.045, release: 0.11 });
    tone(c, dry, t, { type: 'sine', freq: 95, freqEnd: 220, dur: 0.1, gain: 0.05 });
    noise(c, wet, t, { dur: 0.16, gain: 0.024, type: 'bandpass', freq: 900, freqEnd: 3600, q: 2.4 });
    return 0.25;
  },
  chasySpot: (c, dry, wet, t) => {
    // Snappy predator lock-on alert
    tone(c, dry, t, { type: 'sine', freq: 170, freqEnd: 70, dur: 0.14, gain: 0.16 });
    tone(c, wet, t, { type: 'sawtooth', freq: 520, freqEnd: 1080, dur: 0.11, gain: 0.11, filterFreq: 3200 });
    tone(c, wet, t + 0.075, { type: 'triangle', freq: 980, freqEnd: 1480, dur: 0.13, gain: 0.12, release: 0.05 });
    noise(c, wet, t, { dur: 0.12, gain: 0.05, type: 'bandpass', freq: 2200, freqEnd: 4200, q: 2 });
    return 0.24;
  },
  boomTick: (c, dry, wet, t, o) => {
    const vol = Math.max(0.04, Math.min(1, o.gain ?? 1));
    const p = Math.max(0, Math.min(1, o.progress ?? 0));
    const pitch = 880 + p * 740;
    tone(c, dry, t, {
      type: 'square',
      freq: pitch,
      freqEnd: pitch * 0.72,
      dur: 0.045,
      gain: 0.14 * vol,
      attack: 0.002,
      release: 0.018,
      filterFreq: 3400,
    });
    tone(c, wet, t, { type: 'triangle', freq: pitch * 1.5, dur: 0.036, gain: 0.075 * vol, attack: 0.002, release: 0.015 });
    noise(c, dry, t, { dur: 0.025, gain: 0.055 * vol, type: 'highpass', freq: 2600 });
    return 0.06;
  },
  boomExplode: (c, dry, wet, t) => {
    tone(c, dry, t, { type: 'sine', freq: 155, freqEnd: 28, dur: 0.56, gain: 0.42, release: 0.2 });
    tone(c, dry, t, { type: 'sawtooth', freq: 110, freqEnd: 32, dur: 0.44, gain: 0.22, filterFreq: 680 });
    noise(c, wet, t, { dur: 0.58, gain: 0.34, type: 'lowpass', freq: 3400, freqEnd: 160, q: 0.8 });
    noise(c, dry, t + 0.03, { dur: 0.34, gain: 0.18, type: 'bandpass', freq: 1100, freqEnd: 320, q: 1.4 });
    return 0.62;
  },
  whoosh: (c, dry, wet, t) => {
    noise(c, wet, t, { dur: 0.28, gain: 0.16, type: 'bandpass', freq: 260, freqEnd: 2600, q: 1.5 });
    noise(c, wet, t + 0.12, { dur: 0.24, gain: 0.1, type: 'bandpass', freq: 2400, freqEnd: 460, q: 1.8 });
    tone(c, dry, t, { type: 'sine', freq: 135, freqEnd: 420, dur: 0.24, gain: 0.13, release: 0.1 });
    tone(c, wet, t + 0.08, { type: 'triangle', freq: 784, dur: 0.18, gain: 0.08, release: 0.12 });
    tone(c, wet, t + 0.13, { type: 'triangle', freq: 1175, dur: 0.22, gain: 0.07, release: 0.14 });
    return 0.36;
  },
};

export interface LoopHandle {
  setRate(rate: number): void;
  stop(fade: number): void;
}

export function startLoop(
  ctx: AudioContext,
  dest: AudioNode,
  kind: Exclude<LoopKind, null>,
  rate = 0,
): LoopHandle {
  const out = ctx.createGain();
  const osc = ctx.createOscillator();
  const sub = ctx.createOscillator();
  const subGain = ctx.createGain();
  const lfo = ctx.createOscillator();
  const lfoDepth = ctx.createGain();

  let base: number;
  let level: number;
  let chain: AudioNode = osc;

  switch (kind) {
    case 'siren': {
      osc.type = 'triangle';
      sub.type = 'sine';
      base = 178;
      lfo.frequency.value = 1.85;
      lfoDepth.gain.value = 34;
      level = 0.068;
      subGain.gain.value = 0.35;
      break;
    }
    case 'fright': {
      osc.type = 'sawtooth';
      sub.type = 'square';
      base = 128;
      lfo.frequency.value = 7.8;
      lfoDepth.gain.value = 54;
      level = 0.052;
      subGain.gain.value = 0.25;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 880;
      osc.connect(f);
      sub.connect(subGain);
      subGain.connect(f);
      chain = f;
      break;
    }
    case 'eyes': {
      osc.type = 'sine';
      sub.type = 'triangle';
      base = 740;
      lfo.frequency.value = 5.8;
      lfoDepth.gain.value = 240;
      level = 0.048;
      subGain.gain.value = 0.2;
      break;
    }
  }

  const clamped = (r: number) => Math.max(0, Math.min(1, r));
  const setBase = (r: number) => {
    const cr = clamped(r);
    const freq = kind === 'siren' ? base + cr * 165 : base;
    osc.frequency.setTargetAtTime(freq, ctx.currentTime, 0.08);
    sub.frequency.setTargetAtTime(freq * 0.5, ctx.currentTime, 0.08);
    if (kind === 'siren') {
      lfo.frequency.setTargetAtTime(1.85 + cr * 1.4, ctx.currentTime, 0.12);
    }
  };

  const initialFreq = kind === 'siren' ? base + clamped(rate) * 165 : base;
  osc.frequency.value = initialFreq;
  sub.frequency.value = initialFreq * 0.5;
  lfo.connect(lfoDepth);
  lfoDepth.connect(osc.frequency);

  if (kind !== 'fright') {
    sub.connect(subGain);
    subGain.connect(out);
  }
  chain.connect(out);
  out.connect(dest);

  const t0 = ctx.currentTime;
  out.gain.setValueAtTime(1e-4, t0);
  out.gain.linearRampToValueAtTime(level, t0 + 0.09);
  osc.start(t0);
  sub.start(t0);
  lfo.start(t0);

  return {
    setRate: setBase,
    stop(fade: number) {
      const t = ctx.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(Math.max(1e-4, out.gain.value), t);
      out.gain.linearRampToValueAtTime(1e-4, t + fade);
      osc.stop(t + fade + 0.03);
      sub.stop(t + fade + 0.03);
      lfo.stop(t + fade + 0.03);
    },
  };
}
