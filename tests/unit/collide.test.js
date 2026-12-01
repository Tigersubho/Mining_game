import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { overlaps, box, planAvoid, mustYield, bodyOf } from '../../src/engine/agents/collide.js';
import { createFleet } from '../../src/engine/agents/vehicles.js';

describe('moving things never pass through each other', () => {
  it('oriented rectangles: overlap, touching apart, and rotated', () => {
    expect(overlaps(box(0, 0, 0, 4, 2), box(0, 3, 0, 4, 2))).toBe(true);
    expect(overlaps(box(0, 0, 0, 4, 2), box(0, 4.2, 0, 4, 2))).toBe(false);
    expect(overlaps(box(0, 0, 0, 4, 2), box(3, 0, 0, 4, 2))).toBe(false);          // side by side, 3 m apart, each 2 m wide
    expect(overlaps(box(0, 0, 0, 4, 2), box(1.5, 0, Math.PI / 2, 4, 2))).toBe(true);
    expect(overlaps(box(0, 0, 0, 4, 2), box(4, 4, Math.PI / 4, 4, 2))).toBe(false);
  });
  it('right of way: the player keeps it, a standing car is gone round, two moving ones: the lower number first', () => {
    const car = (o) => ({ mode: 'auto', speed: 5, ...o });
    expect(mustYield(car({}), car({ mode: 'driven' }), 5, 1)).toBe(true);
    expect(mustYield(car({ mode: 'driven' }), car({}), 1, 5)).toBe(false);
    expect(mustYield(car({}), car({ speed: 0, mode: 'parked' }), 5, 1)).toBe(false);
    expect(mustYield(car({}), car({}), 5, 1)).toBe(true); expect(mustYield(car({}), car({}), 1, 5)).toBe(false);
  });
  it('a car cannot be driven into another car, and a route-follower waits for one that has the way', () => {
    const col = { cast: () => null, castMovable: () => null, groundY: () => null, surfaceY: () => null };
    const fleet = createFleet({ scene: new THREE.Scene(), world: { physics: { col } }, propMat: new THREE.MeshBasicMaterial() });
    const a = fleet.vehicles.find((v) => v.spec && v.kind === 'taxi'), b = fleet.vehicles.find((v) => v.spec && v !== a && v.kind === 'car');
    a.mode = b.mode = 'parked'; a.x = 0; a.z = 0; a.h = 0; a.y = 0; a.speed = 0; b.x = 0; b.z = 7; b.h = Math.PI; b.y = 0; b.speed = 0;   // nose to nose, 7 m apart
    a.mode = 'driven'; let hit = false;
    for (let i = 0; i < 400; i++) { fleet.drive(a, { throttle: 1, steer: 0, boost: false, brake: false }, 1 / 60); if (overlaps(bodyOf(a), bodyOf(b))) hit = true; }
    expect(hit).toBe(false); expect(a.z).toBeLessThan(b.z - 2);
  });
});

describe('route-followers meet other vehicles', () => {
  it('a car coming up behind a car that stands in its lane goes round it, never through it, and carries on', () => {
    const col = { cast: () => null, castMovable: () => null, groundY: () => null, surfaceY: () => null };
    const fleet = createFleet({ scene: new THREE.Scene(), world: { physics: { col } }, propMat: new THREE.MeshBasicMaterial() });
    const a = fleet.vehicles.find((v) => v.spec && v.kind === 'taxi'), b = fleet.vehicles.find((v) => v.spec && v !== a && v.kind === 'car');
    for (const v of fleet.vehicles) if (v !== a && v !== b && v.spec) { v.mode = 'parked'; v.personal = true; v.x = 1e5; v.z = 1e5; }   // everyone else out of the way
    fleet.update(0.1);
    const f = a.follower; f.resume(f.s, 4); fleet.update(0.1);
    const ahead = f.path.sample(f.s + 14); b.mode = 'parked'; b.personal = true; b.x = ahead.x; b.z = ahead.z; b.h = ahead.h ?? a.h; b.y = a.y; b.speed = 0;
    let overlap = false, start = f.s;
    for (let i = 0; i < 60 * 40; i++) { fleet.update(1 / 60); if (overlaps(bodyOf(a), bodyOf(b))) overlap = true; }
    expect(overlap).toBe(false); expect(Math.abs(f.s - start) > 20 || f.state !== 'drive').toBe(true);
  });
});

describe('people about to bump', () => {
  const P = (id, x, z, h, moving = true) => ({ id, index: id, x, z, h, moving });
  it('head-on: the higher number stops, the lower goes round', () => {
    const a = P(1, 0, 0, 0), b = P(2, 0, 1.2, Math.PI), r = planAvoid([a, b]);
    expect(r.get(2).hold).toBe(true); expect(r.get(1).hold).toBe(false); expect(Math.abs(r.get(1).side)).toBe(1);
  });
  it('someone standing in the way (or the player) is walked round, not stopped for', () => {
    const r = planAvoid([P(1, 0, 0, 0), P(2, 0, 1.0, 0, false)]); expect(r.get(1).hold).toBe(false); expect(Math.abs(r.get(1).side)).toBe(1);
    const q = planAvoid([P(3, 0, 0, 0)], [{ x: 0, z: 1, moving: false }]); expect(Math.abs(q.get(3).side)).toBe(1);
  });
  it('a wall on one side sends the step to the other; walls on both: stop', () => {
    const a = P(1, 0, 0, 0), b = P(2, 0, 1.0, 0, false), right = planAvoid([a, b], [], (p, s) => s > 0), both = planAvoid([a, b], [], () => true);
    expect(right.get(1).side).toBe(-1); expect(both.get(1).hold).toBe(true);
  });
  it('walking apart or well clear of each other changes nothing', () => {
    const r = planAvoid([P(1, 0, 0, 0), P(2, 0, 5, Math.PI), P(3, 0, -1, Math.PI)]); for (const id of [1, 2, 3]) expect(r.get(id)).toEqual({ hold: false, side: 0 });
  });
});
