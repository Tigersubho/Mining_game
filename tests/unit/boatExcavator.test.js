import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { BoatExcavator, BOAT_DOCK, HEAD, SPEED, swell, standPoint, sailRoute, floats } from '../../src/engine/survey/boatExcavator.js';
import { heightAt, waterLevelAt } from '../../src/engine/world/terrain.js';
import { bridgeDeckY } from '../../src/engine/world/layout.js';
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

// ---- physics + drilling arm + bridge headroom
const DT = 1 / 30, boatTop = (b) => { b.state = 'going'; b.mastK = 0; b.pose(); b.mesh.rotation.set(0, 0, 0); b.mesh.position.set(0, 0, 0); b.mesh.updateMatrixWorld(true); let top = 0; b.mesh.traverseVisible((o) => { if (!o.isMesh) return; o.geometry.computeBoundingBox(); top = Math.max(top, o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld).max.y); }); return top; };
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
/** one full job to the lake centre, sampled every physics step */
function run() {
  const boat = new BoatExcavator(new THREE.Scene(), { burst() {} }), site = { x: LAKE.x, z: LAKE.z, depth: 2 }, u = boat.mesh.userData, S = { boat, site, max: { v: 0, a: 0, roll: 0, pitch: 0, step: 0, heave: 0 }, sailMax: { roll: 0, pitch: 0 }, sail: [], listed: [], dig: [], drilled: null, armSail: true, mastSail: true, bits: new Set() };
  boat.call(site); let pv = 0, px = boat.x, pz = boat.z, tg = 0;
  for (let n = 0; n < 40000 && boat.busy; n++) {
    const ev = boat.update(DT), v = Math.hypot(boat.u, boat.v), M = S.max;
    if (!ev) M.step = Math.max(M.step, Math.hypot(boat.x - px, boat.z - pz)); px = boat.x; pz = boat.z;
    M.v = Math.max(M.v, v); if (ev === 'gone') S.arrive = pv; else M.a = Math.max(M.a, Math.abs(v - pv) / DT); pv = v; M.roll = Math.max(M.roll, Math.abs(boat.q)); M.pitch = Math.max(M.pitch, Math.abs(boat.p)); M.heave = Math.max(M.heave, Math.abs(boat.y - waterLevelAt(boat.x, boat.z)));
    S.bits.add(boat.state);
    if (boat.state === 'going' || boat.state === 'returning') { tg += DT; S.sailMax.roll = Math.max(S.sailMax.roll, Math.abs(boat.q)); S.sailMax.pitch = Math.max(S.sailMax.pitch, Math.abs(boat.p)); if (tg > 4) { S.armSail &&= u.boom.rotation.x === 0 && Math.abs(Math.abs(u.stick.rotation.x) - Math.PI) < 1e-6 && boat.L === 0; S.mastSail &&= Math.abs(u.mast.rotation.x - Math.PI / 2) < 0.02; } S.sail.push(boat.q); } else tg = 0;
    if (boat.state === 'digging') {
      if (boat.t > 7 && boat.t < boat.dur - 8.5) S.listed.push(boat.q);
      if (!S.drilled && boat.t >= boat.dur - 6.1) { boat.mesh.updateMatrixWorld(true); S.drilled = { headY: u.drillHead.getWorldPosition(new THREE.Vector3()).y - HEAD, bed: heightAt(site.x, site.z), L: boat.L, surf: waterLevelAt(site.x, site.z) }; }
    }
  }
  return S;
}
describe('dredge boat physics', () => {
  const S = run();
  it('floats at its waterline, heaves/pitches/rolls within limits and never teleports', () => {
    expect([...S.bits]).toEqual(expect.arrayContaining(['going', 'digging', 'returning'])); expect(S.boat.state).toBe('docked');
    expect(S.max.roll).toBeLessThan(0.35); expect(S.max.pitch).toBeLessThan(0.35); expect(S.max.roll).toBeGreaterThan(0.001); expect(S.max.heave).toBeLessThan(0.25);
    expect(S.max.v).toBeLessThanOrEqual(SPEED * 1.02); expect(S.max.a).toBeLessThan(3); expect(S.arrive).toBeLessThan(1.5); expect(S.max.step).toBeLessThan((SPEED * 1.02) * DT * 1.5);
    const b = S.boat, w = swell(b.x, b.z, b.T); expect(b.y - 0.55).toBeLessThan(w); expect(b.y + 0.55).toBeGreaterThan(w);       // keel under the surface, deck over it
  });
  it('lists toward the arm and trims bow-down while it works, and recovers when stowed', () => {
    expect(S.listed.length).toBeGreaterThan(50); expect(mean(S.listed)).toBeLessThan(-0.03);                                          // starboard side down by a few degrees
    expect(Math.abs(mean(S.sail))).toBeLessThan(0.03);
    S.boat.update(5); expect(Math.abs(S.boat.q)).toBeLessThan(0.05);
  });
  it('keeps the arm folded and the mast down while sailing', () => { expect(S.armSail).toBe(true); expect(S.mastSail).toBe(true); });
  it('lowers the drill string to the bed and burrows site.depth into it', () => {
    const d = S.drilled; expect(d).not.toBeNull(); expect(d.L).toBeGreaterThan(d.surf - d.bed);                                    // longer than the water is deep
    expect(Math.abs(d.headY - (d.bed - S.site.depth))).toBeLessThan(0.6);
  });
});

describe('dredge boat bridge headroom', () => {
  // soffit = deck surface - 0.6 slab (roads.js) - 0.08 (bridgeDeckY lift); routes sampled to water over the whole map
  const clear = new Map();
  for (let x = -1000; x <= 1000; x += 100) for (let z = -1000; z <= 1000; z += 100) {
    if (!floats(x, z)) continue; const r = sailRoute([BOAT_DOCK.x, BOAT_DOCK.z], [x, z]); if (!r) continue;
    for (let i = 1; i < r.length; i++) {
      const L = Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]), nx = (r[i][1] - r[i - 1][1]) / L, nz = -(r[i][0] - r[i - 1][0]) / L;
      for (let s = 0; s <= L; s += 2) for (const o of [-2, 0, 2]) {
        const px = r[i - 1][0] + ((r[i][0] - r[i - 1][0]) * s) / L, pz = r[i - 1][1] + ((r[i][1] - r[i - 1][1]) * s) / L, deck = bridgeDeckY(px + nx * o, pz + nz * o); if (deck == null) continue;
        const k = `${Math.round(px / 20) * 20},${Math.round(pz / 20) * 20}`, c = deck - 0.68 - waterLevelAt(px, pz); clear.set(k, Math.min(clear.get(k) ?? 99, c));
      }
    }
  }
  const S = run(), top = boatTop(S.boat) + 1.75 * Math.sin(S.sailMax.roll) + 3 * Math.sin(S.sailMax.pitch) + 0.15;                       // worst heel + heave at the highest point
  const low = [...clear].filter(([, c]) => c < top + 0.5);
  it('is low enough for every bridge on its routes with 0.5 m to spare, except the 3 hub bridges (their slabs are only ~1.6 m over the water)', () => {
    expect(clear.size).toBeGreaterThan(5); expect(top).toBeLessThan(2.7);
    for (const [k, c] of low) { const [x, z] = k.split(',').map(Number); expect(Math.min(Math.hypot(x, z - 36), Math.hypot(x + 31, z + 18), Math.hypot(x - 31, z + 18)), `bridge at ${k} clearance ${c.toFixed(2)} m vs boat ${top.toFixed(2)} m`).toBeLessThan(25); }
    expect(Math.min(...clear.values())).toBeGreaterThan(1.3);                                                                          // and none is lower than the hub ones
  });
  it('the check fails for a boat that is too tall', () => { expect([...clear].filter(([, c]) => c < top + 2 + 0.5).length).toBeGreaterThan(low.length); });
});
