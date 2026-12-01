import { describe, it, expect } from 'vitest';
import { SENSORS, canMountOn, footprint } from '../../src/engine/survey/sensors.js';
import { getGeology } from '../../src/engine/survey/geology.js';
import { heightAt, waterLevelAt } from '../../src/engine/world/terrain.js';

describe('bathymetry sensors', () => {
  it('mount only on the UAV and the survey boat; nothing else rides the boat', () => {
    for (const id of ['sbes', 'mbes']) { expect(canMountOn(id, 'drone')).toBe(true); expect(canMountOn(id, 'boat')).toBe(true); for (const m of ['hand', 'rover', 'plane2', 'plane6']) expect(canMountOn(id, m), `${id} ${m}`).toBe(false); }
    for (const id of Object.keys(SENSORS).filter((q) => !SENSORS[q].water)) expect(canMountOn(id, 'boat'), id).toBe(false);
    expect(footprint('mbes', 'boat')).toBeGreaterThan(footprint('sbes', 'boat'));
  });
  it('reads the water depth (water surface minus bed), 0 on land', () => {
    const geo = getGeology(), out = {}; let wet = null;
    for (let x = -600; x < 600 && !wet; x += 20) for (let z = -600; z < 600 && !wet; z += 20) if (waterLevelAt(x, z) - heightAt(x, z) > 2) wet = [x, z];
    expect(wet).toBeTruthy();
    expect(geo.measure('mbes', wet[0], wet[1], 0.3, out)).toBeCloseTo(waterLevelAt(...wet) - heightAt(...wet), 6);
    expect(Number.isFinite(out.bs)).toBe(true);
    expect(geo.measure('sbes', 0, 0, 0.3)).toBeGreaterThanOrEqual(0);
  });
});
