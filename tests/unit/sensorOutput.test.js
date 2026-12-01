import { describe, it, expect } from 'vitest';
import { contourPlan, spectrum, PEAKS, firstBreak } from '../../src/engine/survey/sensorOutput.js';

describe('sensor output helpers', () => {
  it('LiDAR contours: 0.5 m interval, bold index every 2.5 m, steps up for very tall relief', () => {
    const p = contourPlan(10.2, 14.1);
    expect(p.interval).toBe(0.5); expect(p.every).toBe(2.5);
    expect(p.levels[0].v).toBe(10.5); expect(p.levels.at(-1).v).toBe(14);
    expect(p.levels.filter((l) => l.index).map((l) => l.v)).toEqual([12.5]);
    expect(contourPlan(0, 100).interval).toBe(1);
  });
  it('gamma spectrum has its peaks at K-40 1.46, Bi-214 1.76 and Tl-208 2.61 MeV', () => {
    const n = 300, at = (sp, e) => sp[Math.floor((e / 3) * n)];
    const k = spectrum(4, 0.1, 0.3, n), u = spectrum(0.1, 8, 0.3, n), th = spectrum(0.1, 0.1, 30, n);
    expect(at(k, PEAKS.K)).toBeGreaterThan(at(k, 1.3) * 1.3);
    expect(at(u, PEAKS.U)).toBeGreaterThan(at(u, 1.6) * 1.3);
    expect(at(th, PEAKS.Th)).toBeGreaterThan(at(th, 2.4) * 1.3);
  });
  it('refraction first breaks follow the soil velocity near the source and the bedrock velocity far out', () => {
    expect(firstBreak(2, 500, 3000, 3)).toBeCloseTo(2 / 500, 6);
    expect(firstBreak(60, 500, 3000, 3)).toBeLessThan(60 / 500);
  });
});
