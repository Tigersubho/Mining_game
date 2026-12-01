import { describe, it, expect } from 'vitest';
import { height2, MAP2, SEA, AIR, seaDist } from '../../src/engine/world/map2Terrain.js';

describe('Map 2 content: jungle hills, airbase, sea', () => {
  it('the airbase pad is dead flat at the road height', () => {
    for (const [dx, dz] of [[0, 0], [500, 100], [-600, -200], [700, 250]]) expect(Math.abs(height2(MAP2.cx + AIR.x + dx, MAP2.cz + AIR.z + dz) - MAP2.baseY)).toBeLessThan(0.6);
  });
  it('the far south is sea: the sea bed is below the water, the beach above it, the land is hilly', () => {
    let sea = 0, beachOk = 0;
    for (let lx = -2000; lx <= 2000; lx += 200) {
      const d = seaDist(lx, -2000); expect(d).toBeGreaterThan(300);
      if (height2(MAP2.cx + lx, MAP2.cz - 2000) < SEA.y - 20) sea++;
      let z = -800; while (seaDist(lx, z) < -150 && z > -2000) z -= 10; if (height2(MAP2.cx + lx, MAP2.cz + z) > SEA.y) beachOk++;
    }
    expect(sea).toBeGreaterThan(17); expect(beachOk).toBeGreaterThan(17);
    let lo = 1e9, hi = -1e9; for (let i = 0; i < 400; i++) { const h = height2(MAP2.cx - 1800 + (i % 20) * 180, MAP2.cz + 100 + Math.floor(i / 20) * 40); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    expect(hi - lo).toBeGreaterThan(60);
  });
  it('the sea is open ocean at the south edge: no mountain wall (an invisible boundary is used instead)', () => {
    expect(height2(MAP2.cx, MAP2.cz - MAP2.half + 5)).toBeLessThan(SEA.y - 20);
  });
});

describe('the oil rig is inside the playable map', () => {
  it('stands in water, well inside the rim, and the beach north of it is above the pier deck', async () => {
    const { outOfWorld } = await import('../../src/engine/world/terrain.js');
    const x = MAP2.cx + SEA.oil.x, z = MAP2.cz + SEA.oil.z;
    expect(outOfWorld(x, z, -300)).toBe(false);                          // at least 300 m inside the edge
    expect(height2(x, z)).toBeLessThan(SEA.y - 20);
    let shore = false; for (let zz = MAP2.cz - 500; zz > MAP2.cz + SEA.oil.z; zz -= 10) if (height2(x, zz) >= SEA.y && height2(x, zz - 10) < SEA.y) shore = true;
    expect(shore).toBe(true);                                                    // there is a beach between the land and the rig (a pier can start there)
  });
});
