"use client";

import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useRef } from "react";

const GRID = 24; // px between dots
const FRAME = 33; // ms, about 30 frames per second
const WAVE = { speed: 0.13, width: 90, every: 4200 }; // px per ms, px, ms

/** Page background. Dots blink on the landing page; every other page has the still grid from globals.css. */
export function Backdrop() {
  const landing = usePathname() === "/";
  return <div className="backdrop" aria-hidden="true">{landing && <BlinkingDots />}</div>;
}

function BlinkingDots() {
  const ref = useRef(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0;
    let height = 0;
    let dots = [];
    let waves = [];
    let request = 0;
    let last = 0;

    function dot(x, y, radius, alpha) {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    function paint(now) {
      const reach = Math.hypot(width, height);
      if (!waves.length || now - waves.at(-1).start > WAVE.every) {
        waves.push({ x: Math.random() * width, y: Math.random() * height, start: now });
      }
      waves = waves.filter((w) => (now - w.start) * WAVE.speed < reach + WAVE.width);
      ctx.clearRect(0, 0, width, height);
      for (const { x, y, phase, speed } of dots) {
        let lift = 0;
        for (const w of waves) {
          const radius = (now - w.start) * WAVE.speed;
          const distance = Math.abs(Math.hypot(x - w.x, y - w.y) - radius);
          if (distance < WAVE.width) lift = Math.max(lift, (1 - distance / WAVE.width) ** 2 * (1 - radius / (reach + WAVE.width)));
        }
        const blink = (1 + Math.sin(now * speed + phase)) / 2;
        dot(x, y, 0.9 + blink * 0.3 + lift * 1.1, Math.min(1, 0.08 + blink * 0.42 + lift * 0.5));
      }
    }

    // Browsers stop calling this while the tab is hidden.
    function loop(now) {
      request = requestAnimationFrame(loop);
      if (now - last < FRAME) return;
      last = now;
      paint(now);
    }

    function start() {
      cancelAnimationFrame(request);
      const scale = window.devicePixelRatio || 1;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * scale;
      canvas.height = height * scale;
      ctx.scale(scale, scale);
      ctx.fillStyle = getComputedStyle(canvas).color;
      waves = [];
      dots = [];
      for (let y = GRID / 2; y < height; y += GRID) {
        for (let x = GRID / 2; x < width; x += GRID) {
          dots.push({ x, y, phase: Math.random() * 2 * Math.PI, speed: 0.0014 + Math.random() * 0.0012 });
        }
      }
      if (!still.matches) request = requestAnimationFrame(loop);
      else dots.forEach(({ x, y }) => dot(x, y, 1.1, 0.35));
    }

    start();
    window.addEventListener("resize", start);
    still.addEventListener("change", start);
    return () => {
      cancelAnimationFrame(request);
      window.removeEventListener("resize", start);
      still.removeEventListener("change", start);
    };
  }, [resolvedTheme]);

  return <canvas ref={ref} />;
}
