import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Batch } from '../world/batch.js';
import { damp } from '../math.js';
import { JOB_COSTUMES, CASINO_COSTUMES } from './jobs.js';
import { CASINO_POSES, makeProp } from './casinoPoses.js';

/** costume per character kind: colours + a hat / extras */
export const COSTUMES = {
  office: { shirt: 0xe8ecef, pants: 0x1f2a38, jacket: 0x1f2a38, tie: 0xb03a2e, boots: 0x111111, hat: null, hair: 0x3a2a1f, bag: 0x3b2f2a },
  police: { shirt: 0x1c2f55, pants: 0x1c2f55, boots: 0x111111, hat: { kind: 'cap', color: 0x1c2f55 }, badge: true, belt: true },
  civilian: { shirt: 0x7a9e7e, pants: 0x4a5568, boots: 0x3a3228, hat: null, hair: 0x5a3b22 },
  miner: { shirt: 0x3a5a78, pants: 0x3d3a36, boots: 0x2b2420, vest: 0xff7a1a, hat: { kind: 'hard', color: 0xffc400 } },
  driver: { shirt: 0x6a5a48, pants: 0x2c3138, boots: 0x222222, jacket: 0x3a4a5a, hat: { kind: 'cap', color: 0x2f3a46 } },
  scuba: { shirt: 0x14181c, pants: 0x14181c, boots: 0x14181c, hat: null, hair: 0x14181c, tank: true, mask: true },
  fisherman: { shirt: 0x8a8f64, pants: 0x3f4a3a, boots: 0x2a2a22, vest: 0x5a4a30, hat: { kind: 'bucket', color: 0xb8a880 }, rod: true },
  farmer: { shirt: 0xa6483a, pants: 0x3a4f6a, boots: 0x3a2f20, hat: { kind: 'safari', color: 0xd9bf68 }, hair: 0x5a3b22 },
  rjd: { shirt: 0xf2f4f6, pants: 0x1b2430, jacket: 0x1b2430, tie: 0x2f6f9f, boots: 0x15181c, hat: null, hair: 0x2a2a2a, badge: true },
  nitish: { shirt: 0x3b8f9a, pants: 0x394b66, boots: 0x2a2a2a, hat: null, hair: 0x2b1d14 },
  sg: { shirt: 0x1a1a1e, pants: 0x2d2f36, jacket: 0x3a2a20, boots: 0x111111, hat: { kind: 'cap', color: 0x1a1a1e }, hair: 0x2a2a2a },
  nikhil: { shirt: 0x9a5a3a, pants: 0x2f3a2f, boots: 0x222222, vest: 0xff7a1a, hat: { kind: 'hard', color: 0xffffff }, hair: 0x2a1d14 },
  soel: { shirt: 0x5a6a9a, pants: 0x3a3a3a, boots: 0x222222, vest: 0xd8e04a, hat: { kind: 'hard', color: 0xffc400 }, hair: 0x3a2a1c },
  staff: { shirt: 0xdde3e8, pants: 0x27303c, boots: 0x161616, hat: null, hair: 0x3a2a1f },
  official: { shirt: 0xf2f4f6, pants: 0x232d3a, jacket: 0x2b4263, tie: 0x9c2f2f, boots: 0x15181c, hat: null, hair: 0x2e241c, badge: true, bag: 0x2a2a2e },
  guide: { shirt: 0xb59b6a, pants: 0x6b5e3f, boots: 0x3a2f20, hat: { kind: 'safari', color: 0xa38a58 } },
  closetSuit: { shirt: 0xf2f4f6, pants: 0x1b2430, jacket: 0x1b2430, tie: 0xb03a2e, boots: 0x111111, hair: 0x2a2a2a },
  closetCasual: { shirt: 0xd9633a, pants: 0x3a5a8a, boots: 0xe8e8e8, hat: { kind: 'cap', color: 0x2a2a2a }, hair: 0x5a3b22 },
  closetArmy: { shirt: 0x55663a, pants: 0x4b5a32, jacket: 0x55663a, vest: 0x3b4a2a, belt: true, boots: 0x2a2418, hat: { kind: 'hard', color: 0x4a5a2e }, camo: true },
  ...JOB_COSTUMES,
  ...CASINO_COSTUMES,
};
/** camouflage: small dark-green, brown and sand patches scattered over the faces of a box (deterministic from the seed) */
const CAMO = [0x2f3a1e, 0x6b5a36, 0x8a8f5a, 0x1f2a14];
function camo(b, cx, cy, cz, w, h, d, n, seed) {
  let r = seed * 9301 + 49297; const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < n; i++) {
    const face = Math.floor(rnd() * 4), pw = 0.05 + rnd() * 0.07, ph = 0.05 + rnd() * 0.09, col = CAMO[Math.floor(rnd() * 4)], u = (rnd() - 0.5) * 0.8, v = (rnd() - 0.5) * 0.8;
    if (face === 0) b.box(cx + u * w, cy + v * h, cz + d / 2 + 0.006, pw, ph, 0.012, col); else if (face === 1) b.box(cx + u * w, cy + v * h, cz - d / 2 - 0.006, pw, ph, 0.012, col);
    else if (face === 2) b.box(cx + w / 2 + 0.006, cy + v * h, cz + u * d, 0.012, ph, pw, col); else b.box(cx - w / 2 - 0.006, cy + v * h, cz + u * d, 0.012, ph, pw, col);
  }
}
/** what the right hand carries (drawn in the arm's own frame: the hand is at y = -0.57) */
function holdItem(b, { kind, color }) {
  const K = {
    tray: () => { b.cyl(0.02, -0.6, 0.2, 0.2, 0.2, 0.02, color, 12); b.cyl(0.05, -0.54, 0.2, 0.04, 0.04, 0.12, 0xf0f0f0, 6); b.cyl(-0.07, -0.55, 0.2, 0.035, 0.035, 0.1, 0x6a4a2a, 6); },
    pan: () => { b.cyl(0, -0.6, 0.24, 0.13, 0.13, 0.04, color, 10); b.box(0, -0.6, 0.0, 0.04, 0.03, 0.22, color); },
    broom: () => { b.cyl(0, -0.2, 0.04, 0.015, 0.015, 1.7, color, 4); b.box(0, -1.05, 0.04, 0.3, 0.14, 0.1, 0xc8a050); },
    toolbox: () => { b.box(0.03, -0.72, 0.03, 0.34, 0.2, 0.14, color); b.box(0.03, -0.6, 0.03, 0.16, 0.03, 0.03, 0x222222); },
    clipboard: () => { b.box(0.02, -0.55, 0.12, 0.2, 0.26, 0.025, color); b.box(0.02, -0.55, 0.135, 0.16, 0.22, 0.01, 0xf2f2ee); },
    camera: () => { b.box(0, -0.55, 0.14, 0.18, 0.11, 0.1, color); b.cyl(0, -0.55, 0.2, 0.04, 0.04, 0.06, 0x333333, 8, 0, Math.PI / 2); },
    suitcase: () => { b.box(0.03, -0.78, 0.03, 0.36, 0.26, 0.12, color); b.box(0.03, -0.62, 0.03, 0.14, 0.03, 0.03, 0x222222); b.box(0.03, -0.78, 0.095, 0.38, 0.03, 0.02, 0xd4af37); },
    bag: () => { b.box(0.03, -0.72, 0.04, 0.26, 0.3, 0.14, color); b.box(0.03, -0.55, 0.04, 0.22, 0.04, 0.1, color); },
    cone: () => { b.cone(0.03, -0.78, 0.05, 0.14, 0.36, color, 8); b.box(0.03, -0.96, 0.05, 0.3, 0.04, 0.3, color); b.box(0.03, -0.8, 0.05, 0.18, 0.05, 0.18, 0xffffff); },
    baguette: () => { b.cyl(0.02, -0.6, 0.2, 0.05, 0.05, 0.62, color, 6, 0, 1.4, 0.3); },
    flowers: () => { b.cyl(0.02, -0.62, 0.14, 0.07, 0.04, 0.14, 0x7a5a3a, 6); for (const [x, y, z, c] of [[0, -0.5, 0.14, 0xe8517a], [0.06, -0.48, 0.12, 0xf2c230], [-0.05, -0.47, 0.16, 0xffffff], [0.02, -0.45, 0.14, 0xb05ac8]]) b.sph(x, y, z, 0.05, c, 1, 1, 1, 0); },
    bucket: () => { b.cyl(0.03, -0.78, 0.04, 0.12, 0.09, 0.22, color, 8); b.box(0.03, -0.64, 0.04, 0.2, 0.02, 0.02, 0x555555); },
    axe: () => { b.cyl(0.03, -0.55, 0.1, 0.02, 0.02, 0.9, 0x6a4a2a, 4, 0, 0.2); b.box(0.03, -0.18, 0.1, 0.05, 0.22, 0.2, color); },
    radio: () => { b.box(0.02, -0.55, 0.1, 0.07, 0.15, 0.05, color); b.cyl(0.04, -0.4, 0.1, 0.01, 0.01, 0.16, 0x222222, 4); },
    cleaver: () => { b.box(0.03, -0.6, 0.1, 0.04, 0.12, 0.2, color); b.box(0.03, -0.6, -0.02, 0.04, 0.04, 0.12, 0x5a3a22); },
    cup: () => { b.cyl(0.03, -0.62, 0.12, 0.05, 0.04, 0.12, color, 8); },
    letters: () => { b.box(0.02, -0.58, 0.12, 0.2, 0.03, 0.15, color); b.box(0.02, -0.55, 0.12, 0.2, 0.03, 0.15, 0xe8d8a8); },
    hose: () => { b.cyl(0.03, -0.7, 0.08, 0.04, 0.04, 0.6, color, 6); b.cyl(0.03, -0.38, 0.1, 0.03, 0.03, 0.2, 0xbfc4c9, 6, 0, 0.9); },
  };
  (K[kind] ?? (() => {}))();
}
const SKINS = [0xf0b88c, 0xd9a07a, 0xa9734f, 0x7b4f36, 0xe6c3a0];

/**
 * A light-weight walking person: the whole body is ONE skinned mesh (one draw call, one shadow draw) on a 7-bone skeleton, costume via vertex colours.
 * The bones are the pivots (`hips`, `torso`, `head`, `armL`, `armR`, `legL`, `legR`): animating a person is setting a few rotations; the GPU skins the body.
 * Same proportions as the player's miner. Faces +Z.
 */
export class Puppet {
  constructor(type, material, seed = 0, opts = {}) {
    const c = COSTUMES[type], skin = SKINS[seed % SKINS.length], fem = !!(opts.female ?? c.female); this.female = fem; this.material = material;
    this.root = new THREE.Group(); this.model = new THREE.Group(); this.model.scale.setScalar(0.95); this.root.add(this.model);
    const parts = [];                                                                       // (every body part is built as before, then all of them are merged into one skinned mesh below)
    const part = (pivot, fn, x, y, z) => { const b = new Batch(); fn(b); const m = b.build(material); m.position.set(x, y, z); m.updateMatrix(); parts.push({ pivot, m }); };
    this.hips = new THREE.Bone(); this.hips.position.y = 0.92; this.model.add(this.hips);
    this.torso = new THREE.Bone(); this.hips.add(this.torso);
    const jacket = c.jacket ?? c.shirt;
    part(this.torso, (b) => {
      b.box(0, 0.3, 0, 0.46, 0.58, 0.27, jacket); b.box(0, 0, 0, 0.5, 0.12, 0.3, c.pants);
      if (c.vest) { b.box(0, 0.36, 0, 0.5, 0.42, 0.31, c.vest); b.box(0, 0.27, 0, 0.52, 0.045, 0.32, 0xdfe4e8); }
      if (c.tie) b.box(0, 0.38, 0.14, 0.06, 0.3, 0.02, c.tie);
      if (c.jacket && c.shirt !== c.jacket) b.box(0, 0.45, 0.14, 0.14, 0.2, 0.02, c.shirt);
      if (c.badge) b.box(-0.12, 0.45, 0.14, 0.07, 0.08, 0.02, 0xd4af37);
      if (c.belt) b.box(0, 0.06, 0, 0.52, 0.06, 0.3, 0x111111);
      if (c.bag) b.box(0.3, 0.12, 0.05, 0.12, 0.3, 0.34, c.bag);
      if (fem && !c.camo) b.box(0, -0.1, 0, 0.56, 0.3, 0.33, c.skirt ?? c.pants);                      // a skirt over the hips
      if (c.long) b.box(0, -0.12, 0, 0.5, 0.5, 0.29, jacket);                                  // a coat that reaches the knees
      if (c.apron) { b.box(0, 0.1, 0.145, 0.4, 0.52, 0.03, c.apron); b.box(0, 0.5, 0.145, 0.22, 0.14, 0.03, c.apron); }
      if (c.bowtie) b.box(0, 0.5, 0.15, 0.13, 0.05, 0.03, c.bowtie);
      if (c.buttons) for (let i = 0; i < 3; i++) b.box(0.07, 0.15 + i * 0.13, 0.145, 0.04, 0.04, 0.02, c.buttons);
      if (c.nametag) b.box(-0.12, 0.38, 0.14, 0.1, 0.045, 0.02, 0xf4f4f0);
      if (c.sequin) for (let i = 0; i < 14; i++) b.box(((i * 37) % 9 - 4) * 0.05, 0.05 + ((i * 53) % 10) * 0.05, 0.14, 0.04, 0.04, 0.02, c.sequin);
      if (c.jewel) { b.box(0, 0.5, 0.145, 0.2, 0.025, 0.02, c.jewel); b.box(0, 0.45, 0.15, 0.05, 0.05, 0.02, c.jewel); }
      if (c.scarf) b.box(0, 0.56, 0, 0.3, 0.07, 0.3, c.scarf);
      if (c.pack) b.box(0, 0.28, -0.24, 0.34, 0.44, 0.2, c.pack);
      if (c.tank) { for (const s of [-1, 1]) b.cyl(s * 0.11, 0.3, -0.34, 0.1, 0.1, 0.62, 0x2d6fa3, 8); b.box(0, 0.58, -0.34, 0.3, 0.06, 0.06, 0x222222); }
      if (c.rod) b.cyl(0.24, 0.5, -0.3, 0.015, 0.015, 1.9, 0x5a4630, 4, 0, 0.5, 0.15);
      if (c.camo) camo(b, 0, 0.3, 0, 0.46, 0.58, 0.27, 18, 1);
    }, 0, 0, 0);
    this.head = new THREE.Bone(); this.head.position.set(0, 0.76, 0); this.torso.add(this.head);
    part(this.head, (b) => {
      b.sph(0, 0, 0, 0.16, skin, 1, 1, 1, 1); b.box(-0.06, 0.02, 0.145, 0.05, 0.05, 0.03, 0x1a1a1a); b.box(0.06, 0.02, 0.145, 0.05, 0.05, 0.03, 0x1a1a1a);
      const h = c.hat;
      if (!h && c.hair) b.sph(0, 0.06, -0.02, 0.17, c.hair, 1, 0.8, 1, 1);
      if (fem) { const hc = c.hair ?? 0x2a1d14; b.box(0, -0.1, -0.13, 0.34, 0.42, 0.1, hc); b.box(-0.155, -0.04, -0.03, 0.06, 0.3, 0.14, hc); b.box(0.155, -0.04, -0.03, 0.06, 0.3, 0.14, hc); b.box(0, -0.06, 0.15, 0.07, 0.016, 0.02, 0xc0392b); }   // long hair and a touch of colour on the lips
      if (h?.kind === 'hard') { b.sph(0, 0.045, 0, 0.19, h.color, 1, 0.8, 1, 1); b.cyl(0, 0.05, 0.02, 0.235, 0.235, 0.025, h.color, 12); }
      if (h?.kind === 'cap') { b.sph(0, 0.06, 0, 0.18, h.color, 1, 0.7, 1, 1); b.box(0, 0.04, 0.2, 0.26, 0.025, 0.14, h.color); }
      if (h?.kind === 'bucket') { b.cyl(0, 0.1, 0, 0.16, 0.18, 0.14, h.color, 10); b.cyl(0, 0.04, 0, 0.27, 0.27, 0.02, h.color, 12); }
      if (h?.kind === 'safari') { b.cyl(0, 0.04, 0, 0.3, 0.3, 0.02, h.color, 14); b.cyl(0, 0.11, 0, 0.15, 0.17, 0.13, h.color, 10); b.cyl(0, 0.07, 0, 0.175, 0.175, 0.03, 0x4a3a22, 10); }
      if (h?.kind === 'chef') { b.cyl(0, 0.12, 0, 0.17, 0.17, 0.1, h.color, 10); b.cyl(0, 0.27, 0, 0.21, 0.17, 0.22, h.color, 10); }
      if (h?.kind === 'pillbox') b.cyl(0, 0.16, 0, 0.13, 0.15, 0.12, h.color, 10);
      if (h?.kind === 'beanie') { b.sph(0, 0.07, 0, 0.18, h.color, 1, 0.75, 1, 1); b.cyl(0, 0.12, 0, 0.19, 0.19, 0.04, 0xe8e8e8, 10); }
      if (h?.kind === 'beret') { b.cyl(0, 0.14, 0, 0.19, 0.17, 0.05, h.color, 10); b.box(0.04, 0.17, 0, 0.04, 0.04, 0.04, h.color); }
      if (h?.kind === 'top') { b.cyl(0, 0.2, 0, 0.14, 0.15, 0.3, h.color, 10); b.cyl(0, 0.05, 0, 0.26, 0.26, 0.02, h.color, 12); b.cyl(0, 0.1, 0, 0.152, 0.152, 0.04, 0xd4af37, 10); }
      if (h?.kind === 'feathers') { b.cyl(0, 0.1, 0, 0.17, 0.17, 0.04, 0xd4af37, 10); (h.colors ?? [h.color]).forEach((fc, i, a) => { const t = (i - (a.length - 1) / 2); b.box(t * 0.09, 0.3 + 0.04 * (a.length - Math.abs(t) * 2), -0.02, 0.05, 0.3 + 0.1 * (a.length - Math.abs(t) * 2), 0.03, fc, 0, 0, -t * 0.12); }); }
      if (c.headphones) { b.box(0, 0.19, 0, 0.36, 0.03, 0.04, c.headphones); for (const s of [-1, 1]) b.cyl(s * 0.18, 0.02, 0, 0.07, 0.07, 0.05, c.headphones, 8, 0, 0, Math.PI / 2); }
      if (c.updo) b.sph(0, 0.2, -0.06, 0.1, c.hair ?? 0x2a1d14, 1, 1, 1, 1);
      if (c.earpiece) { b.box(0.17, 0, 0, 0.03, 0.05, 0.03, 0x111111); b.box(0.17, -0.1, -0.02, 0.01, 0.16, 0.01, 0x111111); }
      if (c.jewel) for (const s of [-1, 1]) b.sph(s * 0.17, -0.07, 0.02, 0.025, c.jewel, 1, 1, 1, 0);
      if (h?.kind === 'visor') { b.sph(0, 0.06, 0, 0.18, h.color, 1, 0.7, 1, 1); b.box(0, 0.04, 0.2, 0.26, 0.02, 0.2, h.color); b.box(0, 0.1, 0.04, 0.2, 0.04, 0.1, 0xe8e8e8); }
      if (c.glasses) { b.box(-0.07, 0.03, 0.17, 0.09, 0.05, 0.02, 0x111111); b.box(0.07, 0.03, 0.17, 0.09, 0.05, 0.02, 0x111111); b.box(0, 0.03, 0.17, 0.05, 0.015, 0.02, 0x111111); }
      if (c.mask) { b.box(0, 0.01, 0.16, 0.2, 0.1, 0.05, 0x111418); b.box(0, 0.01, 0.19, 0.16, 0.06, 0.02, 0x7fb7d6); }
    }, 0, 0, 0);
    const arm = (s) => { const g = new THREE.Bone(); g.position.set(s * 0.31, 0.52, 0); this.torso.add(g); part(g, (b) => { b.box(0, -0.15, 0, 0.13, 0.3, 0.13, jacket); if (c.camo) camo(b, 0, -0.15, 0, 0.13, 0.3, 0.13, 5, s + 4); b.box(0, -0.42, 0, 0.11, 0.24, 0.11, c.jacket ? c.jacket : skin); b.sph(0, -0.57, 0, 0.075, skin, 1, 1, 1, 0); if (s > 0 && c.hold) holdItem(b, c.hold); }, 0, 0, 0); return g; };
    this.armL = arm(-1); this.armR = arm(1);
    const leg = (s) => { const g = new THREE.Bone(); g.position.set(s * 0.12, 0, 0); this.hips.add(g); part(g, (b) => { b.box(0, -0.39, 0, 0.17, 0.78, 0.19, c.pants); if (c.camo) camo(b, 0, -0.39, 0, 0.17, 0.78, 0.19, 9, s + 9); b.box(0, -0.85, 0.04, 0.19, 0.14, 0.3, c.boots); }, 0, 0, 0); return g; };
    this.legL = leg(-1); this.legR = leg(1);
    {                                                                                          // ---- one skinned mesh for the whole body (bind pose: every bone unrotated)
      const bones = [this.hips, this.torso, this.head, this.armL, this.armR, this.legL, this.legR];
      this.model.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(this.model.matrixWorld).invert(), rel = new THREE.Matrix4();
      const geos = parts.map(({ pivot, m }) => {
        const g = m.geometry.clone(), n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), bi = bones.indexOf(pivot);
        g.applyMatrix4(rel.multiplyMatrices(inv, pivot.matrixWorld).multiply(m.matrix)); for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
        g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); m.geometry.dispose(); return g;
      });
      const body = new THREE.SkinnedMesh(mergeGeometries(geos), material); body.castShadow = body.receiveShadow = true; this.model.add(body); body.bind(new THREE.Skeleton(bones), body.matrixWorld);
      body.geometry.computeBoundingSphere(); body.geometry.boundingSphere.radius += 0.5; this.body = body;      // (room for a limb swung out, or a person lying in the water)
    }
    if (opts.fat) { const f = opts.fat; this.hips.scale.set(f, 1, f * 1.08); for (const q of [this.head, this.armL, this.armR]) q.scale.set(1 / f, 1, 1 / (f * 1.08)); }   // a round, heavy build: hips, belly and legs widen, head and arms keep their size
    this.phase = seed * 1.7;
  }

  /** place feet at (x,y,z) facing h */
  place(x, y, z, h) { this.root.position.set(x, y, z); this.root.rotation.y = h; }

  /** safety gear on any person: 'helmet' | 'vest' | 'boots' (visible 3D pieces on the head, torso and legs) */
  wear(kind, on = true) {
    this.gear ??= {}; this.gear[kind]?.forEach((m) => m.removeFromParent()); delete this.gear[kind];
    if (!on) return;
    const mat = (c, e = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, flatShading: true, emissive: e, emissiveIntensity: e ? 0.35 : 0 });
    const box = (w, h, d, x, y, z, c, parent, e = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, e)); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
    if (kind === 'helmet') { const dome = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xfafafa)); dome.position.set(0, 0.04, 0); this.head.add(dome); this.gear.helmet = [dome, box(0.46, 0.03, 0.44, 0, 0.05, 0.03, 0xfafafa, this.head), box(0.04, 0.02, 0.4, 0, 0.235, 0, 0xff7a1a, this.head)]; }
    if (kind === 'vest') this.gear.vest = [box(0.54, 0.46, 0.34, 0, 0.36, 0, 0xc6f03a, this.torso, 0x6a8a10), box(0.55, 0.05, 0.35, 0, 0.3, 0, 0xe8eef2, this.torso), box(0.55, 0.05, 0.35, 0, 0.46, 0, 0xe8eef2, this.torso)];
    if (kind === 'boots') this.gear.boots = [this.legL, this.legR].flatMap((leg) => [box(0.22, 0.34, 0.24, 0, -0.78, 0.02, 0x2f7a3a, leg), box(0.22, 0.14, 0.34, 0, -0.92, 0.07, 0x2f7a3a, leg)]);
  }

  /** put a casino prop (casinoPoses PROP_KINDS, or any Object3D) in the 'R' or 'L' hand; null = empty hand */
  hold(item, side = 'R', opts) {
    this.props ??= {}; const old = this.props[side]; old?.removeFromParent(); if (old?.userData.own) old.geometry.dispose(); delete this.props[side];
    if (!item) return null;
    const m = typeof item === 'string' ? makeProp(item, this.material, opts) : item; if (typeof item === 'string') m.userData.own = true;
    (side === 'L' ? this.armL : this.armR).add(m); this.props[side] = m; return m;
  }

  /** anim: idle | walk | sit | type | smoke | coffee | read | hand | wave | swim | fish | hoe, and the casino ones in casinoPoses.js (drink dance1-3 deal gamble slot tray cheer clap bartend spin talk);
   *  `sitting` keeps the legs bent in the chair whatever the arms do; 'sitDrink' / 'sitGamble' / 'sitSlot' ... = that anim seated */
  animate(dt, anim, speed, sitting = false) {
    const k = 16;
    if (anim.length > 3 && anim.startsWith('sit')) { sitting = true; anim = anim[3].toLowerCase() + anim.slice(4); }
    let l = 0, r = 0, al = 0, ar = 0, hipY = 0.92, lean = 0, pitch = 0, X = null;
    const cp = CASINO_POSES[anim];
    if (cp) { this.phase += dt * (typeof cp.rate === 'function' ? cp.rate(speed) : cp.rate * (speed > 0 ? speed : 1)); X = cp.fn(this.phase, sitting, speed); ({ l = 0, r = 0, al = 0, ar = 0, hipY = 0.92, lean = 0, pitch = 0 } = X); }
    else if (anim === 'walk') { this.phase += dt * (3 + speed * 2.2); const s = Math.sin(this.phase) * Math.min(0.75, 0.3 + speed * 0.25); l = s; r = -s; al = -s; ar = s; lean = 0.06; }
    else if (anim === 'swim') { this.phase += dt * 3; pitch = 1.2; hipY = 0.7; l = Math.sin(this.phase * 1.6) * 0.5; r = -l; al = -2.2; ar = -2.2; }
    else if (anim === 'sit') { l = r = -1.45; hipY = 0.5; al = ar = -0.5; }
    else if (anim === 'type') { this.phase += dt * 9; al = -0.62 + Math.sin(this.phase) * 0.06; ar = -0.62 - Math.sin(this.phase) * 0.06; l = r = -1.45; hipY = 0.5; lean = 0.08; }
    else if (anim === 'smoke') { this.phase += dt * 0.7; const up = Math.sin(this.phase) > 0.35; ar = up ? -2.35 : -0.15; al = Math.sin(this.phase * 2) * 0.03; }
    else if (anim === 'coffee') { this.phase += dt * 0.6; const up = Math.sin(this.phase) > 0.5; ar = up ? -2.1 : -1.1; al = 0.02; }
    else if (anim === 'read') { this.phase += dt; al = -1.15; ar = -1.15; lean = 0.18; }
    else if (anim === 'hand') { al = 0.02; ar = -1.45; lean = 0.06; }
    else if (anim === 'wave') { this.phase += dt * 6; ar = -2.6 + Math.sin(this.phase) * 0.35; al = 0.02; }
    else if (anim === 'fish') { al = ar = -0.9; lean = 0.08; }
    else if (anim === 'hoe') { this.phase += dt * 2.6; const s = Math.sin(this.phase); al = ar = -0.7 + s * 0.85; l = Math.sin(this.phase * 0.5) * 0.12; r = -l; lean = 0.5 + s * 0.08; } // bent over, swinging the hoe
    else { this.phase += dt; al = Math.sin(this.phase) * 0.04; ar = -al; }
    if (sitting) { l = r = -1.45; hipY = 0.5; lean = Math.max(lean, 0.05); if (X) hipY -= 0.92 - (X.hipY ?? 0.92); }
    const D = (o, a, v) => { o.rotation[a] = damp(o.rotation[a], v, k, dt); }, x = X ?? {};
    D(this.legL, 'x', l); D(this.legR, 'x', r); D(this.armL, 'x', al); D(this.armR, 'x', ar); D(this.torso, 'x', lean); D(this.hips, 'x', pitch);
    this._cas = X ? 1.5 : Math.max(0, (this._cas ?? 0) - dt);                                   // (the extra channels are only driven during / just after a casino pose, so other code can still steer head.y: ats.js gaze)
    if (this._cas > 0) {
      D(this.armL, 'z', x.alz ?? 0); D(this.armR, 'z', x.arz ?? 0); D(this.torso, 'y', x.ty ?? 0); D(this.torso, 'z', x.tz ?? 0); D(this.hips, 'y', x.hy ?? 0);
      D(this.head, 'x', x.hdx ?? 0); D(this.head, 'y', x.hdy ?? 0); D(this.head, 'z', x.hdz ?? 0);
      this.hips.position.x = damp(this.hips.position.x, x.hx ?? 0, k, dt);
    }
    this.hips.position.y = damp(this.hips.position.y, hipY, k, dt);
  }
}
