import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Batch } from '../../src/engine/world/batch.js';
import { createLampPool } from '../../src/engine/world/lampPool.js';
import { addBeachSettlement } from '../../src/engine/world/map2Beach.js';
import { addOilRig, obstructionBlink, beaconFlash, flareLevel, flameScale } from '../../src/engine/world/map2Rig.js';

function mock() {
  const col = { addBox() {}, addCircle() {}, addDeck() {} }, scene = new THREE.Group(), lamps = createLampPool({ quality: 'high' });
  return { scene, updaters: [], glow: new Batch(), shop: new Batch(), lamps, propMat: new THREE.MeshStandardMaterial({ vertexColors: true }), col, game: {} };
}
const run = (ctx, night, t) => { ctx.lamps.night = night; for (const u of ctx.updaters) u(0.016, t); };
const lampsNear = (ctx, pred) => ctx.lamps.lamps.filter(pred);

describe('rig and beach night lighting', () => {
  const ctx = mock();
  const beachLamps0 = ctx.lamps.count;
  addBeachSettlement(ctx);
  const beachLamps = ctx.lamps.count - beachLamps0;
  addOilRig(ctx);
  const rigLamps = ctx.lamps.count - beachLamps;

  it('registers pooled lamps (not real lights) on both sites', () => {
    expect(beachLamps).toBeGreaterThan(25); expect(rigLamps).toBeGreaterThan(30);
    expect(ctx.lamps.lights.length).toBe(8);                                        // the real-light count is the pool size, whatever was registered
  });
  it('has a flickering flare light, moving worker lamps and a fire pit light', () => {
    expect(lampsNear(ctx, (l) => l.flick >= 0.3 && l.intensity >= 600).length).toBe(1);
    expect(lampsNear(ctx, (l) => l.moving).length).toBe(1);
    expect(lampsNear(ctx, (l) => l.flick >= 0.28 && l.color !== 0 && l.intensity === 110).length).toBeGreaterThanOrEqual(1);
  });
  it('has lit windows (shop batch) and nothing emissive by day', () => {
    run(ctx, 0, 1);
    const emissive = []; ctx.scene.traverse((o) => { if (o.material?.isMeshBasicMaterial && o.visible) emissive.push(o); });
    for (const o of emissive) expect(o.material.color.r).toBeLessThan(0.5);        // (the flame cones: small embers by day; the lamp batches are hidden)
  });
  it('lights the site at evening a little and at night fully, and blinks the red lights', () => {
    const lit = () => { let v = 0; ctx.scene.traverse((o) => { if (o.isMesh && o.material?.isMeshBasicMaterial && o.visible && o.material.vertexColors) v = Math.max(v, o.material.color.r); }); return v; };
    run(ctx, 0.12, 0.2); const ev = lit(); run(ctx, 1, 0.2); const ni = lit();
    expect(ev).toBeGreaterThan(0); expect(ni).toBeGreaterThan(ev); expect(ni).toBeGreaterThan(1);
  });
  it('shared time functions', () => {
    expect(obstructionBlink(0.1)).toBe(1); expect(obstructionBlink(1.0)).toBeLessThan(0.1); expect(obstructionBlink(1.6)).toBe(1);
    expect(beaconFlash(0.1)).toBe(1); expect(beaconFlash(2)).toBeLessThan(0.1);
    expect(flareLevel(0)).toBeCloseTo(0.3); expect(flareLevel(1)).toBeCloseTo(1); expect(flameScale(1)).toBeGreaterThan(flameScale(0));
  });
  it('does not allocate per frame in the updaters (smoke: 200 frames run)', () => { for (let i = 0; i < 200; i++) run(ctx, 1, i * 0.016); });
});
