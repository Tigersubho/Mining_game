import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LampPool } from '../../src/engine/world/lampPool.js';
import { Batch, Flats } from '../../src/engine/world/batch.js';
import { NightGeo, createSiteLook, getSiteLook, beaconBlink, siteLit, SITE_KNOBS, hallFront } from '../../src/engine/world/siteLights.js';
import { buildConstruction } from '../../src/engine/world/construction.js';
import { ridge, grotto } from '../../src/engine/world/caveSites.js';
import { buildAorvis } from '../../src/engine/world/aorvisHall.js';
import { buildAts } from '../../src/engine/world/atsHall.js';
import { buildShmsHall } from '../../src/engine/world/shmsHall.js';
import { buildTaxHall } from '../../src/engine/world/taxHall.js';
import { buildTownHall } from '../../src/engine/world/townHall.js';
import { buildBiz, BIZ_KEYS } from '../../src/engine/world/bizHall.js';
import { buildRoadDress } from '../../src/engine/world/roadDress.js';
import { createFarmers } from '../../src/engine/agents/farmers.js';

if (typeof document === 'undefined') { const noop = () => {}, c2d = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' ? () => ({ addColorStop: noop }) : noop), set: () => true }); globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => c2d, style: {} }) }; }

const bare = () => {
  const pool = new LampPool(), glow = new Batch(), shop = new Batch(); glow.lamps = pool;
  const col = new Proxy({ dyn: { add() {} } }, { get: (t, k) => t[k] ?? (() => {}) });
  const added = [];
  const ctx = {
    scene: { add: (o) => added.push(o) }, col, propMat: new THREE.MeshBasicMaterial(), glow, shop, lamps: pool, updaters: [], oreSpots: [], interiorList: [], interior: () => ({ B: new Batch(), G: new Batch() }),
    b: { cons: new Batch(), city: new Batch(), city2: new Batch(), bridge: new Batch(), hub: new Batch(), ridge: new Batch(), grotto: new Batch() }, buildings: new Batch({ uv: true }), flats: { road: new Flats(), walk: new Flats(), mark: new Flats() }, windowMat: {},
  };
  return { ctx, pool, shop, added };
};

describe('site look: beacons, work lights, cones', () => {
  it('beaconBlink flashes about once a second with a dull glint in between', () => {
    let on = 0, off = 0; for (let t = 0; t < 10; t += 0.01) (beaconBlink(t) === 1 ? on++ : off++);
    expect(on / (on + off)).toBeGreaterThan(0.15); expect(on / (on + off)).toBeLessThan(0.3);
    expect(beaconBlink(0.5)).toBe(SITE_KNOBS.beaconLow); expect(beaconBlink(-0.05)).toBeGreaterThan(0);
  });
  it('NightGeo: a cone and a pool are valid indexed geometry that follows the terrain', () => {
    const g = new NightGeo(); g.cone(0, 10, 0, 6, 0, 6, 8); g.pool(100, 100, 10); g.cone(0, 10, 0, 0, 0, 0, 3);          // (a straight-down cone too)
    expect(g.count).toBeGreaterThan(30);
    expect(g.pos.every(Number.isFinite)).toBe(true); expect(g.idx.every((i) => i >= 0 && i < g.count)).toBe(true);
    const m = g.build(new THREE.MeshBasicMaterial({ vertexColors: true })); expect(m.geometry.index.count).toBe(g.idx.length); expect(m.frustumCulled).toBe(false);
  });
  it('is dark by day, partly on at evening, fully on at night, and goes back to day', () => {
    const L = createSiteLook(); L.flash(0, 5, 0); L.geo.pool(0, 0, 5); L.finish({ add() {} });
    expect(L.update(0, 0.5)).toBe(0); expect(L.mesh.visible).toBe(false); expect(L.points.visible).toBe(false);
    const dayB = L.beacon.color.r, dayW = L.work.color.r;
    const ev = L.update(0.18, 0.1); expect(ev).toBeGreaterThan(0.15); expect(ev).toBeLessThan(0.45); expect(L.mesh.visible).toBe(true);
    L.update(1, 0.1); expect(L.cone.color.r).toBe(1); expect(L.beacon.color.r).toBeGreaterThan(2.5); expect(L.work.color.r).toBeGreaterThan(2); expect(L.uni.uK.value).toBe(1);
    L.update(1, 0.5); expect(L.beacon.color.r).toBeLessThan(0.7); expect(L.uni.uK.value).toBeCloseTo(SITE_KNOBS.beaconLow, 5);       // (between two flashes)
    L.update(0, 0.5); expect(L.beacon.color.r).toBeCloseTo(dayB, 5); expect(L.work.color.r).toBeCloseTo(dayW, 5); expect(L.mesh.visible).toBe(false);
    expect(siteLit(0)).toBe(0); expect(siteLit(1)).toBe(1);
  });
  it('getSiteLook is one per world and hangs its update on the updaters', () => {
    const { ctx, pool } = bare(); const a = getSiteLook(ctx), b = getSiteLook(ctx); expect(a).toBe(b); expect(ctx.updaters.length).toBe(1);
    pool.night = 1; ctx.updaters[0](0.016, 0.1); expect(a.k).toBe(1);
  });
});

describe('lamp pool: cave lamps and always-on lamps', () => {
  const run = (p, night, cave, frames = 40) => { for (let i = 0; i < frames; i++) p.update(0.05, { x: 0, y: 0, z: 0 }, night, { cave }); };
  it('a cave lamp is lit only underground (day or night), every other lamp is off there', () => {
    const p = new LampPool(); p.add({ x: 5, y: 2, z: 0, cave: true, intensity: 30 }); p.add({ x: -5, y: 2, z: 0, intensity: 70 });
    run(p, 0, 0); expect(p.lights.filter((l) => l.visible).length).toBe(0);
    run(p, 1, 0); expect(p.lights.filter((l) => l.intensity > 1).length).toBe(1); expect(p.lights.find((l) => l.intensity > 1).position.x).toBe(-5);
    run(p, 0, 1); const on = p.lights.filter((l) => l.intensity > 1); expect(on.length).toBe(1); expect(on[0].position.x).toBe(5);
    expect(p.points.visible).toBe(true); expect(p.uni.uIn.value).toBe(1); expect(p.lights.length).toBe(8);
    run(p, 1, 1); expect(p.lights.filter((l) => l.intensity > 1).length).toBe(1);
  });
  it('without cave lamps the pool is still off in a cave (as before); onAt -1 is lit by day', () => {
    const p = new LampPool(); p.add({ x: 5, y: 2, z: 0, intensity: 70 }); run(p, 1, 1); expect(p.lights.filter((l) => l.visible).length).toBe(0);
    const q = new LampPool(); q.add({ x: 5, y: 2, z: 0, intensity: 34, onAt: -1 }); run(q, 0, 0); expect(q.lights.filter((l) => l.intensity > 1).length).toBe(1);
    expect(q.lights.length).toBe(8);
  });
});

describe('the construction site at night', () => {
  const site = () => { const r = bare(); buildConstruction(r.ctx); r.ctx.site.finish(r.ctx.scene); return r; };
  it('floodlights, pool lamps, beacons, lit cabins and work lights', () => {
    const { ctx, pool, shop, added } = site();
    expect(pool.count).toBeGreaterThan(18);
    expect(pool.lamps.filter((l) => l.range >= 30).length).toBeGreaterThanOrEqual(5);          // four floodlight towers + the crane
    expect(pool.lamps.every((l) => Number.isFinite(l.x + l.y + l.z) && l.range > 0 && l.intensity > 0)).toBe(true);
    expect(ctx.site.flashes.length).toBeGreaterThanOrEqual(8);                                // gate posts, tower tops, crane, headframe
    expect(ctx.site.geo.count).toBeGreaterThan(200);                                          // beams + pools on the ground
    expect(shop.geos.length).toBeGreaterThanOrEqual(6);                                       // lit cabin windows
    expect(added.filter((o) => o.name === 'siteLightGeo').length).toBe(1);                    // ONE mesh for every beam and pool
    expect(added.filter((o) => o.name === 'siteFlash').length).toBe(1);
    expect(pool.lamps.every((l) => l.onAt >= 0.05)).toBe(true);                                // (nothing on by day)
  });
  it('the site excavators and the three extra machines get the flashing beacon and a work light', () => {
    const { ctx } = site(); const all = [ctx.siteExc, ...ctx.siteExcs]; expect(all.length).toBe(4);
    for (const e of all) { const house = e.mesh.userData.house; expect(house.children.some((c) => c.material === ctx.site.beacon)).toBe(true); expect(house.children.some((c) => c.material === ctx.site.work)).toBe(true); }
  });
  it('the crane tower carries a beacon mesh on its turning part', () => {
    const { added, ctx } = site(); const crane = added.find((o) => o.children?.some((c) => c.material === ctx.site.beacon)); expect(crane).toBeTruthy();
  });
  it('keeps the number of real lights constant while the lamps get switched', () => {
    const { pool } = site(); const cam = { x: 0, y: 0, z: 0 };
    for (const n of [0, 0.2, 1, 0]) { for (let i = 0; i < 20; i++) pool.update(0.05, cam, n); expect(pool.lights.length).toBe(8); }
  });
});

describe('caves, tunnel, halls, farmers', () => {
  it('the mine and the grotto have cave lamps along every gallery, and street-type portal lamps', () => {
    for (const [s, n] of [[ridge, 25], [grotto, 12]]) { const { ctx, pool } = bare(); s.build(ctx); expect(pool.lamps.filter((l) => l.cv).length).toBeGreaterThan(n); }
    const { ctx, pool } = bare(); ridge.build(ctx); expect(pool.lamps.filter((l) => !l.cv && l.range >= 20).length).toBeGreaterThanOrEqual(2);
  });
  it('the expressway: median lamps, gantry lamps and the tunnel ceiling lamps (on day and night)', () => {
    const { ctx, pool } = bare(); buildRoadDress(ctx);
    expect(pool.count).toBeGreaterThan(100);
    expect(pool.lamps.filter((l) => l.onAt < 0).length).toBeGreaterThan(10);                       // tunnel strip lights
    expect(pool.lamps.filter((l) => l.prio >= 1.9).length).toBeGreaterThanOrEqual(10);            // gantry sign lamps
    expect(pool.lamps.every((l) => Number.isFinite(l.x + l.y + l.z))).toBe(true);
  });
  it('every company hall front is lit: door lamps, a pool, lit panes', () => {
    const builds = [['aorvis', (c) => buildAorvis(c)], ['ats', (c) => buildAts(c)], ['shms', (c) => buildShmsHall(c)], ['tax', (c) => buildTaxHall(c)], ['town1', (c) => buildTownHall(c, 'city1')], ['biz', (c) => buildBiz(c, BIZ_KEYS[0])]];
    for (const [name, fn] of builds) {
      const { ctx, pool, shop } = bare(); fn(ctx);
      const door = pool.lamps.filter((l) => l.intensity >= 40 && l.range >= 14);
      expect(door.length, name).toBeGreaterThanOrEqual(2); expect(shop.geos.length, name).toBeGreaterThanOrEqual(3); expect(ctx.site.geo.count, name).toBeGreaterThan(20);
      expect(pool.lamps.every((l) => Number.isFinite(l.x + l.y + l.z)), name).toBe(true);
    }
  });
  it('hallFront with no pool or shop (bare test ctx) does not throw', () => {
    const glow = new Batch(); expect(() => hallFront({ glow, updaters: [] }, { x: 0, z: 0, Y: 0 })).not.toThrow();
  });
  it('farmers carry a lantern: one moving pooled lamp each and one glow draw, only from evening on', () => {
    const pool = new LampPool(), added = [], f = createFarmers({ scene: { add: (o) => added.push(o) }, propMat: new THREE.MeshBasicMaterial(), lamps: pool });
    expect(f.people.length).toBeGreaterThan(0); expect(pool.lamps.filter((l) => l.moving).length).toBe(f.people.length);
    pool.night = 0; f.update(0.05); expect(f.lantern.glow.visible).toBe(false);
    pool.night = 1; f.update(0.05); expect(f.lantern.glow.visible).toBe(true); expect(f.lantern.uni.uK.value).toBeGreaterThan(0.7);
    const w = f.people[0], p = f.lantern.glow.geometry.attributes.position;
    expect(Math.hypot(p.getX(0) - w.x, p.getZ(0) - w.z)).toBeLessThan(0.8); expect(p.getY(0)).toBeGreaterThan(0.5);
    expect(Math.hypot(w.lamp.x - w.x, w.lamp.z - w.z)).toBeLessThan(0.8);
  });
  it('farmers without a lamp pool still work (no lantern)', () => {
    const f = createFarmers({ scene: { add() {} }, propMat: new THREE.MeshBasicMaterial() }); expect(() => f.update(0.05)).not.toThrow(); expect(f.lantern.glow).toBe(null);
  });
});
