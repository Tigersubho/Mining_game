import { signMesh } from './textures.js';
import { lamp } from './props.js';
import { EXPRESSWAY_ROUTE } from './layout.js';
import { EXPRESSWAY } from './highways.js';

/**
 * THE EXPRESSWAY'S ROADSIDE: on the west side of the expressway, a service road runs beside it (joined to it by a junction at each end: world/layout.js) and a
 * series of the buildings you find along a real highway stand on its far side, on a levelled plain: fuel stops, restaurants and dhabas, a motel and an inn, a
 * truck stop with parked lorries, shops, a tyre and repair garage; billboards stand between the two roads, lamps line the service road, cars stand in the car parks.
 * Everything is boxes in the shared batches, with solid colliders. All the buildings face the service road (east).
 */
const WALL = [0xe8e0cc, 0xd8c9a8, 0xc9d3d8, 0xe0d0b8, 0xdfe3e6], ROOFC = [0x9a4a32, 0x5a6a78, 0x7a3f2f, 0x4a5a4a], CARC = [0xc0392b, 0x2471a3, 0xf4d03f, 0xecf0f1, 0x2c3e50, 0x27ae60, 0xe67e22, 0x7f8c8d];
const KINDS = ['fuel', 'diner', 'motel', 'mart', 'truckstop', 'dhaba', 'inn', 'garage', 'fuel', 'diner', 'mart', 'dhaba', 'truckstop', 'motel', 'diner', 'garage'];
const NAMES = { fuel: ['HIGHWAY FUEL', 'INDIAN PETROL', 'EXPRESS FUEL'], diner: ['EXPRESS DINER', 'ROAD GRILL', 'MILE 40 CAFE'], motel: ['SLEEP EASY MOTEL', 'HIGHWAY LODGE'], mart: ['TRAVELLERS MART', 'EXPRESS STORE'], truckstop: ['TRUCKERS REST', 'SHER-E-PUNJAB TRUCK STOP'], dhaba: ['PUNJABI DHABA', 'KAMAT DHABA'], inn: ['HIGHLANDS INN', 'EXPRESSWAY HOTEL'], garage: ['TYRE & REPAIR', 'ROADSIDE GARAGE'] };
export const ROADSIDE = { sites: [] };

export function buildExpresswaySide(ctx) {
  const svc = EXPRESSWAY_ROUTE.service; if (!svc) return;
  const { col, scene } = ctx, B = ctx.b.city, G = ctx.glow, Y = EXPRESSWAY.h[0], sx = EXPRESSWAY_ROUTE.serviceX;
  const zA = svc.pts[0][1] + 70, zB = svc.pts.at(-1)[1] - 30;
  let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const FRONT = sx - 4 - 13;                                                      // the buildings' front: beyond the service road's edge and a car park
  const solid = (x, z, w, d, h, color, y0 = 0) => { B.box(x, Y + y0 + h / 2, z, w, h, d, color); col.addBox(x, z, w / 2, d / 2, 0, Y + y0 - 0.1, Y + y0 + h); };
  const lot = (z0, z1, x0, x1, c = 0x3b3d42) => { ctx.flats.road.rect(x0, z0, x1, z1, Y + 0.06, c); for (let z = z0 + 3; z < z1 - 1; z += 3.4) ctx.flats.mark.rect(x0 + 0.3, z - 0.05, x0 + 5.2, z + 0.05, Y + 0.08, 0xece8d8); };
  const car = (x, z, ry = 0) => { const c = CARC[Math.floor(rnd() * CARC.length)], ex = ry ? 1.9 : 4.4, ez = ry ? 4.4 : 1.9; B.box(x, Y + 0.65, z, ex, 0.8, ez, c); B.box(x, Y + 1.3, z, ry ? 1.6 : 2.3, 0.6, ry ? 2.3 : 1.6, 0x9fb3c4); col.addBox(x, z, ex / 2, ez / 2, 0, Y, Y + 1.6); };
  const sign = (lines, w, h, x, y, z, ry, bg, border = '#ffffff') => { const m = signMesh(lines, w, h, { w: 1024, h: Math.round(1024 * h / w), bg, border }); m.position.set(x, Y + y, z); m.rotation.y = ry; scene.add(m); };
  const glassFront = (x, z, w, h) => { for (let k = 0; k < Math.floor(w / 3.2); k++) G.box(x + 0.05, Y + h * 0.5, z - w / 2 + 1.6 + k * 3.2, 0.06, h * 0.5, 2.2, 0x6fb3d4); };

  const kinds = []; for (let z = zA, k = 0; z < zB; k++) { const kind = KINDS[k % KINDS.length], d = { fuel: 30, diner: 26, motel: 40, mart: 24, truckstop: 44, dhaba: 24, inn: 34, garage: 26 }[kind]; kinds.push({ kind, z: z + d / 2, d }); z += d + 12 + rnd() * 10; }
  kinds.forEach(({ kind, z, d }, i) => {
    const name = NAMES[kind][i % NAMES[kind].length], wall = WALL[i % WALL.length], roof = ROOFC[i % ROOFC.length]; ROADSIDE.sites.push({ kind, name, x: FRONT, z });
    lot(z - d / 2, z + d / 2, FRONT, sx - 4.2);                                                  // the car park between the building and the service road
    const car0 = Math.floor(rnd() * 3) + 1; for (let k = 0; k < car0; k++) car(FRONT + 6 + rnd() * 3, z - d / 2 + 6 + k * 7 + rnd() * 3, 1);
    if (kind === 'fuel') {
      solid(FRONT - 7, z - 6, 12, 9, 4.2, wall); B.box(FRONT - 7, Y + 4.4, z - 6, 13, 0.3, 10, roof); glassFront(FRONT - 1, z - 6, 9, 3.5);                                                    // the shop
      B.box(FRONT + 4, Y + 5.2, z + 5, 15, 0.4, 11, 0xe8e8e8); B.box(FRONT + 4, Y + 5.55, z + 5, 15.2, 0.15, 11.2, 0xc42a1a);                                                           // the canopy
      for (const px of [FRONT - 2, FRONT + 10]) for (const pz of [z, z + 10]) { B.box(px, Y + 2.6, pz, 0.5, 5.2, 0.5, 0xdadada); col.addBox(px, pz, 0.25, 0.25, 0, Y, Y + 5.2); }
      for (const pz of [z + 2, z + 8]) for (const px of [FRONT + 1.5, FRONT + 6.5]) { solid(px, pz, 0.9, 0.9, 1.7, 0xc42a1a); G.box(px, Y + 1.3, pz, 0.7, 0.35, 0.05, 0x7fe3a0); }          // the pumps
      B.cyl(FRONT + 14, Y + 6, z - 8, 0.2, 0.25, 12, 0x8b95a0, 6); sign([{ text: name, size: 100, color: '#ffffff' }, { text: 'PETROL · DIESEL · 24 HRS', size: 44, color: '#ffe14a' }], 6.5, 2.4, FRONT + 13.6, 12.5, z - 8, Math.PI / 2, '#c42a1a');
    } else if (kind === 'diner' || kind === 'dhaba') {
      const dh = kind === 'dhaba', w = dh ? 14 : 22, h = dh ? 3.8 : 5.2;
      solid(FRONT - w / 2 - 1, z, w, d - 8, h, dh ? 0xc9a96b : wall); B.box(FRONT - w / 2 - 1, Y + h + 0.2, z, w + 1.2, 0.4, d - 7, dh ? 0x9aa4ad : roof); glassFront(FRONT - 1.1, z, d - 10, h - 0.6);
      if (dh) { for (let k = 0; k < 5; k++) { B.box(FRONT + 1.5, Y + 0.45, z - 8 + k * 4, 2.2, 0.15, 1.2, 0x8a6a45); B.box(FRONT + 1.5, Y + 0.2, z - 8 + k * 4, 2.0, 0.4, 1.0, 0x5a3a20); } B.box(FRONT + 1.5, Y + 3.6, z, 0.2, 0.2, d - 9, 0x4a3a28); for (let k = 0; k < 9; k++) G.box(FRONT + 1.5, Y + 3.4, z - 8 + k * 2, 0.25, 0.25, 0.25, 0xffd27a); }
      else for (let k = 0; k < 4; k++) { B.box(FRONT + 2.5, Y + 0.75, z - 7 + k * 4.5, 1.4, 0.08, 1.4, 0xf0ece0); B.box(FRONT + 2.5, Y + 0.38, z - 7 + k * 4.5, 0.12, 0.76, 0.12, 0x555a60); }
      sign([{ text: name, size: 112, color: '#ffffff' }, { text: dh ? 'DAL · ROTI · CHAI' : 'MEALS · TEA · SNACKS', size: 48, color: '#ffe14a' }], 8, 2.2, FRONT - w - 1.2 + w, Y + h + 2.3 - Y, z, Math.PI / 2, dh ? '#8a3a1a' : '#4a1f14', '#ff9a4a');
    } else if (kind === 'motel') {
      solid(FRONT - 5, z, 9, d - 4, 3.4, wall); solid(FRONT - 5, z, 9, d - 4, 3.0, wall, 3.4); B.box(FRONT - 5, Y + 6.6, z, 9.6, 0.4, d - 3, roof);
      for (let k = 0; k < 7; k++) { B.box(FRONT - 0.4, Y + 1.1, z - d / 2 + 4 + k * 4.6, 0.12, 2.1, 1.1, 0x3a2a1c); B.box(FRONT - 0.4, Y + 4.5, z - d / 2 + 4 + k * 4.6, 0.12, 2.1, 1.1, 0x3a2a1c); G.box(FRONT - 0.4, Y + 1.8, z - d / 2 + 4 + k * 4.6 + 1.8, 0.06, 0.8, 1.0, 0x6fb3d4); }
      B.box(FRONT + 0.3, Y + 3.4, z, 2.2, 0.2, d - 4, 0xb9b6ac); sign([{ text: name, size: 110, color: '#ffffff' }, { text: 'ROOMS · A/C · PARKING', size: 46, color: '#ffe14a' }], 7, 2.2, FRONT + 0.6, 8.6, z, Math.PI / 2, '#1d3a5a');
    } else if (kind === 'inn') {
      solid(FRONT - 8, z, 15, d - 6, 12, wall); B.box(FRONT - 8, Y + 12.3, z, 16, 0.6, d - 5, roof); for (let r = 0; r < 3; r++) for (let k = 0; k < 5; k++) G.box(FRONT + 0.0, Y + 2.2 + r * 3.6, z - d / 2 + 5 + k * 5, 0.06, 1.6, 2.0, 0x6fb3d4);
      B.box(FRONT + 2, Y + 3.8, z, 5, 0.3, 9, 0x7a7770); for (const pz of [z - 4, z + 4]) { B.box(FRONT + 3.5, Y + 1.9, pz, 0.4, 3.8, 0.4, 0xe8e0cc); col.addBox(FRONT + 3.5, pz, 0.2, 0.2, 0, Y, Y + 3.8); }
      sign([{ text: name, size: 110, color: '#ffffff' }, { text: 'RESTAURANT · BANQUET · ROOMS', size: 44, color: '#f0d9a0' }], 9, 2.4, FRONT + 0.5, 13.6, z, Math.PI / 2, '#14523c');
    } else if (kind === 'mart') {
      solid(FRONT - 8, z, 14, d - 8, 4.6, wall); B.box(FRONT - 8, Y + 4.8, z, 15, 0.4, d - 7, roof); glassFront(FRONT - 1.1, z, d - 11, 3.8); B.box(FRONT + 0.2, Y + 3.6, z, 1.6, 0.3, d - 9, 0x2f6f9f);
      sign([{ text: name, size: 110, color: '#ffffff' }, { text: 'SNACKS · WATER · MAPS', size: 46, color: '#ffe14a' }], 7, 2, FRONT + 0.5, 6.6, z, Math.PI / 2, '#1d5f9a');
    } else if (kind === 'garage') {
      solid(FRONT - 7, z, 12, d - 8, 5, 0x9aa4ad); B.box(FRONT - 7, Y + 5.2, z, 13, 0.4, d - 7, 0x4a5058); for (let k = 0; k < 3; k++) B.box(FRONT - 0.9, Y + 1.8, z - 6 + k * 6, 0.1, 3.4, 4.4, 0xc9cdd1);
      for (let k = 0; k < 6; k++) { B.cyl(FRONT + 3 + (k % 3) * 1.4, Y + 0.35 + Math.floor(k / 3) * 0.7, z + 7, 0.6, 0.6, 0.5, 0x1c1c1c, 10, 0, 0, Math.PI / 2); }
      sign([{ text: name, size: 110, color: '#ffffff' }, { text: 'PUNCTURE · ALIGNMENT · WELDING', size: 42, color: '#ffe14a' }], 7, 2, FRONT + 0.5, 7, z, Math.PI / 2, '#2a2f38', '#ffb02e');
    } else if (kind === 'truckstop') {
      solid(FRONT - 8, z - 10, 14, 14, 4.6, wall); B.box(FRONT - 8, Y + 4.8, z - 10, 15, 0.4, 15, roof); glassFront(FRONT - 1.1, z - 10, 10, 3.8);
      for (let k = 0; k < 4; k++) { const tz = z - 2 + k * 8, w = 9 + (k % 2); solid(FRONT + 7, tz, 3.0, w, 3.3, k % 2 ? 0x2471a3 : 0xc0392b, 0.6); solid(FRONT + 7, tz + w / 2 + 1.2, 2.6, 2.4, 2.6, 0x2c3e50, 0.4); for (const dz of [-3, 0, 3]) B.cyl(FRONT + 5.6, Y + 0.5, tz + dz, 0.5, 0.5, 0.4, 0x1c1c1c, 8, 0, 0, Math.PI / 2); }
      sign([{ text: name, size: 100, color: '#ffffff' }, { text: 'FOOD · SHOWERS · PARKING', size: 44, color: '#ffe14a' }], 8, 2.4, FRONT + 0.5, 7, z - 10, Math.PI / 2, '#7a2f1a', '#ffb02e');
    }
    if (rnd() < 0.8) for (const lz of [z - d / 2 + 2, z + d / 2 - 2]) lamp(B, G, col, sx - 5.2, lz, Y, { h: 7, arm: 1.6, ry: -Math.PI / 2 });                 // lamps along the front
  });
  // lamps along the service road (east side) and billboards between it and the expressway, facing the traffic
  for (let z = zA - 40; z < zB + 40; z += 38) lamp(B, G, col, sx + 5.2, z, Y, { h: 8, arm: 1.6, ry: Math.PI / 2 });
  const ADS = [['MEHTA METALS', 'MINERALS · ALLOYS · SUPPLY', '#8a1f2b'], ['D’SOUZA INDUSTRIES', 'HEAVY INDUSTRY', '#1d5f9a'], ['IYER & SONS TRADING', 'ORE TRADERS SINCE 1962', '#1d5a38'], ['KHAN RESOURCES', 'EXPLORATION · EXTRACTION', '#2a2f38'], ['HIGHLANDS TUNNEL', 'WELCOME TO THE HIGHLANDS', '#0f4f5a'], ['AORVIS', 'GEOPHYSICAL SURVEYS', '#0a3a5a'], ['ATS MINING', 'WE DIG DEEPER', '#7a3a10']];
  for (let z = zA + 20, k = 0; z < zB; z += 120, k++) { const bx = sx + 24, [t, sub, bg] = ADS[k % ADS.length]; for (const dz of [-6, 6]) { B.box(bx, Y + 4.5, z + dz, 0.5, 9, 0.5, 0x6f7a84); col.addBox(bx, z + dz, 0.25, 0.25, 0, Y, Y + 9); } sign([{ text: t, size: 120, color: '#ffffff' }, { text: sub, size: 52, color: '#ffe14a' }], 14, 5.5, bx + 0.4, 9.4, z, Math.PI / 2, bg); }
}
