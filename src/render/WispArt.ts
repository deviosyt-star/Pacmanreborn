import type { WispKind } from '../modes/ModeRules';

/**
 * Draws an animated, outlined 2D spirit-flame wisp icon inspired by classic
 * layered pixel/arcade wisp art: bulbous base, pinched waist, sweeping S-curve
 * tip, secondary right flame tongue, diagonal inner shadow ridge, bright core,
 * curling side ember, and rising sparks.
 */
export function drawWispIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  sizePx: number,
  kind: WispKind,
  now: number,
  seed: number,
  spawnScale = 1,
): void {
  if (sizePx <= 1 || spawnScale <= 0.02) return;
  const isBlue = kind === 'blue';
  const S = sizePx * spawnScale * 0.72;

  // Palette tuned to reference blue wisp & matching fiery orange counterpart
  const outlineCol = isBlue ? '#226b8c' : '#962806';
  const bodyBot = isBlue ? '#54cee3' : '#ff861f';
  const bodyMid = isBlue ? '#70e4f4' : '#ffb83c';
  const bodyTop = isBlue ? '#38a7c4' : '#eb4f14';
  const ridgeCol = isBlue ? '#2f82a3' : '#bd3c0c';
  const coreCol = isBlue ? '#eefcff' : '#fff6d1';
  const sparkCol = isBlue ? '#9cf5ff' : '#ffd86b';

  // Organic flame animation phases
  const bob = Math.sin(now * 5.2 + seed * 1.9) * S * 0.065;
  const t = now * 8.6 + seed * 2.3;
  const sw1 = Math.sin(t) * 0.05;
  const sw2 = Math.sin(t - 1.2) * 0.085;
  const sw3 = Math.sin(t - 2.35) * 0.115;
  const breathe = 1 + 0.045 * Math.sin(now * 6.5 + seed * 1.4);
  const lick = 0.055 * Math.sin(now * 11.4 + seed);
  const pulse = 0.9 + 0.14 * Math.sin(now * 8.2 + seed);

  const bx = cx;
  const by = cy + bob;

  ctx.save();

  // Soft additive outer glow behind the wisp icon
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const auraR = S * (isBlue ? 1.05 : 0.95) * pulse;
  const aura = ctx.createRadialGradient(bx, by - S * 0.2, S * 0.05, bx, by - S * 0.2, auraR);
  if (isBlue) {
    aura.addColorStop(0, 'rgba(180, 250, 255, 0.62)');
    aura.addColorStop(0.45, 'rgba(84, 218, 245, 0.34)');
    aura.addColorStop(1, 'rgba(42, 130, 255, 0)');
  } else {
    aura.addColorStop(0, 'rgba(255, 232, 150, 0.62)');
    aura.addColorStop(0.45, 'rgba(255, 140, 36, 0.34)');
    aura.addColorStop(1, 'rgba(255, 64, 16, 0)');
  }
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(bx, by - S * 0.2, auraR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Transform into normalized wisp coordinates (origin near bulb center)
  ctx.translate(bx, by);
  ctx.scale(S, S);

  const traceMainFlame = () => {
    ctx.beginPath();
    // Bottom center of rounded orb
    ctx.moveTo(0, 0.36);
    // Left lower cheek -> plump left hip -> left belly
    ctx.bezierCurveTo(-0.24 * breathe, 0.36, -0.39 * breathe, 0.22, -0.37 * breathe, 0.02);
    // Pinched waist -> upper S-curve left shoulder
    ctx.bezierCurveTo(
      -0.36 * breathe,
      -0.16,
      -0.2 + sw1 * 0.6,
      -0.25,
      -0.25 + sw1 * 0.8,
      -0.42,
    );
    ctx.bezierCurveTo(
      -0.32 + sw2 * 0.7,
      -0.6,
      -0.22 + sw2,
      -0.8,
      -0.24 + sw3,
      -1.12 - Math.abs(sw3) * 0.25,
    );
    // Tip curving back down into valley before secondary right flame tongue
    ctx.bezierCurveTo(
      -0.12 + sw3 * 0.8,
      -0.96,
      -0.06 + sw2 * 0.6,
      -0.8,
      0.04 + sw2 * 0.55,
      -0.66,
    );
    // Secondary right-hand flame lick
    ctx.quadraticCurveTo(0.16 + sw2 * 0.65, -0.76, 0.25 + sw2 * 0.75, -0.89 - lick);
    // Outer right shoulder down into right waist pinch
    ctx.bezierCurveTo(
      0.26 + sw1 * 0.8,
      -0.68,
      0.19 + sw1 * 0.6,
      -0.5,
      0.16 + sw1 * 0.5,
      -0.37,
    );
    // Swell into right cheek and back to bottom center
    ctx.bezierCurveTo(
      0.32 * breathe,
      -0.24,
      0.39 * breathe,
      0.06,
      0.32 * breathe,
      0.24,
    );
    ctx.bezierCurveTo(0.24 * breathe, 0.34, 0.14 * breathe, 0.36, 0, 0.36);
    ctx.closePath();
  };

  // 1. Thick outer crisp icon border
  traceMainFlame();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.11;
  ctx.strokeStyle = outlineCol;
  ctx.stroke();

  // 2. Gradient body fill
  const bodyGrad = ctx.createLinearGradient(0, 0.36, 0, -1.12);
  bodyGrad.addColorStop(0, bodyBot);
  bodyGrad.addColorStop(0.55, bodyMid);
  bodyGrad.addColorStop(1, bodyTop);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // 3. Curved mid-dark inner shadow ridge across the waist (gives layered depth)
  ctx.beginPath();
  ctx.moveTo(-0.2 + sw1 * 0.5, 0.08);
  ctx.bezierCurveTo(
    -0.16 + sw1 * 0.6,
    -0.14,
    0.04 + sw1 * 0.7,
    -0.28,
    0.16 + sw2 * 0.5,
    -0.55,
  );
  ctx.bezierCurveTo(
    0.08 + sw2 * 0.4,
    -0.38,
    -0.02 + sw1 * 0.5,
    -0.18,
    -0.12 + sw1 * 0.4,
    0.04,
  );
  ctx.closePath();
  ctx.fillStyle = ridgeCol;
  ctx.fill();

  // 4. Lower bulbous teardrop bright core
  ctx.fillStyle = coreCol;
  ctx.beginPath();
  ctx.moveTo(0.02, 0.25);
  ctx.bezierCurveTo(0.21 * breathe, 0.25, 0.26 * breathe, 0.07, 0.18 * breathe, -0.09);
  ctx.bezierCurveTo(0.11, -0.2, 0.04 + sw1 * 0.4, -0.25, -0.02 + sw1 * 0.3, -0.24);
  ctx.bezierCurveTo(-0.08, -0.14, -0.17 * breathe, 0.03, -0.13 * breathe, 0.16);
  ctx.bezierCurveTo(-0.09 * breathe, 0.24, -0.03, 0.25, 0.02, 0.25);
  ctx.closePath();
  ctx.fill();

  // 5. Upper sweeping S-ribbon bright core rising into the tip
  ctx.beginPath();
  ctx.moveTo(-0.15 + sw1 * 0.7, -0.34);
  ctx.bezierCurveTo(
    -0.23 + sw2 * 0.8,
    -0.52,
    -0.15 + sw2 * 0.85,
    -0.7,
    -0.15 + sw3 * 0.75,
    -0.84,
  );
  ctx.bezierCurveTo(
    -0.08 + sw2 * 0.7,
    -0.7,
    -0.01 + sw2 * 0.65,
    -0.55,
    0.04 + sw1 * 0.6,
    -0.4,
  );
  ctx.bezierCurveTo(
    -0.03 + sw1 * 0.6,
    -0.36,
    -0.09 + sw1 * 0.65,
    -0.34,
    -0.15 + sw1 * 0.7,
    -0.34,
  );
  ctx.closePath();
  ctx.fill();

  // Tiny bright sliver licking into the right secondary tongue
  ctx.beginPath();
  ctx.moveTo(0.08 + sw1 * 0.6, -0.45);
  ctx.quadraticCurveTo(0.15 + sw2 * 0.65, -0.58, 0.19 + sw2 * 0.7, -0.71 - lick * 0.7);
  ctx.quadraticCurveTo(0.11 + sw1 * 0.6, -0.57, 0.08 + sw1 * 0.6, -0.45);
  ctx.fill();

  // 6. Curling hollow side flame loop on right cheek (signature detail from reference)
  const curlWave = Math.sin(now * 9.8 + seed * 1.7) * 0.03;
  ctx.strokeStyle = outlineCol;
  ctx.lineWidth = 0.055;
  ctx.beginPath();
  ctx.moveTo(0.24 + sw1 * 0.5, -0.34);
  ctx.bezierCurveTo(
    0.42 + curlWave,
    -0.44,
    0.44 + curlWave,
    -0.2,
    0.29 + sw1 * 0.4,
    -0.18,
  );
  ctx.stroke();

  ctx.fillStyle = coreCol;
  ctx.beginPath();
  ctx.arc(0.32 + curlWave * 0.8, -0.29, 0.052, 0, Math.PI * 2);
  ctx.fill();

  // 7. Rising animated fire sparks peeling off the wisp
  for (let i = 0; i < 3; i++) {
    const prog = (now * 1.35 + seed * 0.41 + i * 0.333) % 1;
    const riseY = -0.55 - prog * 0.88;
    const driftX = (i === 1 ? 0.24 : -0.18) + Math.sin(now * 7 + i * 2.1 + prog * 5) * 0.1 + sw2 * 0.6;
    const rad = 0.068 * (1 - prog) * (0.65 + 0.35 * Math.sin(prog * Math.PI));
    if (rad <= 0.008) continue;
    ctx.globalAlpha = Math.max(0, (1 - prog) * 0.92);
    ctx.fillStyle = outlineCol;
    ctx.beginPath();
    ctx.arc(driftX, riseY, rad * 1.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = i === 0 ? coreCol : sparkCol;
    ctx.beginPath();
    ctx.arc(driftX, riseY, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draws a vivid, crackling 2D stylized fire anchored at the top basin of the
 * Beacon pillar so players clearly read it as roaring fire in both 2D & 2.5D.
 */
export function drawBeaconFire2D(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  sizePx: number,
  flameFrac: number,
  slow: boolean,
  now: number,
): void {
  const fl = Math.max(0, Math.min(1, flameFrac));
  if (sizePx <= 1 || fl <= 0.01) return;

  const scale = 0.28 + 0.88 * Math.pow(fl, 0.72);
  const S = sizePx * scale;

  const swA = Math.sin(now * 8.4) * 0.09;
  const swB = Math.cos(now * 11.7 + 0.9) * 0.085;
  const swC = Math.sin(now * 14.3 + 2.1) * 0.07;
  const pulse = 0.92 + 0.1 * Math.sin(now * 9.5);
  const heightBoost = 1 + 0.07 * Math.sin(now * 12.6);

  const outlineCol = slow ? '#184b78' : '#7a1906';
  const outerBot = slow ? '#30c7ff' : '#ff5e14';
  const outerMid = slow ? '#2494ff' : '#f2360c';
  const outerTop = slow ? '#1b64db' : '#c91b06';
  const midBot = slow ? '#9cf6ff' : '#ffc636';
  const midTop = slow ? '#4ad4ff' : '#ff7a14';
  const coreCol = slow ? '#f0feff' : '#fff8cf';
  const sparkCol = slow ? '#a6f8ff' : '#ffe073';

  ctx.save();

  // Warm additive glow halo behind the flames
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glowR = S * 1.25 * pulse;
  const glow = ctx.createRadialGradient(cx, cy - S * 0.42, S * 0.08, cx, cy - S * 0.42, glowR);
  if (slow) {
    glow.addColorStop(0, `rgba(170, 248, 255, ${(0.52 * (0.45 + 0.55 * fl)).toFixed(3)})`);
    glow.addColorStop(0.45, `rgba(48, 182, 255, ${(0.28 * (0.35 + 0.65 * fl)).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(20, 90, 255, 0)');
  } else {
    glow.addColorStop(0, `rgba(255, 224, 128, ${(0.56 * (0.45 + 0.55 * fl)).toFixed(3)})`);
    glow.addColorStop(0.45, `rgba(255, 108, 24, ${(0.3 * (0.35 + 0.65 * fl)).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(255, 42, 8, 0)');
  }
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy - S * 0.42, glowR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Normalized coordinates anchored at bottom center of fire inside the brazier
  ctx.translate(cx, cy);
  ctx.scale(S, S * heightBoost);

  // Outer roaring three-tongue fire silhouette
  ctx.beginPath();
  ctx.moveTo(0, 0.14);
  ctx.bezierCurveTo(-0.34, 0.14, -0.54, -0.02, -0.5, -0.25);
  // Left side flame lick
  ctx.bezierCurveTo(-0.52, -0.44, -0.6 + swB * 0.8, -0.62, -0.44 + swB, -0.78 - Math.abs(swC) * 0.5);
  ctx.bezierCurveTo(-0.32 + swB * 0.5, -0.64, -0.29 + swA * 0.4, -0.52, -0.25 + swA * 0.5, -0.46);
  // Central tall spire (S-curved rising tongue)
  ctx.bezierCurveTo(-0.3 + swA * 0.7, -0.76, -0.14 + swB * 0.9, -1.04, -0.04 + swA * 1.35, -1.36 - Math.abs(swA) * 0.4);
  ctx.bezierCurveTo(0.08 + swA * 0.9, -1.06, 0.24 + swB * 0.5, -0.82, 0.24 + swC * 0.5, -0.52);
  // Right side flame lick
  ctx.bezierCurveTo(0.32 + swC * 0.6, -0.64, 0.48 + swC * 0.9, -0.74, 0.46 + swB * 0.7, -0.9 - Math.abs(swB) * 0.4);
  ctx.bezierCurveTo(0.56 + swB * 0.5, -0.66, 0.56, -0.36, 0.48, -0.16);
  ctx.bezierCurveTo(0.42, 0.06, 0.24, 0.14, 0, 0.14);
  ctx.closePath();

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.085;
  ctx.strokeStyle = outlineCol;
  ctx.stroke();

  const outerGrad = ctx.createLinearGradient(0, 0.14, 0, -1.35);
  outerGrad.addColorStop(0, outerBot);
  outerGrad.addColorStop(0.55, outerMid);
  outerGrad.addColorStop(1, outerTop);
  ctx.fillStyle = outerGrad;
  ctx.fill();

  // Mid glowing amber/gold layered flames
  ctx.beginPath();
  ctx.moveTo(0, 0.11);
  ctx.bezierCurveTo(-0.24, 0.11, -0.37, -0.04, -0.33, -0.24);
  ctx.quadraticCurveTo(-0.4 + swA * 0.5, -0.44, -0.28 + swC * 0.6, -0.58);
  ctx.quadraticCurveTo(-0.2 + swA * 0.4, -0.45, -0.15 + swA * 0.4, -0.39);
  ctx.bezierCurveTo(-0.18 + swB * 0.6, -0.65, -0.06 + swB * 0.8, -0.88, 0.02 + swB * 1.1, -1.04);
  ctx.bezierCurveTo(0.11 + swA * 0.6, -0.8, 0.19 + swC * 0.5, -0.58, 0.18 + swA * 0.4, -0.42);
  ctx.quadraticCurveTo(0.28 + swB * 0.5, -0.54, 0.34 + swC * 0.6, -0.66);
  ctx.bezierCurveTo(0.39, -0.44, 0.37, -0.12, 0.25, 0.04);
  ctx.bezierCurveTo(0.18, 0.1, 0.1, 0.11, 0, 0.11);
  ctx.closePath();

  const midGrad = ctx.createLinearGradient(0, 0.1, 0, -1.04);
  midGrad.addColorStop(0, midBot);
  midGrad.addColorStop(1, midTop);
  ctx.fillStyle = midGrad;
  ctx.fill();

  // Hot white-yellow flickering core
  ctx.beginPath();
  ctx.moveTo(0, 0.08);
  ctx.bezierCurveTo(-0.15, 0.08, -0.21, -0.06, -0.14 + swC * 0.3, -0.26);
  ctx.quadraticCurveTo(-0.04 + swA * 0.5, -0.54, 0.01 + swC * 0.7, -0.62);
  ctx.quadraticCurveTo(0.09 + swB * 0.4, -0.44, 0.15 + swA * 0.3, -0.22);
  ctx.bezierCurveTo(0.2, -0.04, 0.13, 0.08, 0, 0.08);
  ctx.closePath();
  ctx.fillStyle = coreCol;
  ctx.fill();

  // Floating glowing fire sparks peeling upward off the flame tips
  const sparkCount = fl > 0.35 ? 4 : 2;
  for (let i = 0; i < sparkCount; i++) {
    const prog = (now * 1.45 + i * 0.27) % 1;
    const sy = -0.78 - prog * 0.85;
    const baseSide = (i % 2 === 0 ? -1 : 1) * (0.14 + i * 0.07);
    const sx = baseSide + Math.sin(now * 6.8 + i * 2.4 + prog * 5) * 0.12 + swA * 0.4;
    const r = 0.062 * (1 - prog) * (0.65 + 0.35 * Math.sin(prog * Math.PI));
    if (r <= 0.009) continue;
    ctx.globalAlpha = Math.max(0, (1 - prog) * 0.9);
    ctx.fillStyle = outlineCol;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = i === 0 ? coreCol : sparkCol;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
