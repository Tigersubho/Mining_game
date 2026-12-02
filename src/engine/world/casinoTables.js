import * as THREE from 'three';
import { Batch } from './batch.js';
import { CASINO, CASINO_LOOK as K, TABLES, SEAT, at, world, floorY } from './casinoLayout.js';

const ROT = CASINO.h, PI = Math.PI, TOP = 0.78;
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const WOOD = 0x3a1f10, FELT = 0x0e5a2c, LEATHER = 0x15151a, CHROME = 0xc9ccd2, WHITE = 0xf2efe6;
const WHEEL_ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];

/** the roulette rotor: one merged mesh (37 coloured pockets, gold ring, centre cone) in a Group the caller spins about y */
function rotorGroup(ctx, tableId, wx, wy, wz) {
  const R = new Batch(), g = new THREE.Group();
  R.cyl(0, 0, 0, 0.36, 0.36, 0.03, K.gold, 12);
  WHEEL_ORDER.forEach((n, i) => {
    const a = (i / 37) * PI * 2;
    R.geo(new THREE.PlaneGeometry(0.075, 0.1), Math.sin(a) * 0.29, 0.017, Math.cos(a) * 0.29, n === 0 ? 0x1a8a3a : RED.has(n) ? 0xb01020 : 0x101014, a, -PI / 2);
  });
  R.cone(0, 0.08, 0, 0.1, 0.12, K.gold, 6);
  const mesh = R.build(ctx.propMat ?? new THREE.MeshBasicMaterial({ vertexColors: true }), { castShadow: false });
  g.add(mesh); g.position.set(wx, wy, wz); ctx.scene.add(g);
  return g;
}

/** Fixtures for every casino table (felt tops, roulette layout + wheel, chairs, chip racks, shoes, signs). Geometry merges into ctx.b.casino / ctx.glow. */
export function buildCasinoTables(ctx) {
  const { col } = ctx, B = ctx.b.casino, G = ctx.glow;
  const out = { seats: [], dealerSpots: [], wheels: [], update(dt) { for (const w of out.wheels) if (w.spinning) w.rotor.rotation.y += dt * w.speed; } };

  for (const t of TABLES) {
    const Y = floorY(t.level), { w, d } = t, hw = w / 2, hd = d / 2;
    const P = (u, v) => at(t.x + u, t.z + v);
    const box = (u, v, y, bw, bh, bd, c, mat = B) => { const p = P(u, v); mat.box(p.x, Y + y, p.z, bw, bh, bd, c, ROT); };
    const cyl = (u, v, y, r0, r1, h, c, seg = 8, mat = B) => { const p = P(u, v); mat.cyl(p.x, Y + y, p.z, r0, r1, h, c, seg); };
    const flat = (u, v, y, pw, pd, c) => { const p = P(u, v); B.geo(new THREE.PlaneGeometry(pw, pd), p.x, Y + y, p.z, c, ROT, -PI / 2); };

    // body: skirt, chrome legs, top, felt, rail all round (leather on the player side, wood elsewhere)
    box(0, 0, 0.34, w - 0.5, 0.64, d - 1.3, WOOD);                                      // narrow pedestal: knee room for the sitters
    for (const sx of [-1, 1]) cyl(sx * (hw - 0.2), 0.0, 0.04, 0.2, 0.22, 0.08, CHROME, 6);
    box(0, 0, TOP - 0.04, w, 0.08, d, WOOD);
    box(0, 0, TOP + 0.005, w - 0.3, 0.02, d - 0.3, FELT);
    box(0, hd - 0.07, TOP + 0.05, w, 0.1, 0.18, LEATHER);                               // padded bumper on the player side
    box(0, -hd + 0.06, TOP + 0.03, w, 0.06, 0.12, K.gold);
    for (const s of [-1, 1]) box(s * (hw - 0.06), 0, TOP + 0.03, 0.12, 0.06, d - 0.3, WOOD);
    col.addBox(P(0, 0).x, P(0, 0).z, hw, hd, -ROT, Y, Y + TOP + 0.1);

    // dealer side: chip rack, button, bet-limit sign
    box(0.5, -hd + 0.2, TOP + 0.06, 0.6, 0.07, 0.12, 0x222226);
    [0xb01020, 0x1b5fd0, 0x161616, 0xe6e0d0].forEach((c, i) => box(0.35 + i * 0.1, -hd + 0.2, TOP + 0.1, 0.07, 0.03, 0.1, c));
    cyl(-0.4, -hd + 0.5, TOP + 0.03, 0.05, 0.05, 0.015, WHITE, 8);
    box(hw - 0.2, -hd + 0.15, TOP + 0.2, 0.3, 0.2, 0.03, K.gold, G);                       // bet-limit plate
    cyl(hw - 0.2, -hd + 0.15, TOP + 0.08, 0.015, 0.015, 0.2, CHROME, 4);

    // chips on the felt: three two-colour stacks
    [[-0.5, 0.2, 0xb01020], [0.1, 0.35, 0x1b5fd0], [0.7, 0.15, 0x161616]].forEach(([u, v, c], i) => {
      cyl(u, v, TOP + 0.04, 0.04, 0.04, 0.04, c, 6); cyl(u, v, TOP + 0.08, 0.04, 0.04, 0.04, i % 2 ? WHITE : K.gold, 6);
    });

    if (t.kind === 'blackjack') {
      box(0.9, -hd + 0.45, TOP + 0.08, 0.16, 0.12, 0.26, 0x101014);                         // card shoe
      box(1.15, -hd + 0.4, TOP + 0.05, 0.1, 0.06, 0.2, 0x222226);                           // discard holder
      for (let i = 0; i < t.seats.length; i++) cyl((i - (t.seats.length - 1) / 2) * (w / t.seats.length * 1.08), 0.35, TOP + 0.015, 0.14, 0.14, 0.005, 0x0a4a22, 8);
    } else if (t.kind === 'poker') {
      box(0, 0.1, TOP + 0.02, w - 1.2, 0.01, d - 0.8, 0x0a4a22);                           // inner oval-ish lane
    } else {
      // roulette: green layout 3 x 12 on the right, zero on its left, wheel bowl on the left end
      const x0 = -0.3, pitch = 0.21;
      flat(x0 - 0.12, 0, TOP + 0.02, 0.2, 0.84, 0x1a8a3a);
      for (let n = 1; n <= 36; n++) { const c = Math.floor((n - 1) / 3), r = (n - 1) % 3; flat(x0 + c * pitch + 0.1, 0.28 - r * 0.28, TOP + 0.02, pitch - 0.02, 0.26, RED.has(n) ? 0xb01020 : 0x101014); }
      const wu = -hw + 0.75, wp = P(wu, 0);
      cyl(wu, 0, TOP + 0.04, 0.55, 0.5, 0.08, WOOD, 12);
      cyl(wu, 0, TOP + 0.09, 0.4, 0.4, 0.03, K.gold, 12);
      const rotor = rotorGroup(ctx, t.id, wp.x, Y + TOP + 0.1, wp.z);
      out.wheels.push({ tableId: t.id, rotor, x: wp.x, y: Y + TOP + 0.1, z: wp.z, spinning: false, speed: 3 });
    }

    // chairs (padded stools): world anchor + the mesh, back on the side away from the table
    t.seats.forEach((s, i) => {
      const lu = s.x - t.x, lv = s.z - t.z;
      cyl(lu, lv, 0.02, 0.2, 0.2, 0.04, CHROME, 6);
      cyl(lu, lv, SEAT.top / 2 - 0.02, 0.03, 0.03, SEAT.top - 0.08, CHROME, 5);          // (no collider: the motor steps up anything under 0.7 m)
      cyl(lu, lv, SEAT.top - 0.04, 0.18, 0.18, 0.08, K.red, 8);
      box(lu, lv + 0.2, SEAT.top + 0.12, 0.04, 0.26, 0.03, CHROME);
      box(lu, lv + 0.2, SEAT.top + 0.35, 0.34, 0.3, 0.05, K.red);
      const ws = world({ ...s, level: t.level });
      out.seats.push({ id: `${t.id}-s${i}`, tableId: t.id, x: ws.x, y: Y + SEAT.top, z: ws.z, h: ws.h, kind: t.kind });
    });
    const wd = world(t.dealer);
    out.dealerSpots.push({ id: `${t.id}-dealer`, tableId: t.id, x: wd.x, y: Y, z: wd.z, h: wd.h });
  }
  return out;
}
