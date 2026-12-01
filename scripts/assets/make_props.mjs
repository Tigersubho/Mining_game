// Builds public/models/props.glb: the low-poly street-furniture models (instanced by src/engine/world/propInstances.js).
// Original work (authored here from primitives, no third-party asset), licence CC0 1.0. Run: node scripts/assets/make_props.mjs
// One node per prop, one vertex-coloured mesh each, origin on the ground at the post / centre, nominal sizes noted per model:
//   lamp      city street lamp   nominal h 6.0, arm 1.2 toward +z (the game scales y by h/6 and z by arm/1.2); head frame around a 0.5 x 0.14 x 0.34 glow box at (0, h-0.08, arm)
//   park      park / yard lamp   nominal h 3.4, lantern frame around a 0.5 x 0.14 x 0.34 glow box at (0, h-0.08, 0)
//   lamp2     median double arm  nominal h 8.5, arms +-2.4 along x; frame around a 0.7 x 0.14 x 0.4 glow box at (+-2.4, h-0.1, 0)
//   mast      floodlight mast    h 10, open lamp frame at y 10.1 around the 2.4 x 0.4 x 0.1 glow bar
//   bench, jersey, container: real size (bench 1.8 x 0.5 facing +z, jersey 2.9 long along z, container 2.44 x 2.4 x 6.06 along z)
// Colours: "tint" parts are painted in grey values (multiplied by the instance colour in the game), the rest keep their own colour.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const OUT = path.resolve('public/models/props.glb');
const MODELS = {};

class Parts {
  constructor() { this.geos = []; }
  add(g, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], c = 1 } = {}) {
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute('uv');
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], 'YXZ')), new THREE.Vector3(...s));
    g.applyMatrix4(m);
    const col = typeof c === 'number' && c <= 1 ? new THREE.Color().setScalar(c) : new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.geos.push(g); return this;
  }
  box(w, h, d, o) { return this.add(new THREE.BoxGeometry(w, h, d), o); }
  cyl(rt, rb, h, seg, o) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), o); }
  tube(pts, rad, seg, radial, o) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)), false, 'catmullrom', 0.3), seg, rad, radial, false), o); }
  merged() { const g = mergeGeometries(this.geos, false); g.computeVertexNormals(); return g; }
}
const gray = (v) => new THREE.Color(v, v, v);

/** the glow-box frame (4 rim bars + hood) around a glow box of size w x h x d centred at (cx, cy, cz) */
function headFrame(P, cx, cy, cz, w, h, d, { c = 0.55, hood = 0.07, tilt = true } = {}) {
  const t = 0.04, H = h + 0.08;                                   // four corner posts only: the glass (the glow box) stays visible from every side
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(t, H, t, { p: [cx + sx * (w / 2 + t / 2), cy - 0.02, cz + sz * (d / 2 + t / 2)], c });
  P.box(w + 2 * t, 0.03, d + 2 * t, { p: [cx, cy - h / 2 - 0.02, cz], c: c - 0.05 });       // a thin bottom rim
  P.box(w + 2 * t + 0.06, hood, d + 2 * t + 0.06, { p: [cx, cy + h / 2 + hood / 2 + 0.03, cz], c: c + 0.1 });   // the hood plate over the glass
  if (tilt) P.box(w * 0.7, hood, d * 0.7, { p: [cx, cy + h / 2 + hood * 1.5 + 0.03, cz], c: c + 0.2 });
}
function post(P, h0, h1, rTop, rBot, base = 0.35) {          // a tapered pole with a plinth and a collar
  P.cyl(rBot + 0.05, rBot + 0.07, base, 8, { p: [0, base / 2, 0], c: 0.7 });
  P.cyl(rBot + 0.02, rBot + 0.03, 0.08, 8, { p: [0, base + 0.04, 0], c: 0.6 });
  const len = h1 - h0; P.cyl(rTop, rBot, len, 8, { p: [0, h0 + len / 2, 0], c: 1 });
}

// ------------------------------------------------------------------ city street lamp (h 6, arm 1.2)
{
  const P = new Parts(), H = 6, A = 1.2;
  post(P, 0.4, H, 0.065, 0.105);
  P.tube([[0, H - 0.5, 0], [0, H - 0.05, 0.08], [0, H + 0.1, A * 0.45], [0, H + 0.1, A - 0.12]], 0.05, 6, 5, { c: 1 });
  headFrame(P, 0, H - 0.08, A, 0.5, 0.14, 0.34, { c: 0.5 });
  MODELS.lamp = P;
}
// ------------------------------------------------------------------ park / yard lamp (h 3.4, no arm)
{
  const P = new Parts(), H = 3.4;
  post(P, 0.4, H - 0.12, 0.05, 0.085, 0.3);
  P.cyl(0.14, 0.09, 0.14, 8, { p: [0, H - 0.2, 0], c: 0.6 });   // the lantern seat
  headFrame(P, 0, H - 0.08, 0, 0.5, 0.14, 0.34, { c: 0.5, tilt: false });
  P.add(new THREE.ConeGeometry(0.4, 0.2, 4), { p: [0, H + 0.2, 0], r: [0, Math.PI / 4, 0], c: 0.7 });
  P.add(new THREE.IcosahedronGeometry(0.06, 0), { p: [0, H + 0.34, 0], c: 0.8 });
  MODELS.park = P;
}
// ------------------------------------------------------------------ double-arm median lamp (h 8.5, arms +-2.4 along x)
{
  const P = new Parts(), H = 8.5, A = 2.4;
  post(P, 0.5, H, 0.095, 0.15, 0.5);
  for (const s of [-1, 1]) {
    P.tube([[0, H - 0.9, 0], [s * 0.35, H - 0.1, 0], [s * A * 0.55, H + 0.12, 0], [s * (A - 0.15), H + 0.14, 0]], 0.06, 7, 5, { c: 1 });
    headFrame(P, s * A, H - 0.1, 0, 0.7, 0.14, 0.4, { c: 0.5 });
  }
  P.cyl(0.13, 0.12, 0.3, 8, { p: [0, H - 0.1, 0], c: 0.7 });
  MODELS.lamp2 = P;
}
// ------------------------------------------------------------------ floodlight mast (h 10; open frame at y 10.1)
{
  const P = new Parts();
  post(P, 0.4, 10, 0.12, 0.2, 0.4);
  P.cyl(0.4, 0.4, 0.1, 8, { p: [0, 9.6, 0], c: 0.7 });                       // the service platform
  P.box(0.4, 0.5, 0.35, { p: [0, 10.1, 0], c: 0.5 });                         // the yoke
  const y = 10.0, w = 2.6;
  P.box(w, 0.1, 0.35, { p: [0, y + 0.3, 0], c: 0.45 });                       // top rail + visor
  P.box(w, 0.06, 0.55, { p: [0, y + 0.38, 0.08], c: 0.55 });
  P.box(w, 0.1, 0.35, { p: [0, y - 0.3, 0], c: 0.45 });                       // bottom rail
  P.box(w, 0.6, 0.06, { p: [0, y, -0.14], c: 0.4 });                          // back plate (the front stays open for the glow bar)
  for (const x of [-1.25, -0.42, 0.42, 1.25]) P.box(0.08, 0.5, 0.3, { p: [x, y, 0], c: 0.5 });   // dividers between the four lamp lenses
  P.cyl(0.04, 0.06, 0.6, 5, { p: [0, 10.7, 0], c: 0.8 });                     // beacon stub
  MODELS.mast = P;
}
// ------------------------------------------------------------------ bench (1.8 x 0.5, faces +z, backrest at -z)
{
  const P = new Parts(), WOOD = 0x8a5a2b, WOOD2 = 0x7a4e24, IRON = 0x333333;
  for (let i = 0; i < 4; i++) P.box(1.8, 0.05, 0.1, { p: [0, 0.45, -0.19 + i * 0.125], c: i % 2 ? WOOD2 : WOOD });             // seat slats
  for (let i = 0; i < 3; i++) P.box(1.8, 0.1, 0.035, { p: [0, 0.64 + i * 0.14, -0.22 - i * 0.03], r: [-0.12, 0, 0], c: i % 2 ? WOOD : WOOD2 });   // backrest slats, slightly raked
  for (const x of [-0.78, 0.78]) {
    P.box(0.06, 0.45, 0.46, { p: [x, 0.225, 0], c: IRON });                    // cast side frames
    P.box(0.06, 0.45, 0.06, { p: [x, 0.66, -0.25], r: [-0.12, 0, 0], c: IRON });  // back upright
    P.box(0.08, 0.05, 0.46, { p: [x, 0.62, 0.0], c: IRON });                   // armrest
  }
  P.box(1.6, 0.04, 0.04, { p: [0, 0.2, 0.18], c: IRON });
  MODELS.bench = P;
}
// ------------------------------------------------------------------ jersey barrier (2.9 long along z, 0.8 high)
{
  const P = new Parts(), CONC = 0xcfcfc8, ORANGE = 0xff7a00;
  const prof = [[-0.275, 0], [0.275, 0], [0.275, 0.1], [0.2, 0.36], [0.135, 0.8], [-0.135, 0.8], [-0.2, 0.36], [-0.275, 0.1]];
  const sh = new THREE.Shape(prof.map((q) => new THREE.Vector2(q[0], q[1])));
  const g = new THREE.ExtrudeGeometry(sh, { depth: 2.9, bevelEnabled: false }); g.translate(0, 0, -1.45);
  P.add(g, { c: CONC });
  P.box(0.36, 0.14, 2.92, { p: [0, 0.55, 0], c: ORANGE });                      // the reflective band (pokes out of both slopes)
  P.box(0.5, 0.03, 2.5, { p: [0, 0.015, 0], c: 0x8a8a84 });                      // dark foot line
  MODELS.jersey = P;
}
// ------------------------------------------------------------------ shipping container (2.44 x 2.4 x 6.06, doors at +z)
{
  const P = new Parts(), L = 6.06, W = 2.44, H = 2.4;
  P.box(W - 0.14, H - 0.1, L - 0.1, { p: [0, H / 2, 0], c: 0.92 });               // the body
  const n = 12, x0 = -L / 2 + 0.3, step = (L - 0.6) / (n - 1);                   // the corrugation: triangular ribs on both long sides, the roof gets a few too
  for (let i = 0; i < n; i++) for (const sx of [-1, 1]) P.add(new THREE.CylinderGeometry(0.075, 0.075, H - 0.3, 3), { p: [sx * (W / 2 - 0.1), H / 2, x0 + i * step], r: [0, 0, 0], s: [1, 1, 1], c: 0.8 });
  for (let i = 0; i < 4; i++) P.box(W - 0.3, 0.05, 0.1, { p: [0, H - 0.0, -L / 2 + 0.9 + i * 1.4], c: 0.78 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(0.16, H, 0.16, { p: [sx * (W / 2 - 0.08), H / 2, sz * (L / 2 - 0.08)], c: 0.62 });   // corner posts
  for (const sx of [-1, 1]) { P.box(0.14, 0.14, L, { p: [sx * (W / 2 - 0.07), 0.07, 0], c: 0.62 }); P.box(0.14, 0.14, L, { p: [sx * (W / 2 - 0.07), H - 0.07, 0], c: 0.62 }); }
  for (const sz of [-1, 1]) { P.box(W, 0.14, 0.14, { p: [0, 0.07, sz * (L / 2 - 0.07)], c: 0.62 }); P.box(W, 0.14, 0.14, { p: [0, H - 0.07, sz * (L / 2 - 0.07)], c: 0.62 }); }
  for (const sx of [-1, 1]) {                                                    // the doors: two panels with locking rods and handles
    P.box(W / 2 - 0.18, H - 0.3, 0.05, { p: [sx * (W / 4 - 0.02), H / 2, L / 2 + 0.01], c: 0.86 });
    for (const k of [-1, 1]) P.cyl(0.025, 0.025, H - 0.35, 5, { p: [sx * (W / 4 - 0.02) + k * 0.2, H / 2, L / 2 + 0.07], c: 0.25 });
    P.box(0.1, 0.18, 0.05, { p: [sx * 0.1, H / 2, L / 2 + 0.09], c: 0.25 });
  }
  MODELS.container = P;
}

// ------------------------------------------------------------------ GLB writer (positions, normals, colours; no materials)
function writeGlb(models) {
  const bin = [], bufferViews = [], accessors = [], meshes = [], nodes = [];
  let off = 0;
  const push = (arr, target, count, type, comp, min, max) => {
    const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - (buf.length % 4)) % 4;
    bin.push(buf, Buffer.alloc(pad));
    bufferViews.push({ buffer: 0, byteOffset: off, byteLength: buf.length, target });
    accessors.push({ bufferView: bufferViews.length - 1, componentType: comp, count, type, ...(min ? { min, max } : {}) });
    off += buf.length + pad; return accessors.length - 1;
  };
  const stats = {};
  for (const [name, P] of Object.entries(models)) {
    const g = P.merged(); g.computeBoundingBox();
    const pos = g.attributes.position, bb = g.boundingBox, n = pos.count;
    const a = push(new Float32Array(pos.array), 34962, n, 'VEC3', 5126, bb.min.toArray(), bb.max.toArray());
    const b = push(new Float32Array(g.attributes.normal.array), 34962, n, 'VEC3', 5126);
    const c = push(new Float32Array(g.attributes.color.array), 34962, n, 'VEC3', 5126);
    meshes.push({ name, primitives: [{ attributes: { POSITION: a, NORMAL: b, COLOR_0: c }, mode: 4 }] });
    nodes.push({ name, mesh: meshes.length - 1 });
    stats[name] = { tris: n / 3, size: bb.getSize(new THREE.Vector3()).toArray().map((v) => +v.toFixed(2)) };
  }
  const json = { asset: { version: '2.0', generator: 'scripts/assets/make_props.mjs' }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, accessors, bufferViews, buffers: [{ byteLength: off }] };
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const body = Buffer.concat(bin), hdr = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8);
  hdr.writeUInt32LE(0x46546c67, 0); hdr.writeUInt32LE(2, 4); hdr.writeUInt32LE(12 + 8 + js.length + 8 + body.length, 8);
  jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4); bh.writeUInt32LE(body.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return { glb: Buffer.concat([hdr, jh, js, bh, body]), stats };
}

const { glb, stats } = writeGlb(MODELS);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, glb);
console.log(OUT, (glb.length / 1024).toFixed(1) + ' KB');
for (const [k, v] of Object.entries(stats)) console.log(k.padEnd(10), String(v.tris).padStart(5), 'tris', v.size.join(' x '));
