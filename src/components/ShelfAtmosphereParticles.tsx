import React, { useEffect, useMemo, useRef } from 'react';
import type { ShelfWeatherProfile } from '../types/library';
import { clampAtmosphereIntensity } from '../utils/bookHelpers';

interface ShelfAtmosphereParticlesProps {
  weather: ShelfWeatherProfile;
  atmosphereIntensity: number;
  lampWarmth: boolean;
}

interface DustMote {
  xRatio: number;
  yRatio: number;
  radius: number;
  vy: number;
  vxDrift: number;
  phaseOffset: number;
  twinkleFreq: number;
  baseAlpha: number;
}

function createDustMotes(count: number): DustMote[] {
  const motes: DustMote[] = [];
  for (let i = 0; i < count; i++) {
    // Deterministic seeded distribution for calm, balanced placement
    const s1 = Math.sin((i + 1) * 12.9898) * 43758.5453;
    const s2 = Math.sin((i + 1) * 78.233) * 24634.6345;
    const s3 = Math.sin((i + 1) * 45.164) * 19283.4123;
    const r1 = s1 - Math.floor(s1);
    const r2 = s2 - Math.floor(s2);
    const r3 = s3 - Math.floor(s3);

    motes.push({
      xRatio: r1,
      yRatio: r2,
      radius: 0.9 + r3 * 1.7,
      vy: 6 + r1 * 10,
      vxDrift: 8 + r2 * 14,
      phaseOffset: r3 * Math.PI * 2,
      twinkleFreq: 0.55 + r1 * 0.85,
      baseAlpha: 0.16 + r3 * 0.34,
    });
  }
  return motes;
}

const BASE_MOTE_POOL = createDustMotes(44);

export const ShelfAtmosphereParticles: React.FC<ShelfAtmosphereParticlesProps> = ({
  weather,
  atmosphereIntensity,
  lampWarmth,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const clampedIntensity = clampAtmosphereIntensity(atmosphereIntensity);
  const activeCount = useMemo(() => {
    if (clampedIntensity <= 0) return 0;
    const scaled = Math.round(
      14 + (clampedIntensity / 200) * 30 * weather.particleDensity
    );
    return Math.min(BASE_MOTE_POOL.length, Math.max(8, scaled));
  }, [clampedIntensity, weather.particleDensity]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const intensityScale = (clampedIntensity / 100) * (lampWarmth ? 1 : 0.45);
    const startMs = performance.now();
    let rafId: number | null = null;

    const renderFrame = (nowMs: number) => {
      ctx.clearRect(0, 0, width, height);
      if (activeCount <= 0 || intensityScale <= 0.01) return;

      const elapsedSec = prefersReducedMotion ? 0 : (nowMs - startMs) / 1000;
      const motes = BASE_MOTE_POOL.slice(0, activeCount);

      for (let i = 0; i < motes.length; i++) {
        const mote = motes[i];
        const yProgress =
          (mote.yRatio - (elapsedSec * mote.vy * weather.driftSpeed) / Math.max(500, height)) % 1;
        const wrappedY = yProgress < 0 ? yProgress + 1 : yProgress;
        const y = wrappedY * height;

        const swayPx =
          Math.sin(elapsedSec * 0.45 * weather.driftSpeed + mote.phaseOffset) *
          mote.vxDrift;
        const x = ((mote.xRatio * width + swayPx + width) % width);

        const twinkle =
          0.6 +
          0.4 *
            Math.sin(elapsedSec * mote.twinkleFreq + mote.phaseOffset * 1.7);
        const alpha = Math.min(0.62, mote.baseAlpha * twinkle * intensityScale);

        const haloRadius = mote.radius * 3.1;
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, haloRadius);
        gradient.addColorStop(0, `rgba(${weather.particleRgb}, ${alpha.toFixed(3)})`);
        gradient.addColorStop(
          0.45,
          `rgba(${weather.particleRgb}, ${(alpha * 0.42).toFixed(3)})`
        );
        gradient.addColorStop(1, `rgba(${weather.particleRgb}, 0)`);

        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(x, y, haloRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    if (prefersReducedMotion || activeCount <= 0) {
      renderFrame(startMs);
      return () => {
        window.removeEventListener('resize', resize);
      };
    }

    const tick = (now: number) => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        renderFrame(now);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('resize', resize);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [activeCount, clampedIntensity, lampWarmth, weather]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="shelf-weather-particles"
      data-weather-phase={weather.phase}
      data-particle-count={activeCount}
      className="pointer-events-none fixed inset-0 z-20 mix-blend-screen"
    />
  );
};
