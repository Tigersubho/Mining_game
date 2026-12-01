import * as THREE from 'three';
import { Batch, Flats } from './batch.js';
import { MAP2, SEA, BEACH2 } from './map2Terrain.js';
import { createSiteLights } from './map2Rig.js';

/**
 * THE BEACH SETTLEMENT of the Highlands (Map 2): the shore base for the oil rig, on the levelled platform BEACH2 (terrain: map2Terrain.js) right where the pier to the rig starts.
 *   - the PIER ROAD (gravel) runs along x = SEA.oil.x from the pier head north through the settlement
 *   - three small OFFICES (prefab cabins with a veranda step, lit windows, an air-conditioner) west of the road
 *   - a car park east of the road with six static parked cars and painted bays
 *   - the WORKER CAMP further west: four bunk cabins, four tents, a mess tent, a fire pit, a washing line, a flagpole and lamp posts
 * Everything is axis-aligned and solid (colliders), added from map2Features.js `addMap2Features`. Local coordinates are relative to the map centre.
 */
const CX = MAP2.cx, CZ = MAP2.cz, Y = BEACH2.y;
const X = (lx) => CX + lx, Z = (lz) => CZ + lz;
const ROAD_X = SEA.oil.x;                                                           // the pier road (and the pier) run along this line

/** a pitched roof prism: ridge along local x, base on y = 0 */
function prism(w, d, h) {
  const x = w / 2, z = d / 2, A = [-x, 0, -z], B = [x, 0, -z], C = [x, 0, z], D = [-x, 0, z], E = [-x, h, 0], F = [x, h, 0], p = [];
  for (const t of [[D, C, F], [D, F, E], [B, A, E], [B, E, F], [C, B, F], [A, D, E]]) for (const v of t) p.push(...v);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
}

/** the tiny parked car (the same look as the airbase car park): x, z centre, ry heading (0 = nose +z) */
function car(b, x, z, ry, c) {
  const co = Math.cos(ry), si = Math.sin(ry), tr = (u, y, v) => [x + co * u + si * v, Y + y, z - si * u + co * v];
  const bx = (u, y, v, w, h, d, col, r = 0) => { const p = tr(u, y, v); b.box(p[0], p[1], p[2], w, h, d, col, ry + r); };
  bx(0, 0.7, 0, 1.8, 0.7, 4.3, c); bx(0, 1.3, -0.2, 1.6, 0.6, 2.2, 0x25323d); bx(0, 1.65, -0.2, 1.5, 0.08, 2.0, c);
  bx(0, 0.75, 2.16, 1.5, 0.3, 0.05, 0xfff2cc); bx(0, 0.75, -2.16, 1.5, 0.3, 0.05, 0xb03a2e);
  for (const sx of [-1, 1]) for (const zz of [1.35, -1.35]) { const p = tr(sx * 0.9, 0.33, zz); b.cyl(p[0], p[1], p[2], 0.33, 0.33, 0.24, 0x15181b, 8, ry, 0, Math.PI / 2); }
}

export function addBeachSettlement(ctx) {
  const b = new Batch(), G = ctx.shop ?? ctx.glow, col = ctx.col, F = new Flats(), lamps = [];
  const Lt = createSiteLights(ctx), N = Lt.N;                                                                // N: lamp heads / door lamps (lit from evening, dark by day); G: lit windows (the shop window material when there is one)
  const pool = (x, y, z, o) => ctx.lamps?.add({ x: X(x), y, z: Z(z), color: 0xffe2a8, intensity: 24, range: 9, onAt: 0.1, size: 1.8, prio: 2.1, ...o });   // local x z, world y
  const flat = (x0, z0, x1, z1, c, dy = 0) => F.rect(X(x0), Z(z0), X(x1), Z(z1), Y + 0.1 + dy, c);
  const solid = (x, z, hx, hz, h, y0 = Y - 0.5) => col.addBox(X(x), Z(z), hx, hz, 0, y0, Y + h);

  // ---- ground: the gravel road, a gravel yard in front of the offices, the car park with its bays, the camp's trodden earth
  flat(ROAD_X - 5, -1432, ROAD_X + 5, -1285, 0x8a8478);
  flat(-330, -1400, -257, -1318, 0x9a9486, 0.01);                                       // the office yard
  flat(-244, -1396, -168, -1322, 0x4a4d52, 0.01);                                       // the car park (asphalt)
  for (let x = -240; x <= -172; x += 3.6) { flat(x, -1356, x + 0.15, -1336, 0xe8e8e0, 0.03); flat(x, -1384, x + 0.15, -1364, 0xe8e8e0, 0.03); }
  flat(-244, -1363, -168, -1357.4, 0x3a3d42, 0.02);                                     // (the lane between the rows)
  flat(-424, -1405, -336, -1296, 0x8d7a58, 0.01);                                       // the camp

  // ---- three offices west of the road, doors to the east (towards the road)
  const office = (cx, cz, sx, sz, h, wall, roof, n) => {
    const y0 = Y + 0.55;
    b.box(X(cx), Y + 0.3, Z(cz), sx + 0.4, 0.6, sz + 0.4, 0x6f6a5e);                                     // the plinth
    b.box(X(cx), y0 + h / 2, Z(cz), sx, h, sz, wall);                                                    // walls
    b.box(X(cx), y0 + h + 0.12, Z(cz), sx + 0.6, 0.24, sz + 0.6, roof);                                  // flat roof with an overhang
    b.box(X(cx + sx / 2 + 0.04), y0 + 1.05, Z(cz), 0.08, 2.1, 1.0, 0x5a3a22);                            // the door
    for (const k of [-1, 1]) if (sz > 7 || k > 0) { const wz = cz + k * sz * 0.3; b.box(X(cx + sx / 2 + 0.03), y0 + 1.5, Z(wz), 0.06, 1.0, 1.5, 0x2a2f36); G.box(X(cx + sx / 2 + 0.07), y0 + 1.5, Z(wz), 0.04, 0.82, 1.32, 0xffe6a0); }
    b.box(X(cx + sx / 2 + 1.0), Y + 0.3, Z(cz), 1.6, 0.6, 2.4, 0x8a8478);                                // the entrance step (0.6 m: walkable)
    N.box(X(cx + sx / 2 + 0.2), y0 + 2.45, Z(cz + 0.9), 0.18, 0.22, 0.3, 0xfff0c0); pool(cx + sx / 2 + 0.6, y0 + 2.35, cz + 0.9, { intensity: 30, range: 11 });   // the door lamp
    pool(cx + sx / 2 + 0.8, y0 + 1.5, cz - sz * 0.3, { color: 0xffd9a0, intensity: 22, range: 9, size: 2.8, prio: 2.4 });                                      // the glow of the lit windows
    b.box(X(cx - 1), y0 + h + 0.6, Z(cz + sz * 0.25), 1.6, 0.9, 0.9, 0xc9cdd1);                          // air-conditioner on the roof
    b.box(X(cx - sx / 2 - 0.05), y0 + h * 0.62, Z(cz), 0.04, 0.5, Math.min(5, sz * 0.7), n);              // a coloured band of the company on the back
    solid(cx, cz, sx / 2 + 0.2, sz / 2 + 0.2, 0.55 + h + 0.3);
    solid(cx + sx / 2 + 1.0, cz, 0.8, 1.2, 0.6);
  };
  office(-300, -1332, 14, 6.2, 2.7, 0xe3e0d4, 0x8f979d, 0x2f6f9f);                                      // the site office
  office(-300, -1356, 11, 5.6, 2.7, 0xd9d4c2, 0x7d868d, 0xd9a21b);                                       // logistics / crew change
  office(-300, -1380, 9, 5.2, 2.7, 0xe8e5da, 0x8f979d, 0xb03a2e);                                        // safety and first aid (a red cross)
  b.box(X(-295.4), Y + 0.55 + 2.3, Z(-1380), 0.04, 0.9, 0.3, 0xffffff); b.box(X(-295.4), Y + 0.55 + 2.3, Z(-1380), 0.04, 0.3, 0.9, 0xffffff);
  // a boardwalk along the doors, a bench, a notice board
  b.box(X(-287), Y + 0.12, Z(-1356), 2.0, 0.1, 62, 0x7a5a30);
  b.box(X(-272), Y + 0.5, Z(-1344), 0.5, 0.1, 2.2, 0x8a5a2a); b.box(X(-272), Y + 0.25, Z(-1344), 0.4, 0.5, 0.15, 0x5a4332); solid(-272, -1344, 0.3, 1.1, 0.6);
  b.box(X(-266), Y + 1.5, Z(-1370), 0.15, 1.0, 2.0, 0x4a6d86); for (const dz of [-0.9, 0.9]) b.cyl(X(-266), Y + 0.75, Z(-1370 + dz), 0.06, 0.06, 1.5, 0x6f767d, 5); solid(-266, -1370, 0.15, 1.1, 2);

  // ---- the car park: six static cars
  const COL = [0xb03a2e, 0x2e5f8a, 0xe8e8e2, 0x2a2a2e, 0x8a8f94, 0xd9a21b];
  const spots = [[-232, -1346, 0], [-222, -1346, 0.05], [-208, -1346, 0], [-228, -1374, Math.PI], [-215, -1374, Math.PI], [-190, -1374, Math.PI - 0.05]];
  spots.forEach(([x, z, ry], i) => { car(b, X(x), Z(z), ry, COL[i % COL.length]); col.addBox(X(x), Z(z), 1.0, 2.3, 0, Y - 0.5, Y + 1.8); });
  b.box(X(-206), Y + 1.4, Z(-1326.5), 6.0, 2.8, 2.6, 0xe9ecef);                                       // a small white site minibus
  b.box(X(-206), Y + 1.9, Z(-1325.1), 5.8, 0.7, 0.05, 0x25323d); b.box(X(-206), Y + 0.35, Z(-1326.5), 6.0, 0.5, 2.6, 0x2f6f9f);
  for (const dx of [-2, 2]) for (const dz of [-1.3, 1.3]) b.cyl(X(-206 + dx), Y + 0.45, Z(-1326.5 + dz), 0.45, 0.45, 0.3, 0x15181b, 8, 0, Math.PI / 2, 0);
  col.addBox(X(-206), Z(-1326.5), 3.0, 1.3, 0, Y - 0.5, Y + 2.9);
  for (const x of [-244, -170]) for (const z of [-1396, -1322]) lamps.push([x, z]);                // the car park's lamp posts

  // ---- the worker camp: bunk cabins, tents, a mess tent
  const hut = (cx, cz, sx, sz, wall, roof) => {
    b.box(X(cx), Y + 0.25, Z(cz), sx + 0.3, 0.5, sz + 0.3, 0x6f6a5e); b.box(X(cx), Y + 0.5 + 1.2, Z(cz), sx, 2.4, sz, wall);
    b.geo(prism(sx + 0.8, sz + 0.8, 1.2), X(cx), Y + 2.9, Z(cz), roof, 0);
    b.box(X(cx + sx / 2 + 0.03), Y + 1.55, Z(cz + 0.6), 0.06, 2.0, 0.9, 0x5a3a22); b.box(X(cx + sx / 2 + 0.03), Y + 1.7, Z(cz - 1.0), 0.06, 0.8, 0.9, 0x2a2f36); G.box(X(cx + sx / 2 + 0.06), Y + 1.7, Z(cz - 1.0), 0.04, 0.64, 0.74, 0xffe0a0);
    b.box(X(cx + sx / 2 + 0.7), Y + 0.25, Z(cz + 0.6), 1.2, 0.5, 1.4, 0x8a8478);
    N.box(X(cx + sx / 2 + 0.2), Y + 2.7, Z(cz + 1.5), 0.16, 0.2, 0.26, 0xffe9b0); pool(cx + sx / 2 + 0.6, Y + 2.6, cz + 1.5, { color: 0xffd090, intensity: 16, range: 8, size: 1.6, prio: 2.2, onAt: 0.12, flick: 0.05 });   // the porch lamp
    solid(cx, cz, sx / 2 + 0.2, sz / 2 + 0.2, 3.2); solid(cx + sx / 2 + 0.7, cz + 0.6, 0.6, 0.7, 0.5);
  };
  [[-380, -1316], [-380, -1336], [-380, -1356], [-380, -1376]].forEach(([x, z], i) => hut(x, z, 5.2, 3.8, [0xc9b98a, 0x9fb09a, 0xb8a090, 0xa8b4bc][i], [0x7a5a40, 0x5f6b66, 0x8a4a3a, 0x4f5d6b][i]));
  const tent = (x, z, r, c) => { b.cone(X(x), Y + r * 0.55, Z(z), r, r * 1.1, c, 4, Math.PI / 4); b.box(X(x), Y + 0.5, Z(z + r * 0.62), r * 0.5, 0.9, 0.05, 0x2a2a28); col.addCircle(X(x), Z(z), r * 0.8, Y - 0.5, Y + r * 1.0); };
  tent(-408, -1312, 2.6, 0xd9a21b); tent(-408, -1332, 2.6, 0x5f8a5a); tent(-408, -1352, 2.6, 0xb8c4cc); tent(-408, -1372, 2.6, 0xc4623a);
  // the mess tent (a big canvas marquee with open sides), tables and benches
  const mx = -352, mz = -1296 - 0;                                                                   // (north edge of the camp: kept inside the yard)
  void mx; void mz;
  b.box(X(-360), Y + 2.4, Z(-1392), 10, 0.15, 7.5, 0xe8e0c8); b.geo(prism(10.6, 8.2, 1.6), X(-360), Y + 2.47, Z(-1392), 0xd8cfae, 0);
  for (const dx of [-4.8, 4.8]) for (const dz of [-3.6, 3.6]) b.cyl(X(-360 + dx), Y + 1.2, Z(-1392 + dz), 0.08, 0.08, 2.4, 0x6f767d, 5);
  for (const dz of [-1.6, 1.6]) { b.box(X(-360), Y + 0.8, Z(-1392 + dz), 7.0, 0.1, 1.0, 0x8a6a40); for (const dx of [-3, 3]) b.box(X(-360 + dx), Y + 0.4, Z(-1392 + dz), 0.12, 0.8, 0.8, 0x5a4332); }
  for (const dx of [-3, 3]) { N.box(X(-360 + dx), Y + 2.2, Z(-1392), 0.3, 0.3, 0.3, 0xffe6a8); pool(-360 + dx, Y + 2.1, -1392, { color: 0xffd9a0, intensity: 38, range: 12, size: 4.2, prio: 1.6, onAt: 0.08 }); }   // the mess tent glows from inside
  col.addBox(X(-360), Z(-1392), 3.6, 0.6, 0, Y - 0.5, Y + 1.0); solid(-360, -1393.6, 3.6, 0.5, 1.0); solid(-360, -1390.4, 3.6, 0.5, 1.0);
  // the fire pit with log seats, a washing line, a water tank, the flagpole
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; b.sph(X(-396 + Math.cos(a) * 1.1), Y + 0.15, Z(-1392 + Math.sin(a) * 1.1), 0.28, 0x6f6a5e, 1, 0.6, 1, 0); }
  Lt.fire(X(-396), Y + 0.05, Z(-1392), 1.7, 1.4);                                                                    // flame cones (small embers by day) ...
  pool(-396, Y + 1.0, -1392, { color: 0xff8a2a, intensity: 110, range: 22, onAt: 0.02, size: 6, prio: 0.7, flick: 0.28, ph: 1.7 });   // ... and a flickering pooled light that warms the camp
  for (const a of [0, 2.1, 4.2]) b.cyl(X(-396 + Math.cos(a) * 2.6), Y + 0.25, Z(-1392 + Math.sin(a) * 2.6), 0.22, 0.22, 1.6, 0x5a4332, 6, 0, Math.PI / 2, a);
  for (const dx of [-5, 5]) b.cyl(X(-370 + dx), Y + 1.5, Z(-1300), 0.05, 0.05, 3, 0x6f767d, 5); b.box(X(-370), Y + 2.9, Z(-1300), 10, 0.02, 0.02, 0xdddddd);
  [0xe85a4a, 0xf2c230, 0x4a7ab0, 0xffffff, 0x6aa04a].forEach((c, i) => b.box(X(-374 + i * 2), Y + 2.35, Z(-1300), 0.8, 0.9, 0.04, c));
  for (let i = 0; i < 6; i++) { const lx = -374.8 + i * 1.8; N.box(X(lx), Y + 2.82, Z(-1299.8), 0.16, 0.2, 0.16, [0xffd070, 0xff9a6a][i % 2]); pool(lx, Y + 2.8, -1299.8, { color: 0xffc27a, intensity: 6, range: 5, size: 1.1, prio: 3, onAt: 0.12, flick: 0.1 }); }   // the lantern string
  b.cyl(X(-418), Y + 1.5, Z(-1300), 1.2, 1.2, 3, 0x3f6a8a, 10); b.cyl(X(-418), Y + 3.1, Z(-1300), 1.3, 0.3, 0.3, 0x2f5a7a, 10); col.addCircle(X(-418), Z(-1300), 1.3, Y - 0.5, Y + 3.2);
  b.cyl(X(-340), Y + 4, Z(-1306), 0.08, 0.14, 8, 0xdddddd, 6); b.box(X(-339), Y + 7.2, Z(-1306), 1.6, 1.0, 0.03, 0xf2c200); col.addCircle(X(-340), Z(-1306), 0.2, Y - 0.5, Y + 8);
  for (const [x, z] of [[-340, -1400], [-424, -1400], [-424, -1300], [-340, -1300]]) lamps.push([x, z]);

  // ---- the entrance gate to the pier: a boom barrier and a sign board
  b.box(X(ROAD_X - 5.5), Y + 0.7, Z(-1424), 0.5, 1.4, 0.5, 0xd9a21b); b.box(X(ROAD_X - 2.0), Y + 1.1, Z(-1424), 4.6, 0.12, 0.12, 0xb03a2e); b.box(X(ROAD_X + 5.5), Y + 0.7, Z(-1424), 0.5, 1.4, 0.5, 0xd9a21b);
  b.box(X(ROAD_X + 7), Y + 1.7, Z(-1424), 0.2, 2.0, 3.6, 0x1f3a52); N.box(X(ROAD_X + 7.12), Y + 2.2, Z(-1424), 0.06, 0.4, 3.0, 0xffd23f);
  for (const [x, z] of lamps) { b.cyl(X(x), Y + 4, Z(z), 0.1, 0.14, 8, 0x6f767d, 6); b.box(X(x), Y + 8.1, Z(z), 1.3, 0.14, 0.5, 0x6f767d); N.box(X(x), Y + 8.0, Z(z), 1.1, 0.1, 0.4, 0xfff1c4); pool(x, Y + 7.8, z, { color: 0xfff1d0, intensity: 120, range: 30, size: 4, prio: 1, onAt: 0.05 }); col.addCircle(X(x), Z(z), 0.2, Y - 0.5, Y + 8); }
  // the gate: a floodlight over the pier road entrance, bollard lights, the red lamp on the boom and the lit sign
  b.cyl(X(ROAD_X + 9), Y + 4.5, Z(-1418), 0.1, 0.14, 9, 0x6f767d, 6); b.box(X(ROAD_X + 8), Y + 9.0, Z(-1418.5), 2.4, 0.14, 0.7, 0x6f767d); N.box(X(ROAD_X + 7.8), Y + 8.9, Z(-1418.5), 2.0, 0.1, 0.5, 0xfff1c4);
  pool(ROAD_X + 7.6, Y + 8.7, -1420, { color: 0xfff1d0, intensity: 170, range: 34, size: 4.4, prio: 0.9, onAt: 0.05 });
  for (const [x, z] of [[-4, -1418], [4, -1418], [-4, -1430], [4, -1430]]) { b.cyl(X(ROAD_X + x), Y + 0.4, Z(z), 0.13, 0.13, 0.8, 0xd9a21b, 6); N.box(X(ROAD_X + x), Y + 0.85, Z(z), 0.22, 0.12, 0.22, 0xffb74a); }
  N.box(X(ROAD_X - 4.4), Y + 1.2, Z(-1424), 0.2, 0.2, 0.2, 0xff3030); pool(ROAD_X - 4.4, Y + 1.3, -1424, { color: 0xff3a2a, intensity: 10, range: 6, size: 1.4, prio: 2.5, onAt: 0.08 });
  Lt.finish();

  const m = b.build(ctx.propMat); if (m) ctx.scene.add(m);
  const fm = F.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); if (fm) { fm.castShadow = false; ctx.scene.add(fm); }
  return { offices: 3, cars: spots.length + 1, cabins: 4, tents: 4 };
}
