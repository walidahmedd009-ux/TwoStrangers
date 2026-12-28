import { useMemo } from 'react';

interface PixelGlobeProps {
  className?: string;
}

// Deterministic pixel-art Earth hemisphere rendered cleanly on a crisp grid
// matching the reference palette: ocean blues, cyan, muted greens, lime, cream highlights.
const GRID_W = 56;
const GRID_H = 30;
const RADIUS = 25.5;
const CENTER_X = 27.5;
const CENTER_Y = 29.5;

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function fbm(x: number, y: number): number {
  let value = 0;
  let amp = 0.5;
  let freq = 0.14;
  for (let i = 0; i < 4; i += 1) {
    const ix = Math.floor(x * freq);
    const iy = Math.floor(y * freq);
    const fx = x * freq - ix;
    const fy = y * freq - iy;
    const a = hash2d(ix, iy);
    const b = hash2d(ix + 1, iy);
    const c = hash2d(ix, iy + 1);
    const d = hash2d(ix + 1, iy + 1);
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const n = a * (1 - ux) + b * ux + (c - a) * uy * (1 - ux) + (d - b) * ux * uy;
    value += n * amp;
    freq *= 2.02;
    amp *= 0.5;
  }
  return value;
}

export function PixelGlobe({ className = '' }: PixelGlobeProps) {
  const pixels = useMemo(() => {
    const out: Array<{ x: number; y: number; color: string }> = [];

    for (let y = 0; y < GRID_H; y += 1) {
      for (let x = 0; x < GRID_W; x += 1) {
        const dx = x - CENTER_X;
        const dy = y - CENTER_Y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > RADIUS) continue;

        // Edge atmosphere pixel rim
        if (dist > RADIUS - 1.15) {
          out.push({ x, y, color: dx > 2 ? '#E8F2E4' : '#356E78' });
          continue;
        }

        // Spherical shade from upper-right sunlight
        const light = (dx * 0.52 - dy * 0.72) / RADIUS;
        const continentNoise = fbm(x + 6.4, y + 3.2);
        const detail = hash2d(x * 0.9, y * 0.9);
        const cloudNoise = fbm(x * 1.35 + 42.1, y * 1.15 + 17.6);
        const polarBand = y < 6 && detail > 0.32;

        let color: string;
        if (polarBand && light > -0.35) {
          color = light > 0.25 ? '#F2F5EE' : '#CBE5DC';
        } else if (cloudNoise > 0.69 && dy < -4) {
          color = light > 0.1 ? '#F2F4EA' : '#D5E5E0';
        } else if (continentNoise > 0.5) {
          // Land masses: deep muted green -> mossy green -> lime highlight
          if (light > 0.28 || (continentNoise > 0.64 && light > -0.05)) {
            color = detail > 0.45 ? '#87CE5E' : '#A5FF69';
          } else if (light > -0.15) {
            color = detail > 0.5 ? '#4FA14C' : '#3C8644';
          } else {
            color = detail > 0.45 ? '#265336' : '#1D3C2E';
          }
        } else {
          // Ocean waters: abyssal teal -> slate blue -> bright cyan shallow shelves
          if (continentNoise > 0.455 && light > -0.25) {
            color = '#5EC6CE';
          } else if (light > 0.25) {
            color = detail > 0.45 ? '#5CB5CF' : '#3D92B5';
          } else if (light > -0.12) {
            color = detail > 0.48 ? '#31769E' : '#265F83';
          } else {
            color = detail > 0.42 ? '#1E4660' : '#163042';
          }
        }

        out.push({ x, y, color });
      }
    }

    return out;
  }, []);

  return (
    <svg
      viewBox={`0 0 ${GRID_W} ${GRID_H}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={`block w-full select-none ${className}`}
    >
      {pixels.map((p) => (
        <rect key={`${p.x}-${p.y}`} x={p.x} y={p.y} width={1} height={1} fill={p.color} />
      ))}
    </svg>
  );
}
