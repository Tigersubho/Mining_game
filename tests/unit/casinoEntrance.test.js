import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Batch } from '../../src/engine/world/batch.js';
import { createPhysics } from '../../src/engine/world/physics.js';
import { buildCasino } from '../../src/engine/world/casino.js';
import { buildCasinoSlots } from '../../src/engine/world/casinoSlots.js';
import { buildCasinoEntrance } from '../../src/engine/world/casinoEntrance.js';
import { planCasinoCars, placeCars, prepareCar, lotCarsVisible, CARS } from '../../src/engine/world/casinoCars.js';
import { enclosed, hideFar, createCasinoCull } from '../../src/engine/world/casinoCull.js';
import { casinoRig, casinoBlocked, casinoCeiling } from '../../src/engine/player/casinoCamera.js';
import { casinoSeats } from '../../src/engine/world/casinoSeats.js';
import * as L from '../../src/engine/world/casinoLayout.js';

if (typeof document === 'undefined') { const noop = () => {}, c2d = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : noop), set: () => true }); globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => c2d, style: {} }) }; }

const { FLOOR, DOORS, CANOPY, VALET } = L;
const wp = (x, z, y) => ({ ...L.at(x, z), y });
const mockCtx = (col) => ({
  col, scene: new THREE.Scene(), propMat: new THREE.MeshStandardMaterial(), b: { casino: new Batch() }, glow: new Batch(), shop: new Batch(), updaters: [],
  interior: () => ({ B: new Batch(), G: new Batch() }),
});
async function models() {
  const out = {};
  for (const c of Object.values(CARS)) {
    const b = readFileSync(`public/models/luxury/${c.file}`);
    out[c.id] = prepareCar((await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '')).scene);
  }
  return out;
}

describe('the drop-off and the way in', () => {
  it('no car collider reaches into the walk from the front doors across the drop-off lane', async () => {
    const boxes = [], { plan } = planCasinoCars(7);
    placeCars({ addBox: (x, z, hx, hz, rot) => boxes.push({ x, z, hx, hz, rot }) }, plan, await models());
    expect(boxes.length).toBe(plan.length);
    const fronts = DOORS.filter((d) => /^front/.test(d.id));
    const way = { x0: Math.min(...fronts.map((d) => d.x - d.w / 2)), x1: Math.max(...fronts.map((d) => d.x + d.w / 2)), z0: 28, z1: CANOPY.z + CANOPY.d / 2 + 1 };
    for (const b of boxes) {
      const c = L.local(b.x, b.z), cs = Math.abs(Math.cos(b.rot)), sn = Math.abs(Math.sin(b.rot));
      const lx = b.hx * sn + b.hz * cs, lz = b.hx * cs + b.hz * sn;      // local half sizes (the local frame is a quarter turn of the world)
      const hit = c.x + lx > way.x0 && c.x - lx < way.x1 && c.z + lz > way.z0 && c.z - lz < way.z1;
      expect(hit, `${c.x.toFixed(1)}, ${c.z.toFixed(1)}`).toBe(false);
      for (const [px, pz] of CANOPY.columns) expect(Math.abs(px - c.x) < lx + 0.45 && Math.abs(pz - c.z) < lz + 0.45).toBe(false);
    }
  });
  it('draws the cars as instances, the car park ones in their own group that is hidden from the deck up', async () => {
    const { plan } = planCasinoCars(7), m = await models(), { group, lot } = placeCars({ addBox() {} }, plan, m);
    const meshes = (list) => list.reduce((s, p) => s + m[p.model].children.length, 0);   // one instance per car per material
    const all = []; group.traverse((o) => o.isMesh && all.push(o));
    expect(all.every((m) => m.isInstancedMesh)).toBe(true);
    expect(all.length).toBeLessThanOrEqual(20);
    expect(all.reduce((s, q) => s + q.count, 0)).toBe(meshes(plan));
    expect(lot.children.reduce((s, q) => s + q.count, 0)).toBe(meshes(plan.filter((p) => p.level === 'park')));
    console.log('car meshes', all.length, 'was', meshes(plan));
    expect(lotCarsVisible(wp(46, 60, FLOOR.park))).toBe(true);
    expect(lotCarsVisible(wp(0, -20, FLOOR.ground))).toBe(false);
    expect(lotCarsVisible({ x: 0, y: FLOOR.park, z: 0 })).toBe(false);
  });
  it('builds a desk with a collider and a sign at both valet anchors', () => {
    const boxes = [], ctx = mockCtx({ addBox: (x, z) => boxes.push([x, z]) });
    buildCasinoEntrance(ctx);
    for (const d of [VALET.desk, VALET.ticketDesk]) { const p = L.at(d.x, d.z); expect(boxes).toContainEqual([p.x, p.z]); }
    expect(ctx.scene.children.filter((o) => o.name.startsWith('casino sign VALET'))).toHaveLength(4);
    expect(ctx.b.casino.geos.length).toBeGreaterThan(20);
  });
});

describe('City 2 is not drawn from inside the closed casino', () => {
  it('enclosed(): deep inside yes; outdoors, far away and at an outside door no', () => {
    expect(enclosed({ x: 915, y: FLOOR.ground, z: -4 })).toBe(true);          // the QA spot: gaming floor
    expect(enclosed({ x: 886.5, y: 14.8, z: -31 })).toBe(true);
    expect(enclosed(wp(-14, -20, FLOOR.first))).toBe(true);
    expect(enclosed(wp(0, -40, FLOOR.park))).toBe(true);
    expect(enclosed(wp(0, 27, FLOOR.ground))).toBe(false);                    // in the centre doorway
    expect(enclosed(wp(46, 68, FLOOR.park))).toBe(false);                     // by the car park portal
    expect(enclosed(wp(0, 40, FLOOR.ground))).toBe(false);                    // forecourt
    expect(enclosed(wp(0, -20, FLOOR.roof + 5))).toBe(false);
    expect(enclosed({ x: 630, y: FLOOR.park, z: 10 })).toBe(false);           // City 2
  });
  it('hides what lies far off, keeps the casino, lights and unculled things, and puts it all back', () => {
    const scene = new THREE.Scene(), box = () => new THREE.BoxGeometry(2, 2, 2), mat = new THREE.MeshBasicMaterial();
    const chunk = (x) => new THREE.Mesh(box().translate(x, 10, 10), mat);   // world-space geometry, mesh at the origin
    const group = new THREE.Group(), cityChunk = chunk(640), casinoChunk = chunk(900); group.add(cityChunk, casinoChunk);
    const person = new THREE.Group(); person.position.set(640, 9, 10); person.add(new THREE.Mesh(box(), mat));
    const near = person.clone(); near.position.set(890, 9, 10);
    const lamps = new THREE.Group(); lamps.add(new THREE.PointLight());
    const sky = chunk(0); sky.frustumCulled = false;
    const inst = new THREE.InstancedMesh(box(), mat, 1); inst.setMatrixAt(0, new THREE.Matrix4().makeTranslation(650, 9, 0));
    scene.add(group, person, near, lamps, sky, inst); scene.updateMatrixWorld(true);
    const out = hideFar(scene);
    expect(new Set(out)).toEqual(new Set([cityChunk, person, inst]));
    for (const o of out) o.visible = true;
    const cull = createCasinoCull(scene, new Set()), deep = { x: 915, y: FLOOR.ground, z: -4 };
    cull.before(deep, { ...deep, y: deep.y + 3 }); expect(cityChunk.visible).toBe(false); expect(casinoChunk.visible).toBe(true);
    cull.after(); expect(cityChunk.visible && person.visible && inst.visible).toBe(true);
    cull.before(deep, { x: 800, y: 20, z: 0 }); expect(cityChunk.visible).toBe(true);   // camera outside: nothing hidden
  });
});

describe('casino chase camera', () => {
  const t = (p) => ({ x: p.x, y: p.y + 1.55, z: p.z });
  it('is off away from the casino and knows the ceilings', () => {
    expect(casinoRig({ pos: { x: 0, y: 8, z: 0 }, t: { x: 0, y: 9, z: 0 }, yaw: 0, pitch: 0.38, dist: 7.5, cast: () => null })).toBe(null);
    expect(casinoCeiling(t(wp(0, 60, FLOOR.ground)))).toBe(null);
    expect(casinoCeiling(t(wp(0, 36, FLOOR.ground)))).toBeCloseTo(FLOOR.ground + CANOPY.h);
    expect(casinoCeiling(t(wp(0, -20, FLOOR.ground)))).toBeLessThan(FLOOR.first);
  });
  it('never enters the canopy, the door frames or the front wall, and keeps seated Rocky out of the lens (real physics)', async () => {
    const P = await createPhysics(), ctx = mockCtx(P.col);
    buildCasino(ctx); buildCasinoSlots(ctx); P.world.step();
    const check = (pos, yaw, pitch, seated = false) => {
      const o = t(pos), cast = (d, max) => P.col.cast(o.x, o.y, o.z, d.x, d.y, d.z, max);
      const rig = casinoRig({ pos, t: o, yaw, pitch, dist: 7.5, seated, cast });
      const k = rig.free(rig.pitch), c = Math.cos(rig.pitch);
      const lens = { x: o.x + Math.sin(yaw) * c * k, y: o.y + Math.sin(rig.pitch) * k, z: o.z + Math.cos(yaw) * c * k };
      expect(casinoBlocked(lens), `${pos.x},${pos.z} yaw ${yaw} pitch ${pitch}`).toBe(false);
      return { ...lens, k, rig };
    };
    for (const pos of [wp(-14, 28.9, FLOOR.ground), wp(0, 29, FLOOR.ground), wp(0, 36, FLOOR.ground), wp(0, 46, FLOOR.ground), wp(-14, 27, FLOOR.ground)]) {
      for (let yaw = 0; yaw < 6.28; yaw += 0.4) for (const pitch of [-0.3, 0.38, 0.8, 1.3]) check(pos, yaw, pitch);
    }
    // back against the outer front wall (camera towards local -z = world +x): closer than the old 1.4 m floor instead of through it
    const wall = check(wp(-30, 28.8, FLOOR.ground), Math.PI / 2, 0.1);
    expect(L.local(wall.x, wall.z).z).toBeGreaterThan(28.3);
    const slots = casinoSeats().filter((q) => q.game === 'slot');
    expect(slots.length).toBe(120);
    for (const s of slots) {
      const c = check({ x: s.x, y: s.floor, z: s.z }, s.h + Math.PI, 0.38, true);
      expect(c.k, s.ref).toBeGreaterThan(2.2);
      expect(c.rig.shoulder).toBeGreaterThan(0);
    }
  });
});
