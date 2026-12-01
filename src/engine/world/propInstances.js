import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Instanced street furniture. `public/models/props.glb` (built by scripts/assets/make_props.mjs, CC0, original work, ~230 KB) holds one
 * vertex-coloured mesh per prop: lamp (city arm lamp), park (yard lamp), lamp2 (median double arm), mast (floodlight), bench, jersey, container.
 *
 * The world builders keep calling the same helpers (props.lamp, bench, jersey, container, the median lamps ...). While a PropSink is active
 * (buildWorld / buildMap2 open one after the file has loaded) a helper calls placeProp() INSTEAD of drawing its boxes and cylinders: it records
 * (type, position, yaw, scale, tint). Everything else stays where it was: colliders, the lamp-pool registration and the glowing lamp head
 * (the glow box in the emissive `glow` batch, driven by the night level), so lamps, lights and gameplay are untouched.
 * `flush()` then makes ONE THREE.InstancedMesh per prop type per 200 m cell (frustum-culled by cell, no per-frame work).
 * No sink / no file / a missing type: placeProp() returns false and the caller draws its old procedural geometry.
 */
export const PROP_FILE = '/models/props.glb';
export const PROP_CELL = 200;
const store = new Map();
let active = null;

/** the loaded geometry of a prop type (position / normal / color), or null */
export const propGeo = (name) => store.get(name) ?? null;
/** test / tooling hook: put geometries in (a { name: BufferGeometry } map), or clear with null */
export function setPropModels(map) { store.clear(); if (map) for (const [k, g] of Object.entries(map)) store.set(k, g); }

/** load props.glb once; resolves true when the models are available. A missing / broken file resolves false (the procedural props stay). */
let loading = null;
export function loadPropModels(url = PROP_FILE) {
  if (store.size) return Promise.resolve(true);
  loading ??= (async () => {
    try {
      const root = (await new GLTFLoader().loadAsync(url)).scene; root.updateMatrixWorld(true);
      root.traverse((o) => { if (o.isMesh && o.geometry.attributes.color) store.set(o.name, o.geometry.clone().applyMatrix4(o.matrixWorld)); });
    } catch { /* no file: keep the procedural props */ }
    loading = null;
    return store.size > 0;
  })();
  return loading;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

export class PropSink {
  constructor() { this.items = new Map(); }   // type -> [{ x, y, z, ry, sx, sy, sz, color }]
  place(type, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, color = null) {
    let l = this.items.get(type); if (!l) this.items.set(type, (l = []));
    l.push({ x, y, z, ry, sx, sy, sz, color });
  }
  count(type) { return type ? (this.items.get(type)?.length ?? 0) : [...this.items.values()].reduce((a, l) => a + l.length, 0); }
  /** one InstancedMesh per type per PROP_CELL cell, returned in a Group (null when nothing was placed) */
  flush(mat, { cell = PROP_CELL } = {}) {
    const group = new THREE.Group(); group.name = 'props (instanced)'; group.matrixAutoUpdate = false;
    for (const [type, list] of this.items) {
      const geo = propGeo(type); if (!geo) continue;
      const cells = new Map();
      for (const it of list) { const k = `${Math.floor(it.x / cell)},${Math.floor(it.z / cell)}`; let a = cells.get(k); if (!a) cells.set(k, (a = [])); a.push(it); }
      for (const a of cells.values()) {
        const mesh = new THREE.InstancedMesh(geo, mat, a.length); mesh.name = `prop ${type}`;
        const tinted = a.some((it) => it.color != null);   // (an instance colour multiplies the vertex colours: white = the model's own colours)
        a.forEach((it, i) => {
          _q.setFromEuler(_e.set(0, it.ry, 0)); mesh.setMatrixAt(i, _m.compose(_p.set(it.x, it.y, it.z), _q, _s.set(it.sx, it.sy, it.sz)));
          if (tinted) mesh.setColorAt(i, _c.set(it.color ?? 0xffffff));
        });
        mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
        mesh.computeBoundingSphere(); mesh.computeBoundingBox?.();
        group.add(mesh);
      }
    }
    group.userData.meshes = group.children.length;
    return group.children.length ? group : null;
  }
}

/** open a sink (only when the models are loaded) and return it, or null when the procedural props stay */
export function beginProps() { active = store.size ? new PropSink() : null; return active; }
/** close the active sink and return its instanced group (add it to the scene), or null */
export function endProps(mat) { const s = active; active = null; return s ? s.flush(mat) : null; }
export const activeProps = () => active;

/** record a prop instead of drawing it; false = no sink / no such model: the caller draws its procedural version */
export function placeProp(type, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, color = null) {
  if (!active || !store.has(type)) return false;
  active.place(type, x, y, z, ry, sx, sy, sz, color);
  return true;
}
