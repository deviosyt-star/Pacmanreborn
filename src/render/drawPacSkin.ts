import { PacVariant } from '../cosmetics/Look';

export interface DrawPacOpts {
  ctx: CanvasRenderingContext2D;
  x: number;
  y: number;
  r: number;
  angle: number;
  mouth: number;
  sx?: number;
  sy?: number;
  color: string;
  variant: PacVariant;
  now: number;
  pulse?: number;
  frightGlow?: boolean;
  moving?: boolean;
}

export function drawStar4(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.quadraticCurveTo(0, 0, 0, r);
  ctx.quadraticCurveTo(0, 0, -r, 0);
  ctx.quadraticCurveTo(0, 0, 0, -r);
  ctx.fill();
  ctx.restore();
}

export function drawStyledPac({
  ctx,
  x,
  y,
  r,
  angle,
  mouth,
  sx = 1,
  sy = 1,
  color,
  variant,
  now,
  pulse = 0,
  frightGlow = false,
  moving = true,
}: DrawPacOpts): void {
  if (r <= 0.25) return;

  if (variant === 'standard') {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(sx, sy);

    ctx.shadowColor = frightGlow ? '#9be8ff' : color;
    ctx.shadowBlur = r * (1.7 + (frightGlow ? 1.1 : 0) + pulse * 1.3);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, mouth, Math.PI * 2 - mouth);
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = Math.max(0.75, r * 0.09);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.85, -Math.PI * 0.75, -Math.PI * 0.25);
    ctx.stroke();

    ctx.restore();
    return;
  }

  if (variant === 'devil') {
    const speedRate = moving ? 14 : 6.5;
    const flap = Math.sin(now * speedRate);
    const tailWag = Math.sin(now * (moving ? 12 : 5.5));
    const emberPulse = 0.5 + 0.5 * Math.sin(now * 9.5);
    const flipY = Math.cos(angle) < -0.3 ? -1 : 1;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(sx, sy * flipY);

    // Subtle hellfire aura pulsing behind Devil Pac-Man
    const auraR = r * (1.55 + 0.16 * emberPulse + pulse * 0.22);
    const aura = ctx.createRadialGradient(-r * 0.08, 0, r * 0.35, -r * 0.08, 0, auraR);
    aura.addColorStop(0, `rgba(255, 70, 20, ${0.28 + 0.14 * emberPulse})`);
    aura.addColorStop(0.55, `rgba(255, 24, 52, ${0.14 + 0.08 * emberPulse})`);
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(-r * 0.08, 0, auraR, 0, Math.PI * 2);
    ctx.fill();

    // Animated whipping barbed demon tail extending backward (-X)
    ctx.save();
    const tailLen = r * 1.48;
    const tipY = tailWag * r * 0.38;
    ctx.strokeStyle = '#c40826';
    ctx.shadowColor = '#ff381f';
    ctx.shadowBlur = r * 0.45;
    ctx.lineWidth = Math.max(1.4, r * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.82, 0);
    ctx.quadraticCurveTo(-r * 1.18, -tipY * 0.65, -tailLen, tipY);
    ctx.stroke();

    // Spade tail tip
    const tipAngle = Math.atan2(tipY + tipY * 0.4, -r * 0.35);
    ctx.translate(-tailLen, tipY);
    ctx.rotate(tipAngle);
    ctx.fillStyle = '#ff4d2e';
    ctx.beginPath();
    ctx.moveTo(r * 0.28, 0);
    ctx.lineTo(-r * 0.12, -r * 0.22);
    ctx.lineTo(r * 0.02, 0);
    ctx.lineTo(-r * 0.12, r * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Animated flapping bat wings (top & bottom symmetric behind body)
    for (const side of [-1, 1]) {
      ctx.save();
      const spread = 0.28 + flap * 0.26;
      ctx.translate(-r * 0.38, side * r * 0.48);
      ctx.rotate(side * (-0.42 - spread));

      const wingGrad = ctx.createLinearGradient(0, 0, -r * 1.05, side * r * 0.9);
      wingGrad.addColorStop(0, '#540615');
      wingGrad.addColorStop(0.6, '#b80c27');
      wingGrad.addColorStop(1, '#ff4524');

      ctx.shadowColor = '#ff2b3d';
      ctx.shadowBlur = r * 0.45;
      ctx.fillStyle = wingGrad;
      ctx.strokeStyle = '#ff7b47';
      ctx.lineWidth = Math.max(0.8, r * 0.065);

      ctx.beginPath();
      ctx.moveTo(r * 0.12, 0);
      ctx.quadraticCurveTo(-r * 0.45, side * r * 1.18, -r * 1.18, side * r * 0.85);
      ctx.quadraticCurveTo(-r * 0.85, side * r * 0.48, -r * 0.96, side * r * 0.25);
      ctx.quadraticCurveTo(-r * 0.62, side * r * 0.24, -r * 0.66, side * r * 0.02);
      ctx.quadraticCurveTo(-r * 0.32, side * r * 0.1, r * 0.12, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Wing membrane ribs
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255, 165, 92, 0.55)';
      ctx.lineWidth = Math.max(0.6, r * 0.045);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-r * 0.92, side * r * 0.32);
      ctx.moveTo(0, 0);
      ctx.lineTo(-r * 0.65, side * r * 0.08);
      ctx.stroke();
      ctx.restore();
    }

    // Molten crimson-orange Pac-Man body
    const bodyGrad = ctx.createRadialGradient(-r * 0.18, -r * 0.2, r * 0.08, 0, 0, r * 1.05);
    bodyGrad.addColorStop(0, '#ff8533');
    bodyGrad.addColorStop(0.48, '#ff2138');
    bodyGrad.addColorStop(1, '#8c041b');

    ctx.shadowColor = frightGlow ? '#9be8ff' : '#ff3322';
    ctx.shadowBlur = r * (1.75 + 0.45 * emberPulse + pulse * 1.2);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, mouth, Math.PI * 2 - mouth);
    ctx.closePath();
    ctx.fill();

    // Hot ember rim highlight
    ctx.shadowBlur = 0;
    ctx.strokeStyle = `rgba(255, 168, 76, ${0.42 + 0.25 * emberPulse})`;
    ctx.lineWidth = Math.max(0.9, r * 0.085);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.88, -Math.PI * 0.82, -Math.PI * 0.22);
    ctx.stroke();

    // Curved Devil Horns anchored on crown (-Y is up)
    const hornRock = Math.sin(now * 8) * 0.04;
    for (const [hx, hy, tipX, tipY, ctrlX, ctrlY, scale] of [
      [-r * 0.18, -r * 0.84, -r * 0.72, -r * 1.48, -r * 0.15, -r * 1.42, 1],
      [r * 0.14, -r * 0.84, -r * 0.24, -r * 1.38, r * 0.22, -r * 1.3, 0.86],
    ] as const) {
      ctx.save();
      ctx.rotate(hornRock);
      const hg = ctx.createLinearGradient(hx, hy, tipX, tipY);
      hg.addColorStop(0, '#2a020c');
      hg.addColorStop(0.6, '#b80a26');
      hg.addColorStop(1, '#ffaa33');
      ctx.fillStyle = hg;
      ctx.shadowColor = '#ff5a24';
      ctx.shadowBlur = r * 0.35;
      ctx.beginPath();
      ctx.moveTo(hx - r * 0.15 * scale, hy + r * 0.08);
      ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
      ctx.quadraticCurveTo(ctrlX - r * 0.16 * scale, ctrlY + r * 0.26, hx + r * 0.14 * scale, hy + r * 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Fierce glowing amber-gold demon eye
    ctx.save();
    ctx.translate(r * 0.18, -r * 0.38);
    ctx.rotate(-0.22);
    ctx.shadowColor = '#ffe45e';
    ctx.shadowBlur = r * 0.45;
    ctx.fillStyle = '#ffe96b';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.19, r * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#260006';
    ctx.beginPath();
    ctx.ellipse(r * 0.04, 0, r * 0.05, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
    return;
  }

  if (variant === 'bomb') {
    const flipY = Math.cos(angle) < -0.3 ? -1 : 1;
    const flick = 0.5 + 0.5 * Math.sin(now * 21);
    const sway = Math.sin(now * (moving ? 14 : 8)) * r * 0.07;

    // Fiery heat aura behind the bomb
    ctx.save();
    ctx.translate(x, y);
    const auraR = r * (1.58 + 0.14 * flick + pulse * 0.2);
    const aura = ctx.createRadialGradient(0, -r * 0.25, r * 0.25, 0, 0, auraR);
    aura.addColorStop(0, `rgba(255, 130, 36, ${0.24 + 0.1 * flick})`);
    aura.addColorStop(0.58, `rgba(255, 58, 18, ${0.12 + 0.06 * flick})`);
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, auraR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(sx, sy * flipY);

    // Subtle molten furnace glow inside the open mouth
    if (mouth > 0.06) {
      ctx.save();
      const mg = ctx.createRadialGradient(r * 0.15, 0, 0, r * 0.2, 0, r * 0.92);
      mg.addColorStop(0, 'rgba(255, 210, 110, 0.9)');
      mg.addColorStop(0.45, 'rgba(255, 92, 20, 0.55)');
      mg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r * 0.96, -mouth, mouth);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Cast-iron metallic bomb body
    const bodyGrad = ctx.createRadialGradient(-r * 0.28, -r * 0.3, r * 0.06, r * 0.08, r * 0.08, r * 1.12);
    bodyGrad.addColorStop(0, '#7888a6');
    bodyGrad.addColorStop(0.24, '#3f4a60');
    bodyGrad.addColorStop(0.62, '#1d2331');
    bodyGrad.addColorStop(1, '#090c14');

    ctx.shadowColor = frightGlow ? '#9be8ff' : '#ff6b24';
    ctx.shadowBlur = r * (1.25 + 0.3 * flick + pulse * 1.1);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, mouth, Math.PI * 2 - mouth);
    ctx.closePath();
    ctx.fill();

    // Crisp metallic rim highlight along the bomb shell
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(186, 210, 245, 0.55)';
    ctx.lineWidth = Math.max(1.0, r * 0.09);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.86, -Math.PI * 0.85, -Math.PI * 0.36);
    ctx.stroke();

    // Inner specular crescent shine on upper-left bomb casing
    ctx.fillStyle = 'rgba(220, 236, 255, 0.24)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.34, -r * 0.28, r * 0.2, r * 0.1, -0.58, 0, Math.PI * 2);
    ctx.fill();

    // Bolted iron cap collar anchored at crown (-Y is up)
    ctx.save();
    ctx.fillStyle = '#4c576e';
    ctx.strokeStyle = '#9aa8c7';
    ctx.lineWidth = Math.max(0.9, r * 0.065);
    ctx.beginPath();
    ctx.roundRect(-r * 0.34, -r * 1.04, r * 0.6, r * 0.26, r * 0.07);
    ctx.fill();
    ctx.stroke();
    // Brass rivets on collar
    ctx.fillStyle = '#e8b95c';
    for (const rx of [-r * 0.2, -r * 0.04, r * 0.12]) {
      ctx.beginPath();
      ctx.arc(rx, -r * 0.91, Math.max(0.8, r * 0.042), 0, Math.PI * 2);
      ctx.fill();
    }

    // Braided curved fuse cord rising up and back (-X, -Y)
    const fx0 = -r * 0.05;
    const fy0 = -r * 1.04;
    const fxTip = -r * 0.42 + sway;
    const fyTip = -r * 1.56 - r * 0.04 * flick;

    ctx.strokeStyle = '#9c6e42';
    ctx.lineWidth = Math.max(1.8, r * 0.15);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fx0, fy0);
    ctx.bezierCurveTo(-r * 0.02, -r * 1.38, -r * 0.34 + sway * 0.5, -r * 1.34, fxTip, fyTip);
    ctx.stroke();

    // Lighter woven highlight along cord
    ctx.strokeStyle = '#deb178';
    ctx.lineWidth = Math.max(0.8, r * 0.055);
    ctx.setLineDash([Math.max(1.5, r * 0.12), Math.max(1.2, r * 0.09)]);
    ctx.beginPath();
    ctx.moveTo(fx0, fy0);
    ctx.bezierCurveTo(-r * 0.02, -r * 1.38, -r * 0.34 + sway * 0.5, -r * 1.34, fxTip, fyTip);
    ctx.stroke();
    ctx.setLineDash([]);

    // Blazing multi-layer fire flame & crackling sparks at wick tip
    ctx.translate(fxTip, fyTip);
    ctx.shadowColor = '#ff7b24';
    ctx.shadowBlur = r * 0.65;

    const flameH = r * (0.48 + 0.14 * flick);
    const flameW = r * (0.26 + 0.05 * flick);
    // Outer orange-red flame halo
    ctx.fillStyle = '#ff4414';
    ctx.beginPath();
    ctx.moveTo(0, r * 0.08);
    ctx.quadraticCurveTo(-flameW, -flameH * 0.35, sway * 0.6, -flameH);
    ctx.quadraticCurveTo(flameW, -flameH * 0.35, 0, r * 0.08);
    ctx.fill();

    // Inner bright gold core
    ctx.fillStyle = '#ffd94a';
    ctx.beginPath();
    ctx.moveTo(0, r * 0.05);
    ctx.quadraticCurveTo(-flameW * 0.6, -flameH * 0.3, sway * 0.35, -flameH * 0.68);
    ctx.quadraticCurveTo(flameW * 0.6, -flameH * 0.3, 0, r * 0.05);
    ctx.fill();

    // White-hot ember spark center & 4-point star flare
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    drawStar4(ctx, 0, -r * 0.04, r * (0.28 + 0.1 * flick), now * 5.2);
    // Floating micro sparks around wick
    ctx.fillStyle = '#ffe270';
    for (let s = 0; s < 3; s++) {
      const ang = now * 6.5 + s * 2.15;
      const d = r * (0.24 + ((s * 0.17 + now * 0.7) % 0.28));
      drawStar4(ctx, Math.cos(ang) * d, Math.sin(ang) * d * 0.8 - r * 0.12, r * 0.11, ang);
    }
    ctx.restore();

    // Intense glowing ember-orange cyclops/fuse eye
    ctx.save();
    ctx.translate(r * 0.22, -r * 0.36);
    ctx.rotate(-0.18);
    ctx.shadowColor = '#ff8c24';
    ctx.shadowBlur = r * 0.45;
    ctx.fillStyle = '#ffae38';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.16, r * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff8c8';
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(r * 0.03, -r * 0.02, r * 0.055, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
    return;
  }

  if (variant === 'azure') {
    const flameRate = moving ? 12.5 : 6.8;
    const waveA = Math.sin(now * flameRate);
    const waveB = Math.cos(now * (flameRate * 0.85));
    const emberPulse = 0.5 + 0.5 * Math.sin(now * 8.5);
    const flipY = Math.cos(angle) < -0.3 ? -1 : 1;

    // Wide blazing azure spirit aura behind Pac-Man
    ctx.save();
    ctx.translate(x, y);
    const auraR = r * (1.88 + 0.18 * emberPulse + pulse * 0.25);
    const aura = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, auraR);
    aura.addColorStop(0, `rgba(210, 252, 255, ${0.4 + 0.14 * emberPulse})`);
    aura.addColorStop(0.45, `rgba(48, 212, 255, ${0.24 + 0.1 * emberPulse})`);
    aura.addColorStop(0.78, `rgba(18, 96, 255, ${0.12 + 0.05 * emberPulse})`);
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, auraR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(sx, sy * flipY);

    // Sweeping 3-layer living blue fire mantle flowing backward (-X)
    const drawPlume = (lenMul: number, widMul: number, phase: number, cStart: string, cEnd: string, alpha: number) => {
      const sway1 = Math.sin(now * flameRate + phase) * r * 0.18;
      const sway2 = Math.cos(now * (flameRate * 1.15) + phase) * r * 0.24;
      const tailLen = r * (moving ? 1.85 : 1.48) * lenMul;
      const grad = ctx.createLinearGradient(0, 0, -tailLen, 0);
      grad.addColorStop(0, cStart);
      grad.addColorStop(1, cEnd);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-r * 0.15, -r * 0.72 * widMul);
      ctx.bezierCurveTo(
        -r * 0.75,
        -r * 0.92 * widMul + sway1,
        -tailLen * 0.75,
        -r * 0.32 * widMul + sway2,
        -tailLen,
        sway2 * 0.8,
      );
      ctx.bezierCurveTo(
        -tailLen * 0.75,
        r * 0.32 * widMul + sway2,
        -r * 0.75,
        r * 0.92 * widMul - sway1,
        -r * 0.15,
        r * 0.72 * widMul,
      );
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    ctx.save();
    ctx.shadowColor = '#2fd4ff';
    ctx.shadowBlur = r * 0.65;
    drawPlume(1.0, 1.0, 0, '#0f66d9', '#38d8ff', 0.72);
    drawPlume(0.84, 0.72, 1.4, '#38d8ff', '#a8f8ff', 0.85);
    drawPlume(0.62, 0.44, 2.7, '#eefcff', '#ffffff', 0.92);
    ctx.restore();

    // Crown spirit-flame crest rising upright (-Y) with swaying tip & side lick
    ctx.save();
    const cSway = waveA * r * 0.14;
    const cTipX = -r * 0.28 + cSway * 1.3;
    const cTipY = -r * (1.76 + 0.1 * waveB);
    ctx.shadowColor = '#38d8ff';
    ctx.shadowBlur = r * 0.55;
    const crestGrad = ctx.createLinearGradient(0, -r * 0.7, cTipX, cTipY);
    crestGrad.addColorStop(0, '#1264d4');
    crestGrad.addColorStop(0.55, '#42e0ff');
    crestGrad.addColorStop(1, '#e8fcff');
    ctx.fillStyle = crestGrad;
    ctx.strokeStyle = '#0d4785';
    ctx.lineWidth = Math.max(0.8, r * 0.065);
    ctx.beginPath();
    ctx.moveTo(-r * 0.36, -r * 0.78);
    ctx.quadraticCurveTo(-r * 0.48 + cSway * 0.6, -r * 1.32, cTipX, cTipY);
    ctx.quadraticCurveTo(-r * 0.04 + cSway * 0.7, -r * 1.34, r * 0.06, -r * 1.15);
    ctx.quadraticCurveTo(r * 0.24 + cSway * 0.5, -r * 1.4, r * 0.34 + cSway * 0.6, -r * 1.46);
    ctx.quadraticCurveTo(r * 0.32, -r * 1.08, r * 0.26, -r * 0.78);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Ice-white inner crown flame ribbon
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#effcff';
    ctx.beginPath();
    ctx.moveTo(-r * 0.18, -r * 0.84);
    ctx.quadraticCurveTo(-r * 0.22 + cSway * 0.7, -r * 1.24, cTipX * 0.76, cTipY * 0.84);
    ctx.quadraticCurveTo(r * 0.04 + cSway * 0.5, -r * 1.16, r * 0.08, -r * 0.84);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Luminous sapphire-to-ice-cyan Pac-Man core body
    const bodyGrad = ctx.createRadialGradient(-r * 0.16, -r * 0.18, r * 0.06, 0, 0, r * 1.05);
    bodyGrad.addColorStop(0, '#ffffff');
    bodyGrad.addColorStop(0.28, '#a6f7ff');
    bodyGrad.addColorStop(0.65, '#29beff');
    bodyGrad.addColorStop(1, '#0c4bb5');

    ctx.shadowColor = frightGlow ? '#ffffff' : '#38d8ff';
    ctx.shadowBlur = r * (1.95 + 0.45 * emberPulse + pulse * 1.25);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, mouth, Math.PI * 2 - mouth);
    ctx.closePath();
    ctx.fill();

    // Electric plasma rim highlight & inner arc
    ctx.shadowBlur = 0;
    ctx.strokeStyle = `rgba(215, 252, 255, ${0.58 + 0.28 * emberPulse})`;
    ctx.lineWidth = Math.max(1.0, r * 0.09);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.86, -Math.PI * 0.8, -Math.PI * 0.2);
    ctx.stroke();

    // Radiant Spirit Eye with 4-point star glint
    ctx.save();
    ctx.translate(r * 0.2, -r * 0.36);
    ctx.shadowColor = '#b8f8ff';
    ctx.shadowBlur = r * 0.48;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.16, r * 0.13, -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#09439e';
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(r * 0.04, 0, r * 0.055, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8fcff';
    drawStar4(ctx, -r * 0.04, -r * 0.04, r * 0.14, now * 2.8);
    ctx.restore();

    ctx.restore();

    // Twin orbiting miniature blue spirit-flame wisps around Azure
    for (let wi = 0; wi < 2; wi++) {
      const orbAng = now * 3.8 + wi * Math.PI;
      const ox = x + Math.cos(orbAng) * r * 1.38;
      const oy = y + Math.sin(orbAng) * r * 1.12;
      ctx.save();
      ctx.translate(ox, oy);
      ctx.shadowColor = '#38d8ff';
      ctx.shadowBlur = r * 0.45;
      ctx.fillStyle = '#38d8ff';
      ctx.beginPath();
      ctx.moveTo(0, r * 0.22);
      ctx.quadraticCurveTo(-r * 0.2, 0, -r * 0.04, -r * 0.28);
      ctx.quadraticCurveTo(r * 0.2, 0, 0, r * 0.22);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(0, r * 0.02, r * 0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    return;
  }

  // Angel variant
  const haloBob = Math.sin(now * 4.5) * r * 0.12;
  const haloTilt = Math.sin(now * 2.8) * 0.09;
  const shine = 0.5 + 0.5 * Math.sin(now * 6.5);
  const flipY = Math.cos(angle) < -0.3 ? -1 : 1;

  // Celestial outer aura
  ctx.save();
  ctx.translate(x, y);
  const auraR = r * (1.72 + 0.14 * shine + pulse * 0.22);
  const aura = ctx.createRadialGradient(0, 0, r * 0.35, 0, 0, auraR);
  aura.addColorStop(0, `rgba(255, 250, 210, ${0.32 + 0.12 * shine})`);
  aura.addColorStop(0.55, `rgba(175, 236, 255, ${0.14 + 0.06 * shine})`);
  aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, auraR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Body + feathered wings rotated along movement
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(sx, sy * flipY);

  // Custom multi-tiered feathered angel wings
  const drawFeather = (
    len: number,
    wid: number,
    tilt: number,
    tipGlow: string,
    baseCol: string,
    midCol: string,
    rimCol: string,
  ) => {
    ctx.save();
    ctx.rotate(tilt);

    const fg = ctx.createLinearGradient(0, 0, -len, 0);
    fg.addColorStop(0, baseCol);
    fg.addColorStop(0.62, midCol);
    fg.addColorStop(1, tipGlow);

    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(0, -wid * 0.28);
    ctx.bezierCurveTo(-len * 0.34, -wid * 0.92, -len * 0.82, -wid * 0.68, -len, 0);
    ctx.bezierCurveTo(-len * 0.82, wid * 0.68, -len * 0.34, wid * 0.84, 0, wid * 0.28);
    ctx.closePath();
    ctx.fill();

    // Feather edge sheen & quill line
    ctx.strokeStyle = rimCol;
    ctx.lineWidth = Math.max(0.55, r * 0.042);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = Math.max(0.45, r * 0.032);
    ctx.beginPath();
    ctx.moveTo(-len * 0.06, 0);
    ctx.quadraticCurveTo(-len * 0.48, -wid * 0.08, -len * 0.86, 0);
    ctx.stroke();

    ctx.restore();
  };

  const wingRate = moving ? 9.5 : 4.2;
  for (const side of [-1, 1]) {
    ctx.save();
    const baseBeat = Math.sin(now * wingRate);
    const sweep = 0.22 + baseBeat * 0.24;
    ctx.translate(-r * 0.2, side * r * 0.42);
    ctx.rotate(side * (-0.34 - sweep));

    // Soft celestial glow behind the wing plumes
    ctx.save();
    ctx.shadowColor = '#fff2a6';
    ctx.shadowBlur = r * 0.62;

    // 6 sculpted primary flight feathers radiating along the curved pinion arch
    const primaries = [
      { ax: -0.62, ay: 0.56, len: 1.42, wid: 0.24, ang: 0.58 },
      { ax: -0.49, ay: 0.46, len: 1.26, wid: 0.23, ang: 0.42 },
      { ax: -0.37, ay: 0.35, len: 1.1, wid: 0.22, ang: 0.26 },
      { ax: -0.26, ay: 0.25, len: 0.94, wid: 0.2, ang: 0.1 },
      { ax: -0.16, ay: 0.15, len: 0.78, wid: 0.18, ang: -0.06 },
      { ax: -0.08, ay: 0.06, len: 0.62, wid: 0.16, ang: -0.22 },
    ];
    for (let i = primaries.length - 1; i >= 0; i--) {
      const f = primaries[i];
      const ripple = Math.sin(now * wingRate - (primaries.length - 1 - i) * 0.32) * 0.085;
      ctx.save();
      ctx.translate(r * f.ax, side * r * f.ay);
      drawFeather(
        r * f.len,
        r * f.wid,
        side * (f.ang + ripple),
        '#ffd970',
        '#ffffff',
        '#fff6d6',
        'rgba(180, 236, 255, 0.48)',
      );
      ctx.restore();
    }

    // 4 snow-white secondary covert feathers layered over the roots
    ctx.shadowBlur = r * 0.28;
    const coverts = [
      { ax: -0.45, ay: 0.42, len: 0.76, wid: 0.19, ang: 0.5 },
      { ax: -0.33, ay: 0.31, len: 0.68, wid: 0.18, ang: 0.33 },
      { ax: -0.22, ay: 0.21, len: 0.58, wid: 0.17, ang: 0.16 },
      { ax: -0.11, ay: 0.1, len: 0.48, wid: 0.15, ang: -0.02 },
    ];
    for (let i = coverts.length - 1; i >= 0; i--) {
      const c = coverts[i];
      const ripple = Math.sin(now * wingRate - (coverts.length - 1 - i) * 0.25) * 0.055;
      ctx.save();
      ctx.translate(r * c.ax, side * r * c.ay);
      drawFeather(
        r * c.len,
        r * c.wid,
        side * (c.ang + ripple),
        '#fff3bf',
        '#ffffff',
        '#ffffff',
        'rgba(255, 222, 118, 0.62)',
      );
      ctx.restore();
    }

    // Curved golden pinion crest anchoring the leading wing edge
    ctx.shadowColor = '#ffe56e';
    ctx.shadowBlur = r * 0.38;
    const crestGrad = ctx.createLinearGradient(r * 0.06, 0, -r * 0.7, side * r * 0.62);
    crestGrad.addColorStop(0, '#fff9d6');
    crestGrad.addColorStop(0.55, '#ffe46b');
    crestGrad.addColorStop(1, '#ffffff');
    ctx.strokeStyle = crestGrad;
    ctx.lineWidth = Math.max(1.2, r * 0.11);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(r * 0.04, 0);
    ctx.quadraticCurveTo(-r * 0.32, side * r * 0.34, -r * 0.68, side * r * 0.58);
    ctx.stroke();

    ctx.restore();
    ctx.restore();
  }

  // Luminous pearl-gold Angel body
  const bodyGrad = ctx.createRadialGradient(-r * 0.22, -r * 0.22, r * 0.08, 0, 0, r * 1.04);
  bodyGrad.addColorStop(0, '#ffffff');
  bodyGrad.addColorStop(0.58, '#fff4c4');
  bodyGrad.addColorStop(1, '#ffd96b');

  ctx.shadowColor = frightGlow ? '#9be8ff' : '#fff5bf';
  ctx.shadowBlur = r * (1.85 + 0.4 * shine + pulse * 1.2);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, r, mouth, Math.PI * 2 - mouth);
  ctx.closePath();
  ctx.fill();

  // Radiant rim highlight
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = Math.max(0.9, r * 0.085);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.86, -Math.PI * 0.78, -Math.PI * 0.24);
  ctx.stroke();

  // Serene radiant sky-gold eye
  ctx.save();
  ctx.translate(r * 0.2, -r * 0.36);
  ctx.fillStyle = '#4ad2ff';
  ctx.shadowColor = '#9be8ff';
  ctx.shadowBlur = r * 0.35;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.13, r * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.arc(-r * 0.03, -r * 0.05, r * 0.055, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();

  // Floating Golden Halo always upright above Pac-Man's head
  ctx.save();
  ctx.translate(x, y - r * 1.18 + haloBob);
  ctx.rotate(haloTilt);
  ctx.shadowColor = '#ffe45e';
  ctx.shadowBlur = r * (0.85 + 0.3 * shine);
  ctx.strokeStyle = '#ffe96b';
  ctx.lineWidth = Math.max(1.8, r * 0.17);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.62, r * 0.2, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(0.8, r * 0.065);
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.015, r * 0.56, r * 0.16, 0, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();

  // Twinkling celestial star glint on the halo
  drawStar4(ctx, r * 0.52, -r * 0.06, r * (0.24 + 0.1 * shine), now * 2.4);
  ctx.restore();
}
