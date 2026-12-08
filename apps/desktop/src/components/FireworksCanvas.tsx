import { useEffect, useRef } from "react";

interface FireworksCanvasProps {
  /** 每次数值递增时单次触发 3D 球面拖尾烟花 */
  burstNonce: number;
  enabled: boolean;
}

interface Particle3D {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  decay: number;
  color: string;
  size: number;
  trail: Array<{ x: number; y: number; z: number }>;
}

export function FireworksCanvas({ burstNonce, enabled }: FireworksCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!enabled || burstNonce <= 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let particles: Particle3D[] = [];
    let rafId: number | null = null;
    const timers: number[] = [];

    const spawn3DBurst = (
      cx: number,
      cy: number,
      palette: string[],
      count = 68
    ) => {
      for (let i = 0; i < count; i++) {
        const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
        const theta = Math.PI * (1 + Math.sqrt(5)) * i;
        const speed = 2.4 + Math.random() * 2.8;
        particles.push({
          x: cx,
          y: cy,
          z: 0,
          vx: Math.sin(phi) * Math.cos(theta) * speed,
          vy: Math.sin(phi) * Math.sin(theta) * speed - 0.6,
          vz: Math.cos(phi) * speed,
          life: 1,
          decay: 0.014 + Math.random() * 0.01,
          color: palette[i % palette.length],
          size: 2.2 + Math.random() * 1.8,
          trail: [],
        });
      }
    };

    const tick = () => {
      ctx.clearRect(0, 0, rect.width, rect.height);
      const focal = 260;
      particles = particles.filter((p) => p.life > 0.02);

      for (const p of particles) {
        p.trail.push({ x: p.x, y: p.y, z: p.z });
        if (p.trail.length > 6) p.trail.shift();

        p.vx *= 0.975;
        p.vy = p.vy * 0.975 + 0.055;
        p.vz *= 0.975;
        p.x += p.vx;
        p.y += p.vy;
        p.z += p.vz;
        p.life -= p.decay;

        const scale = focal / (focal + p.z + 90);
        if (scale <= 0.1) continue;
        const sx = rect.width / 2 + (p.x - rect.width / 2) * scale;
        const sy = rect.height / 2 + (p.y - rect.height / 2) * scale;

        if (p.trail.length > 1) {
          ctx.beginPath();
          for (let t = 0; t < p.trail.length; t++) {
            const tp = p.trail[t];
            const ts = focal / (focal + tp.z + 90);
            const tx = rect.width / 2 + (tp.x - rect.width / 2) * ts;
            const ty = rect.height / 2 + (tp.y - rect.height / 2) * ts;
            if (t === 0) ctx.moveTo(tx, ty);
            else ctx.lineTo(tx, ty);
          }
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = Math.max(0, p.life * 0.55);
          ctx.lineWidth = p.size * scale * 0.7;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(0.8, p.size * scale), 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 12 * scale;
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      ctx.globalAlpha = 1;
      if (particles.length > 0) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
        ctx.clearRect(0, 0, rect.width, rect.height);
      }
    };

    const w = rect.width;
    const h = rect.height;
    spawn3DBurst(w * 0.5, h * 0.42, ["#ffffff", "#64d2ff", "#30d158", "#ffd60a"], 76);
    timers.push(
      window.setTimeout(
        () => spawn3DBurst(w * 0.28, h * 0.32, ["#ff6b8b", "#ffd60a", "#ffffff", "#a78bfa"], 56),
        240
      ),
      window.setTimeout(
        () => spawn3DBurst(w * 0.72, h * 0.34, ["#38bdf8", "#34d399", "#ffffff", "#f472b6"], 56),
        480
      )
    );
    rafId = requestAnimationFrame(tick);

    return () => {
      timers.forEach((id) => clearTimeout(id));
      if (rafId !== null) cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, rect.width, rect.height);
    };
  }, [burstNonce, enabled]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: 25,
      }}
    />
  );
}
