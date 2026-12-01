import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { lookAt, MODE_HOURS } from '../../src/engine/world/timeOfDay.js';
import { duskAmount } from '../../src/engine/world/skyLook.js';
import { LOOK2, LOOK2_U, setMap2Look, riverLook, buildSeaGeometry, seaAxis, createSeaMaterial, createMap2Fireflies, makeMap2Foliage, gradeTerrain2, GLSL_TERRAIN2 } from '../../src/engine/world/map2Look.js';

const sun = new THREE.Vector3(0.5, 0.3, 0.4).normalize(), moon = new THREE.Vector3(-0.5, 0.6, -0.4).normalize();
const at = (m) => { const E = lookAt(MODE_HOURS[m]); setMap2Look(E, sun, moon, { dusk: duskAmount(E.el) }); return { ...LOOK2, tint: LOOK2.tint.clone(), sky: LOOK2.sky.clone(), sunCol: LOOK2.sunCol.clone(), glint: LOOK2.glint.clone() }; };

describe('Map 2 look', () => {
  it('follows day / evening / night', () => {
    const d = at('day'), e = at('evening'), n = at('night');
    expect(d.dusk).toBeLessThan(0.05); expect(e.dusk).toBeGreaterThan(0.7); expect(n.night).toBe(1);
    expect(e.sky.r).toBeGreaterThan(e.sky.b); expect(n.sky.b).toBeGreaterThan(n.sky.r);
    expect(n.glint.y).toBeGreaterThan(0.2); expect(d.glint.y).toBe(0); expect(e.glint.x).toBeGreaterThan(d.glint.x);
    expect(LOOK2_U.uFlies.value).toBeGreaterThan(0.3); at('day'); expect(LOOK2_U.uFlies.value).toBe(0);
    expect(LOOK2_U.uSky.value).toBe(LOOK2.sky);   // shared by reference
  });
  it('river: dimmer at night, orange sky at evening, mist glows at evening', () => {
    const r = (m) => { at(m); return riverLook(LOOK2, { tint: new THREE.Color(), emiK: 1, skyEmi: new THREE.Color(), mist: new THREE.Color(), mistA: 1 }); };
    const d = r('day'), e = r('evening'), n = r('night');
    expect(n.tint.b).toBeLessThan(d.tint.b); expect(n.emiK).toBeLessThan(d.emiK); expect(n.mistA).toBeLessThan(d.mistA);
    expect(e.skyEmi.r).toBeGreaterThan(e.skyEmi.b); expect(n.skyEmi.b).toBeGreaterThan(n.skyEmi.r); expect(e.mistA).toBeGreaterThan(d.mistA);
  });
  it('sea geometry: faces up, fine near the coast, depth attribute', () => {
    const o = { x0: -9000, x1: 9000, z0: -9000, z1: 500, fx0: -500, fx1: 500, fz0: -700, fz1: 500, step: 12, y: 0 };
    const g = buildSeaGeometry(o, (x, z) => (z + 700) * 0.01);
    expect(g.nx).toBeGreaterThan(80); expect(seaAxis(-9000, 9000, -500, 500, 12)[0]).toBe(-9000);
    for (let t = 0; t < g.index.length; t += 3 * 997) { const [a, b, c] = [0, 1, 2].map((k) => g.index[t + k] * 3), P = g.positions, ux = P[b] - P[a], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vz = P[c + 2] - P[a + 2]; expect(uz * vx - ux * vz).toBeGreaterThan(0); }
    const far = g.depths[0]; expect(far).toBe(60);
    expect(Math.max(...g.depths)).toBeGreaterThan(5);
  });
  it('materials build and carry the grade / wind hooks', () => {
    const sea = createSeaMaterial(); expect(sea.fragmentShader).toContain('fogColor'); expect(sea.uniforms.uTint.value).toBe(LOOK2.tint); expect(sea.uniforms.uTime).toBe(LOOK2_U.uTime);
    const fl = createMap2Fireflies(40); expect(fl.geometry.attributes.aOff.count).toBe(40);
    const t = gradeTerrain2(new THREE.MeshStandardMaterial()), sh = { uniforms: {}, fragmentShader: '#include <common>\n#include <tonemapping_fragment>' };
    t.onBeforeCompile(sh); expect(sh.fragmentShader).toContain(GLSL_TERRAIN2.trim().slice(0, 20)); expect(sh.uniforms.uGRim).toBeDefined();
    const f = makeMap2Foliage(new THREE.MeshStandardMaterial({ vertexColors: true })), fs = { uniforms: {}, fragmentShader: '#include <common>\n#include <tonemapping_fragment>', vertexShader: '#include <common>\n#include <begin_vertex>' };
    f.onBeforeCompile(fs); expect(fs.uniforms.uTime).toBe(LOOK2_U.uTime); expect(fs.vertexShader).toContain('uTime'); expect(fs.fragmentShader).toContain('uFTint');
  });
});
