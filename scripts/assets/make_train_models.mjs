// Builds public/models/train_engine.glb and train_coach.glb for src/engine/agents/trainModels.js.
//  engine: "Cargo Train Front" by Quaternius (CC0), https://poly.pizza/m/CdAKX30G6x  -> 12 m long, nose +z, rail head (wheel bottom) at y = 0
//  coach : "Locomotive Passenger Carriage" by Quaternius (CC0), https://poly.pizza/m/woQPFlzPHM -> two bodies joined = one 15 m coach
// Output: ONE vertex-coloured mesh `body` (+ `lit` = the window panes, in their own mesh so the night look can light them). Usage: node scripts/assets/make_train_models.mjs
import path from 'node:path'; import * as THREE from 'three'; import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROOT, fetchCached, loadGlb, bake, writeGlb, tc } from './_vc.mjs';
const SRC = { engine: ['train_cargofront.glb', 'https://static.poly.pizza/1f7946e4-dc66-42b2-b493-c3542bb5ba8a.glb'], coach: ['train_paxcar.glb', 'https://static.poly.pizza/e09fd8ac-27e3-453a-bd6d-5fcd416ddb20.glb'] };
const ENGINE_L = 12, COACH_L = 15, WARM = 0xffe0a0, LENS = 0xfff2c0;
const out = (n) => path.join(ROOT, 'public/models', n);
const r2 = (v) => v.toArray().map((x) => +x.toFixed(2));

// ---- engine: the nose is -x in the file, turn it to +z; 10.35 m -> 12 m, wider and taller to match the old 2.9 m x 4 m engine
{
  const f = fetchCached(...SRC.engine); if (!f) throw new Error('engine source missing');
  const root = await loadGlb(f), k = ENGINE_L / 10.35;
  const r = bake(root, { rotY: Math.PI / 2, scale: [1.28, 1.28, k],
    map: (m) => /^Windows$/.test(m.name) ? { lit: WARM } : /^Glass$/.test(m.name) ? { lit: WARM } : /^Lights$/.test(m.name) ? { lit: LENS } : /^Main$/.test(m.name) ? { color: 0x1f5aa6 } : /^DarkMain$/.test(m.name) ? { color: 0x143c72 } : /^Grey$/.test(m.name) ? { color: 0xff7a1a } : {} });
  console.log('engine', r2(r.box.min), r2(r.box.max), 'tris', tc(r.body), tc(r.lit));
  console.log('bytes', await writeGlb(out('train_engine.glb'), { body: r.body, lit: r.lit }));
}
// ---- coach: two bodies end to end (4 bogies), 16.1 m -> 15 m, wider/taller to the old 2.9 m body
{
  const f = fetchCached(...SRC.coach); if (!f) throw new Error('coach source missing');
  const root = await loadGlb(f), colors = { Red: 0xcfd4d8, Green: 0xe8e0c8, DarkGreen: 0x1f4d8f, LightWood: 0xb8a888 };
  const a = bake(root, { rotY: Math.PI / 2, centre: true, scale: [1.38, 1.2, 1], map: (m) => m.name === 'Windows' ? { lit: WARM } : colors[m.name] !== undefined ? { color: colors[m.name] } : {} });
  const len = a.box.max.z - a.box.min.z, sp = len - 0.02;
  const dup = (g, dz) => { const h = g.clone(); h.translate(0, 0, dz); return h; };
  const body = mergeGeometries([dup(a.body, -sp / 2), dup(a.body, sp / 2)], false), lit = mergeGeometries([dup(a.lit, -sp / 2), dup(a.lit, sp / 2)], false);
  const sc = COACH_L / (len * 2 - 0.02); for (const g of [body, lit]) g.scale(1, 1, sc);
  const b = new THREE.Box3().setFromBufferAttribute(body.attributes.position); console.log('coach', r2(b.min), r2(b.max), 'tris', tc(body), tc(lit));
  console.log('bytes', await writeGlb(out('train_coach.glb'), { body, lit }));
}
