// Procedural 8-frame pixel-art starburst explosion sprite generator and renderer
// Styled with crisp 1px dark-crimson outlines, layered red/orange/yellow fire lobes,
// hot inner pockets, hollow dissipation frames, and flying pixel sparks.

const GRID = 36;
const HALF = GRID / 2;
const FRAME_COUNT = 8;

// Palette indices:
// 0 = transparent
// 1 = #8f0602 (dark crimson outline & burnt sparks)
// 2 = #df2904 (deep fiery red)
// 3 = #ff7b08 (bright flame orange)
// 4 = #ffe636 (blazing yellow core & heat pockets)
// 5 = #fff9bd (incandescent ignition core in early frames)
const PALETTE: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],
  [143, 6, 2],
  [223, 41, 4],
  [255, 123, 8],
  [255, 230, 54],
  [255, 249, 189],
];

const SPARK_SEEDS: readonly { ang: number; baseR: number; speed: number; color: number; wide?: boolean; tall?: boolean }[] = [
  { ang: -1.57, baseR: 0.62, speed: 0.36, color: 3, tall: true },
  { ang: -1.08, baseR: 0.64, speed: 0.32, color: 2 },
  { ang: -0.78, baseR: 0.66, speed: 0.34, color: 3 },
  { ang: -0.34, baseR: 0.62, speed: 0.38, color: 4 },
  { ang: -0.05, baseR: 0.68, speed: 0.34, color: 3, wide: true },
  { ang: 0.28, baseR: 0.65, speed: 0.31, color: 2 },
  { ang: 0.72, baseR: 0.64, speed: 0.35, color: 3 },
  { ang: 1.05, baseR: 0.66, speed: 0.33, color: 1 },
  { ang: 1.54, baseR: 0.64, speed: 0.32, color: 2 },
  { ang: 1.98, baseR: 0.65, speed: 0.35, color: 1 },
  { ang: 2.34, baseR: 0.63, speed: 0.34, color: 2 },
  { ang: 2.78, baseR: 0.67, speed: 0.36, color: 4 },
  { ang: 3.12, baseR: 0.68, speed: 0.35, color: 2, wide: true },
  { ang: -2.68, baseR: 0.63, speed: 0.34, color: 1 },
  { ang: -2.26, baseR: 0.65, speed: 0.33, color: 2 },
  { ang: -1.94, baseR: 0.64, speed: 0.36, color: 3 },
];

function hash2(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function buildFrameCanvas(frameIdx: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = GRID;
  canvas.height = GRID;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const grid = new Uint8Array(GRID * GRID);
  const t = frameIdx / (FRAME_COUNT - 1);

  // Radius curve across the 8 frames: snaps open rapidly, boils at peak, then breaks apart
  const radiusProfile = [0.42, 0.72, 0.92, 0.98, 0.95, 0.88, 0.78, 0.62];
  const baseScale = radiusProfile[frameIdx] * (HALF - 4.2);

  // Lobes + starburst spikes parameterized by frame so the fireball visibly boils
  const phaseA = frameIdx * 0.42;
  const phaseB = frameIdx * -0.58;

  for (let py = 1; py < GRID - 1; py++) {
    for (let px = 1; px < GRID - 1; px++) {
      const dx = px + 0.5 - HALF;
      const dy = py + 0.5 - HALF;
      const dist = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);

      // Billowy radial flame lobes + sharp 7/11-point starburst horns
      const billows =
        0.13 * Math.cos(ang * 5 + phaseA) +
        0.10 * Math.sin(ang * 8 + phaseB) +
        0.07 * Math.cos(ang * 13 - phaseA * 1.3);
      const spikes = Math.pow(Math.max(0, Math.cos(ang * 6 + 0.35 + frameIdx * 0.18)), 4) * 0.24;
      const localMaxR = baseScale * (0.86 + billows + spikes);

      if (dist > localMaxR) continue;

      const norm = localMaxR > 0 ? dist / localMaxR : 1;
      const n = hash2(px, py, frameIdx + 17);
      const pocketNoise = Math.sin(px * 0.72 + frameIdx * 0.9) * Math.cos(py * 0.72 - frameIdx * 0.7);
      const heat = 1 - norm + (n - 0.5) * 0.14 + pocketNoise * 0.11;

      // Late frames hollow out the core and fracture into fiery chunks
      if (frameIdx >= 5) {
        const dissolveCut = frameIdx === 5 ? 0.26 : frameIdx === 6 ? 0.42 : 0.6;
        const innerHole = norm < (frameIdx === 5 ? 0.24 : frameIdx === 6 ? 0.44 : 0.58);
        if (innerHole && n < 0.78) continue;
        if (n + norm * 0.28 < dissolveCut) continue;
      }

      let col = 2; // fiery red outer body
      if (frameIdx === 0) {
        col = heat > 0.62 ? 5 : heat > 0.38 ? 4 : 3;
      } else if (frameIdx === 1) {
        col = heat > 0.76 ? 5 : heat > 0.48 ? 4 : heat > 0.25 ? 3 : 2;
      } else if (frameIdx <= 4) {
        if (heat > 0.64) {
          col = 4; // yellow core
        } else if (heat > 0.36) {
          // Occasional hot yellow pockets peeking inside the orange mid-band
          col = pocketNoise > 0.46 && n > 0.48 ? 4 : 3;
        } else {
          // Occasional orange tongues licking near the outer edge
          col = pocketNoise > 0.6 && n > 0.55 ? 3 : 2;
        }
      } else if (frameIdx === 5) {
        col = heat > 0.58 && n > 0.45 ? 4 : heat > 0.3 ? 3 : 2;
      } else if (frameIdx === 6) {
        col = heat > 0.44 && n > 0.5 ? 3 : 2;
      } else {
        col = n > 0.62 ? 2 : 1;
      }

      grid[py * GRID + px] = col;
    }
  }

  // Add crisp 1px dark-crimson outline around every opaque fireball pixel
  const outlined = new Uint8Array(grid);
  if (frameIdx <= 6) {
    for (let py = 1; py < GRID - 1; py++) {
      for (let px = 1; px < GRID - 1; px++) {
        if (grid[py * GRID + px] !== 0) continue;
        const touchesBody =
          grid[py * GRID + (px - 1)] !== 0 ||
          grid[py * GRID + (px + 1)] !== 0 ||
          grid[(py - 1) * GRID + px] !== 0 ||
          grid[(py + 1) * GRID + px] !== 0;
        if (touchesBody) {
          outlined[py * GRID + px] = frameIdx === 6 && hash2(px, py, 99) < 0.35 ? 0 : 1;
        }
      }
    }
  }

  // Stamp detached flying pixel sparks around the perimeter (frames 1..7)
  if (frameIdx >= 1) {
    const spread = 0.55 + t * 0.65;
    for (let s = 0; s < SPARK_SEEDS.length; s++) {
      const sp = SPARK_SEEDS[s];
      if (frameIdx === 7 && s % 2 === 1) continue;
      const dist = (sp.baseR + sp.speed * t) * (HALF - 1.5) * spread;
      const sx = Math.round(HALF + Math.cos(sp.ang) * dist);
      const sy = Math.round(HALF + Math.sin(sp.ang) * dist);
      if (sx >= 0 && sx < GRID && sy >= 0 && sy < GRID && outlined[sy * GRID + sx] === 0) {
        outlined[sy * GRID + sx] = frameIdx >= 6 ? Math.min(sp.color, 2) : sp.color;
        if (sp.wide && sx + 1 < GRID && outlined[sy * GRID + (sx + 1)] === 0) {
          outlined[sy * GRID + (sx + 1)] = sp.color;
        }
        if (sp.tall && sy + 1 < GRID && outlined[(sy + 1) * GRID + sx] === 0) {
          outlined[(sy + 1) * GRID + sx] = sp.color;
        }
      }
    }
  }

  const img = ctx.createImageData(GRID, GRID);
  const data = img.data;
  for (let i = 0; i < GRID * GRID; i++) {
    const idx = outlined[i];
    if (idx === 0) continue;
    const [r, g, b] = PALETTE[idx];
    const o = i * 4;
    data[o] = r;
    data[o + 1] = g;
    data[o + 2] = b;
    data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

let cachedFrames: HTMLCanvasElement[] | null = null;

function getExplosionFrames(): HTMLCanvasElement[] {
  if (!cachedFrames) {
    cachedFrames = Array.from({ length: FRAME_COUNT }, (_, i) => buildFrameCanvas(i));
  }
  return cachedFrames;
}

export function drawPixelExplosion(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  sizePx: number,
  progress: number,
): void {
  if (progress <= 0 || progress >= 1 || sizePx <= 1) return;
  const frames = getExplosionFrames();
  // Weighted frame timing: rapid ignition (0..1), rich lingering peak (2..4), crisp dissipation (5..7)
  const frameIdx = Math.min(FRAME_COUNT - 1, Math.max(0, Math.floor(progress * FRAME_COUNT)));
  const sprite = frames[frameIdx];

  const popScale =
    progress < 0.16
      ? 0.8 + (progress / 0.16) * 0.24
      : 1.04 - Math.max(0, progress - 0.16) * 0.06;
  const drawSize = sizePx * popScale;
  const alpha = progress > 0.78 ? Math.max(0, 1 - (progress - 0.78) / 0.22) : 1;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = alpha;

  // Subtle warm radial glow behind the crisp pixel fireball
  if (progress < 0.75) {
    const glowR = drawSize * 0.56;
    const g = ctx.createRadialGradient(cx, cy, glowR * 0.15, cx, cy, glowR);
    const glowAlpha = (1 - progress / 0.75) * 0.34;
    g.addColorStop(0, `rgba(255, 224, 54, ${glowAlpha.toFixed(3)})`);
    g.addColorStop(0.55, `rgba(255, 110, 20, ${(glowAlpha * 0.55).toFixed(3)})`);
    g.addColorStop(1, 'rgba(223, 41, 4, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.drawImage(sprite, cx - drawSize * 0.5, cy - drawSize * 0.5, drawSize, drawSize);
  ctx.restore();
}
