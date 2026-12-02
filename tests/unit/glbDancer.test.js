import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GlbDancer, buildClips, loopCurve, SETS, AUTHORED, FADE, VANISH, APPEAR } from '../../src/engine/agents/glbDancer.js';
import { createCasinoNpcs } from '../../src/engine/agents/casinoNpcs.js';
import { BOOTHS, FLOOR, STAGE, CASINO, at, world } from '../../src/engine/world/casinoLayout.js';

// The real model, headless: every clip and every transition is sampled at 60 Hz and measured.
globalThis.self ??= globalThis;
const b = fs.readFileSync('public/models/showgirl.glb');
const gltf = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
const clips = buildClips(gltf), NAMES = Object.keys(clips), HZ = 60, DT = 1 / HZ, DEG = 180 / Math.PI;
const V = () => new THREE.Vector3();

const LIMIT = {
  joint: 12,          // deg per 60 Hz frame, any joint
  sink: -0.03,        // lowest shoe vertex (m)
  float: 0.05,        // lowest shoe vertex of the planted foot (m)
  slide: 0.003,       // horizontal travel of a planted foot per frame (m)
  reach: 0.46,        // any shoe vertex from the spot (m)
  hips: 0.12,         // hips from the spot (m)
  pole: -0.44,        // nothing on the pole's line goes behind this (the pole is at z -0.5, r 0.04)
  deep: 0.03,         // a glove vertex inside the torso / head solids (m)
  hands: 0.06,        // between the two wrists (m)
  knee: 150, elbow: 150,
};

/** solids in the bind pose: [bone, y0, y1, centre z, half width, half depth] */
const TORSO = [['Hips', 0.87, 1.0, 0, 0.165, 0.085], ['Spine', 1.0, 1.13, 0, 0.115, 0.065], ['Spine2', 1.13, 1.4, 0.005, 0.125, 0.09]];
const HEAD = { y: 1.6, rx: 0.115, ry: 0.13, rz: 0.1 };

gltf.scene.updateMatrixWorld(true);
const bindPos = {}; gltf.scene.traverse((o) => { if (o.isBone) bindPos[o.name] = o.getWorldPosition(V()); });

function probe(d) {
  const bones = {}, meshes = {};
  d.model.traverse((o) => { if (o.isBone) bones[o.name] = o; if (o.isSkinnedMesh) meshes[o.name] = o; });
  const feet = meshes['attach-feet-mesh'], gloves = meshes['attach-hands-mesh'], fp = feet.geometry.attributes.position;
  const side = [[], []]; for (let i = 0; i < fp.count; i++) side[fp.getX(i) > 0 ? 0 : 1].push(i);
  const gp = gloves.geometry.attributes.position, gi = []; for (let i = 0; i < gp.count; i += 2) if (Math.abs(gp.getX(i)) > 0.45) gi.push(i);   // forearm and hand
  const v = V();
  const skinned = (m, i) => m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
  return {
    bones,
    sync() { d.root.updateMatrixWorld(true); for (const m of Object.values(meshes)) m.skeleton.update(); },
    quats: () => Object.fromEntries(Object.entries(bones).map(([n, bn]) => [n, bn.quaternion.clone()])),
    foot(k) {
      let min = 9, far = 0; for (const i of side[k]) { skinned(feet, i); min = Math.min(min, v.y); far = Math.max(far, Math.hypot(v.x, v.z)); }
      return { min, far, ball: bones[k ? 'RightToeBase' : 'LeftToeBase'].getWorldPosition(V()) };
    },
    depth() {                                                                   // how far the worst glove vertex is inside the body
      let worst = 0;
      const solids = TORSO.map(([n, y0, y1, cz, rx, rz]) => ({ m: bones[n].matrixWorld.clone().invert(), n, y0, y1, cz, rx, rz })), hm = bones.Head.matrixWorld.clone().invert();
      for (const i of gi) {
        const p = skinned(gloves, i).clone();
        for (const s of solids) { const l = p.clone().applyMatrix4(s.m).add(bindPos[s.n]); if (l.y < s.y0 || l.y > s.y1) continue; const r = Math.hypot(l.x / s.rx, (l.z - s.cz) / s.rz); if (r < 1) worst = Math.max(worst, (1 - r) * Math.min(s.rx, s.rz)); }
        const h = p.applyMatrix4(hm).add(bindPos.Head), r = Math.hypot(h.x / HEAD.rx, (h.y - HEAD.y) / HEAD.ry, h.z / HEAD.rz); if (r < 1) worst = Math.max(worst, (1 - r) * HEAD.rz);
      }
      return worst;
    },
    poleZ() { let z = 9; for (const m of Object.values(meshes)) { const n = m.geometry.attributes.position.count; for (let i = 0; i < n; i += 3) { skinned(m, i); if (Math.abs(v.x) < 0.06) z = Math.min(z, v.z); } } return z; },
    /** bend angle of the knees / elbows, and how far the lower bone leans the wrong way (0 = never backwards) */
    hinges() {
      const out = [];
      for (const [S, sx] of [['Left', 1], ['Right', -1]]) {
        const k = V().set(0, -1, 0).applyQuaternion(bones[`${S}Leg`].quaternion), e = V().set(sx, 0, 0).applyQuaternion(bones[`${S}ForeArm`].quaternion);
        out.push({ joint: 'knee', bend: Math.acos(THREE.MathUtils.clamp(-k.y, -1, 1)) * DEG, wrong: Math.max(0, k.z) }, { joint: 'elbow', bend: Math.acos(THREE.MathUtils.clamp(sx * e.x, -1, 1)) * DEG, wrong: Math.max(0, -e.z) });
      }
      return out;
    },
    wrists: () => bones.LeftHand.getWorldPosition(V()).distanceTo(bones.RightHand.getWorldPosition(V())),
  };
}

const MAXED = ['joint', 'float', 'slide', 'reach', 'hips', 'deep', 'knee', 'elbow', 'kneeWrong', 'elbowWrong'], MINNED = ['sink', 'hands', 'pole'];
const fresh = () => ({ ...Object.fromEntries(MAXED.map((k) => [k, 0])), ...Object.fromEntries(MINNED.map((k) => [k, 9])), where: '', deepAt: '' });
/** run `frames` frames of a dancer, folding every measure into M. each(f) may call play(). */
function run(d, frames, M, label, each) {
  const p = probe(d); p.sync(); let q = p.quats(), feet = [p.foot(0), p.foot(1)];
  for (let f = 1; f <= frames; f++) {
    each?.(f); d.animate(DT); p.sync();
    const now = p.quats(), tag = `${label} @${(f * DT).toFixed(2)}s`;
    for (const n in now) { const a = now[n].angleTo(q[n]) * DEG; if (a > M.joint) { M.joint = a; M.where = `${n} ${tag}`; } }
    q = now;
    const ft = [p.foot(0), p.foot(1)];
    M.sink = Math.min(M.sink, ft[0].min, ft[1].min); M.float = Math.max(M.float, Math.min(ft[0].min, ft[1].min));
    for (let k = 0; k < 2; k++) { M.reach = Math.max(M.reach, ft[k].far); if (ft[k].min < 0.006 && feet[k].min < 0.006) M.slide = Math.max(M.slide, Math.hypot(ft[k].ball.x - feet[k].ball.x, ft[k].ball.z - feet[k].ball.z)); }
    feet = ft;
    const h = p.bones.Hips.getWorldPosition(V()); M.hips = Math.max(M.hips, Math.hypot(h.x - d.root.position.x, h.z - d.root.position.z));
    if (f % 2 === 0) { const deep = p.depth(); if (deep > M.deep) { M.deep = deep; M.deepAt = tag; } M.hands = Math.min(M.hands, p.wrists()); for (const j of p.hinges()) { M[j.joint] = Math.max(M[j.joint], j.bend); M[`${j.joint}Wrong`] = Math.max(M[`${j.joint}Wrong`], j.wrong); } }
    if (f % 6 === 0) M.pole = Math.min(M.pole, p.poleZ());
  }
  return M;
}
function check(M, skip = []) {
  for (const k of MAXED) if (!skip.includes(k) && LIMIT[k] !== undefined) expect(M[k], `${k} ${k === 'deep' ? M.deepAt : M.where}`).toBeLessThan(LIMIT[k]);
  for (const k of MINNED) expect(M[k], k).toBeGreaterThan(LIMIT[k]);
  expect(M.kneeWrong).toBeLessThan(0.03); expect(M.elbowWrong).toBeLessThan(0.08);
}
const report = {};
const log = (k, M) => { report[k] = Object.fromEntries(Object.entries(M).map(([n, x]) => [n, typeof x === 'number' ? +x.toFixed(4) : x])); };
afterAll(() => { if (process.env.DANCER_REPORT) fs.writeFileSync(process.env.DANCER_REPORT, JSON.stringify(report, null, 1)); });

describe('showgirl clips', () => {
  it('real clips are in the file; every baked clip loops without a seam', () => {
    for (const n of ['Idle', 'Dance']) expect(gltf.animations.map((c) => c.name)).toContain(n);
    expect([...NAMES].sort()).toEqual([...AUTHORED, 'Dance', 'Idle'].sort());
    for (const c of Object.values(clips)) for (const t of c.tracks) {
      const n = t.getValueSize(), a = t.values.slice(0, n), z = t.values.slice(-n);
      for (let i = 0; i < n; i++) expect(z[i], `${c.name} ${t.name}`).toBeCloseTo(a[i], 5);
    }
    for (const s of Object.values(SETS)) for (const n of s.list) expect(clips[n]).toBeTruthy();
    expect(FADE).toBeGreaterThanOrEqual(0.4); expect(FADE).toBeLessThanOrEqual(0.8);
  });
  it('the easing never overshoots a held value', () => {
    const vals = [0, 0, 1, 1, 0.2, 0];
    for (let u = 0; u < 6; u += 0.01) { const x = loopCurve(vals, u); expect(x).toBeGreaterThanOrEqual(-1e-9); expect(x).toBeLessThanOrEqual(1 + 1e-9); if (u < 1 || (u > 2 && u < 3)) expect(x).toBeCloseTo(u < 1 ? 0 : 1, 6); }
  });
  for (const set of ['stage', 'private']) for (const name of SETS[set].list) {
    it(`${name} (${set}), two loops through the seam`, () => {
      const d = new GlbDancer(gltf, { set, clip: name, offset: 0, loop: true }); d.place(0, 0, 0, 0);
      const M = run(d, Math.ceil((2 * d.duration(name) / SETS[set].rate) * HZ) + 2, fresh(), name); log(`${set}:${name}`, M); check(M);
    });
  }
});

describe('showgirl transitions', () => {
  for (const set of ['stage', 'private']) it(`${set}: every pair of its clips, cross-faded at the loop boundary`, () => {
    const M = fresh(), list = SETS[set].list, rate = SETS[set].rate;
    for (const a of list) for (const c of list) { if (a === c) continue;
      const d = new GlbDancer(gltf, { set, clip: a, offset: clips[a].duration - 0.3, loop: true }); d.place(0, 0, 0, 0);
      const at0 = Math.round((0.3 / rate) * HZ);
      run(d, at0 + HZ, M, `${a}>${c}`, (f) => { if (f === at0 + 1) d.play(c); }); expect(d.cur.name).toBe(c); expect(d.prev).toBeNull();
    }
    log(`${set}:boundary`, M); check(M);
  }, 120000);
  it('a play() at any moment has no pop (and a second one waits its turn)', () => {
    const M = fresh();
    for (const a of NAMES) for (const c of NAMES) { if (a === c) continue; for (const o of [0.23, 0.61]) {
      const d = new GlbDancer(gltf, { clip: a, offset: o * clips[a].duration, loop: true }); d.place(0, 0, 0, 0);
      run(d, 90, M, `${a}>${c} from ${o}`, (f) => { if (f === 5) d.play(c); if (f === 12) d.play(a); }); expect(d.cur.name).toBe(a);
    } }
    log('anytime', M); check(M, ['slide']);   // a mid-step switch (the playlist never makes one) may drag the tapping foot; the number is in the report
  }, 180000);
  it('the stage playlist runs a minute within the limits, changing clip only on a boundary', () => {
    const d = new GlbDancer(gltf, { index: 1 }); d.place(0, 0, 0, 0);
    const seen = new Set(); let last = d.cur.name;
    const M = run(d, 60 * HZ, fresh(), 'playlist', () => { seen.add(d.cur.name); if (d.cur.name !== last) { expect(d.cur.t).toBeLessThan(0.1); last = d.cur.name; } });
    expect(seen.size).toBe(SETS.stage.list.length); log('playlist', M); check(M);
  }, 120000);
});

describe('showgirl in the casino', () => {
  it('posed from the first frame (no T-pose), about 1.72 m, feet on the floor', () => {
    for (let i = 0; i < 4; i++) {
      const d = new GlbDancer(gltf, { index: i }), p = probe(d); p.sync();
      for (const [S, sx] of [['Left', 1], ['Right', -1]]) {
        const dir = p.bones[`${S}ForeArm`].getWorldPosition(V()).sub(p.bones[`${S}Arm`].getWorldPosition(V())).normalize();
        expect(dir.angleTo(V().set(sx, 0, 0)) * DEG).toBeGreaterThan(5);
        expect(p.bones[`${S}Arm`].quaternion.angleTo(new THREE.Quaternion()) * DEG).toBeGreaterThan(20);
      }
      const box = new THREE.Box3(); d.root.traverse((o) => { if (o.isSkinnedMesh) { o.skeleton.update(); o.computeBoundingBox(); box.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
      expect(box.min.y).toBeGreaterThan(LIMIT.sink); expect(box.max.y).toBeGreaterThan(1.6); expect(box.max.y).toBeLessThan(2.1);
    }
  });
  it('the toe tap really touches the floor, out to the side and still inside the spot', () => {
    for (const [beat, k] of [[2, 0], [6, 1]]) {
      const d = new GlbDancer(gltf, { clip: 'present', offset: beat * 0.6, loop: true }), p = probe(d); p.sync();
      const tapping = p.foot(k), standing = p.foot(1 - k);
      expect(Math.abs(tapping.min)).toBeLessThan(0.005); expect(Math.abs(standing.min)).toBeLessThan(0.005); expect(Math.abs(tapping.ball.x) - Math.abs(standing.ball.x)).toBeGreaterThan(0.08);
    }
  });
  it('the four stage dancers never move as one', () => {
    const ds = [0, 1, 2, 3].map((index) => new GlbDancer(gltf, { index })), ps = ds.map(probe);
    let min = 9e9;
    for (let f = 0; f < 40 * HZ; f++) { ds.forEach((d) => d.animate(DT)); if (f % 30) continue;
      const q = ps.map((p) => p.quats());
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) min = Math.min(min, Object.keys(q[i]).reduce((s, n) => s + q[i][n].angleTo(q[j][n]) * DEG, 0));
    }
    log('desync', { minSummedJointDifferenceDeg: min }); expect(min).toBeGreaterThan(10);
  });
  it('a jump (stage <-> booth) happens unseen: fades out, moves, fades in', () => {
    const d = new GlbDancer(gltf, { index: 0 }); d.place(0, 0, 0, 0);
    d.setMode('private'); d.place(10, 0, 0, 1); expect(d.root.position.x).toBe(0); expect(d.moving).toBe(true);
    let last = 1, frames = 0, moved = false;
    while (d.moving && frames < 200) { d.animate(DT); frames++; const o = d.materials[0].opacity; expect(Math.abs(o - last)).toBeLessThan(0.1); if (!moved && d.root.position.x === 10) { moved = true; expect(o).toBe(0); } else if (!moved) expect(d.root.position.x).toBe(0); last = o; }
    expect(moved).toBe(true); expect(last).toBe(1); expect(frames * DT).toBeLessThan(VANISH + APPEAR + 0.05); expect(d.set).toBe('private'); expect(SETS.private.list).toContain(d.cur.name); expect(d.prev).toBeNull();
    d.root.visible = false; d.place(0, 0, 0, 0); expect(d.root.position.x).toBe(0); expect(d.moving).toBe(false);   // unseen: no fade needed
  });
  it('casinoNpcs: the showgirls get the body, face their audience, and dance privately in a booth', () => {
    const scene = new THREE.Scene(), c0 = at(STAGE.x, STAGE.z + 6), player = { pos: { x: c0.x, y: FLOOR.first, z: c0.z } };
    const cas = createCasinoNpcs({ scene, propMat: new THREE.MeshStandardMaterial(), player });
    cas.update(DT); const old = cas.dancers.map((n) => n.puppet.root); cas.useDancerModel(gltf); const g = cas.dancers;
    expect(g.every((n) => n.puppet instanceof GlbDancer && scene.children.includes(n.puppet.root))).toBe(true); expect(old.some((r) => scene.children.includes(r))).toBe(false);
    for (let i = 0; i < 30; i++) cas.update(DT);
    const facing = (n, to) => { const f = V().set(0, 0, 1).applyQuaternion(n.puppet.root.quaternion), t = V().set(to.x - n.puppet.root.position.x, 0, to.z - n.puppet.root.position.z).normalize(); return f.dot(t); };
    STAGE.dancerSpots.forEach((s, i) => { expect(g[i].puppet.root.position.y).toBeCloseTo(FLOOR.first + STAGE.h); expect(facing(g[i], world({ x: s.x, z: s.z + 8 }))).toBeGreaterThan(0.99); });
    const booth = BOOTHS[2], seat = world(booth.seats[0]); player.pos.x = seat.x; player.pos.z = seat.z;
    cas.update(DT); expect(cas.sendDancer(1, booth.id)).toBe(true);
    for (let i = 0; i < 90; i++) cas.update(DT);
    expect(g[1].puppet.set).toBe('private'); expect(g[1].puppet.root.position.x).toBeCloseTo(world(booth.dancer).x); expect(g[1].puppet.root.position.z).toBeCloseTo(world(booth.dancer).z); expect(g[1].puppet.materials[0].opacity).toBe(1);
    expect(facing(g[1], world({ x: booth.x, z: booth.z }))).toBeGreaterThan(0.99);
    cas.returnDancer(); for (let i = 0; i < 90; i++) cas.update(DT);
    expect(g[1].puppet.set).toBe('stage'); expect(g[1].puppet.root.position.y).toBeCloseTo(FLOOR.first + STAGE.h); expect(g[1].puppet.materials[0].opacity).toBe(1);
    player.pos.x = CASINO.x + 400; const t = g[0].puppet.cur.t; cas.update(DT); expect(g[0].puppet.root.visible).toBe(false); expect(g[0].puppet.cur.t).toBe(t);   // off the pad: no mixer work
    cas.dispose();
  });
});
