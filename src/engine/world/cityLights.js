/** Shop fronts, sign lights and porch lights shared by City 1 and City 2 (they draw into ctx.shop and register with ctx.lamps; both are optional so tests can build a bare ctx). */
export const hash2 = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
export const NEON = [0xff4fa0, 0x40e0ff, 0xffb030, 0x60ff90, 0xff5040, 0xc080ff];
export const PANE = [0xffd98a, 0xffe9b8, 0xcfe8ff, 0xffb070, 0xffd98a];

/** a lit shop window (dark glass by day, warm light at night): centre x,z at height yc, facing yaw ry (its normal is (sin ry, cos ry)) */
export function shopPane(ctx, x, yc, z, w, h, ry, color) { (ctx.shop ?? ctx.glow).box(x, yc, z, w, h, 0.1, color, ry); }

/**
 * A shop front on a wall: a lit window, a neon sign band over it and a lamp that spills light on the pavement.
 * cx,cz = the building centre, v = distance from the centre to the wall, width = wall width, y0 = ground, ry = facing yaw, h = hash 0..1 (picks the colours)
 */
export function shopFront(ctx, { cx, cz, v, width, y0, ry, h }) {
  const nx = Math.sin(ry), nz = Math.cos(ry), pane = PANE[Math.floor(h * 977) % PANE.length], neon = NEON[Math.floor(h * 313) % NEON.length], w = Math.max(3, width - 2.2);
  shopPane(ctx, cx + nx * (v + 0.05), y0 + 1.8, cz + nz * (v + 0.05), w, 2.7, ry, pane);
  (ctx.shop ?? ctx.glow).box(cx + nx * (v + 0.1), y0 + 3.7, cz + nz * (v + 0.1), w * 0.6, 0.45, 0.14, neon, ry);
  ctx.lamps?.add({ x: cx + nx * (v + 1.3), y: y0 + 3.0, z: cz + nz * (v + 1.3), color: pane, intensity: 22, range: 9, onAt: 0.08, size: 4, prio: 2 });
}

/** a lamp over a door or a sign (cheap: glow sprite, and a real light only when it is among the nearest) */
export function porchLight(ctx, x, y, z, { color = 0xffd9a0, intensity = 14, range = 8, size = 2, prio = 2.2, onAt = 0.1 } = {}) { ctx.lamps?.add({ x, y, z, color, intensity, range, onAt, size, prio }); }
