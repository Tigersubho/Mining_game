// Shared helpers for the rail / village model scripts: bake a GLB into ONE vertex-coloured, non-indexed, flat-shaded mesh (so it uses the game's shared
// `propMat` and adds no draw call), optionally with a second 'lit' mesh (window panes etc.). Dev-only (node + three), never bundled.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
globalThis.self ??= globalThis;
globalThis.FileReader = class { readAsArrayBuffer(blob) { blob.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); } readAsDataURL(blob) { blob.arrayBuffer().then((r) => { this.result = 'data:' + (blob.type || 'application/octet-stream') + ';base64,' + Buffer.from(r).toString('base64'); this.onloadend?.(); }); } };

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const CACHE = path.join(ROOT, 'scripts/assets/_cache');

/** download `url` into scripts/assets/_cache/<name> once (curl); returns the path, or null when it cannot be had */
export function fetchCached(name, url) {
  fs.mkdirSync(CACHE, { recursive: true }); const f = path.join(CACHE, name);
  if (fs.existsSync(f) && fs.statSync(f).size > 1000) return f;
  try { execFileSync('curl', ['-sL', '-m', '90', '-A', 'Mozilla/5.0', '-o', f, url]); } catch { return null; }
  return fs.existsSync(f) && fs.statSync(f).size > 1000 ? f : null;
}

export async function loadGlb(file) { const b = fs.readFileSync(file); const g = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''); g.scene.updateMatrixWorld(true); return g.scene; }

/** every mesh of `root` as triangle ranges { g (world space, non-indexed, position+normal), start, count, mat, name } split per material */
export function triangles(root) {
  const out = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    let g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); g.morphAttributes = {}; if (g.index) g = g.toNonIndexed();
    if (!g.attributes.normal) g.computeVertexNormals();
    const mats = [].concat(o.material), groups = g.groups.length ? g.groups : [{ start: 0, count: g.attributes.position.count, materialIndex: 0 }];
    for (const gr of groups) out.push({ g, start: gr.start, count: gr.count, mat: mats[gr.materialIndex], name: o.name });
  });
  return out;
}

/**
 * options: { map(mat, name) -> { lit?: hex (goes to the lit mesh), color?: hex, mul?: number, skip?: true }, rotY, scale: [sx,sy,sz] (applied after rotY),
 *            ground (y of the lowest point, default 0), centre (false = keep x/z), litPush (metres the lit mesh is pushed out along its normals) }
 * returns { body, lit, box }: geometries with position, normal, color (non-indexed)
 */
export function bake(root, opt) {
  const tris = triangles(root), body = [], lit = [], c = new THREE.Color(), litPush = opt.litPush ?? 0.012;
  const T = new THREE.Matrix4().makeRotationY(opt.rotY ?? 0); if (opt.scale) T.premultiply(new THREE.Matrix4().makeScale(...opt.scale));
  const take = (t, color) => {
    const n = t.count, P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), src = t.g.attributes;
    for (let i = 0; i < n; i++) { const j = t.start + i; P.set([src.position.getX(j), src.position.getY(j), src.position.getZ(j)], i * 3); N.set([src.normal.getX(j), src.normal.getY(j), src.normal.getZ(j)], i * 3); c.copy(color); C.set([c.r, c.g, c.b], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
  };
  for (const t of tris) {
    const r = opt.map ? opt.map(t.mat, t.name) : {}; if (r.skip) continue;
    const base = t.mat.color ?? new THREE.Color(0.6, 0.6, 0.6);
    const col = r.lit !== undefined ? new THREE.Color(r.lit) : r.color != null ? new THREE.Color(r.color) : base.clone().multiplyScalar(r.mul ?? 1);
    (r.lit !== undefined ? lit : body).push(take(t, col));
  }
  const fin = (list, push) => {
    if (!list.length) return null; const g = mergeGeometries(list, false); g.applyMatrix4(T);
    // (normals follow the rotation / non-uniform scale through applyMatrix4's normal matrix)
    if (push) { const p = g.attributes.position, nn = g.attributes.normal; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + nn.getX(i) * push, p.getY(i) + nn.getY(i) * push, p.getZ(i) + nn.getZ(i) * push); }
    return g;
  };
  const B = fin(body, 0), L = fin(lit, litPush), box = new THREE.Box3(); for (const g of [B, L]) if (g) { g.computeBoundingBox(); box.union(g.boundingBox); }
  const dx = opt.centre === false ? 0 : -(box.min.x + box.max.x) / 2, dz = opt.centre === false ? 0 : -(box.min.z + box.max.z) / 2, dy = (typeof opt.ground === 'number' ? opt.ground : 0) - box.min.y;
  for (const g of [B, L]) if (g) g.translate(dx, dy, dz);
  box.translate(new THREE.Vector3(dx, dy, dz));
  return { body: B, lit: L, box };
}

/** one GLB (normals dropped, vertices welded: the game's material is flat-shaded and the loader recomputes face normals): meshes named after the keys of `parts` (body, lit ...), vertex colours COLOR_0, a plain material each; returns the byte size */
export async function writeGlb(file, parts) {
  const root = new THREE.Group(); root.name = 'root';
  for (const [name, geo0] of Object.entries(parts)) { if (!geo0) continue; const geo = geo0.clone(); geo.deleteAttribute('normal'); geo.attributes.position.array.forEach((v, i, a) => { a[i] = Math.round(v * 1000) / 1000; }); const w = mergeVertices(geo, 2e-3); const m = new THREE.Mesh(w, new THREE.MeshStandardMaterial({ vertexColors: true, name })); m.name = name; root.add(m); }
  const buf = await new Promise((res, rej) => new GLTFExporter().parse(root, res, rej, { binary: true }));
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(buf)); return buf.byteLength;
}
export const tc = (g) => (g ? g.attributes.position.count / 3 : 0);
