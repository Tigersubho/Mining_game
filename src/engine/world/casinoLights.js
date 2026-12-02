// ---------------------------------------------------------------------------------------------------------------------------------
//  CASINO LIGHTING + NEON. Emissive geometry only (one merged mesh + one shared MeshBasicMaterial per GROUP: scaling that material's colour
//  is the whole day/night cost) plus <= 11 real lamps through the shared lamp pool (8 interior, 3 exterior).
//  Everything is authored in LOCAL casino coordinates (see casinoLayout.js) and placed with at(); y is absolute (FLOOR[level] + height).
// ---------------------------------------------------------------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { at, worldH, FLOOR, BUILDING, PODIUM, CANOPY, FOUNTAIN, RAMP, PORTAL, STAIRS, CASINO_LOOK as L } from './casinoLayout.js';

const MAG = L.neonMagenta, CY = L.neonCyan, GOLD = L.gold, WARM = L.warm;
// day = share of full emissive strength by day (neon / exit signs stay readable, ceiling panels are plain fixtures)
const GROUPS = { ceiling: 0.45, club: 0.3, neon: 0.5, carpark: 0.55, exit: 0.85, exterior: 0.35 };

/** 3x5 pixel font for the lobby logo (rows top to bottom) */
const FONT = {
  G: ['111', '100', '101', '101', '111'], O: ['111', '101', '101', '101', '111'], L: ['100', '100', '100', '100', '111'], D: ['110', '101', '101', '101', '110'],
  E: ['111', '100', '110', '100', '111'], N: ['101', '111', '111', '111', '101'], R: ['110', '101', '110', '101', '101'], I: ['111', '010', '010', '010', '111'], V: ['101', '101', '101', '101', '010'],
};

export function buildCasinoLights(ctx) {
  const scene = ctx.scene, lamps = ctx.glow?.lamps ?? ctx.lamps ?? null;
  const unit = new THREE.BoxGeometry(1, 1, 1), tmp = new THREE.Object3D(), c = new THREE.Color();
  const bufs = Object.fromEntries(Object.keys(GROUPS).map((g) => [g, []]));
  const items = [], lampList = [];

  /** an emissive box at local (lx, lz), absolute y: size w (local x) h d (local z); h = heading, rz = tilt in the wall plane */
  const box = (g, lx, y, lz, w, h, d, color, { hd = 0, rz = 0, rx = 0, level = 'ground' } = {}) => {
    const p = at(lx, lz); tmp.position.set(p.x, y, p.z); tmp.rotation.set(0, worldH(hd), 0); if (rz) tmp.rotateZ(rz); if (rx) tmp.rotateX(rx); tmp.scale.set(w, h, d); tmp.updateMatrix();
    const geo = unit.clone().applyMatrix4(tmp.matrix); geo.deleteAttribute('uv'); geo.deleteAttribute('normal');
    c.set(color); const n = geo.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); bufs[g].push(geo); items.push({ g, x: lx, y, z: lz, level: y >= FLOOR.first ? 'first' : y >= FLOOR.ground ? 'ground' : 'park' });
  };
  const lamp = (level, lx, h, lz, color, intensity, range, o = {}) => {
    const p = at(lx, lz), y = FLOOR[level] + h; lampList.push({ x: lx, z: lz, y, level });
    lamps?.add({ x: p.x, y, z: p.z, color, intensity, range, size: 0, onAt: -1, prio: 1.2, ...o });
  };

  // ---- 1. ceiling grids ----------------------------------------------------------------------------------------------------------
  const gy = FLOOR.ground + 6.9, fy = FLOOR.first + 6.3;
  for (let i = 0; i < 9; i++) for (let k = 0; k < 5; k++) {                       // gaming floor: warm panels between the column lines, a gold one in every 3rd
    const x = -56 + 14 * i, z = -51 + 12 * k;
    box('ceiling', x, gy, z, 3.2, 0.1, 1.6, (i + k) % 3 === 0 ? GOLD : WARM);
  }
  for (const x of [-12, 0, 12]) for (const z of [12, 18, 24]) box('ceiling', x, gy, z, 3, 0.1, 1.6, WARM);               // lobby
  for (const x of [-12, 0, 12]) box('ceiling', x, gy + 0.2, 18, 0.5, 0.5, 0.5, GOLD, { rz: Math.PI / 4 });               // lobby chandelier
  for (const x of [-60, -46, -32]) for (const z of [13, 23]) box('ceiling', x, gy, z, 3, 0.1, 1.6, WARM);                // cashier
  for (const x of [30, 40, 50, 60]) for (const z of [13, 23]) box('ceiling', x, gy, z, 2.6, 0.1, 1.6, GOLD);            // restaurant
  for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) box('club', -60 + 20 * i, fy, -52 + 14 * k + (i % 2) * 4, 5, 0.1, 0.5, [MAG, CY, MAG][(i + k) % 3]);   // nightclub: coloured bars
  for (let i = 0; i < 5; i++) box('club', -14, fy, -48 + 5 * i, 24, 0.08, 0.3, i % 2 ? CY : MAG);                          // over the dance floor
  for (const x of [32, 44, 56, 66]) for (const z of [-54, -42, -30]) box('club', x, fy, z, 2.4, 0.1, 2.4, 0xff8a2a);       // high-limit: deep amber squares
  for (const x of [30, 44, 58]) for (const z of [-12, 6, 20]) box('club', x, fy, z, 3, 0.1, 1.4, 0xff6aa0);                // lounge

  // ---- 2. neon art ---------------------------------------------------------------------------------------------------------------
  { // 'GOLDEN RIVER' logo on the lobby's front wall (inside); the viewer looks along +z so letters run along -x
    const s = 0.5, word = 'GOLDEN RIVER', cw = 4 * s, x0 = (word.length * cw) / 2 - cw / 2 - s / 2, y0 = FLOOR.ground + 6.35;   // all of it stays above the door frames (3.9 m)
    [...word].forEach((ch, i) => FONT[ch]?.forEach((row, r) => [...row].forEach((on, q) => on === '1' && box('neon', x0 - i * cw - q * s, y0 - r * s, 27.6, s * 0.8, s * 0.8, 0.12, i < 6 ? GOLD : MAG))));
    box('neon', 0, y0 - 2.35, 27.6, word.length * cw, 0.1, 0.12, CY); box('neon', 0, y0 + 0.38, 27.6, word.length * cw, 0.12, 0.12, CY);
  }
  const suits = {                                                                   // symmetric about the wall's vertical axis, u along the wall
    diamond: (p) => p(0, 0, 1.1, 1.1, Math.PI / 4),
    heart: (p) => { p(0, -0.1, 0.9, 0.9, Math.PI / 4); p(-0.35, 0.35, 0.6, 0.6); p(0.35, 0.35, 0.6, 0.6); },
    spade: (p) => { p(0, 0.15, 0.9, 0.9, Math.PI / 4); p(-0.35, -0.2, 0.6, 0.6); p(0.35, -0.2, 0.6, 0.6); p(0, -0.65, 0.2, 0.6); },
    club: (p) => { p(0, 0.4, 0.6, 0.6); p(-0.4, -0.1, 0.6, 0.6); p(0.4, -0.1, 0.6, 0.6); p(0, -0.6, 0.2, 0.7); },
  };
  const suitCol = { diamond: CY, heart: MAG, spade: CY, club: MAG }, order = Object.keys(suits);
  for (const side of [-1, 1]) [-52, -34, -16, 2].forEach((z, i) => {                 // along both long walls of the gaming floor, facing inward
    const k = order[(i + (side > 0 ? 2 : 0)) % 4], wx = side * 69.6, y = FLOOR.ground + 4.4;
    suits[k]((u, v, w, h, rz = 0) => box('neon', wx, y + v * 1.6, z + u * 1.6, 0.1, h * 1.6, w * 1.6, suitCol[k], { rx: rz }));
  });
  { // club entrance (west face of the club-lounge wall x = 20): a neon star and palm
    const x = 19.5, y = FLOOR.first + 4.6, z = -8;
    for (const rx of [0, Math.PI / 4]) box('neon', x, y, z, 0.1, 1.8, 1.8, GOLD, { level: 'first', rx });
    box('neon', x, y, z, 0.12, 0.12, 2.6, GOLD, { level: 'first' }); box('neon', x, y, z, 0.12, 2.6, 0.12, GOLD, { level: 'first' });
    box('neon', x, y - 0.4, z - 4, 0.12, 2.6, 0.2, CY, { level: 'first' });                                             // palm trunk
    for (const [dz, dy, len] of [[-1.3, 1.1, 2.4], [1.3, 1.1, 2.4], [-0.8, 1.5, 1.8], [0.8, 1.5, 1.8]]) box('neon', x, y + dy - 0.4, z - 4 + dz, 0.12, 0.2, len, MAG, { level: 'first' });   // fronds
  }

  // ---- 3. real lamps (8 interior) -------------------------------------------------------------------------------------------------
  lamp('ground', 0, 5.6, 18, 0xffe0b0, 90, 22);                // lobby
  lamp('ground', 14, 6.2, -30, 0xffd9a0, 110, 30);             // gaming floor centre
  lamp('ground', 56, 5.0, -26, 0xff9a4a, 80, 18);              // bar
  lamp('first', -14, 5.2, -38, MAG, 100, 26);                  // club dance floor
  lamp('first', 45, 5.2, -42, 0xffb050, 80, 20);               // high-limit room
  lamp('ground', -46, 5.5, 18, 0xfff0d0, 70, 16);              // cashier
  lamp('ground', 46, 5.5, 18, 0xffcf90, 80, 18);               // restaurant
  lamp('park', PORTAL.x, 2.6, 60, 0xe8f0ff, 70, 16);           // car park entrance

  // ---- 4. car park ---------------------------------------------------------------------------------------------------------------
  const py = FLOOR.park + 2.85;
  for (const z of [-54, -26]) for (let x = -66; x <= 40; x += 9) box('carpark', x, py, z, 4, 0.08, 0.25, 0xf4fbff, { level: 'park' });
  for (let z = -64; z <= 70; z += 9) box('carpark', 46, py, z, 0.25, 0.08, 4, 0xf4fbff, { level: 'park' });
  for (const z of [-8, 12, 36, 58]) for (let x = -66; x <= 74; x += 14) box('carpark', x, py, z, 4, 0.08, 0.25, 0xf4fbff, { level: 'park' });
  const exits = [[PORTAL.x - 12, 69.5, 0], [RAMP.x + 10, 2, 0]];                    // ramp-side exit by the portal, stair-P
  const sp = STAIRS.find((s) => s.id === 'stair-P'); exits[1] = [sp.x, sp.zb - 2.6, 0];
  for (const [x, z] of exits) { box('exit', x, FLOOR.park + 2.55, z, 1.2, 0.35, 0.1, 0x3dff7a, { level: 'park' }); box('exit', x, FLOOR.park + 2.3, z, 1.3, 0.05, 0.12, 0x1a8a4a, { level: 'park' }); }
  box('exit', RAMP.x, FLOOR.park + 2.7, PODIUM.z1 - 0.5, 2.4, 0.35, 0.1, 0x3dff7a, { level: 'park' });                   // ramp / way out

  // ---- 5. exterior ---------------------------------------------------------------------------------------------------------------
  const gf = FLOOR.ground;
  for (let x = -63; x <= 63; x += 14) { box('exterior', x, gf + 0.12, BUILDING.z1 + 1.2, 0.5, 0.2, 0.5, WARM); box('exterior', x, gf + 4.5, BUILDING.z1 + 0.15, 0.3, 8.5, 0.05, 0xffe2b0); }   // facade pillar uplights + their wash
  const cy = gf + CANOPY.h - 0.55, [[ax, az], , , [bx, bz]] = CANOPY.columns;
  for (const [x0, z0, x1, z1] of [[ax, az, ax, bz], [bx, az, bx, bz], [ax, az, bx, az], [ax, bz, bx, bz]]) {
    const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 2);
    for (let i = 1; i < n; i++) { const t = i / n; box('exterior', x0 + (x1 - x0) * t, cy - 0.5 * Math.sin(Math.PI * t), z0 + (z1 - z0) * t, 0.22, 0.22, 0.22, 0xffd070); }   // sagging bulbs
  }
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; box('exterior', FOUNTAIN.x + Math.cos(a) * (FOUNTAIN.r - 0.3), gf + 0.62, FOUNTAIN.z + Math.sin(a) * (FOUNTAIN.r - 0.3), 0.5, 0.2, 0.5, CY); }   // just above the water
  for (let x = PODIUM.x0 + 4; x <= PODIUM.x1 - 4; x += 8) if (!(x > 36 && x < 56) && !(x > RAMP.x - 9 && x < RAMP.x + 9)) box('exterior', x, gf + 0.45, PODIUM.z1 - 1.6, 0.3, 0.9, 0.3, 0xffe2a0);   // bollards
  lamp('ground', CANOPY.x, CANOPY.h - 0.4, CANOPY.z, 0xffd9a0, 110, 24, { onAt: 0.05 });                   // canopy
  lamp('ground', FOUNTAIN.x, 1.0, FOUNTAIN.z, 0x4fd8ff, 70, 14, { onAt: 0.05 });                           // fountain
  lamp('ground', -30, 3.0, 56, 0xffe2b0, 70, 20, { onAt: 0.05 });                                           // forecourt

  // ---- build ---------------------------------------------------------------------------------------------------------------------
  const mats = {}, meshes = [];
  let tris = 0;
  for (const g of Object.keys(GROUPS)) {
    if (!bufs[g].length) continue;
    const geo = mergeGeometries(bufs[g]); bufs[g].forEach((b) => b.dispose());
    mats[g] = new THREE.MeshBasicMaterial({ vertexColors: true }); mats[g].color.setScalar(GROUPS[g]);
    const m = new THREE.Mesh(geo, mats[g]); m.name = `casinoLights-${g}`; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; scene.add(m); meshes.push(m);
    tris += geo.attributes.position.count / 2;                                      // 24 verts (indexed or not) = 12 tris
  }
  unit.dispose();

  const self = {
    meshes, items, lamps: lampList, lampsUsed: lampList.length, tris, level: 0,
    /** dt seconds; night boolean or 0..1. Eases the shared emissive level (0 day .. 1 night) */
    update(dt, night) {
      const t = typeof night === 'number' ? night : night ? 1 : 0;
      self.level += (t - self.level) * Math.min(1, 3 * Math.max(0, dt));
      for (const g in mats) mats[g].color.setScalar(GROUPS[g] + (1.25 - GROUPS[g]) * self.level);
    },
    intensity: (g) => mats[g]?.color.r ?? 0,
  };
  return self;
}
