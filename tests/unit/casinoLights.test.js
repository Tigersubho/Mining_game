import { describe, expect, it } from 'vitest';
import { buildCasinoLights } from '../../src/engine/world/casinoLights.js';
import { PODIUM, BUILDING, FLOOR, local } from '../../src/engine/world/casinoLayout.js';

const added = [], pooled = [];
const ctx = { scene: { add: (o) => added.push(o) }, glow: { lamps: { add: (l) => pooled.push(l) } } };
const r = buildCasinoLights(ctx);

describe('casino lights', () => {
  it('builds a few merged meshes and registers <= 11 pooled lamps', () => {
    expect(added.length).toBeGreaterThan(0); expect(added.length).toBeLessThanOrEqual(6);
    expect(r.lampsUsed).toBe(pooled.length); expect(r.lampsUsed).toBeLessThanOrEqual(11);
    expect(pooled.filter((l) => l.onAt !== 0.05).length).toBeLessThanOrEqual(8);
  });
  it('stays under 15k triangles', () => { expect(r.tris).toBeGreaterThan(100); expect(r.tris).toBeLessThan(15000); });
  it('every piece sits inside the podium, interior pieces inside the building, y on the right floor', () => {
    for (const it of [...r.items, ...r.lamps]) {
      expect(it.x).toBeGreaterThanOrEqual(PODIUM.x0); expect(it.x).toBeLessThanOrEqual(PODIUM.x1);
      expect(it.z).toBeGreaterThanOrEqual(PODIUM.z0); expect(it.z).toBeLessThanOrEqual(PODIUM.z1);
      expect(it.y).toBeGreaterThan(FLOOR[it.level]); expect(it.y).toBeLessThan(FLOOR[it.level] + 7.4);
      if (it.g && /ceiling|club/.test(it.g)) { expect(it.z).toBeLessThanOrEqual(BUILDING.z1); expect(it.z).toBeGreaterThanOrEqual(BUILDING.z0); expect(Math.abs(it.x)).toBeLessThanOrEqual(BUILDING.x1); }
    }
    const p = pooled[0]; expect(Number.isFinite(local(p.x, p.z).x)).toBe(true);
  });
  it('update brightens shared intensities at night and dims by day', () => {
    r.update(10, false); const day = r.intensity('neon'); r.update(10, true); const night = r.intensity('neon');
    expect(night).toBeGreaterThan(day); r.update(10, false); expect(r.intensity('neon')).toBeCloseTo(day, 2);
  });
});
