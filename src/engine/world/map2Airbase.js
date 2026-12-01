import * as THREE from 'three';
import { Batch, Flats } from './batch.js';
import { getRoadMaterial, CELL as RCELL } from './roadAtlas.js';
import { MAP2, AIR, AIR_GATE, height2 } from './map2Terrain.js';
import { Puppet, COSTUMES } from '../agents/puppet.js';
import { RWY, TWY_Z, STAND_Z, LANE_Z, HOLD_Z, LINKS, STANDS, makeRoutes, stateAt, bankFor } from './map2Flights.js';
import { airlinerModel, jetModel, blinkLights, setPlaneNight, planeLandingLight } from './map2Planes.js';
import { createNightLights, runwayK, lampK, flashK, blink } from './map2NightLights.js';
import { headCone } from './railLights.js';
import { createAtc, windAt } from '../gameplay/atc.js';
import { SPECS } from '../agents/drive.js';

/**
 * THE AIRBASE of the Highlands (Map 2), at the end of the highway. Local coordinates (lx, lz) are relative to the map centre (world x = MAP2.cx + lx, z = MAP2.cz + lz).
 *   runway 09/27 along x at lz 640 (x -750..750, 46 m wide), parallel taxiway Alpha at lz 745 with four links, an apron (lz 756..878) with five numbered stands in a row at lz 822
 *   (1 twin-seater, 2 six-seater, 3 cargo helicopter: all flyable, spawned through ctx.game.fleet.spawnStatic; 4 the private jet and 5 the airliner: scripted, see map2Flights.js),
 *   the terminal (glass front) with its forecourt and car park, the control tower, three hangars, the fuel farm, the fire station, the guard gate and the perimeter fence on the road side.
 * Called once from map2Features.js `addMap2Features` (ctx = the Map 2 build context: ctx.scene is the Map 2 root, ctx.col the colliders, ctx.propMat the vertex-colour material,
 * ctx.glow a Batch of unlit glowing boxes, ctx.updaters a list of (dt, time) callbacks run each frame, ctx.game the live game objects { fleet, player, store, world }).
 * Everything that moves updates only while ctx.scene.visible (the player is in Map 2).
 */
const AX = MAP2.cx, AZ = MAP2.cz, Y = MAP2.baseY, YF = Y + 0.1, YM = Y + 0.17, YG = Y + 0.12;   // flats, markings, wheels
const PI = Math.PI, H = PI / 2, RZ = RWY.z, HALF = RWY.w / 2;
const X = (lx) => AX + lx, Z = (lz) => AZ + lz;
export const AIRBASE = { centre: { x: X(AIR.x), z: Z(AIR.z) }, stands: STANDS, gate: AIR_GATE };

// ---------------------------------------------------------------------------------------------------------------------------------------- the layout (local coordinates, checked by tests/unit/atc.test.js)
/** the car park: two rows of bays (z 951..960.5 and 975..984.5) with the aisle between, inside the base ring road (its inner edge is at z 948.5 and 991.5) */
export const CARPARK = { x0: 72, x1: 330, rowA: 951, rowB: 975, bay: 9.5, aisle: 967.75 };
/** the stops of the people who walk about (local x, z): the pilot, the refueller (round the outside of the fuel farm) and a traveller who crosses the base ring road from the terminal to the car park */
export const PILOT_STOPS = [{ x: 112, z: 884, wait: 25, anim: 'idle' }, { x: 112, z: 866 }, { x: -62, z: 846 }, { x: -66, z: 832, wait: 16, anim: 'hand', face: PI * 0.5 + 0.2 }, { x: -140, z: 836, wait: 9, anim: 'read', face: -PI * 0.5 }, { x: -62, z: 848 }, { x: 112, z: 866 }];
export const FUEL_STOPS = [{ x: 432, z: 940, wait: 12, anim: 'hand', face: PI }, { x: 432, z: 893, wait: 7, anim: 'idle', face: PI * 0.5 }, { x: 352, z: 893, wait: 10, anim: 'hand', face: -PI * 0.5 }, { x: 352, z: 960, wait: 6, anim: 'idle' }, { x: 432, z: 960 }];
export const TRAVELLER_STOPS = [{ x: 150, z: 933, wait: 18, anim: 'idle', face: PI }, { x: 150, z: 953, wait: 7, anim: 'read' }];
export const GUARD_STOPS = [{ x: 0, z: AIR_GATE.z - 4, wait: 14, anim: 'idle', face: PI }, { x: 0, z: AIR_GATE.z - 9, wait: 10, anim: 'hand', face: PI }, { x: 0, z: AIR_GATE.z - 4, wait: 8, anim: 'idle', face: PI * 0.5 }];
/**
 * The footprints of everything that stands on the ground of the base (centre, half sizes, yaw as in the colliders): what the layout test keeps off the highway and the base ring road
 * and apart from each other. The aircraft stands are the wing / rotor footprints of the three flyable aircraft.
 */
export function airbaseFootprints() {
  const f = [], add = (id, cx, cz, hx, hz, ry = 0) => f.push({ id, cx, cz, hx, hz, ry });
  add('terminal', 150, 908, 82, 19); add('terminal-entrance-canopy', 150, 929, 23, 2);
  [-70, -135, -200].forEach((hx, k) => add(`hangar-${k + 1}`, hx, 912, 29, 22));
  add('tower', 262, 900, 7.6, 7.6); add('fire-station', 420, 790, 17.5, 8.5);
  add('fuel-farm', 385, 926, 28, 28); add('pump-house', 418, 917, 4, 2.5); add('fuel-tanker', 424, 941, 1.4, 4.2, 0.1);
  add('car-park', (CARPARK.x0 + CARPARK.x1) / 2, (CARPARK.rowA + CARPARK.rowB + CARPARK.bay) / 2, (CARPARK.x1 - CARPARK.x0) / 2, (CARPARK.rowB + CARPARK.bay - CARPARK.rowA) / 2);
  for (const s of STANDS) { const sp = SPECS[s.kind]; if (sp?.flies) add(`stand-${s.n}`, s.x, s.z, Math.max(sp.wid, sp.len) / 2 + 1, Math.max(sp.wid, sp.len) / 2 + 1); }
  return f;
}

// ---------------------------------------------------------------------------------------------------------------------------------------- helpers
/** a Batch seen through a local frame: origin (ox, oy, oz), turned by ry (a vehicle model in its own coordinates, nose +z) */
function Frame(b, ox, oy, oz, ry = 0) {
  const c = Math.cos(ry), s = Math.sin(ry), tr = (x, y, z) => [ox + c * x + s * z, oy + y, oz - s * x + c * z];
  return {
    box: (x, y, z, w, h, d, col, r = 0, rx = 0, rz = 0) => { const p = tr(x, y, z); b.box(p[0], p[1], p[2], w, h, d, col, ry + r, rx, rz); },
    cyl: (x, y, z, rt, rb, h, col, seg = 8, r = 0, rx = 0, rz = 0) => { const p = tr(x, y, z); b.cyl(p[0], p[1], p[2], rt, rb, h, col, seg, ry + r, rx, rz); },
    cone: (x, y, z, rr, h, col, seg = 8) => { const p = tr(x, y, z); b.cone(p[0], p[1], p[2], rr, h, col, seg, ry); },
    sph: (x, y, z, rr, col, sx = 1, sy = 1, sz = 1) => { const p = tr(x, y, z); b.sph(p[0], p[1], p[2], rr, col, sx, sy, sz, 1); },
  };
}
const SEG = { a: [1, 1, 0, 1], b: [0.5, 1, 0.5, 1], c: [0, 0.5, 0.5, 1], d: [0, 0, 0, 1], e: [0, 0.5, 0, 0.5], f: [0.5, 1, 0, 0.5], g: [0.5, 0.5, 0, 1] };   // seven segments: [u0, u1, w0, w1] as fractions (a, d, g are bars across)
const DIG = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
/** painted numerals (seven-segment, flat on the ground) centred at (cx, cz); F(x0, z0, x1, z1, y, color) draws one rectangle; (fx, fz) is the direction the reader faces ("up" of the letters) */
function numerals(F, str, cx, cz, fx, fz, y, color, hh = 8, ww = 4.2, tt = 0.95, gap = 2) {
  const rx = -fz, rz = fx, total = str.length * ww + (str.length - 1) * gap;
  [...str].forEach((ch, i) => {
    const w0 = -total / 2 + i * (ww + gap), P = (u, w) => [cx + fx * u + rx * (w0 + w), cz + fz * u + rz * (w0 + w)];
    for (const sgm of DIG[+ch]) {
      let u0, u1, w0s, w1s;
      if (sgm === 'a') { u0 = hh - tt; u1 = hh; w0s = 0; w1s = ww; } else if (sgm === 'd') { u0 = 0; u1 = tt; w0s = 0; w1s = ww; } else if (sgm === 'g') { u0 = hh / 2 - tt / 2; u1 = hh / 2 + tt / 2; w0s = 0; w1s = ww; }
      else if (sgm === 'b') { u0 = hh / 2; u1 = hh; w0s = ww - tt; w1s = ww; } else if (sgm === 'c') { u0 = 0; u1 = hh / 2; w0s = ww - tt; w1s = ww; }
      else if (sgm === 'e') { u0 = 0; u1 = hh / 2; w0s = 0; w1s = tt; } else { u0 = hh / 2; u1 = hh; w0s = 0; w1s = tt; }
      const p = P(u0, w0s), q = P(u1, w1s); F(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1]), y, color);
    }
  });
}
/** a text sign (canvas texture on a plane); null where there is no DOM (tests) */
function sign(text, w, h, { bg = '#14324a', fg = '#ffffff', sub = null } = {}) {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = Math.max(32, Math.round((512 * h) / w)); const g = cv.getContext('2d'); if (!g) return null;
  g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height); g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(5, 5, cv.width - 10, cv.height - 10);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold ${Math.round(cv.height * (sub ? 0.4 : 0.52))}px sans-serif`; g.fillText(text, cv.width / 2, cv.height * (sub ? 0.36 : 0.52), cv.width - 24);
  if (sub) { g.font = `${Math.round(cv.height * 0.24)}px sans-serif`; g.fillText(sub, cv.width / 2, cv.height * 0.76, cv.width - 24); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex })); return m;
}
const arch = (b, cx, cz, w, depth, rise, yb, color) => {
  const g = new THREE.CylinderGeometry(1, 1, depth, 18, 1, false, -H, PI), m = new THREE.Matrix4().compose(new THREE.Vector3(cx, yb, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(-H, 0, 0)), new THREE.Vector3(w / 2, 1, rise));
  b.add(g, m, color);
};

// ---------------------------------------------------------------------------------------------------------------------------------------- the paving and its markings
function paving(ctx) {
  const ASPH = 0x34373b, ASPH2 = 0x3b3e43, CONC = 0x8d9094, WH = 0xf2f2ee, YEL = 0xf2c200;
  const F = new Flats({ cellOf: (c) => (c === ASPH || c === ASPH2 ? RCELL.ASPHALT : c === CONC ? RCELL.CONCRETE : RCELL.NONE) });   // (runway / taxiway asphalt and the apron slabs are textured; markings and the other yards stay plain)
  const r = (x0, z0, x1, z1, y, c) => F.rect(X(x0), Z(z0), X(x1), Z(z1), y, c);
  const rw0 = RWY.x0, rw1 = RWY.x1;
  // runway: shoulders, surface, stopways
  r(rw0 - 30, RZ - HALF - 7, rw1 + 30, RZ + HALF + 7, YF, 0x3f4247); r(rw0, RZ - HALF, rw1, RZ + HALF, YF + 0.01, ASPH);
  r(rw0 + 80, RZ - 9, rw0 + 700, RZ + 9, YF + 0.02, 0x2e3135); r(rw1 - 700, RZ - 9, rw1 - 80, RZ + 9, YF + 0.02, 0x2e3135);       // rubber of the touchdown zones
  for (const sg of [-1, 1]) r(rw0, RZ + sg * (HALF - 1.1) - 0.17, rw1, RZ + sg * (HALF - 1.1) + 0.17, YM, WH);                  // edge lines
  for (let x = rw0 + 60; x < rw1 - 60; x += 50) r(x, RZ - 0.45, x + 30, RZ + 0.45, YM, WH);                                       // centre line
  for (const e of [-1, 1]) {                                                                                                      // both ends: piano keys, number, aiming point, touchdown bars
    const xe = e * 750, u = -e, at = (d) => xe + u * d, bar = (d0, d1, w0, w1) => { for (const s of [-1, 1]) r(Math.min(at(d0), at(d1)), Math.min(RZ + s * w0, RZ + s * w1), Math.max(at(d0), at(d1)), Math.max(RZ + s * w0, RZ + s * w1), YM, WH); };
    for (let k = 0; k < 8; k++) bar(6, 38, 2.4 + k * 2.6, 3.8 + k * 2.6);
    numerals(r, e > 0 ? '27' : '09', at(60), RZ, u, 0, YM, WH, 9, 4.6, 1.0, 2.4);
    bar(150, 172, 7.0, 8.6); bar(225, 247, 5.2, 6.8); bar(225, 247, 9.2, 10.8); bar(300, 336, 7.0, 11.0); bar(375, 397, 5.2, 6.8); bar(375, 397, 9.2, 10.8); bar(450, 472, 7.0, 8.6);
  }
  // taxiway Alpha and its links
  r(-640, TWY_Z - 11, 640, TWY_Z + 11, YF, ASPH2);
  for (const lx of LINKS) { r(lx - 12, RZ + HALF, lx + 12, TWY_Z - 11, YF, ASPH2); r(lx - 0.15, RZ + HALF, lx + 0.15, TWY_Z, YM, YEL); }
  r(-610, TWY_Z - 0.15, 610, TWY_Z + 0.15, YM, YEL);
  for (const lx of LINKS) {                                                                                                       // runway holding positions: two solid lines on the taxi side, two dashed on the runway side
    const z0 = RZ + HALF + 9;
    for (const dz of [1.8, 2.7]) r(lx - 12, z0 + dz, lx + 12, z0 + dz + 0.3, YM, YEL);
    for (const dz of [0, 0.9]) for (let x = lx - 12; x < lx + 12; x += 1.6) r(x, z0 + dz, x + 0.8, z0 + dz + 0.3, YM, YEL);
  }
  // the apron: concrete slabs, the stand lines and numbers, the lane
  r(-270, TWY_Z + 11, 330, 878, YF, CONC);
  for (let x = -270; x <= 330; x += 30) r(x - 0.06, TWY_Z + 11, x + 0.06, 878, YM - 0.02, 0x797c80);
  for (let z = TWY_Z + 11; z <= 878; z += 30) r(-270, z - 0.06, 330, z + 0.06, YM - 0.02, 0x797c80);
  for (const s of STANDS) {
    const y = YM;
    r(s.x - 0.15, TWY_Z + 11, s.x + 0.15, s.z - 38, y, YEL); r(s.x - 0.15, s.z - 20, s.x + 0.15, s.z + 4, y, YEL); r(s.x - 4, s.z - 21, s.x + 4, s.z - 20.6, y, YEL);
    numerals(r, String(s.n), s.x, s.z - 37, 0, -1, y, WH, 7, 3.6, 0.8, 1.6);
    r(s.x - 22, s.z + 15, s.x - 21.8, s.z + 25, y, 0xd8d8d0); r(s.x + 21.8, s.z + 15, s.x + 22, s.z + 25, y, 0xd8d8d0);        // the end marks of the stand box
  }
  for (let x = -270; x < 330; x += 20) r(x, LANE_Z - 0.12, x + 12, LANE_Z + 0.12, YM, YEL);                                        // the apron lane
  r(285, TWY_Z + 11, 315, 878, YF + 0.005, CONC);
  // landside: forecourt, hangar lot, freight yard (the ATS excavator is unloaded at (30, 930)), car park
  r(16, 878, 340, 944, YF, 0x7f8287); r(-340, 878, -16, 944, YF, 0x7a7d82);
  r(60, 944, 340, 1000, YF, 0x45484d); r(16, 944, 60, 1000, YF, 0x8d9094);
  r(18, 905, 50, 955, YM - 0.02, 0x9a9da1); for (const z of [905, 955]) r(18, z - 0.2, 50, z + 0.2, YM, YEL); for (const x of [18, 50]) r(x - 0.2, 905, x + 0.2, 955, YM, YEL);
  for (let x = CARPARK.x0; x <= CARPARK.x1 - 4; x += 3.2) { r(x, CARPARK.rowA, x + 0.14, CARPARK.rowA + CARPARK.bay, YM, WH); r(x, CARPARK.rowB, x + 0.14, CARPARK.rowB + CARPARK.bay, YM, WH); }                    // the parking bays
  r(60, CARPARK.aisle - 0.4, CARPARK.x1 + 2, CARPARK.aisle + 0.4, YM, 0x5a5d62);
  r(340, 756, 520, 878, YF, 0x8a8d91); r(390, TWY_Z + 11, 450, 756, YF, 0x8a8d91);                                                // the fire station apron and its link
  r(350, 878, 470, 975, YF, 0x7f8287);                                                                                            // the fuel farm yard
  const m = F.build(getRoadMaterial({ offset: -4 })); if (m) { m.castShadow = false; ctx.scene.add(m); }
}

// ---------------------------------------------------------------------------------------------------------------------------------------- the lights
function lights(ctx, NL) {
  // fixtures are dark lenses by day and come on from EVENING (runwayK); every light also has a glow sprite (one Points draw call per group). Pools (apron, car park): ground light.
  const R = NL.group('runway lights', { base: 0.07, gain: 1.4, k: runwayK, fade: [350, 900] }), T = NL.group('taxiway lights', { base: 0.07, gain: 1.3, k: runwayK, fade: [250, 600] });
  for (let x = RWY.x0; x <= RWY.x1; x += 30) for (const sg of [-1, 1]) R.box(X(x), YM + 0.12, Z(RZ + sg * (HALF + 1.6)), 0.55, 0.3, 0.55, Math.abs(x) > 570 ? 0xffc23a : 0xfff4d8, 4.2);   // edge lights (white; amber on the last 180 m)
  for (let x = RWY.x0 + 15; x <= RWY.x1; x += 30) R.box(X(x), YM + 0.1, Z(RZ), 0.4, 0.2, 0.4, Math.abs(x) > 450 ? (x > 0 ? 0xff5a4a : 0xffd0c0) : 0xfff4d8, 3.2);   // centre line lights (white, then red / pink over the last 300 m)
  for (const e of [-1, 1]) for (let k = -4; k <= 4; k++) R.box(X(e * 754), YM + 0.12, Z(RZ + k * 5.4), 0.6, 0.3, 0.6, e > 0 ? 0xff3b30 : 0x39ff7a, 4.4);   // threshold lights (green on the arrival end, red on the departure end)
  for (const [px, sg] of [[-440, -1], [440, 1]]) for (let i = 0; i < 4; i++) R.box(X(px), YM + 0.5, Z(RZ + sg * (HALF + 14 + i * 6)), 1.4, 0.8, 1.0, i < 2 ? 0xffffff : 0xff2a1a, 6.5);   // PAPI (two white, two red: on the glide path)
  for (const lx of [-250, 300, 560, -560]) R.box(X(lx), YM + 0.25, Z(RZ + HALF + 9.2), 12, 0.2, 0.3, 0xff3b30, 5);                       // stop bars at the holding positions
  for (const s of STANDS) for (let z = TWY_Z + 20; z < s.z - 36; z += 10) R.box(X(s.x), YM + 0.1, Z(z), 0.3, 0.2, 0.3, 0xffe27a, 2.4);   // stand lead-in lights
  for (let x = -600; x <= 600; x += 30) for (const sg of [-1, 1]) T.box(X(x), YM + 0.12, Z(TWY_Z + sg * 11.6), 0.45, 0.28, 0.45, 0x3a7bff, 3.4);   // taxiway edge lights (blue)
  for (const lx of LINKS) for (let z = RZ + HALF + 6; z < TWY_Z - 12; z += 14) for (const sg of [-1, 1]) T.box(X(lx + sg * 12.6), YM + 0.12, Z(z), 0.45, 0.28, 0.45, 0x3a7bff, 3.4);
  for (let x = -270; x <= 330; x += 30) T.box(X(x), YM + 0.12, Z(878.4), 0.45, 0.28, 0.45, 0x3a7bff, 3.0);                                   // the apron's landside edge (blue)
  // the lamp heads on the apron masts and in the car park (their pooled lamps are made in surroundings())
  const F = NL.group('mast lights', { base: 0.1, gain: 1.5, k: lampK, fade: [200, 500] });
  for (let k = 0; k < 6; k++) { const lx = -250 + k * 110; for (const dx of [-1.2, 0, 1.2]) F.box(X(lx) + dx, Y + 21.95, Z(879), 0.95, 0.22, 0.7, 0xfff1c4, dx === 0 ? 9 : 0); NL.lamp({ x: X(lx), y: Y + 21.5, z: Z(878.5), intensity: 700, range: 60, size: 6, prio: 1.3 }); NL.pool(X(lx), YF + 0.12, Z(865), 44, 0xf2d9a8, 30); }   // (a three-lens head under the mast's housing; a soft elliptical pool on the apron)
  for (let k = 0; k < 8; k++) { const lx = 80 + k * 36; F.box(X(lx), Y + 9.0, Z(CARPARK.aisle), 1.2, 0.12, 0.4, 0xfff1c4, 3.2); NL.lamp({ x: X(lx), y: Y + 8.7, z: Z(CARPARK.aisle), intensity: 160, range: 28, size: 3.4 }); NL.pool(X(lx), YF + 0.12, Z(CARPARK.aisle), 17, 0xf2d9a8, 13); }
}

// ---------------------------------------------------------------------------------------------------------------------------------------- vehicles and equipment (local frames, nose +z)
const vehicles = {
  tanker(b, G, x, z, ry) {
    const f = Frame(b, x, Y, z, ry);
    f.box(0, 1.0, -0.3, 2.5, 0.35, 8.2, 0x2b2f33); f.box(0, 2.35, 2.9, 2.5, 2.0, 2.0, 0xc0392b); f.box(0, 2.6, 3.98, 2.0, 0.9, 0.06, 0x1d2730);
    f.cyl(0, 2.45, -1.0, 1.15, 1.15, 5.8, 0xe8e8e2, 14, 0, H); f.cyl(0, 2.45, -1.0, 1.17, 1.17, 0.5, 0xc0392b, 14, 0, H); f.cyl(0, 2.45, 1.6, 1.17, 1.17, 0.5, 0xc0392b, 14, 0, H);
    f.box(0, 3.75, -1.0, 0.7, 0.3, 1.0, 0x777d83);
    for (const sx of [-1, 1]) for (const zz of [3.0, -1.6, -3.2]) f.cyl(sx * 1.15, 0.55, zz, 0.55, 0.55, 0.4, 0x15181b, 10, 0, 0, H);
    G?.box(x, Y + 3.6, z, 0.5, 0.2, 0.5, 0xffa500);
  },
  tender(b, G, x, z, ry) {                                                                                                            // an airport crash tender
    const f = Frame(b, x, Y, z, ry);
    f.box(0, 1.2, -0.6, 2.8, 0.5, 9.0, 0x2b2f33); f.box(0, 2.6, -1.4, 2.9, 2.2, 6.4, 0xc0392b); f.box(0, 2.7, 3.0, 2.9, 2.0, 2.2, 0xc0392b); f.box(0, 2.95, 4.12, 2.4, 0.9, 0.06, 0x1d2730);
    f.box(0, 2.6, -1.4, 2.95, 0.35, 6.4, 0xf2f2ee); f.box(0, 4.2, -1.8, 1.0, 0.5, 2.4, 0xc9ced3); f.cyl(0, 4.9, -1.8, 0.28, 0.28, 1.2, 0xc9ced3, 6, 0, 0, 0); f.box(0, 5.6, -1.2, 0.4, 0.4, 1.8, 0x333);
    for (const sx of [-1, 1]) for (const zz of [3.2, -1.2, -3.6]) f.cyl(sx * 1.3, 0.62, zz, 0.62, 0.62, 0.5, 0x15181b, 10, 0, 0, H);
    f.box(0, 3.88, 3.3, 2.2, 0.16, 0.5, 0x222); G?.box(x, Y + 4.1, z, 2.0, 0.18, 0.4, 0xff3b30);
  },
  car(b, x, z, ry, c) {
    const f = Frame(b, x, Y, z, ry);
    f.box(0, 0.7, 0, 1.8, 0.7, 4.3, c); f.box(0, 1.3, -0.2, 1.6, 0.6, 2.2, 0x25323d); f.box(0, 1.65, -0.2, 1.5, 0.08, 2.0, c);
    for (const sx of [-1, 1]) for (const zz of [1.35, -1.35]) f.cyl(sx * 0.9, 0.33, zz, 0.33, 0.33, 0.24, 0x15181b, 8, 0, 0, H);
  },
  tractor(b, x, z, ry) {                                                                                                              // a baggage tractor, with `n` carts behind it
    const f = Frame(b, x, Y, z, ry);
    f.box(0, 0.9, 0, 1.4, 0.7, 2.6, 0xe0a020); f.box(0, 1.75, -0.2, 1.3, 1.1, 1.3, 0x2b3138); f.box(0, 2.35, -0.2, 1.5, 0.12, 1.5, 0xe0a020);
    for (const sx of [-1, 1]) for (const zz of [0.9, -0.9]) f.cyl(sx * 0.7, 0.35, zz, 0.35, 0.35, 0.25, 0x15181b, 8, 0, 0, H);
  },
  cart(b, x, z, ry) {
    const f = Frame(b, x, Y, z, ry);
    f.box(0, 0.7, 0, 1.9, 0.14, 3.6, 0x6b747c); f.box(0, 1.15, -1.6, 1.9, 0.9, 0.08, 0x6b747c); f.box(0, 1.0, 0.2, 1.2, 0.6, 1.8, 0x3a2f4a); f.box(0.2, 1.4, -0.4, 0.9, 0.5, 1.0, 0x8a5a2a);
    for (const sx of [-1, 1]) for (const zz of [1.3, -1.3]) f.cyl(sx * 0.85, 0.28, zz, 0.28, 0.28, 0.18, 0x15181b, 8, 0, 0, H);
  },
  stairs(b, x, z, ry) {                                                                                                               // passenger boarding stairs (a truck)
    const f = Frame(b, x, Y, z, ry);
    f.box(0, 0.9, 0, 2.3, 0.9, 5.2, 0xdfe3e6); f.box(0, 1.7, 2.1, 2.1, 1.0, 1.4, 0xdfe3e6); f.box(0, 1.85, 2.78, 1.9, 0.5, 0.05, 0x1d2730);
    for (let k = 0; k < 7; k++) f.box(0, 1.5 + k * 0.38, -1.4 + k * 0.45 - 0.0, 1.5, 0.12, 0.5, 0x8a9096);
    f.box(0, 4.35, -3.4, 1.6, 0.14, 1.5, 0x8a9096); for (const sx of [-1, 1]) f.box(sx * 0.8, 3.0, -1.0, 0.06, 0.06, 5.6, 0xffc400, 0, -0.5);
    for (const sx of [-1, 1]) for (const zz of [1.8, -1.8]) f.cyl(sx * 1.1, 0.45, zz, 0.45, 0.45, 0.3, 0x15181b, 8, 0, 0, H);
  },
  gpu(b, x, z, ry) { const f = Frame(b, x, Y, z, ry); f.box(0, 0.8, 0, 1.1, 0.9, 1.7, 0xe0a020); f.box(0, 1.35, -0.5, 0.8, 0.3, 0.5, 0x333); f.cyl(0.4, 0.3, 0.9, 0.22, 0.22, 0.1, 0x15181b, 8, 0, 0, H); f.cyl(-0.4, 0.3, 0.9, 0.22, 0.22, 0.1, 0x15181b, 8, 0, 0, H); },
  tug(b, x, z, ry) { const f = Frame(b, x, Y, z, ry); f.box(0, 0.8, 0, 2.2, 0.8, 4.6, 0x2f6f4a); f.box(0, 1.6, -0.6, 1.9, 0.9, 1.8, 0x1d2730); for (const sx of [-1, 1]) for (const zz of [1.5, -1.5]) f.cyl(sx * 1.0, 0.45, zz, 0.45, 0.45, 0.3, 0x15181b, 8, 0, 0, H); },
};
function cone(b, x, z, s = 1) { b.cyl(x, Y + 0.3 * s, z, 0.05 * s, 0.18 * s, 0.6 * s, 0xff6a1a, 6); b.box(x, Y + 0.02, z, 0.42 * s, 0.04, 0.42 * s, 0x222); b.box(x, Y + 0.3 * s, z, 0.2 * s, 0.07, 0.2 * s, 0xffffff); }

// ---------------------------------------------------------------------------------------------------------------------------------------- the buildings
/** wrap a Batch so that x and z are LOCAL airbase coordinates (y stays absolute) */
const loc = (B) => ({
  box: (x, y, z, ...a) => B.box(X(x), y, Z(z), ...a), cyl: (x, y, z, ...a) => B.cyl(X(x), y, Z(z), ...a), cone: (x, y, z, ...a) => B.cone(X(x), y, Z(z), ...a), sph: (x, y, z, ...a) => B.sph(X(x), y, Z(z), ...a),
});
const locCol = (c) => ({ addBox: (x, z, ...a) => c.addBox(X(x), Z(z), ...a), addCircle: (x, z, ...a) => c.addCircle(X(x), Z(z), ...a) });

function buildings(ctx, B, glassB, signs) {
  const b = loc(B), glass = loc(glassB), G = loc(ctx.glow), col = locCol(ctx.col), bx = (cx, cz, w, d, h, c, yb = 0, ry = 0) => b.box(cx, Y + yb + h / 2, cz, w, h, d, c, ry), WARM = 0xfff1c4;
  const sg = (m, x, y, z, flip = 0) => signs.push([m, X(x), y, Z(z), flip]);
  // ---- the terminal (glass front facing the apron), with a canopy, an interior seen through the glass and a forecourt
  const tx = 150;
  bx(tx, 912, 160, 20, 9, 0xd9d6cc); for (const s of [-1, 1]) bx(tx + s * 79.8, 896, 0.5, 12, 8.6, 0xcfcabd);
  bx(tx, 906, 164, 36, 1.0, 0xc3c8cd, 9); bx(tx, 912, 60, 14, 4, 0xb9bfc5, 10);
  for (let k = 0; k <= 31; k++) bx(72.5 + k * 5, 889.9, 0.3, 0.4, 8.2, 0x2b343b);
  glass.box(tx, Y + 4.2, 890.1, 157, 7.6, 0.1, 0xffffff); bx(tx, 896, 158, 12, 0.3, 0xd8d2c4, 0.0);
  for (let k = 0; k < 8; k++) { bx(90 + k * 10, 897, 5, 1.2, 1.1, 0x5b6770); bx(90 + k * 10, 897, 5.2, 1.3, 0.1, 0xe8e8e0, 1.1); }
  for (let k = 0; k < 6; k++) { bx(88 + k * 24, 900.5, 6, 1.0, 0.5, 0x3a4a5a); bx(88 + k * 24, 901.1, 6, 0.3, 0.6, 0x3a4a5a, 0.5); }
  G.box(tx, Y + 8.5, 895, 150, 0.14, 0.5, 0xfff0c8); G.box(tx, Y + 8.5, 899, 150, 0.14, 0.5, 0xfff0c8);
  b.box(tx, Y + 8.9, 884.2, 166, 0.5, 12, 0xe9e6dc); for (let k = 0; k < 9; k++) b.cyl(72 + k * 20.75, Y + 4.4, 879, 0.28, 0.28, 8.8, 0xc9ced3, 6);      // the canopy over the passenger walkway
  b.box(tx, Y + 8.9, 878.1, 166, 0.52, 0.3, 0xd2551f);
  b.box(tx, Y + 4.6, 926.5, 46, 0.5, 9, 0xe9e6dc); for (const s of [-1, 1]) for (const zz of [923, 930]) b.cyl(tx + s * 21, Y + 2.3, zz, 0.25, 0.25, 4.6, 0xc9ced3, 6);   // the entrance canopy
  for (let k = 0; k < 7; k++) G.box(130 + k * 6.6, Y + 4.3, 926.5, 0.8, 0.12, 0.8, 0xfff0c8);
  col.addBox(tx, 908, 82, 19, 0, Y - 1, Y + 11);
  sg(sign('HIGHLANDS AIRBASE', 30, 3.2, { bg: '#10304a', sub: 'TERMINAL' }), tx, Y + 12.4, 888.6);
  // ---- three hangars (barrel roofs); the middle one has its doors slid open and its lights on
  [[-70, 'HANGAR 1'], [-135, 'HANGAR 2'], [-200, 'HANGAR 3']].forEach(([hx, name], k) => {
    const hz = 912, w = 58, d = 44, wall = 8, open = k === 1, fz = hz - d / 2;
    bx(hx, hz, w, d, wall, 0x9aa3ab); arch(B, X(hx), Z(hz), w, d, 5.5, Y + wall, 0xb8bec4);
    if (open) {
      bx(hx, fz - 0.25, 20, 0.5, 7.6, 0x16191d); for (const s of [-1, 1]) bx(hx + s * 19.5, fz - 0.6, 19, 0.5, 7.6, 0x56606a);
      G.box(hx, Y + 7.6, fz + 1.5, 36, 0.2, 0.5, 0xfff0c8); G.box(hx, Y + 7.6, hz - 8, 36, 0.2, 0.5, 0xfff0c8);
      bx(hx - 5, fz + 6, 3.2, 1.2, 1.0, 0x8a5a2a); bx(hx + 6, fz + 8, 1.6, 1.6, 1.8, 0xc0392b); bx(hx + 8.5, fz + 8, 1.6, 1.6, 1.4, 0x2f6f9f);                    // workbench, tool chests
    } else { bx(hx, fz - 0.2, 46, 0.5, 7.8, 0x4a525a); for (let i = 0; i < 11; i++) bx(hx - 23 + i * 4.6, fz - 0.5, 0.22, 0.2, 7.8, 0x353b41); }
    bx(hx, fz - 0.3, 58.2, 0.4, 0.5, 0xf2c200, 0); G.box(hx - 22, Y + 8.4, fz - 0.9, 0.7, 0.4, 0.5, WARM); G.box(hx + 22, Y + 8.4, fz - 0.9, 0.7, 0.4, 0.5, WARM);
    col.addBox(hx, hz, w / 2, d / 2, 0, Y - 1, Y + 13.8);
    sg(sign(name, 9, 1.5, { bg: '#2d3438', fg: '#ffd23f' }), hx, Y + 9.6, fz - 0.8);
  });
  // ---- the control tower: a base, a white shaft with red bands, a flared glass cab, a radar and an antenna mast
  const ox = 262, oz = 900, cabY = Y + 36.6, rad = (y) => 3.5 - (y - 6.5) * (0.9 / 26);
  bx(ox, oz, 15, 15, 6.5, 0xe0ddd2); bx(ox, oz, 15.6, 15.6, 0.4, 0xb9b5a8, 6.5); bx(ox, oz, 15.2, 15.2, 0.35, 0x3a4a58, 3.0);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { b.box(ox + s * 7.6, Y + 3.1, oz - 5 + i * 3.3, 0.1, 1.4, 1.8, 0x1d2a35); b.box(ox - 5 + i * 3.3, Y + 3.1, oz + s * 7.6, 1.8, 1.4, 0.1, 0x1d2a35); }
  bx(ox, oz - 7.7, 2.2, 0.2, 2.6, 0x2a2f34);
  b.cyl(ox, Y + 19.5, oz, 2.6, 3.5, 26, 0xe9e6dc, 14);
  for (const yy of [11.5, 17.5, 23.5]) b.cyl(ox, Y + yy, oz, rad(yy + 1.5) + 0.06, rad(yy - 1.5) + 0.06, 3.0, 0xd9482b, 14);
  b.cyl(ox, Y + 34.0, oz, 7.2, 2.7, 3.2, 0xcfcbbf, 14); b.cyl(ox, Y + 35.9, oz, 7.4, 7.4, 0.9, 0xbdb9ad, 14);
  const gy = Y + 38.8; glass.cyl(ox, gy, oz, 7.2, 7.2, 4.5, 0xffffff, 16);
  for (let k = 0; k < 16; k++) { const a = (k / 16) * PI * 2; b.box(ox + Math.cos(a) * 7.25, gy, oz + Math.sin(a) * 7.25, 0.25, 4.6, 0.25, 0x2b343b, -a); }
  b.cyl(ox, Y + 41.4, oz, 8.2, 8.2, 0.7, 0xf2f2ee, 16); b.cyl(ox, Y + 41.85, oz, 5.6, 7.4, 0.3, 0xd9482b, 16);
  b.cyl(ox - 1.5, Y + 46.4, oz + 1.5, 0.12, 0.2, 9.5, 0x8d949b, 6);                                                                    // antenna mast
  b.box(ox - 1.5, Y + 48.4, oz + 1.5, 2.4, 0.08, 0.08, 0x8d949b); b.box(ox - 1.5, Y + 46.4, oz + 1.5, 0.08, 0.08, 2.0, 0x8d949b);
  b.cyl(ox + 3.5, Y + 42.7, oz - 2.5, 0.35, 0.35, 1.8, 0x8d949b, 6);                                                                    // the radar pedestal
  for (let k = 0; k < 24; k++) { const a = (k / 24) * PI * 2; b.cyl(ox + Math.cos(a) * 7.9, Y + 42.5, oz + Math.sin(a) * 7.9, 0.04, 0.04, 1.1, 0xc9ced3, 4); }
  // the cab inside: a ring of consoles with screens in front of the controller (on the airfield side), a chair, strip lights
  for (let k = 0; k < 7; k++) { const a = PI * (1.15 + (k / 6) * 0.7), cx = ox + Math.cos(a) * 5.2, cz = oz + Math.sin(a) * 5.2; b.box(cx, cabY + 0.5, cz, 2.6, 1.0, 1.2, 0x39454f, -a - H); b.box(cx, cabY + 1.03, cz, 2.7, 0.07, 1.3, 0x2a323a, -a - H); G.box(cx + Math.cos(a) * 0.2, cabY + 1.4, cz + Math.sin(a) * 0.2, 1.1, 0.5, 0.05, k % 2 ? 0x37d7ff : 0x6dff9a); }
  b.cyl(ox, cabY - 0.05, oz, 6.9, 6.9, 0.14, 0x5b6770, 16); G.box(ox, cabY + 3.8, oz, 8, 0.1, 0.2, 0xdff4ff); G.box(ox, cabY + 3.8, oz, 0.2, 0.1, 8, 0xdff4ff);
  b.cyl(ox, cabY + 0.25, oz - 2.6, 0.33, 0.33, 0.5, 0x2a2f34, 8);                                                                       // the controller's chair
  for (const [dx, dz] of [[0, -8.3], [0, 8.3], [-8.3, 0], [8.3, 0]]) G.box(ox + dx, Y + 41.65, oz + dz, 0.4, 0.3, 0.4, 0xff3b30);
  for (const yy of [14, 26]) for (const [dx, dz] of [[3.6, 0], [-3.6, 0], [0, 3.6], [0, -3.6]]) G.box(ox + dx, Y + yy, oz + dz, 0.3, 0.3, 0.3, 0xff3b30);
  col.addBox(ox, oz, 7.6, 7.6, 0, Y - 1, Y + 7); col.addCircle(ox, oz, 3.8, Y - 1, Y + 36);
  sg(sign('TOWER', 5, 1.2, { bg: '#1b2430' }), ox, Y + 5.1, oz - 7.8);
  // ---- the fire station and its two crash tenders
  const fx = 420, fz = 790;
  bx(fx, fz, 34, 16, 7.5, 0xb9392b); bx(fx, fz, 35, 17, 0.5, 0xe9e6dc, 7.5);
  for (const dx of [-8, 8]) { bx(fx + dx, fz - 8.2, 10, 0.4, 5.4, 0xe9e6dc); for (let i = 0; i < 5; i++) bx(fx + dx, fz - 8.45, 9.6, 0.15, 0.25, 0x8d949b, 0.9 + i * 1.0); }
  bx(fx + 14, fz + 4, 5, 5, 10, 0xb9392b); bx(fx + 14, fz + 4, 5.4, 5.4, 0.4, 0xe9e6dc, 10); G.box(fx - 8, Y + 6.9, fz - 8.5, 0.5, 0.3, 0.3, 0xff3b30); G.box(fx + 8, Y + 6.9, fz - 8.5, 0.5, 0.3, 0.3, 0xff3b30);
  col.addBox(fx, fz, 17.5, 8.5, 0, Y - 1, Y + 8);
  vehicles.tender(B, ctx.glow, X(fx - 8), Z(fz - 17), PI); vehicles.tender(B, ctx.glow, X(fx + 10), Z(fz - 23), PI + 0.15);
  col.addBox(fx - 8, fz - 17, 1.6, 4.6, PI, Y - 1, Y + 6); col.addBox(fx + 10, fz - 23, 1.6, 4.6, PI + 0.15, Y - 1, Y + 6);
  sg(sign('FIRE & RESCUE', 10, 1.6, { bg: '#7a1f17' }), fx, Y + 9.0, fz - 8.7);
  // ---- the fuel farm: four tanks in a bund, a pump house and a tanker at the loading bay
  const ffx = 372, ffz = 925;
  for (const [dx, dz] of [[0, 0], [26, 0], [0, 26], [26, 26]]) {
    const cx = ffx + dx, cz = ffz + dz - 12; b.cyl(cx, Y + 5, cz, 8, 8, 10, 0xe8e8e0, 16); b.cyl(cx, Y + 9.0, cz, 8.1, 8.1, 1.4, 0xc0392b, 16); b.cyl(cx, Y + 10.6, cz, 3, 8, 1.4, 0xbdc3c7, 16);
    b.box(cx + 8.2, Y + 5.2, cz, 0.4, 9.6, 0.5, 0x6d747a); col.addCircle(cx, cz, 8, Y - 1, Y + 11); G.box(cx, Y + 11.6, cz, 0.5, 0.3, 0.5, 0xff3b30);
  }
  for (const [cx, cz, w, d] of [[ffx + 13, ffz - 26.5, 56, 0.7], [ffx + 13, ffz + 28.5, 56, 0.7], [ffx - 14.5, ffz + 1, 0.7, 56], [ffx + 40.5, ffz + 1, 0.7, 56]]) bx(cx, cz, w, d, 1.0, 0xa9a69c);   // the bund wall
  col.addBox(ffx + 13, ffz + 1, 28, 28, 0, Y - 1, Y + 1);
  bx(ffx + 46, ffz - 8, 8, 5, 3.4, 0xd8d4c8); G.box(ffx + 46, Y + 3.7, ffz - 8, 6, 0.15, 0.3, 0xffa500); col.addBox(ffx + 46, ffz - 8, 4, 2.5, 0, Y - 1, Y + 3.5);
  vehicles.tanker(B, ctx.glow, X(ffx + 52), Z(ffz + 16), 0.1); col.addBox(ffx + 52, ffz + 16, 1.4, 4.2, 0.1, Y - 1, Y + 3.6);
  sg(sign('JET A1 · AVGAS', 12, 1.8, { bg: '#7a1f17' }), ffx + 13, Y + 3.2, ffz - 27.2);
}

// ---------------------------------------------------------------------------------------------------------------------------------------- the gate, the fence, the apron equipment, the cars
function surroundings(ctx, b, signs) {
  const col = ctx.col, G = ctx.glow, gz = AIR_GATE.z, bx = (cx, cz, w, d, h, c, yb = 0) => b.box(cx, Y + yb + h / 2, cz, w, h, d, c);
  // the perimeter fence on the road side: posts every 6 m, wire panels, a barbed top; the road gap is the gate
  const fz = gz + 0.0, post = (x, z) => height2(X(x), Z(z));
  for (const side of [-1, 1]) {
    for (let x = 22; x <= 760; x += 6) {
      const sx = side * x, y0 = Math.max(Y - 0.5, post(sx, fz)), y1 = Math.max(Y - 0.5, post(sx + side * 6, fz)), ym = (y0 + y1) / 2;
      b.cyl(X(sx), y0 + 1.2, Z(fz), 0.06, 0.06, 2.6, 0x6f767d, 5);
      b.box(X(sx + side * 3), ym + 1.1, Z(fz), 6, 1.9, 0.04, 0x9aa0a6); b.box(X(sx + side * 3), ym + 2.2, Z(fz), 6, 0.1, 0.1, 0x555b61);
    }
    for (let z = gz; z > gz - 36; z -= 6) { const y0 = Math.max(Y - 0.5, post(side * 760, z)); b.cyl(X(side * 760), y0 + 1.2, Z(z), 0.06, 0.06, 2.6, 0x6f767d, 5); b.box(X(side * 760), y0 + 1.1, Z(z - 3), 0.04, 1.9, 6, 0x9aa0a6); }
  }
  for (const side of [-1, 1]) col.addBox(X(side * 391), Z(fz), 369, 0.3, 0, Y - 1, Y + 3);
  // the gate: two carriageways of the highway pass under a canopy; a guard hut stands on the central island; each carriageway has a barrier arm
  const gx = AIR_GATE.x, cy = Y + 5.9;
  b.box(X(gx), cy, Z(gz), 35, 0.5, 9.4, 0xe9e6dc); b.box(X(gx), cy - 0.3, Z(gz) - 4.8, 35.2, 0.7, 0.2, 0xd2551f); b.box(X(gx), cy - 0.3, Z(gz) + 4.8, 35.2, 0.7, 0.2, 0xd2551f);
  for (const sx of [-1, 1]) { b.box(X(gx + sx * 17.2), Y + 3, Z(gz), 0.9, 6, 1.4, 0xd8d4c8); col.addBox(X(gx + sx * 17.2), Z(gz), 0.5, 0.7, 0, Y - 1, Y + 6); }
  bx(X(gx), Z(gz), 3.0, 3.0, 2.7, 0xdcd8cc, 0); bx(X(gx), Z(gz), 3.5, 3.5, 0.3, 0x4a5058, 2.7);
  for (const dz of [-1, 1]) { b.box(X(gx), Y + 1.5, Z(gz) + dz * 1.52, 2.4, 1.0, 0.06, 0x1d2a35); G.box(X(gx), Y + 1.8, Z(gz) + dz * 1.55, 2.2, 0.4, 0.04, 0xcfeaff); }
  for (const dz of [-1.5, 1.5]) b.box(X(gx), Y + 4.3, Z(gz) + dz, 0.3, 3.2, 0.3, 0xc9ced3);
  col.addBox(X(gx), Z(gz), 1.6, 1.6, 0, Y - 1, Y + 6);
  for (const sx of [-1, 1]) b.box(X(gx + sx * 2.5), Y + 0.5, Z(gz) + 3.2, 0.5, 1.0, 0.5, 0x444a50);
  for (const sx of [-1, 1]) for (const dz of [-4.2, 4.2]) G.box(X(gx + sx * 8), cy - 0.45, Z(gz) + dz, 1.4, 0.12, 0.3, 0xfff0c8);
  G.box(X(gx - 8), cy - 0.45, Z(gz) - 4.4, 0.5, 0.4, 0.2, 0x39ff7a); G.box(X(gx + 8), cy - 0.45, Z(gz) - 4.4, 0.5, 0.4, 0.2, 0xff3b30);
  signs.push([sign('HIGHLANDS AIRBASE', 14, 2.0, { bg: '#10304a', sub: 'SECURITY CHECK · SLOW' }), X(gx), cy + 0.3, Z(gz) + 4.95, 1], [sign('HIGHLANDS AIRBASE', 14, 2.0, { bg: '#10304a', sub: 'HAVE A SAFE FLIGHT' }), X(gx), cy + 0.3, Z(gz) - 4.95, 0]);
  for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) cone(b, X(gx + sx * (16.4 - k * 0.0)), Z(gz) + 6 + k * 2.2, 1);
  // the apron: equipment parked beside the stands (nothing stands where an aircraft's wings are)
  const eq = (fn, lx, lz, ry = 0) => fn(b, X(lx), Z(lz), ry);
  eq(vehicles.stairs, 124, 808, H + 0.2); eq(vehicles.tractor, 166, 826, PI); eq(vehicles.cart, 166, 830.5, PI); eq(vehicles.cart, 166, 835.5, PI); eq(vehicles.cart, 166, 840.5, PI); eq(vehicles.gpu, 150, 806, H);
  eq(vehicles.gpu, 40, 808, -H); eq(vehicles.tug, 52, 836, 0.2); eq(vehicles.stairs, 11, 806, -H - 0.2);
  eq(vehicles.tug, -105, 838, 0.3); eq(vehicles.gpu, -62, 806, H); eq(vehicles.tractor, -176, 836, 0.4); eq(vehicles.cart, -176, 840.5, 0.4);
  for (const [lx, lz] of [[-235, 780], [-180, 786], [-120, 784], [-5, 786], [60, 784], [90, 786], [190, 786], [250, 780]]) cone(b, X(lx), Z(lz));
  for (const s of STANDS) for (const sx of [-1, 1]) { b.box(X(s.x + sx * 2.6), Y + 0.12, Z(s.z - 13), 0.25, 0.24, 0.55, 0xf2c200); }                  // wheel chocks
  for (let k = 0; k < 4; k++) b.cyl(X(-262 + k * 1.6), Y + 0.45, Z(868), 0.4, 0.4, 0.9, k % 2 ? 0xd35400 : 0x2f6f9f, 8);
  // the car park and the forecourt: parked cars and a few lamp posts
  const COL = [0xb03a2e, 0x2e5f8a, 0xe8e8e2, 0x2a2a2e, 0x8a8f94, 0x6a8a3a, 0xd9a21b];
  let ci = 0; for (let k = 0; k < 22; k++) { if ((k * 7 + 3) % 5 === 0) continue; const lx = 76 + k * 11.2 + (k % 3) * 0.2; vehicles.car(b, X(lx), Z(k % 2 ? CARPARK.rowA + 5 : CARPARK.rowB + 5), k % 2 ? PI : 0, COL[ci++ % COL.length]); }
  vehicles.car(b, X(120), Z(931.5), -H, COL[1]); vehicles.car(b, X(205), Z(931.5), H, COL[4]); vehicles.car(b, X(246), Z(925), H + 0.1, 0xf2f2ee);
  for (let k = 0; k < 8; k++) { const lx = 80 + k * 36; b.cyl(X(lx), Y + 4.5, Z(CARPARK.aisle), 0.1, 0.12, 9, 0x6f767d, 6); b.box(X(lx), Y + 9.1, Z(CARPARK.aisle), 1.4, 0.15, 0.5, 0x6f767d); }
  for (let k = 0; k < 6; k++) { const lx = -250 + k * 110, lz = 880; b.cyl(X(lx), Y + 11, Z(lz), 0.2, 0.3, 22, 0x6f767d, 6); b.box(X(lx), Y + 22.4, Z(lz), 3.4, 0.5, 1.0, 0x555b61) }   // apron floodlight masts (their lit heads and pooled lamps: lights())
  b.box(X(200), Y + 1.1, Z(949.8), 14, 0.14, 0.6, 0x8a5a2a); b.box(X(60), Y + 1.1, Z(958), 3.5, 2.4, 1.6, 0x4a6d86); G.box(X(60), Y + 1.4, Z(957.1), 3.2, 0.9, 0.04, 0xcfeaff);          // a bench and a bus shelter
  signs.push([sign('ATS FREIGHT YARD', 9, 1.4, { bg: '#26303a', fg: '#ffd23f' }), X(31), Y + 1.6, Z(899), 1]);
  b.cyl(X(31), Y + 0.8, Z(899.2), 0.07, 0.07, 1.6, 0x6f767d, 5);
}

// ---------------------------------------------------------------------------------------------------------------------------------------- the night look of the buildings, the gate, the tower beacon
/** lit windows (ctx.shop: dark glass by day, warm light at night), pooled lamps, the gate's flashing lights, the tower's rotating beacon and the windsock lights. Layout untouched: only additions. */
function nightExtras(ctx, NL, active, clock) {
  const S = ctx.shop, W = (x, y, z, w, h, d, c = 0xffe2a8) => S?.box(X(x), y, Z(z), w, h, d, c), WARM = [0xffe2a8, 0xfff0c8, 0xffd48a, 0xdff0ff];
  const lamp = (x, y, z, o = {}) => NL.lamp({ x: X(x), y, z: Z(z), color: 0xffe2a8, intensity: 70, range: 22, onAt: 0.08, size: 3.0, prio: 1.6, ...o });
  // terminal: the forecourt face is a row of windows; lamps behind the glass front and under both canopies
  for (let k = 0; k < 14; k++) W(150 - 71.5 + k * 11, Y + 4.6, 922.1, 6.4, 2.6, 0.1, WARM[k % 4]);
  for (let k = 0; k < 3; k++) lamp(90 + k * 60, Y + 5, 896, { intensity: 90, range: 26, size: 4 });
  lamp(150, Y + 4.2, 927, { intensity: 80, range: 20 }); lamp(120, Y + 4.2, 927, { intensity: 60, range: 18 }); lamp(180, Y + 4.2, 927, { intensity: 60, range: 18 });
  // hangars: windows by the door, the open one is bright inside
  [-70, -135, -200].forEach((hx, k) => { const fz = 912 - 22; if (k !== 1) { for (const s of [-1, 1]) W(hx + s * 26.4, Y + 5.2, fz - 0.55, 2.2, 1.4, 0.1); lamp(hx, Y + 8.5, fz - 3.5, { intensity: 50, range: 16, size: 2.4, prio: 2 }); } else { lamp(hx, Y + 6.5, fz + 4, { intensity: 140, range: 30, size: 5, prio: 1.3 }); lamp(hx, Y + 6.5, fz - 4, { intensity: 90, range: 22, size: 3, prio: 1.5 }); } });
  // control tower: lit windows round the base, the cab glows (ceiling light + a pooled lamp), obstruction lights blink (flash group)
  const ox = 262, oz = 900, cabY = Y + 36.6;
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { W(ox + s * 7.68, Y + 3.1, oz - 5 + i * 3.3, 0.06, 1.2, 1.5); W(ox - 5 + i * 3.3, Y + 3.1, oz + s * 7.68, 1.5, 1.2, 0.06); }
  S?.cyl(X(ox), cabY + 3.7, Z(oz), 5.4, 5.4, 0.1, 0xffe9b8, 14);
  lamp(ox, cabY + 3.2, oz, { intensity: 55, range: 14, size: 5, prio: 1.1, onAt: 0.05 });
  // fire station, pump house, guard hut
  for (const dx of [-8, 8]) W(420 + dx, Y + 6.5, 790 - 8.15, 5, 1.0, 0.1); W(420 + 14, Y + 7.2, 790 + 4 - 2.75, 3.4, 1.4, 0.1); lamp(420, Y + 6, 782, { intensity: 60, range: 18, size: 3, prio: 1.8 });
  W(372 + 46, Y + 2.0, 925 - 8 + 2.55, 2.4, 1.0, 0.1); lamp(372 + 46, Y + 3.6, 925 - 5, { intensity: 40, range: 14, size: 2.4, prio: 2 });
  const gx = AIR_GATE.x, gz = AIR_GATE.z; lamp(gx, Y + 5.4, gz, { intensity: 150, range: 30, size: 4, prio: 1.2 }); for (const sx of [-1, 1]) lamp(gx + sx * 8, Y + 5.4, gz, { intensity: 90, range: 20, size: 3 });
  // wind sock lights (a small spot on each sock) and a lit sign light at the fire station
  for (const lx of [-300, 300]) NL.lamp({ x: X(lx), y: Y + 8.2, z: Z(RZ - HALF - 30), color: 0xfff1c4, intensity: 40, range: 16, size: 2.6, prio: 2 });
  // flashing red lights: the gate barrier housings, the tower and the fire-station hose tower (all blink together with a phase)
  const FL = NL.group('flashing lights', { base: 0.06, gain: 1.6, k: (n, t) => flashK(n, t), fade: [250, 700] }), FL2 = NL.group('flashing lights b', { base: 0.06, gain: 1.6, k: (n, t) => flashK(n, t, 0.5), fade: [250, 700] });
  for (const sx of [-1, 1]) FL.box(X(gx + sx * 2.5), Y + 1.12, Z(gz) + 3.2, 0.3, 0.2, 0.3, 0xff2a1a, 2.2);
  for (const sx of [-1, 1]) FL2.box(X(gx + sx * 2.5), Y + 1.12, Z(gz) - 3.2, 0.3, 0.2, 0.3, 0xff2a1a, 2.2);
  for (const [dx, dz] of [[0, -8.3], [0, 8.3], [-8.3, 0], [8.3, 0]]) FL.box(X(ox + dx), Y + 41.65, Z(oz + dz), 0.4, 0.3, 0.4, 0xff3b30, 2.6);
  FL2.box(X(420 + 14), Y + 10.5, Z(790 + 4), 0.4, 0.3, 0.4, 0xff3b30, 2.6);
  // the beacon's own glow: a big halo sprite that alternates white / green with the lenses (visible from the air and from the apron; far fade)
  const BW = NL.group('beacon white', { base: 0.05, gain: 1.6, k: (n, t) => runwayK(n) * blink(t, 2.4, 0.5), fade: [900, 2600] }), BG = NL.group('beacon green', { base: 0.05, gain: 1.6, k: (n, t) => runwayK(n) * blink(t, 2.4, 0.5, 1.2), fade: [900, 2600] });
  BW.box(X(ox), Y + 43.4, Z(oz) + 0.6, 0.5, 0.5, 0.5, 0xffffff, 22); BG.box(X(ox), Y + 43.4, Z(oz) - 0.6, 0.5, 0.5, 0.5, 0x39ff7a, 22);
  // the rotating beacon on the roof of the cab: a green and a white sweep (the airport "rotating beacon"), one additive cone each, turning once in 2.4 s
  const cone = headCone(70, 7, 10), matW = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, color: 0x000000 }), matG = matW.clone();
  const beam = new THREE.Group(); beam.position.set(X(ox), Y + 42.6, Z(oz)); beam.name = 'tower beacon'; beam.visible = false;
  const white = new THREE.Mesh(cone, matW), green = new THREE.Mesh(cone, matG);
  const gcol = cone.clone(); { const c = gcol.attributes.color; for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * 0.3, c.getY(i), c.getZ(i) * 0.55); } green.geometry = gcol; green.rotation.y = Math.PI;
  for (const m of [white, green]) { m.frustumCulled = false; m.renderOrder = 4; beam.add(m); }
  const lensW = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })), lensG = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), new THREE.MeshBasicMaterial({ color: 0x39ff7a, fog: false }));
  lensW.position.set(0, 0, 0.5); lensG.position.set(0, 0, -0.5); beam.add(lensW, lensG); ctx.scene.add(beam);
  ctx.updaters.push((dt, time) => {
    if (!active()) return; const night = ctx.lamps?.night ?? 0, k = runwayK(night); beam.visible = k > 0.01; if (!beam.visible) return;
    const a = (clock.t / 2.4) * Math.PI * 2; beam.rotation.y = a;
    matW.color.setScalar(0.3 * k); matG.color.setScalar(0.3 * k);                                                      // (both sweeps sit on the turning head; the two lenses flash alternately)
    lensW.visible = (clock.t % 2.4) < 1.2; lensG.visible = !lensW.visible;
  });
}

// ---------------------------------------------------------------------------------------------------------------------------------------- people
function addPeople(ctx, flightsApi, active) {
  const mat = ctx.propMat, root = ctx.scene, ups = ctx.updaters;
  COSTUMES.atcController ??= { shirt: 0xf2f4f6, pants: 0x1b2430, jacket: 0x25344a, badge: true, glasses: true, boots: 0x15181c, hair: 0x3a2a1c };
  COSTUMES.apronCrew ??= { shirt: 0xff7a1a, pants: 0x2a3a52, vest: 0xd8e04a, hat: { kind: 'hard', color: 0xffffff }, boots: 0x222222, hair: 0x2a1d14 };
  COSTUMES.airPilot ??= { shirt: 0xf2f4f6, pants: 0x14181f, jacket: 0x14181f, tie: 0x14181f, badge: true, hat: { kind: 'cap', color: 0x14181f }, boots: 0x111111, bag: 0x1d1d22, hair: 0x2a1d14, hold: { kind: 'suitcase', color: 0x1d1d22 } };
  COSTUMES.gateGuard ??= { shirt: 0xffffff, pants: 0x14141a, jacket: 0x1f242c, badge: true, belt: true, boots: 0x0f0f0f, hat: { kind: 'cap', color: 0x1f242c }, hair: 0x2a1d14, hold: { kind: 'radio', color: 0x1a1a1a } };
  COSTUMES.refueller ??= { shirt: 0xc42a1a, pants: 0x2d3440, vest: 0xd8e04a, hat: { kind: 'cap', color: 0xc42a1a }, boots: 0x222222, hair: 0x3a2a1c, hold: { kind: 'hose', color: 0x1a1a1a } };
  const make = (type, seed, x, y, z, h, female = false) => { const p = new Puppet(type, mat, seed, { female }); root.add(p.root); p.place(x, y, z, h); return p; };
  // the controller sits in the tower cab, typing, now and then a coffee
  const cabY = Y + 36.6, ctl = make('atcController', 2, X(262), cabY, Z(896.8), PI), cs = { t: 0, anim: 'type' };
  ctl.animate(0.5, 'type', 0, true);
  ups.push((dt) => { if (!active()) return; cs.t += dt; const m = cs.t % 40; ctl.animate(dt, m > 33 ? 'coffee' : m > 30 ? 'idle' : 'type', 0, true); });
  // walkers: a list of stops { x, z, wait, anim, face } visited in a loop
  const walker = (p, speed, stops, y = YG) => { const w = { p, speed, stops, i: 0, x: stops[0].x, z: stops[0].z, h: p.root.rotation.y, wait: stops[0].wait ?? 0 }; return w; };
  const stepWalker = (w, dt) => {
    const s = w.stops[w.i];
    if (w.wait > 0) { w.wait -= dt; w.p.animate(dt, s.anim ?? 'idle', 0); if (s.face != null) w.h += wrapAngle(s.face - w.h) * Math.min(1, dt * 4); w.p.place(X(w.x), YG, Z(w.z), w.h); return; }
    const n = w.stops[(w.i + 1) % w.stops.length], dx = n.x - w.x, dz = n.z - w.z, d = Math.hypot(dx, dz), st = w.speed * dt;
    if (d <= st) { w.i = (w.i + 1) % w.stops.length; w.x = n.x; w.z = n.z; w.wait = n.wait ?? 0; }
    else { w.x += (dx / d) * st; w.z += (dz / d) * st; w.h += wrapAngle(Math.atan2(dx, dz) - w.h) * Math.min(1, dt * 6); }
    w.p.animate(dt, 'walk', w.speed); w.p.place(X(w.x), YG, Z(w.z), w.h);
  };
  // the pilot: terminal -> the cargo helicopter (checks it over) -> the six-seater -> back
  const pilot = walker(make('airPilot', 1, X(112), YG, Z(884), PI), 1.5, PILOT_STOPS);
  ups.push((dt) => { if (active()) stepWalker(pilot, dt); });
  // the apron marshaller with a lit wand: waits at the apron's centre, goes to the stand of an arriving or departing flight
  const crewP = make('apronCrew', 4, X(95), YG, Z(775), PI), wand = (() => { const bb = new Batch(); bb.box(0, 0, 0, 0.05, 0.05, 0.55, 0xff5a1a); bb.box(0, 0, 0.3, 0.07, 0.07, 0.08, 0xfff0c8); const m = bb.build(mat); m.position.set(0.02, -0.58, 0.22); m.castShadow = false; crewP.armR.add(m); return m; })();
  const crew = { x: 95, z: 775, h: PI, mode: 'idle' };
  ups.push((dt) => {
    if (!active()) return;
    let tx = 95, tz = 775, anim = 'idle', want = null;
    for (const f of flightsApi.snaps) if (f.ph === 'taxi-in' || f.ph === 'pushback') { want = f; }
    if (want) { tx = want.stand.x; tz = STAND_Z - 30; anim = want.ph === 'taxi-in' ? 'wave' : 'hand'; }
    const dx = tx - crew.x, dz = tz - crew.z, d = Math.hypot(dx, dz);
    if (d > 0.6) { const st = Math.min(d, 2.0 * dt); crew.x += (dx / d) * st; crew.z += (dz / d) * st; crew.h += wrapAngle(Math.atan2(dx, dz) - crew.h) * Math.min(1, dt * 6); crewP.animate(dt, 'walk', 2.0); }
    else { crew.h += wrapAngle((want ? 0 : PI) - crew.h) * Math.min(1, dt * 4); crewP.animate(dt, anim, 0); }
    crewP.place(X(crew.x), YG, Z(crew.z), crew.h);
  });
  // the gate guard patrols the island and raises a hand to a vehicle that comes up to the gate
  const guard = walker(make('gateGuard', 3, X(0), YG, Z(AIR_GATE.z - 4), PI), 0.9, GUARD_STOPS);
  ups.push((dt) => { if (active()) stepWalker(guard, dt); });
  // the refueller works round the fuel farm
  const fuel = walker(make('refueller', 0, X(432), YG, Z(940), PI), 1.3, FUEL_STOPS);
  ups.push((dt) => { if (active()) stepWalker(fuel, dt); });
  // a traveller walks from the terminal entrance across the base ring road to the car park and back (the Map 2 road vehicles stop for him: see map2Walkers)
  const traveller = walker(make('airPilot', 6, X(150), YG, Z(933), PI, true), 1.4, TRAVELLER_STOPS);
  ups.push((dt) => { if (active()) stepWalker(traveller, dt); });
  // what the Map 2 road vehicles stop for (trafficMap2.step adds fleet.map2Walkers() to fleet.walkers() while it drives them): { brain: { x, z, visible }, puppet: { root }, y } in world coordinates
  const fl = ctx.game?.fleet, people = [pilot, guard, fuel, traveller].map((w) => ({ w, brain: { x: X(w.x), z: Z(w.z), visible: true }, puppet: w.p, y: YG }));
  if (fl) fl.map2Walkers = () => { if (!active()) return []; for (const q of people) { q.brain.x = X(q.w.x); q.brain.z = Z(q.w.z); } return people; };
  ctx.airbasePeople = people;
}
const wrapAngle = (a) => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };

// ---------------------------------------------------------------------------------------------------------------------------------------- things that move
function operate(ctx, flightsApi, active, clock) {
  const ups = ctx.updaters, add = (m) => { ctx.scene.add(m); return m; }, mk = (fn) => { const b = new Batch(); fn(b); const m = b.build(ctx.propMat); m.castShadow = true; return m; };
  // the two scripted aircraft
  const routes = makeRoutes(), models = [airlinerModel(ctx.propMat), jetModel(ctx.propMat)], states = routes.map(() => ({})), pose = routes.map(() => ({ pitch: 0, roll: 0 }));
  routes.forEach((r, i) => { add(models[i]); flightsApi.snaps.push({ spoken: r.spoken, kind: r.kind, standN: r.standN, stand: r.stand, ph: 'stand', segT: 0, segDur: 1, x: r.stand.x, z: r.stand.z, y: 0 }); });
  const apply = (dt, first) => {
    setPlaneNight(ctx.lamps?.night ?? 0);
    for (let i = 0; i < routes.length; i++) {
      const s = stateAt(routes[i], clock.t, states[i]), m = models[i], p = pose[i], sn = flightsApi.snaps[i];
      sn.ph = s.ph; sn.segT = s.segT; sn.segDur = s.segDur; sn.x = s.x; sn.z = s.z; sn.y = s.y;
      const air = s.y > 0.5, slope = Math.atan(s.dy ?? 0) * 0.95, rot = (s.ph === 'takeoff' && s.v > 60) ? 0.1 : (s.ph === 'final' && s.y < 9) ? 0.06 : 0;
      const tp = air ? Math.max(slope, rot) : rot, tr = air ? bankFor(s.v, s.k) : 0, kk = first ? 1 : Math.min(1, dt * 2.2);
      p.pitch += (tp - p.pitch) * kk; p.roll += (tr - p.roll) * kk;
      m.position.set(X(s.x), YG + s.y, Z(s.z)); m.rotation.set(-p.pitch, s.h, p.roll);
      m.userData.gear.visible = s.y < 12; blinkLights(m, clock.t + i * 0.37);
      planeLandingLight(m, (s.y < 12 || s.ph === 'final') && s.ph !== 'stand' && s.ph !== 'hold' && s.ph !== 'ready');       // (the landing light beam: on the ground (moving) and on final)
    }
  };
  apply(0, true);
  ups.push((dt) => { if (!active()) return; clock.t += dt; apply(dt, false); });
  // the fuel truck shuttles between the fuel farm and the apron's east side
  const truck = add(mk((b) => vehicles.tanker(b, null, 0, 0, 0))), lamp = add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffa500 })));
  truck.position.set(X(440), 0, Z(935)); lamp.position.set(X(440), Y + 3.65, Z(935)); lamp.visible = false;
  const way = [[440, 935, 6], [440, 886, 0], [345, 886, 0], [345, 780, 12], [345, 886, 0], [440, 886, 0]], T = { i: 0, x: 440, z: 935, h: PI, wait: 5 };
  ups.push((dt, time) => {
    if (!active()) return;
    const w = way[(T.i + 1) % way.length];
    if (T.wait > 0) T.wait -= dt;
    else { const dx = w[0] - T.x, dz = w[1] - T.z, d = Math.hypot(dx, dz), st = 6 * dt; if (d <= st) { T.x = w[0]; T.z = w[1]; T.i = (T.i + 1) % way.length; T.wait = w[2]; } else { T.x += (dx / d) * st; T.z += (dz / d) * st; T.h += wrapAngle(Math.atan2(dx, dz) - T.h) * Math.min(1, dt * 3); } }
    truck.position.set(X(T.x), 0, Z(T.z)); truck.rotation.y = T.h; lamp.position.set(X(T.x), Y + 3.65, Z(T.z)); lamp.visible = Math.sin(clock.t * 7) > 0;
  });
  // the tower: a turning radar dish and a flashing red beacon
  const ox = X(262), oz = Z(900), radar = add(mk((b) => { b.box(0, 0, 0, 0.3, 2.2, 5.2, 0x9aa1a8); b.box(0.35, 1.0, 0, 0.3, 0.3, 5, 0x9aa1a8); b.box(0.25, 0, 0, 0.5, 0.4, 0.4, 0x6f767d); }));
  radar.position.set(ox + 3.5, Y + 44.5, oz - 2.5);
  const beacon = add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a1a }))); beacon.position.set(ox - 1.5, Y + 51.4, oz + 1.5);
  const strobe = add(new THREE.Mesh(new THREE.SphereGeometry(0.35, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffffff }))); strobe.position.set(ox, Y + 43.4, oz + 8);
  ups.push((dt) => { if (!active()) return; radar.rotation.y += dt * 2.2; beacon.visible = Math.sin(clock.t * 4) > -0.2; strobe.visible = clock.t % 1.7 < 0.08; });
  // two windsocks that swing with the wind (the same wind as the radio)
  const socks = [-300, 300].map((lx) => {
    const pole = mk((b) => b.cyl(0, 5, 0, 0.12, 0.16, 10, 0xdddddd, 6)); pole.position.set(X(lx), Y, Z(RZ - HALF - 30)); add(pole);
    const g = new THREE.Group(); g.position.set(X(lx), Y + 9.6, Z(RZ - HALF - 30)); add(g);
    const sock = mk((b) => { for (let k = 0; k < 4; k++) b.cyl(0.8 + k * 1.6, 0, 0, 0.62 - k * 0.1, 0.7 - k * 0.1, 1.6, k % 2 ? 0xf2f2ee : 0xff6a1a, 8, 0, 0, -H); }); sock.castShadow = false; g.add(sock); return g;
  });
  ups.push((dt) => {
    if (!active()) return; const w = windAt(clock.t), droop = Math.max(0, 1 - w.kt / 9) * 0.8;
    for (let i = 0; i < socks.length; i++) { const g = socks[i]; g.rotation.y = -((w.dir - 270) * PI) / 180 + 0.12 * Math.sin(clock.t * 0.9 + i) ; g.rotation.z = -droop + Math.sin(clock.t * 2.3 + i * 2) * 0.05; }
  });
  // the gate's barrier arms rise for anything that comes up to them
  const gx = X(AIR_GATE.x), gz = Z(AIR_GATE.z), arms = [-1, 1].map((sx) => {
    const g = new THREE.Group(); g.position.set(gx + sx * 2.5, Y + 1.0, gz + 3.2); g.rotation.y = sx > 0 ? 0 : PI; add(g);
    const m = mk((b) => { for (let k = 0; k < 7; k++) b.box(0.9 + k * 1.8, 0, 0, 1.8, 0.14, 0.12, k % 2 ? 0xf2f2ee : 0xd9301f); }); m.castShadow = false; g.add(m); return g;
  });
  const near = { t: 0, v: false };
  ups.push((dt) => {
    if (!active()) return; near.t -= dt;
    if (near.t <= 0) {
      near.t = 0.3; let n = false; const gm = ctx.game, pl = gm?.player, c = pl?.car ?? pl?.pos;
      if (c && Math.hypot(c.x - gx, c.z - gz) < 38) n = true;
      if (!n && gm?.fleet?.vehicles) for (const v of gm.fleet.vehicles) if (v.mesh?.visible !== false && Math.abs(v.x - gx) < 30 && Math.abs(v.z - gz) < 38) { n = true; break; }
      near.v = n;
    }
    for (const g of arms) g.rotation.z += ((near.v ? 1.35 : 0) - g.rotation.z) * Math.min(1, dt * 2.5);
  });
}

/**
 * the three flyable aircraft are parked by the fleet (spawnStatic comes from the aircraft module; tried again until it exists).
 * Taking one out of its stand brings a fresh one of the same kind to that stand 10 s later; a used aircraft that has been left (nobody in it)
 * and is more than 200 m from the player vanishes.
 */
function parkFlyables(ctx, active) {
  const stands = STANDS.filter((s) => s.kind === 'plane2' || s.kind === 'plane6' || s.kind === 'cargoheli').map((s) => ({ s, v: null, used: [], t: -1 }));
  const fleet = () => { const fl = ctx.game?.fleet; return typeof fl?.spawnStatic === 'function' ? fl : null; };
  const solid = new Map();                                                                                                          // vehicle -> { hs: collider handles, x, z, h } while its collider is in the world
  const park = (st) => { const fl = fleet(); if (!fl) return; st.v = fl.spawnStatic(st.s.kind, X(st.s.x), Z(st.s.z), st.s.h); st.t = -1; if (st.v) hook(st.v); };
  const unsolid = (v) => { const c = solid.get(v); if (!c) return; for (const h of c.hs) ctx.col.remove?.(h); solid.delete(v); };
  const drop = (fl, v) => { unsolid(v); v.mesh?.parent?.remove(v.mesh); const i = fl.vehicles.indexOf(v); if (i >= 0) fl.vehicles.splice(i, 1); };
  /** the aircraft is a solid thing only while it stands on the ground, stopped (not boarded, not flying): the collider is taken out when it is boarded and put back where it was left */
  const hook = (v) => { v.onBoard = unsolid; };
  const settled = (v) => v.mode === 'parked' && !v.air && Math.abs(v.speed ?? 0) < 0.3 && Number.isFinite(v.x) && Number.isFinite(v.z);
  const inside = (c, v, m = 1.2) => { const q = c.game?.player?.pos; if (!q) return false; const dx = q.x - v.x, dz = q.z - v.z, fx = Math.sin(v.h), fz = Math.cos(v.h), a = dx * fx + dz * fz, w = dx * fz - dz * fx, sp = v.spec ?? SPECS[v.kind]; return Math.abs(a) < sp.len / 2 + m && Math.abs(w) < sp.wid / 2 + m; };
  const sync = (v) => {
    if (!v || !v.spec && !SPECS[v.kind] || !ctx.col?.addBox) return;
    const c = solid.get(v), ok = settled(v);
    if (c && (!ok || Math.hypot(v.x - c.x, v.z - c.z) > 0.3 || Math.abs(v.h - c.h) > 0.02)) { unsolid(v); if (!ok) return; }
    else if (c || !ok) return;
    if (inside(ctx, v)) return;                                                                                                       // (never close it round the player: wait until he has stepped away)
    const sp = v.spec ?? SPECS[v.kind], rot = -v.h, y0 = (v.y ?? Y) - 0.2, y1 = (v.y ?? Y) + (v.kind === 'cargoheli' ? 4.2 : 3.0), hs = [];
    const fx = Math.sin(v.h), fz = Math.cos(v.h);
    if (v.kind === 'cargoheli') hs.push(ctx.col.addBox(v.x, v.z, sp.wid * 0.3, sp.len / 2, rot, y0, y1));                              // the long body
    else { hs.push(ctx.col.addBox(v.x, v.z, 0.9, sp.len / 2, rot, y0, y1)); hs.push(ctx.col.addBox(v.x + fx * 0.6, v.z + fz * 0.6, sp.wid / 2, 1.3, rot, y0, y1)); }   // fuselage and wing
    solid.set(v, { hs, x: v.x, z: v.z, h: v.h });
  };
  let timer = 0;
  for (const st of stands) park(st);                                                                                                  // (at once when the fleet exists already)
  ctx.parkedAircraft = { stands, solid };
  ctx.updaters.push((dt) => {
    const fl = fleet(); if (!fl) return;
    for (const st of stands) {
      if (!st.v && st.t < 0) park(st);                                                                                              // (first parking, tried again until the fleet exists)
      else if (st.v && (st.v.mode === 'driven' || st.v.air || Math.hypot(st.v.x - X(st.s.x), st.v.z - Z(st.s.z)) > 12)) { st.used.push(st.v); st.v = null; st.t = 10; }   // taken out: a new one in 10 s
      else if (!st.v && st.t >= 0 && (st.t -= dt) <= 0) park(st);
      sync(st.v); for (const u of st.used) sync(u);
    }
    timer -= dt; if (timer > 0) return; timer = 1;
    const pl = ctx.game?.player, c = pl?.car ?? pl?.pos; if (!c) return;
    for (const st of stands) for (let i = st.used.length - 1; i >= 0; i--) {
      const u = st.used[i];
      if (u.mode === 'driven') continue;
      if (Math.hypot(u.x - c.x, u.z - c.z) > 200) { drop(fl, u); st.used.splice(i, 1); }
    }
  });
}

/** build the airbase and set it working */
export function addAirbase(ctx) {
  const b = new Batch(), glass = new Batch(), signs = [], clock = { t: 0 }, flightsApi = { snaps: [] }, active = () => ctx.scene.visible;
  const NL = createNightLights(ctx, { name: 'airbase lights' });
  paving(ctx); lights(ctx, NL); buildings(ctx, b, glass, signs); surroundings(ctx, b, signs);
  const statics = b.buildChunked(ctx.propMat, { cell: 120 }); if (statics) ctx.scene.add(statics);
  const gm = glass.build(new THREE.MeshStandardMaterial({ color: 0x8fc3d4, transparent: true, opacity: 0.32, roughness: 0.12, metalness: 0.5, depthWrite: false }), { castShadow: false, receiveShadow: false }); if (gm) { gm.renderOrder = 2; ctx.scene.add(gm); }
  for (const [m, x, y, z, flip] of signs) if (m) { m.position.set(x, y, z); m.rotation.y = flip ? 0 : PI; ctx.scene.add(m); }
  operate(ctx, flightsApi, active, clock); nightExtras(ctx, NL, active, clock); NL.finish(); ctx.airbaseLights = NL; addPeople(ctx, flightsApi, active); parkFlyables(ctx, active);
  if (typeof window !== 'undefined') {                                                                                           // the radio: only in a browser
    const atc = createAtc({ centre: AIRBASE.centre, active, game: ctx.game, flights: () => flightsApi.snaps, time: () => clock.t, groundY: Y }); let was = true;
    ctx.updaters.push((dt) => { const on = active(); if (!on) { if (was) atc.cancel(); was = false; return; } was = true; atc.update(dt); });
    ctx.atc = atc;
  }
  ctx.airbase = { flights: flightsApi.snaps, clock, stands: STANDS };
}
