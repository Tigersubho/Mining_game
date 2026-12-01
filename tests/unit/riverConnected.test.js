import { describe, it, expect } from 'vitest';
import { heightAt, waterLevelAt, branchPoint } from '../../src/engine/world/terrain.js';
import { WORLD_R, POOL_R } from '../../src/engine/config.js';
import { MAP2, riverStations } from '../../src/engine/world/map2Terrain.js';
import '../../src/engine/world/map2.js';
import { BRIDGES, bridgeDeckY } from '../../src/engine/world/layout.js';
import { EXPRESSWAY } from '../../src/engine/world/highways.js';

const MIN_WET = 0.5; // metres of water over the bed on the centre line
const gaps = (pts) => pts.filter(([x, z]) => waterLevelAt(x, z) - heightAt(x, z) < MIN_WET).map(([x, z]) => `${Math.round(x)},${Math.round(z)}`);

describe('rivers are continuous (no ground across the channel)', () => {
  for (let i = 0; i < 3; i++) {
    it(`Map 1 branch ${i}: wet on the centre line from the pool to the world edge`, () => {
      const pts = []; for (let a = POOL_R; a < WORLD_R - 40; a += 1) pts.push(branchPoint(i, a));
      expect(gaps(pts)).toEqual([]);
    });
  }
  it('branch 1 crosses the expressway on a bridge, >= 120 m from the tunnel portal, with the deck above the water', () => {
    const b = BRIDGES.find((q) => q.label === 'EXPRESSWAY RIVER BRIDGE'), T = EXPRESSWAY.tunnel;
    expect(b).toBeTruthy();
    expect(Math.hypot(b.x - T.ax, b.z - T.az)).toBeGreaterThanOrEqual(120);
    expect(bridgeDeckY(b.x, b.z)).toBeGreaterThan(waterLevelAt(b.x, b.z) + 3);
    expect(waterLevelAt(b.x, b.z) - heightAt(b.x, b.z)).toBeGreaterThan(2);   // the river bed, not the levelled road bed, is under the deck
  });
  it('Map 2 KOPILI: wet on the centre line from source to mouth (every 2 m)', () => {
    const st = riverStations(), pts = [];
    for (let k = 1; k < st.length; k++) { const a = st[k - 1], b = st[k], n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2); for (let j = 0; j < n; j++) pts.push([MAP2.cx + a.x + (b.x - a.x) * j / n, MAP2.cz + a.z + (b.z - a.z) * j / n]); }
    expect(gaps(pts)).toEqual([]);
  });
});
