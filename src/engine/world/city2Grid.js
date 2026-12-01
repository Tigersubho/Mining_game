import { CITY2 } from '../config.js';

/**
 * City 2: the plan (pure geometry, no Three.js). A compact town of 3 x 3 blocks inside a ring of four streets each way, on terrain levelled by
 * a pad (config.js CITY2). Block (i, j): i counts along +x, j along +z. West gate: the highway from City 1 arrives on the street z = CZ + 22.
 */
const { x: CX, z: CZ } = CITY2;
const O = [-88, -44, 0, 44, 88];                      // five streets each way: 4 x 4 blocks round a roundabout at the centre
export const STREET_W = 7, AVENUE_W = 10;        // side streets 7 m, the two avenues through the middle 10 m
export const RING_R = 125;                                   // the ring road round the town (a chamfered square this far out)
export const XS2 = O.map((o) => CX + o);
export const ZS2 = O.map((o) => CZ + o);
export const RING = 17.2;                       // the sidewalk path round a block sits this far from the block centre
export const GATE2 = { at: [CX - 165, CZ], join: [CX - RING_R, CZ] };   // the highway arrives along the main avenue (z = CZ)
export const NB = XS2.length - 1;                      // blocks per side

/**
 * the streets: [id, from, to, width]. Side streets overshoot the boundary streets by half a street (so the corners are paved); the two avenues (index 2) run out to
 * the ring road, the main one west to the gate. The ring road is a chamfered square round the whole town (RING2).
 */
export const STREETS2 = [
  ...XS2.map((x, i) => [`city2-x${i}`, [x, i === 2 ? CZ - RING_R : ZS2[0] - 3.5], [x, i === 2 ? CZ + RING_R : ZS2.at(-1) + 3.5], i === 2 ? AVENUE_W : STREET_W]),
  ...ZS2.map((z, j) => [`city2-z${j}`, [j === 2 ? GATE2.at[0] : XS2[0] - 3.5, z], [j === 2 ? CX + RING_R : XS2.at(-1) + 3.5, z], j === 2 ? AVENUE_W : STREET_W]),
];
const R = RING_R, C = 70;
export const RING2 = [[CX - R, CZ - C], [CX - C, CZ - R], [CX + C, CZ - R], [CX + R, CZ - C], [CX + R, CZ + C], [CX + C, CZ + R], [CX - C, CZ + R], [CX - R, CZ + C]];   // (closed)

export const blockCentre = (i, j) => [(XS2[i] + XS2[i + 1]) / 2, (ZS2[j] + ZS2[j + 1]) / 2];
const FACE = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };

// kind: what it is (drives the dressing); tags: the walk-node tags at its front (the people who work there stand at them)
const SPEC0 = [
  { id: 'apt1', name: 'HARBOUR VIEW APARTMENTS', kind: 'apartment', b: [1, 1], face: 'W', lat: -8, w: 15, d: 15, h: 31, color: 0xc9b8a0, tags: ['apt', 'apt'] },
  { id: 'garage', name: 'CITY AUTO REPAIR', kind: 'garage', b: [1, 1], face: 'E', lat: 9, w: 14, d: 12, h: 6.5, color: 0x8a8f96, tags: ['garage', 'garage'] },
  { id: 'hospital', name: 'ST. MARY HOSPITAL', kind: 'hospital', b: [2, 1], face: 'S', lat: 0, w: 30, d: 16, h: 21, color: 0xe6ebee, tags: ['clinic', 'clinic', 'clinic'] },
  { id: 'police', name: 'POLICE STATION', kind: 'police', b: [3, 1], face: 'W', lat: -9, w: 14, d: 14, h: 10, color: 0x6f86a8, tags: ['station', 'station'] },
  { id: 'fire', name: 'FIRE STATION', kind: 'fire', b: [3, 1], face: 'W', lat: 9, w: 14, d: 14, h: 9, color: 0xb5473a, tags: ['firehouse', 'firehouse'] },
  { id: 'hotel', name: 'GRAND HOTEL', kind: 'hotel', b: [1, 2], face: 'E', lat: 0, w: 28, d: 18, h: 46, color: 0xd8cdb8, tags: ['hotel_door', 'reception', 'hotel_door', 'kitchen'] },
  { id: 'hall', name: 'TOWN HALL', kind: 'hall', b: [3, 2], face: 'W', lat: 0, w: 28, d: 16, h: 19, color: 0xdad3c2, tags: ['hall', 'hall', 'hall'] },
  { id: 'bank', name: 'CITY BANK', kind: 'bank', b: [3, 2], face: 'E', lat: 0, w: 12, d: 11, h: 13, color: 0x9fb0bd, tags: ['bank', 'bank'] },
  { id: 'restaurant', name: 'SPICE GARDEN RESTAURANT', kind: 'restaurant', b: [1, 3], face: 'E', lat: -9, w: 14, d: 13, h: 8, color: 0xb7593f, gap: 4, tags: ['terrace', 'kitchen', 'terrace'] },
  { id: 'bakery', name: 'GOLDEN CRUST BAKERY', kind: 'bakery', b: [1, 3], face: 'E', lat: 9, w: 12, d: 11, h: 7, color: 0xe2cfa8, gap: 4, tags: ['bakery', 'counter', 'terrace'] },
  { id: 'cafe', name: 'CAFE LUNA', kind: 'cafe', b: [1, 3], face: 'W', lat: 0, w: 10, d: 9, h: 6, color: 0x7a9a8a, gap: 4, tags: ['cafe2', 'terrace', 'kitchen'] },
  { id: 'mall', name: 'HAVEN MARKET', kind: 'mall', b: [2, 3], face: 'N', lat: 0, w: 30, d: 20, h: 14, color: 0xc7c0b2, tags: ['mall', 'counter', 'butcher'] },
  { id: 'pharmacy', name: 'PHARMACY', kind: 'pharmacy', b: [2, 3], face: 'S', lat: -8, w: 12, d: 9, h: 8, color: 0xa8d0c0, tags: ['pharmacy', 'pharmacy'] },
  { id: 'towerA', name: 'HAVEN TOWER', kind: 'tower', b: [3, 3], face: 'W', lat: 8, w: 15, d: 15, h: 41, color: 0x8fa5b5, tags: ['office2', 'office2'] },
  { id: 'towerB', name: 'MERIDIAN OFFICES', kind: 'tower', b: [3, 3], face: 'E', lat: -8, w: 14, d: 14, h: 33, color: 0xb7bec6, tags: ['office2', 'office2'] },
  { id: 'post', name: 'POST OFFICE', kind: 'post', b: [3, 3], face: 'S', lat: 0, w: 24, d: 11, h: 8.5, color: 0xd3d8dc, tags: ['post', 'post'] },
  { id: 'kiosk', name: 'FLOWER KIOSK', kind: 'kiosk', b: [2, 2], face: 'S', lat: 9, w: 6, d: 5, h: 3.6, color: 0xe8b8c8, tags: ['florist', 'counter'] },

  // ---- the expansion: 32 new buildings in the ring of 16 outer blocks (ids n_...). Their walk tags are the town's existing ones, so the working people spread out over the new districts too.
  ...[
    ['n_lotus', 'LOTUS APARTMENTS', 'apartment', [0, 0], 'S', 0, 16, 14, 28, 0xd6c3a5, ['apt', 'apt']], ['n_meridian', 'MERIDIAN LOGISTICS', 'warehouse', [0, 0], 'N', 4, 26, 15, 9, 0x9aa4ad, ['garage', 'garage']],
    ['n_school', 'GREEN VALLEY SCHOOL', 'school', [1, 0], 'E', 0, 24, 13, 9, 0xe3c46a, ['office2', 'office2']], ['n_clinic1', 'SUNRISE CLINIC', 'clinic', [1, 0], 'W', -5, 14, 11, 10, 0xe9eef0, ['clinic', 'clinic']],
    ['n_brahma', 'BRAHMAPUTRA HEIGHTS', 'apartment', [2, 0], 'S', 6, 15, 14, 36, 0xb9c4cf, ['apt', 'apt']], ['n_library', 'CITY LIBRARY', 'library', [2, 0], 'N', 0, 22, 14, 12, 0xd9cdb4, ['office2', 'post']],
    ['n_orchid', 'ORCHID TOWERS', 'tower', [3, 0], 'S', -3, 16, 15, 44, 0x8fa5b5, ['office2', 'office2']], ['n_spice', 'SPICE ROUTE DINER', 'restaurant', [3, 0], 'N', 7, 14, 12, 8, 0xc7683f, ['terrace', 'kitchen', 'terrace']],
    ['n_factory', 'NORTHGATE FACTORY', 'factory', [4, 0], 'W', 0, 28, 16, 12, 0x8a7a6a, ['garage', 'garage']], ['n_gateway', 'GATEWAY STORAGE', 'warehouse', [4, 0], 'E', 3, 24, 13, 8, 0xa9b0b6, ['garage']],
    ['biz_khan', 'KHAN RESOURCES', 'biz', [0, 1], 'E', -4, 22, 14, 6, 0xcfd6dc, ['apt', 'apt']], ['n_bakery2', 'MORNING STAR BAKERY', 'bakery', [0, 1], 'W', 5, 12, 11, 7, 0xe2cfa8, ['bakery', 'counter', 'terrace']],
    ['n_college', 'GUWAHATI COLLEGE', 'college', [0, 2], 'S', 0, 28, 15, 15, 0xc4b08a, ['office2', 'office2', 'post']], ['n_canteen', 'COLLEGE CANTEEN', 'cafe', [0, 2], 'N', 6, 11, 10, 6, 0x7a9a8a, ['cafe2', 'terrace', 'kitchen']],
    ['n_parkview', 'PARK VIEW HOTEL', 'hotel', [0, 3], 'E', 0, 26, 17, 30, 0xd8cdb8, ['hotel_door', 'reception', 'hotel_door', 'kitchen']], ['n_kamakhya', 'KAMAKHYA PHARMACY', 'pharmacy', [0, 3], 'W', -6, 12, 9, 8, 0xa8d0c0, ['pharmacy', 'pharmacy']],
    ['n_motors', 'WESTGATE MOTORS', 'garage', [0, 4], 'N', 0, 14, 12, 6.5, 0x8a8f96, ['garage', 'garage']], ['n_bus', 'SOUTH BUS STATION', 'bus', [0, 4], 'S', 2, 26, 13, 7, 0xb5bcc4, ['post', 'post']],
    ['n_sunset', 'SUNSET COURT', 'apartment', [1, 4], 'W', 0, 14, 12, 25, 0xdcc9ad, ['apt', 'apt']], ['n_cinema', 'HAVEN CINEMA', 'cinema', [1, 4], 'E', 0, 22, 14, 14, 0x6a5a7a, ['mall', 'counter']],
    ['n_court', 'DISTRICT COURT', 'court', [2, 4], 'S', 0, 26, 14, 14, 0xddd5c0, ['hall', 'hall']], ['n_unionbank', 'UNION BANK', 'bank', [2, 4], 'N', 5, 13, 11, 12, 0x9fb0bd, ['bank', 'bank']],
    ['n_eastgate', 'EASTGATE OFFICES', 'tower', [3, 4], 'W', 0, 15, 13, 38, 0xb7bec6, ['office2', 'office2']], ['n_market', 'PEOPLES MARKET', 'mall', [3, 4], 'E', 0, 26, 15, 12, 0xc7c0b2, ['mall', 'counter', 'butcher']],
    ['n_lakeside', 'LAKESIDE APARTMENTS', 'apartment', [4, 4], 'N', -4, 16, 14, 32, 0xcdbfa6, ['apt', 'apt']], ['n_fire2', 'CITY FIRE STATION 2', 'fire', [4, 4], 'S', 4, 14, 14, 9, 0xb5473a, ['firehouse', 'firehouse']],
    ['n_mercury', 'MERCURY HOTEL', 'hotel', [4, 3], 'W', 0, 24, 16, 34, 0xd2c4aa, ['hotel_door', 'reception', 'hotel_door', 'kitchen']], ['n_blueorchid', 'BLUE ORCHID RESTAURANT', 'restaurant', [4, 3], 'E', 5, 14, 12, 8, 0x4a7aa0, ['terrace', 'kitchen', 'terrace']],
    ['n_trade', 'ASSAM TRADE CENTRE', 'tower', [4, 2], 'W', 3, 15, 14, 40, 0x93a7b6, ['office2', 'office2']], ['biz_iyer', 'IYER & SONS TRADING', 'biz', [4, 2], 'E', 0, 22, 14, 6, 0xe0d3b8, ['post', 'post']],
    ['n_stluke', 'ST. LUKE HOSPITAL', 'hospital', [4, 1], 'W', 0, 26, 15, 18, 0xe6ebee, ['clinic', 'clinic', 'clinic']], ['n_police2', 'EASTERN POLICE POST', 'police', [4, 1], 'E', -4, 14, 12, 9, 0x6f86a8, ['station', 'station']],
  ].map(([id, name, kind, b, face, lat, w, d, h, color, tags]) => ({ id, name, kind, b, face, lat, w, d, h, color, tags })),
];

/**
 * Where each building stands: a block (4 x 4) has a NORTH band and a SOUTH band, each holding one or two buildings side by side (like City 1's clustered blocks).
 * id -> [block i, block j, band]. Buildings not listed here are not built.
 */
const PLACE = {
  hall: [1, 1, 'N'], cafe: [1, 1, 'S'], bakery: [1, 1, 'S'], bank: [2, 1, 'N'], post: [2, 1, 'N'], pharmacy: [2, 1, 'S'], kiosk: [2, 1, 'S'],
  hotel: [1, 2, 'N'], restaurant: [1, 2, 'S'], n_spice: [1, 2, 'S'], mall: [2, 2, 'N'], towerA: [2, 2, 'S'], towerB: [2, 2, 'S'],
  n_school: [0, 0, 'N'], apt1: [0, 0, 'S'], hospital: [1, 0, 'N'], n_library: [1, 0, 'S'], police: [2, 0, 'N'], fire: [2, 0, 'N'], garage: [2, 0, 'S'], n_factory: [3, 0, 'N'],
  n_college: [0, 1, 'N'], biz_khan: [0, 1, 'S'], n_parkview: [0, 2, 'N'], n_kamakhya: [0, 2, 'S'], n_bus: [0, 3, 'N'], n_sunset: [0, 3, 'S'], n_cinema: [0, 3, 'S'],
  n_court: [1, 3, 'N'], n_unionbank: [1, 3, 'S'], n_brahma: [1, 3, 'S'], n_eastgate: [2, 3, 'N'], n_lotus: [2, 3, 'N'], n_market: [2, 3, 'S'],
  n_mercury: [3, 3, 'N'], n_blueorchid: [3, 3, 'S'], n_trade: [3, 2, 'N'], n_orchid: [3, 2, 'N'], biz_iyer: [3, 2, 'S'], n_stluke: [3, 1, 'N'],
};
const BAND_W = 28, GAP = 1.2;
const SPEC = (() => {
  const items = SPEC0.filter((q) => PLACE[q.id]).map((q) => ({ ...q, b: [PLACE[q.id][0], PLACE[q.id][1]], face: PLACE[q.id][2], d: Math.min(q.d, q.id === 'hall' ? 16 : 14) }));
  const groups = {}; for (const q of items) (groups[`${q.b}|${q.face}`] ??= []).push(q);
  for (const g of Object.values(groups)) {
    let tot = g.reduce((t, q) => t + q.w, 0) + GAP * (g.length - 1); const k = tot > BAND_W ? BAND_W / tot : 1; for (const q of g) q.w = Math.round(q.w * k * 2) / 2;
    tot = g.reduce((t, q) => t + q.w, 0) + GAP * (g.length - 1); let u = -tot / 2;
    for (const q of g) { const c = u + q.w / 2; q.lat = q.face === 'N' ? c : -c; u += q.w + GAP; }
  }
  return items;
})();

/** every building with absolute positions: centre (cx, cz), half sizes (hx, hz), the unit normal `n` of its street side, the door and the walk nodes at the front */
export const BUILDINGS2 = SPEC.map((s) => {
  const [bx, bz] = blockCentre(...s.b), [nx, nz] = FACE[s.face], gap = s.gap ?? 2.2;
  const lx = -nz, lz = nx;                                   // along the wall
  const off = RING - gap - s.d / 2;                          // centre -> the street side
  const cx = bx + nx * off + lx * s.lat, cz = bz + nz * off + lz * s.lat;
  const front = s.tags.map((tag, k) => {
    const t = s.tags.length === 1 ? 0 : (k / (s.tags.length - 1) - 0.5) * 2, u = s.lat + t * Math.min(s.w * 0.32, 8);
    return { tag, x: bx + nx * RING + lx * u, z: bz + nz * RING + lz * u };
  });
  return {
    ...s, cx, cz, n: [nx, nz], ry: Math.atan2(nx, nz), block: [bx, bz], front, door: [cx + (nx * s.d) / 2, cz + (nz * s.d) / 2],
    hx: (nz !== 0 ? s.w : s.d) / 2, hz: (nz !== 0 ? s.d : s.w) / 2,
  };
});

export const PLAZA2 = { x: CX, z: CZ };
/** the road works yard just outside the west wall, beside the gate street */
export const WORKS2 = { x: CX - 142, z: CZ - 44 };
