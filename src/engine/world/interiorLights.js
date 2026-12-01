/**
 * Interior lighting for the walk-in buildings (AORVIS, ATS, SHMS, Tax office, Town Halls, company offices).
 *
 * Every building has a MOOD (the colour of its ceiling panels, its pooled lamps and its screens). A room gets
 *   - emissive ceiling panels (`ctx.glow` batch: no extra draw calls; the shared glow material is a pale fixture by day, full strength at night),
 *   - a few pooled real lights through the shared lamp pool (`onAt: -1`: lit day AND night, so a room never looks dark at DAY; the pool is
 *     distance limited (3 / 5 / 8 real lights) so the light count never changes),
 *   - desk lamps, lit exit signs, wall-display spill.
 * Nothing here allocates per frame: it only registers records once while the building is built.
 */
export const MOODS = {
  aorvis: { panel: 0xeaf6ff, lamp: 0xcfe6ff, screen: 0x4aa8d8, accent: 0x62d9ff, intensity: 95, range: 13 },   // cool white + blue screens
  ats: { panel: 0xfff0d2, lamp: 0xffd49a, screen: 0x4aa8d8, accent: 0xffb36b, intensity: 90, range: 13 },      // warm amber
  shms: { panel: 0xffffff, lamp: 0xf2f7ff, screen: 0x4aa8d8, accent: 0x62d9ff, intensity: 100, range: 15 },    // clean white
  tax: { panel: 0xe4ffec, lamp: 0xdcffe6, screen: 0x58d08a, accent: 0x4fd36b, intensity: 90, range: 13 },     // greenish fluorescent
  town: { panel: 0xfff4de, lamp: 0xffe6b8, screen: 0x4aa8d8, accent: 0xd4af37, intensity: 90, range: 13 },    // warm civic
  biz: { panel: 0xfff6e6, lamp: 0xffeccc, screen: 0x4aa8d8, accent: 0xffd27a, intensity: 85, range: 12 },
};
/** global scale of every interior lamp (a quick knob) */
export const INTERIOR_SCALE = 1;

/** one pooled interior lamp (lit day and night). `k` scales its intensity; `size` the glow sprite (0: none) */
export function roomLamp(ctx, mood, x, y, z, { k = 1, range, color, size = 0, prio = 1 } = {}) {
  const m = MOODS[mood] ?? MOODS.biz;
  return ctx.glow?.lamps?.add({ x, y, z, color: color ?? m.lamp, intensity: m.intensity * k * INTERIOR_SCALE, range: range ?? m.range, onAt: -1, size, prio }) ?? null;
}

/** a row of lamps at the given ground-plan spots, all at height y */
export function roomLamps(ctx, mood, y, spots, o) { for (const [x, z, k] of spots) roomLamp(ctx, mood, x, y, z, k ? { ...o, k } : o); }

/** a lit green exit sign (a glowing box plus a faint spill). `ry` turns it to face along +z (0) or +x (PI/2) */
export function exitSign(ctx, x, y, z, ry = 0) {
  ctx.glow.box(x, y, z, 0.62, 0.22, 0.05, 0x3dff7a, ry);
  ctx.glow.box(x, y - 0.14, z, 0.66, 0.03, 0.06, 0x1a6a3a, ry);
  return roomLamp(ctx, 'tax', x, y - 0.3, z, { k: 0.12, range: 3.5, color: 0x6dff9a, size: 0 });
}

/** a desk lamp: a warm bulb under the shade (glow batch) and a small pooled lamp */
export function deskLamp(ctx, x, y, z, { k = 0.35, color = 0xffd9a0 } = {}) {
  ctx.glow.box(x, y, z, 0.1, 0.03, 0.1, color);
  return roomLamp(ctx, 'ats', x, y + 0.05, z, { k, range: 5, color, size: 0.9, prio: 1.4 });
}

/** the spill of a wall display / monitor bank on the room in front of it (a faint cool lamp 1 m off the wall) */
export function screenSpill(ctx, mood, x, y, z, { k = 0.45, range = 7 } = {}) {
  const m = MOODS[mood] ?? MOODS.biz;
  return roomLamp(ctx, mood, x, y, z, { k, range, color: m.screen, prio: 1.3 });
}

/** a lit reception counter strip (under the lip) */
export function counterGlow(ctx, mood, x, y, z, w, ry = 0) {
  const m = MOODS[mood] ?? MOODS.biz;
  ctx.glow.box(x, y, z, w, 0.06, 0.05, m.accent, ry);
}
