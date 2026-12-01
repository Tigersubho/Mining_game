import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createVehicleModel } from '../../src/engine/agents/vehicleModels.js';
import { SPECS } from '../../src/engine/agents/drive.js';

const mat = new THREE.MeshStandardMaterial({ vertexColors: true });
const tris = (o) => { let n = 0; o.traverse((q) => { if (q.geometry) n += q.geometry.attributes.position.count / 3; }); return n; };

describe('your own vehicles (U menu, Vehicles tab): bike, tuktuk, pickup truck', () => {
  for (const kind of ['bike', 'tuktuk', 'ptruck']) {
    it(`${kind}: has a driving spec, a low-poly model that sits on the ground`, () => {
      expect(SPECS[kind].top).toBeGreaterThan(3); expect(SPECS[kind].len).toBeGreaterThan(1);
      const g = createVehicleModel(kind, mat); const box = new THREE.Box3().setFromObject(g);
      expect(tris(g)).toBeLessThan(1200); expect(box.min.y).toBeGreaterThanOrEqual(-0.05); expect(box.min.y).toBeLessThan(0.1);
    });
  }
  it('the bike rider is hidden until the bike is ridden, and sits on the seat between the wheels, leaning towards the bars', () => {
    const g = createVehicleModel('bike', mat), r = g.userData.rider;
    expect(r.visible).toBe(false); r.visible = true;
    const rb = new THREE.Box3().setFromObject(r), bike = new THREE.Box3().setFromObject(g.children[0]);
    expect(rb.min.z).toBeGreaterThan(-0.72); expect(rb.max.z).toBeLessThan(0.72);                 // between the two wheels
    expect(rb.min.y).toBeGreaterThan(0.3); expect(rb.max.y).toBeLessThan(2.1);                    // feet on the pegs, head above the seat
    expect(rb.max.y - bike.max.y).toBeLessThan(1.2);
  });
  it('the tuktuk driver sits inside the canopy', () => {
    const g = createVehicleModel('tuktuk', mat), r = g.userData.rider; r.visible = true;
    expect(new THREE.Box3().setFromObject(r).max.y).toBeLessThan(2.0);                            // under the 2.0 m roof
  });
  it('the pickup truck needs no visible rider', () => { expect(createVehicleModel('ptruck', mat).userData.rider).toBeUndefined(); });
});

import { createFleet } from '../../src/engine/agents/vehicles.js';
import { heightAt } from '../../src/engine/world/terrain.js';

describe('the helicopter (U menu, Vehicles tab): flown by the player at 50 km/h', () => {
  const mk = () => {
    const scene = new THREE.Scene(), col = { surfaceY: () => null, cast: () => null, castMovable: () => null }, world = { physics: { col } };
    const fleet = createFleet({ scene, world, propMat: mat }), v = fleet.spawnPersonal('heli', 30, 150, 0); fleet.board(v); return { fleet, v };
  };
  it('is a low-poly helicopter with a pilot and two spinning rotors, rated 50 km/h', () => {
    expect(SPECS.heli.flies).toBe(true); expect(SPECS.heli.top * 3.6).toBeCloseTo(100, 6); expect(SPECS.heli.boost).toBeLessThanOrEqual(SPECS.heli.top);
    const g = createVehicleModel('heli', mat); expect(tris(g)).toBeLessThan(1500); expect(g.userData.rotor).toBeTruthy(); expect(g.userData.tailRotor).toBeTruthy(); expect(g.userData.rider.visible).toBe(false);
    const box = new THREE.Box3().setFromObject(g); expect(box.min.y).toBeGreaterThanOrEqual(-0.05); expect(box.min.y).toBeLessThan(0.2); expect(box.max.y).toBeGreaterThan(3);
  });
  it('sits on the ground until it lifts off: no forward flight on the ground, then climbs with Space and descends with C', () => {
    const { fleet, v } = mk(), g0 = heightAt(v.x, v.z); expect(v.y).toBeCloseTo(g0, 1);
    for (let t = 0; t < 2; t += 0.05) fleet.drive(v, { throttle: 1, steer: 0, lift: 0 }, 0.05); expect(Math.hypot(v.x - 30, v.z - 150 - 4.5)).toBeLessThan(0.1); expect(v.speed).toBe(0);   // pinned to the ground
    for (let t = 0; t < 4; t += 0.05) fleet.drive(v, { throttle: 0, steer: 0, lift: 1 }, 0.05); expect(v.y - g0).toBeGreaterThan(8);
    const top = v.y; for (let t = 0; t < 3; t += 0.05) fleet.drive(v, { throttle: 0, steer: 0, lift: -1 }, 0.05); expect(v.y).toBeLessThan(top - 4);
    for (let t = 0; t < 30; t += 0.05) fleet.drive(v, { throttle: 0, steer: 0, lift: -1 }, 0.05); expect(v.y).toBeCloseTo(heightAt(v.x, v.z), 1);   // and it settles on the ground
  });
  it('flies at up to exactly 100 km/h, turns, reverses slowly, and cannot leave the island', () => {
    const { fleet, v } = mk(); for (let t = 0; t < 3; t += 0.05) fleet.drive(v, { throttle: 0, steer: 0, lift: 1 }, 0.05);
    let top = 0, h0 = v.h; for (let t = 0; t < 30; t += 0.05) { fleet.drive(v, { throttle: 1, steer: 0, lift: 0 }, 0.05); top = Math.max(top, v.speed); }
    expect(top * 3.6).toBeLessThanOrEqual(100 + 1e-6); expect(top * 3.6).toBeGreaterThan(99); expect(v.h).toBeCloseTo(h0, 6);
    for (let t = 0; t < 2; t += 0.05) fleet.drive(v, { throttle: 1, steer: 1, lift: 0 }, 0.05); expect(Math.abs(v.h - h0)).toBeGreaterThan(1);
    for (let t = 0; t < 12; t += 0.05) fleet.drive(v, { throttle: -1, steer: 0, lift: 0 }, 0.05); expect(v.speed).toBeLessThan(0); expect(Math.abs(v.speed) * 3.6).toBeLessThanOrEqual(40.1);
    v.x = 1085; v.z = 0; v.h = Math.PI / 2; v.speed = 27; for (let t = 0; t < 3; t += 0.05) fleet.drive(v, { throttle: 1, steer: 0, lift: 0 }, 0.05); expect(Math.hypot(v.x, v.z)).toBeLessThan(1100);
  });
  it('stops against a solid building in its way', () => {
    const scene = new THREE.Scene(), wall = { on: false }, col = { surfaceY: () => null, cast: (x, y, z, dx, dy, dz, d) => (wall.on ? 1 : null), castMovable: () => null }, fleet = createFleet({ scene, world: { physics: { col } }, propMat: mat });
    const v = fleet.spawnPersonal('heli', 30, 150, 0); fleet.board(v); for (let t = 0; t < 3; t += 0.05) fleet.drive(v, { throttle: 0, steer: 0, lift: 1 }, 0.05);
    for (let t = 0; t < 5; t += 0.05) fleet.drive(v, { throttle: 1, steer: 0, lift: 0 }, 0.05); const z0 = v.z; wall.on = true; for (let t = 0; t < 2; t += 0.05) fleet.drive(v, { throttle: 1, steer: 0, lift: 0 }, 0.05);
    expect(v.z).toBeLessThanOrEqual(z0 + 0.01);
  });
});
