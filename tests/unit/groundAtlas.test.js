import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { GROUND, GCELL, FADE, TILE_M, groundRect, groundMean, groundWeights, groundFade, groundAmp, patchGround, setGroundQuality, _groundShared, _groundLoader } from '../../src/engine/world/groundAtlas.js';
import { gradeTerrain2 } from '../../src/engine/world/map2Look.js';

const lin = (hex) => new THREE.Color(hex);
const W = (hex, ny = 1, h = 10, waterY = -0.2, red = false) => { const c = lin(hex); return groundWeights(c.r, c.g, c.b, ny, h, waterY, red); };

describe('ground atlas', () => {
  it('has a valid rect table: 4 cells inside 0..1, no overlap, bleed ring left out, means in range', () => {
    const n = GROUND.cols * GROUND.rows;
    expect(n).toBe(4); expect(GROUND.names).toEqual(['grass', 'dirt', 'rock', 'sand']); expect(GROUND.means.length).toBe(n);
    expect(Object.values(GCELL).sort()).toEqual([0, 1, 2, 3]);
    const rects = [];
    for (let i = 0; i < n; i++) {
      const [u0, v0, du, dv] = groundRect(i);
      for (const v of [u0, v0, du, dv]) expect(Number.isFinite(v)).toBe(true);
      expect(u0).toBeGreaterThanOrEqual(0); expect(v0).toBeGreaterThanOrEqual(0); expect(u0 + du).toBeLessThanOrEqual(1); expect(v0 + dv).toBeLessThanOrEqual(1);
      expect(du).toBeLessThan((GROUND.cell - 2 * GROUND.pad + 0.5) / GROUND.width + 1e-9); expect(GROUND.pad).toBeGreaterThanOrEqual(4);
      for (const c of groundMean(i)) { expect(c).toBeGreaterThan(0.005); expect(c).toBeLessThan(1); }
      rects.push([u0, v0, u0 + du, v0 + dv]);
    }
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) { const A = rects[a], B = rects[b]; expect(A[2] <= B[0] || B[2] <= A[0] || A[3] <= B[1] || B[3] <= A[1]).toBe(true); }
  });

  it('weights sum to 1, are never NaN or negative, over a colour / slope / height sweep', () => {
    for (let r = 0; r <= 1; r += 0.25) for (let g = 0; g <= 1; g += 0.25) for (let b = 0; b <= 1; b += 0.25) for (const ny of [-0.2, 0.2, 0.6, 0.9, 1]) for (const h of [-5, -0.2, 0.5, 3, 30, 80]) for (const red of [false, true]) {
      const w = groundWeights(r, g, b, ny, h, -0.2, red);
      expect(w.length).toBe(4);
      let s = 0; for (const v of w) { expect(Number.isFinite(v)).toBe(true); expect(v).toBeGreaterThanOrEqual(0); s += v; }
      expect(s).toBeCloseTo(1, 6);
    }
    const bad = groundWeights(NaN, Infinity, -1, NaN, NaN); let s = 0; for (const v of bad) { expect(Number.isFinite(v)).toBe(true); s += v; } expect(s).toBeCloseTo(1, 6);
  });

  it('picks the layer from the biome: green grass, brown dirt, grey rock, pale sand; cliffs and the beach override', () => {
    expect(W(0x5d8a3c)[GCELL.GRASS]).toBeGreaterThan(0.9);
    expect(W(0x2c5f2a)[GCELL.GRASS]).toBeGreaterThan(0.9);                       // jungle green
    expect(W(0x7a5a38)[GCELL.DIRT]).toBeGreaterThan(0.8);                        // soil
    expect(W(0x77705f)[GCELL.ROCK]).toBeGreaterThan(0.5);                        // grey rock
    expect(W(0xd8c58f)[GCELL.SAND]).toBeGreaterThan(0.8);                        // pale sand
    expect(W(0x5d8a3c, 0.3)[GCELL.ROCK]).toBeGreaterThan(0.9);                   // a steep slope is rock even if green
    expect(W(0x5d8a3c, 1)[GCELL.ROCK]).toBeLessThan(0.05);
    expect(W(0x5d8a3c, 1, -0.1)[GCELL.SAND]).toBeGreaterThan(W(0x5d8a3c, 1, 10)[GCELL.SAND] + 0.3);   // height at the water line: sand
    expect(W(0x7a5a38, 1, 30.3, 30)[GCELL.SAND]).toBeGreaterThan(0.8);           // Map 2 beach (water level 30)
    expect(W(0xc9693a, 1, 80, 30, true)[GCELL.ROCK]).toBeGreaterThan(0.8);       // Map 2 red mesa
    expect(W(0xc9693a, 1, 80, 30, false)[GCELL.ROCK]).toBeLessThan(0.1);         // (Map 1: orange-brown is just soil)
    expect(W(0xd8c58f, 1, 80, 30, true)[GCELL.SAND]).toBeGreaterThan(0.6);       // pale sand stays sand in Map 2
  });

  it('distance fade: full detail near, flat beyond the far distance, monotonic, no NaN', () => {
    expect(groundFade(0)).toBe(1); expect(groundFade(FADE[0])).toBe(1); expect(groundFade(FADE[1])).toBe(0); expect(groundFade(5000)).toBe(0);
    let prev = 1; for (let d = 0; d <= 400; d += 10) { const f = groundFade(d); expect(f).toBeLessThanOrEqual(prev + 1e-9); expect(f).toBeGreaterThanOrEqual(0); prev = f; }
    expect(groundFade(NaN)).toBe(0); expect(FADE[0]).toBeGreaterThanOrEqual(150); expect(FADE[1]).toBeLessThanOrEqual(250); expect(TILE_M).toBeGreaterThanOrEqual(6); expect(TILE_M).toBeLessThanOrEqual(10);
  });

  it('snow keeps less detail than grass', () => {
    expect(groundAmp(0.9, 0.9, 0.92)).toBeLessThan(0.5); expect(groundAmp(0.1, 0.3, 0.05)).toBe(1);
  });

  it('patchGround hooks the terrain shaders; stubs without the hooks are left alone; quality switch', () => {
    _groundLoader.loader = null;                                                  // (no image loading in tests)
    const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <tonemapping_fragment>' };
    expect(patchGround(sh, { waterY: 30, red: true })).toBe(true);
    expect(sh.fragmentShader).toContain('textureGrad'); expect(sh.fragmentShader).toContain('#include <tonemapping_fragment>'); expect(sh.vertexShader).toContain('vGW =');
    expect(sh.fragmentShader).toContain('#define GND_WY 30.00'); expect(sh.fragmentShader).not.toContain('NaN');
    expect(Object.keys(sh.uniforms)).toEqual(expect.arrayContaining(['uGndMap', 'uGRects', 'uGMeans', 'uGndTex', 'uGndTri', 'uGndFade']));
    expect(sh.uniforms.uGRects.value.length).toBe(4);
    const stub = { uniforms: {}, fragmentShader: '#include <common>\n#include <tonemapping_fragment>' };
    expect(patchGround(stub)).toBe(false); expect(stub.fragmentShader).not.toContain('textureGrad');
    setGroundQuality('low'); expect(_groundShared.uGndTex.value).toBe(0);
    setGroundQuality('medium'); expect(_groundShared.uGndTex.value).toBe(1); expect(_groundShared.uGndTri.value).toBe(0);
    setGroundQuality('high'); expect(_groundShared.uGndTri.value).toBe(1);
  });

  it('the Map 2 terrain material keeps its grade and adds the splat; draw state is unchanged (one material, no extra passes)', () => {
    const m = gradeTerrain2(new THREE.MeshStandardMaterial({ vertexColors: true })), sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <tonemapping_fragment>' };
    m.onBeforeCompile(sh, null);
    expect(sh.fragmentShader).toContain('wallDark'.length ? 'uGRim' : ''); expect(sh.fragmentShader).toContain('textureGrad'); expect(sh.fragmentShader).toContain('#define GND_WY 30.00');
    expect(m.polygonOffset).toBe(false); expect(m.transparent).toBe(false);
  });
});
