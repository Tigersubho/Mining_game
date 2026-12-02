import * as THREE from 'three';
import { signMesh } from './textures.js';
import { TABLE_TIERS } from '../gameplay/casino/limits.js';
import { CASINO, CASINO_LOOK as K, FLOOR, STAGE, DANCE_FLOOR, BOOTHS, LOUNGE, HIGHLIMIT, SEAT, at, world } from './casinoLayout.js';

const ROT = CASINO.h;
const TILE = 2, CEIL = 6.4;

/**
 * The NIGHTCLUB fixtures (first floor; anchors: casinoLayout.js STAGE / DANCE_FLOOR / BOOTHS / LOUNGE): stage + poles, DJ booth, animated tile
 * dance floor, disco ball, speakers, booth sofas and lounge seating. Returns anchors in WORLD coordinates and `update(dt)`.
 */
export function buildCasinoClub(ctx) {
  const { col, scene } = ctx, B = ctx.b.casino, G = ctx.glow;
  const Y = FLOOR.first, SY = Y + STAGE.h;
  const box = (m, lx, lz, w, d, y0, y1, color, solid = false, rl = 0) => {
    const p = at(lx, lz);
    m.box(p.x, (y0 + y1) / 2, p.z, w, y1 - y0, d, color, ROT + rl);
    if (solid) col.addBox(p.x, p.z, w / 2, d / 2, -(ROT + rl), y0, y1);
  };
  const cyl = (m, lx, lz, r, y0, y1, color, seg = 10, solid = false) => { const p = at(lx, lz); m.cyl(p.x, (y0 + y1) / 2, p.z, r, r, y1 - y0, color, seg); if (solid) col.addCircle(p.x, p.z, r, y0, y1); };
  const anchor = (a, y, id = a.id) => { const p = world(a); return { id, x: p.x, y, z: p.z, h: p.h }; };

  // ---- stage: black platform, glowing edge on the audience side and the ends, brass poles
  const st = STAGE;
  box(B, st.x, st.z, st.w, st.d, Y, SY, 0x0a0a0e, true);
  box(G, st.x, st.z + st.d / 2 + 0.02, st.w, 0.04, Y + 0.7, Y + 0.8, K.neonMagenta);
  for (const sx of [-1, 1]) box(G, st.x + sx * (st.w / 2 + 0.02), st.z, 0.04, st.d, Y + 0.7, Y + 0.8, K.neonCyan);
  for (const d of st.dancerSpots) if (d.pole) cyl(B, d.x, d.z - 0.5, 0.04, SY, Y + CEIL, 0xd8b04a, 8, true);
  const dancerSpots = st.dancerSpots.map((d) => anchor(d, SY));

  // ---- DJ booth: desk, two decks, glowing mixer + logo panel
  const dj = st.djBooth;
  box(B, dj.x, dj.z, dj.w, dj.d, Y, Y + 1.05, 0x15151c, true);
  for (const dx of [-1.4, 1.4]) { cyl(B, dj.x + dx, dj.z + 0.2, 0.4, Y + 1.05, Y + 1.12, 0x222226, 12); cyl(G, dj.x + dx, dj.z + 0.2, 0.32, Y + 1.12, Y + 1.13, K.neonCyan, 12); }
  box(B, dj.x, dj.z + 0.2, 0.9, 0.7, Y + 1.05, Y + 1.15, 0x2a2a30);
  for (let i = 0; i < 4; i++) box(G, dj.x - 0.3 + i * 0.2, dj.z + 0.2, 0.08, 0.5, Y + 1.15, Y + 1.17, [K.neonMagenta, K.neonCyan, 0xffd23f, 0x66ff99][i]);
  const logo = signMesh([{ text: 'DJ', size: 150, color: '#2fe6ff' }], 1.8, 0.8, { w: 512, h: 224, bg: '#14060c', fg: '#2fe6ff', border: '#ff2fb0' });
  const lp = at(dj.x, dj.z + dj.d / 2 + 0.05); logo.position.set(lp.x, Y + 0.55, lp.z); logo.rotation.y = ROT; scene.add(logo);
  const djSpot = anchor(dj.spot, Y, 'dj');

  // ---- speaker stacks beside the stage
  for (const sx of [st.x - st.w / 2 - 2.2, st.x + st.w / 2 + 2.2]) {
    box(B, sx, st.z + 1, 1.1, 1.0, Y, Y + 1.2, 0x0c0c10, true); box(B, sx, st.z + 1, 0.9, 0.9, Y + 1.2, Y + 2.3, 0x0c0c10, true);
    for (const y of [0.6, 1.75]) cyl(G, sx, st.z + 1.52, 0.28, Y + y - 0.01, Y + y + 0.01, 0x30303a, 10);
    box(B, sx, st.z + 1.52, 0.3, 0.02, Y + 0.3, Y + 0.34, 0x888890);
  }

  // ---- dance floor: one InstancedMesh of coloured tiles, colours cycled by update()
  const df = DANCE_FLOOR, nx = Math.floor(df.w / TILE), nz = Math.floor(df.d / TILE), N = nx * nz;
  const tiles = new THREE.InstancedMesh(new THREE.PlaneGeometry(TILE - 0.1, TILE - 0.1), new THREE.MeshBasicMaterial(), N);
  const mm = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, ROT, 0, 'YXZ'));
  for (let i = 0; i < N; i++) {
    const p = at(df.x - df.w / 2 + TILE / 2 + (i % nx) * TILE, df.z - df.d / 2 + TILE / 2 + Math.floor(i / nx) * TILE);
    tiles.setMatrixAt(i, mm.compose(new THREE.Vector3(p.x, Y + 0.06, p.z), q, new THREE.Vector3(1, 1, 1)));
  }
  tiles.frustumCulled = false; tiles.setColorAt(0, new THREE.Color()); scene.add(tiles);
  const c = new THREE.Color();
  let t = 0, acc = 1;
  const paint = () => { for (let i = 0; i < N; i++) tiles.setColorAt(i, c.setHSL((((i % nx) * 0.05 + Math.floor(i / nx) * 0.07 + t * 0.15) % 1 + 1) % 1, 1, 0.5)); tiles.instanceColor.needsUpdate = true; };
  paint();

  // ---- disco ball over the floor
  const bg = new THREE.IcosahedronGeometry(0.9, 1).toNonIndexed(), cc = new Float32Array(bg.attributes.position.count * 3), fc = new THREE.Color();
  for (let f = 0; f < cc.length / 9; f++) { fc.set(f % 7 === 0 ? K.neonMagenta : f % 11 === 0 ? K.neonCyan : f % 2 ? 0xd8dce4 : 0x9aa0aa); for (let v = 0; v < 3; v++) fc.toArray(cc, f * 9 + v * 3); }
  bg.setAttribute('color', new THREE.BufferAttribute(cc, 3));
  const bp = at(df.x, df.z), ball = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ vertexColors: true }));
  ball.position.set(bp.x, Y + CEIL - 1.4, bp.z); scene.add(ball);
  box(B, df.x, df.z, 0.05, 0.05, Y + CEIL - 0.5, Y + CEIL, 0x444444);

  // ---- booths: curved sofa (back + 2 angled wings + seat) along the west wall, a table, rope posts in front
  const boothSeats = [], boothDancerSpots = [];
  for (const b of BOOTHS) {
    const L = b.d, red = 0x6a0f1c;
    box(B, b.x + 0.1, b.z, 0.4, L - 0.8, Y, Y + 1.3, red, true);
    box(B, b.x + 0.42, b.z, 0.24, L - 0.8, Y + SEAT.top, Y + 1.2, red);                              // back cushion (no collider: the sitter's capsule stays clear)
    for (const s of [-1, 1]) box(B, b.x + 0.45, b.z + s * (L / 2 + 0.15), 0.5, 0.8, Y, Y + 1.1, red, true, s * 0.6);
    box(B, b.x + 0.7, b.z, 0.9, L - 0.8, Y, Y + SEAT.top, 0x8a1426);
    cyl(B, b.x + 2.2, b.z, 0.4, Y, Y + 0.55, 0x1a1a20, 10, true); cyl(G, b.x + 2.2, b.z, 0.35, Y + 0.55, Y + 0.56, K.warm, 10);
    for (const s of [-1, 1]) { cyl(B, b.x + 4.4, b.z + s * 1.6, 0.05, Y, Y + 0.9, K.gold, 6); cyl(B, b.x + 4.4, b.z + s * 1.6, 0.1, Y + 0.85, Y + 0.9, K.gold, 6); }
    box(B, b.x + 4.4, b.z, 0.04, 2.9, Y + 0.7, Y + 0.76, 0xa51d2d);
    box(G, b.x - 0.2, b.z, 0.04, L - 0.5, Y + 2.4, Y + 2.45, K.neonMagenta);
    b.seats.forEach((s, j) => boothSeats.push({ ...anchor(s, Y, `${b.id}-s${j}`), boothId: b.id }));
    boothDancerSpots.push(anchor(b.dancer, Y, `${b.id}-dancer`));
  }

  // ---- lounge: a sofa behind each seat anchor (faces +z), low table in front
  for (const a of LOUNGE.seats) {
    box(B, a.x, a.z - 0.62, 2.4, 0.5, Y, Y + 1.0, 0x3a2a4a, true); box(B, a.x, a.z - 0.29, 2.4, 0.16, Y + SEAT.top, Y + 0.95, 0x3a2a4a);
    box(B, a.x, a.z, 2.4, 0.8, Y, Y + SEAT.top, 0x5a3f78);                                         // (no collider: you can walk up to the cushion from any open side)
    box(B, a.x - 1.3, a.z - 0.1, 0.3, 1.1, Y, Y + 0.7, 0x3a2a4a); box(B, a.x + 1.3, a.z - 0.1, 0.3, 1.1, Y, Y + 0.7, 0x3a2a4a);
    box(B, a.x, a.z + 1.6, 1.1, 0.7, Y + 0.35, Y + 0.42, 0x15151c, true); cyl(B, a.x, a.z + 1.6, 0.05, Y, Y + 0.35, K.gold, 6);
  }
  const loungeSeats = LOUNGE.seats.map((a) => anchor(a, Y));

  // ---- high-limit room entrance: red ropes either side of the way in, the sign over the door, the limits plaque beside it
  for (const [a, b] of HIGHLIMIT.ropePosts) {
    for (const q of [a, b]) { cyl(B, q.x, q.z, 0.05, Y, Y + 1.0, K.gold, 6, true); cyl(B, q.x, q.z, 0.18, Y, Y + 0.04, K.gold, 8); }
    box(B, (a.x + b.x) / 2, a.z, b.x - a.x, 0.06, Y + 0.82, Y + 0.9, 0xa51d2d, true);
  }
  const wallSign = (a, lines, w, h, y) => { const m = signMesh(lines, w, h, { w: 1024, h: Math.round(1024 * h / w), bg: K.signBg, fg: K.signFg, border: K.signBorder }); const p = at(a.x, a.z); m.position.set(p.x, y, p.z); m.rotation.y = ROT + a.h; scene.add(m); };
  const tier = TABLE_TIERS.highLimit;
  wallSign(HIGHLIMIT.sign, [{ text: 'HIGH LIMIT', size: 130 }], 5, 1.0, Y + 4.3);
  wallSign(HIGHLIMIT.plaque, [{ text: 'TABLE LIMITS', size: 100 }, { text: `MIN $${tier.minBet}`, size: 110, color: '#ffffff' }, { text: `MAX $${tier.maxBet.toLocaleString('en-US')}`, size: 110, color: '#ffffff' }], 1.5, 1.0, Y + 1.7);

  // ---- neon strips on the west + north walls, CLUB sign over the stage
  box(G, -69.4, -22, 0.06, 80, Y + 3.2, Y + 3.26, K.neonMagenta); box(G, -25, -61.4, 90, 0.06, Y + 3.2, Y + 3.26, K.neonCyan);
  const sg = signMesh([{ text: 'CLUB', size: 150, color: '#2fe6ff' }], 5, 1.5, { w: 768, h: 230, bg: '#0a0614', fg: '#2fe6ff', border: '#ff2fb0' });
  const sp = at(st.x, st.z - st.d / 2 - 0.3); sg.position.set(sp.x, Y + 4.6, sp.z); sg.rotation.y = ROT; scene.add(sg);
  G.lamps?.add({ ...at(st.x, st.z + 3), y: Y + 5, color: K.neonMagenta, intensity: 1.6, range: 18, onAt: 0.05, size: 0, prio: 1.6 });
  G.lamps?.add({ ...at(df.x, df.z), y: Y + 5, color: K.neonCyan, intensity: 1.4, range: 22, onAt: 0.05, size: 0, prio: 1.6 });

  const update = (dt) => { t += dt; ball.rotation.y += dt * 0.6; acc += dt; if (acc > 0.12) { acc = 0; paint(); } };   // tiles repaint at ~8 Hz
  return { dancerSpots, djSpot, boothSeats, boothDancerSpots, loungeSeats, discoBall: ball, tiles, update };
}
