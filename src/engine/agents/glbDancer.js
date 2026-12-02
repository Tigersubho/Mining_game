import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

/**
 * The Polyfork showgirl (public/models/showgirl.glb, CC BY 4.0) as a casino dancer. Only three imports, so it also runs in a bare browser page.
 * Clips: 'Dance' and 'Idle' are the real ones in the file (Quaternius Universal Animation Library, CC0) with the legs re-solved so the feet stay planted;
 * 'sway', 'present', 'bras' and 'hips' are keyframed here (one key per beat, monotone cubic easing, baked to 30 Hz quaternion tracks, legs and arms by two-bone IK).
 * Every clip starts and ends with both feet on the same home spots, and the playlist only changes clip at a loop boundary, so a cross-fade never slides a foot.
 */
export const SHOWGIRL_URL = '/models/showgirl.glb';
export const FADE = 0.6, VANISH = 0.3, APPEAR = 0.4;
const BAKE = 30, JUMP = 0.8;

export const SETS = {
  stage: { rate: 1, loops: { sway: 2, present: 2, bras: 2, hips: 2, Dance: 6 }, list: ['sway', 'present', 'Dance', 'bras', 'hips'] },
  private: { rate: 0.72, loops: { sway: 2, present: 2, bras: 2, hips: 2, Idle: 1 }, list: ['sway', 'bras', 'present', 'Idle', 'hips'] },
};

// ---------------------------------------------------------------- the choreography
// Character space: +x = her left, +y = up, +z = the way she faces. Angles [pitch (+ = forward), yaw (+ = to her left), roll (+ = left side up)].
// An arm is [out, up, fwd] of the wrist from its shoulder (mirrored for the right arm) and the direction the elbow points; feet are offsets from the home spot.
const ARM = {
  low: { h: [0.17, -0.43, 0.08], e: [0.5, 0.1, -1] },
  soft: { h: [0.3, -0.33, 0.13], e: [0.4, -0.4, -1] },
  hip: { h: [0.075, -0.265, -0.008], e: [1, 0.05, -0.45], w: 1 },
  side: { h: [0.43, -0.14, 0.12], e: [0.1, -0.8, -1] },
  high: { h: [0.32, 0.32, 0.1], e: [0.5, -0.8, -0.3] },
  crown: { h: [-0.035, 0.415, 0.15], e: [1, 0.1, -0.15] },
  front: { h: [-0.03, -0.25, 0.35], e: [1, -0.4, 0] },
};
const FOOT = [0, 0, 0, 0, 0];                       // dx (outward), lift, dz, extra toe-out yaw, heel raise
const tap = [0.115, 0, 0.082, 0.25, 0.55], mid = [0.058, 0.055, 0.041, 0.12, 0.35];       // the toe tap out to the front corner, and the lifted half way there
const up = [0, 0, 0, 0, 0.42];                      // both heels up (toes stay down)
const BASE = { hip: [0, -0.017, 0], hr: [0, 0, 0], sp: [0, 0, 0], hd: [0, 0, 0], L: ARM.low, R: ARM.low, fl: FOOT, fr: FOOT };
/** one beat of a side-to-side weight shift: s = +1 over the left foot, -1 over the right, 0 passing through the dip */
const shift = (s, extra = {}) => ({ hip: [0.065 * s, s ? -0.018 : -0.036, 0], hr: [0, 0.1 * s, 0.085 * s], sp: [0, -0.07 * s, -0.12 * s], hd: [s ? 0 : 0.05, 0.1 * s, 0.07 * s], ...extra });

export const CHOREO = {
  sway: { beat: 0.6, keys: [
    shift(0, { L: ARM.low, R: ARM.low }), shift(1, { L: ARM.soft, R: ARM.low }), shift(0, { L: ARM.low, R: ARM.low }), shift(-1, { L: ARM.low, R: ARM.soft }),
    shift(0, { L: ARM.soft, R: ARM.soft }), shift(1, { L: ARM.side, R: ARM.hip }), shift(0, { L: ARM.soft, R: ARM.hip }), shift(-1, { L: ARM.low, R: ARM.hip }),
  ] },
  present: { beat: 0.6, keys: [
    { L: ARM.hip, R: ARM.hip },
    { hip: [-0.06, -0.019, 0], hr: [0, 0.08, -0.07], sp: [0, 0, 0.07], hd: [0, 0.1, 0], L: ARM.soft, R: ARM.hip, fl: mid },
    { hip: [-0.075, -0.017, 0], hr: [0, 0.18, -0.1], sp: [-0.04, 0.05, 0.11], hd: [-0.06, 0.2, 0.1], L: ARM.high, R: ARM.hip, fl: tap },
    { hip: [-0.06, -0.024, 0], hr: [0, 0.12, -0.07], sp: [0, 0, 0.07], hd: [0, 0.08, 0.04], L: ARM.side, R: ARM.hip, fl: mid },
    { hip: [0, -0.03, 0], L: ARM.hip, R: ARM.hip },
    { hip: [0.06, -0.019, 0], hr: [0, -0.08, 0.07], sp: [0, 0, -0.07], hd: [0, -0.1, 0], L: ARM.hip, R: ARM.soft, fr: mid },
    { hip: [0.075, -0.017, 0], hr: [0, -0.18, 0.1], sp: [-0.04, -0.05, -0.11], hd: [-0.06, -0.2, -0.1], L: ARM.hip, R: ARM.high, fr: tap },
    { hip: [0.06, -0.024, 0], hr: [0, -0.12, 0.07], sp: [0, 0, -0.07], hd: [0, -0.08, -0.04], L: ARM.hip, R: ARM.side, fr: mid },
  ] },
  bras: { beat: 0.65, keys: [
    { L: ARM.low, R: ARM.low, hd: [0.08, 0, 0] },
    { hip: [0, -0.03, 0], sp: [0.03, 0, 0], L: ARM.front, R: ARM.front, hd: [0.1, 0, 0] },
    { hip: [0.02, -0.017, 0], sp: [-0.02, 0.08, -0.03], L: ARM.side, R: ARM.side, hd: [0, 0.18, 0.04] },
    { hip: [0, 0.012, 0], sp: [-0.07, 0, 0], L: ARM.high, R: ARM.high, hd: [-0.12, 0, 0], fl: up, fr: up },
    { hip: [0, 0.018, 0], sp: [-0.08, 0, 0], L: ARM.crown, R: ARM.crown, hd: [-0.1, 0, 0], fl: up, fr: up },
    { hip: [-0.02, -0.015, 0], sp: [-0.03, -0.08, 0.03], hr: [0, -0.06, -0.03], L: ARM.high, R: ARM.high, hd: [-0.05, -0.18, -0.05] },
    { hip: [-0.04, -0.022, 0], hr: [0, -0.08, -0.05], sp: [0, -0.04, 0.06], L: ARM.side, R: ARM.side, hd: [0, -0.12, 0] },
    { hip: [0, -0.028, 0], L: ARM.soft, R: ARM.soft, hd: [0.06, 0, 0] },
  ] },
  hips: { beat: 0.6, keys: [
    { L: ARM.hip, R: ARM.hip, hip: [0, -0.027, 0] },
    { L: ARM.hip, R: ARM.hip, hip: [0.065, -0.021, 0], hr: [0, 0.06, 0.1], sp: [0, -0.05, -0.1], hd: [0, 0.12, 0.05] },
    { L: ARM.hip, R: ARM.hip, hip: [0, -0.028, 0.04], hr: [-0.1, 0, 0], sp: [0.08, 0, 0], hd: [0.02, 0, 0] },
    { L: ARM.hip, R: ARM.hip, hip: [-0.065, -0.021, 0], hr: [0, -0.06, -0.1], sp: [0, 0.05, 0.1], hd: [0, -0.12, -0.05] },
    { L: ARM.hip, R: ARM.hip, hip: [0, -0.026, -0.04], hr: [0.1, 0, 0], sp: [-0.07, 0, 0], hd: [-0.03, 0, 0] },
    { L: ARM.side, R: ARM.hip, hip: [0.065, -0.021, 0], hr: [0, 0.12, 0.1], sp: [0, 0.05, -0.09], hd: [-0.04, 0.22, 0.08] },
    { L: ARM.high, R: ARM.hip, hip: [0, -0.032, 0], sp: [-0.03, 0.12, 0], hd: [-0.05, 0.18, 0] },
    { L: ARM.side, R: ARM.hip, hip: [-0.065, -0.021, 0], hr: [0, 0.05, -0.1], sp: [0, 0, 0.09], hd: [0, 0, -0.06] },
  ] },
};
export const AUTHORED = Object.keys(CHOREO);

/** a wrist position as direction + distance from the shoulder: eased apart, a sweeping arm stays long instead of cutting across towards the body */
const reach = (h) => { const l = Math.hypot(...h); return [h[0] / l, h[1] / l, h[2] / l, l]; };
const flat = (k) => { const p = { ...BASE, ...k }; return [...p.hip, ...p.hr, ...p.sp, ...p.hd, ...reach(p.L.h), ...p.L.e, p.L.w ?? 0, ...reach(p.R.h), ...p.R.e, p.R.w ?? 0, ...p.fl, ...p.fr]; };
const unflat = (v) => { let i = 0; const t = (n) => v.slice(i, (i += n)); const arm = () => { const [x, y, z, l] = t(4), k = l / Math.hypot(x, y, z); return { h: [x * k, y * k, z * k], e: t(3), w: t(1)[0] }; }; return { hip: t(3), hr: t(3), sp: t(3), hd: t(3), L: arm(), R: arm(), fl: t(5), fr: t(5) }; };

/** periodic monotone cubic (Fritsch-Carlson): eases into every extreme and hold, never overshoots a planted foot */
export function loopCurve(vals, u) {
  const n = vals.length, i = Math.floor(u) % n, f = u - Math.floor(u), at = (k) => vals[(k + n) % n];
  const tan = (k) => { const a = at(k) - at(k - 1), b = at(k + 1) - at(k); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); };
  const f2 = f * f, f3 = f2 * f;
  return at(i) * (2 * f3 - 3 * f2 + 1) + tan(i) * (f3 - 2 * f2 + f) + at(i + 1) * (-2 * f3 + 3 * f2) + tan(i + 1) * (f3 - f2);
}

// ---------------------------------------------------------------- the solver (all bind-pose world rotations of this rig are identity)
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const euler = (p, y, r) => new THREE.Quaternion().setFromEuler(new THREE.Euler(p, y, r, 'YXZ'));
const _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
/** the rotation that takes the bone axis a0 to d, and the bend direction f0 (perpendicular to a0) towards f */
function aim(a0, f0, d, f) {
  const frame = (m, a, b) => { const y = b.clone().addScaledVector(a, -a.dot(b)).normalize(); return m.makeBasis(a, y, a.clone().cross(y)); };
  return new THREE.Quaternion().setFromRotationMatrix(frame(_m1, d, f).multiply(frame(_m2, a0, f0).transpose()));
}
/** two bones from `root` to `target`; the middle joint pokes towards `pole`. f0 = the bind direction the lower bone folds to; sign = +1 when it folds away from the pole */
function twoBone(root, target, a, b, pole, a0, f0) {
  const d = target.clone().sub(root), D = THREE.MathUtils.clamp(d.length(), Math.abs(a - b) + 0.03, (a + b) * 0.9985); d.normalize();
  const p = pole.clone().addScaledVector(d, -d.dot(pole)).normalize();
  const ca = THREE.MathUtils.clamp((a * a + D * D - b * b) / (2 * a * D), -1, 1);
  const d1 = d.clone().multiplyScalar(ca).addScaledVector(p, Math.sqrt(1 - ca * ca)), midP = root.clone().addScaledVector(d1, a);
  const d2 = root.clone().addScaledVector(d, D).sub(midP).normalize(), fold = p.clone().negate();
  const flexAt = (u) => fold.clone().addScaledVector(u, -u.dot(fold)).normalize();
  return [aim(a0, f0, d1, flexAt(d1)), aim(a0, f0, d2, flexAt(d2))];
}

function rigOf(gltf) {
  const root = clone(gltf.scene), bones = {};
  root.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  root.updateMatrixWorld(true);
  const rest = {}; for (const [n, b] of Object.entries(bones)) rest[n] = { p: b.position.clone(), q: b.quaternion.clone(), w: b.getWorldPosition(V()) };
  for (const n of ['Hips', 'Spine2', 'LeftArm', 'LeftHand', 'RightHand', 'LeftFoot', 'LeftToeBase', 'RightFoot']) if (!bones[n]) throw new Error(`showgirl glb: bone ${n} missing`);
  return { root, bones, rest };
}
const wq = (b) => b.getWorldQuaternion(new THREE.Quaternion());
/** give a bone this world rotation */
const setWorld = (b, q) => { b.quaternion.copy(wq(b.parent).invert().multiply(q)); b.updateMatrixWorld(true); };

/** both legs from the hips to the feet. foot = [dx outward, lift, dz, extra toe-out, heel raise] from the home stance */
function solveLegs(R, fl, fr) {
  const { bones: B, rest } = R;
  for (const [side, sx, f] of [['Left', 1, fl], ['Right', -1, fr]]) {
    const up_ = B[`${side}UpLeg`], low = B[`${side}Leg`], foot = B[`${side}Foot`], toe = B[`${side}ToeBase`], r = rest[`${side}Foot`].w;
    const yaw = sx * (0.14 + f[3]), heel = Math.max(0, f[4]), lift = Math.max(0, f[1]);
    const yq = euler(0, yaw, 0), q = yq.clone().multiply(euler(heel, 0, 0));
    const home = V(r.x + sx * (0.012 + f[0]), r.y, r.z + sx * 0.012 + f[2]);
    const arm = rest[`${side}ToeBase`].w.clone().sub(r);                                   // ankle -> ball of the foot: the heel rises about the ball
    const ankle = home.clone().add(arm.clone().applyQuaternion(yq)).sub(arm.clone().applyQuaternion(q)); ankle.y += lift;
    const hip = up_.getWorldPosition(V());
    const [qa, qb] = twoBone(hip, ankle, rest[`${side}UpLeg`].w.distanceTo(rest[`${side}Leg`].w), rest[`${side}Leg`].w.distanceTo(r), V(sx * 0.12, 0, 1).applyQuaternion(yq), V(0, -1, 0), V(0, 0, -1));
    setWorld(up_, qa); setWorld(low, qb); setWorld(foot, q); setWorld(toe, yq);
  }
}

function applyPose(R, P) {
  const { bones: B, rest } = R;
  for (const [n, r] of Object.entries(rest)) { B[n].position.copy(r.p); B[n].quaternion.copy(r.q); }
  B.Hips.position.add(V(...P.hip)); B.Hips.quaternion.copy(euler(...P.hr));
  for (const n of ['Spine', 'Spine1', 'Spine2']) B[n].quaternion.copy(euler(P.sp[0] / 3, P.sp[1] / 3, P.sp[2] / 3));
  B.Neck.quaternion.copy(euler(P.hd[0] / 2, P.hd[1] / 2, P.hd[2] / 2)); B.Head.quaternion.copy(B.Neck.quaternion);
  R.root.updateMatrixWorld(true);
  for (const [side, sx, A] of [['Left', 1, P.L], ['Right', -1, P.R]]) {
    const sh = B[`${side}Shoulder`], arm = B[`${side}Arm`], fore = B[`${side}ForeArm`], hand = B[`${side}Hand`];
    sh.quaternion.copy(euler(0, 0, sx * 0.32 * THREE.MathUtils.smoothstep(A.h[1], -0.2, 0.4))); sh.updateMatrixWorld(true);   // the collar bone rises with a raised arm
    const chest = wq(B.Spine2), s = arm.getWorldPosition(V()), mirror = (v) => V(sx * v[0], v[1], v[2]).applyQuaternion(chest);
    const [qa, qb] = twoBone(s, s.clone().add(mirror(A.h)), rest[`${side}Arm`].w.distanceTo(rest[`${side}ForeArm`].w), rest[`${side}ForeArm`].w.distanceTo(rest[`${side}Hand`].w), mirror(A.e), V(sx, 0, 0), V(0, 0, 1));
    setWorld(arm, qa); setWorld(fore, qb);
    hand.quaternion.copy(euler(0, -sx * 0.12, -sx * 0.1)); hand.updateMatrixWorld(true);   // a soft wrist
    if (A.w > 0) {                                                                         // on the hip the fingers turn down along it (bend capped at 1.3 rad)
      const axis = V(sx, 0, 0).applyQuaternion(qb), down = mirror([-0.12, -0.9, 0.2]).normalize(), turn = new THREE.Quaternion().setFromUnitVectors(axis, down);
      const angle = axis.angleTo(down), part = new THREE.Quaternion().slerp(turn, A.w * Math.min(1, 1.3 / angle));
      setWorld(hand, part.multiply(wq(hand)));
    }
  }
  solveLegs(R, P.fl, P.fr);
}

function bakeClip(R, name, duration, pose) {
  const names = Object.keys(R.bones).filter((n) => !n.startsWith('Face_') && !n.startsWith('attach'));
  const n = Math.max(2, Math.round(duration * BAKE)), times = new Float32Array(n + 1), q = names.map(() => new Float32Array((n + 1) * 4)), hp = new Float32Array((n + 1) * 3);
  for (let i = 0; i <= n; i++) {
    times[i] = (duration * i) / n; pose(i === n ? 0 : times[i]);                          // (the last key IS the first: the loop has no seam)
    names.forEach((b, k) => {
      const v = R.bones[b].quaternion.clone(), a = q[k];
      if (i && v.x * a[i * 4 - 4] + v.y * a[i * 4 - 3] + v.z * a[i * 4 - 2] + v.w * a[i * 4 - 1] < 0) v.set(-v.x, -v.y, -v.z, -v.w);
      v.toArray(a, i * 4);
    });
    R.bones.Hips.position.toArray(hp, i * 3);
  }
  return new THREE.AnimationClip(name, duration, [...names.map((b, k) => new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, times, q[k])), new THREE.VectorKeyframeTrack('Hips.position', times, hp)]);
}

/** how the two real clips are fitted to a dancer in heels: the range the hips height is mapped into (their own bob, no deep slouch) and how much of the forward stoop is taken out (rad) */
export const REAL = { Dance: { y: [-0.062, -0.018], lift: 0.09 }, Idle: { y: [-0.026, -0.018], lift: 0.15 } };

/** a real clip of the file with its upper body and hips kept and its legs re-solved onto the home stance */
function plantClip(R, gltf, name) {
  const src = gltf.animations.find((c) => c.name === name); if (!src) throw new Error(`showgirl glb: clip ${name} missing`);
  const interp = src.tracks.map((t) => { const [bone, prop] = t.name.split('.'); return { bone, prop, f: t.createInterpolant() }; });
  const hy = src.tracks.find((t) => t.name === 'Hips.position').values.filter((_, i) => i % 3 === 1), lo = Math.min(...hy), span = Math.max(...hy) - lo || 1;
  const { y, lift } = REAL[name], r = R.rest.Hips.p;
  return bakeClip(R, name, src.duration, (time) => {
    for (const [n, q] of Object.entries(R.rest)) { R.bones[n].position.copy(q.p); R.bones[n].quaternion.copy(q.q); }
    for (const { bone, prop, f } of interp) { const b = R.bones[bone]; if (b) b[prop].fromArray(f.evaluate(time)); }
    const h = R.bones.Hips.position;
    h.set(r.x + THREE.MathUtils.clamp(h.x - r.x, -0.08, 0.08), r.y + y[0] + ((h.y - lo) / span) * (y[1] - y[0]), r.z + THREE.MathUtils.clamp(h.z - r.z, -0.06, 0.06));
    R.bones.Spine1.quaternion.premultiply(euler(-lift, 0, 0)); R.bones.Neck.quaternion.premultiply(euler(lift * 0.25, 0, 0));
    R.root.updateMatrixWorld(true); solveLegs(R, FOOT, FOOT);
  });
}

const cache = new WeakMap();
/** name -> AnimationClip, built once per loaded file */
export function buildClips(gltf) {
  let c = cache.get(gltf); if (c) return c;
  const R = rigOf(gltf); c = {};
  for (const [name, { beat, keys }] of Object.entries(CHOREO)) {
    const K = keys.map(flat), cols = K[0].map((_, j) => K.map((k) => k[j]));
    c[name] = bakeClip(R, name, beat * keys.length, (t) => applyPose(R, unflat(cols.map((v) => loopCurve(v, t / beat)))));
  }
  for (const name of ['Dance', 'Idle']) c[name] = plantClip(R, gltf, name);
  cache.set(gltf, c); return c;
}

// ---------------------------------------------------------------- one dancer
const ease = (x) => { const t = THREE.MathUtils.clamp(x, 0, 1); return t * t * (3 - 2 * t); };

/**
 * A Puppet look-alike for casinoNpcs: root, place, animate(dt), plus setMode('stage' | 'private').
 * opts: set, index (who she is: playlist position and phase), clip + offset (s) to pin the start, loop = true to stay on one clip.
 * A jump in place() (stage <-> booth) fades her out where she is, moves her unseen, and fades her in.
 */
export class GlbDancer {
  constructor(gltf, { set = 'stage', index = 0, clip, offset, loop = false } = {}) {
    this.clips = buildClips(gltf);
    this.root = new THREE.Group(); this.model = clone(gltf.scene); this.root.add(this.model);
    this.materials = [];
    this.model.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone(); o.material.alphaHash = true; this.materials.push(o.material);   // (dithered fade: no sorting problems, opaque at opacity 1)
      o.castShadow = true; if (o.isSkinnedMesh) o.boundingSphere = new THREE.Sphere(V(0, 0.9, 0), 1.4);
    });
    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {}; for (const [n, c] of Object.entries(this.clips)) { const a = this.mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); this.actions[n] = a; }
    this.set = set; this.index = index; this.loop = loop;
    const list = SETS[set].list, name = clip ?? list[index % list.length];
    this.cur = { name, t: offset ?? ((index * 0.37 + 0.11) % 1) * this.duration(name), loops: 0 };
    this.prev = null; this.mix = 0; this.queued = null; this.jump = null; this.placed = false; this.fadeIn = 1;
    this.pose();                                                                           // posed from the very first frame: never the T-pose
  }

  duration(name) { return this.clips[name ?? this.cur.name].duration; }
  /** true while a teleport fade is running (keep calling animate) */
  get moving() { return !!this.jump || this.fadeIn < 1; }

  /** cross-fade to a clip (queued while another fade is running) */
  play(name) {
    if (!this.actions[name]) return;
    if (this.prev) { this.queued = name; return; }
    if (name === this.cur.name) return;
    this.prev = this.cur; this.cur = { name, t: 0, loops: 0 }; this.mix = 0;
  }

  setMode(set) { if (set === this.set || !SETS[set]) return; this.set = set; this.queued = null; this.play(SETS[set].list[set === 'stage' ? this.index % SETS[set].list.length : 0]); if (!this.root.visible) { this.prev = null; this.pose(); } }   // unseen: no blend needed

  place(x, y, z, h) {
    const p = this.root.position;
    if (this.placed && this.root.visible && (x - p.x) ** 2 + (y - p.y) ** 2 + (z - p.z) ** 2 > JUMP * JUMP) { this.jump = { x, y, z, h, t: this.jump ? this.jump.t : VANISH * (1 - this.fadeIn) }; return; }
    this.jump = null; p.set(x, y, z); this.root.rotation.y = h; this.placed = true;
  }

  opacity(a) { this.fadeIn = a; for (const m of this.materials) m.opacity = a; }

  /** arrive: move now, already in the right dance, no blend left over */
  arrive() {
    const j = this.jump; this.root.position.set(j.x, j.y, j.z); this.root.rotation.y = j.h; this.jump = null;
    if (this.queued) { this.cur = { name: this.queued, t: 0, loops: 0 }; this.queued = null; }
    this.prev = null; this.cur.t = 0; this.cur.loops = 0; this.opacity(0);
  }

  animate(dt) {
    dt = Math.min(Math.max(dt, 0), 0.1);
    if (this.jump) { this.jump.t += dt; if (this.jump.t >= VANISH) this.arrive(); else this.opacity(1 - ease(this.jump.t / VANISH)); }
    else if (this.fadeIn < 1) this.opacity(Math.min(1, this.fadeIn + dt / APPEAR));
    const S = SETS[this.set], step = dt * S.rate, c = this.cur, d = this.duration(c.name), before = Math.floor(c.t / d);
    c.t += step; if (this.prev) { this.prev.t += step; this.mix += dt / FADE; if (this.mix >= 1) { this.prev = null; const q = this.queued; this.queued = null; if (q) this.play(q); } }
    if (!this.loop && !this.prev && this.cur === c && Math.floor(c.t / d) > before && ++c.loops >= (S.loops[c.name] ?? 1)) {
      const next = S.list[(S.list.indexOf(c.name) + 1) % S.list.length], over = c.t % d;      // only here, at the boundary: both feet are home
      this.play(next); this.cur.t = over;
    }
    this.pose();
  }

  pose() {
    const w = this.prev ? ease(this.mix) : 1;
    for (const [n, a] of Object.entries(this.actions)) {
      const s = n === this.cur.name ? this.cur : this.prev && n === this.prev.name ? this.prev : null;
      a.setEffectiveWeight(s === null ? 0 : s === this.cur ? w : 1 - w);
      if (s) a.time = ((s.t % this.duration(n)) + this.duration(n)) % this.duration(n);
    }
    this.mixer.update(0);
  }

  dispose() { this.mixer.stopAllAction(); for (const m of this.materials) m.dispose(); }
}
