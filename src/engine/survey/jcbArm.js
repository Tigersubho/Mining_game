import * as THREE from 'three';
import { loadJcb, rigOfJcb, poseJcb } from './jcbModel.js';

/**
 * Puts the JCB (jcbModel.js) on an excavator group made by createExcavator() and drives it from the same arm poses the low-poly machine uses
 * (`{ swing, boom, stick, bucket }` from armPose / armIK), so the called excavator, the construction-site machine and ATS Mining's excavation runs
 * all move the JCB without changes to their own logic. Without the file (or in tests) the low-poly machine simply stays.
 *
 *   driving   : loader first, the wheels roll with the distance moved and the front pair steers with the turning
 *   digging   : the machine turns round (the backhoe is at its rear) and edges up so that the bucket reaches the dig point `STAND` metres from where it parks
 */
const STAND = 6.2;                                                  // the distance at which the low-poly machine parks from its dig point (plan.js / excavator.js)
const L1 = Math.hypot(0.7, 4.5), O1 = Math.atan2(0.7, 4.5), L2 = Math.hypot(0.2, 2.8), O2 = Math.atan2(-0.2, 2.8);   // the low-poly arm's two links
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

let loading = null;
function proto() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  loading ??= new Promise((r) => setTimeout(r, 2500)).then(() => loadJcb()).catch((e) => { console.warn('jcb.glb unavailable, keeping the low-poly excavator:', e?.message); return null; });
  return loading;
}

/** swap the look of an excavator group for the JCB (when the model has loaded): returns a promise of true / false */
export async function installJcb(group) {
  const h = await proto(); if (!h) return false;
  const holder = h.clone(true), rig = rigOfJcb(holder); if (!rig) return false;
  for (const c of group.children) c.visible = false;               // (the low-poly machine, kept as the fallback)
  group.add(holder);
  group.userData.jcb = { holder, rig, flip: 0, shift: 0, arm: 0, bucket: -0.5, swing: 0, roll: 0, steer: 0, px: null, pz: null, ph: null, bt: 0, at: 0, st: 0 };
  return true;
}

/** the JCB's own joint angles for a low-poly arm pose */
export function armToJcb(a) {
  const alpha = O1 - a.boom, beta = -(a.boom + a.stick) + O2, y = L1 * Math.sin(alpha) + L2 * Math.sin(beta), phi = a.boom + a.stick + a.bucket;
  return { swing: a.swing, arm: clamp((y + 1.3) * 0.34, 0, 0.85), bucket: clamp(-phi * 0.75, -0.95, 0.95) };
}

/**
 * Pose the JCB on `mesh` for the arm pose `a`. `digging` turns the machine round and sets the bucket on the dig point; otherwise it travels (arm stowed).
 * `dt` smooths the movement; `snap` jumps straight to the pose. `creep` (default true) lets the machine edge up to the dig point while digging.
 * Returns false when this group has no JCB (the caller poses the low-poly arm itself, which it does anyway).
 */
export function applyArm(mesh, a, { digging = false, dt = 1 / 60, snap = false, creep = true } = {}) {
  const J = mesh.userData.jcb; if (!J) return false;
  const k = snap ? 1 : 1 - Math.exp(-7 * Math.max(dt, 0)), g = digging ? armToJcb(a) : { swing: 0, arm: 0, bucket: -0.5 };
  J.arm += (g.arm - J.arm) * k; J.bucket += (g.bucket - J.bucket) * k; J.swing += (g.swing - J.swing) * k;
  const kf = snap ? 1 : 1 - Math.exp(-2.6 * Math.max(dt, 0));
  J.flip += ((digging ? Math.PI : 0) - J.flip) * kf; J.shift += ((digging && creep ? STAND - (J.rig.reach ?? 2) : 0) - J.shift) * kf;
  J.holder.rotation.y = J.flip; J.holder.position.z = J.shift;
  // the wheels: roll with the distance driven along the heading, the front pair turns with the turning
  const x = mesh.position.x, z = mesh.position.z, h = mesh.rotation.y;
  if (J.px !== null && dt > 0 && !snap) {
    const ds = (x - J.px) * Math.sin(h) + (z - J.pz) * Math.cos(h), sp = ds / dt, dh = angDiff(h, J.ph) / dt;
    if (Math.abs(ds) < 3) { J.roll += ds; const want = clamp(Math.atan2(dh * 2.6, Math.max(Math.abs(sp), 1.2)) * (sp < -0.2 ? -1 : 1), -0.5, 0.5); J.steer += (want - J.steer) * (1 - Math.exp(-10 * dt)); }
  }
  J.px = x; J.pz = z; J.ph = h;
  poseJcb(J.rig, { swing: J.swing, arm: J.arm, bucket: J.bucket, spin: J.roll, steer: J.steer });
  if (snap) mesh.updateMatrixWorld(true);
  return true;
}

/** world position of the JCB's bucket teeth (soil bursts, the spoil heap), or null without a JCB */
export function jcbTip(mesh, out = new THREE.Vector3()) {
  const J = mesh.userData.jcb; if (!J) return null;
  mesh.updateMatrixWorld(true); return J.rig.tip.getWorldPosition(out);
}
