// The casino's slot machines: 120 cabinets + stools as 5 InstancedMeshes (cabinet, screen, topper, stool) and a few long collider boxes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SLOT, SLOTS, SEAT, world, floorY, CASINO_LOOK as K } from './casinoLayout.js';

const VARIANTS = [0xffc933, 0xff2fb0, 0x2fe6ff, 0xff2a2a];     // gold, magenta, cyan, red

const paint = (g, hex) => {
  g = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
};
const box = (w, h, d, x, y, z, hex) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const cyl = (r0, r1, h, y, hex, seg = 6) => paint(new THREE.CylinderGeometry(r0, r1, h, seg).translate(0, y, 0), hex);

/** cabinet faces +z: a side profile (z, y) with a knee recess under the deck and a sloped shoulder, extruded across the width */
function cabinetGeo() {
  const s = new THREE.Shape([[-0.4, 0], [0.05, 0], [0.05, 0.66], [0.4, 0.95], [0.12, 1.05], [0.12, 1.7], [-0.4, 1.8]].map(([z, y]) => new THREE.Vector2(z, y)));
  const body = new THREE.ExtrudeGeometry(s, { depth: SLOT.w, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(SLOT.w / 2, 0, 0);
  return mergeGeometries([
    paint(body, K.charcoal),
    box(0.8, 0.06, 0.3, 0, 1.04, 0.28, K.black),                    // button deck
    box(0.04, 0.5, 0.04, 0.48, 1.25, 0.05, 0xb8b8c0),               // lever arm
    box(0.12, 0.12, 0.12, 0.48, 1.55, 0.05, K.red),                 // lever knob
  ]);
}
const screenGeo = () => paint(new THREE.PlaneGeometry(0.7, 0.5).rotateX(-0.12).translate(0, 1.4, 0.125), 0xffffff);   // a touch off the upper face, tipped back
const topperGeo = () => box(0.8, 0.2, 0.3, 0, 1.9, -0.25, 0xffffff);
const stoolGeo = () => mergeGeometries([cyl(0.22, 0.25, 0.04, 0.02, 0xb8b8c0), cyl(0.04, 0.04, SEAT.top - 0.08, SEAT.top / 2 - 0.02, 0xd8d8e0, 6), cyl(0.18, 0.18, 0.08, SEAT.top - 0.04, K.red)].map((g) => g.index ? g.toNonIndexed() : g));

export function buildCasinoSlots(ctx) {
  const { scene, col } = ctx, n = SLOTS.length;
  const std = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.3 });
  const screenMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), topMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const parts = [[cabinetGeo(), std, false], [screenGeo(), screenMat, true], [topperGeo(), topMat, true], [stoolGeo(), std, false]]
    .map(([g, m, tint]) => { const im = new THREE.InstancedMesh(g, m, n); im.frustumCulled = false; im.userData.tri = g.attributes.position.count / 3; if (tint) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); return im; });
  const [cab, scr, top, stl] = parts, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
  const put = (im, i, x, y, z, h) => im.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, h), one));

  const machines = SLOTS.map((s, i) => {
    const w = world(s), ws = world(s.stool), y = floorY(s.level ?? 'ground');
    put(cab, i, w.x, y, w.z, w.h); put(scr, i, w.x, y, w.z, w.h); put(top, i, w.x, y, w.z, w.h); put(stl, i, ws.x, y, ws.z, ws.h);
    const v = VARIANTS[(i + Math.floor(i / 10)) % 4];            // row-offset so neighbouring rows differ
    scr.setColorAt(i, c.set(v)); top.setColorAt(i, c.set(v).multiplyScalar(0.8));
    return { id: s.id, x: w.x, y, z: w.z, h: w.h, stool: { x: ws.x, y, z: ws.z, h: ws.h }, screen: v };
  });
  for (const im of parts) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; scene.add(im); }

  // one collider per 10-machine back-to-back pair block (local rect -> world AABB; the world frame is a pure 90 degree turn)
  const rows = {};
  for (const s of SLOTS) { const key = `${s.x < -50 ? 0 : 1}|${Math.floor((s.z + 60) / 12)}`; (rows[key] ??= []).push(s); }
  for (const r of Object.values(rows)) {
    const xs = r.map((s) => s.x), zz = r.map((s) => s.z), y = floorY(r[0].level ?? 'ground');
    const a = world({ x: Math.min(...xs) - SLOT.w / 2, z: Math.min(...zz) - SLOT.d / 2 }), b = world({ x: Math.max(...xs) + SLOT.w / 2, z: Math.max(...zz) + SLOT.d / 2 });
    col.addBox((a.x + b.x) / 2, (a.z + b.z) / 2, Math.abs(a.x - b.x) / 2, Math.abs(a.z - b.z) / 2, 0, y, y + 1.9);
  }

  let t = 0;
  const update = (dt) => {
    t += dt;
    screenMat.color.setScalar(0.78 + 0.14 * Math.sin(t * 3.1) + 0.08 * Math.sin(t * 7.3));
    topMat.color.setScalar(0.85 + 0.15 * Math.sin(t * 1.7));
  };
  return { machines, update, meshes: parts };
}
