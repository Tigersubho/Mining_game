import { MAP2, SEA, AIR, height2, colour2 } from '../engine/world/map2Terrain';

let base = null;
/** a picture of The Highlands (hills, jungle, the airbase pad, the sea) for the AORVIS map, drawn once from the same terrain functions the game uses */
export function map2Image() {
  if (base || typeof document === 'undefined') return base;
  const N = 320, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N), col = [0, 0, 0], step = MAP2.size / N;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = MAP2.cx - MAP2.half + (i + 0.5) * step, z = MAP2.cz - MAP2.half + (j + 0.5) * step, h = height2(x, z), k = (j * N + i) * 4;
    const slope = Math.hypot(height2(x + step, z) - h, height2(x, z + step) - h) / step;
    if (h < SEA.y) { const d = Math.min(1, (SEA.y - h) / 60); img.data[k] = 24 - 10 * d; img.data[k + 1] = 100 - 40 * d; img.data[k + 2] = 140 - 40 * d; }
    else { colour2(col, h, slope, x - MAP2.cx, z - MAP2.cz); const sh = 0.8 + Math.min(0.5, Math.max(-0.2, (height2(x - step, z - step) - h) / 90)); for (let q = 0; q < 3; q++) img.data[k + q] = Math.min(255, 255 * col[q] ** (1 / 2.2) * sh); }
    img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.strokeStyle = '#2b2f33'; g.lineWidth = 2; g.strokeRect(((MAP2.cx + AIR.x - AIR.hx - (MAP2.cx - MAP2.half)) / MAP2.size) * N, ((MAP2.cz + AIR.z - AIR.hz - (MAP2.cz - MAP2.half)) / MAP2.size) * N, (AIR.hx * 2 / MAP2.size) * N, (AIR.hz * 2 / MAP2.size) * N);   // the airbase pad
  base = c; return c;
}
