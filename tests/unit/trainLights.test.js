import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LampPool, flickerAt } from '../../src/engine/world/lampPool.js';
import { railLit, createTrainLook, createFlames } from '../../src/engine/world/railLights.js';
import { createRailLife, TRAIN } from '../../src/engine/agents/train.js';
import { buildRailway, VILLAGE } from '../../src/engine/world/railwayBuild.js';
import { RAIL } from '../../src/engine/world/railway.js';
import { Batch, Flats } from '../../src/engine/world/batch.js';

if (typeof document === 'undefined') { const noop = () => {}, c2d = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' ? () => ({ addColorStop: noop }) : noop), set: () => true }); globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => c2d, style: {} }) }; }

const EVENING = 0.18;
const col = new Proxy({}, { get: () => () => {} });
const railCtx = () => { const lamps = new LampPool(), scene = new THREE.Group(); return { lamps, scene, ctx: { scene, col, lamps, glow: new Batch(), shop: new Batch(), b: { rail: new Batch() }, flats: { road: new Flats(), walk: new Flats(), mark: new Flats() }, updaters: [] } }; };

describe('railLit: how on the train / fire / lanterns are', () => {
  it('is 0 by day, about a quarter at EVENING, 1 at NIGHT, monotonic', () => {
    expect(railLit(0)).toBe(0); expect(railLit(EVENING)).toBeGreaterThan(0.18); expect(railLit(EVENING)).toBeLessThan(0.42); expect(railLit(1)).toBe(1);
    let prev = 0; for (let n = 0; n <= 1; n += 0.05) { const v = railLit(n); expect(v).toBeGreaterThanOrEqual(prev); prev = v; }
  });
  it('flickerAt stays within -1..1 and moves', () => { let lo = 9, hi = -9; for (let t = 0; t < 20; t += 0.05) { const f = flickerAt(t, 1.3); lo = Math.min(lo, f); hi = Math.max(hi, f); } expect(lo).toBeGreaterThanOrEqual(-1); expect(hi).toBeLessThanOrEqual(1); expect(hi - lo).toBeGreaterThan(0.6); });
  it('the train look: glass is dark by day, warm and bright at night; beam off by day', () => {
    const l = createTrainLook(); l.set(0); const day = l.lit.color.r; expect(l.cone.color.r).toBe(0); expect(l.uni.uK.value).toBe(0);
    l.set(EVENING); const ev = l.lit.color.r; l.set(1); expect(l.lit.color.r).toBe(1); expect(day).toBeLessThan(ev); expect(ev).toBeLessThan(1); expect(l.cone.color.r).toBeGreaterThan(0); expect(l.uni.uK.value).toBe(1);
  });
  it('flames: small by day, larger and varying at night', () => {
    const f = createFlames(0, 0, 0); f.update(1, 0); const d = f.flames[0].scale.y; let lo = 9, hi = 0; for (let t = 0; t < 10; t += 0.1) { f.update(t, 1); lo = Math.min(lo, f.flames[0].scale.y); hi = Math.max(hi, f.flames[0].scale.y); }
    expect(hi).toBeGreaterThan(lo); expect(hi).toBeGreaterThan(d);
  });
});

describe('the train at night', () => {
  const make = () => { const lamps = new LampPool(), scene = new THREE.Scene(), obs = { x: 0, z: 0 }, life = createRailLife({ scene, material: new THREE.MeshBasicMaterial({ vertexColors: true }), observer: obs, lamps }); return { life, lamps, scene }; };
  it('has lit parts, a headlight beam and sprites on the engine, rear lamps on the last coach, all following setNight', () => {
    const { life } = make(), eng = life.cars[2], c0 = life.cars[0];
    expect(life.cars.every((c) => c.g.getObjectByName('trainLit'))).toBe(true);
    expect(eng.cone).toBeTruthy(); expect(eng.glow).toBeTruthy(); expect(c0.glow).toBeTruthy(); expect(life.cars[1].glow).toBeUndefined();
    life.setNight(0); expect(eng.cone.visible).toBe(false); expect(eng.glow.visible).toBe(false); expect(life.look.uni.uK.value).toBe(0);
    life.setNight(1); expect(eng.cone.visible).toBe(true); expect(c0.glow.visible).toBe(true); expect(life.look.lit.color.r).toBe(1); expect(life.look.cone.color.r).toBeGreaterThan(0);
  });
  it('keeps the same cars and dwell, and the lights add only a few draw calls per car (body + lit mesh + beam / sprites)', () => {
    const { life } = make(); for (const c of life.cars) expect(c.g.children.length).toBeLessThanOrEqual(c.kind === 'engine' ? 4 : 3);
    expect(TRAIN.dwell).toBe(20);
  });
  it('registers moving pool lamps (headlight + a window spill per coach) that follow the cars, with no glow sprite of their own', () => {
    const { life, lamps } = make(); const mv = lamps.lamps.filter((l) => l.moving); expect(mv.length).toBe(3); for (const l of mv) expect(l.size).toBe(0);
    life.update(0.1); const eng = life.cars[2], p = eng.g.position;
    expect(Math.hypot(eng.lamp.x - p.x, eng.lamp.z - p.z)).toBeGreaterThan(5); expect(Math.hypot(eng.lamp.x - p.x, eng.lamp.z - p.z)).toBeLessThan(12);
    const cam = { x: p.x, y: p.y + 2, z: p.z }; for (let i = 0; i < 40; i++) lamps.update(0.05, cam, 1);
    expect(lamps.lights.some((L) => L.visible && L.intensity > 20)).toBe(true);
    life.update(30); const q = life.cars[2].g.position; for (let i = 0; i < 4; i++) lamps.update(0.05, { x: q.x, y: 5, z: q.z }, 1);
    const slot = eng.lamp.slot; if (slot >= 0) expect(lamps.lights[slot].position.distanceTo(new THREE.Vector3(eng.lamp.x, eng.lamp.y, eng.lamp.z))).toBeLessThan(0.01);
  });
  it('the village fire pit exists at the village, and flickers', () => {
    const { life } = make(); expect(life.fire.group.position.x).toBeCloseTo(VILLAGE.x); life.setNight(1); const a = life.fire.flames[0].scale.y; life.update(0.13); life.update(0.13); expect(life.fire.flames[0].scale.y).not.toBe(a);
  });
  it('no lamp pool is needed (lamps = null): it still builds and updates', () => { const scene = new THREE.Scene(); const life = createRailLife({ scene, material: new THREE.MeshBasicMaterial(), observer: null }); life.update(0.1); life.setNight(1); });
});

describe('the stations and the jungle village register their lamps', () => {
  it('platform lamps, sign lamps, ticket-hall light, tunnel portal lamps, hut lanterns and the flickering fire', () => {
    const { ctx, lamps } = railCtx(); buildRailway(ctx);
    expect(lamps.lamps.length).toBeGreaterThanOrEqual(9 + 6 + 3 + 8 + 9 + 1);
    const fire = lamps.lamps.filter((l) => l.flick > 0.2 && l.intensity >= 100); expect(fire.length).toBe(1); expect(Math.hypot(fire[0].x - VILLAGE.x, fire[0].z - VILLAGE.z)).toBeLessThan(0.5); expect(fire[0].onAt).toBeLessThan(0.05);
    for (const st of RAIL.stations) expect(lamps.lamps.filter((l) => Math.hypot(l.x - st.x, l.z - st.z) < st.half + 12).length).toBeGreaterThanOrEqual(6);
    const huts = lamps.lamps.filter((l) => VILLAGE.huts.some((h) => Math.hypot(l.x - h.x, l.z - h.z) < 4 && l.intensity < 30)); expect(huts.length).toBeGreaterThanOrEqual(9);
  });
  it('is fine without a lamp pool or a shop batch (bare ctx)', () => { const { ctx } = railCtx(); delete ctx.lamps; delete ctx.shop; expect(() => buildRailway(ctx)).not.toThrow(); });
  it('the pool lamps are all off by day and the fire is on from dusk (EVENING) and flickers', () => {
    const { ctx, lamps } = railCtx(); buildRailway(ctx); const f = lamps.lamps.find((l) => l.flick > 0.2 && l.intensity >= 100);
    const cam = { x: VILLAGE.x + 4, y: VILLAGE.y + 2, z: VILLAGE.z };
    for (let i = 0; i < 20; i++) lamps.update(0.05, cam, 0); expect(lamps.lights.every((L) => !L.visible || L.intensity === 0)).toBe(true);
    const seen = []; for (let i = 0; i < 120; i++) { lamps.update(0.05, cam, EVENING); if (f.slot >= 0 && i > 60) seen.push(lamps.lights[f.slot].intensity); }
    expect(f.slot).toBeGreaterThanOrEqual(0); expect(Math.max(...seen)).toBeGreaterThan(Math.min(...seen) + 1);
  });
});

describe('Map 2 villages register their lamps and light windows through the shared pool', () => {
  it('lamps, house porch lights, fire pits with flicker, lit windows in the shop batch', async () => {
    const { addMap2Villages } = await import('../../src/engine/world/map2Villages.js');
    const lamps = new LampPool(), scene = new THREE.Group(), shop = new Batch();
    const ctx = { scene, updaters: [], lamps, shop, glow: new Batch(), propMat: new THREE.MeshStandardMaterial({ vertexColors: true }), col: { addBox: () => {}, addCircle: () => {} } };
    const api = addMap2Villages(ctx);
    expect(api.villages.length).toBe(2); expect(lamps.lamps.length).toBeGreaterThanOrEqual(35);
    const fires = lamps.lamps.filter((l) => l.flick > 0.2 && l.intensity >= 100); expect(fires.length).toBe(2);
    expect(shop.build(new THREE.MeshBasicMaterial({ vertexColors: true }))).toBeTruthy();
    lamps.night = 1; for (let i = 0; i < 20; i++) for (const u of ctx.updaters) u(0.1, i * 0.1);
    expect(scene.children.filter((c) => c.isGroup).length).toBeGreaterThanOrEqual(2);
  });
});
