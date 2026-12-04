import { useEffect, useRef } from 'react';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface CellQuad {
  corners: [Vec3, Vec3, Vec3, Vec3];
  normal: Vec3;
  pulseSeed: number;
}

function buildCubeCells(grid = 3): CellQuad[] {
  const quads: CellQuad[] = [];
  const step = 2 / grid;
  const pad = 0.045;

  const pushFace = (
    normal: Vec3,
    toWorld: (u: number, v: number) => Vec3,
    faceSeed: number,
  ) => {
    for (let r = 0; r < grid; r++) {
      for (let c = 0; c < grid; c++) {
        const u0 = -1 + c * step + pad;
        const u1 = -1 + (c + 1) * step - pad;
        const v0 = -1 + r * step + pad;
        const v1 = -1 + (r + 1) * step - pad;
        quads.push({
          corners: [toWorld(u0, v0), toWorld(u1, v0), toWorld(u1, v1), toWorld(u0, v1)],
          normal,
          pulseSeed: faceSeed + r * 1.7 + c * 2.3,
        });
      }
    }
  };

  pushFace({ x: 0, y: 0, z: 1 }, (u, v) => ({ x: u, y: v, z: 1 }), 0);
  pushFace({ x: 0, y: 0, z: -1 }, (u, v) => ({ x: -u, y: v, z: -1 }), 1.2);
  pushFace({ x: 1, y: 0, z: 0 }, (u, v) => ({ x: 1, y: v, z: -u }), 2.4);
  pushFace({ x: -1, y: 0, z: 0 }, (u, v) => ({ x: -1, y: v, z: u }), 3.6);
  pushFace({ x: 0, y: 1, z: 0 }, (u, v) => ({ x: u, y: 1, z: -v }), 4.8);
  pushFace({ x: 0, y: -1, z: 0 }, (u, v) => ({ x: u, y: -1, z: v }), 6.0);
  return quads;
}

const CUBE_CELLS = buildCubeCells(3);

function rotateVec(v: Vec3, rx: number, ry: number, rz: number): Vec3 {
  // X
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const y1 = v.y * cx - v.z * sx;
  const z1 = v.y * sx + v.z * cx;
  // Y
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const x2 = v.x * cy + z1 * sy;
  const z2 = -v.x * sy + z1 * cy;
  // Z
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  return {
    x: x2 * cz - y1 * sz,
    y: x2 * sz + y1 * cz,
    z: z2,
  };
}

export function CubeShowcase({
  triggerKey,
  color = '#45d6ff',
  reducedMotion,
}: {
  triggerKey: number;
  color?: string;
  reducedMotion: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const whooshRef = useRef(0);
  const velTargetRef = useRef({ vx: 0.9, vy: 1.25, vz: 0.55 });

  useEffect(() => {
    whooshRef.current = 1;
    const pick = () => (Math.random() > 0.5 ? 1 : -1) * (0.65 + Math.random() * 1.15);
    velTargetRef.current = { vx: pick(), vy: pick(), vz: pick() * 0.75 };
  }, [triggerKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sizeCss = 104;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(sizeCss * dpr);
    canvas.height = Math.round(sizeCss * dpr);
    canvas.style.width = `${sizeCss}px`;
    canvas.style.height = `${sizeCss}px`;

    let rx = 0.52;
    let ry = 0.72;
    let rz = 0.18;
    let vx = velTargetRef.current.vx;
    let vy = velTargetRef.current.vy;
    let vz = velTargetRef.current.vz;
    let shiftTimer = 0;
    let last = performance.now() / 1000;
    let raf = 0;

    const draw = () => {
      const now = performance.now() / 1000;
      const dt = Math.min(0.05, Math.max(0, now - last));
      last = now;

      if (!reducedMotion) {
        shiftTimer += dt;
        if (shiftTimer > 2.2) {
          shiftTimer = 0;
          const pick = () => (Math.random() > 0.5 ? 1 : -1) * (0.55 + Math.random() * 1.15);
          velTargetRef.current = { vx: pick(), vy: pick(), vz: pick() * 0.7 };
        }
        const blend = 1 - Math.exp(-3.2 * dt);
        vx += (velTargetRef.current.vx - vx) * blend;
        vy += (velTargetRef.current.vy - vy) * blend;
        vz += (velTargetRef.current.vz - vz) * blend;

        const whoosh = whooshRef.current;
        const boost = 1 + whoosh * 4.2;
        rx += vx * dt * boost;
        ry += vy * dt * boost;
        rz += vz * dt * boost;
        whooshRef.current = Math.max(0, whoosh - dt * 1.75);
      } else {
        whooshRef.current = 0;
      }

      const w = sizeCss;
      const h = sizeCss;
      const cx = w * 0.5;
      const cy = h * 0.5;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const whoosh = whooshRef.current;
      const prog = 1 - whoosh;
      // Whoosh swoop scale + spiral sweep
      const swoop =
        whoosh > 0.001
          ? prog < 0.7
            ? 0.2 + (prog / 0.7) * 0.96
            : 1.16 - ((prog - 0.7) / 0.3) * 0.16
          : 1;
      const offX = whoosh > 0.001 ? Math.sin(whoosh * Math.PI * 1.2) * -14 * whoosh : 0;

      // Ambient radial glow behind the cube
      const rad = ctx.createRadialGradient(cx, cy, 4, cx, cy, w * 0.48);
      rad.addColorStop(0, `rgba(69, 214, 255, ${0.24 + whoosh * 0.3})`);
      rad.addColorStop(0.6, `rgba(47, 107, 255, ${0.12 + whoosh * 0.16})`);
      rad.addColorStop(1, 'rgba(4, 10, 32, 0)');
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, w, h);

      // Whoosh motion rings & speed arcs during spawn burst
      if (whoosh > 0.02) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineCap = 'round';
        for (let rIdx = 0; rIdx < 2; rIdx++) {
          const rp = Math.min(1, prog * 1.25 - rIdx * 0.16);
          if (rp <= 0) continue;
          ctx.globalAlpha = (1 - rp) * 0.7;
          ctx.lineWidth = 2.2 - rp * 1.2;
          ctx.beginPath();
          ctx.arc(cx + offX * 0.4, cy, 10 + rp * 38, rIdx * 1.2 + now * 8, rIdx * 1.2 + now * 8 + Math.PI * 1.45);
          ctx.stroke();
        }
        ctx.globalAlpha = whoosh * 0.65;
        ctx.lineWidth = 1.4;
        for (let sIdx = 0; sIdx < 5; sIdx++) {
          const yOff = (sIdx - 2) * 11;
          const xStart = cx + offX - 24 - (sIdx % 2) * 8;
          ctx.beginPath();
          ctx.moveTo(xStart, cy + yOff);
          ctx.lineTo(xStart + 18 * whoosh, cy + yOff);
          ctx.stroke();
        }
        ctx.restore();
      }

      const scale = 20 * swoop;
      const project = (pt: Vec3): { x: number; y: number; z: number } => {
        const dist = 4.3;
        const p = dist / (dist - pt.z);
        return {
          x: cx + offX + pt.x * scale * p,
          y: cy + pt.y * scale * p,
          z: pt.z,
        };
      };

      const rotatedCells = CUBE_CELLS.map((cell) => {
        const rn = rotateVec(cell.normal, rx, ry, rz);
        const rc = cell.corners.map((corner) => rotateVec(corner, rx, ry, rz)) as [Vec3, Vec3, Vec3, Vec3];
        const avgZ = (rc[0].z + rc[1].z + rc[2].z + rc[3].z) * 0.25;
        return { cell, rn, rc, avgZ };
      });
      rotatedCells.sort((a, b) => a.avgZ - b.avgZ);

      for (const item of rotatedCells) {
        const front = item.rn.z > -0.05;
        const pts = item.rc.map(project);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[1].x, pts[1].y);
        ctx.lineTo(pts[2].x, pts[2].y);
        ctx.lineTo(pts[3].x, pts[3].y);
        ctx.closePath();

        if (!front) {
          ctx.strokeStyle = 'rgba(69, 214, 255, 0.14)';
          ctx.lineWidth = 0.7;
          ctx.stroke();
        } else {
          const lit = Math.max(0.15, item.rn.z * 0.75 + (-item.rn.y) * 0.25);
          const pulse = 0.5 + 0.5 * Math.sin(now * 3.8 + item.cell.pulseSeed);
          ctx.fillStyle = `rgba(38, 178, 255, ${(0.12 + lit * 0.22 + pulse * 0.08).toFixed(3)})`;
          ctx.fill();
          ctx.strokeStyle = `rgba(145, 240, 255, ${(0.45 + lit * 0.45).toFixed(3)})`;
          ctx.lineWidth = 1.05;
          ctx.stroke();
        }
      }

      if (!reducedMotion) raf = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(raf);
  }, [color, reducedMotion, triggerKey]);

  return (
    <div className="relative w-[104px] h-[104px] shrink-0 rounded-xl bg-[#04081d]/90 border border-[#45d6ff]/35 shadow-[0_0_24px_rgba(69,214,255,0.2)] flex items-center justify-center overflow-hidden">
      <canvas ref={canvasRef} aria-label="Spinning 3D celled cube preview" className="block" />
    </div>
  );
}
