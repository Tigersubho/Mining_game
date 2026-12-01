import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Batch } from '../../src/engine/world/batch.js';
import { createNightLights, runwayK, lampK, blink, flashK } from '../../src/engine/world/map2NightLights.js';
import { airlinerModel, jetModel, setPlaneNight, planeLandingLight } from '../../src/engine/world/map2Planes.js';
import { highwayLampZs, addMap2RoadLights, NIGHT_ROAD } from '../../src/engine/world/map2Roads.js';
import { ROAD2 } from '../../src/engine/world/map2Terrain.js';

const mkCtx = () => { const added = []; return { added, col: { addBox: () => 1, addCircle: () => 1 }, scene: new THREE.Group(), updaters: [], propMat: new THREE.MeshStandardMaterial({ vertexColors: true }), glow: new Batch(), shop: new Batch(), lamps: { night: 0, add: (o) => { added.push(o); return o; } }, game: { fleet: { spawnStatic: () => ({}), vehicles: [] } } }; };
const run = (ctx, t = 0) => { for (const u of ctx.updaters) u(0.1, t); };

describe('night light curves', () => {
  it('runway lights: off by day, fully on from EVENING; lamps full by NIGHT', () => {
    expect(runwayK(0)).toBe(0); expect(runwayK(0.18)).toBe(1); expect(lampK(0)).toBe(0); expect(lampK(1)).toBe(1); expect(lampK(0.12)).toBeGreaterThan(0.3);
  });
  it('blink is a 0/1 square wave and the flash obeys the day', () => {
    expect([blink(0), blink(0.6), blink(1.2)]).toEqual([1, 0, 1]); expect(flashK(0, 0)).toBe(0); expect(flashK(1, 0)).toBe(1); expect(flashK(1, 0.7)).toBe(0); expect(blink(-0.2, 1, 0.5)).toBe(0);
  });
});

describe('createNightLights', () => {
  it('one mesh and one Points per group, dark by day, bright at night, no extra draw calls when it blinks', () => {
    const ctx = mkCtx(), NL = createNightLights(ctx), g = NL.group('t', { base: 0.1, gain: 1.4, k: runwayK });
    for (let i = 0; i < 20; i++) g.box(i, 0, 0, 1, 1, 1, 0xffffff, 2);
    NL.pool(0, 0, 0, 10); NL.finish();
    const meshes = []; ctx.scene.traverse((o) => { if (o.isMesh || o.isPoints) meshes.push(o); });
    expect(meshes.length).toBe(3);                                  // lights, glow sprites, pools
    run(ctx, 0); expect(g.mat.color.r).toBeCloseTo(0.1); expect(g.points.visible).toBe(false);
    ctx.lamps.night = 1; run(ctx, 0); expect(g.mat.color.r).toBeCloseTo(1.4); expect(g.points.visible).toBe(true); expect(g.uni.uK.value).toBe(1);
    expect(NL.poolMesh.visible).toBe(true);
  });
  it('lamps go to the shared pool and a bare ctx (no pool) does not throw', () => {
    const ctx = mkCtx(), NL = createNightLights(ctx); NL.lamp({ x: 1, y: 2, z: 3 }); expect(ctx.added.length).toBe(1);
    const bare = { scene: new THREE.Group(), updaters: [] }, N2 = createNightLights(bare); expect(N2.lamp({ x: 0, y: 0, z: 0 })).toBeNull(); N2.finish(); run(bare);
  });
  it('the updater does not run while the map is hidden', () => {
    const ctx = mkCtx(), NL = createNightLights(ctx), g = NL.group('h', { k: runwayK }); g.box(0, 0, 0, 1, 1, 1, 0xffffff); NL.finish(); ctx.lamps.night = 1; ctx.scene.visible = false; const n = NL.tickCount; run(ctx); expect(NL.tickCount).toBe(n);
  });
});

describe('aircraft night look', () => {
  it('both models carry lit windows and a landing light that shows only in the dark', () => {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true });
    for (const make of [airlinerModel, jetModel]) {
      const m = make(mat); expect(m.userData.windows).toBeTruthy(); expect(m.userData.landing).toBeTruthy();
      setPlaneNight(0); planeLandingLight(m, true); expect(m.userData.landing.visible).toBe(false);
      setPlaneNight(1); planeLandingLight(m, true); expect(m.userData.landing.visible).toBe(true); planeLandingLight(m, false); expect(m.userData.landing.visible).toBe(false);
    }
    setPlaneNight(0);
  });
});

describe('road lights', () => {
  it('highway lamps follow the dressing (14 + 32 k from the tunnel end) down to the airbase', () => {
    const zs = highwayLampZs(); expect(zs.length).toBeGreaterThan(20);
    zs.forEach((z) => { expect(z).toBeLessThan(ROAD2.z0 - NIGHT_ROAD.lampFrom + 1); expect(z).toBeGreaterThan(ROAD2.z1); expect((ROAD2.z0 - z - 14) % 32).toBe(0); });
  });
  it('registers two pooled lamps per station and builds posts; dark by day', () => {
    const ctx = mkCtx(), NL = addMap2RoadLights(ctx);
    expect(ctx.added.length).toBeGreaterThanOrEqual(highwayLampZs().length * 2); expect(ctx.added.length).toBeLessThan(200);
    run(ctx); const posts = NL.groups.find((g) => g.name === 'road posts'); expect(posts.mat.color.r).toBeLessThan(1); ctx.lamps.night = 1; run(ctx); expect(posts.mat.color.r).toBeCloseTo(1.6);
  });
});

describe('airbase lights', () => {
  it('builds the airfield lights, keeps the lamp count modest and the lights on from evening', async () => {
    const { addAirbase } = await import('../../src/engine/world/map2Airbase.js'), ctx = mkCtx();
    addAirbase(ctx); const NL = ctx.airbaseLights, g = (n) => NL.groups.find((x) => x.name === n);
    expect(g('runway lights').count).toBeGreaterThan(150); expect(g('taxiway lights').count).toBeGreaterThan(80); expect(ctx.added.length).toBeLessThan(80); expect(ctx.added.length).toBeGreaterThan(15);
    expect(ctx.shop.geos.length).toBeGreaterThan(20);
    run(ctx, 0); expect(g('runway lights').mat.color.r).toBeLessThan(0.2);
    ctx.lamps.night = 0.2; run(ctx, 0.2); expect(g('runway lights').mat.color.r).toBeGreaterThan(1.3); expect(g('mast lights').mat.color.r).toBeGreaterThan(0.2);
    ctx.lamps.night = 1; for (let i = 0; i < 40; i++) run(ctx, i * 0.1);                                  // (flashing groups never throw; beacon turns)
    expect(g('flashing lights').count).toBeGreaterThan(2);
  });
});
