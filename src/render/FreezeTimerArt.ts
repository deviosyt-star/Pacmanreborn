/**
 * Draws an animated ice-frosted stopwatch timer icon for Sparky's frozen power
 * pellets, matching the reference stopwatch silhouette (top crown T-button,
 * angled side button, arrowed progress ring, top/bottom/cardinal tick lines,
 * center hub, and smoothly sweeping hand).
 */
export function drawFreezeTimerIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radiusPx: number,
  remainingFrac: number,
  now: number,
): void {
  if (radiusPx <= 1.5) return;
  const prog = Math.max(0, Math.min(1, remainingFrac));
  const elapsed = 1 - prog;
  const urgent = prog < 0.22;
  const urgentPulse = urgent ? 0.5 + 0.5 * Math.sin(now * 18) : 0;

  // Subtle breathing float so the timer feels alive
  const scale = 1 + (urgent ? 0.08 * urgentPulse : 0.03 * Math.sin(now * 5.2));
  const R = radiusPx * scale;

  const outlineCol = '#031026';
  const mainCol = urgent && urgentPulse > 0.5 ? '#ffe89c' : '#7eeeff';
  const ringBgCol = 'rgba(126, 238, 255, 0.22)';
  const faceCol = 'rgba(5, 19, 44, 0.94)';
  const handCol = '#ffffff';

  ctx.save();

  // Soft icy glow halo behind the stopwatch
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glowR = R * 1.48;
  const glow = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, glowR);
  glow.addColorStop(0, urgent ? `rgba(255, 224, 130, ${(0.35 + 0.25 * urgentPulse).toFixed(3)})` : 'rgba(92, 232, 255, 0.44)');
  glow.addColorStop(0.6, 'rgba(64, 184, 255, 0.18)');
  glow.addColorStop(1, 'rgba(30, 120, 255, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.translate(cx, cy);
  ctx.scale(R, R);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. Top crown T-button (12 o'clock) & angled trigger button (top-right ~45 deg)
  ctx.strokeStyle = outlineCol;
  ctx.lineWidth = 0.24;
  ctx.beginPath();
  ctx.moveTo(0, -0.96);
  ctx.lineTo(0, -1.26);
  ctx.moveTo(-0.24, -1.26);
  ctx.lineTo(0.24, -1.26);
  // Side button
  ctx.moveTo(0.68, -0.68);
  ctx.lineTo(0.92, -0.92);
  ctx.moveTo(0.81, -1.03);
  ctx.lineTo(1.03, -0.81);
  ctx.stroke();

  ctx.strokeStyle = mainCol;
  ctx.lineWidth = 0.13;
  ctx.beginPath();
  ctx.moveTo(0, -0.96);
  ctx.lineTo(0, -1.26);
  ctx.moveTo(-0.24, -1.26);
  ctx.lineTo(0.24, -1.26);
  ctx.moveTo(0.68, -0.68);
  ctx.lineTo(0.92, -0.92);
  ctx.moveTo(0.81, -1.03);
  ctx.lineTo(1.03, -0.81);
  ctx.stroke();

  // 2. Dark circular watch face with subtle outer border
  ctx.fillStyle = faceCol;
  ctx.beginPath();
  ctx.arc(0, 0, 0.96, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = outlineCol;
  ctx.lineWidth = 0.14;
  ctx.stroke();

  // Dim full track inside outer bezel
  ctx.strokeStyle = ringBgCol;
  ctx.lineWidth = 0.15;
  ctx.beginPath();
  ctx.arc(0, 0, 0.9, 0, Math.PI * 2);
  ctx.stroke();

  // 3. Remaining pie wedge inside dial (starts from top 12 o'clock line and sweeps clockwise down to 0)
  const topAngle = -Math.PI / 2;
  const handAngle = topAngle + elapsed * Math.PI * 2;
  if (prog > 0.01) {
    ctx.fillStyle = urgent ? 'rgba(255, 224, 130, 0.22)' : 'rgba(110, 232, 255, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 0.78, handAngle, topAngle + Math.PI * 2, false);
    ctx.closePath();
    ctx.fill();
  }

  // 4. Inner tick marks: prominent vertical top (12) & bottom (6) lines + left/right ticks
  ctx.strokeStyle = 'rgba(224, 251, 255, 0.9)';
  ctx.lineWidth = 0.09;
  ctx.beginPath();
  // Top line (12 o'clock)
  ctx.moveTo(0, -0.78);
  ctx.lineTo(0, -0.52);
  // Bottom line (6 o'clock)
  ctx.moveTo(0, 0.78);
  ctx.lineTo(0, 0.52);
  // Right & Left lines (3 & 9 o'clock)
  ctx.moveTo(0.78, 0);
  ctx.lineTo(0.58, 0);
  ctx.moveTo(-0.78, 0);
  ctx.lineTo(-0.58, 0);
  ctx.stroke();

  // 5. Outer animated arrowed countdown bezel arc (matches reference stopwatch)
  if (prog > 0.02) {
    const endAngle = topAngle + Math.PI * 2 - 0.16;
    const minStart = handAngle + (prog > 0.9 ? 0.14 : 0);
    const arcStart = Math.min(endAngle - 0.08, minStart);

    ctx.strokeStyle = mainCol;
    ctx.lineWidth = 0.16;
    ctx.beginPath();
    ctx.arc(0, 0, 0.9, arcStart, endAngle, false);
    ctx.stroke();

    // Clockwise arrowhead at endAngle pointing into the gap toward 12 o'clock
    const tipR = 0.9;
    const tx = Math.cos(endAngle) * tipR;
    const ty = Math.sin(endAngle) * tipR;
    const nx = Math.cos(endAngle);
    const ny = Math.sin(endAngle);
    // Clockwise tangent direction
    const fx = -Math.sin(endAngle);
    const fy = Math.cos(endAngle);

    ctx.fillStyle = mainCol;
    ctx.strokeStyle = outlineCol;
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    ctx.moveTo(tx + fx * 0.2, ty + fy * 0.2);
    ctx.lineTo(tx - fx * 0.12 + nx * 0.18, ty - fy * 0.12 + ny * 0.18);
    ctx.lineTo(tx - fx * 0.12 - nx * 0.18, ty - fy * 0.12 - ny * 0.18);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
  }

  // 6. Sweeping timer hand starting from top 12 o'clock line + center hub
  const hx = Math.cos(handAngle) * 0.58;
  const hy = Math.sin(handAngle) * 0.58;
  ctx.strokeStyle = outlineCol;
  ctx.lineWidth = 0.16;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(hx, hy);
  ctx.stroke();

  ctx.strokeStyle = handCol;
  ctx.lineWidth = 0.095;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(hx, hy);
  ctx.stroke();

  ctx.fillStyle = outlineCol;
  ctx.beginPath();
  ctx.arc(0, 0, 0.17, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = handCol;
  ctx.beginPath();
  ctx.arc(0, 0, 0.115, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
