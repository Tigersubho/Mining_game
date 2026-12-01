import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * The two 3D-model cars: the safari jeep (/models/jeep.glb) and the taxi (/models/taxi.glb). Only these two files are used for vehicles here.
 * Each is loaded as a RIG: the wheels are separate parts, so they spin as the car drives (and the front ones turn as it steers):
 *   steer group (at the wheel centre, turns about the vertical) -> spin group (turns about the axle) -> the wheel mesh
 * The taxi's and the jeep's wheels are separate named meshes (Wheel_FL..); splitTyres (one tyre mesh cut into four by position) remains for models that need it.
 * A car is drawn nose-first along +z, like every vehicle in the game; `rigOf(root)` finds the moving parts again in a clone.
 */
const loader = new GLTFLoader();
export const CAR_MODELS = {
  taxi: { url: '/models/taxi.glb', length: 4.9, yaw: -Math.PI / 2, nose: [1, 0, 0], wheels: /WheelStock_(F|R)(L|R)/, axle: 'z', spin: -1, glow: /Headlights|Brakelights|Taxi_Beacon|Reverse/ },
  jeep: { url: '/models/jeep.glb', length: 3.9, yaw: 0, nose: [0, 0, 1], wheels: /Wheel_(F|R)(L|R)/, axle: 'x', spin: 1, glow: /nothing/ },   // (low-poly olive 4x4: separate Wheel_FL/FR/RL/RR meshes, nose +z, spare on the tail)
  sitetruck: { url: '/models/sitetruck.glb', length: 6.5, yaw: 0, nose: [0, 0, 1], wheels: /Wheel_(F|R)(L|R)/, axle: 'x', spin: 1, glow: /^Lamp_/ },   // (the construction-route site truck: yellow dump / haul truck, 'Dump truck' by jeremy, CC-BY 3.0, see CREDITS.md; converted: nose +z, 6.5 m, four separate Wheel_FL/FR/RL/RR meshes, lamp meshes Lamp_Head/Tail/Turn)
  // the player's pickup truck (U menu): the GMC Sierra HD. Saved at an angle with its wheels as four named groups: aligned from the wheel positions
  ptruck: { url: '/models/gmc_sierra_hd2500.glb', length: 5.9, wheelGroups: /^wheel_lfchild/, axle: 'x', spin: 1, glow: /^(headlight|brakelight|taillight|reversinglight)/ },
};
/** `nose` = the model's own front axis before `yaw` (taxi.glb measured: Headlights at +x, Brakelights at -x); rotating it by `yaw` about y must give +z, where the lamp layouts put the headlights */
const centreOf = (geo) => { geo.computeBoundingBox(); return geo.boundingBox.getCenter(new THREE.Vector3()); };

/** put a wheel mesh (geometry already in the model's own space) on a steer -> spin pivot at its centre */
function pivot(model, geo, material, front, axle, spin, name) {
  const c = centreOf(geo), r = (geo.boundingBox.max.y - geo.boundingBox.min.y) / 2;
  geo.translate(-c.x, -c.y, -c.z);
  const steer = new THREE.Group(), turn = new THREE.Group(), mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true; mesh.receiveShadow = true; steer.position.copy(c); turn.add(mesh); steer.add(turn); model.add(steer);
  steer.userData = { role: 'steer', front }; turn.userData = { role: 'spin', radius: r, axle, spin, front, name };
}

/**
 * cut the jeep's one tyre mesh into its separate pieces (connected triangles): the four lowest are the wheels, anything else (the spare on the tailgate) stays fixed
 */
function splitTyres(model, mesh, axle, spin, frontZ) {
  mesh.updateWorldMatrix(true, false);
  const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), pos = geo.attributes.position, idx = geo.index ? geo.index.array : null, n = idx ? idx.length : pos.count;
  const key = (i) => `${Math.round(pos.getX(i) * 500)},${Math.round(pos.getY(i) * 500)},${Math.round(pos.getZ(i) * 500)}`, ids = new Map(), root = [];
  const vid = (i) => { const k = key(i); let v = ids.get(k); if (v === undefined) { v = root.length; root.push(v); ids.set(k, v); } return v; };
  const find = (a) => { while (root[a] !== a) { root[a] = root[root[a]]; a = root[a]; } return a; };
  const tris = []; for (let i = 0; i < n; i += 3) { const t = [0, 1, 2].map((k) => idx ? idx[i + k] : i + k); const v = t.map(vid); root[find(v[1])] = find(v[0]); root[find(v[2])] = find(v[0]); tris.push([t, v[0]]); }
  const groups = new Map(); for (const [t, v] of tris) { const r = find(v); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(...t); }
  const build = (list) => { const g = new THREE.BufferGeometry(); for (const name of Object.keys(geo.attributes)) { const src = geo.attributes[name], arr = new src.array.constructor(list.length * src.itemSize); list.forEach((v, j) => { for (let c = 0; c < src.itemSize; c++) arr[j * src.itemSize + c] = src.array[v * src.itemSize + c]; }); g.setAttribute(name, new THREE.BufferAttribute(arr, src.itemSize, src.normalized)); } g.computeBoundingBox(); return g; };
  // the tyres are the big pieces; hubs, bolts and caps are small pieces that belong to the nearest big one (so they turn with their wheel)
  const lists = [...groups.values()], centre = (g) => g.boundingBox.getCenter(new THREE.Vector3());
  const bigIdx = lists.map((l, i) => i).filter((i) => lists[i].length > 5000), info = lists.map((l) => { const g = build(l); return centre(g); });
  const cell = bigIdx.map((i) => ({ c: info[i], list: [...lists[i]] }));
  lists.forEach((l, i) => { if (bigIdx.includes(i) || l.length < 60 || !cell.length) return; let best = cell[0], bd = 1e9; for (const q of cell) { const d = q.c.distanceTo(info[i]); if (d < bd) { bd = d; best = q; } } best.list.push(...l); });
  const parts = cell.map((q) => { const g = build(q.list); return { g, c: centre(g), n: q.list.length }; });
  parts.sort((a, b) => a.c.y - b.c.y);
  const wheels = parts.slice(0, 4), rest = parts.slice(4);                                                                  // (the spare is the highest one)
  const mid = wheels.reduce((t, p) => t + p.c.z, 0) / Math.max(1, wheels.length);
  for (const w of wheels) pivot(model, w.g, mesh.material, w.c.z > mid === frontZ, axle, spin, 'tyre');
  for (const r of rest) { const m = new THREE.Mesh(r.g, mesh.material); m.castShadow = m.receiveShadow = true; model.add(m); }   // the spare wheel and anything else stays put
  mesh.removeFromParent();
}

/** the moving parts of a model (or of any clone of it) */
export function rigOf(root) {
  const steer = [], spin = [], glow = [];
  root.traverse((o) => { if (o.userData?.role === 'steer') steer.push(o); else if (o.userData?.role === 'spin') spin.push(o); if (o.userData?.glow) glow.push(o); });
  return { steer: steer.filter((o) => o.userData.front), spin, glow };
}

const loaded = {};   // one load per model; every caller gets its own copy (the wheel rigs are found again by rigOf)
export async function loadCar(kind) {
  const spec = CAR_MODELS[kind]; if (!spec) throw new Error(`no model for ${kind}`);
  loaded[kind] ??= (spec.wheelGroups ? loadTruck(kind, spec) : loadCarOnce(kind, spec));
  return (await loaded[kind]).clone(true);
}

/** a model whose four wheels are groups of parts: face it along +z using where the wheels and the bonnet are, then give every wheel a steer -> spin pivot */
async function loadTruck(kind, spec) {
  const gltf = await loader.loadAsync(spec.url), model = gltf.scene; model.updateMatrixWorld(true);
  const groups = []; model.traverse((o) => { if (spec.wheelGroups.test(o.name) && !(o.parent && spec.wheelGroups.test(o.parent.name))) groups.push(o); });   // (the outermost group of each wheel, not its parts)
  if (groups.length !== 4) throw new Error(`${kind}: expected 4 wheels, found ${groups.length}`);
  const C = (o) => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
  let bonnet = null; model.traverse((o) => { if (!bonnet && /^bonnet/.test(o.name)) bonnet = o; });
  const bc = bonnet ? C(bonnet) : null, cs = groups.map(C), order = groups.map((g, i) => i);
  if (bc) order.sort((a, b) => Math.hypot(cs[a].x - bc.x, cs[a].z - bc.z) - Math.hypot(cs[b].x - bc.x, cs[b].z - bc.z));   // the two nearest the bonnet are the front wheels
  const front = new Set(order.slice(0, 2)), mid = (set) => { const v = new THREE.Vector3(); let n = 0; cs.forEach((c, i) => { if (set(i)) { v.add(c); n++; } }); return v.divideScalar(n); };
  const f = mid((i) => front.has(i)), r = mid((i) => !front.has(i)), fwd = f.sub(r);
  const aligned = new THREE.Group(); aligned.add(model); model.rotation.y = -Math.atan2(fwd.x, fwd.z); aligned.updateMatrixWorld(true);
  const meshes = []; model.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const seen = new Set();
  for (const m of meshes) {
    for (const mat of [].concat(m.material)) { if (seen.has(mat)) continue; seen.add(mat); if ('metalness' in mat) mat.metalness = Math.min(mat.metalness ?? 0, 0.55); if ('roughness' in mat) mat.roughness = Math.max(mat.roughness ?? 1, 0.35); mat.envMapIntensity = 1.15; if (mat.map) mat.map.anisotropy = 4; }
    m.castShadow = true; m.receiveShadow = true;
    let a = m, lit = false; for (let k = 0; k < 4 && a; k++, a = a.parent) if (spec.glow.test(a.name)) lit = true;
    if (lit) m.userData.glow = true;
  }
  const wheels = groups.map((g, i) => {
    const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), rad = (box.max.y - box.min.y) / 2;
    const steer = new THREE.Group(), spin = new THREE.Group(); steer.position.copy(c); aligned.add(steer); steer.add(spin); aligned.updateMatrixWorld(true); spin.attach(g);
    steer.userData = { role: 'steer', front: front.has(i) }; spin.userData = { role: 'spin', radius: rad, axle: spec.axle, spin: spec.spin, front: front.has(i), name: 'wheel' };
    return spin;
  });
  aligned.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(aligned); const k = spec.length / Math.max(box.getSize(new THREE.Vector3()).z, 0.01);
  aligned.scale.multiplyScalar(k); aligned.updateMatrixWorld(true); box = new THREE.Box3().setFromObject(aligned);
  for (const w of wheels) w.userData.radius *= k;
  const c = box.getCenter(new THREE.Vector3()), holder = new THREE.Group();
  aligned.position.set(-c.x, -box.min.y, -c.z); holder.add(aligned); holder.userData.size = box.getSize(new THREE.Vector3()); holder.userData.kind = kind;
  return holder;
}

async function loadCarOnce(kind, spec) {
  const gltf = await loader.loadAsync(spec.url), model = gltf.scene;
  model.updateMatrixWorld(true);
  const meshes = []; model.traverse((o) => { if (o.isMesh) meshes.push(o); });
  // lighting: the models are PBR and read dark under the game's soft light, so cap the metal, keep a little roughness and let the environment light them
  const seen = new Set();
  for (const m of meshes) {
    for (const mat of [].concat(m.material)) { if (seen.has(mat)) continue; seen.add(mat); if ('metalness' in mat) mat.metalness = Math.min(mat.metalness ?? 0, 0.55); if ('roughness' in mat) mat.roughness = Math.max(mat.roughness ?? 1, 0.35); mat.envMapIntensity = 1.15; if (mat.map) mat.map.anisotropy = 4; }
    m.castShadow = true; m.receiveShadow = true;
    if (spec.glow.test(m.name) || spec.glow.test(m.parent?.name ?? '')) { m.userData.glow = true; }
  }
  // the wheels
  if (spec.wheels) {
    for (const m of meshes) {
      const nm = `${m.name} ${m.parent?.name ?? ''} ${m.parent?.parent?.name ?? ''}`, w = spec.wheels.exec(nm);
      if (!w) continue; m.updateWorldMatrix(true, false);
      const geo = m.geometry.clone().applyMatrix4(m.matrixWorld); pivot(model, geo, m.material, w[1][0] === 'F', spec.axle, spec.spin, `wheel${w[1]}${w[2] ?? ''}`); m.removeFromParent();
    }
  } else if (spec.tires) {
    const t = meshes.find((m) => spec.tires.test(`${m.name} ${m.parent?.name ?? ''}`));
    if (t) splitTyres(model, t, spec.axle, spec.spin, true);
  }
  // the rest of the model sits in raw space too: bake nothing, just orient, scale and stand it on the ground
  model.rotation.y = spec.yaw; model.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(model); const sz = box.getSize(new THREE.Vector3());
  model.scale.multiplyScalar(spec.length / Math.max(sz.z, 0.01)); model.updateMatrixWorld(true); box = new THREE.Box3().setFromObject(model);
  model.traverse((o) => { if (o.userData?.role === 'spin') o.userData.radius *= model.scale.x; });                       // (the wheel radius in metres)
  const c = box.getCenter(new THREE.Vector3()), holder = new THREE.Group();
  model.position.set(-c.x, -box.min.y, -c.z); holder.add(model); holder.userData.size = box.getSize(new THREE.Vector3()); holder.userData.kind = kind;
  return holder;
}
