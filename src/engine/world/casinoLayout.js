// ---------------------------------------------------------------------------------------------------------------------------------
//  THE CASINO ("GOLDEN RIVER CASINO") - the single source of truth for where everything is. Pure data + maths: NO three.js, NO imports.
//  casino.js builds the shell from this; the next wave (fixtures, NPCs, games) reads the anchors from here.
//
//  SITE   Map 1, just east of City 2 (Guwahati), 130 m inside the map edge. Centre (885, 10), on a levelled pad at CASINO.y.
//  LOCAL FRAME   origin = the middle of the podium. local +z runs along the entrance axis, OUT of the building (world -x, towards City 2);
//         local +x is world +z. Headings are three.js ry in the local frame: 0 faces local +z (out), PI faces -z (into the building),
//         PI/2 faces +x, -PI/2 faces -x. world heading = h + CASINO.h.   `at(lx, lz)` -> world {x, z}; `local(wx, wz)` is the inverse.
//         EVERY anchor below is in LOCAL coordinates; call `world(a)` (or at / worldH) to get world x, z, h. y comes from FLOOR[level].
//  LEVELS ('park' | 'ground' | 'first' | 'roof'):
//         park   y0            covered car park INSIDE the podium (ground level; entered by a portal in the podium front wall)
//         ground y0 + 3.6      podium deck = forecourt + the casino's ground floor (7.4 m tall: lobby, gaming floor, bar, cashier, restaurant)
//         first  ground + 7.4  nightclub, high-limit room, lounge (6.6 m clear)
//         roof   ground + 14.4 roof slab (parapet to ground + 16). No roof stairs yet: the terrace is not reachable.
//  CARS   The access road ('city2-casino') joins the east side of City 2's ring road. The car RAMP (open, 16 m wide, 7.4 % grade) climbs from the
//         ring road's edge to the forecourt deck. The covered car park is entered at ground level through the PORTAL (the road's end).
// ---------------------------------------------------------------------------------------------------------------------------------
const PI = Math.PI;

export const CASINO = {
  x: 885, z: 10, h: -PI / 2,           // local origin in world metres; local +z points to world -x
  y: 8.63,                             // pad height: the same flat level as City 2's ground (heightAt = 8.629 there)
  podium: 3.6,                         // podium deck height above y (the car park's clear height is 3.0 under a 0.6 slab)
  pad: { r: 108, blend: 28 },          // terrain levelled to y within r of the centre (config.js PADS)
  keepOut: 150,                        // no trees / props within this radius (layout.js addKeepOut)
  name: 'GOLDEN RIVER CASINO',
};

export const FLOOR = {
  park: CASINO.y,
  ground: CASINO.y + CASINO.podium,
  first: CASINO.y + CASINO.podium + 7.4,
  roof: CASINO.y + CASINO.podium + 14.4,
  parapet: CASINO.y + CASINO.podium + 16,
};
export const floorY = (level) => FLOOR[level];

export const PODIUM = { x0: -80, x1: 80, z0: -72, z1: 72 };          // 160 x 144 m, deck at FLOOR.ground
export const BUILDING = { x0: -70, x1: 70, z0: -62, z1: 28 };        // 140 x 90 m footprint, 16 m facade; forecourt = z 28..72
export const COLUMN_R = 0.45;                                        // half side of every square column (ground + first floor)

// ---- frame conversion ------------------------------------------------------------------------------------------------------------
export const at = (lx, lz) => ({ x: CASINO.x - lz, z: CASINO.z + lx });
export const local = (wx, wz) => ({ x: wz - CASINO.z, z: CASINO.x - wx });
export const worldH = (h) => h + CASINO.h;
/** a local anchor {x, z, h?, ...} -> the same anchor in world coordinates (x, z, h turned) */
export const world = (a) => ({ ...a, ...at(a.x, a.z), h: a.h === undefined ? undefined : worldH(a.h) });

// ---- rooms / bounds (for interior visibility and "which room am I in") ----------------------------------------------------------
export const ROOMS = [
  { id: 'lobby', level: 'ground', x0: -22, x1: 22, z0: 8, z1: 28 },
  { id: 'cashier', level: 'ground', x0: -70, x1: -22, z0: 8, z1: 28 },
  { id: 'restaurant', level: 'ground', x0: 22, x1: 70, z0: 8, z1: 28 },
  { id: 'gaming', level: 'ground', x0: -70, x1: 70, z0: -62, z1: 8 },       // the bar (x 40..70) is part of the same hall
  { id: 'bar', level: 'ground', x0: 40, x1: 70, z0: -48, z1: -2 },
  { id: 'nightclub', level: 'first', x0: -70, x1: 20, z0: -62, z1: 28 },
  { id: 'highlimit', level: 'first', x0: 20, x1: 70, z0: -62, z1: -22 },
  { id: 'lounge', level: 'first', x0: 20, x1: 70, z0: -22, z1: 28 },
  { id: 'carpark', level: 'park', x0: PODIUM.x0, x1: PODIUM.x1, z0: PODIUM.z0, z1: PODIUM.z1 },
  { id: 'forecourt', level: 'ground', x0: PODIUM.x0, x1: PODIUM.x1, z0: 28, z1: 72 },
];
export const roomAt = (lx, lz, level) => ROOMS.find((r) => (!level || r.level === level) && lx >= r.x0 && lx <= r.x1 && lz >= r.z0 && lz <= r.z1) ?? null;

// ---- structure -------------------------------------------------------------------------------------------------------------------
/** columns of the ground + first floor (full height). x lines every 14 m, z lines every 12 m; none at x = 63 (the bar's back wall) */
export const COLUMNS = [];
for (let i = 0; i < 9; i++) for (const z of [-57, -45, -33, -21, -9, 3, 15]) COLUMNS.push({ id: `col-${i}-${z}`, x: -63 + 14 * i, z });

/** car park pillars: bay-line pillars of the four bay rows (every 4th bay) + a structural grid in the open part */
export const PILLARS = [];
const BAY_W = 2.7, BAY_D = 5.2, BAY_X0 = -70, BAY_N = 20;
const ROWS = [{ z: -59.8, h: 0 }, { z: -48.2, h: PI }, { z: -31.8, h: 0 }, { z: -20.2, h: PI }];   // aisles at z = -54 and z = -26 (6.4 m wide)
for (const r of ROWS) for (let m = 1; m * 4 < BAY_N; m++) PILLARS.push({ x: BAY_X0 + BAY_W * 4 * m, z: r.z });
for (const x of [-4, 12, 28, 64, 76]) for (const z of [-66, -40, -14, 12, 38, 62]) PILLARS.push({ x, z });
PILLARS.forEach((p, i) => { p.id = `pillar-${i}`; });

/** stairs: climbing from bottom (b) to top (t); `level` is the lower floor; rise / tread give the step geometry */
export const STAIRS = [
  { id: 'stair-A', from: 'ground', to: 'first', x: -30, w: 4.2, zb: 7, zt: -4.6, dir: -1 },
  { id: 'stair-B', from: 'ground', to: 'first', x: 40, w: 4.2, zb: 7, zt: -4.6, dir: -1 },
  { id: 'stair-P', from: 'park', to: 'ground', x: -17.5, w: 4.0, zb: 8.6, zt: 15, dir: 1 },   // car park <-> lobby (the slab is open above it)
];
/** slab openings above the stairs: { level of the slab, x0,x1,z0,z1 } */
export const HOLES = [
  { level: 'first', x0: -32.1, x1: -27.9, z0: -4.3, z1: 7.2 },
  { level: 'first', x0: 37.9, x1: 42.1, z0: -4.3, z1: 7.2 },
  { level: 'ground', x0: -19.5, x1: -15.5, z0: 8.4, z1: 15 },
];
/** lift (no cab yet): a door at each level for the next wave to animate */
export const LIFT = { id: 'lift-1', x: -10, z: 24.5, levels: ['park', 'ground', 'first'], note: 'anchor only: stairs are the real route up' };

// ---- doors / exits ---------------------------------------------------------------------------------------------------------------
/** openings in the shell: w = clear width (player capsule needs ~0.8), face = outward heading */
export const DOORS = [
  { id: 'front-W', x: -12, z: 28, w: 4, h: 3.6, face: 0, level: 'ground' },
  { id: 'front-C', x: 0, z: 28, w: 4, h: 3.6, face: 0, level: 'ground' },
  { id: 'front-E', x: 12, z: 28, w: 4, h: 3.6, face: 0, level: 'ground' },
  { id: 'restaurant', x: 47, z: 28, w: 3, h: 3.4, face: 0, level: 'ground' },
  { id: 'exit-W', x: -70, z: -30, w: 2.6, h: 3.2, face: -PI / 2, level: 'ground' },
  { id: 'exit-E', x: 70, z: -30, w: 2.6, h: 3.2, face: PI / 2, level: 'ground' },
  { id: 'lobby-gaming', x: 0, z: 8, w: 18, h: 4.2, face: PI, level: 'ground' },
  { id: 'lobby-cashier', x: -22, z: 19, w: 4, h: 3.4, face: -PI / 2, level: 'ground' },
  { id: 'lobby-restaurant', x: 22, z: 18, w: 5, h: 3.4, face: PI / 2, level: 'ground' },
  { id: 'restaurant-gaming', x: 40, z: 8, w: 12, h: 3.6, face: PI, level: 'ground' },
  { id: 'club-lounge', x: 20, z: 8, w: 8, h: 3.6, face: PI / 2, level: 'first' },
  { id: 'lounge-highlimit', x: 32, z: -22, w: 8, h: 3.6, face: PI, level: 'first' },
  { id: 'portal', x: 46, z: 72, w: 18, h: 3.1, face: 0, level: 'park' },
];
export const EXITS = DOORS.filter((d) => /^(front|exit)/.test(d.id)).map((d) => ({ id: d.id, x: d.x, z: d.z, h: d.face, level: d.level }));
export const ENTRANCES = DOORS.filter((d) => /^front/.test(d.id)).map((d) => ({ id: d.id, x: d.x, z: d.z + 2, h: PI, level: 'ground' }));   // just outside, facing in

// ---- sitting ---------------------------------------------------------------------------------------------------------------------
/** h = the seatH every casino seat registers (player.js lifts by h - 0.5, NPCs sit at floor level, so 0.5 keeps both alike);
 *  top = height of every seat pad (the underside of the seated puppet, legs straight out 0.9 m); gap = seat centre to table / counter edge */
export const SEAT = { h: 0.5, top: 0.4, gap: 0.35 };

// ---- gaming floor: tables ---------------------------------------------------------------------------------------------------------
const TABLE_KIND = { roulette: { w: 4.4, d: 2.4, seats: 6 }, blackjack: { w: 3.2, d: 1.8, seats: 5 }, poker: { w: 3.6, d: 1.9, seats: 6 } };
/** a table at (x, z) whose dealer stands at the back (-z side, facing +z): seats are on the +z side, facing the table (h = PI) */
function table(id, kind, x, z, level) {
  const k = TABLE_KIND[kind], seats = [];
  for (let i = 0; i < k.seats; i++) { const u = (i - (k.seats - 1) / 2) * (k.w / k.seats * 1.08); seats.push({ x: +(x + u).toFixed(2), z: +(z + k.d / 2 + SEAT.gap).toFixed(2), h: PI }); }
  return { id, kind, level, x, z, h: 0, w: k.w, d: k.d, seats, dealer: { x, z: z - k.d / 2 - 0.6, h: 0 } };
}
export const TABLES = [];
{
  // 4 columns x 5 rows between the column lines: 6 roulette (back row + first column), 10 blackjack, 4 poker
  const xs = [-14, 0, 14, 28], zs = [-51, -39, -27, -15, -3];
  const kinds = ['roulette', 'blackjack', 'blackjack', 'poker', 'roulette', 'blackjack', 'blackjack', 'poker', 'blackjack', 'roulette', 'roulette', 'blackjack', 'poker', 'blackjack', 'blackjack', 'roulette', 'blackjack', 'blackjack', 'poker', 'roulette'];
  let n = 0;
  for (const z of zs) for (const x of xs) { const kind = kinds[n]; TABLES.push(table(`t-${n}`, kind, x, z, 'ground')); n++; }
  TABLES.push(table('hl-0', 'blackjack', 42, -48, 'first'), table('hl-1', 'blackjack', 56, -48, 'first'));   // high-limit room
}

// ---- slot machines: back-to-back pairs, 3 pairs x 2 rows x 10 x 2 blocks = 120 -----------------------------------------------------
export const SLOT = { w: 0.9, d: 0.8, pitch: 1.1 };
export const SLOTS = [];
for (const xs of [-62, -38]) for (const zc of [-51, -39, -27]) for (let i = 0; i < 10; i++) for (const side of [-1, 1]) {
  const x = +(xs + i * SLOT.pitch).toFixed(2), z = zc + side * 0.45;
  SLOTS.push({ id: `slot-${SLOTS.length}`, level: 'ground', x, z, h: side < 0 ? PI : 0, stool: { x, z: zc + side * 1.5, h: side < 0 ? 0 : PI } });   // machine faces away from the pair centre; the stool is in front, the seated player faces the machine
}

// ---- bar --------------------------------------------------------------------------------------------------------------------------
export const BAR = {
  level: 'ground',
  counter: [{ id: 'bar-0', x: 60, z0: -44, z1: -26, w: 1.1 }, { id: 'bar-1', x: 60, z0: -24, z1: -8, w: 1.1 }],   // 2 m gap at z -25 is the bartenders' gate
  gate: { x: 60, z: -25 },
  backShelf: { x: 68.6, z0: -44, z1: -8 },
  bartenders: [-40, -31, -18, -11].map((z, i) => ({ id: `barkeep-${i}`, x: 62.4, z, h: -PI / 2 })),
  stools: Array.from({ length: 24 }, (_, i) => ({ id: `stool-${i}`, x: 58.95, z: -43 + i * 1.5, h: PI / 2 })),            // face the counter (+x)
  taps: [-40, -36, -32, -16, -12].map((z, i) => ({ id: `tap-${i}`, x: 60, z })),
};

// ---- nightclub (first floor) ------------------------------------------------------------------------------------------------------
export const STAGE = {
  level: 'first', x: -14, z: -57, w: 12, d: 5.7, h: 0.9,                // a 0.9 m high platform; the audience is on the +z side
  dancerSpots: [-18, -15, -12, -9].map((x, i) => ({ id: `dancer-${i}`, x, z: -57, h: 0, pole: i === 1 || i === 2 })),
  djBooth: { id: 'dj', x: -28, z: -58, w: 5, d: 2.2, spot: { x: -28, z: -58.8, h: 0 } },
};
export const DANCE_FLOOR = { level: 'first', x: -14, z: -38, w: 28, d: 22 };
/** private-dance booths along the west wall: a sofa (seats face +x) and the dancer's spot in front of it */
export const BOOTHS = [-27, -15, -3, 9, 21].map((z, i) => ({
  id: `booth-${i}`, level: 'first', x: -68.2, z, w: 2.0, d: 3.0,
  seats: [{ x: -67.5, z: z - 0.8, h: PI / 2 }, { x: -67.5, z: z + 0.8, h: PI / 2 }],
  dancer: { x: -64.8, z, h: -PI / 2 },
}));
export const LOUNGE = { level: 'first', seats: [28, 42, 56].flatMap((x, a) => [-15, -3, 9, 21].map((z, b) => ({ id: `lounge-${a * 4 + b}`, x: x === 42 && z === -3 ? 46 : x, z, h: 0 }))) };   // (46: clear of the stair-B opening)

// ---- high-limit room entrance (first floor, door 'lounge-highlimit') and restaurant (ground floor) -------------------------------
export const HIGHLIMIT = { level: 'first', ropePosts: [[28.5, 30.3], [33.7, 35.5]].map((xs) => xs.map((x) => ({ x, z: -23.2 }))), sign: { x: 32, z: -21.77, h: 0 }, plaque: { x: 26.6, z: -21.77, h: 0 } };
const DINING = [[27, 12], [27, 22], [33, 22], [54, 11.5], [54, 22], [59.5, 17]];
/** square two-seat tables; `seats` face each other across the table; the serving counter runs along z with the server behind it */
export const RESTAURANT = {
  level: 'ground', size: 1.1,
  tables: DINING.map(([x, z], i) => ({
    id: `dine-${i}`, x, z,
    seats: [-1, 1].map((s, j) => ({ id: `dine-${i}-s${j}`, x: +(x + s * (0.55 + SEAT.gap)).toFixed(2), z, h: -s * PI / 2 })),
  })),
  counter: { x: 66.8, z: 19, w: 0.9, d: 8 },
  server: { id: 'server', x: 68.2, z: 19, h: -PI / 2 },
  menu: { x: 69.65, z: 19, h: -PI / 2 },
};

// ---- cashier, valet ----------------------------------------------------------------------------------------------------------------
export const CASHIER = {
  level: 'ground', window: { x: -46, z: 8, w: 12 },                       // the opening in the wall at z = 8; the counter sits in it
  clerks: [-50, -46, -42].map((x, i) => ({ id: `clerk-${i}`, x, z: 9, h: PI })),
  customers: [-50, -46, -42].map((x, i) => ({ id: `cust-${i}`, x, z: 5.5, h: 0 })),
};
export const VALET = {
  level: 'ground', desk: { x: -14, z: 24, w: 3, d: 1 }, valetSpot: { x: -14, z: 25.8, h: PI },
  ticketDesk: { x: 14, z: 24, w: 3, d: 1 }, ticketSpot: { x: 14, z: 25.8, h: PI },
  dropOff: { x: 0, z: 36, h: PI / 2 },                                      // under the porte-cochere, nose along +x
};

// ---- exterior: forecourt deck, canopy, fountain, ramp, car park ---------------------------------------------------------------------
export const CANOPY = { x: 0, z: 36, w: 52, d: 14, h: 5.2, columns: [[-24, 30], [-24, 42], [24, 30], [24, 42]] };   // porte-cochere over the drop-off lane
export const FOUNTAIN = { x: 50, z: 50, r: 5.5 };
export const RAMP = { x: -44, w: 16, length: 54, zBottom: 126, zTop: 72 };    // centre line x; climbs from local z = 126 (ground) to z = 72 (deck)
RAMP.top = { x: RAMP.x, z: RAMP.zTop, level: 'ground' };
RAMP.bottom = { x: RAMP.x, z: RAMP.zBottom, level: 'park' };                  // (y = CASINO.y)
RAMP.path = [126, 108, 90, 72, 60].map((z) => ({ x: RAMP.x, z }));            // drive-up route; reversed = drive-down. After z = 60 the lane at z = 58 runs along the forecourt
export const PORTAL = { x: 46, z: 72, w: 18, h: 3.1 };                         // car park entrance (ground level, in the podium front wall)
export const ROAD = {                                                           // the access road: world points from City 2's ring road (755, 56) to the portal
  id: 'city2-casino', width: 9,
  pts: [at(46, 126), at(46, 100), at(46, 72)].map((p) => [p.x, p.z]),
};
export const PARKING = {
  forecourtSlots: [0, 1].flatMap((row) => Array.from({ length: 6 }, (_, k) => ({ id: `fc-${row * 6 + k}`, x: -20 + 6 * k, z: row ? 49.5 : 66.5, h: row ? 0 : PI, level: 'ground' }))),
  lotSlots: ROWS.flatMap((r, ri) => Array.from({ length: BAY_N }, (_, k) => ({ id: `lot-${ri * BAY_N + k}`, x: +(BAY_X0 + BAY_W * (k + 0.5)).toFixed(2), z: r.z, h: r.h === 0 ? PI : 0, level: 'park' }))),   // nose to the back wall of each row
  bay: { w: BAY_W, d: BAY_D },
  ramp: RAMP, portal: PORTAL, road: ROAD,
  stairs: 'stair-P',
  lane: { x: 46, z0: 72, z1: -66 },                                             // the main lane from the portal down the car park (aisles run west from it at z = -26 and -54)
  aisles: [{ z: -26, x0: -72, x1: 40 }, { z: -54, x0: -72, x1: 40 }],
};

// ---- people routes ---------------------------------------------------------------------------------------------------------------
export const SECURITY = { patrol: [[-66, 5], [-66, -45], [-14, -45], [-14, -9], [14, -9], [14, -45], [36, -45], [36, -9], [-14, -9], [-14, 5]].map(([x, z], i) => ({ id: `sec-${i}`, x, z, level: 'ground' })) };
export const WAITRESS_ROUTES = [
  { id: 'wait-gaming', level: 'ground', pts: [[-14, -45], [0, -45], [14, -45], [28, -45], [28, -21], [14, -21], [0, -21], [-14, -21], [-14, -45]].map(([x, z]) => ({ x, z })) },
  { id: 'wait-bar', level: 'ground', pts: [[54, -45], [54, -8], [44, -8], [44, -45]].map(([x, z]) => ({ x, z })) },
  { id: 'wait-club', level: 'first', pts: [[-14, -12], [-14, 12], [10, 12], [10, -12]].map(([x, z]) => ({ x, z })) },
];
export const NPC_SPAWNS = [
  ...[-14, 0, 14, 28].flatMap((x) => [-45, -33, -21, -9].map((z) => ({ x, z, level: 'ground', kind: 'gambler' }))),
  ...[-12, 0, 12].map((x) => ({ x, z: 18, level: 'ground', kind: 'guest' })),
  ...[30, 40, 52, 62].map((x) => ({ x, z: 18, level: 'ground', kind: 'diner' })),
  ...[-30, -20].map((x) => ({ x, z: 5.5, level: 'ground', kind: 'guest' })),
  ...[-22, -10, 2].map((x) => ({ x, z: -28, level: 'first', kind: 'dancer' })),
  ...[-5, 8].map((z) => ({ x: 30, z, level: 'first', kind: 'guest' })),
];

/** floor height of an anchor's level */
export const anchorY = (a) => FLOOR[a.level ?? 'ground'];

export const CASINO_LOOK = {
  black: 0x0d0d12, charcoal: 0x1c1c24, gold: 0xd4af37, red: 0x9c1020, carpet: 0x5a0c18,
  neonMagenta: 0xff2fb0, neonCyan: 0x2fe6ff, warm: 0xffd9a0, glass: 0x1a2438, marble: 0xe8e2d6, concrete: 0x77767a, asphalt: 0x3b3d42,
  signBg: '#14060c', signFg: '#ffd23f', signBorder: '#ff2fb0',
};
