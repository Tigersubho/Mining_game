import * as THREE from 'three';
import { Batch } from './batch.js';
import { headCone } from './railLights.js';
import { runwayK } from './map2NightLights.js';

/**
 * The two scripted aircraft of the Highlands airbase, as low-poly models (Batch geometry, vertex colours): an AIRLINER (about 36 m, swept wings, two engines,
 * window rows) and a PRIVATE JET (about 18 m, sleek, rear engines, T-tail, winglets). Model space: the nose points to +z, +x is the LEFT side, y is up, the origin is on
 * the ground under the middle of the fuselage. Each model is a Group { body, gear (retractable), lights }, see `setLights`.
 */
const PI = Math.PI, H = PI / 2;
const WHITE = 0xf3f5f7, GREYL = 0xcfd4d8, GREY = 0x8f979e, DARK = 0x1d2730, BLACK = 0x15181b;

const sphG = new THREE.SphereGeometry(0.22, 6, 5);
const lampMat = (c) => new THREE.MeshBasicMaterial({ color: c });
const MATS = { white: lampMat(0xffffff), red: lampMat(0xff2a1a), green: lampMat(0x39ff7a) };
/** the night look shared by both aircraft (and driven by `setPlaneNight(E.night)`): lit cabin windows (dark glass by day, warm light at night), the landing light beam, brighter navigation lights */
const DAY_WIN = new THREE.Color(0x22303b), NIGHT_WIN = new THREE.Color(1.25, 1.05, 0.72);
const LOOK = {
  k: 0,
  win: new THREE.MeshBasicMaterial({ vertexColors: true, color: DAY_WIN.clone() }),
  beam: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, color: 0x000000 }),
  base: { white: new THREE.Color(0xffffff), red: new THREE.Color(0xff2a1a), green: new THREE.Color(0x39ff7a) },
  cone: null,
};
/** night 0..1 (E.night): navigation lights are dim lenses by day, windows and the landing beam come on from EVENING */
export function setPlaneNight(night) {
  const k = runwayK(night); if (k === LOOK.k) return; LOOK.k = k;
  LOOK.win.color.lerpColors(DAY_WIN, NIGHT_WIN, k); LOOK.beam.color.setScalar(0.3 * k);
  for (const n of ['white', 'red', 'green']) MATS[n].color.copy(LOOK.base[n]).multiplyScalar(0.55 + 0.75 * k);
}
/** switch the landing light beam of a model (it only shows in the dark) */
export function planeLandingLight(g, on) { const m = g.userData.landing; if (m) m.visible = on && LOOK.k > 0.01; }
export const planeLook = LOOK;

/** a swept wing half: a slab from the root (x = s * root) of span `span` swept back by `sweep` */
function wing(b, s, root, span, chord, thick, y, z, sweep, color, dihedral = 0.04) {
  const L = span / Math.cos(sweep), cx = s * (root + (span / 2)), cz = z - (span / 2) * Math.tan(sweep);
  b.box(cx, y, cz, L, thick, chord, color, s * sweep, 0, s * dihedral);
}

export function airlinerModel(material) {
  const b = new Batch(), win = new Batch(), CY = 3.6, BLUE = 0x1b4f9a, NAVY = 0x14325f;
  // fuselage: a cylinder, a tapered nose, a tapered tail cone
  b.cyl(0, CY, -1, 1.95, 1.95, 24, WHITE, 14, 0, H);
  b.cyl(0, CY - 0.05, 13.9, 0.55, 1.95, 5.8, WHITE, 14, 0, H); b.sph(0, CY - 0.1, 16.7, 0.62, GREY);
  b.cyl(0, CY + 0.5, -16.2, 1.95, 0.5, 6.4, WHITE, 14, 0, H);
  b.box(0, CY - 1.55, -1, 2.9, 0.9, 10, GREYL);                                            // belly fairing
  for (const s of [-1, 1]) b.box(s * 1.93, CY - 0.45, -2, 0.1, 0.34, 27, BLUE);          // the cheat line
  for (let k = 0; k < 23; k++) for (const s of [-1, 1]) { b.box(s * 1.89, CY + 0.42, -10.5 + k * 0.95, 0.12, 0.34, 0.5, 0x22303b); win.box(s * 1.96, CY + 0.42, -10.5 + k * 0.95, 0.05, 0.3, 0.44, 0xffffff); }   // window rows (and their lit twins, win)
  for (const s of [-1, 1]) { b.box(s * 1.9, CY + 0.1, 10.1, 0.14, 1.6, 0.95, 0xc3c9ce); b.box(s * 1.9, CY + 0.1, -9.2, 0.14, 1.5, 0.9, 0xc3c9ce); }   // the doors
  b.box(0, CY + 0.62, 12.7, 2.1, 0.5, 1.0, DARK, 0, -0.38); win.box(0, CY + 0.62, 12.7, 2.12, 0.52, 1.02, 0xffffff, 0, -0.38);   // the cockpit windows (lit: the flight deck)
  b.box(-0.95, CY + 0.7, 12.35, 0.6, 0.45, 1.0, DARK, -0.5, -0.3); b.box(0.95, CY + 0.7, 12.35, 0.6, 0.45, 1.0, DARK, 0.5, -0.3);
  // wings, winglets, engines
  for (const s of [-1, 1]) {
    wing(b, s, 1.4, 15.6, 4.2, 0.38, CY - 1.4, -1.2, 0.47, GREYL);
    b.box(s * 16.9, CY - 0.55, -9.7, 0.14, 1.8, 1.5, BLUE, 0, 0, -s * 0.2);
    b.cyl(s * 5.6, 1.5, -2.4, 0.95, 1.05, 4.2, GREY, 10, 0, H); b.cyl(s * 5.6, 1.5, -0.3, 0.82, 0.82, 0.14, BLACK, 10, 0, H);
    b.cyl(s * 5.6, 1.5, -4.9, 0.7, 0.34, 0.9, 0x555b61, 8, 0, H); b.box(s * 5.6, 2.15, -2.6, 0.3, 0.8, 2.6, GREY);
    b.box(s * 3.9, CY + 0.75, -17.6, 7.4, 0.25, 2.7, GREYL, s * 0.5, 0, s * 0.03);          // the tailplane
  }
  b.box(0, CY + 4.1, -16.4, 0.34, 6.4, 5.2, NAVY, 0, -0.5); b.box(0.2, CY + 4.2, -16.4, 0.04, 5.2, 3.6, 0xe8b923, 0, -0.5);   // the fin with a stripe
  b.box(0, CY + 0.95, -18.4, 0.5, 0.5, 1.1, GREY);
  const gear = new Batch();
  gear.cyl(0, 0.95, 9.4, 0.08, 0.08, 1.9, GREY, 6); for (const s of [-1, 1]) gear.cyl(s * 0.27, 0.38, 9.4, 0.38, 0.38, 0.24, BLACK, 8, 0, 0, H);
  for (const s of [-1, 1]) { gear.cyl(s * 2.9, 1.5, -2.2, 0.1, 0.1, 2.4, GREY, 6); for (const d of [-0.5, 0.5]) for (const w of [-1, 1]) gear.cyl(s * 2.9 + w * 0.3, 0.5, -2.2 + d, 0.5, 0.5, 0.3, BLACK, 8, 0, 0, H); }
  return finish(b, gear, material, { wing: [16.9, -9.5, CY - 0.9], tail: [0, CY + 7.6, -18.6], belly: [0, CY - 1.95, -1], nose: [0, CY - 0.1, 17.3] }, win);
}

export function jetModel(material) {
  const b = new Batch(), win = new Batch(), CY = 1.95, NAVY = 0x16264a, GOLD = 0xc9a227;
  b.cyl(0, CY, -0.2, 0.95, 0.95, 8.6, WHITE, 12, 0, H);
  b.cyl(0, CY - 0.1, 6.35, 0.2, 0.95, 4.2, WHITE, 12, 0, H);
  b.cyl(0, CY + 0.2, -7.1, 0.95, 0.3, 5.2, WHITE, 12, 0, H);
  for (const s of [-1, 1]) b.box(s * 0.94, CY - 0.1, -1.5, 0.07, 0.22, 12.5, GOLD);        // the gold stripe
  for (let k = 0; k < 6; k++) for (const s of [-1, 1]) { b.box(s * 0.92, CY + 0.28, -2.4 + k * 0.85, 0.1, 0.26, 0.36, 0x22303b); win.box(s * 0.97, CY + 0.28, -2.4 + k * 0.85, 0.05, 0.22, 0.3, 0xffffff); }   // oval windows (and their lit twins)
  b.box(0, CY + 0.45, 6.6, 1.2, 0.3, 0.9, DARK, 0, -0.45);                                 // the windscreen
  for (const s of [-1, 1]) {
    wing(b, s, 0.7, 7.4, 2.3, 0.2, CY - 0.55, -0.1, 0.36, GREYL, 0.06);
    b.box(s * 7.9, CY + 0.35, -3.0, 0.1, 1.5, 1.1, GOLD, 0, 0, -s * 0.3);                  // winglets
    b.cyl(s * 1.5, CY + 0.35, -5.9, 0.5, 0.52, 3.1, GREY, 9, 0, H); b.cyl(s * 1.5, CY + 0.35, -4.4, 0.4, 0.4, 0.12, BLACK, 9, 0, H);
    b.cyl(s * 1.5, CY + 0.35, -7.6, 0.4, 0.2, 0.7, 0x555b61, 8, 0, H); b.box(s * 1.15, CY + 0.35, -5.9, 0.7, 0.2, 1.6, GREY);
    b.box(s * 1.75, CY + 3.9, -8.7, 3.5, 0.16, 1.3, GREYL, s * 0.36);                       // the T-tail plane
  }
  b.box(0, CY + 2.2, -8.1, 0.22, 4.4, 2.8, NAVY, 0, -0.42); b.box(0.12, CY + 2.4, -8.2, 0.03, 2.0, 1.8, GOLD, 0, -0.42);
  const gear = new Batch();
  gear.cyl(0, 0.55, 4.6, 0.06, 0.06, 1.1, GREY, 6); for (const s of [-1, 1]) gear.cyl(s * 0.16, 0.24, 4.6, 0.24, 0.24, 0.14, BLACK, 8, 0, 0, H);
  for (const s of [-1, 1]) { gear.cyl(s * 1.3, 0.75, -1.2, 0.07, 0.07, 1.4, GREY, 6); gear.cyl(s * 1.3, 0.28, -1.2, 0.3, 0.3, 0.2, BLACK, 8, 0, 0, H); }
  return finish(b, gear, material, { wing: [8.0, -3.4, CY + 0.2], tail: [0, CY + 4.6, -9.4], belly: [0, CY - 0.95, 0], nose: [0, CY - 0.25, 8.5] }, win);
}

function finish(body, gear, material, pts, win) {
  const g = new THREE.Group(), m = body.build(material), gm = gear.build(material), wm = win?.build(LOOK.win, { castShadow: false, receiveShadow: false });
  g.add(m); g.add(gm); if (wm) g.add(wm);
  const landing = new THREE.Mesh(LOOK.cone ?? (LOOK.cone = headCone(60, 7, 10)), LOOK.beam); landing.position.set(...pts.nose); landing.rotation.x = 0.1; landing.frustumCulled = false; landing.renderOrder = 4; landing.visible = false; g.add(landing);
  const lamp = (mat, p, r = 1) => { const q = new THREE.Mesh(sphG, mat); q.scale.setScalar(r); q.position.set(...p); g.add(q); return q; };
  const [wx, wz, wy] = pts.wing;
  lamp(MATS.red, [wx, wy, wz]); lamp(MATS.green, [-wx, wy, wz]);                            // navigation lights (left red, right green: +x is the left side)
  const strobe = lamp(MATS.white, pts.tail, 1.3), beacon = lamp(MATS.red, pts.belly, 1.2);
  g.userData = { body: m, gear: gm, strobe, beacon, windows: wm ?? null, landing };
  g.rotation.order = 'YXZ';
  return g;
}

/** blink the strobe (a double flash every 1.2 s) and the red beacon (every 1 s) */
export function blinkLights(g, t) {
  const u = g.userData, p = t % 1.2; u.strobe.visible = p < 0.07 || (p > 0.18 && p < 0.25); u.beacon.visible = t % 1 < 0.5;
}
