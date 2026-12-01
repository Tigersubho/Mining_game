import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Batch } from '../../src/engine/world/batch.js';
import { buildJungle } from '../../src/engine/world/jungle.js';
import { treeSpot } from '../../src/engine/world/map2Features.js';
import { planMap2Roads, resample } from '../../src/engine/world/map2Roads.js';
import { MAP2 } from '../../src/engine/world/map2Terrain.js';
import { ROUTES, BRIDGES } from '../../src/engine/world/layout.js';

if (typeof document === 'undefined') { const noop = () => {}, c2d = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : noop), set: () => true }); globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => c2d, style: {} }) }; }

/** every circle collider the jungle plants (trunks + big rocks) and every instanced bush / rock / reed centre */
function plant() {
  const pts = [], col = new Proxy({ dyn: { add() {} } }, { get: (t, k) => (k === 'dyn' ? t.dyn : k === 'addCircle' ? (x, z, r) => { if (r < 2.5) pts.push({ x, z, r }); } : () => {}) });
  const added = [], scene = { add: (o) => added.push(o) };
  const ctx = { scene, col, b: { jungle: new Batch() }, glow: new Batch(), updaters: [], propMat: new THREE.MeshBasicMaterial() };
  ctx.glow.lamps = { add() {} };
  buildJungle(ctx);
  for (const o of added) o.traverse?.((m) => { if (m.isInstancedMesh) { const a = new THREE.Matrix4(), v = new THREE.Vector3(); for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, a); v.setFromMatrixPosition(a); v.applyMatrix4(m.matrixWorld); pts.push({ x: v.x, z: v.z, r: 0, inst: true }); } } });
  return pts;
}

const CELL = 20, grid = new Map();
for (const r of ROUTES) if (r.kind !== 'trail') for (let i = 0; i < r.samples.length; i += 2) { const k = Math.floor(r.samples[i] / CELL) + ',' + Math.floor(r.samples[i + 1] / CELL); (grid.get(k) ?? grid.set(k, []).get(k)).push([r.samples[i], r.samples[i + 1], r.hw, r.id]); }

/** which bridge deck or road p (with its radius) stands on, within `margin` metres of the edge; null when clear */
function onRoad(p, margin = 1.5) {
  for (const b of BRIDGES) {
    const dx = p.x - b.x, dz = p.z - b.z, s = dx * b.dirx + dz * b.dirz, t = -dx * b.dirz + dz * b.dirx;
    if (Math.abs(s) < b.length / 2 && Math.abs(t) < b.width / 2 + 0.6 + margin + p.r) return `bridge@${b.x.toFixed(0)},${b.z.toFixed(0)}`;
  }
  const cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [x, z, hw, id] of grid.get(cx + i + ',' + (cz + j)) ?? []) if (Math.hypot(x - p.x, z - p.z) < hw + margin + p.r) return `${id}@${p.x.toFixed(0)},${p.z.toFixed(0)}`;
  return null;
}

describe('no scatter on roads or bridge decks', () => {
  it('Map 1 jungle: no tree / bush / rock stands on a road, a deck or its parapets', () => {
    const bad = plant().map((p) => [p, onRoad(p)]).filter(([, w]) => w);
    const by = {}; for (const [p, w] of bad) { const k = (p.inst ? 'inst:' : 'trunk:') + w.split('@')[0]; (by[k] ??= []).push(w.split('@')[1]); } console.log('violations', bad.length, Object.entries(by).map(([k, v]) => k + ' ' + v.length + ' e.g. ' + v.slice(0, 3).join(' | ')).join(' ## ')); 
    expect(bad.length).toBe(0);
  }, 120000);

  it('Map 2: no tree site on a village / base road', () => {
    const bad = [];
    for (const r of planMap2Roads().routes.filter((q) => q.mesh)) for (const p of resample(r.pts, 3)) for (let dx = -r.width / 2; dx <= r.width / 2; dx += 1.5) for (let dz = -r.width / 2; dz <= r.width / 2; dz += 1.5) {
      if (Math.hypot(dx, dz) < r.width / 2 && treeSpot(p[0] + dx, p[1] + dz) !== null) bad.push(r.id + '@' + (p[0] + dx).toFixed(0) + ',' + (p[1] + dz).toFixed(0));
    }
    console.log('map2 violations', bad.length, bad.slice(0, 5));
    expect(bad.length).toBe(0);
  }, 120000);
});
