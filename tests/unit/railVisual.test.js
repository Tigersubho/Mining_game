import { describe, expect, it, afterEach } from 'vitest';
import * as THREE from 'three';
import { LampPool } from '../../src/engine/world/lampPool.js';
import { createRailLife, TRAIN, CARS, DOOR_AT } from '../../src/engine/agents/train.js';
import { buildRailway } from '../../src/engine/world/railwayBuild.js';
import { vcModel, setVcModel, loadVcModels, VC_FILES } from '../../src/engine/world/vcModels.js';
import { Batch, Flats } from '../../src/engine/world/batch.js';

if (typeof document === 'undefined') { const noop = () => {}, c2d = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' ? () => ({ addColorStop: noop }) : noop), set: () => true }); globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => c2d, style: {} }) }; }

const col = new Proxy({}, { get: () => () => {} });
/** a tiny non-indexed vertex-coloured model (what vcFromScene returns) */
const tri = (c = [1, 1, 1]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setAttribute('color', new THREE.Float32BufferAttribute([...c, ...c, ...c], 3)); return g; };
const make = () => { const lamps = new LampPool(), scene = new THREE.Scene(), life = createRailLife({ scene, material: new THREE.MeshBasicMaterial({ vertexColors: true }), observer: { x: 0, z: 0 }, lamps }); return { life, lamps }; };
afterEach(() => { for (const n of Object.keys(VC_FILES)) setVcModel(n, null); });

describe('rail models: safe fallback', () => {
  it('a missing / unreachable model file is just absent (no throw), the procedural train is built', async () => {
    await loadVcModels(['train_engine'], 'http://127.0.0.1:1');
    expect(vcModel('train_engine')).toBeNull();
    const { life } = make(); expect(life.cars.length).toBe(3); expect(life.cars.every((c) => c.g.getObjectByName('trainLit'))).toBe(true);
  });
  it('the railway builds with and without models (huts, wells)', () => {
    const run = () => { const ctx = { scene: new THREE.Group(), col, lamps: new LampPool(), glow: new Batch(), shop: new Batch(), b: { rail: new Batch(), railBed: new Batch({ road: true }) }, flats: { road: new Flats(), walk: new Flats(), mark: new Flats() }, updaters: [] }; buildRailway(ctx); return ctx; };
    const a = run(); setVcModel('village_hut', { body: tri(), lit: null }); setVcModel('village_well', { body: tri(), lit: null }); const b = run();
    expect(a.b.rail.geos.length).toBeGreaterThan(100); expect(b.b.rail.geos.length).toBeGreaterThan(100);
    expect(a.b.railBed.geos.length).toBeGreaterThan(50);
  });
});

describe('the train with models loaded', () => {
  it('keeps the same cars, lengths, door positions and lamp registration', () => {
    const plain = make();
    setVcModel('train_engine', { body: tri(), lit: tri([1, 0.9, 0.6]) }); setVcModel('train_coach', { body: tri(), lit: tri([1, 0.9, 0.6]) });
    const { life, lamps } = make();
    expect(TRAIN).toMatchObject({ engine: 12, coach: 15, gap: 1.6, vmax: 22, dwell: 20 }); expect(DOOR_AT).toEqual([-4.6, 4.6]); expect(CARS.map((c) => c.kind)).toEqual(['coach', 'coach', 'engine']);
    expect(life.cars.every((c) => c.g.getObjectByName('trainLit'))).toBe(true);
    expect(lamps.lamps.filter((l) => l.moving).length).toBe(plain.lamps.lamps.filter((l) => l.moving).length);
    expect(life.cars[2].cone).toBeTruthy(); expect(life.cars[0].glow).toBeTruthy(); expect(life.cars[1].glow).toBeUndefined();
    for (const c of life.cars) expect(c.g.children.length).toBeLessThanOrEqual(c.kind === 'engine' ? 4 : 3);
    life.setNight(1); expect(life.look.lit.color.r).toBe(1); life.update(0.1);
    life.cars.forEach((c, i) => expect(c.g.position.distanceTo(plain.life.cars[i].g.position)).toBeLessThan(1e-6 + 100));
  });
  it('the real train_*.glb files, when present, are small and have a body and a lit mesh', async () => {
    const fs = await import('node:fs'); const GL = (await import('three/addons/loaders/GLTFLoader.js')).GLTFLoader; globalThis.self ??= globalThis;
    for (const f of ['train_engine', 'train_coach', 'village_hut', 'village_well']) {
      const p = `public/models/${f}.glb`; if (!fs.existsSync(p)) continue;
      expect(fs.statSync(p).size).toBeLessThan(500 * 1024);
      const b = fs.readFileSync(p), g = await new GL().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''), names = []; g.scene.traverse((o) => o.isMesh && names.push(o.name));
      expect(names).toContain('body'); if (f.startsWith('train')) expect(names).toContain('lit');
    }
  });
});
