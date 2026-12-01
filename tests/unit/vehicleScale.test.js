import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { SPECS } from '../../src/engine/agents/drive.js';

const src = (p) => readFileSync(new URL(`../../src/engine/${p}`, import.meta.url), 'utf8');
const glbLen = (key) => +new RegExp(`${key}: [{] url: [^}]*?length: ([0-9.]+)`).exec(src('agents/vehicleGlb.js'))[1];

describe('vehicle lengths (scale.md real-world yardsticks)', () => {
  it('SPECS lengths sit in the real ranges', () => {
    const r = { jeep: [3.8, 4.3], taxi: [4.5, 5.0], gmc: [5.7, 6.3], ptruck: [5.7, 6.3], pickup: [8, 11] };
    for (const [k, [a, b]] of Object.entries(r)) expect(SPECS[k].len, k).toBeGreaterThanOrEqual(a), expect(SPECS[k].len, k).toBeLessThanOrEqual(b);
  });
  it('the player pickup, the fleet GMC and the GLB agree', () => {
    expect(SPECS.ptruck.len).toBe(SPECS.gmc.len);
    expect(glbLen('ptruck')).toBe(SPECS.gmc.len);
    expect(glbLen('taxi')).toBe(SPECS.taxi.len);
    expect(/gmc_sierra_hd2500\.glb', \{ length: ([\d.]+)/.exec(src('agents/vehicles.js'))[1]).toBe(String(SPECS.gmc.len));
    expect(/truck1\.glb', \{ length: ([\d.]+)/.exec(src('agents/vehicles.js'))[1]).toBe(String(SPECS.pickup.len));
  });
  it('the JCB is fitted to 7.6 m (uniform scale: width ~2.0 m, not narrower than the 1.87 m jeep)', () => {
    const L = +/const LENGTH = ([\d.]+)/.exec(src('survey/jcbModel.js'))[1];
    expect(L).toBe(7.6);
    expect(L * 0.95 * (1.55 / 5.51)).toBeGreaterThanOrEqual(1.87 * 1.0);   // old 5.51 x 1.55 machine scaled by the new length
  });
});
