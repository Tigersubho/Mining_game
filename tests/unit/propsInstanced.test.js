import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Batch, Flats } from '../../src/engine/world/batch.js';
import { LampPool } from '../../src/engine/world/lampPool.js';
import { lamp, bench, jersey, container } from '../../src/engine/world/props.js';
import { loadPropModels, setPropModels, beginProps, endProps, placeProp, propGeo } from '../../src/engine/world/propInstances.js';
import { buildCity } from '../../src/engine/world/city.js';
import { buildCity2 } from '../../src/engine/world/city2.js';
import { buildRoadDress } from '../../src/engine/world/roadDress.js';
import { addMap2RoadLights } from '../../src/engine/world/map2Roads.js';

if (typeof document === 'undefined') { const noop = () => {}, c2d = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : noop), set: () => true }); globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => c2d, style: {} }) }; }

const FAKE = () => Object.fromEntries(['lamp', 'park', 'lamp2', 'mast', 'bench', 'jersey', 'container'].map((n) => [n, new THREE.BoxGeometry(1, 1, 1)]));
const colProxy = () => new Proxy({ dyn: { add() {} } }, { get: (t, k) => t[k] ?? (() => {}) });
const bare = () => {
  const recs = [], pool = new LampPool(), add = pool.add.bind(pool); pool.add = (o) => { recs.push({ ...o }); return add(o); };
  const glow = new Batch(); glow.lamps = pool;
  const ctx = {
    scene: { add() {} }, col: colProxy(), propMat: new THREE.MeshBasicMaterial(), glow, shop: new Batch(), lamps: pool, updaters: [], oreSpots: [], interiorList: [], interior: () => ({ B: new Batch(), G: new Batch() }),
    b: { cons: new Batch(), city: new Batch(), city2: new Batch(), bridge: new Batch(), hub: new Batch(), ridge: new Batch(), grotto: new Batch(), jungle: new Batch() }, buildings: new Batch({ uv: true }),
    flats: { road: new Flats(), walk: new Flats(), mark: new Flats() }, windowMat: {},
  };
  return { ctx, recs };
};
const run = (fn, withSink) => { setPropModels(withSink ? FAKE() : null); const sink = beginProps(); const { ctx, recs } = bare(); fn(ctx); const grp = endProps(new THREE.MeshBasicMaterial()); return { recs, sink, grp, ctx }; };
const key = (recs) => JSON.stringify(recs.map((r) => [r.x, r.y, r.z, r.color, r.intensity, r.range, r.onAt, r.size].map((v) => (typeof v === 'number' ? +v.toFixed(4) : v))));
const geoCount = (ctx) => Object.values(ctx.b).reduce((a, b) => a + b.geos.length, 0) + ctx.glow.geos.length;

describe('instanced props', () => {
  it('a missing props.glb leaves the procedural props (no sink, no models)', async () => {
    setPropModels(null);
    expect(await loadPropModels('/models/does_not_exist.glb')).toBe(false);
    expect(propGeo('lamp')).toBe(null); expect(beginProps()).toBe(null); expect(placeProp('lamp', 0, 0, 0)).toBe(false);
    const b = new Batch(), g = new Batch(); g.lamps = new LampPool(); lamp(b, g, colProxy(), 0, 0, 0); bench(b, colProxy(), 5, 0, 0, 0); jersey(b, colProxy(), 9, 0, 0, 0xcfcfc8, 0); container(b, colProxy(), 20, 0, 0, 0x2e6da4, 0, 2);
    expect(b.geos.length).toBeGreaterThan(10);
  });
  it('with a sink the helpers record instead of drawing, and flush makes one InstancedMesh per type per cell', () => {
    setPropModels(FAKE()); const sink = beginProps(); const b = new Batch(), g = new Batch(), pool = new LampPool(); g.lamps = pool; const col = colProxy();
    lamp(b, g, col, 0, 0, 0, { h: 6, arm: 1.2 }); lamp(b, g, col, 10, 0, 0, { h: 3.4, arm: 0 }); lamp(b, g, col, 900, 0, 0);
    bench(b, col, 3, 3, 0, 0); jersey(b, col, 6, 3, 0, 0xcfcfc8, 0); jersey(b, col, 6, 6, 0, 0x888888, 0); container(b, col, 12, 12, 0, 0x2e6da4, 0, 2);
    expect(b.geos.length).toBe(2);                                   // only the off-colour jersey keeps its two boxes (the glow boxes live in g)
    expect(sink.count('lamp')).toBe(2); expect(sink.count('park')).toBe(1); expect(sink.count('bench')).toBe(1); expect(sink.count('jersey')).toBe(1); expect(sink.count('container')).toBe(2);
    expect(g.geos.length).toBe(3); 
    const grp = endProps(new THREE.MeshBasicMaterial());
    const total = grp.children.reduce((a, m) => a + m.count, 0); expect(total).toBe(sink.count());
    expect(grp.children.filter((m) => m.name === 'prop lamp').length).toBe(2);   // two 200 m cells
    expect(grp.children.every((m) => m instanceof THREE.InstancedMesh)).toBe(true);
  });
  const SCENES = {
    'City 1': (ctx) => buildCity(ctx),
    'City 2': (ctx) => buildCity2(ctx),
    'highway + expressway dress': (ctx) => buildRoadDress(ctx),
    'Map 2 roads': (ctx) => addMap2RoadLights(ctx),
  };
  for (const [name, fn] of Object.entries(SCENES)) {
    it(`${name}: the lamp pool registrations are identical with and without instancing; the placements are the old ones`, () => {
      const a = run(fn, false), c = run(fn, true);
      expect(a.recs.length).toBeGreaterThan(0);
      expect(key(c.recs)).toBe(key(a.recs));
      expect(c.sink.count()).toBeGreaterThan(0);
      if (name !== 'Map 2 roads') expect(geoCount(c.ctx)).toBeLessThan(geoCount(a.ctx));        // the boxes and cylinders are gone from the merged batches
      expect(c.grp.children.reduce((s, m) => s + m.count, 0)).toBe(c.sink.count());
    });
  }
});
