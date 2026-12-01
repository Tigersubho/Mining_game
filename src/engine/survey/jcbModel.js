import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * The excavator as the JCB backhoe loader (/models/jcb.glb), rigged here (the file has no skeleton, but its parts are separate nodes):
 *   four wheel groups   -> spin about the axle; the front pair also steers
 *   the backhoe arm     -> `swing` (the whole rear assembly turns about a vertical axis), `arm` (boom + stick, one rigid piece, about its top pin),
 *                          `bucket` (curls about the pin at the end of the arm)
 * The model is drawn loader-first along +z (the way it drives), 7.6 m long, standing on the ground, centred on its origin.
 * Returns null parts as `null` if the file does not have them: the caller keeps the low-poly machine then.
 */
const LENGTH = 7.6;
// pivots in the file's own (world) units; found from the model: the swing axis at the rear mount, the pin at the top of the arm, the pin where the bucket hangs
const P = { swing: [0, 0, -0.057], arm: [0, 0.0195, -0.0575], bucket: [0, -0.0205, -0.0695] };

export async function loadJcb(url = '/models/jcb.glb') {
  const gltf = await new GLTFLoader().loadAsync(url), root = gltf.scene;
  root.updateMatrixWorld(true);
  const get = (n) => root.getObjectByName(n);
  const wheelsOf = { fl: get('f_l_t'), fr: get('f_r_t'), bl: get('b_l_t'), br: get('b_r_t') }, back = get('backcontrol'), armMesh = get('pCylinder112'), bucketMesh = get('group31');
  if (!Object.values(wheelsOf).every(Boolean) || !back || !armMesh || !bucketMesh) return null;
  for (const m of [back, armMesh]) m.updateWorldMatrix(true, true);
  const mk = (parent, at) => { const g = new THREE.Group(); g.position.set(...at); parent.add(g); g.updateMatrixWorld(true); return g; };
  const rig = { wheels: [], parts: {} };
  // ---- wheels: steer (front) -> spin, at the wheel centre
  for (const [k, w] of Object.entries(wheelsOf)) {
    const box = new THREE.Box3().setFromObject(w), c = box.getCenter(new THREE.Vector3()), r = (box.max.y - box.min.y) / 2;
    const steer = mk(root, c.toArray()), spin = new THREE.Group(); steer.add(spin); spin.updateMatrixWorld(true); spin.attach(w);
    steer.name = 'jcb_steer'; spin.name = 'jcb_spin'; spin.userData = { front: k[0] === 'f', radius: r };
    rig.wheels.push({ steer, spin, front: k[0] === 'f', radius: r });
  }
  // ---- the backhoe: swing -> arm -> bucket (the hydraulic rams and pins stay on the body)
  const swing = mk(root, P.swing), armP = new THREE.Group(); armP.position.set(P.arm[0] - P.swing[0], P.arm[1] - P.swing[1], P.arm[2] - P.swing[2]); swing.add(armP); armP.updateMatrixWorld(true);
  const bucketP = new THREE.Group(); bucketP.position.set(P.bucket[0] - P.arm[0], P.bucket[1] - P.arm[1], P.bucket[2] - P.arm[2]); armP.add(bucketP); bucketP.updateMatrixWorld(true);
  swing.attach(back); armP.attach(armMesh); bucketP.attach(bucketMesh);
  swing.name = 'jcb_swing'; armP.name = 'jcb_arm'; bucketP.name = 'jcb_bucket';
  rig.parts.swing = swing; rig.parts.arm = armP; rig.parts.bucket = bucketP;
  // (the loader arm is made of many separate fragments: it stays as it is on the machine)
  // ---- the model's materials: PBR from a modelling package, so keep the metal down and let the environment light it
  const seen = new Set();
  root.traverse((o) => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; for (const m of [].concat(o.material)) { if (seen.has(m)) continue; seen.add(m); if ('metalness' in m) m.metalness = Math.min(m.metalness ?? 0, 0.4); if ('roughness' in m) m.roughness = Math.max(m.roughness ?? 1, 0.45); m.envMapIntensity = 1.1; } });
  // ---- size, stand it on the ground, centre it
  const holder = new THREE.Group(); holder.add(root);
  holder.updateMatrixWorld(true); let box = new THREE.Box3().setFromObject(root), sz = box.getSize(new THREE.Vector3());
  const k = LENGTH / Math.max(sz.z, 1e-6); root.scale.setScalar(k); holder.updateMatrixWorld(true); box = new THREE.Box3().setFromObject(root);
  const c = box.getCenter(new THREE.Vector3()); root.position.set(-c.x, -box.min.y, -c.z); holder.updateMatrixWorld(true);
  for (const w of rig.wheels) { w.radius *= k; w.spin.userData.radius = w.radius; }
  // the tip of the backhoe bucket (teeth) in the holder's frame, in the stowed pose: where it bites the ground
  const bb = new THREE.Box3().setFromObject(bucketMesh); const tip = new THREE.Object3D(); bucketMesh.parent.worldToLocal(tip.position.copy(new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.min.y + 0.01, bb.max.z - 0.02)));
  tip.name = 'jcb_tip'; bucketMesh.parent.add(tip); rig.tip = tip;
  holder.userData = { jcb: true };
  const tw = new THREE.Vector3(); tip.getWorldPosition(tw); holder.worldToLocal(tw); holder.userData.reach = Math.abs(tw.z);   // metres behind the origin (the dig point in the stowed pose)
  return holder;
}

/** put the rig in a pose: { swing, arm, bucket } for the backhoe, wheel roll `spin` (metres rolled) and `steer` (rad) */
export function poseJcb(rig, p = {}) {
  const set = (o, a) => { if (o) o.rotation.x = a; };
  if (rig.parts.swing) rig.parts.swing.rotation.y = p.swing ?? 0;
  set(rig.parts.arm, p.arm ?? 0); set(rig.parts.bucket, p.bucket ?? 0);
  for (const w of rig.wheels) { w.spin.rotation.x = (p.spin ?? 0) / (w.radius || 0.5); if (w.front) w.steer.rotation.y = p.steer ?? 0; }
}

/** the moving parts of a model (or of a clone of it), found again by name */
export function rigOfJcb(root) {
  const rig = { wheels: [], parts: {}, tip: null };
  const by = {}; root.traverse((o) => { if (o.name?.startsWith('jcb_')) (by[o.name] ??= []).push(o); });
  rig.parts.swing = by.jcb_swing?.[0]; rig.parts.arm = by.jcb_arm?.[0]; rig.parts.bucket = by.jcb_bucket?.[0]; rig.tip = by.jcb_tip?.[0] ?? null;
  for (const spin of by.jcb_spin ?? []) rig.wheels.push({ spin, steer: spin.parent, front: !!spin.userData.front, radius: spin.userData.radius });
  rig.reach = root.userData.reach ?? 2;
  return rig.parts.swing && rig.parts.arm && rig.parts.bucket && rig.tip && rig.wheels.length === 4 ? rig : null;
}
