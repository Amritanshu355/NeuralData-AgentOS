import { useEffect, useRef } from "react";

// Project a folded two-hemisphere surface and moving signals into a 2D canvas.
export function Orb({
  active = false,
  compact = false,
}: {
  active?: boolean;
  compact?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const target = useRef(active);
  target.current = active;
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext("2d");
    if (!ctx) return;
    const c = ctx;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const { sin, cos, PI, sqrt, abs } = Math;
    let state = 84265;
    const rand = () => (state = (state * 16807) % 2147483647) / 2147483647;
    const tau = PI * 2;
    const neurons: {
      x: number;
      y: number;
      z: number;
      light: number;
      px: number;
      py: number;
      phase: number;
      size: number;
    }[] = [];
    const palette = [
      "#9773ff",
      "#a494ff",
      "#bd7dff",
      "#ff9dea",
      "#8798ff",
      "#82ccff",
      "#62e4ff",
      "#befaff",
    ];
    const count = compact ? 1900 : 5400;
    for (const sign of [-1, 1]) {
      for (let i = 0; i < count; i++) {
        const v = 1 - (2 * i + 1) / count,
          a = i * 2.3999632,
          r = sqrt(1 - v * v),
          u = cos(a) * r,
          w = sin(a) * r;
        const x = (u + 1) * 0.5;
        const g =
          sin(10 * v + 4 * w + sin(u * 7) * 1.4) +
          0.7 * cos(11 * u + sin(v * 10) * 1.9 + w * 4) +
          0.4 * sin(14 * w + v * 8);
        const fold = Math.exp(-g * g * 4);
        const radius =
          1 - 0.093 * fold + 0.026 * sin(9 * u + 7 * v) * sin(11 * w);
        const xx =
          sign *
          (4 +
            104 * Math.pow(x, 1.24) * radius * (1 - 0.12 * v) +
            2.5 * sin(6 * v + 3 * w));
        const yy =
          (v * 81 - 7 + 10 * x + 7 * w) * radius +
          9 * x * x +
          8 * sin(8 * x + 3 * w) * Math.max(0, v);
        neurons.push({
          x: xx,
          y: yy,
          z: w * 82 * radius,
          light: (1 - fold * 0.9) * (0.26 + 0.68 * abs(w) + 0.2 * rand()),
          phase: rand() * tau,
          size: 0.68 + rand() * 0.8,
          px: 0,
          py: 0,
        });
      }
    }
    const links: number[][] = [];
    for (let i = 0; i < neurons.length; i += compact ? 24 : 18) {
      const p = neurons[i];
      if (p.z < -20) continue;
      const close = [];
      for (let j = 0; j < neurons.length; j += compact ? 24 : 18) {
        const q = neurons[j];
        if (i !== j)
          close.push([
            j,
            (q.x - p.x) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2,
          ]);
      }
      close.sort((a, b) => a[1] - b[1]);
      for (const [j, d] of close.slice(0, 5))
        if (i < j && d < 1300) links.push([i, j, rand()]);
    }
    const dust = Array.from({ length: 540 }, () => [
      rand() * 660 - 330,
      rand() * 232 - 116,
      rand(),
    ]);
    const sprites = ["#875aff", "#36dfff", "#e475ff"].map((color) => {
      const el = document.createElement("canvas");
      el.width = el.height = 56;
      const s = el.getContext("2d")!,
        g = s.createRadialGradient(28, 28, 0, 28, 28, 28);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.1, color);
      g.addColorStop(0.34, color + "69");
      g.addColorStop(1, color + "00");
      s.fillStyle = g;
      s.fillRect(0, 0, 56, 56);
      return el;
    });
    let frame = 0,
      last = -100,
      energy = 0,
      yaw = 0,
      tilt = 0,
      tx = 0,
      ty = 0,
      time = 0;
    const move = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      tx = (e.clientX - rect.left) / rect.width - 0.5;
      ty = (e.clientY - rect.top) / rect.height - 0.5;
    };
    const leave = () => {
      tx = ty = 0;
    };
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", leave);
    function paint(ms: number) {
      if (!media.matches) frame = requestAnimationFrame(paint);
      if (document.hidden || ms - last < (compact ? 54 : 33)) return;
      const dt = Math.min(0.08, (ms - last) / 1000);
      last = ms;
      energy += ((target.current ? 1 : 0) - energy) * 0.13;
      time += dt * (0.94 + energy * 0.85);
      const t = time;
      yaw += (0.26 * sin(t * 0.6) + tx * 0.82 - yaw) * 0.1;
      tilt += (0.22 + 0.08 * cos(t * 0.54) + ty * 0.55 - tilt) * 0.1;
      const color = energy > 0.4 ? 1 : 2;
      const zoom = 1 + 0.018 * sin(2.2 * t) + energy * 0.04;
      c.setTransform(2, 0, 0, 2, 660, 232);
      c.clearRect(-330, -116, 660, 232);
      c.globalCompositeOperation = "lighter";
      const glow = c.createRadialGradient(0, -7, 10, 0, 0, 154);
      glow.addColorStop(0, "#6240be4a");
      glow.addColorStop(0.63, "#543ca638");
      glow.addColorStop(1, "#341b7900");
      c.fillStyle = glow;
      c.fillRect(-180, -116, 360, 232);
      c.fillStyle = "#c6bcff";
      for (const [x, y, d] of dust) {
        c.globalAlpha = Math.max(
          0,
          (1 - abs(x) / 334) *
            (1 - abs(y) / 120) *
            (0.45 + 0.4 * sin(t * 1.8 + d * 32)),
        );
        c.fillRect(x, y + sin(d * 31 + t) * 6, 1.6 * d, 1.6 * d);
      }
      // Traveling filaments converge on the cortex.
      c.globalAlpha = 1;
      for (const dir of [-1, 1]) {
        const grad = c.createLinearGradient(78 * dir, 0, 318 * dir, 0);
        const col = dir < 0 ? "#995fff" : "#43caff";
        grad.addColorStop(0, col + "07");
        grad.addColorStop(0.19, col + "55");
        grad.addColorStop(0.6, col + "29");
        grad.addColorStop(1, col + "00");
        c.strokeStyle = grad;
        c.lineWidth = 0.76;
        for (let k = 0; k < 24; k++) {
          const path = (x: number) =>
            sin(x / 42 - t * 1.7 + k * 0.081 + dir) * 19 +
            cos(x / 22 - t * 1.2 + k * 0.047) * 9 +
            (k - 12) * 1.75 * sin(x * 0.019 - t * 0.75) +
            7;
          c.beginPath();
          for (let x = 74; x < 326; x += 4) c.lineTo(dir * x, path(x));
          c.stroke();
          if (k % 3 === 0) {
            const x = 310 - ((t * 72 + 31 * k) % 212),
              y = path(x);
            c.globalAlpha = (0.84 * (320 - x)) / 224;
            c.drawImage(sprites[dir < 0 ? 0 : 1], dir * x - 7, y - 7, 14, 14);
            c.globalAlpha = 1;
          }
        }
      }
      const sx = sin(yaw),
        cx = cos(yaw),
        sy = sin(tilt),
        cy = cos(tilt);
      for (const p of neurons) {
        const z = p.z * cx + p.x * sx,
          depth = z * cy - p.y * sy;
        const k = zoom * (1 + depth * 0.0012);
        p.px = (p.x * cx - p.z * sx) * k;
        p.py = (p.y * cy + z * sy) * k + 3 * sin(t * 1.6);
        const wave = Math.max(0, cos(0.046 * p.x + 0.033 * p.y - 2.5 * t)) ** 8;
        const index =
          (p.x < 0 ? 0 : 4) +
          Math.max(
            0,
            Math.min(3, Math.floor(1.45 + sin(p.y * 0.052 - t) + wave * 2)),
          );
        c.fillStyle = palette[index];
        c.globalAlpha = Math.min(
          1,
          (0.3 + 0.7 * p.light) *
            (0.72 + wave * 0.6 + 0.21 * sin(p.phase + t * 2)) *
            (depth < 0 ? 0.31 : 1),
        );
        const size = p.size * k * (0.93 + wave * 0.44);
        c.fillRect(p.px, p.py, size, size);
      }
      c.lineWidth = 0.68;
      for (const [i, j, d] of links) {
        const a = neurons[i],
          b = neurons[j],
          phase = (t * 0.69 + d * 9) % 1;
        c.globalAlpha = 0.18 + 0.31 * phase;
        c.strokeStyle = a.x > 0 ? "#66ccff" : "#c58bff";
        c.beginPath();
        c.moveTo(a.px, a.py);
        c.lineTo(b.px, b.py);
        c.stroke();
        if (d < 0.085 + energy * 0.1) {
          const x = a.px + (b.px - a.px) * phase,
            y = a.py + (b.py - a.py) * phase;
          const s = 7 + sin(phase * PI) * 14;
          c.globalAlpha = 0.76 * sin(phase * PI);
          c.drawImage(sprites[a.x < 0 ? color : 1], x - s / 2, y - s / 2, s, s);
        }
      }
      c.globalAlpha = 1;
    }
    const start = () => {
      cancelAnimationFrame(frame);
      last = -100;
      paint(performance.now());
    };
    media.addEventListener("change", start);
    start();
    return () => {
      cancelAnimationFrame(frame);
      media.removeEventListener("change", start);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerleave", leave);
    };
  }, [compact]);
  return (
    <canvas
      className={compact ? "brainMini" : "orb"}
      ref={ref}
      width={1320}
      height={464}
      aria-hidden="true"
    />
  );
}
