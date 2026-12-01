import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { ATLAS, CELL, TILE_M, cellRect, cellMean, roadUV, setRoadAttrs, getRoadMaterial, setRoadQuality, _roadShared, walkCell, routeCell, cellRepeat } from '../../src/engine/world/roadAtlas.js';
import { Batch, Flats } from '../../src/engine/world/batch.js';
import { buildBridges } from '../../src/engine/world/roads.js';
import { updateGrade, GRADE_U } from '../../src/engine/world/skyLook.js';

describe('road atlas', () => {
  it('has a valid rect table: every cell inside 0..1, no overlap, the pad ring left out', () => {
    const n = ATLAS.cols * ATLAS.rows;
    expect(ATLAS.names.length).toBe(n); expect(ATLAS.means.length).toBe(n);
    const rects = [];
    for (let i = 0; i < n; i++) {
      const [u0, v0, du, dv] = cellRect(i);
      for (const v of [u0, v0, du, dv]) expect(Number.isFinite(v)).toBe(true);
      expect(u0).toBeGreaterThanOrEqual(0); expect(v0).toBeGreaterThanOrEqual(0); expect(u0 + du).toBeLessThanOrEqual(1); expect(v0 + dv).toBeLessThanOrEqual(1);
      const cellW = ATLAS.cell / ATLAS.width; expect(du).toBeLessThan(cellW - (2 * ATLAS.pad - 0.5) / ATLAS.width);   // inner rect is smaller than the cell by the padding
      expect(ATLAS.pad).toBeGreaterThanOrEqual(4);
      for (const c of cellMean(i)) { expect(c).toBeGreaterThan(0.005); expect(c).toBeLessThan(1); }
      rects.push([u0, v0, u0 + du, v0 + dv]);
    }
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) { const A = rects[a], B = rects[b]; expect(A[2] <= B[0] || B[2] <= A[0] || A[3] <= B[1] || B[3] <= A[1]).toBe(true); }
    expect(Object.values(CELL).filter((v) => v >= 0).sort()).toEqual([...Array(n).keys()]);
  });

  it('uv generator: world metres, one repeat per TILE_M, no NaN', () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, TILE_M, 1, 0, 0, 2, TILE_M * 3, -1500, 0, 900.5], 3));
    setRoadAttrs(g, (i) => (i === 3 ? CELL.GRAVEL : CELL.ASPHALT));
    const uv = g.attributes.uv, ac = g.attributes.aCell;
    expect(uv.count).toBe(4); expect(uv.getX(1) - uv.getX(0)).toBeCloseTo(1, 6); expect(uv.getY(2) - uv.getY(0)).toBeCloseTo(3, 6);
    for (let i = 0; i < uv.count; i++) { expect(Number.isFinite(uv.getX(i))).toBe(true); expect(Number.isFinite(uv.getY(i))).toBe(true); expect(Number.isFinite(ac.getX(i))).toBe(true); }
    expect(ac.getX(3)).toBe(CELL.GRAVEL); expect(roadUV(16, -8)).toEqual([2, -1]);
    setRoadAttrs(g, CELL.CONCRETE); expect(g.attributes.aCell.getX(0)).toBe(CELL.CONCRETE);
  });

  it('the material is created once per offset/side and shared; low quality turns the texture off', () => {
    const a = getRoadMaterial({ offset: -2, loader: null }), b = getRoadMaterial({ offset: -2 }), c = getRoadMaterial({ offset: -1 }), d = getRoadMaterial({ offset: -2, side: THREE.DoubleSide });
    expect(a).toBe(b); expect(a).not.toBe(c); expect(a).not.toBe(d);
    expect(a.map).toBe(c.map);                                  // one atlas texture for all of them
    expect(a.map.colorSpace).toBe(THREE.SRGBColorSpace); expect(a.map.anisotropy).toBe(4); expect(a.vertexColors).toBe(true); expect(a.roughness).toBeCloseTo(0.9, 2);
    setRoadQuality('low'); expect(_roadShared.uRoadTex.value).toBe(0); setRoadQuality('high'); expect(_roadShared.uRoadTex.value).toBe(1);
    const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <tonemapping_fragment>' };
    a.onBeforeCompile(sh, null);
    expect(sh.fragmentShader).toContain('textureGrad'); expect(sh.vertexShader).toContain('vRCell = aCell'); expect(Object.keys(sh.uniforms)).toEqual(expect.arrayContaining(['uRects', 'uMeans', 'uWet', 'uGTint']));
    expect(sh.fragmentShader).not.toContain('#include <map_fragment>');
  });

  it('Flats get uv + cell for the road material, lawns stay plain, plain materials get nothing', () => {
    const F = new Flats({ cell: CELL.PAVING, cellOf: walkCell });
    F.rect(0, 0, 4, 4, 0, 0xc2bfb6); F.rect(0, 0, 4, 4, 0, 0x6aa357); F.rect(0, 0, 4, 4, 0, 0x3b3d42);
    const m = F.build(getRoadMaterial({ offset: -1 })), ac = m.geometry.attributes.aCell;
    expect([ac.getX(0), ac.getX(6), ac.getX(12)]).toEqual([CELL.PAVING, CELL.NONE, CELL.ASPHALT]);
    expect(m.geometry.attributes.uv.count).toBe(18);
    const G = new Flats(); G.rect(0, 0, 1, 1, 0, 0xffffff);
    expect(G.build(new THREE.MeshBasicMaterial({ vertexColors: true })).geometry.attributes.uv).toBeUndefined();
    expect(routeCell({ color: 0x3b3d42, kind: 'highway' })).toBe(CELL.ASPHALT); expect(routeCell({ color: 0x8c867a, kind: 'haul' })).toBe(CELL.GRAVEL); expect(routeCell({ color: 0x8c867a, kind: 'trail' })).toBe(CELL.DIRT);
  });

  it('the wet grade follows the time of day', () => {
    const E = (el, night) => ({ el, night, sun: new THREE.Color(1, 1, 1) });
    updateGrade(E(60, 0), new THREE.Vector3(0, 1, 0)); const day = GRADE_U.uWet.value;
    updateGrade(E(-30, 1), new THREE.Vector3(0, 1, 0)); const night = GRADE_U.uWet.value;
    expect(day).toBe(0); expect(night).toBeGreaterThan(0.5); expect(night).toBeLessThanOrEqual(1);
  });

  it('the paving cell repeats finer than the default tile (slab joints at sidewalk scale)', () => {
    expect(cellRepeat(CELL.PAVING)).toBeGreaterThan(1); expect(cellRepeat(CELL.ASPHALT)).toBe(1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([TILE_M, 0, 0], 3)); setRoadAttrs(g, CELL.PAVING);
    expect(g.attributes.uv.getX(0)).toBeCloseTo(cellRepeat(CELL.PAVING), 6);
    expect(ATLAS.names[CELL.PAVING]).toBe('paving');
  });

  it('a road Batch tags every primitive with uv + a cell', () => {
    const B = new Batch({ road: true }); B.cell = CELL.CONCRETE; B.box(0, 1, 0, 2, 1, 2, 0xffffff); B.cell = CELL.ASPHALT; B.box(5, 1, 0, 2, 1, 2, 0x333333);
    const m = B.build(getRoadMaterial({ offset: 0 })), ac = m.geometry.attributes.aCell;
    expect(m.geometry.attributes.uv.count).toBe(ac.count);
    const seen = new Set(); for (let i = 0; i < ac.count; i++) seen.add(ac.getX(i));
    expect([...seen].sort()).toEqual([CELL.ASPHALT, CELL.CONCRETE]);
  });

  it('bridge decks request a texture cell: asphalt on the driving surface, concrete on the body and parapets', async () => {
    const { BRIDGES } = await import('../../src/engine/world/layout.js');
    expect(BRIDGES.length).toBeGreaterThan(0);
    const mk = () => ({ box() {}, geo() {}, cyl() {}, cell: -1 });
    const road = new Batch({ road: true }), col = { addDeck() {}, addBox() {}, addCircle() {} };
    const ctx = { col, b: { bridge: mk(), bridgeRoad: road }, glow: { box() {}, lamps: { add() {} } } };
    try { buildBridges(ctx); } catch (e) { /* lamps need more of a context: the deck geometry is already in the batch by then */ }
    const cells = new Set(); for (const g of road.geos) { const a = g.attributes.aCell; cells.add(a.getX(0)); }
    expect(cells.has(CELL.ASPHALT)).toBe(true); expect(cells.has(CELL.CONCRETE)).toBe(true);
  });
});
