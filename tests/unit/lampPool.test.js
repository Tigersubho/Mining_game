import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LampPool, lampOnFactor, POOL_SIZE } from '../../src/engine/world/lampPool.js';
import { windowLit, windowGlow, patchWindowMaterial, applyNightLook } from '../../src/engine/world/windowLight.js';
import { Batch, Flats } from '../../src/engine/world/batch.js';
import { buildCity } from '../../src/engine/world/city.js';
import { buildCity2 } from '../../src/engine/world/city2.js';
import { CITY2 } from '../../src/engine/config.js';

if (typeof document === 'undefined') { const noop = () => {}, c2d = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' ? () => ({ addColorStop: noop }) : noop), set: () => true }); globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => c2d, style: {} }) }; }

const row = (n, gap = 10) => Array.from({ length: n }, (_, i) => ({ x: i * gap, y: 6, z: 0 }));
const mk = (n, o = {}) => { const p = new LampPool(); for (const l of row(n)) p.add({ ...l, onAt: 0.05, ...o }); return p; };
const step = (p, cam, night = 1, frames = 30, dt = 0.05) => { for (let i = 0; i < frames; i++) p.update(dt, cam, night); };
const vis = (p) => p.lights.filter((l) => l.visible).length;
const on = (p) => p.lights.filter((l) => l.intensity > 0.5).length;

describe('lamp pool: the nearest few lamps get the real lights', () => {
  it('assigns the 8 nearest lamps at night, with a fixed number of lights', () => {
    const p = mk(40); step(p, { x: 0, y: 1.6, z: 0 });
    const got = p.assignment().filter((i) => i >= 0).sort((a, b) => a - b);
    expect(got).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(p.lights.length).toBe(POOL_SIZE.high); expect(vis(p)).toBe(8);
    for (const l of p.lights) expect(l.intensity).toBeGreaterThan(30);
  });
  it('is stable: a small move does not reshuffle the slots', () => {
    const p = mk(40); step(p, { x: 0, y: 1.6, z: 0 }); const a = p.assignment();
    step(p, { x: 4, y: 1.6, z: 0 }, 1, 10); expect(p.assignment()).toEqual(a);
  });
  it('moves a light only after it has faded out, and fades in at the new lamp (no pop)', () => {
    const p = mk(40); step(p, { x: 0, y: 1.6, z: 0 });
    const cam = { x: 300, y: 1.6, z: 0 }; let maxJump = 0, prev = p.lights.map((l) => l.intensity);
    for (let i = 0; i < 80; i++) {
      p.update(0.05, cam, 1);
      p.lights.forEach((l, s) => { maxJump = Math.max(maxJump, Math.abs(l.intensity - prev[s])); });
      prev = p.lights.map((l) => l.intensity);
    }
    expect(p.assignment().filter((i2) => i2 >= 26 && i2 <= 33).length).toBe(8); expect(maxJump).toBeLessThan(70 * 0.5);   // never more than half the brightness in one 50 ms step
  });
  it('lights are off by day and in caves, and not on before their onAt', () => {
    const p = mk(10), c = { x: 0, y: 1, z: 0 }; step(p, c, 0, 20);
    expect(p.lights.every((l) => l.intensity === 0)).toBe(true);
    step(p, c, 1, 40); expect(on(p)).toBe(8);
    for (let i = 0; i < 80; i++) p.update(0.05, c, 1, { cave: 1 });
    expect(on(p)).toBe(0); expect(vis(p)).toBe(8);                      // (off = intensity 0, the light count in the scene never changes)
    const q = mk(5, { onAt: 0.5 }); step(q, c, 0.3); expect(q.lights.every((l) => l.intensity === 0)).toBe(true);
    expect(lampOnFactor(0.3, 0.05)).toBe(1); expect(lampOnFactor(0.05, 0.05)).toBe(0); expect(lampOnFactor(0.125, 0.05)).toBeCloseTo(0.5, 5);
  });
  it('quality: low = 3 lights and no glow sprites, medium 5, high 8; the governor halves them', () => {
    const c = { x: 0, y: 1, z: 0 }, p = mk(40);
    p.setQuality('low'); step(p, c, 1, 40); expect(on(p)).toBe(3); expect(vis(p)).toBe(8); expect(p.uni.uMaxPx.value).toBe(0); expect(p.points.visible).toBe(false);
    p.setQuality('medium'); step(p, c, 1, 40); expect(on(p)).toBe(5); expect(p.uni.uMaxPx.value).toBe(64); expect(p.points.visible).toBe(true);
    p.setQuality('high', 2); expect(p.uni.uMaxPx.value).toBe(96); step(p, c, 1, 60); expect(p.lights.filter((l) => l.visible && l.intensity > 1).length).toBe(4);
  });
  it('street lamps reach further than nominal and get a ground glow; other lamps do not', () => {
    const p = new LampPool(); const st = p.add({ x: 0, y: 6, z: 0, intensity: 70, range: 16 }), sh = p.add({ x: 5, y: 3, z: 0, intensity: 22, range: 9, prio: 2, onAt: 0.08 }), cv = p.add({ x: 9, y: 3, z: 0, cave: true, intensity: 60 });
    expect(st.street).toBe(true); expect(st.intensity).toBeGreaterThan(70); expect(st.range).toBeGreaterThan(16); expect(st.gnd).toBeGreaterThan(0);
    expect(sh.street).toBe(false); expect(sh.intensity).toBe(22); expect(sh.range).toBe(9); expect(cv.street).toBe(false);
    const c = { x: 0, y: 1, z: 0 }; p.update(0.05, c, 1); expect(p.ground).toBeTruthy(); expect(p.ground.visible).toBe(true);
    p.update(0.05, c, 0); expect(p.ground.visible).toBe(false); p.update(0.05, c, 1, { cave: 1 }); expect(p.ground.visible).toBe(false);
    p.setQuality('low'); p.update(0.05, c, 1); expect(p.ground.visible).toBe(false);
  });
  it('the number of real lights never changes: the governor and lamps turning off only set intensity 0', () => {
    const p = mk(40), c = { x: 0, y: 1, z: 0 }; step(p, c, 1, 40); const n = vis(p); expect(n).toBe(8);
    p.setQuality('high', 2); step(p, c, 1, 60); expect(vis(p)).toBe(n); expect(on(p)).toBe(4);
    step(p, c, 0, 60); expect(vis(p)).toBe(n); expect(on(p)).toBe(0);
  });
  it('every lamp gets a glow sprite (one Points draw); lamps added late are picked up', () => {
    const p = mk(25), c = { x: 0, y: 1, z: 0 }; p.update(0.05, c, 1);
    expect(p.points.geometry.attributes.position.count).toBe(25); expect(p.group.children.filter((o) => o.isPoints && o.name === 'lampGlow').length).toBe(1);
    p.add({ x: 5, y: 6, z: 5 }); p.update(0.05, c, 1); expect(p.points.geometry.attributes.position.count).toBe(26);
  });
  it('does not allocate in the frame update (selection reuses typed arrays)', () => {
    const p = mk(300), c = { x: 0, y: 1, z: 0 }; step(p, c); const b = p.best, d = p.bestD, s = p.slotLamp; step(p, { x: 500, y: 1, z: 0 }, 1, 20);
    expect(p.best).toBe(b); expect(p.bestD).toBe(d); expect(p.slotLamp).toBe(s);
  });
});

describe('lit windows: a share of them, driven by the night level', () => {
  it('none by day, about a third at evening, about two thirds at night', () => {
    expect(windowLit(0)).toBe(0); expect(windowGlow(0)).toBe(0);
    expect(windowLit(0.19)).toBeGreaterThan(0.28); expect(windowLit(0.19)).toBeLessThan(0.38);
    expect(windowLit(1)).toBeGreaterThan(0.6); expect(windowLit(1)).toBeLessThan(0.75);
    expect(windowGlow(0.19)).toBeGreaterThan(1);
  });
  it('the material is patched (per-window hash, per-building seed) and applyNightLook drives it', () => {
    const m = new THREE.MeshStandardMaterial({ emissive: 0xffffff }), u = patchWindowMaterial(m);
    const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <emissivemap_fragment>' };
    m.onBeforeCompile(sh);
    expect(sh.uniforms.uWinLit).toBe(u); expect(sh.vertexShader).toContain('aSeed'); expect(sh.fragmentShader).toContain('wHash'); expect(sh.fragmentShader).not.toContain('#include <emissivemap_fragment>');
    const w = { windowMat: m, shopMat: new THREE.MeshBasicMaterial(), glowMat: new THREE.MeshBasicMaterial() };
    applyNightLook(w, 1); expect(m.emissiveIntensity).toBeGreaterThan(1); expect(u.value).toBeGreaterThan(0.6); expect(w.shopMat.color.r).toBeCloseTo(1, 3); expect(w.glowMat.color.r).toBeCloseTo(1, 3);
    applyNightLook(w, 0); expect(m.emissiveIntensity).toBe(0); expect(u.value).toBe(0); expect(w.shopMat.color.r).toBeLessThan(0.3); expect(w.glowMat.color.r).toBeLessThan(0.8);
  });
  it('every building of a UV batch carries its own seed', () => {
    const b = new Batch({ uv: true }); b.box(0, 0, 0, 1, 1, 1, 0xffffff); b.box(5, 0, 0, 1, 1, 1, 0xffffff);
    const a = b.build(new THREE.MeshBasicMaterial()).geometry.attributes.aSeed.array, n = a.length / 2;
    expect(new Set(a.slice(0, n)).size).toBe(1); expect(new Set(a.slice(n)).size).toBe(1); expect(a[0]).not.toBe(a[n]);
  });
});

describe('both cities register their lamps', () => {
  const bare = () => {
    const pool = new LampPool(), glow = new Batch(), shop = new Batch(); glow.lamps = pool;
    const col = new Proxy({ dyn: { add() {} } }, { get: (t, k) => t[k] ?? (() => {}) });
    return { pool, shop, ctx: { scene: { add() {} }, col, b: { city: new Batch(), city2: new Batch(), hub: new Batch() }, buildings: new Batch({ uv: true }), glow, shop, lamps: pool, flats: { road: new Flats(), walk: new Flats(), mark: new Flats() }, windowMat: {}, updaters: [], interiorList: [], interior: () => ({ B: new Batch(), G: new Batch() }) } };
  };
  it('City 1: street lamps along every street, and lit shop fronts', () => {
    const { ctx, pool, shop } = bare(); buildCity(ctx);
    expect(pool.count).toBeGreaterThan(110);
    expect(pool.lamps.filter((l) => l.onAt <= 0.05 && l.intensity >= 40).length).toBeGreaterThan(80);
    expect(pool.lamps.filter((l) => l.prio >= 2).length).toBeGreaterThan(20);                 // shop-front lamps
    expect(shop.geos.length).toBeGreaterThan(40);
    for (const l of pool.lamps) { expect(Number.isFinite(l.x + l.y + l.z)).toBe(true); expect(l.range).toBeGreaterThan(0); }
  });
  it('City 2 (Guwahati): lamps, porch lights, sign lights and lit windows all around the town', () => {
    const { ctx, pool, shop } = bare(); buildCity2(ctx);
    expect(pool.count).toBeGreaterThan(100);
    expect(pool.lamps.filter((l) => Math.hypot(l.x - CITY2.x, l.z - CITY2.z) < 250).length).toBeGreaterThan(80);
    expect(pool.lamps.filter((l) => l.intensity >= 40).length).toBeGreaterThan(40);          // street + lot lamps
    expect(pool.lamps.filter((l) => l.prio >= 1.8).length).toBeGreaterThan(30);               // signs and porches
    expect(shop.geos.length).toBeGreaterThan(20);
  });
});
