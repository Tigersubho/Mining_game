import { describe, it, expect } from 'vitest';
import { SENSORS, SENSOR_IDS, canMountOn } from '../../src/engine/survey/sensors.js';
import { getGeology } from '../../src/engine/survey/geology.js';
import { candidates } from '../../src/engine/survey/findings.js';
import { canMount } from '../../src/engine/gameplay/aorvis/model.js';

describe('the gravimeter', () => {
  it('is an instrument that only rides the rover or a plane', () => {
    expect(SENSOR_IDS).toContain('grav');
    for (const m of ['rover', 'plane2', 'plane6']) expect(canMountOn('grav', m)).toBe(true);
    for (const m of ['hand', 'drone']) expect(canMountOn('grav', m)).toBe(false);
    expect(canMount('grav', 'hand')).toBe(false); expect(canMount('grav', 'plane6')).toBe(true);
    expect(canMountOn('mag', 'drone')).toBe(true); expect(canMountOn('res', 'plane2')).toBe(false);
  });
  it('reads a gravity high over heavy ore and a low over a void', () => {
    const g = getGeology(); g.layer = 'surface';
    const dep = g.features.find((f) => f.layer === 'surface' && f.kind === 'deposit' && f.type === 'magnetite') ?? g.features.find((f) => f.layer === 'surface' && f.kind === 'deposit' && (f.props.dens ?? 0) > 1);
    const vd = g.features.find((f) => f.layer === 'surface' && f.type === 'void');
    if (dep) { const on = g.measure('grav', dep.x, dep.z, 1), off = g.measure('grav', dep.x + 400, dep.z, 1); expect(on - off).toBeGreaterThan(0.3); }
    if (vd) { expect(g.measure('grav', vd.x, vd.z, 1)).toBeLessThan(g.measure('grav', vd.x + 400, vd.z, 1) + 1.5); }
    expect(SENSORS.grav.channels[0].unit).toBe('mGal');
  });
  it('findings: a gravity high on its own names heavy ore, never thorium; with mag it narrows to iron ore', () => {
    const n = (c) => c.map((q) => q.type);
    const a = n(candidates(['grav+'], [])); expect(a).toContain('iron'); expect(a).toContain('tungsten'); expect(a).not.toContain('graphite');
    const b = n(candidates(['grav+', 'mag'], [])); expect(b).toContain('magnetite'); expect(b).not.toContain('tungsten'); expect(b).not.toContain('thorium');
    expect(n(candidates(['grav-'], []))).toContain('void');
  });
});
