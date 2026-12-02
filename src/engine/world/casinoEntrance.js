import { signMesh } from './textures.js';
import { CASINO, CASINO_LOOK as K, VALET, FLOOR, at } from './casinoLayout.js';

const ROT = CASINO.h;
const SIGN_Y = 2.75;                                   // above head height, below the door lintels

/** The valet desk (with the key podium) and the ticket desk just inside the front doors, on the VALET anchors of casinoLayout.js. */
export function buildCasinoEntrance({ b, col, scene }) {
  const B = b.casino, Y = FLOOR.ground;
  const box = (lx, lz, w, d, y0, y1, color) => { const p = at(lx, lz); B.box(p.x, Y + (y0 + y1) / 2, p.z, w, y1 - y0, d, color, ROT); };
  for (const [desk, text, keys] of [[VALET.desk, 'VALET', true], [VALET.ticketDesk, 'VALET TICKETS', false]]) {
    const { x, z, w, d } = desk, c = at(x, z);
    box(x, z, w, d, 0, 1.0, K.red); box(x, z, w + 0.15, d + 0.15, 1.0, 1.08, K.gold); box(x, z, w + 0.04, d + 0.04, 0, 0.12, K.gold);
    col.addBox(c.x, c.z, w / 2, d / 2, -ROT, Y, Y + 1.1);
    if (keys) {                                        // the key podium: a small board of keys on one end of the desk
      box(x - 0.9, z, 0.9, 0.18, 1.08, 1.75, K.charcoal);
      for (const side of [-1, 1]) for (let i = 0; i < 4; i++) for (const h of [1.3, 1.55]) box(x - 1.2 + i * 0.2, z + side * 0.11, 0.05, 0.03, h - 0.12, h, K.gold);
    } else box(x + 0.8, z, 0.4, 0.3, 1.08, 1.3, K.gold);   // the ticket dispenser
    for (const s of [-1, 1]) box(x + s * (w / 2 - 0.08), z, 0.07, 0.07, 1.08, SIGN_Y, K.gold);
    for (const side of [-1, 1]) {                      // one face to the doors, one to the lobby
      const sign = signMesh([{ text, size: 130 }], w, 0.6, { w: 1024, h: 205, bg: K.signBg, fg: K.signFg, border: K.signBorder });
      const p = at(x, z + side * 0.06);
      sign.name = `casino sign ${text}`; sign.position.set(p.x, Y + SIGN_Y, p.z); sign.rotation.y = ROT + (side > 0 ? 0 : Math.PI);
      scene.add(sign);
    }
  }
}
