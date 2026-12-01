import { describe, it, expect } from 'vitest';
import { heightAt, waterLevelAt, riverS } from '../../src/engine/world/terrain.js';
import { PADS } from '../../src/engine/config.js';
import { NETWORK } from '../../src/engine/world/layout.js';

// A farm pad (levelled ground) must never turn river/lake water into land: wet cells with the farm pads are wet without them.
const wet = (x, z) => waterLevelAt(x, z) - heightAt(x, z) > 0.05;
const riverWet = (x, z) => wet(x, z) && riverS(x, z) < 6;   // river / lake water (low-ground ponds are filled by the pad on purpose)
const farmPads = () => PADS.filter((p) => NETWORK.farms.some((f) => f.cx === p.x && f.cz + 14 === p.z));

describe('farm pads do not dam the water', () => {
  it('every river / lake cell that is water without the farm pads is still water with them (2 m grid, 220 m round each farm)', () => {
    const pads = farmPads(); expect(pads.length).toBe(NETWORK.farms.length); expect(pads.length).toBeGreaterThan(0);
    const lost = [];
    for (const f of NETWORK.farms) {
      const cells = [];
      for (let x = f.cx - 220; x <= f.cx + 220; x += 2) for (let z = f.cz - 200; z <= f.cz + 240; z += 2) cells.push([x, z, riverWet(x, z)]);
      const saved = pads.map((p) => PADS.indexOf(p)); const rm = pads.slice(); for (const p of rm) PADS.splice(PADS.indexOf(p), 1);
      const without = cells.map(([x, z]) => riverWet(x, z)); PADS.push(...rm);
      let n = 0, first = null; cells.forEach(([x, z, w], k) => { if (without[k] && !w) { n++; first ??= `${x},${z}`; } });
      if (n) lost.push(`farm ${Math.round(f.cx)},${Math.round(f.cz)}: ${n} cells (first ${first})`);
    }

    expect(lost).toEqual([]);
  });
  it('no farm field, track or yard is in river / lake water', () => {
    const bad = [];
    for (const f of NETWORK.farms) { let n = 0; for (let x = f.bounds.x0; x <= f.bounds.x1; x += 3) for (let z = f.bounds.z0; z <= f.bounds.z1 + 30; z += 3) if (riverWet(x, z)) n++; if (n) bad.push(`farm ${Math.round(f.cx)},${Math.round(f.cz)}: ${n} cells`); }
    expect(bad).toEqual([]);
  });
});
