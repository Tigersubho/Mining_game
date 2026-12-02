import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildCasinoSlots } from '../../src/engine/world/casinoSlots.js';
import { SLOTS, PODIUM, at, FLOOR } from '../../src/engine/world/casinoLayout.js';

const boxes = [], added = [];
const ctx = { scene: { add: (o) => added.push(o) }, col: { addBox: (...a) => boxes.push(a) } };
const r = buildCasinoSlots(ctx);

describe('casino slots', () => {
  it('returns one machine per anchor, in world coordinates on the podium', () => {
    expect(r.machines.length).toBe(SLOTS.length);
    const c = [at(PODIUM.x0, PODIUM.z0), at(PODIUM.x1, PODIUM.z1)], x0 = Math.min(c[0].x, c[1].x), x1 = Math.max(c[0].x, c[1].x), z0 = Math.min(c[0].z, c[1].z), z1 = Math.max(c[0].z, c[1].z);
    for (const m of r.machines) {
      for (const p of [m, m.stool]) { expect(p.x).toBeGreaterThan(x0); expect(p.x).toBeLessThan(x1); expect(p.z).toBeGreaterThan(z0); expect(p.z).toBeLessThan(z1); }
      expect(m.y).toBe(FLOOR.ground);
    }
  });
  it('no two machines or stools sit within 0.6 m', () => {
    const ms = r.machines;
    for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) {
      expect(Math.hypot(ms[i].x - ms[j].x, ms[i].z - ms[j].z)).toBeGreaterThan(0.6);
      expect(Math.hypot(ms[i].stool.x - ms[j].stool.x, ms[i].stool.z - ms[j].stool.z)).toBeGreaterThan(0.6);
    }
  });
  it('costs a handful of draw calls, few colliders and few triangles per machine', () => {
    expect(added.length).toBeLessThanOrEqual(12);
    expect(added.every((o) => o instanceof THREE.InstancedMesh && o.count === SLOTS.length)).toBe(true);
    expect(boxes.length).toBeLessThanOrEqual(12);
    expect(added.reduce((a, o) => a + o.userData.tri, 0)).toBeLessThan(150);
  });
  it('update flickers without throwing', () => { r.update(0.1); r.update(0.1); });
});
