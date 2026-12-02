import { signMesh } from './textures.js';
import { CASINO, CASINO_LOOK as K, FLOOR, BAR, RESTAURANT, SEAT, at, world } from './casinoLayout.js';

const ROT = CASINO.h;
const COUNTER_H = 1.0, KNEE_H = 0.66;                  // low counter to suit the 0.4 m seats; open below KNEE_H on the customers' side

/**
 * The BAR fixtures (anchors: casinoLayout.js BAR): polished counter, back bar with bottles, stools. Local frame -> world through `at` / `world`.
 * Solid parts go to ctx.b.casino, emissive parts to ctx.glow. Returns anchors in WORLD coordinates (y = floor height of the bar's level).
 */
export function buildCasinoBar(ctx) {
  const { col, scene } = ctx, B = ctx.b.casino, G = ctx.glow;
  const Y = FLOOR[BAR.level];
  const box = (m, lx, lz, w, d, y0, y1, color, solid = false) => {
    const p = at(lx, lz);
    m.box(p.x, (y0 + y1) / 2, p.z, w, y1 - y0, d, color, ROT);
    if (solid) col.addBox(p.x, p.z, w / 2, d / 2, -ROT, y0, y1);
  };
  const cyl = (m, lx, lz, r, y0, y1, color, seg = 8) => { const p = at(lx, lz); m.cyl(p.x, (y0 + y1) / 2, p.z, r, r, y1 - y0, color, seg); };
  const wood = 0x2a140c, gold = K.gold;

  // ---- counter: dark wood body, gold foot + top rail, glowing under-lip strip on the customers' side (-x)
  for (const c of BAR.counter) {
    const L = c.z1 - c.z0, zm = (c.z0 + c.z1) / 2;
    box(B, c.x + c.w / 4, zm, c.w / 2, L, Y, Y + KNEE_H, wood);
    box(B, c.x, zm, c.w, L, Y + KNEE_H, Y + COUNTER_H, wood);
    const cp = at(c.x, zm); col.addBox(cp.x, cp.z, c.w / 2, L / 2, -ROT, Y, Y + COUNTER_H);
    box(B, c.x, zm, c.w + 0.25, L, Y + COUNTER_H, Y + COUNTER_H + 0.05, 0x120806);
    box(B, c.x - 0.04, zm, 0.08, L, Y + 0.18, Y + 0.26, gold);                        // foot rail
    box(B, c.x - c.w / 2 - 0.1, zm, 0.06, L, Y + COUNTER_H - 0.02, Y + COUNTER_H + 0.04, gold);
    box(G, c.x - c.w / 2 - 0.02, zm, 0.04, L, Y + COUNTER_H - 0.22, Y + COUNTER_H - 0.17, K.neonMagenta);
  }
  // ---- back bar: cabinet, mirror, 3 shelves, ~60 bottles, glass racks
  const s = BAR.backShelf, sz = (s.z0 + s.z1) / 2, sl = s.z1 - s.z0;
  box(B, s.x, sz, 0.9, sl, Y, Y + 1.0, wood, true);
  box(B, s.x + 0.38, sz, 0.12, sl, Y + 1.0, Y + 3.7, 0x1a0e08);
  box(B, s.x + 0.31, sz, 0.02, sl - 1, Y + 1.3, Y + 3.6, 0xcfe3ee);                       // mirror (pale, reads as reflective)
  box(G, s.x + 0.29, sz, 0.01, sl - 1, Y + 3.55, Y + 3.6, K.warm);
  const sh = [1.55, 2.2, 2.85];
  for (const y of sh) box(B, s.x + 0.1, sz, 0.45, sl - 1, Y + y, Y + y + 0.05, gold);
  const cols = [0x2b8a3e, 0x8a4b12, 0xa51d2d, 0x2a5fb0, 0xe0c060, 0x5a2a7a, 0xd8d8d0, 0x7a3b1c];
  let n = 0;
  for (let i = 0; i < 60; i++, n++) {
    const y = Y + sh[i % 3] + 0.05, lz = s.z0 + 1 + (i / 60) * (sl - 2) * 0.999 + 0.1, c = cols[(i * 5) % cols.length], m = i % 4 === 0 ? G : B;   // every 4th bottle glows
    const p = at(s.x + 0.1 + ((i * 7) % 3 - 1) * 0.08, lz);
    m.cyl(p.x, y + 0.14, p.z, 0.05, 0.05, 0.28, c, 6);
    m.cyl(p.x, y + 0.34, p.z, 0.02, 0.03, 0.12, c, 6);
  }
  for (let z = s.z0 + 2; z < s.z1 - 1; z += 6) box(B, s.x - 0.05, z, 0.5, 1.6, Y + COUNTER_H + 0.0, Y + COUNTER_H + 0.04, 0x222222);   // glass racks on the back counter
  for (let z = s.z0 + 2; z < s.z1 - 1; z += 6) for (let k = 0; k < 4; k++) cyl(B, s.x - 0.05, z - 0.6 + k * 0.4, 0.07, Y + COUNTER_H + 0.04, Y + COUNTER_H + 0.2, 0xc8e0ee, 6);
  box(B, s.x - 0.1, -9.6, 0.5, 0.6, Y + COUNTER_H, Y + COUNTER_H + 0.25, 0x333338);       // cash register
  box(G, s.x - 0.1, -9.6, 0.02, 0.3, Y + COUNTER_H + 0.12, Y + COUNTER_H + 0.22, 0x66ff99);

  // ---- taps (customer side of the counter, on the bartenders' side top) + stools
  const taps = BAR.taps.map((t) => ({ ...t, ...at(t.x + 0.2, t.z), y: Y + COUNTER_H + 0.05 }));
  for (const t of BAR.taps) { box(B, t.x + 0.2, t.z, 0.08, 0.08, Y + COUNTER_H + 0.05, Y + COUNTER_H + 0.4, 0xc0c4cc); box(B, t.x + 0.12, t.z, 0.2, 0.05, Y + COUNTER_H + 0.35, Y + COUNTER_H + 0.4, 0xc0c4cc); }
  const stools = BAR.stools.map((a) => {
    cyl(B, a.x, a.z, 0.22, Y, Y + 0.03, 0xb8bcc4, 8); cyl(B, a.x, a.z, 0.04, Y, Y + SEAT.top - 0.08, 0xb8bcc4, 6); cyl(B, a.x, a.z, 0.18, Y + SEAT.top - 0.08, Y + SEAT.top, K.red, 8);
    const p = world(a); return { id: a.id, x: p.x, y: Y, z: p.z, h: p.h };
  });
  const serveSpots = BAR.stools.map((a, i) => { const p = at(BAR.counter[0].x - 0.15, a.z); return { id: `serve-${i}`, x: p.x, y: Y + COUNTER_H + 0.05, z: p.z, h: world(a).h }; });
  const bartenderSpots = BAR.bartenders.map((a) => { const p = world(a); return { id: a.id, x: p.x, y: Y, z: p.z, h: p.h }; });

  // ---- neon BAR sign above the back bar, facing the room (-x)
  const sg = signMesh([{ text: 'BAR', size: 150, color: '#ff2fb0' }], 3.2, 1.0, { w: 512, h: 160, bg: '#14060c', fg: '#ff2fb0', border: '#2fe6ff' });
  const sp = at(s.x + 0.2, sz); sg.position.set(sp.x, Y + 4.6, sp.z); sg.rotation.y = ROT - Math.PI / 2; scene.add(sg);
  G.lamps?.add({ ...at(63, -26), y: Y + 3.4, color: K.warm, intensity: 1.2, range: 14, onAt: 0.05, size: 0, prio: 1.6 });

  return { stools, bartenderSpots, serveSpots, taps, bottles: n, restaurant: buildRestaurant(ctx) };
}

/** the restaurant's fixtures (anchors: casinoLayout.js RESTAURANT): two-seat tables with chairs, the serving counter and the menu board */
function buildRestaurant(ctx) {
  const { col, scene } = ctx, B = ctx.b.casino, G = ctx.glow, R = RESTAURANT, Y = FLOOR[R.level];
  const box = (m, lx, lz, w, d, y0, y1, color, solid = false) => { const p = at(lx, lz); m.box(p.x, Y + (y0 + y1) / 2, p.z, w, y1 - y0, d, color, ROT); if (solid) col.addBox(p.x, p.z, w / 2, d / 2, -ROT, Y, Y + y1); };
  for (const t of R.tables) {
    box(B, t.x, t.z, 0.5, 0.5, 0, 0.04, K.gold); box(B, t.x, t.z, 0.1, 0.1, 0.04, 0.72, K.gold);       // thin pedestal: legs pass either side
    box(B, t.x, t.z, R.size, R.size, 0.72, 0.78, 0xf2efe6, false);
    box(G, t.x, t.z, 0.08, 0.08, 0.78, 0.9, K.warm);                                                 // table candle
    for (const s of [-1, 1]) box(B, t.x + s * 0.3, t.z, 0.24, 0.24, 0.78, 0.8, 0xd8dce4);              // plates
    const p = at(t.x, t.z); col.addBox(p.x, p.z, R.size / 2, R.size / 2, -ROT, Y, Y + 0.78);
    for (const s of t.seats) {
      const back = s.x - Math.sin(s.h) * 0.2;
      box(B, s.x, s.z, 0.08, 0.08, 0, SEAT.top - 0.08, 0x2a140c);
      box(B, s.x, s.z, 0.36, 0.36, SEAT.top - 0.08, SEAT.top, K.red);
      box(B, back, s.z, 0.03, 0.06, SEAT.top, SEAT.top + 0.25, 0x2a140c);
      box(B, back, s.z, 0.05, 0.36, SEAT.top + 0.2, SEAT.top + 0.55, K.red);
    }
  }
  const c = R.counter;
  box(B, c.x, c.z, c.w, c.d, 0, 1.05, 0x2a140c, true); box(B, c.x, c.z, c.w + 0.2, c.d + 0.2, 1.05, 1.1, 0xf2efe6);
  box(G, c.x - c.w / 2 - 0.02, c.z, 0.04, c.d, 0.85, 0.9, K.neonCyan);
  for (let i = -3; i <= 3; i += 2) box(B, c.x, c.z + i, 0.5, 0.7, 1.1, 1.25, 0xc0c4cc);                // food warmers
  const menu = signMesh([{ text: 'MENU', size: 90 }, { text: 'RIVER FISH CURRY  $18', size: 46, color: '#ffffff' }, { text: 'STEAK $32   THALI $14', size: 46, color: '#ffffff' }, { text: 'DESSERT $8   CHAI $3', size: 46, color: '#ffffff' }], 4, 2.2, { w: 1024, h: 563, bg: K.signBg, fg: K.signFg, border: K.signBorder });
  const m = at(R.menu.x, R.menu.z); menu.position.set(m.x, Y + 2.6, m.z); menu.rotation.y = ROT + R.menu.h; scene.add(menu);
  G.lamps?.add({ ...at(60, 18), y: Y + 3.4, color: K.warm, intensity: 1.2, range: 14, onAt: 0.05, size: 0, prio: 1.6 });
  return { seats: R.tables.flatMap((t) => t.seats.map((s) => ({ ...world(s), tableId: t.id, y: Y }))), server: { ...world(R.server), y: Y } };
}
