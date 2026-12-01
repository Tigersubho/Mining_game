import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { BoatExcavator, BOAT_DOCK, standPoint, sailRoute, floats } from '../../src/engine/survey/boatExcavator.js';
import { LAKE } from '../../src/engine/config.js';
import { CREW } from '../../src/engine/gameplay/ats/crew.js';
import { isWater } from '../../src/engine/gameplay/ats/model.js';

describe('dredge boat', () => {
  it('is moored in water beside the quay, the captain waits on the planks next to it, and he is a crew member', () => {
    expect(floats(BOAT_DOCK.x, BOAT_DOCK.z)).toBe(true);
    expect(Math.hypot(BOAT_DOCK.driver.x - BOAT_DOCK.x, BOAT_DOCK.driver.z - BOAT_DOCK.z)).toBeLessThan(5);
    expect(Math.hypot(BOAT_DOCK.x, BOAT_DOCK.z)).toBeLessThan(40);                                    // next to the spawn plaza
    expect(CREW.filter((c) => c.role === 'captain')).toHaveLength(1);
  });
  it('routes only over water (synthetic pond with a land bar)', () => {
    const wet = (x, z) => !(Math.abs(x - 50) < 5 && z > -30);                                        // a bar of land with a gap at z < -30
    const r = sailRoute([0, 0], [100, 0], wet); expect(r).not.toBeNull();
    for (let i = 1; i < r.length; i++) for (let k = 0; k <= 10; k++) expect(wet(r[i - 1][0] + ((r[i][0] - r[i - 1][0]) * k) / 10, r[i - 1][1] + ((r[i][1] - r[i - 1][1]) * k) / 10)).toBe(true);
    expect(sailRoute([0, 0], [100, 0], (x) => x < 20)).toBeNull();                                   // walled in
    expect(standPoint({ x: 0, z: 0 }, () => false)).toBeNull();
  });
  it('sails out, digs, reports dug, sails home and reports gone; refuses an unreachable site', () => {
    const boat = new BoatExcavator(new THREE.Scene(), { burst() {} }), ev = [];
    expect(boat.busy).toBe(false); expect(boat.call({ x: 20000, z: 0, depth: 3 })).toBeNull(); expect(boat.state).toBe('docked');
    const site = { x: LAKE.x, z: LAKE.z, depth: 2 }, eta = boat.call(site); expect(eta).toBeGreaterThan(0); expect(boat.busy).toBe(true);
    let sawDig = false;
    for (let t = 0; t < 600 && boat.busy; t += 0.1) { const e = boat.update(0.1); if (e) ev.push(e); if (boat.state === 'digging') { sawDig = true; expect(floats(boat.x, boat.z)).toBe(true); } }
    expect(sawDig).toBe(true); expect(ev).toEqual(['dug', 'gone']); expect(boat.state).toBe('docked'); expect(Math.hypot(boat.x - BOAT_DOCK.x, boat.z - BOAT_DOCK.z)).toBeLessThan(0.1);
  });
  it('splits work orders by layer', () => { expect(isWater({ layer: 'water' })).toBe(true); expect(isWater({ snap: { underwater: true } })).toBe(true); expect(isWater({ layer: 'surface' })).toBe(false); expect(isWater({})).toBe(false); });
});
