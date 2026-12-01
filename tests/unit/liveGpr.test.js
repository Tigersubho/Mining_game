import { describe, it, expect } from 'vitest';
import { Radargram, pointTrace } from '../../src/engine/survey/liveGpr';

const MAXD = 8, N = 128;
const argmax = (a) => a.reduce((b, v, i) => (v > a[b] ? i : b), 0);
const line = (x0, x1, dx) => { const t = []; for (let x = x0, s = 0; x <= x1; x += dx, s += dx) t.push({ x, z: 0, s }); return t; };

describe('live GPR radargram', () => {
  it('a point target gives a hyperbola: apex at the target depth, legs deepen symmetrically', () => {
    const f = pointTrace([{ x: 10, z: 0, d: 2, a: 1 }], MAXD, 0), out = new Float32Array(N);
    const dep = (x) => { f(x, 0, out); return (argmax(out) / N) * MAXD; };
    expect(Math.abs(dep(10) - 2)).toBeLessThan(MAXD / N);
    expect(dep(7)).toBeGreaterThan(dep(9)); expect(dep(9)).toBeGreaterThan(dep(10));
    expect(dep(6)).toBeCloseTo(dep(14), 1); expect(dep(6)).toBeCloseTo(Math.hypot(2, 4), 0);
  });
  it('attenuation lowers the echo of a deeper target', () => {
    const out = new Float32Array(N), peak = (d) => { pointTrace([{ x: 0, d, a: 1 }], MAXD, 0.5)(0, 0, out); return Math.max(...out); };
    expect(peak(4)).toBeLessThan(peak(1) * 0.3);
  });
  it('adds traces only when the carrier moves', () => {
    const rg = new Radargram(N, 50, MAXD), f = pointTrace([], MAXD), tr = line(0, 5, 0.5);
    expect(rg.feed(tr, f, 100)).toBe(tr.length);
    expect(rg.feed(tr, f)).toBe(0);   // same track: stationary
    tr.push({ x: 5.5, z: 0, s: 5.5 });
    expect(rg.feed(tr, f)).toBe(1); expect(rg.count).toBe(tr.length);
  });
});
