import * as THREE from 'three';
import { kitPrice } from '../../src/engine/gameplay/shms/shop.js';
import { describe, expect, it } from 'vitest';
import { createShms, SHMS_SENSORS } from '../../src/engine/gameplay/shms.js';
import { HALL } from '../../src/engine/world/shmsHall.js';
import { mountPoint, isMonitored, FOLLOW_UP, SENSORS } from '../../src/engine/gameplay/shms/model.js';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };

const make = (keep = false) => {
  if (!keep) mem.clear();
  const state = { notices: [] };
  const store = { get: () => state, set: (p) => Object.assign(state, typeof p === 'function' ? p(state) : p) };
  const held = [];
  const player = { pos: { x: 0, y: 0, z: 0 }, facing: 0, equipped: true, char: { setHeld: (m) => held.push(m), setEquipped() {} } };
  const world = { propMat: new THREE.MeshBasicMaterial(), physics: { col: { addBox() {}, surfaceY: () => 0, cast: () => null } } };
  const shms = createShms({ scene: new THREE.Scene(), store, player, world });
  const cash = { v: 1e6 }; shms.wallet = { cash: () => cash.v, spend: (n) => { cash.v -= n; return true; } };
  const go = (x, z, y = 0) => { player.pos.x = x; player.pos.z = z; player.pos.y = y; };
  const run = (secs, dt = 0.1) => { for (let t = 0; t < secs; t += dt) shms.update(dt); };
  return { shms, player, state, held, go, run, cash };
};

describe('SHMS: the six instruments and the control room', () => {
  it('the six DCU instruments exist with their own identities', () => { expect(SHMS_SENSORS.map((s) => s.id)).toEqual(['anemometer', 'temperature', 'humidity', 'strain', 'tilt', 'corrosion']); });
  it('the control room is a building you can walk into: a door in the south wall, the monitor and the printer inside', () => {
    expect(HALL.door.w).toBeGreaterThan(2.5); expect(HALL.inside(HALL.use.x, HALL.use.z)).toBe(true); expect(HALL.inside(HALL.printer.x, HALL.printer.z)).toBe(true); expect(HALL.inside(HALL.door.x, HALL.front.z)).toBe(false);
  });
  it('uses the monitor only from the control desk, inside the building', () => {
    const { shms, go } = make(); go(HALL.use.x, HALL.use.z); expect(shms.nearest()?.id).toBe('monitor'); go(HALL.front.x, HALL.front.z); expect(shms.nearest()).toBeNull();
  });
});

describe('SHMS: the whole loop, from the monitor to the maintenance confirmation', () => {
  it('select -> navigate -> collect -> install six -> dashboard -> assess -> report -> print -> council -> follow-up -> repaired', () => {
    const { shms, player, state, held, go, run, cash } = make();
    const b = shms.bridges[4]; // a CRITICAL bridge, so the report has something to say
    // 1. the monitor
    go(HALL.use.x, HALL.use.z); expect(shms.interact()).toBe(true); expect(state.shms.open).toBe(true);
    expect(state.shms.bridges.length).toBe(shms.bridges.length);
    shms.navigate(b.id); expect(state.shms.open).toBe(false); expect(shms.selected).toBe(b.id);
    run(0.3); expect(state.shms.nav.name).toBe(b.name); expect(state.shms.nav.dist).toBeGreaterThan(10);
    // 2. the bridge: nothing can be installed before the sensors are BOUGHT (there is no free kit beside the bridge any more)
    go(b.world.x, b.world.z); run(0.3); shms.pick('strain'); expect(shms.held).toBeNull();
    const c = shms.casePos(); go(c.x, c.z); run(0.2); expect(shms.nearest()?.id).not.toBe('kit'); expect(shms.inventory).toHaveLength(0);
    const before = cash.v; expect(shms.buyMissing().ok).toBe(true); expect(shms.inventory).toHaveLength(6); expect(before - cash.v).toBe(kitPrice()); expect(shms.buyMissing().cost).toBe(0);   // paid once for the six, nothing more to buy
    // 3. installing: each instrument has its own place on the bridge; you must stand at it
    for (const [i, s] of SENSORS.entries()) {
      shms.pick(i + 1); expect(shms.held).toBe(s.id); expect(held.at(-1)).toBeTruthy();
      go(b.world.x, b.world.z + 0, 0); const far = shms.install(); expect(far).toBe(false); expect(b.installed[s.id]).toBeUndefined();
      const m = mountPoint(b.world, s.id); go(m.stand.x, m.stand.z, m.stand.y); run(0.1); expect(shms.nearest().id).toBe('install'); expect(shms.interact()).toBe(true);
      expect(shms.held).toBeNull(); run(1.2); expect(b.installed[s.id].mount).toEqual(m.mount); expect(shms.mounted.has(`${b.id}.${s.id}`)).toBe(true);
      expect(state.notices.some?.((n) => /INSTALLED SUCCESSFULLY/.test(n.text ?? '')) ?? true).toBe(true);
    }
    expect(shms.inventory).toHaveLength(0); expect(isMonitored(b)).toBe(true); expect(shms.mounted.size).toBe(6);
    // 4. back at the control room: the dashboard has real data from all six
    go(HALL.use.x, HALL.use.z); run(60); expect(shms.goal_()).toBeNull(); shms.openPanel(); run(0.3);
    const readings = shms.readings(); for (const s of SENSORS) expect(readings[s.id]).toBeTruthy();
    expect(state.shms.detail.sensors.every((q) => q.installed && q.series.length > 5)).toBe(true);
    const a = shms.assess(); expect(a.level).toBe('CRITICAL'); expect(a.comps.some((q) => q.severity === 3)).toBe(true);
    // 5. the report and the printer
    const rp = shms.generate(); expect(rp.level).toBe(a.level); expect(rp.sensors).toHaveLength(6); expect(shms.overlay.children.length).toBe(9);
    go(HALL.front.x, HALL.front.z); shms.print(); expect(shms.paper.state).toBe('none');
    go(HALL.use.x, HALL.use.z); shms.print(); expect(shms.paper.state).toBe('printing'); run(4); expect(shms.paper.state).toBe('tray');
    go(HALL.printer.x + 1, HALL.printer.z); run(0.2); expect(shms.nearest().id).toBe('report'); shms.interact(); expect(shms.held).toBe('report'); expect(shms.paper.state).toBe('carried');
    // 6. the council: nobody comes until you ask, then a representative walks up to you
    run(10); expect(shms.rep.active).toBe(false);
    shms.contact(); expect(state.shms.council.phase).toBe('inbound'); run(3); expect(shms.rep.active).toBe(false); run(3); expect(shms.rep.active).toBe(true);
    go(HALL.use.x, HALL.use.z); run(40, 0.1); expect(Math.hypot(shms.rep.x - player.pos.x, shms.rep.z - player.pos.z)).toBeLessThan(2.2);
    expect(shms.nearest().id).toBe('handover'); shms.interact(); expect(b.maintenance).toBe('REQUESTED'); expect(b.report.submitted).toBe(true); expect(b.submittedAt).toBeGreaterThan(0); expect(shms.held).toBeNull();
    expect(state.shms.dialog.speaker).toBe('CITY COUNCIL'); while (shms.dialog) shms.advance(); run(30); expect(shms.rep.active).toBe(false);
    // 7. the follow-up comes after about a minute, wherever you are
    const t0 = shms.clock - 30; expect(state.shms.council.phase).toBe('filed');
    go(-300, 40); run(10); expect(shms.rep.active).toBe(false); expect(b.maintenance).toBe('REQUESTED');
    run(FOLLOW_UP - 40 + 1); expect(shms.rep.active).toBe(true); expect(state.shms.council.phase).toBe('followup');
    expect(Math.hypot(shms.rep.x - player.pos.x, shms.rep.z - player.pos.z)).toBeGreaterThan(5);                    // appears at a distance, not on top of you
    { const dx = shms.rep.x - player.pos.x, dz = shms.rep.z - player.pos.z; expect((dx * Math.sin(player.facing) + dz * Math.cos(player.facing)) / Math.hypot(dx, dz)).toBeLessThan(0.45); } // not in front of the camera
    run(30); expect(shms.nearest().id).toBe('talk'); shms.interact(); expect(state.shms.dialog.text).toMatch(/reviewed|corrective|maintenance/i); while (shms.dialog) shms.advance();
    expect(b.maintenance).toBe('COMPLETED'); expect(b.repairedAt).toBeGreaterThan(0); run(30); expect(shms.assess().level).toBe('LOW');
    expect(t0).toBeLessThan(shms.clock);
  });
  it('the follow-up needs the full minute: not one second sooner', () => {
    const { shms, go, run } = make();
    const b = shms.bridges[1]; for (const s of SENSORS) b.installed[s.id] = { t: 0, mount: mountPoint(b.world, s.id).mount };
    shms.select(b.id); shms.clock = 100; go(HALL.use.x, HALL.use.z); shms.generate(); shms.print(); run(4); go(HALL.printer.x + 1, HALL.printer.z); shms.interact(); shms.contact(); go(HALL.use.x, HALL.use.z); run(30); shms.interact(); while (shms.dialog) shms.advance(); run(25);
    expect(shms.council.phase).toBe('filed'); run(FOLLOW_UP - 30 - 25 - 1); expect(shms.rep.active).toBe(false);
  });
});

describe('SHMS: progress persists', () => {
  it('after a reload the instruments are still on the bridge at the same coordinates, with the report and maintenance status', () => {
    mem.clear(); const A = make(), b = A.shms.bridges[2];
    A.shms.select(b.id); for (const s of SENSORS) b.installed[s.id] = { t: 0, mount: mountPoint(b.world, s.id).mount };
    A.go(HALL.use.x, HALL.use.z); A.run(30); A.shms.generate(); b.maintenance = 'REQUESTED'; A.shms.save();
    const B = make(true), b2 = B.shms.bridges[2];
    expect(B.shms.selected).toBe(b.id); expect(isMonitored(b2)).toBe(true); expect(b2.installed.tilt.mount).toEqual(b.installed.tilt.mount); expect(b2.report.level).toBe(b.report.level); expect(b2.maintenance).toBe('REQUESTED');
    expect(B.shms.mounted.size).toBe(6); expect(B.shms.bridges[3].installed).toEqual({});
    mem.clear();
  });
});
