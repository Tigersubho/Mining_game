import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { SPECS, stepPlane, newPlaneState } from '../../src/engine/agents/drive.js';
import { createVehicleModel } from '../../src/engine/agents/vehicleModels.js';
import { createFleet } from '../../src/engine/agents/vehicles.js';

const DT = 1 / 60, G0 = 60;
const full = { throttle: 1, steer: 0, lift: 0 };
/** run the pure model for `secs`; `ctl` is an object or a function (state, t) -> ctl; `ground` may be a number or a function of the state */
function fly(s0, sp, ctl, secs, ground = G0) {
  let s = s0, peak = 0; const trace = [];
  for (let t = 0; t < secs; t += DT) {
    const c = typeof ctl === 'function' ? ctl(s, t) : ctl;
    s = stepPlane(s, sp, c, DT, { ground: typeof ground === 'function' ? ground(s) : ground }); peak = Math.max(peak, s.v); trace.push(s);
  }
  return { s, peak, trace };
}
const pull = (sp) => (s, t) => ({ throttle: 1, steer: 0, lift: s.v >= sp.rotate ? 1 : 0 });
/** a state already flying at `kmh`, level, `agl` metres above the ground */
const cruising = (sp, kmh, agl = 200, thr = 0.9) => ({ ...newPlaneState(0, G0 + agl), v: kmh / 3.6, thr, air: true });

describe('speeds relative to the helicopter (100 km/h)', () => {
  const heli = SPECS.heli.top;
  it('plane2: top 200, cruise 180, rotation 70, stall just below it', () => {
    const p = SPECS.plane2;
    expect(p.top / heli).toBeCloseTo(2.0, 6); expect(p.cruise / heli).toBeCloseTo(1.8, 6); expect(p.rotate * 3.6).toBeCloseTo(70, 6); expect(p.stall).toBeLessThan(p.rotate);
  });
  it('plane6: top 250, cruise 230, rotation 85; heavier = slower to accelerate, climb and turn than plane2', () => {
    const p = SPECS.plane6, q = SPECS.plane2;
    expect(p.top / heli).toBeCloseTo(2.5, 6); expect(p.cruise / heli).toBeCloseTo(2.3, 6); expect(p.rotate * 3.6).toBeCloseTo(85, 6); expect(p.stall).toBeLessThan(p.rotate);
    expect(p.climb).toBeLessThan(q.climb); expect(p.turn).toBeLessThan(q.turn); expect(p.accel / p.top).toBeLessThan(q.accel / q.top);
  });
  it('cargo helicopter: 0.7x the helicopter, climb about 3 m/s, slow turn, a flying (helicopter-model) vehicle', () => {
    const c = SPECS.cargoheli;
    expect(c.top / heli).toBeCloseTo(0.7, 6); expect(c.climb).toBeLessThanOrEqual(3); expect(c.climb).toBeLessThan(SPECS.heli.climb); expect(c.turn).toBeLessThan(SPECS.heli.turn); expect(c.flies).toBe(true); expect(c.plane).toBeFalsy();
  });
  it('every aircraft has the fields the collision / camera code reads, and boost never exceeds top', () => {
    for (const k of ['plane2', 'plane6', 'cargoheli']) { const sp = SPECS[k]; expect(sp.name).toBeTruthy(); expect(sp.len).toBeGreaterThan(5); expect(sp.wid).toBeGreaterThan(3); expect(sp.boost).toBeGreaterThanOrEqual(sp.top); expect(sp.cruise).toBeLessThanOrEqual(sp.top); }
  });
});

describe('fixed-wing flight model (pure)', () => {
  for (const k of ['plane2', 'plane6']) {
    const sp = SPECS[k];
    describe(k, () => {
      it('sits still on the ground with the engine idle', () => {
        const { s } = fly(newPlaneState(0, G0), sp, { throttle: 0, steer: 0, lift: 0 }, 3);
        expect(s.v).toBe(0); expect(s.air).toBe(false); expect(s.y).toBe(G0);
      });
      it('takeoff roll: accelerates on the ground, only leaves it above the rotation speed, then climbs', () => {
        let airAt = null, vAtLift = 0, cur = newPlaneState(0, G0);
        for (let t = 0; t < 40 && airAt === null; t += DT) { cur = stepPlane(cur, sp, { throttle: 1, steer: 0, lift: 1 }, DT, { ground: G0 }); if (cur.air) { airAt = t; vAtLift = cur.v; } }
        expect(airAt).not.toBeNull(); expect(vAtLift).toBeGreaterThanOrEqual(sp.rotate - 1e-6); expect(vAtLift).toBeLessThan(sp.rotate + 2);   // (Space is held from the start: it waits for the speed)
        expect(airAt).toBeGreaterThan(4);                                                                                                  // a real roll, not a hop
        const after = fly(cur, sp, pull(sp), 12).s; expect(after.y - G0).toBeGreaterThan(30); expect(after.air).toBe(true);
      });
      it('pulling up below the rotation speed does nothing: it stays on the ground', () => {
        const { s, trace } = fly(newPlaneState(0, G0), sp, (st) => ({ throttle: 1, steer: 0, lift: st.v < sp.rotate - 3 ? 1 : 0 }), 4);
        expect(trace.every((q) => !q.air)).toBe(true); expect(s.y).toBe(G0);
      });
      it('cruises level at about cruise speed at 90% power and never exceeds the top speed (even in a dive)', () => {
        const lvl = fly(cruising(sp, sp.cruise * 3.6 * 0.7), sp, { throttle: 1, steer: 0, lift: 0 }, 150).s;
        expect(lvl.v * 3.6).toBeGreaterThan(sp.top * 3.6 * 0.97); expect(lvl.y).toBeCloseTo(G0 + 200, 3);
        const dive = fly(cruising(sp, sp.top * 3.6, 500, 1), sp, { throttle: 1, steer: 0, lift: -1 }, 20);
        expect(dive.peak).toBeLessThanOrEqual(sp.top + 1e-9);
        const all = fly(newPlaneState(0, G0), sp, pull(sp), 200); expect(all.peak).toBeLessThanOrEqual(sp.top + 1e-9);
      });
      it('climbs with Space and descends with C at the stated rates', () => {
        const up = fly(cruising(sp, sp.cruise * 3.6, 200, 1), sp, { throttle: 1, steer: 0, lift: 1 }, 6).s; expect(up.vy).toBeGreaterThan(sp.climb * 0.8); expect(up.vy).toBeLessThanOrEqual(sp.climb + 1e-6);
        const down = fly(cruising(sp, sp.cruise * 3.6, 300, 0.9), sp, { throttle: 0, steer: 0, lift: -1 }, 6).s; expect(down.vy).toBeLessThan(-sp.dive * 0.8);
      });
      it('stall: below the minimum speed the nose drops and it sinks, and diving brings the speed back', () => {
        const slow = { ...cruising(sp, sp.stall * 3.6 - 10, 300, 0), v: sp.stall - 3 };
        const a = fly(slow, sp, { throttle: 0, steer: 0, lift: 1 }, 2);
        expect(a.s.stall || a.s.vy < -2).toBe(true); expect(a.s.vy).toBeLessThan(-2); expect(a.s.pitch).toBeLessThan(0);   // nose down
        const rec = fly(slow, sp, { throttle: 1, steer: 0, lift: -1 }, 12).s; expect(rec.v).toBeGreaterThan(sp.stall);       // power + nose down: flying again
        expect(rec.stall).toBe(false);
      });
      it('does not climb while stalled even with Space held', () => {
        const slow = { ...cruising(sp, 0, 300, 0), v: sp.stall - 5 };
        const r = fly(slow, sp, { throttle: 0, steer: 0, lift: 1 }, 1).s; expect(r.y).toBeLessThan(G0 + 300);
      });
      it('landing: a normal approach settles, rolls out and stops with the brakes; it never goes below the ground', () => {
        let s = cruising(sp, sp.rotate * 3.6 + 25, 40, 0.3), minY = 1e9, touched = null;
        for (let t = 0; t < 120; t += DT) {
          const agl = s.y - G0, ctl = { throttle: s.air ? (s.v > sp.stall + 8 ? -1 : 0) : s.v > 0.3 ? -1 : 0, steer: 0, lift: agl > 12 ? -0.6 : 0 };
          s = stepPlane(s, sp, ctl, DT, { ground: G0 }); minY = Math.min(minY, s.y); if (s.touch > 0 && touched === null) touched = s.touch;
        }
        expect(minY).toBeGreaterThanOrEqual(G0); expect(touched).not.toBeNull(); expect(touched).toBeLessThan(6); expect(s.air).toBe(false); expect(s.v).toBe(0); expect(s.y).toBe(G0); expect(s.pitch).toBeCloseTo(0, 1);
      });
      it('a hard touch-down bounces (no crash) and settles, never below the ground', () => {
        let s = { ...cruising(sp, sp.cruise * 3.6, 0.5, 0.2), vy: -11 }, bounced = false, minY = 1e9;
        for (let t = 0; t < 30; t += DT) { s = stepPlane(s, sp, { throttle: 0, steer: 0, lift: 0 }, DT, { ground: G0 }); minY = Math.min(minY, s.y); if (s.touch > 6) bounced = s.air; }
        expect(bounced).toBe(true); expect(minY).toBeGreaterThanOrEqual(G0); expect(s.air).toBe(false); expect(Math.abs(s.vy)).toBeLessThan(0.01);
      });
      it('turns with A / D (right = heading decreases) and banks; barely steers when nearly stopped on the ground', () => {
        const r = fly(cruising(sp, sp.cruise * 3.6), sp, { throttle: 0.9, steer: 1, lift: 0 }, 3).s; expect(r.h).toBeLessThan(-0.5); expect(r.roll).toBeGreaterThan(0.2);
        const l = fly(cruising(sp, sp.cruise * 3.6), sp, { throttle: 0.9, steer: -1, lift: 0 }, 3).s; expect(l.h).toBeGreaterThan(0.5); expect(l.roll).toBeLessThan(-0.2);
        expect(fly(newPlaneState(0, G0), sp, { throttle: 0, steer: 1, lift: 0 }, 2).s.h).toBe(0);
      });
      it('on the ground S brakes, then backs up slowly; it never rolls back faster than 3 m/s', () => {
        let s = { ...newPlaneState(0, G0), v: 12, thr: 0 };
        s = fly(s, sp, { throttle: -1, steer: 0, lift: 0 }, 4).s; expect(s.v).toBeLessThanOrEqual(0.01);
        s = fly(s, sp, { throttle: -1, steer: 0, lift: 0 }, 6).s; expect(s.v).toBeLessThan(-1); expect(s.v).toBeGreaterThanOrEqual(-3 - 1e-9);
      });
      it('lands on a raised surface (a roof, the water): it rests on the `ground` it is given', () => {
        const s = fly(cruising(sp, sp.rotate * 3.6 + 15, 20, 0.2), sp, (st) => ({ throttle: -1, steer: 0, lift: st.y - 90 > 12 ? -0.5 : 0 }), 40, 90).s;   // (`ground` = 90)
        expect(s.y).toBeGreaterThanOrEqual(90); expect(s.air).toBe(false);
      });
      it('cannot climb above its ceiling', () => {
        const s = fly(cruising(sp, sp.cruise * 3.6, sp.ceiling - 5, 1), sp, { throttle: 1, steer: 0, lift: 1 }, 20).s; expect(s.y - G0).toBeLessThanOrEqual(sp.ceiling + 1e-6);
      });
    });
  }
});

describe('the three aircraft models', () => {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true });
  const tris = (o) => { let n = 0; o.traverse((q) => { if (q.geometry) n += q.geometry.attributes.position.count / 3; }); return n; };
  const size = (g) => new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3());
  it.each([['plane2', 7.5, 9.5, 11], ['plane6', 10, 13, 15], ['cargoheli', 21, 12, 30]])('%s: low-poly, sits on the wheels, about the stated size, has a hidden pilot', (kind, lenMin, spanMin, spanMax) => {
    const g = createVehicleModel(kind, mat), box = new THREE.Box3().setFromObject(g), z = size(g);
    expect(tris(g)).toBeLessThan(3500); expect(box.min.y).toBeGreaterThanOrEqual(-0.05); expect(box.min.y).toBeLessThan(0.1);
    expect(g.userData.rider.visible).toBe(false); expect(z.z).toBeGreaterThan(lenMin * 0.9); if (kind !== 'cargoheli') { expect(z.x).toBeGreaterThan(spanMin); expect(z.x).toBeLessThan(spanMax); }
  });
  it('the planes have spinning propellers (one / two), the cargo helicopter two tandem rotors', () => {
    expect(createVehicleModel('plane2', mat).userData.props).toHaveLength(1); expect(createVehicleModel('plane6', mat).userData.props).toHaveLength(2);
    const c = createVehicleModel('cargoheli', mat); expect(c.userData.rotor).toBeTruthy(); expect(c.userData.rotor2).toBeTruthy(); expect(c.userData.rotor.position.z).toBeGreaterThan(0); expect(c.userData.rotor2.position.z).toBeLessThan(0);
  });
  it('the wingspans match the specs', () => {
    expect(size(createVehicleModel('plane2', mat)).x).toBeCloseTo(SPECS.plane2.wid, 0); expect(size(createVehicleModel('plane6', mat)).x).toBeCloseTo(SPECS.plane6.wid, 0);
  });
});

describe('spawnStatic: aircraft parked at the airbase', () => {
  const mk = (extra = {}) => {
    const scene = new THREE.Scene(), col = { surfaceY: () => 60, cast: () => null, castMovable: () => null, ...extra }, fleet = createFleet({ scene, world: { physics: { col } }, propMat: new THREE.MeshStandardMaterial({ vertexColors: true }) });
    return { scene, fleet, col };
  };
  it('creates a vehicle at the given spot and heading, as a top-level scene child, for the three kinds; unknown kinds give null', () => {
    const { scene, fleet } = mk();
    for (const kind of ['plane2', 'plane6', 'cargoheli']) {
      const v = fleet.spawnStatic(kind, 20100, 650, Math.PI / 2, 60);
      expect(v).toBeTruthy(); expect(v.kind).toBe(kind); expect(v.x).toBe(20100); expect(v.z).toBe(650); expect(v.h).toBeCloseTo(Math.PI / 2, 9); expect(v.y).toBe(60); expect(v.mesh.parent).toBe(scene); expect(v.mesh.position.x).toBe(20100); expect(fleet.nearest(20100, 60, 650)).toBe(v);
    }
    expect(fleet.spawnStatic('car', 0, 0, 0)).toBeNull(); expect(fleet.spawnStatic('nonsense', 0, 0, 0)).toBeNull();
  });
  it('is not removed by spawnPersonal, and the personal vehicle still replaces only the personal one', () => {
    const { fleet } = mk(), v = fleet.spawnStatic('plane2', 20100, 650, 0, 60);
    const a = fleet.spawnPersonal('bike', 5, 5, 0), b = fleet.spawnPersonal('tuktuk', 5, 5, 0);
    expect(fleet.vehicles).toContain(v); expect(fleet.vehicles).not.toContain(a); expect(fleet.vehicles).toContain(b);
    fleet.spawnPersonal('plane6', 5, 5, 0); expect(fleet.vehicles).toContain(v); expect(fleet.vehicles.filter((q) => q.personal)).toHaveLength(1);
  });
  it('stays exactly where it is while parked (the fleet keeps updating)', () => {
    const { fleet } = mk(), v = fleet.spawnStatic('plane6', 20100, 650, 1.2, 60);
    for (let i = 0; i < 200; i++) fleet.update(1 / 60);
    for (let i = 0; i < 200; i++) fleet.update(1 / 60, true);
    expect(v.x).toBe(20100); expect(v.z).toBe(650); expect(v.h).toBe(1.2); expect(v.mode).toBe('parked'); expect(v.mesh.position.x).toBe(20100);
  });
  it('can be boarded, taxied, flown off the runway, and left on the ground when stopped; the pilot shows', () => {
    const { fleet } = mk(), v = fleet.spawnStatic('plane2', 20000, 600, Math.PI / 2, 60);
    fleet.board(v); expect(v.mode).toBe('driven'); expect(v.mesh.userData.rider.visible).toBe(true);
    let t = 0; const run = (secs, ctl) => { for (let k = 0; k < secs * 60; k++, t += 1 / 60) { const c = typeof ctl === 'function' ? ctl(v) : ctl; fleet.drive(v, c, 1 / 60); fleet.update(1 / 60, true); } };
    run(3, { throttle: 1, steer: 0, lift: 0 }); expect(v.speed).toBeGreaterThan(5); expect(v.air).toBe(false); expect(v.y).toBeCloseTo(60, 1); expect(v.x).toBeGreaterThan(20000);   // rolls along its heading (+x)
    run(15, (q) => ({ throttle: 1, steer: 0, lift: q.speed >= SPECS.plane2.rotate ? 1 : 0 })); expect(v.air).toBe(true); expect(v.y).toBeGreaterThan(65);
    expect(v.mesh.rotation.x).toBeLessThan(0);                                                                                                                                      // nose up (a negative rotation about x)
    run(5, { throttle: 1, steer: 1, lift: 0 }); expect(v.h).toBeLessThan(Math.PI / 2 - 0.3); expect(v.mesh.rotation.z).toBeGreaterThan(0.1);                                          // banks into a right turn
    run(40, (q) => ({ throttle: q.air ? (q.speed > SPECS.plane2.stall + 8 ? -1 : 0) : q.speed > 0.3 ? -1 : 0, steer: 0, lift: q.y - 60 > 12 ? -0.6 : 0 })); expect(v.air).toBe(false); expect(v.y).toBeCloseTo(60, 1);
    expect(Math.abs(v.speed)).toBeLessThan(0.05);
    fleet.release(v); expect(v.mode).toBe('parked'); expect(v.mesh.userData.rider.visible).toBe(false);
    for (let k = 0; k < 600; k++) fleet.update(1 / 60); const x = v.x, z = v.z; for (let k = 0; k < 300; k++) fleet.update(1 / 60); expect(v.x).toBe(x); expect(v.z).toBe(z); expect(v.asleep).toBe(true);
  });
  it('the propeller spins while it is flown and stops when it is parked', () => {
    const { fleet } = mk(), v = fleet.spawnStatic('plane6', 20000, 600, 0, 60); fleet.board(v); const p = v.mesh.userData.props[0], a0 = p.rotation.z;
    for (let k = 0; k < 120; k++) { fleet.drive(v, { throttle: 1, steer: 0, lift: 0 }, 1 / 60); fleet.update(1 / 60, true); }
    expect(Math.abs(p.rotation.z - a0)).toBeGreaterThan(5); fleet.drive(v, { throttle: 0, steer: 0, lift: 0 }, 1 / 60); v.speed = 0; v.thr = 0; fleet.release(v);
    for (let k = 0; k < 900; k++) fleet.update(1 / 60); const a1 = p.rotation.z; fleet.update(1 / 60); expect(p.rotation.z).toBeCloseTo(a1, 6);
  });
  it('stops against a solid building in its way, and cannot leave Map 2', () => {
    const wall = { on: false }, { fleet } = mk({ cast: () => (wall.on ? 1 : null) }), v = fleet.spawnStatic('plane2', 20000, 600, 0, 60);
    fleet.board(v); for (let k = 0; k < 60 * 6; k++) fleet.drive(v, { throttle: 1, steer: 0, lift: 0 }, 1 / 60); const z0 = v.z; expect(z0).toBeGreaterThan(600);
    wall.on = true; for (let k = 0; k < 120; k++) fleet.drive(v, { throttle: 1, steer: 0, lift: 0 }, 1 / 60); expect(v.z).toBeLessThanOrEqual(z0 + 1e-6); expect(v.speed).toBe(0);
    wall.on = false; const w = fleet.spawnStatic('plane6', 20000, 2400, 0, 60); fleet.board(w); w.air = true; w.y = 300; w.speed = SPECS.plane6.cruise; w.thr = 0.9;
    for (let k = 0; k < 60 * 20; k++) fleet.drive(w, { throttle: 1, steer: 0, lift: 0 }, 1 / 60); expect(Math.abs(w.z)).toBeLessThanOrEqual(2460);
  });
  it('the cargo helicopter lifts off slowly (about 3 m/s) and flies at 70 km/h at most', () => {
    const { fleet } = mk(), v = fleet.spawnStatic('cargoheli', 20000, 600, 0, 60); fleet.board(v);
    for (let k = 0; k < 60 * 6; k++) fleet.drive(v, { throttle: 0, steer: 0, lift: 1 }, 1 / 60); expect(v.y - 60).toBeGreaterThan(8); expect(v.y - 60).toBeLessThan(6 * 3 + 0.5);
    let top = 0; for (let k = 0; k < 60 * 40; k++) { fleet.drive(v, { throttle: 1, steer: 0, lift: 0 }, 1 / 60); top = Math.max(top, v.speed); } expect(top * 3.6).toBeLessThanOrEqual(70 + 1e-6); expect(top * 3.6).toBeGreaterThan(69);
  });
  it('spawnPersonal can also make an aircraft for the U menu (clear of the player)', () => {
    const { fleet } = mk(), v = fleet.spawnPersonal('plane2', 30, 150, 0); expect(v.kind).toBe('plane2'); expect(v.z - 150).toBeGreaterThan(7);
  });
});
