import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { buildChunkLod, createLodDriver, LOD_STRIDES } from '../../src/engine/world/terrainMesh.js';
import { CHUNK } from '../../src/engine/config.js';

const V = CHUNK + 1, S = V * V, TOTAL = S + 4 * V;
const surface = (lod, r) => { const out = []; for (let i = r.start; i < r.start + r.count; i += 3) { const t = [lod.index[i], lod.index[i + 1], lod.index[i + 2]]; if (t.every((v) => v < S)) out.push(t); } return out; };
const skirt = (lod, r) => { const out = []; for (let i = r.start; i < r.start + r.count; i += 3) { const t = [lod.index[i], lod.index[i + 1], lod.index[i + 2]]; if (t.some((v) => v >= S)) out.push(t); } return out; };

describe('terrain chunk LOD', () => {
  const lod = buildChunkLod(CHUNK, null);

  it('has one range per stride, each far lighter than the last', () => {
    expect(lod.ranges.length).toBe(LOD_STRIDES.length);
    const tris = lod.ranges.map((r) => surface(lod, r).length);
    expect(tris[0]).toBe(CHUNK * CHUNK * 2);
    expect(tris[1]).toBeLessThan(tris[0]); expect(tris[2]).toBeLessThan(tris[1]);
    expect(tris[1] / tris[0]).toBeGreaterThan(0.2); expect(tris[1] / tris[0]).toBeLessThan(0.3);     // about 1/4
    expect(tris[2] / tris[0]).toBeGreaterThan(0.05); expect(tris[2] / tris[0]).toBeLessThan(0.08);   // about 1/16
    const all = lod.ranges.map((r) => r.count / 3);
    expect(all[1]).toBeLessThan(all[0] / 3); expect(all[2]).toBeLessThan(all[1] / 3);                // skirts included
  });

  it('every index references a valid vertex and ranges tile the buffer', () => {
    for (const v of lod.index) expect(v).toBeLessThan(TOTAL);
    expect(TOTAL).toBeLessThan(65536);
    expect(lod.ranges[0].start).toBe(0);
    for (let i = 1; i < lod.ranges.length; i++) expect(lod.ranges[i].start).toBe(lod.ranges[i - 1].start + lod.ranges[i - 1].count);
    const last = lod.ranges[lod.ranges.length - 1];
    expect(last.start + last.count).toBe(lod.index.length);
    for (const r of lod.ranges) expect(r.count % 3).toBe(0);
  });

  const onEdge = (v) => { const a = v % V, b = Math.floor(v / V); return a === 0 || b === 0 || a === V - 1 || b === V - 1; };
  const corners = [0, CHUNK, CHUNK * V, CHUNK * V + CHUNK];

  it('edge vertices of the coarse levels are a subset of the full-detail edge (same vertices: no cracks) and the corners are kept', () => {
    const edgeVerts = (r) => { const s = new Set(); for (const t of surface(lod, r)) for (const v of t) if (onEdge(v)) s.add(v); return s; };
    const e0 = edgeVerts(lod.ranges[0]);
    expect(e0.size).toBe(4 * CHUNK);
    for (const r of lod.ranges.slice(1)) {
      const e = edgeVerts(r);
      for (const v of e) expect(e0.has(v)).toBe(true);
      for (const c of corners) expect(e.has(c)).toBe(true);
    }
  });

  it('every level has a skirt wall hanging from its own edge vertices, so a finer or coarser neighbour leaves no gap', () => {
    for (const r of lod.ranges) {
      const sk = skirt(lod, r), tops = new Set(), bottoms = new Set();
      expect(sk.length).toBeGreaterThan(0);
      for (const t of sk) for (const v of t) (v >= S ? bottoms : tops).add(v);
      for (const v of tops) expect(onEdge(v)).toBe(true);
      for (const c of corners) expect(tops.has(c)).toBe(true);
      expect(bottoms.size).toBeGreaterThan(4);
    }
    expect(skirt(lod, lod.ranges[0]).length).toBeGreaterThan(skirt(lod, lod.ranges[2]).length);
  });

  it('skirt triangles face outward (so they hide a gap seen from outside the chunk)', () => {
    // flat grid, 1 m cells, skirts 5 m down: the face normal must point away from the chunk centre
    const pos = (v) => {
      if (v < S) return [v % V, 0, Math.floor(v / V)];
      const q = v - S, e = Math.floor(q / V), t = q % V, top = e === 0 ? [t, 0, 0] : e === 1 ? [t, 0, CHUNK] : e === 2 ? [0, 0, t] : [CHUNK, 0, t];
      return [top[0], -5, top[2]];
    };
    const c = CHUNK / 2;
    for (const r of lod.ranges) for (const t of skirt(lod, r)) {
      const [p0, p1, p2] = t.map(pos), u = p1.map((x, i) => x - p0[i]), w = p2.map((x, i) => x - p0[i]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], mid = [(p0[0] + p1[0] + p2[0]) / 3 - c, 0, (p0[2] + p1[2] + p2[2]) / 3 - c];
      expect(n[0] * mid[0] + n[2] * mid[2]).toBeGreaterThan(0);
    }
  });

  it('a coarse cell over a hole is dropped, a surface triangle up to the hole edge stays', () => {
    const held = new Uint8Array(CHUNK * CHUNK); held[10 * CHUNK + 10] = 1;
    const h = buildChunkLod(CHUNK, held);
    expect(surface(h, h.ranges[0]).length).toBe(CHUNK * CHUNK * 2 - 2);
    expect(surface(h, h.ranges[1]).length).toBe(surface(lod, lod.ranges[1]).length - 2);
  });
});

describe('terrain LOD driver', () => {
  const mk = (n) => {
    const group = new THREE.Group(), chunks = [];
    const lod = buildChunkLod(CHUNK, null);
    for (let i = 0; i < n; i++) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TOTAL * 3), 3)); g.setIndex(new THREE.BufferAttribute(lod.index, 1));
      const m = new THREE.Mesh(g); m.castShadow = true; group.add(m);
      chunks.push({ mesh: m, x0: i * 170, x1: i * 170 + 170, z0: 0, z1: 170, lod: lod.ranges });
    }
    return { group, chunks, lod };
  };

  it('near chunks keep full detail and cast; far chunks drop detail and stop casting; the draw range follows', () => {
    const { group, chunks, lod } = mk(8);
    const d = createLodDriver(group, chunks);
    d.update(85, 85, true);
    expect(chunks[0].level).toBe(0); expect(chunks[0].mesh.castShadow).toBe(true);
    expect(chunks[7].level).toBe(2); expect(chunks[7].mesh.castShadow).toBe(false);
    expect(chunks[7].mesh.geometry.drawRange.count).toBe(lod.ranges[2].count);
    expect(chunks[0].mesh.geometry.drawRange.count).toBe(lod.ranges[0].count);
    expect(chunks.filter((c) => c.mesh.castShadow).length).toBeLessThan(chunks.length);
  });

  it('has hysteresis: a chunk just past the threshold does not flip back and forth', () => {
    const { group, chunks } = mk(1);
    const d = createLodDriver(group, chunks);
    const cx = 85;
    d.update(cx + 250, 85, true);                // centre distance 250 -> LOD 0
    expect(chunks[0].level).toBe(0);
    d.update(cx + 270, 85, true);                // 270 < 260 + 20: still 0
    expect(chunks[0].level).toBe(0);
    d.update(cx + 285, 85, true);                // beyond the margin -> 1
    expect(chunks[0].level).toBe(1);
    d.update(cx + 265, 85, true);                // back inside the margin: stays 1
    expect(chunks[0].level).toBe(1);
    d.update(cx + 235, 85, true);                // clearly near again -> 0
    expect(chunks[0].level).toBe(0);
  });

  it('is throttled: a second call within 0.25 s, or without camera movement, does nothing', () => {
    const { group, chunks } = mk(1);
    const d = createLodDriver(group, chunks);
    expect(d.update(0, 0)).toBe(true);
    expect(d.update(500, 0)).toBe(false);
  });
});
