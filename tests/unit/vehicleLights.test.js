import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { VL, headLevel, blinkPhase, strobeAt, beaconAt, policeAt, newLightState, stepLights, lightGeometry, lightKinds, createVehicleLights, ROAD_LAYOUT, ROAD_LAYOUT_GLB } from '../../src/engine/agents/vehicleLights.js';
import { LampPool } from '../../src/engine/world/lampPool.js';
import { ROSTER } from '../../src/engine/agents/trafficMap2.js';
import { CAR_MODELS } from '../../src/engine/agents/vehicleGlb.js';
import { buildFleet } from '../../src/engine/agents/fleet.js';

const fakeV = (kind, o = {}) => ({ kind, x: 0, y: 0, z: 0, h: 0, mode: 'auto', mesh: new THREE.Group(), spec: { len: 4.6 }, ...o });
const run = (st, i, secs, dt = 0.05) => { for (let t = 0; t < secs; t += dt) stepLights(st, i, dt); return st; };

describe('night level of the headlights', () => {
  it('off by day, coming on at evening, full at night', () => {
    expect(headLevel(0)).toBe(0); expect(headLevel(0.05)).toBe(0); expect(headLevel(0.1)).toBeGreaterThan(0.05); expect(headLevel(0.1)).toBeLessThan(0.3);
    expect(headLevel(0.18)).toBeGreaterThan(0.4); expect(headLevel(0.3)).toBe(1); expect(headLevel(1)).toBe(1);
  });
  it('blink patterns are periodic and bounded', () => {
    expect(blinkPhase(0)).toBe(true); expect(blinkPhase(0.5 / VL.blinkHz + 0.01)).toBe(false);
    for (let t = 0; t < 5; t += 0.013) { expect([0, 1]).toContain(strobeAt(t)); expect(beaconAt(t)).toBeGreaterThanOrEqual(0); expect(beaconAt(t)).toBeLessThanOrEqual(1); const [a, b] = policeAt(t); expect(a * b).toBe(0); }
    let n = 0; for (let t = 0; t < 1.2; t += 0.01) n += strobeAt(t); expect(n).toBeGreaterThan(8);
  });
});

describe('brake lights and indicators (pure)', () => {
  it('a car that slows down shows its brake light, a cruising one does not', () => {
    const st = newLightState(); run(st, { ds: 0.3, dh: 0 }, 2); expect(st.brake).toBeLessThan(0.05);
    let sp = 6; for (let k = 0; k < 20; k++) { sp = Math.max(0, sp - 0.5); stepLights(st, { ds: sp * 0.05, dh: 0 }, 0.05); }
    expect(st.brake).toBeGreaterThan(0.8);
    run(st, { ds: 0.3, dh: 0 }, 2); expect(st.brake).toBeLessThan(0.1);
  });
  it('the player brakes with the key, not by coasting; parked cars never show brake lights', () => {
    const st = newLightState(); run(st, { ds: 0.2, dh: 0, driven: true, brake: false, throttle: 0 }, 1); expect(st.brake).toBeLessThan(0.05);
    run(st, { ds: 0.2, dh: 0, driven: true, brake: true, throttle: 0 }, 1); expect(st.brake).toBeGreaterThan(0.9);
    const p = newLightState(); run(p, { ds: 0, dh: 0, parked: true }, 1); expect(p.brake).toBe(0);
  });
  it('a sustained right turn (heading decreasing) blinks the right side, a left turn the left, straight driving neither', () => {
    const r = newLightState(); run(r, { ds: 0.3, dh: -0.02 }, 1.5); expect(r.tR).toBeGreaterThan(0); expect(r.tL).toBe(0);
    const l = newLightState(); run(l, { ds: 0.3, dh: 0.02 }, 1.5); expect(l.tL).toBeGreaterThan(0); expect(l.tR).toBe(0);
    const s = newLightState(); run(s, { ds: 0.3, dh: 0.001 }, 3); expect(s.tL + s.tR).toBe(0);
    run(r, { ds: 0.3, dh: 0 }, 3); expect(r.tR).toBe(0);
  });
  it('a teleport (huge step) does not light anything', () => { const st = newLightState(); run(st, { ds: 0.3, dh: 0 }, 1); stepLights(st, { ds: 900, dh: 3 }, 0.05); expect(st.tL + st.tR).toBe(0); expect(st.brake).toBeLessThan(0.5); });
});

describe('geometry: every vehicle kind has lights, one shared geometry per kind', () => {
  const fleetKinds = [...new Set(buildFleet().map((d) => d.kind))], m2 = [...new Set(ROSTER.map((r) => r.kind))];
  it('covers the Map 1 fleet, the Map 2 roster, the aircraft and the boat', () => {
    for (const k of [...fleetKinds, ...m2, 'heli', 'plane2', 'plane6', 'cargoheli', 'bike', 'tuktuk', 'ptruck', 'rover', 'drone']) expect(lightGeometry(k), k).toBeTruthy();
    expect(lightKinds()).toEqual(expect.arrayContaining(['bus', 'taxi', 'police', 'boat', 'tractor']));
  });
  it('is cached, valid, and every index is inside the vertex list', () => {
    for (const k of lightKinds()) {
      const g = lightGeometry(k); expect(lightGeometry(k)).toBe(g);
      const n = g.attributes.position.count;
      for (const a of ['aK', 'aCol', 'aC', 'aS']) expect(g.attributes[a].count).toBe(n);
      expect(Math.max(...g.index.array)).toBeLessThan(n); expect(g.index.count % 3).toBe(0);
      for (const kk of g.attributes.aK.array) { expect(kk).toBeGreaterThanOrEqual(0); expect(kk).toBeLessThanOrEqual(6); }
      expect(n).toBeLessThan(700);
    }
    for (const k of Object.keys(ROAD_LAYOUT_GLB)) expect(lightGeometry(k, true)).not.toBe(lightGeometry(k, false));
  });
  it('has the right parts per kind', () => {
    const kinds = (k, glb) => new Set(lightGeometry(k, glb).attributes.aK.array);
    for (const k of [0, 1, 2, 3]) expect(kinds('car').has(k)).toBe(true);
    expect(kinds('taxi').has(4)).toBe(true); expect(kinds('police').has(5) && kinds('police').has(6)).toBe(true); expect(kinds('bus').has(4)).toBe(true);
    for (const a of ['heli', 'plane2', 'plane6', 'cargoheli']) for (const k of [0, 2, 3, 4, 5, 6]) expect(kinds(a).has(k), `${a} ${k}`).toBe(true);
  });
});

describe('the light system on vehicles', () => {
  const mk = (extra = {}) => { const pool = new LampPool(); const L = createVehicleLights({ pool: () => pool, observer: () => ({ x: 0, z: 0 }), ...extra }); return { L, pool }; };
  const lev = (v) => v.vl.mat.uniforms.uLev.value;
  it('is all off by day: hidden mesh, zero levels, no pool light', () => {
    const { L, pool } = mk(), v = fakeV('car'); L.attach(v); L.setNight(0); L.frame(0.05); L.tick(v, 0.05);
    expect(v.vl.mesh.visible).toBe(false); expect(lev(v).x + lev(v).y).toBe(0); pool.update(0.05, { x: 0, y: 1, z: 0 }, 0); expect(pool.lights.every((l) => !l.visible)).toBe(true);
  });
  it('at night the headlights, tail lights and a moving pooled light ahead are on', () => {
    const { L, pool } = mk(), v = fakeV('car', { h: Math.PI / 2 }); L.attach(v); expect(v.mesh.children).toContain(v.vl.mesh);
    L.setNight(1); for (let i = 0; i < 40; i++) { L.frame(0.05); v.x += 0.3; L.tick(v, 0.05); }
    expect(v.vl.mesh.visible).toBe(true); expect(lev(v).x).toBeCloseTo(1, 1); expect(lev(v).y).toBeGreaterThan(0.25);
    for (let i = 0; i < 40; i++) pool.update(0.05, { x: v.x, y: 1.6, z: 0 }, 1);
    const lamp = v.vl.lamp, on = pool.lights.filter((l) => l.visible && l.intensity > 1);
    expect(lamp.moving).toBe(true); expect(lamp.x).toBeGreaterThan(v.x + 3); expect(on.length).toBe(1);
    expect(on[0].position.x).toBeCloseTo(lamp.x, 1); expect(lamp.y).toBeLessThan(2);
  });
  it('the tail light brightens when the car brakes and the indicator blinks in a turn', () => {
    const { L } = mk(), v = fakeV('car'); L.attach(v); L.setNight(1);
    const drive = (n, dz, dh) => { for (let i = 0; i < n; i++) { L.frame(0.05); v.z += dz; v.h += dh; L.tick(v, 0.05); } };
    drive(40, 0.3, 0); const cruise = lev(v).y; drive(14, 0.0, 0); expect(lev(v).y).toBeGreaterThan(cruise + 0.3);
    drive(40, 0.3, -0.02); let on = 0, off = 0; for (let i = 0; i < 30; i++) { drive(1, 0.3, -0.02); if (lev(v).z > 0.5) on++; else off++; expect(lev(v).w).toBe(0); }
    expect(on).toBeGreaterThan(3); expect(off).toBeGreaterThan(3);
  });
  it('far vehicles are hidden and give no pool light; the player vehicle has the strongest claim', () => {
    const { L } = mk(), a = fakeV('car', { x: 900 }), b = fakeV('car', { mode: 'driven', personal: true, x: 5 });
    L.attach(a); L.attach(b); L.setNight(1); for (let i = 0; i < 10; i++) { L.frame(0.05); L.tick(a, 0.05); L.tick(b, 0.05); }
    expect(a.vl.mesh.visible).toBe(false); expect(a.vl.lamp.onAt).toBe(9); expect(b.vl.mesh.visible).toBe(true); expect(b.vl.lamp.prio).toBeLessThan(1); expect(b.vl.lamp.intensity).toBeGreaterThan(VL.poolI);
  });
  it('a parked car has its lights off; setNight(0) hides a lit car at once', () => {
    const { L } = mk(), v = fakeV('car', { mode: 'parked' }); L.attach(v); L.setNight(1); for (let i = 0; i < 80; i++) { L.frame(0.05); L.tick(v, 0.05); }
    expect(v.vl.mesh.visible).toBe(false);
    v.mode = 'auto'; for (let i = 0; i < 80; i++) { L.frame(0.05); L.tick(v, 0.05); } expect(v.vl.mesh.visible).toBe(true);
    L.setNight(0); expect(v.vl.mesh.visible).toBe(false);
  });
  it('police flash red and blue at night; a taxi has a lit sign', () => {
    const { L } = mk(), p = fakeV('police'); L.attach(p); L.setNight(1); let ra = 0, rb = 0;
    for (let i = 0; i < 80; i++) { L.frame(0.05); L.tick(p, 0.05); const X = p.vl.mat.uniforms.uX.value; ra += X.x > 0.5 ? 1 : 0; rb += X.y > 0.5 ? 1 : 0; }
    expect(ra).toBeGreaterThan(3); expect(rb).toBeGreaterThan(3);
    const t = fakeV('taxi'); L.attach(t); for (let i = 0; i < 80; i++) { L.frame(0.05); L.tick(t, 0.05); } expect(t.vl.mat.uniforms.uInt.value).toBeGreaterThan(0.5);
  });
  it('aircraft: lights only while flown; steady nav lights, blinking strobe and beacon, landing light, rotor tip beacon', () => {
    const { L } = mk(), v = fakeV('heli', { mode: 'driven', spec: { len: 9, flies: true } }); v.mesh.userData.rotor = new THREE.Group(); L.attach(v); L.setNight(1);
    expect(v.mesh.userData.rotor.children.length).toBe(1);
    let strobes = 0, beacons = 0; for (let i = 0; i < 120; i++) { L.frame(0.05); L.tick(v, 0.05); const X = v.vl.mat.uniforms.uX.value; strobes += X.x > 0.5 ? 1 : 0; beacons += X.y > 0.5 ? 1 : 0; expect(lev(v).z).toBe(1); expect(lev(v).w).toBe(1); }
    expect(strobes).toBeGreaterThan(5); expect(strobes).toBeLessThan(40); expect(beacons).toBeGreaterThan(5); expect(lev(v).x).toBeGreaterThan(0.9);
    v.mode = 'parked'; L.tick(v, 0.05); expect(v.vl.mesh.visible).toBe(false); expect(v.mesh.userData.rotor.children[0].visible).toBe(false);
  });
  it('re-attach after a model swap keeps one mesh; detach frees the pool record for reuse', () => {
    const { L, pool } = mk(), v = fakeV('taxi'); L.attach(v); L.setNight(1); L.frame(0.05); L.tick(v, 0.05); const n = pool.count, mat = v.vl.mat;
    v.mesh.clear(); L.attach(v, { glb: true }); expect(v.vl.mat).toBe(mat); expect(v.mesh.children.length).toBe(1); L.tick(v, 0.05); expect(pool.count).toBe(n);
    L.detach(v); expect(v.vl).toBeNull(); const w = fakeV('car'); L.attach(w); L.tick(w, 0.05); expect(pool.count).toBe(n);
  });
  it('works without a lamp pool and for the boat (nav lights at night)', () => {
    const { L } = mk({ pool: () => null }), b = fakeV('boat'); L.attach(b); L.setNight(1); L.frame(0.05); L.tick(b, 0.05); expect(b.vl.mesh.visible).toBe(true); expect(lev(b).z).toBeGreaterThan(0.9);
  });
  it('a prop (rover / drone) gets lights from attachProp', () => {
    const { L } = mk(), g = new THREE.Group(), h = L.attachProp(g, 'drone'); expect(g.children.length).toBe(1); h.tick(0.05, { on: true }); expect(h.mesh.visible).toBe(true); h.tick(0.05, { on: false }); expect(h.mesh.visible).toBe(false);
  });
});

describe('orientation: head lights ahead (+z), tail lights behind, for every kind and every 3D-model layout', () => {
  const check = (geo, name) => {
    const pos = geo.attributes.position, k = geo.attributes.aK, aS = geo.attributes.aS; let heads = 0, tails = 0;
    for (let i = 0; i < pos.count; i++) { if (k.getX(i) === 0) { heads++; expect(pos.getZ(i), `${name} head vertex ${i}`).toBeGreaterThan(0); } if (k.getX(i) === 1) { tails++; expect(pos.getZ(i), `${name} tail vertex ${i}`).toBeLessThan(0); } }
    expect(heads, name).toBeGreaterThan(0); expect(tails, name).toBeGreaterThan(0); void aS;
  };
  it('procedural layouts', () => { for (const kind of Object.keys(ROAD_LAYOUT)) check(lightGeometry(kind), kind); });
  it('GLB layouts', () => { for (const kind of Object.keys(ROAD_LAYOUT_GLB)) check(lightGeometry(kind, true), `${kind}:glb`); });
  it('the GLB yaw turns the measured model nose onto +z (taxi, jeep)', () => {
    for (const kind of ['taxi', 'jeep']) { const s = CAR_MODELS[kind], n = new THREE.Vector3(...s.nose).applyAxisAngle(new THREE.Vector3(0, 1, 0), s.yaw); expect(n.z, kind).toBeCloseTo(1, 5); }
  });
  it('the jeep GLB layout sits on the model: lamps within its 3.9 m length, wheels are named for the rig', () => {
    const L = ROAD_LAYOUT_GLB.jeep, half = CAR_MODELS.jeep.length / 2; expect(L.f).toBeLessThanOrEqual(half); expect(L.r).toBeGreaterThanOrEqual(-half); expect(L.f).toBeGreaterThan(0); expect(L.r).toBeLessThan(0);
    for (const n of ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR']) expect(CAR_MODELS.jeep.wheels.test(n), n).toBe(true);
  });
  it('the site truck GLB layout sits on the 6.5 m yellow dump truck: lamps within its length, wheel meshes named for the rig', () => {
    const s = CAR_MODELS.sitetruck, L = ROAD_LAYOUT_GLB.sitetruck, half = s.length / 2;
    expect(s.length).toBeCloseTo(6.5, 5);
    expect(L.f).toBeLessThanOrEqual(half); expect(L.r).toBeGreaterThanOrEqual(-half); expect(L.f).toBeGreaterThan(0); expect(L.r).toBeLessThan(0);
    expect(new THREE.Vector3(...s.nose).applyAxisAngle(new THREE.Vector3(0, 1, 0), s.yaw).z).toBeCloseTo(1, 5);
    for (const n of ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR']) expect(s.wheels.test(n), n).toBe(true);
    expect(s.wheels.exec('Wheel_FR')[1][0]).toBe('F'); expect(s.wheels.exec('Wheel_RL')[1][0]).toBe('R');
    for (const n of ['Lamp_Head', 'Lamp_Tail', 'Lamp_Turn']) expect(s.glow.test(n), n).toBe(true);
    expect(s.glow.test('Plate')).toBe(false);
  });
  it('the forward beam has a ground pool ahead of the car', () => {
    const g = lightGeometry('taxi', true), pos = g.attributes.position; let ground = 0;
    for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getY(i) - 0.1) < 1e-6 && pos.getZ(i) > 3) ground++;
    expect(ground).toBeGreaterThan(0);
  });
});
