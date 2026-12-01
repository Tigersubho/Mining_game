import { describe, it, expect } from 'vitest';
import { candidates, fuse, keyOf } from '../../src/engine/survey/findings.js';

const names = (c) => c.map((q) => q.type);
describe('findings: what ground explains a set of instrument responses', () => {
  it('mag alone is a class (several bodies), never one named mineral', () => { const c = candidates(['mag'], []); expect(c.length).toBeGreaterThan(3); expect(names(c)).toContain('magnetite'); });
  it('thorium can never come from a magnetic response', () => { expect(names(candidates(['mag'], []))).not.toContain('thorium'); expect(names(candidates(['mag', 'Th'], []))).not.toContain('thorium'); });
  it('Th gamma points at thorium / ree / bauxite class, not at magnetite', () => { const n = names(candidates(['Th'], [])); expect(n).toContain('thorium'); expect(n).not.toContain('magnetite'); });
  it('mag + emi + ip narrows to sulphide ores', () => { const n = names(candidates(['mag', 'emi', 'ip'], [])); expect(n).toContain('nickel'); expect(n).not.toContain('iron'); expect(n.length).toBeLessThan(7); expect(n).toContain('copper'); });
  it('a surveyed blank rules out a loud body', () => { expect(names(candidates(['mag'], ['emi']))).not.toContain('nickel'); expect(names(candidates(['mag'], []))).toContain('nickel'); });
  it('fuse joins overlapping anomalies of different instruments and keeps ids', () => {
    const a = (id, sensor, ch, x, z, extra = {}) => ({ id, layer: 'surface', sensor, ch, sign: 1, x, z, zscore: 10, elong: 1.5, depth: 2, intensity: 60, status: 'active', ...extra });
    const list = [a(1, 'mag', 'tmi', 100, 100), a(2, 'emi', 'ec', 108, 104), a(3, 'ip', 'chg', 300, 300)];
    const f = fuse(list, () => false, [], (() => { let n = 0; return () => ++n; })());
    expect(f.length).toBe(2); const j = f.find((q) => q.sensors.length === 2); expect(j.level).toBe('dual'); expect(j.sensors.sort()).toEqual(['emi', 'mag']);
    const f2 = fuse(list, () => false, f); expect(f2.map((q) => q.id).sort()).toEqual(f.map((q) => q.id).sort());
    expect(keyOf({ sensor: 'gamma', ch: 'U', sign: 1 })).toBe('U');
  });
});
