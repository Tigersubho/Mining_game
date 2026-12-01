import { describe, it, expect } from 'vitest';
import { BRIDGES, ROUTES } from '../../src/engine/world/layout.js';

describe('roads meet the river bridges square', () => {
  it('every road that ends at a river / ring-road bridge head arrives along the bridge axis (within 4 degrees over its first 10 m)', () => {
    let joined = 0;
    for (const b of BRIDGES.filter((q) => q.branch !== undefined)) {
      const hl = b.length / 2;
      for (const sg of [-1, 1]) {
        const ex = b.x + b.dirx * sg * (hl - 1), ez = b.z + b.dirz * sg * (hl - 1);
        for (const r of ROUTES) {
          if (r.kind === 'rail') continue;
          for (const rev of [false, true]) {
            const p = rev ? [...r.pts].reverse() : r.pts;
            if (Math.hypot(p[0][0] - ex, p[0][1] - ez) > 1.5) continue;
            const q = p.find((v) => Math.hypot(v[0] - ex, v[1] - ez) >= 10); if (!q) continue;
            const L = Math.hypot(q[0] - ex, q[1] - ez), cos = ((q[0] - ex) * b.dirx * sg + (q[1] - ez) * b.dirz * sg) / L;
            expect(Math.acos(Math.min(1, cos)) * 57.3, `route ${r.id} at bridge ${b.x.toFixed(0)},${b.z.toFixed(0)}`).toBeLessThan(4); joined++;
          }
        }
      }
    }
    expect(joined).toBeGreaterThan(4);
  });
});
