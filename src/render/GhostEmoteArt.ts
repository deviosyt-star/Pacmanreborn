export type GhostEmoteKind = 'shock' | 'heart' | 'star' | 'alert' | 'dizzy' | 'sweat';

interface EmotePalette {
  border: string;
  glow: string;
  bg: string;
}

const PALETTES: Record<GhostEmoteKind, EmotePalette> = {
  shock: { border: '#4de8ff', glow: 'rgba(77, 232, 255, 0.55)', bg: 'rgba(7, 13, 36, 0.92)' },
  heart: { border: '#ff5c9e', glow: 'rgba(255, 92, 158, 0.55)', bg: 'rgba(22, 8, 28, 0.92)' },
  star: { border: '#ffe94a', glow: 'rgba(255, 233, 74, 0.55)', bg: 'rgba(18, 14, 34, 0.92)' },
  alert: { border: '#ff4b4b', glow: 'rgba(255, 75, 75, 0.6)', bg: 'rgba(26, 8, 16, 0.94)' },
  dizzy: { border: '#c47dff', glow: 'rgba(196, 125, 255, 0.55)', bg: 'rgba(14, 8, 34, 0.92)' },
  sweat: { border: '#5ce8ff', glow: 'rgba(92, 232, 255, 0.5)', bg: 'rgba(7, 14, 36, 0.92)' },
};

function drawStarPolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number,
  rot: number,
): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = rot + (i * Math.PI) / points - Math.PI / 2;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawEmoteBadge(ctx: CanvasRenderingContext2D, r: number, pal: EmotePalette): void {
  const bw = r * 1.88;
  const bh = r * 1.62;
  const rad = r * 0.48;
  const top = -bh * 0.5;
  const bot = bh * 0.5;
  const left = -bw * 0.5;
  const right = bw * 0.5;
  const tailW = r * 0.28;
  const tailH = r * 0.28;

  ctx.save();
  ctx.fillStyle = pal.bg;
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = Math.max(1.25, r * 0.13);
  ctx.shadowColor = pal.glow;
  ctx.shadowBlur = r * 0.6;

  ctx.beginPath();
  ctx.moveTo(left + rad, top);
  ctx.lineTo(right - rad, top);
  ctx.quadraticCurveTo(right, top, right, top + rad);
  ctx.lineTo(right, bot - rad);
  ctx.quadraticCurveTo(right, bot, right - rad, bot);
  ctx.lineTo(tailW, bot);
  ctx.lineTo(0, bot + tailH);
  ctx.lineTo(-tailW, bot);
  ctx.lineTo(left + rad, bot);
  ctx.quadraticCurveTo(left, bot, left, bot - rad);
  ctx.lineTo(left, top + rad);
  ctx.quadraticCurveTo(left, top, left + rad, top);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.stroke();
  ctx.restore();
}

export function drawGhostEmote(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sizePx: number,
  kind: GhostEmoteKind,
  progress: number,
  now: number,
  alphaMul = 1,
): void {
  const p = Math.max(0, Math.min(1, progress));
  // Spring pop-in over first 18%, smooth fade & float up over final 26%
  let pop = 1;
  if (p < 0.18) {
    const u = p / 0.18;
    pop = 0.35 + 0.85 * Math.sin(u * Math.PI * 0.68);
  }
  const fadeOut = p > 0.74 ? Math.max(0, 1 - (p - 0.74) / 0.26) : 1;
  const alpha = fadeOut * Math.max(0, Math.min(1, alphaMul));
  if (alpha <= 0.02) return;

  const floatY = -p * sizePx * 0.18 + Math.sin(now * 9.5) * sizePx * 0.04;
  const r = sizePx * 0.5;
  const pal = PALETTES[kind];

  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y + floatY);
  ctx.scale(pop, pop);

  drawEmoteBadge(ctx, r, pal);

  switch (kind) {
    case 'heart': {
      const beat = 1 + 0.08 * Math.sin(now * 13);
      const hr = r * 0.56 * beat;
      ctx.save();
      ctx.shadowColor = '#ff4b8b';
      ctx.shadowBlur = r * 0.45;
      ctx.fillStyle = '#ff4b8b';
      ctx.beginPath();
      ctx.moveTo(0, hr * 0.78);
      ctx.bezierCurveTo(-hr * 1.15, hr * 0.12, -hr * 1.05, -hr * 0.82, -hr * 0.38, -hr * 0.72);
      ctx.bezierCurveTo(-hr * 0.08, -hr * 0.67, 0, -hr * 0.34, 0, -hr * 0.34);
      ctx.bezierCurveTo(0, -hr * 0.34, hr * 0.08, -hr * 0.67, hr * 0.38, -hr * 0.72);
      ctx.bezierCurveTo(hr * 1.05, -hr * 0.82, hr * 1.15, hr * 0.12, 0, hr * 0.78);
      ctx.closePath();
      ctx.fill();

      // Glossy highlight
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffd1e3';
      ctx.beginPath();
      ctx.ellipse(-hr * 0.42, -hr * 0.32, hr * 0.18, hr * 0.11, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'star': {
      const rot = Math.sin(now * 4.5) * 0.22;
      const pulse = 1 + 0.07 * Math.sin(now * 14);
      ctx.save();
      ctx.shadowColor = '#ffe94a';
      ctx.shadowBlur = r * 0.5;
      ctx.fillStyle = '#ffe94a';
      drawStarPolygon(ctx, 0, 0, r * 0.62 * pulse, r * 0.27 * pulse, 5, rot);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fffce0';
      drawStarPolygon(ctx, 0, 0, r * 0.28 * pulse, r * 0.12 * pulse, 5, rot);
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'shock': {
      const jx = Math.sin(now * 46) * r * 0.04;
      const jy = Math.cos(now * 38) * r * 0.03;
      ctx.save();
      ctx.translate(jx, jy);
      // Shocked round arcade face
      ctx.fillStyle = '#ffe96b';
      ctx.strokeStyle = '#ff9f2e';
      ctx.lineWidth = Math.max(0.9, r * 0.08);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Wide startled eyes
      for (const side of [-1, 1]) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(side * r * 0.2, -r * 0.11, r * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#081236';
        ctx.beginPath();
        ctx.arc(side * r * 0.2, -r * 0.11, r * 0.07, 0, Math.PI * 2);
        ctx.fill();
      }

      // Open shocked O-mouth
      ctx.fillStyle = '#0a102e';
      ctx.beginPath();
      ctx.ellipse(0, r * 0.22, r * 0.14, r * 0.19, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'alert': {
      const jolt = 1 + 0.09 * Math.sin(now * 24);
      ctx.save();
      ctx.scale(jolt, jolt);
      ctx.shadowColor = '#ff4b4b';
      ctx.shadowBlur = r * 0.45;
      ctx.fillStyle = '#ffe94a';
      ctx.strokeStyle = '#ff4b4b';
      ctx.lineWidth = Math.max(1, r * 0.08);

      // Exclamation bar
      ctx.beginPath();
      ctx.moveTo(-r * 0.14, -r * 0.5);
      ctx.lineTo(r * 0.14, -r * 0.5);
      ctx.lineTo(r * 0.09, r * 0.12);
      ctx.lineTo(-r * 0.09, r * 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Exclamation dot
      ctx.beginPath();
      ctx.arc(0, r * 0.36, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'dizzy': {
      ctx.save();
      ctx.strokeStyle = '#d8a6ff';
      ctx.lineWidth = Math.max(1.2, r * 0.11);
      ctx.lineCap = 'round';
      ctx.beginPath();
      const rot = now * 9;
      for (let i = 0; i <= 20; i++) {
        const u = i / 20;
        const a = rot + u * Math.PI * 3.1;
        const sr = r * (0.08 + 0.44 * u);
        const sx = Math.cos(a) * sr;
        const sy = Math.sin(a) * sr;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();

      // Two orbiting tiny stars
      for (let i = 0; i < 2; i++) {
        const a = now * 7 + i * Math.PI;
        ctx.fillStyle = '#ffe96b';
        drawStarPolygon(ctx, Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.38, r * 0.16, r * 0.07, 4, now * 5);
        ctx.fill();
      }
      ctx.restore();
      break;
    }

    case 'sweat': {
      const dropY = Math.sin(now * 10) * r * 0.08;
      ctx.save();
      ctx.translate(0, dropY);
      ctx.shadowColor = '#4be3ff';
      ctx.shadowBlur = r * 0.45;
      ctx.fillStyle = '#4be3ff';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.56);
      ctx.bezierCurveTo(r * 0.44, -r * 0.04, r * 0.42, r * 0.54, 0, r * 0.54);
      ctx.bezierCurveTo(-r * 0.42, r * 0.54, -r * 0.44, -r * 0.04, 0, -r * 0.56);
      ctx.closePath();
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#e6fbff';
      ctx.beginPath();
      ctx.ellipse(-r * 0.12, r * 0.12, r * 0.09, r * 0.18, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}
