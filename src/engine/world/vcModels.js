import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * The low-poly rail / village models (public/models/*.glb, built by scripts/assets/make_*.mjs; sources and licences in CREDITS.md).
 * Each file is baked to ONE vertex-coloured mesh `body` (+ an optional `lit` mesh for window panes), already scaled / centred / grounded by the script,
 * so it is drawn with the game's shared vertex-colour material (no extra draw call) or merged into a `Batch` (`Batch.addVc`).
 * A model that cannot be loaded is simply absent: every caller keeps its old procedural geometry then (`vcModel(name)` returns null).
 * `loadVcModels()` is awaited once by buildWorld (before the world is built); the files are small (< 250 KB each, all together a few hundred KB).
 */
export const VC_FILES = {
  train_engine: '/models/train_engine.glb',
  train_coach: '/models/train_coach.glb',
  village_hut: '/models/village_hut.glb',
  village_well: '/models/village_well.glb',
};
const store = new Map();

/** the loaded model (non-indexed { body, lit } geometries with position / normal / color), or null when it is not (yet) available */
export const vcModel = (name) => store.get(name) ?? null;
/** test / tooling hook: put a model in (or remove it with null) */
export function setVcModel(name, m) { if (m) store.set(name, m); else store.delete(name); }

/** a GLB with `body` / `lit` meshes -> { body, lit } of non-indexed geometry (face normals recomputed) */
export function vcFromScene(root) {
  const out = { body: null, lit: null };
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry.attributes.color || (o.name !== 'body' && o.name !== 'lit')) return;
    let g = o.geometry.clone().applyMatrix4(o.matrixWorld); if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'color') g.deleteAttribute(k);
    g.computeVertexNormals(); g.computeBoundingBox(); out[o.name] = g;
  });
  return out.body ? out : null;
}

/** load every listed model (default: all); never throws: a failed file is just missing */
export async function loadVcModels(names = Object.keys(VC_FILES), base = '') {
  const loader = new GLTFLoader();
  await Promise.all(names.map(async (n) => {
    if (!VC_FILES[n] || store.has(n)) return;
    try { const m = vcFromScene((await loader.loadAsync(base + VC_FILES[n])).scene); if (m) store.set(n, m); } catch { /* keep the procedural look */ }
  }));
  return store;
}

/** merge a model geometry with extra (Batch-made) geometry that has the same attributes; returns the model alone if they do not fit */
export function mergeVc(a, extra) {
  if (!extra) return a;
  try { return mergeGeometries([a, extra], false) ?? a; } catch { return a; }
}
