import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Batch } from '../world/batch.js';
import { createPickaxe, createScubaGear } from './gear.js';
import { OUTFITS } from './outfits.js';
import { swingCurve } from './poses.js';

const HEIGHT = 1.75, SWING_TIME = 0.6, IMPACT_AT = 0.3;
const TORSO_X = 0.18;                                    // the shirt faces further out than this from the body axis are sleeves
const SHAFT_Y = 0.3;                                     // trousers below this height are boot shafts (miner, army)
const CAMO = [0x2f3a1e, 0x6b5a36, 0x8a8f5a, 0x1f2a14];

/** the rigged models: bone and clip names, and which of their materials the outfits recolour (the rest, skin / hair / eyes, stay). Both are Quaternius, CC0 (CREDITS.md). */
export const MODELS = {
  hero_f: { bones: { chest: 'Chest', hand: 'WristR' }, clips: { idle: 'Idle', walk: 'Walk', run: 'Run' }, kind: { LightBlue: 'pants', White: 'sole', Red_Dark: 'shoe', LightBrown: 'shirt' }, grip: -0.05 },
  // "Man": one body mesh whose Skin also covers the legs, feet and hands (painted as trousers / shoes by region); his shoes are the black 'Eyes' faces near the floor
  hero_m: { bones: { chest: 'Torso', hand: 'PalmR' }, clips: { idle: 'Man_Idle', walk: 'Man_Walk', run: 'Man_Run' }, kind: { Shirt: 'shirt', Pants: 'pants', Socks: 'sole', Skin: 'body', Eyes: 'dark' }, grip: 0 },
  // Polyfork "Surveyor" (CC BY 4.0): Mixamo bone names, its own vertex-coloured clothes (no outfit recolouring, no merge: 8 meshes), landmarks (m) set by hand
  surveyor: { own: true, bones: { chest: 'Spine2', hand: 'RightHand' }, names: { abd: 'Spine', uaR: 'RightArm', laR: 'RightForeArm', uaL: 'LeftArm', laL: 'LeftForeArm', ulL: 'LeftUpLeg', llL: 'LeftLeg', ulR: 'RightUpLeg', llR: 'RightLeg' }, clips: { idle: 'Idle', walk: 'Walk', run: 'Run' }, kind: {}, grip: 0,
    size: { top: 1.75, hw: 0.1, cx: 0, cz: 0, eyeY: 1.65, front: 0.1, pantsTop: 0.95, backZ: -0.12, torsoX: 0 } },
};

/** what each closet outfit looks like on the 3D man: clothes are vertex colours of his one skinned mesh; hats and the tie are small meshes on his bones */
export const HERO_OUTFITS = {
  miner: { sleeves: 0x3a5a78, torso: 0xff7a1a, pants: 0x3d3a36, boots: 0x2b2420, sole: 0x151210, shaft: true, hat: { kind: 'hard', color: 0xffc400 } },
  suit: { sleeves: 0x1b2430, torso: 0x1b2430, collar: 0xf2f4f6, pants: 0x1b2430, boots: 0x111111, sole: 0x050505, tie: 0xb03a2e },
  casual: { sleeves: 0xd9633a, torso: 0xd9633a, pants: 0x3a5a8a, boots: 0xe8e8e8, sole: 0xb0b0b0, hat: { kind: 'cap', color: 0x2a2a2a } },
  army: { sleeves: 0x55663a, torso: 0x3b4a2a, pants: 0x4b5a32, camo: true, belt: 0x2a2418, boots: 0x2a2418, sole: 0x120f0a, shaft: true, hat: { kind: 'hard', color: 0x4a5a2e } },
};

const X = new THREE.Vector3(1, 0, 0), ONE = new THREE.Vector3(1, 1, 1), ZERO = new THREE.Vector3(), IDENT = new THREE.Quaternion();
const rx = (a) => new THREE.Quaternion().setFromAxisAngle(X, a);
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _p = new THREE.Vector3(), _v = new THREE.Vector3(), _c = new THREE.Color();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const damp = THREE.MathUtils.damp, clamp = THREE.MathUtils.clamp;
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const hash = (x, y, z) => { let h = (Math.floor(x * 14) * 73856093) ^ (Math.floor(y * 14) * 19349663) ^ (Math.floor(z * 14) * 83492791); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };

/** the four skinned meshes of the model (legs, feet, body, head) become ONE (one draw call, one skeleton), non-indexed so every face can have its own colour */
function mergeBody(model, KIND) {
  const meshes = []; model.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  if (!meshes.length) throw new Error('hero.glb has no skinned mesh');
  const first = meshes[0], parts = [], geos = []; let at = 0;
  for (const m of meshes) {
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k);
    const n = g.attributes.position.count, mat = m.material.name;
    parts.push({ start: at, count: n, mat, head: /Head/.test(m.name), kind: KIND[mat] ?? 'fixed', base: m.material.color.clone() }); at += n; geos.push(g);
  }
  const geo = mergeGeometries(geos); geos.forEach((g) => g.dispose());
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(at * 3), 3));
  const body = new THREE.SkinnedMesh(geo); body.frustumCulled = false; body.castShadow = true;
  first.parent.add(body); body.bind(first.skeleton, first.bindMatrix);
  for (const m of meshes) { m.removeFromParent(); m.geometry.dispose(); }
  return { body, parts };
}

/**
 * The player's body as a rigged 3D man (Quaternius "Casual Character", CC0: public/models/hero.glb). The same API as LowPolyCharacter:
 * root, setOutfit, setSensorModel, setHeld, setTool (the `tool` field), setEquipped, setScuba, setLamp, swing, swingT, onImpact, update(dt, state).
 * Real clips (AnimationMixer): idle, walk, run, blended by speed. Bone-driven on top of them (rotations about the CHARACTER's axes, like Puppet's arm pivots):
 * the pickaxe swing, the instrument / carry arm, jump, swim, treading water, sitting. Faces +Z, 1.75 m tall, feet at y = 0.
 */
export class RiggedCharacter {
  constructor(material, gltf, skin = 'hero_f') {
    const M = this.model_ = MODELS[skin]; this.skin = skin; this.material = material; this.outfit = 'miner';
    this.root = new THREE.Group();
    const model = this.model = clone(gltf.scene); this.root.add(model);
    const own = M.own; let body, parts = [];
    if (own) model.traverse((o) => { if (o.name === 'attach-righthand-mesh') o.visible = false;   // (his own total station and tripod: the game gives the hand its pickaxe / instruments)
      if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    else { ({ body, parts } = mergeBody(model, M.kind)); this.body = body; this.parts = parts; body.material = material; }
    const B = this.bones = {};
    for (const [k, n] of Object.entries({ ...M.bones, hips: 'Hips', abd: 'Abdomen', neck: 'Neck', head: 'Head', uaR: 'UpperArmR', laR: 'LowerArmR', uaL: 'UpperArmL', laL: 'LowerArmL', ulL: 'UpperLegL', llL: 'LowerLegL', ulR: 'UpperLegR', llR: 'LowerLegR', ...M.names })) {
      B[k] = model.getObjectByName(n); if (!B[k]) throw new Error(`hero.glb: bone ${n} missing`);
    }

    // scale to HEIGHT with the feet on the ground, centred on the hips (the bind pose, measured on the skinned vertices)
    const posed = () => { model.updateMatrixWorld(true); const bb = new THREE.Box3(); model.traverse((o) => { if (o.isSkinnedMesh) { o.skeleton.update(); o.boundingBox = null; o.computeBoundingBox(); bb.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld)); } }); return bb; };   // (own-clothes models: no merged body to walk, the bounding box is enough)
    const verts = () => { model.updateMatrixWorld(true); body.skeleton.update(); const n = body.geometry.attributes.position.count, P = new Float32Array(n * 3); for (let i = 0; i < n; i++) { body.getVertexPosition(i, _v).applyMatrix4(body.matrixWorld); _v.toArray(P, i * 3); } return P; };
    let P = own ? null : verts(), lo = Infinity, hi = -Infinity;
    if (own) { const bb = posed(); lo = bb.min.y; hi = bb.max.y; } else for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); }
    const s = HEIGHT / (hi - lo), hp = B.hips.getWorldPosition(new THREE.Vector3());
    model.scale.setScalar(s); model.position.set(-hp.x * s, -lo * s, -hp.z * s); this.y0 = model.position.y;
    if (!own) P = verts(); else model.updateMatrixWorld(true);
    this.inv = {}; for (const k of ['chest', 'head']) this.inv[k] = B[k].matrixWorld.clone().invert();   // bind-pose world -> bone space (root is at the origin now)

    // one centroid per face, and the landmarks the outfits and gear are sized from
    if (own) this.size = M.size;
    else {
    const nf = P.length / 9; this.C = new Float32Array(nf * 3);
    for (let f = 0; f < nf; f++) for (let a = 0; a < 3; a++) this.C[f * 3 + a] = (P[f * 9 + a] + P[f * 9 + 3 + a] + P[f * 9 + 6 + a]) / 3;
    const hy = B.head.getWorldPosition(new THREE.Vector3()).y, male = skin === 'hero_m';   // (the male's head is no mesh of its own: his skin above the head bone)
    const box = (pred) => { const b = new THREE.Box3(); for (const p of parts) for (let i = p.start; i < p.start + p.count; i++) if (pred(p, P[i * 3 + 1])) b.expandByPoint(_v.fromArray(P, i * 3)); return b; };
    const skull = box((p, y) => (male ? p.mat === 'Skin' && y > hy : p.head && p.mat === 'Skin')), hair = box((p) => p.mat === 'Hair'), eyes = box((p, y) => (male ? p.mat === 'Eyes' && y > hy : p.mat === 'Eye')), shirt = box((p) => p.kind === 'shirt'), pants = box((p) => p.kind === 'pants');
    this.size = { top: hair.max.y, hw: (skull.max.x - skull.min.x) / 2, cx: (skull.max.x + skull.min.x) / 2, cz: (skull.max.z + skull.min.z) / 2, eyeY: (eyes.min.y + eyes.max.y) / 2, front: skull.max.z, pantsTop: pants.max.y, backZ: shirt.min.z, torsoX: (shirt.max.x + shirt.min.x) / 2 };
    }

    this.rest = Object.values(B).map((b) => [b, b.quaternion.clone()]);   // (a bone the clips do not move would keep every kick: put them back each frame)
    this.mixer = new THREE.AnimationMixer(model); this.act = {};
    for (const k of ['idle', 'walk', 'run']) { const n = M.clips[k];
      const clip = gltf.animations.find((c) => c.name === n || c.name.endsWith(`|${n}`)); if (!clip) throw new Error(`hero.glb: clip ${n} missing`);
      this.act[k] = this.mixer.clipAction(clip); this.act[k].play(); this.act[k].setEffectiveWeight(k === 'idle' ? 1 : 0);
    }
    this.w = { idle: 1, walk: 0, run: 0 };
    this.v = { armR: 0, elbR: 0, armL: 0, elbL: 0, thL: 0, thR: 0, knL: 0, knR: 0, lean: 0, sit: 0, pitch: 0, wm: 0 };   // damped bone angles (rad); sit / pitch / wm: 0..1 weights
    this.phase = 0; this.t = 0;

    this.swingT = -1; this.impacted = false; this.onImpact = null;
    this.equipped = false; this.tool = 'pick'; this.sensor = null; this.held = null;
    this.pick = createPickaxe();
    const gear = createScubaGear(); this.scubaBack = gear.back; this.scubaMask = gear.mask;
    const S = this.size;
    this.fix(this.scubaBack, 'chest', _p.set(S.torsoX, S.pantsTop - 0.2, S.backZ + 0.34 - 0.11));
    this.fix(this.scubaMask, 'head', _p.set(S.cx, S.eyeY, S.cz - 0.04));
    this.lampMesh = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff2c0 })); // the headlamp bulb on the hat
    this.lampMesh.visible = false; this.fix(this.lampMesh, 'head', _p.set(S.cx, S.top - 0.09, S.front + 0.03));
    this.acc = [];
    this.setOutfit('miner', true);
    this.setEquipped(false);
    this.update(0, { speed: 0, grounded: true, vy: 0, swimming: false });
  }

  /** hang `obj` (modelled in metres) on a bone so that, in the bind pose, it sits at `pos` / `quat` in character space */
  fix(obj, key, pos = ZERO, quat = IDENT) {
    _m.compose(pos, quat, ONE).premultiply(this.inv[key]).decompose(obj.position, obj.quaternion, obj.scale); this.bones[key].add(obj);
  }

  /** change clothes: recolour the body, rebuild the hat / tie */
  setOutfit(key, force = false) {
    const o = HERO_OUTFITS[key]; if (!o || !OUTFITS[key] || (key === this.outfit && !force)) return false;
    this.outfit = key; if (this.model_.own) return true;   // (a model with its own clothes only remembers the closet choice)
    this.paint(o);
    for (const m of this.acc) { m.removeFromParent(); m.geometry.dispose(); } this.acc.length = 0;
    const S = this.size, b = new Batch();
    if (o.hat) {
      const y0 = S.top - 0.1, r = S.hw * 1.35, dome = new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1, 1.1);
      b.geo(dome, S.cx, y0, S.cz, o.hat.color);
      if (o.hat.kind === 'hard') { b.cyl(S.cx, y0 + 0.005, S.cz + 0.015, r * 1.12, r * 1.12, 0.02, o.hat.color, 12); }
      else b.box(S.cx, y0 + 0.005, S.cz + r * 1.05, r * 1.3, 0.016, 0.12, o.hat.color, 0, 0.12);   // the cap's peak
      this.accMesh(b, 'head');
    }
    if (o.tie) {
      const tz = this.frontAt(1.2, 1.4) + 0.012;
      b.box(S.torsoX, 1.3, tz, 0.055, 0.22, 0.02, o.tie); b.box(S.torsoX, 1.42, tz, 0.07, 0.05, 0.03, o.tie);
      this.accMesh(b, 'chest');
    }
    return true;
  }

  accMesh(b, key) { const m = b.build(this.material); m.frustumCulled = true; m.matrixAutoUpdate = true; this.fix(m, key); this.acc.push(m); }

  /** the chest's front surface (z) between heights y0..y1, near the body axis */
  frontAt(y0, y1) {
    let z = -Infinity; const C = this.C, S = this.size;
    for (const p of this.parts) if (p.kind === 'shirt') for (let f = p.start / 3; f < (p.start + p.count) / 3; f++) if (C[f * 3 + 1] > y0 && C[f * 3 + 1] < y1 && Math.abs(C[f * 3] - S.torsoX) < 0.08) z = Math.max(z, C[f * 3 + 2]);
    return z;
  }

  /** the colour of every face from the outfit: shirt (torso / sleeves), trousers (belt, boot shafts), shoes, soles */
  paint(o) {
    const a = this.body.geometry.attributes.color, S = this.size, C = this.C, col = (h) => new THREE.Color(h);
    const k = { sleeves: col(o.sleeves), torso: col(o.torso), pants: col(o.pants), boots: col(o.boots), sole: col(o.sole), stripes: o.stripes && col(o.stripes), belt: o.belt && col(o.belt), collar: o.collar && col(o.collar) };
    const camo = (x, y, z) => _c.set(CAMO[hash(x, y, z) & 3]);
    for (const p of this.parts) {
      for (let f = p.start / 3; f < (p.start + p.count) / 3; f++) {
        const x = C[f * 3], y = C[f * 3 + 1], z = C[f * 3 + 2];
        let c = p.base, kind = p.kind;
        if (kind === 'body' && y < S.pantsTop - 0.05 && Math.abs(x) < (y < 0.6 ? 0.3 : 0.17)) kind = y < 0.08 ? 'shoe' : 'pants';   // the man's bare legs: long trousers
        else if (kind === 'dark' && y < 0.25) kind = 'shoe';
        if (kind === 'shoe') c = k.boots; else if (kind === 'sole') c = k.sole;
        else if (kind === 'pants') c = o.shaft && y < SHAFT_Y ? k.boots : k.belt && y > S.pantsTop - 0.07 ? k.belt : o.camo ? camo(x, y, z) : k.pants;
        else if (kind === 'shirt') {
          const torso = Math.abs(x - S.torsoX) < TORSO_X;
          c = !torso ? (o.camo ? camo(x, y, z) : k.sleeves) : k.stripes && (Math.abs(y - 1.1) < 0.035 || Math.abs(y - 1.3) < 0.035) ? k.stripes : k.collar && y > 1.36 && z > S.backZ + 0.18 && Math.abs(x - S.torsoX) < 0.07 ? k.collar : k.torso;
        }
        for (let i = 0; i < 3; i++) { a.array[(f * 3 + i) * 3] = c.r; a.array[(f * 3 + i) * 3 + 1] = c.g; a.array[(f * 3 + i) * 3 + 2] = c.b; }
      }
    }
    a.needsUpdate = true;
  }

  setEquipped(on) {
    this.equipped = on;
    this.pick.removeFromParent(); this.sensor?.removeFromParent(); this.held?.removeFromParent();
    const S = this.size, sensorInHand = on && !this.held && this.tool === 'sensor' && this.sensor;
    this.inHand = this.held ? [this.held, 0.2, 0.1] : on && sensorInHand ? [this.sensor, 0.1, 0.02] : on ? [this.pick, null, 0.04] : null;   // [object, tilt (rad), forward offset (m)]
    if (this.inHand) this.bones.hand.add(this.inHand[0]);
    const inHand = on && !sensorInHand && !this.held; this.pick.visible = inHand;   // (stowed = out of sight: Q / F bring it to the hand)
    if (!inHand) this.fix(this.pick, 'chest', _p.set(S.torsoX + 0.12, S.pantsTop - 0.12, S.backZ - 0.06), _q1.setFromEuler(new THREE.Euler(0.1, 0, -0.55)));   // stowed on the back
  }

  /** something carried in the right hand (an SHMS instrument or the printed report); null = empty-handed. The pickaxe goes on the back. */
  setHeld(model) { this.held?.removeFromParent(); this.held = model; this.setEquipped(this.equipped); }

  /** the hand instrument model (null = none fitted) */
  setSensorModel(model) { this.sensor?.removeFromParent(); this.sensor = model; this.setEquipped(this.equipped); }

  setLamp(on) { this.lampMesh.visible = on; if (on) this.lampMesh.material.color.setRGB(2.2, 1.95, 1.45); }   // (an HDR warm bulb: the night bloom makes it glow)
  setScuba(on) { this.scubaBack.visible = this.scubaMask.visible = on; }

  swing() {
    if (this.held || !this.equipped || this.swingT >= 0 || (this.tool === 'sensor' && this.sensor)) return false;
    this.swingT = 0; this.impacted = false;
    return true;
  }

  /** turn a bone by `d` about the character's axes, on top of whatever the clip made of it (parents first: the parent's world pose must be current) */
  kick(bone, d) {
    bone.parent.getWorldQuaternion(_q1).invert().multiply(this.root.getWorldQuaternion(_q2));   // A = parent^-1 * root: character axes -> the parent's frame
    _q3.copy(_q1).invert();
    bone.quaternion.premultiply(_q3).premultiply(d).premultiply(_q1); bone.updateMatrixWorld(true);
  }

  /** state: {speed, grounded, vy, swimming, sitting} */
  update(dt, s) {
    const B = this.bones, V = this.v, W = this.w, sw = this.swingT >= 0;
    this.t += dt;
    if (sw) { this.swingT += dt; if (!this.impacted && this.swingT >= IMPACT_AT) { this.impacted = true; this.onImpact?.(); } if (this.swingT >= SWING_TIME) this.swingT = -1; }
    const swim = !!s.swimming, sit = !!s.sitting && !swim, air = !s.grounded && !swim && !sit, hand = this.sensor && this.tool === 'sensor';

    // real clips: idle / walk / run by speed (the stride follows the speed so the feet do not skate)
    const mv = s.grounded && !swim && !sit ? clamp((s.speed - 0.3) / 1.0, 0, 1) : 0, run = clamp((s.speed - 2) / 3, 0, 1), k = 1 - Math.exp(-10 * dt);
    const want = { idle: 1 - mv, walk: mv * (1 - run), run: mv * run };
    for (const n of ['idle', 'walk', 'run']) { W[n] += (want[n] - W[n]) * k; this.act[n].setEffectiveWeight(W[n]); }
    this.act.walk.timeScale = clamp(s.speed / 1.8, 0.5, 2.2); this.act.run.timeScale = clamp(s.speed / 4.6, 0.8, 2);
    for (const [b, q] of this.rest) b.quaternion.copy(q);
    this.mixer.update(dt);
    for (const [b, q] of this.rest) q.copy(b.quaternion);   // the clip pose, put back next frame: the mixer writes a track only when its value changed, so a static track (idle arms) would never come back after the reset

    // bone-driven angles (targets, then damped)
    const c = sw ? swingCurve(this.swingT) : null, T = { armR: 0, elbR: 0, armL: 0, elbL: 0, thL: 0, thR: 0, knL: 0, knR: 0, lean: 0 };
    const inHandPick = this.equipped && !this.held && !hand, carry = this.held ? [0.8, 1.0] : this.equipped ? (hand ? [0.55, 1.1] : [0.5, 0.9]) : null;
    if (carry && !swim && !sit) { T.armR = carry[0]; T.elbR = carry[1]; }
    if (sit) { T.thL = T.thR = 1.45; T.knL = T.knR = 1.45; T.armR = T.armL = this.held ? 0.85 : 0.5; T.elbR = T.elbL = 1.0; }
    if (air && !swim) { const up = s.vy > 0; T.thR = up ? 0.7 : 0.25; T.knR = up ? 1.1 : 0.5; T.thL = up ? -0.15 : 0.1; T.knL = up ? 0.5 : 0.3; if (!carry) T.armR = T.armL = up ? 1.5 : 0.2; }
    if (c && inHandPick && !swim && !sit) { T.armR = T.armL = c.arm; T.elbR = T.elbL = 0.55; T.lean = c.lean; }
    const tread = swim && s.speed <= 0.4;
    if (swim) { this.phase += 2 * Math.PI * (tread ? 0.8 : 0.9 + 0.25 * s.speed) * dt; const ph = this.phase; const sn = Math.sin(tread ? ph : 2 * ph);
      T.thR = tread ? 0.6 * sn : 0.35 * sn; T.thL = -T.thR; T.knR = tread ? 0.9 + 0.5 * sn : 0.25 + 0.2 * Math.max(0, sn); T.knL = tread ? 0.9 - 0.5 * sn : 0.25 + 0.2 * Math.max(0, -sn);
      if (tread) { T.armR = T.armL = 0.35; T.elbR = T.elbL = 0.9; } else { T.elbR = T.elbL = 0.4; } }
    const r = sw ? 30 : 14, kk = (n, to) => { V[n] = damp(V[n], to, n === 'sit' ? 8 : n === 'pitch' || n === 'wm' ? 5 : r, dt); };
    for (const n of Object.keys(T)) kk(n, T[n]);
    kk('sit', sit ? 1 : 0); kk('pitch', swim && !tread ? 1 : 0); kk('wm', swim && !tread ? 1 : 0);
    const wmA = (off) => this.phase + off;                                  // crawl stroke: the arm goes right round
    const arm = (v, off) => v + V.wm * wrapPi(wmA(off) - v);

    // apply on the clip's pose, parents first
    this.root.updateMatrixWorld(true);
    const D = [['hips', V.pitch ? rx(1.25 * V.pitch) : null], ['abd', V.lean ? rx(V.lean) : null], ['neck', V.pitch > 0.01 ? rx(-0.7 * V.pitch) : null], ['head', V.pitch > 0.01 ? rx(-0.35 * V.pitch) : null],
      ['uaR', rx(-arm(V.armR, Math.PI))], ['laR', rx(-V.elbR)], ['uaL', rx(-arm(V.armL, 0))], ['laL', rx(-V.elbL)],
      ['ulR', rx(-V.thR)], ['llR', rx(V.knR)], ['ulL', rx(-V.thL)], ['llL', rx(V.knL)]];
    for (const [key, d] of D) if (d && Math.abs(d.w) < 0.99999) this.kick(B[key], d);
    this.model.position.y = this.y0 - 0.36 * V.sit - 0.2 * V.pitch;   // the hips drop in a seat / in the water

    // what the right hand holds follows the hand but keeps its own heading (the pickaxe angle comes from the swing)
    this.root.updateMatrixWorld(true);
    if (this.inHand) {
      const [obj, tilt, fwd] = this.inHand, tl = tilt ?? (c ? c.psi : 0.5);
      B.hand.getWorldPosition(_p); this.root.worldToLocal(_p); _p.y += this.model_.grip; _p.z += fwd;
      _m.compose(_p, _q1.setFromAxisAngle(X, tl), ONE).premultiply(this.root.matrixWorld);
      _m2.copy(B.hand.matrixWorld).invert().multiply(_m).decompose(obj.position, obj.quaternion, obj.scale);
    }
  }

}
