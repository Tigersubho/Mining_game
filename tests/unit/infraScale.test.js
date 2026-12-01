import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { Batch } from '../../src/engine/world/batch.js';
import { LampPool } from '../../src/engine/world/lampPool.js';
import { lamp } from '../../src/engine/world/props.js';
import { makeViaduct } from '../../src/engine/world/structures.js';
import { PLATFORM } from '../../src/engine/world/railwayBuild.js';

describe('infrastructure scale (round 2)', () => {
  it('the street lamp head is 8 m up', () => {
    const g = new Batch(), pool = new LampPool(), recs = []; g.lamps = pool; const add = pool.add.bind(pool); pool.add = (o) => { recs.push(o); return add(o); };
    lamp(new Batch(), g, { addCircle() {} }, 0, 0, 0);
    expect(recs[0].y).toBeCloseTo(8 - 0.2, 5);
  });
  it('bridge parapet colliders reach 1.1 m above the deck', () => {
    const tops = [], col = { addDeck() {}, addBox: (...a) => tops.push(a[6]), addCircle() {} };
    makeViaduct(new Batch(), col, { x: 0, z: 0, dx: 1, dz: 0, L: 30, W: 10, hHigh: 5, hLow: 0, piers: [] });
    expect(tops.length).toBeGreaterThan(0);
    for (const t of tops.slice(0, 2)) expect(t - 5).toBeGreaterThanOrEqual(1.1 - 1e-9);
  });
  it('platform fits the 0.7 m player step', () => { expect(PLATFORM.height).toBe(0.65); expect(PLATFORM.height).toBeLessThanOrEqual(0.7); });
  it('traffic cone is 0.7 m tall', () => { expect(fs.readFileSync('src/engine/world/dynamics.js', 'utf8')).toMatch(/ConeGeometry\(0\.2, 0\.7, 8\)/); });
});
