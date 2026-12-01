import { describe, it, expect } from 'vitest';
import { SENSORS, footprint } from '../../src/engine/survey/sensors.js';
import { getGeology } from '../../src/engine/survey/geology.js';
import { Channel } from '../../src/engine/survey/grid.js';
import { detect } from '../../src/engine/survey/analysis.js';
import { waterLevelAt, heightAt } from '../../src/engine/world/terrain.js';
import { mulberry32 } from '../../src/engine/noise.js';

const EPOCHS = [0, 1, 2, 5];
const water = (geo) => geo.features.filter((f) => f.layer === 'water' && f.kind === 'deposit');

describe('underwater deposits', () => {
  it('are flagged, carry water depth + burial, and every echosounder reaches below all of them', () => {
    const geo = getGeology(), reach = Math.min(SENSORS.sbes.depth, SENSORS.mbes.depth); let deep = 0;
    for (const e of EPOCHS) {
      geo.reshuffle(e);
      for (const f of water(geo)) {
        expect(f.underwater).toBe(true);
        expect(f.waterDepth).toBeCloseTo(waterLevelAt(f.x, f.z) - heightAt(f.x, f.z), 1);
        expect(f.depth).toBeGreaterThanOrEqual(0.1);
        expect(f.waterDepth + f.depth).toBeLessThan(reach);
        if (f.waterDepth >= 1) deep++;
      }
      expect(geo.deposits.filter((f) => f.layer === 'water').length).toBeGreaterThan(25);
    }
    expect(deep).toBeGreaterThan(EPOCHS.length * 15);
  });

  it('a bathymetry pass over them raises an anomaly (bed mound / hard backscatter)', () => {
    const geo = getGeology(), rng = mulberry32(5), gauss = () => Math.sqrt(-2 * Math.log(rng() || 1e-9)) * Math.cos(2 * Math.PI * rng());
    let tried = 0, found = 0; const out = {};
    for (const e of [0, 1]) {
      geo.reshuffle(e);
      for (const f of water(geo).filter((q) => q.waterDepth >= 1 && q.depth <= 1.2).slice(0, 8)) {
        const ch = { depth: new Channel('mbes', 'depth'), bs: new Channel('mbes', 'bs') }; tried++;
        for (let x = f.x - 50; x <= f.x + 50; x += 4) for (let z = f.z - 50; z <= f.z + 50; z += 2) {
          if (waterLevelAt(x, z) - heightAt(x, z) < 0.5) continue;
          const d = geo.measure('mbes', x, z, 0.3, out);
          ch.depth.splat(x, z, d + SENSORS.mbes.noise.depth * gauss(), footprint('mbes', 'boat'), 1); ch.bs.splat(x, z, out.bs + SENSORS.mbes.noise.bs * gauss(), footprint('mbes', 'boat'), 1);
        }
        const hits = [...detect(ch.depth, ch.depth.refreshStats(SENSORS.mbes.noise.depth)), ...detect(ch.bs, ch.bs.refreshStats(SENSORS.mbes.noise.bs))];
        if (hits.some((a) => Math.hypot(a.x - f.x, a.z - f.z) < 14)) found++; else console.log("MISS", f.type, f.R.toFixed(1), f.grade.toFixed(2), f.waterDepth, f.depth, hits.length);
      }
    }
    console.log('found', found, 'of', tried);
    expect(tried).toBeGreaterThan(5);
    expect(found / tried).toBeGreaterThan(0.7);
  });

  it('are protected by a surface-layer (boat) survey over open water', () => {
    const geo = getGeology(); geo.reshuffle(0);
    const f = water(geo).find((q) => q.waterDepth >= 1);
    expect(geo.protectNear(f.x, f.z, 'surface')).toBe(f);
  });
});
