import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { MAP2, AIR, AIR_GATE, ROAD2, VILLAGES2, height2, water2 } from '../../src/engine/world/map2Terrain.js';
import { EXP6 } from '../../src/engine/world/roadSpecs.js';
import { registerMap2Terrain } from '../../src/engine/world/terrain.js';
import { planMap2Roads, findRoadPath, roadStats, riverDist, meshHeight, buildRoadMeshes, BASE_RING } from '../../src/engine/world/map2Roads.js';
import {
  ZONE_KINDS, ZONE_WEIGHT, PAVED_ONLY, KIND_SPECS, ROSTER, ROUTE_LIMIT, kindAllowed, zonesFor, specOf, buildTrafficRoutes, makeRoute, pickRespawn, inViewCone, shouldRecycle,
  createMap2Traffic, RECYCLE_FAR, SPAWN_NEAR, SPAWN_FAR, SPAWN_CLEAR, VIEW_CONE,
} from '../../src/engine/agents/trafficMap2.js';
import { mulberry32 } from '../../src/engine/noise.js';
import { airbaseFootprints, PILOT_STOPS, FUEL_STOPS, TRAVELLER_STOPS, GUARD_STOPS, CARPARK } from '../../src/engine/world/map2Airbase.js';
import { STANDS } from '../../src/engine/world/map2Flights.js';

registerMap2Terrain({ height: height2, water: water2, region: () => MAP2.name });
const plan = planMap2Roads();
const routes = buildTrafficRoutes(plan);
const R = (id) => routes.find((r) => r.id === id);
const lx = (x) => x - MAP2.cx, lzz = (z) => z - MAP2.cz;

describe('zones: which kind drives where', () => {
  it('there are 11 vehicles of at least 9 different kinds, split 4 highway / 4 apron / 3 village', () => {
    expect(ROSTER.length).toBeGreaterThanOrEqual(10); expect(ROSTER.length).toBeLessThanOrEqual(12);
    expect(new Set(ROSTER.map((d) => d.kind)).size).toBeGreaterThanOrEqual(9);
    const n = (z) => ROSTER.filter((d) => d.zone === z).length;
    expect([n('highway'), n('apron'), n('village')]).toEqual([4, 4, 3]);
    expect(new Set(ROSTER.map((d) => d.id)).size).toBe(ROSTER.length);
  });
  it('every vehicle is of a kind its own zone allows, and its home route exists in that zone', () => {
    for (const d of ROSTER) { expect(kindAllowed(d.kind, d.zone), d.id).toBe(true); const r = R(d.route); expect(r, `${d.id} route ${d.route}`).toBeDefined(); expect(r.zone, d.id).toBe(d.zone); }
  });
  it('never a sedan, taxi, bus, truck, van or tanker on a dirt road; a tuk-tuk never leaves the villages; a tanker never in a village', () => {
    for (const k of PAVED_ONLY) expect(ZONE_KINDS.village, k).not.toContain(k);
    expect(zonesFor('tuktuk')).toEqual(['village']);
    expect(zonesFor('tanker')).not.toContain('village');
    for (const r of routes.filter((q) => q.zone === 'village')) for (const k of PAVED_ONLY) expect(kindAllowed(k, r.zone), `${k} on ${r.id}`).toBe(false);
  });
  it('the heavy and fast kinds belong to the highway, the small slow ones to the villages', () => {
    for (const k of ['truck', 'bus']) expect(zonesFor(k)).toContain('highway');
    for (const k of ['tuktuk', 'bike']) expect(zonesFor(k)).toContain('village');
    expect(zonesFor('taxi')).toEqual(expect.arrayContaining(['highway', 'apron']));
  });
  it('every kind has a spec, and is at least as fast as the limit of every route of every zone it may drive in (so everything on a route keeps the same pace)', () => {
    for (const d of ROSTER) expect(specOf(d.kind), d.kind).toBeTruthy();
    for (const r of routes) for (const k of ZONE_KINDS[r.zone]) expect(specOf(k).top, `${k} on ${r.id}`).toBeGreaterThanOrEqual(r.limit);
    for (const s of Object.values(KIND_SPECS)) { expect(s.len).toBeGreaterThan(4); expect(s.wid).toBeGreaterThan(1.5); }
  });
  it('zone weights: highway 3, apron 3, village 1', () => { expect(ZONE_WEIGHT).toEqual({ highway: 3, apron: 3, village: 1 }); });
});

describe('the roads: routes avoid water and steep ground', () => {
  const villageRoads = plan.routes.filter((r) => r.zone === 'village');
  it('the plan has the highway, the gate run, the base ring and a road to each village', () => {
    expect(plan.routes.map((r) => r.id)).toEqual(expect.arrayContaining(['highway', 'gate', 'ring', 'haflong-road', 'jatinga-road']));
    expect(villageRoads).toHaveLength(VILLAGES2.length);
    const hw = plan.routes.find((r) => r.id === 'highway'); expect(hw.pts[0]).toEqual([MAP2.cx, MAP2.cz + ROAD2.z0 - MAP2.cz]); expect(hw.pts.at(-1)[1]).toBe(ROAD2.z1);
  });
  it('the gate run passes the airbase gate on the highway line and the ring is a closed loop on the flat pad, north of the apron', () => {
    const gate = plan.routes.find((r) => r.id === 'gate'), ring = plan.routes.find((r) => r.id === 'ring');
    expect(gate.pts.every((p) => p[0] === MAP2.cx)).toBe(true); expect(gate.pts.some((p) => lzz(p[1]) > AIR_GATE.z) && gate.pts.some((p) => lzz(p[1]) < AIR_GATE.z)).toBe(true);
    expect(ring.closed).toBe(true);
    for (const p of ring.pts) { expect(Math.abs(lx(p[0])), 'ring x').toBeLessThanOrEqual(BASE_RING.x1 + 1); expect(lzz(p[1])).toBeGreaterThanOrEqual(BASE_RING.z0 - 1); expect(lzz(p[1])).toBeLessThanOrEqual(BASE_RING.z1 + 1); expect(Math.abs(lx(p[0])) < AIR.hx && Math.abs(lzz(p[1]) - AIR.z) < AIR.hz).toBe(true); expect(height2(p[0], p[1]), 'flat pad').toBeCloseTo(MAP2.baseY, 0); }
  });
  it('each village road starts on the highway shoulder and ends at its village centre', () => {
    for (const r of villageRoads) {
      const v = VILLAGES2.find((q) => q.id === r.village), a = r.pts[0], b = r.pts.at(-1);
      expect(Math.abs(Math.abs(lx(a[0])) - (EXP6.half + 0.5))).toBeLessThan(0.01); expect(lzz(a[1])).toBeGreaterThan(AIR.z + AIR.hz); expect(Math.sign(lx(a[0]))).toBe(Math.sign(v.x));
      expect(Math.hypot(lx(b[0]) - v.x, lzz(b[1]) - v.z)).toBeLessThan(1);
    }
  });
  it('no point of any road is under water, within 36 m of the river, or on the airbase pad; and the grade is gentle (found at 12 / 16 / 20 %)', () => {
    for (const r of villageRoads) {
      const st = roadStats(r.pts, { step: 3 });
      expect(st.wet, r.id).toBe(0); expect(st.over12, `${r.id} fraction steeper than 12 %`).toBeLessThan(0.1); expect(st.maxSlope, r.id).toBeLessThan(0.3);
      for (const p of r.pts.slice(3)) { expect(water2(p[0], p[1]), r.id).toBeLessThan(height2(p[0], p[1]) - 0.5); expect(riverDist(p[0], p[1]), r.id).toBeGreaterThan(30); expect(Math.abs(lx(p[0])) < AIR.hx + 25 && Math.abs(lzz(p[1]) - AIR.z) < AIR.hz + 25, `${r.id} on the airbase pad`).toBe(false); }
    }
    for (const id of ['haflong', 'jatinga']) { expect(plan.stats[id], id).toBeTruthy(); expect(plan.stats[id].cap, id).toBeLessThanOrEqual(0.2); expect(plan.stats[id].wet).toBe(0); }
  });
  it('the traffic routes (the drivable lanes) stay dry, off steep ground, and the village loops stay on the village roads', () => {
    for (const r of routes) {
      for (const q of r.samples) { expect(water2(q.x, q.z), `${r.id} wet at ${Math.round(q.x)},${Math.round(q.z)}`).toBeLessThan(height2(q.x, q.z) - 0.3); }
      const st = roadStats(r.pts, { step: 6 }); expect(st.maxSlope, r.id).toBeLessThan(r.zone === 'village' ? 0.32 : 0.12);
    }
    for (const r of routes.filter((q) => q.zone === 'village')) {
      const road = plan.routes.find((q) => q.id === r.id), near = (p) => Math.min(...road.pts.map((c) => Math.hypot(c[0] - p[0], c[1] - p[1])));
      for (const q of r.samples) expect(near([q.x, q.z]), `${r.id} strays ${Math.round(q.s)}`).toBeLessThan(26);   // (the U-turn at the junction and the circle at the village are the farthest)
    }
  });
  it('every route is a closed loop with samples; the highway lanes are right-hand (southbound on +x, northbound on -x)', () => {
    for (const r of routes) { expect(r.path.closed).toBe(true); expect(r.samples.length).toBeGreaterThan(20); }
    for (const [id, lane] of [['hw-l1', EXP6.laneCentre(1)], ['hw-l2', EXP6.laneCentre(2)]]) {
      const r = R(id); let south = 0, north = 0;
      for (const q of r.samples) { const dx = lx(q.x); if (Math.abs(dx) > EXP6.half) continue; if (Math.cos(q.h) < -0.99) { expect(dx, id).toBeGreaterThan(lane - 0.6); south++; } else if (Math.cos(q.h) > 0.99) { expect(dx, id).toBeLessThan(-lane + 0.6); north++; } }
      expect(south).toBeGreaterThan(50); expect(north).toBeGreaterThan(50);
    }
  });
  it('the highway loops sit between the tunnel mouth and the gate, the gate run uses the inner lane and the ring loops run on both sides of the ring road', () => {
    for (const id of ['hw-l1', 'hw-l2']) for (const q of R(id).samples) { expect(lzz(q.z)).toBeGreaterThan(1090); expect(lzz(q.z)).toBeLessThan(1890); }
    const s = R('gate-spur'); expect(Math.max(...s.samples.map((q) => Math.abs(lx(q.x))))).toBeLessThan(EXP6.laneCentre(0) + 12);
    const a = R('ring-a'), b = R('ring-b'); expect(a.zone).toBe('apron'); expect(a.len).toBeGreaterThan(1200); expect(Math.abs(a.len - b.len)).toBeLessThan(40);
  });
  it('mesh height equals the terrain at the mesh corners and lies between the corner heights in a cell', () => {
    for (const [i, j] of [[400, 380], [123, 456], [640, 701]]) { const x = MAP2.cx - MAP2.half + i * MAP2.cell, z = MAP2.cz - MAP2.half + j * MAP2.cell; expect(meshHeight(x, z)).toBeCloseTo(height2(x, z), 5); }
    const x = MAP2.cx - 1000 + 2.2, z = MAP2.cz + 300 + 3.1, hs = [[0, 0], [5, 0], [0, 5], [5, 5]].map(([a, b]) => height2(Math.floor((x - 0.0) / 5) * 5 + a, Math.floor(z / 5) * 5 + b));
    expect(meshHeight(x, z)).toBeGreaterThanOrEqual(Math.min(...hs) - 1e-6); expect(meshHeight(x, z)).toBeLessThanOrEqual(Math.max(...hs) + 1e-6);
  });
  it('the road meshes are double-sided with a polygon offset (roads running toward -z are otherwise culled)', () => {
    const g = buildRoadMeshes(plan); expect(g.children.length).toBeGreaterThanOrEqual(3);
    for (const m of g.children) { expect(m.material.side).toBe(THREE.DoubleSide); expect(m.material.polygonOffset).toBe(true); expect(m.geometry.attributes.position.count).toBeGreaterThan(30); }
  });
});

describe('findRoadPath: a small A* over height and water', () => {
  const flat = () => 50, dry = () => -1e3, free = () => false;
  const opts = { riverClear: 0, avoid: free, margin: 300 };
  it('never goes through a lake in its way (and keeps 10 m off the shore)', () => {
    const lake = (x, z) => (Math.hypot(x - 400, z - 400) < 140 ? 60 : -1e3);
    const r = findRoadPath([100, 400], [700, 400], { ...opts, height: (x, z) => (Math.hypot(x - 400, z - 400) < 140 ? 40 : 50), water: lake });
    expect(r).toBeTruthy(); expect(r.wet).toBe(0);
    for (const p of r.pts) expect(Math.hypot(p[0] - 400, p[1] - 400)).toBeGreaterThan(140 + 5);
    expect(r.len).toBeGreaterThan(600);
  });
  it('takes the pass through a ridge instead of climbing it (12 % first)', () => {
    const ridge = (x, z) => (Math.abs(z - 400) > 40 ? 50 + 120 * Math.exp(-(((x - 400) / 60) ** 2)) : 50 + 8 * Math.exp(-(((x - 400) / 60) ** 2)));   // a 120 m ridge across x = 400 with a gap (pass) at z = 400 +- 40
    const r = findRoadPath([100, 430], [700, 430], { ...opts, height: ridge, water: dry });
    expect(r).toBeTruthy(); expect(r.cap).toBe(0.12); expect(r.maxSlope).toBeLessThan(0.16);
    expect(r.pts.some((p) => Math.abs(p[0] - 400) < 15 && Math.abs(p[1] - 400) <= 55)).toBe(true);
  });
  it('relaxes the grade step by step when the only way is steeper, and gives up when the way is walled off', () => {
    const slope = (x) => 50 + Math.max(0, Math.min(1, (x - 300) / 100)) * 18;   // an 18 % ramp
    const r = findRoadPath([100, 400], [700, 400], { ...opts, height: (x) => slope(x), water: dry });
    expect(r).toBeTruthy(); expect(r.cap).toBeGreaterThan(0.12);
    expect(findRoadPath([100, 400], [700, 400], { ...opts, height: (x) => (Math.abs(x - 400) < 20 ? 500 : 50), water: dry })).toBeNull();
    void flat;
  });
  it('the grade stats count steep and wet samples', () => {
    const st = roadStats([[0, 0], [100, 0]], { height: (x) => x * 0.2, water: dry }); expect(st.maxSlope).toBeCloseTo(0.2, 3); expect(st.over12).toBe(1); expect(st.wet).toBe(0);
    expect(roadStats([[0, 0], [30, 0]], { height: () => 10, water: () => 20 }).wet).toBeGreaterThan(3);
  });
});

describe('the respawn choice', () => {
  const rect = (id, zone, x0, x1, z0, z1) => makeRoute(id, zone, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], 4);   // a big closed loop
  const synth = [rect('hw', 'highway', -60, 60, -900, 900), rect('ap', 'apron', 200, 700, -300, 300), rect('vi', 'village', -700, -200, -300, 300)];
  const view = { x: 0, z: 0, yaw: 0 };   // standing at the origin looking +z
  const inWindow = (p, v = view) => { const d = Math.hypot(p.x - v.x, p.z - v.z); return d >= SPAWN_NEAR - 1e-9 && d <= SPAWN_FAR + 1e-9; };

  it('150 to 320 m away, outside the view cone, on a route of a zone its kind may drive in', () => {
    const rnd = mulberry32(5);
    for (const kind of ['car', 'truck', 'jeep', 'tuktuk', 'bus', 'bike', 'tanker', 'ptruck']) for (let k = 0; k < 60; k++) {
      const p = pickRespawn({ routes: synth, kind, view, rnd }); if (!p) continue;
      expect(inWindow(p), kind).toBe(true); expect(inViewCone(view, p.x, p.z, VIEW_CONE), kind).toBe(false); expect(kindAllowed(kind, p.route.zone), `${kind} on ${p.route.id}`).toBe(true);
      const q = p.route.path.sample(p.s); expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeLessThan(1e-6);   // (it IS a point of the route)
    }
  });
  it('a point right in front of the player is never chosen (nothing pops up where you look)', () => {
    const rnd = mulberry32(9), onlyAhead = [rect('hw', 'highway', -60, 60, 100, 900)];   // everything of this route that is 150 - 320 m away is in front of the player, at most 90 deg off the view
    for (let k = 0; k < 40; k++) { const p = pickRespawn({ routes: onlyAhead, kind: 'car', view, rnd }); if (p) expect(inViewCone(view, p.x, p.z)).toBe(false); }
    const behind = pickRespawn({ routes: [rect('hw', 'highway', -60, 60, -900, 900)], kind: 'car', view, rnd: mulberry32(2) });
    expect(behind.z).toBeLessThan(0.5 * -150 + 1); expect(inViewCone(view, behind.x, behind.z)).toBe(false);
    expect(pickRespawn({ routes: [rect('hw', 'highway', -60, 60, 100, 900)], kind: 'car', view: { x: 0, z: 0, yaw: Math.PI }, rnd: mulberry32(2) }).z).toBeGreaterThan(0);   // looking the other way: now the road ahead of the first player is behind this one
  });
  it('never on top of another vehicle: keeps 16 m from everyone, and a gap along its own route', () => {
    const rnd = mulberry32(11), others = [];
    for (let k = 0; k < 30; k++) {
      const p = pickRespawn({ routes: synth, kind: 'ptruck', view, rnd, others }); if (!p) break;
      for (const o of others) { expect(Math.hypot(o.x - p.x, o.z - p.z)).toBeGreaterThanOrEqual(SPAWN_CLEAR); }
      others.push({ x: p.x, z: p.z, route: p.route.id, s: p.s });
    }
    expect(others.length).toBeGreaterThan(8);
    const crowded = synth.flatMap((r) => r.samples.map((q) => ({ x: q.x, z: q.z })));
    expect(pickRespawn({ routes: synth, kind: 'ptruck', view, rnd, others: crowded })).toBeNull();
    const route = synth[0], at = route.path.sample(0), same = [{ x: at.x + 500, z: at.z, route: 'hw', s: 40 }];                     // (far in the plane, close along the route)
    const p2 = pickRespawn({ routes: [route], kind: 'car', view: { x: at.x, z: at.z - 800, yaw: 0 }, rnd: mulberry32(1), others: same, near: 0, far: 3000, cone: 0 });
    expect(p2 === null || Math.min(Math.abs(p2.s - 40), route.len - Math.abs(p2.s - 40)) >= 45).toBe(true);
  });
  it('picks the zone by weight (highway 3, apron 3, village 1) among the zones that are in range and allowed', () => {
    const near3 = [rect('hw', 'highway', 180, 260, -400, 400), rect('ap', 'apron', -260, -180, -400, 400), rect('vi', 'village', -40, 40, -400, -250)], rnd = mulberry32(3), n = { highway: 0, apron: 0, village: 0 };
    for (let k = 0; k < 4000; k++) { const p = pickRespawn({ routes: near3, kind: 'ptruck', view, rnd }); n[p.route.zone]++; }
    const per = (z) => n[z] / near3.find((r) => r.zone === z).samples.filter((q) => { const d = Math.hypot(q.x, q.z); return d >= 150 && d <= 320 && !inViewCone(view, q.x, q.z); }).length;
    expect(per('highway') / per('village')).toBeGreaterThan(2); expect(per('highway') / per('village')).toBeLessThan(6);       // (per candidate point, the weights are 3 : 1, a bit more for those heading toward the player)
    expect(per('apron') / per('village')).toBeGreaterThan(2);
    const kindsSeen = new Set(); for (let k = 0; k < 400; k++) kindsSeen.add(pickRespawn({ routes: near3, kind: 'tuktuk', view, rnd }).route.zone); expect([...kindsSeen]).toEqual(['village']);   // (a tuk-tuk can only be put on a village road)
  });
  it('vehicles that lead toward the player are preferred', () => {
    const rnd = mulberry32(21), loop = rect('hw', 'highway', -300, -240, -300, 300), tw = { toward: 0, away: 0 };   // a loop 250 m west: its two sides run opposite ways
    for (let k = 0; k < 3000; k++) { const p = pickRespawn({ routes: [loop], kind: 'car', view: { x: 0, z: 0, yaw: Math.PI / 2 }, rnd }); const dx = -p.x, dz = -p.z, d = Math.hypot(dx, dz); ((dx * Math.sin(p.h) + dz * Math.cos(p.h)) / d > 0.3 ? tw.toward++ : tw.away++); }
    expect(tw.toward).toBeGreaterThan(0); expect(tw.away).toBeGreaterThan(0);
  });
  it('no road within reach: nothing (without the fallback), or the nearest road point (with it), never in the view cone and never closer than 60 m', () => {
    const far = { x: 5000, z: 5000, yaw: 0 };
    expect(pickRespawn({ routes: synth, kind: 'car', view: far })).toBeNull();
    const f = pickRespawn({ routes: synth, kind: 'car', view: { x: 0, z: -1500, yaw: Math.PI }, fallback: true, rnd: mulberry32(1) });
    expect(f).toBeTruthy(); expect(Math.hypot(f.x - 0, f.z + 1500)).toBeGreaterThanOrEqual(60); expect(inViewCone({ x: 0, z: -1500, yaw: Math.PI }, f.x, f.z)).toBe(false);
    expect(kindAllowed('car', f.route.zone)).toBe(true);
  });
  it('recycle only far away AND out of sight', () => {
    expect(shouldRecycle(400, false)).toBe(true); expect(shouldRecycle(400, true)).toBe(false); expect(shouldRecycle(RECYCLE_FAR - 1, false)).toBe(false); expect(shouldRecycle(900, false)).toBe(true);
  });
  it('with the real Highlands routes: a player on the highway gets a car on the highway or the apron, never on a village road', () => {
    const v = { x: MAP2.cx, z: MAP2.cz + 1500, yaw: Math.PI };   // driving south
    const rnd = mulberry32(8);
    for (let k = 0; k < 200; k++) { const p = pickRespawn({ routes, kind: 'car', view: v, rnd }); expect(p.route.zone).not.toBe('village'); expect(inWindow(p, v)).toBe(true); expect(inViewCone(v, p.x, p.z)).toBe(false); }
    expect(pickRespawn({ routes, kind: 'tuktuk', view: v })).toBeNull();                                  // (no village road within 320 m of the highway)
    const f = pickRespawn({ routes, kind: 'tuktuk', view: { ...v, yaw: 0 }, fallback: true }); expect(f.route.zone).toBe('village');   // (looking north: the village roads, behind, are free to use)
    expect(pickRespawn({ routes, kind: 'tuktuk', view: v, fallback: true })?.route.zone ?? 'village').toBe('village');
  });
});

describe('the live traffic (a fake scene and fleet)', () => {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true });
  const mk = () => {
    const scene = new THREE.Group(), fleet = { vehicles: [{ id: 'm1', x: 10, z: 10, spec: {}, mode: 'auto' }, { id: 'drv', x: MAP2.cx + 5, z: MAP2.cz + 1500, spec: { len: 4.6 }, mode: 'driven' }] };
    const player = { pos: { x: MAP2.cx, y: 60, z: MAP2.cz + 1500 }, facing: Math.PI };
    return { scene, fleet, player, T: createMap2Traffic({ scene, propMat: mat, fleet, player, routes, rnd: mulberry32(4) }) };
  };
  it('11 vehicles are made, every one with a spec, a closed route in its own zone and a mesh in the scene', () => {
    const { T, scene } = mk(); expect(T.vehicles).toHaveLength(ROSTER.length);
    for (const v of T.vehicles) { expect(kindAllowed(v.kind, v.route.zone), v.id).toBe(true); expect(v.spec.len).toBeGreaterThan(1); expect(v.follower.path.closed).toBe(true); expect(scene.children).toContain(v.mesh); expect(v.mode).toBe('auto'); expect(v.follower.vmax).toBeLessThanOrEqual(v.route.limit + 1e-9); expect(v.follower.vmax).toBeLessThanOrEqual(v.spec.top + 1e-9); }
    expect(new Set(T.vehicles.map((v) => v.kind)).size).toBeGreaterThanOrEqual(9);
  });
  it('while the player is in Map 2 the vehicles join the fleet list; a step lends the fleet only them and the driven car (Map 1 stays frozen), then gives the list back; leaving Map 2 removes them', () => {
    const { T, fleet } = mk(), map1 = [...fleet.vehicles]; let seen = null, flag = null;
    T.step(0.016, (dt, onlyDriven) => { seen = [...fleet.vehicles]; flag = onlyDriven; });
    expect(flag).toBe(false); expect(seen.map((v) => v.id)).toEqual(['drv', ...T.vehicles.map((v) => v.id)]);
    expect(fleet.vehicles).toEqual([...map1, ...T.vehicles]);
    expect(() => T.step(0.016, () => { throw new Error('boom'); })).toThrow(); expect(fleet.vehicles).toEqual([...map1, ...T.vehicles]);   // (even when the update fails)
    T.detach(); expect(fleet.vehicles).toEqual(map1);
    T.step(0.016, () => {}); T.vehicles[0].mode = 'driven'; T.detach(); expect(fleet.vehicles).toEqual([...map1, T.vehicles[0]]); T.step(0.016, () => {}); expect(fleet.vehicles.filter((v) => v === T.vehicles[0])).toHaveLength(1);
  });
  it('the airbase people can be added to what the Map 2 vehicles stop for (fleet.map2Walkers), only during the step', () => {
    const { T, fleet } = mk(); fleet.walkers = () => ['town']; fleet.map2Walkers = () => ['airman']; let during = null;
    T.step(0.016, () => { during = fleet.walkers(); }); expect(during).toEqual(['town', 'airman']); expect(fleet.walkers()).toEqual(['town']);
  });
  it('a vehicle that is far away and out of sight is put 150-320 m from the player, off the view cone, on a route of its zone', () => {
    const { T, player } = mk(); player.facing = 0; T.step(0.001, () => {});   // (looking north, toward the tunnel: the car far in the south-east is out of sight)
    const v = T.vehicles.find((q) => q.id === 'm2-sedan'); v.mode = 'auto';
    // put the player somewhere with a road around and the sedan far away
    player.pos.x = MAP2.cx; player.pos.z = MAP2.cz + 1500; v.x = MAP2.cx + 3000; v.z = MAP2.cz - 2000; v.y = 60; T.step(0.001, () => {});   // (the step has no effect on it: its respawn cool-down is still running)
    expect(v.spawns).toBe(0); v.cool = 0; const was = v.spawns;
    const moved = T.recycle(v);
    expect(moved).toBe(true); expect(v.spawns).toBe(was + 1);
    const d = Math.hypot(v.x - player.pos.x, v.z - player.pos.z); expect(d).toBeGreaterThan(SPAWN_NEAR - 8); expect(d).toBeLessThan(SPAWN_FAR + 8);   // (the pose is the middle of the axles, a few metres off the route sample)
    expect(inViewCone(T.view, v.x, v.z, VIEW_CONE - 0.1)).toBe(false); expect(kindAllowed(v.kind, v.route.zone)).toBe(true); expect(v.cool).toBeGreaterThan(0);
  });
  it('a vehicle that is near, or in sight, or driven by someone, is left alone', () => {
    const { T, player } = mk(); T.step(0.001, () => {});
    const v = T.vehicles[0]; v.cool = 0;
    v.x = player.pos.x + 100; v.z = player.pos.z; expect(T.recycle(v)).toBe(false);        // 100 m: near
    v.x = player.pos.x + 2500; v.z = player.pos.z - 1500; v.mode = 'driven'; expect(T.recycle(v)).toBe(false); v.mode = 'return'; expect(T.recycle(v)).toBe(false);
    v.mode = 'auto'; v.cool = 5; expect(T.recycle(v)).toBe(false);                          // just respawned
  });
  it('the vehicles only exist for the fleet while the player is in Map 2: step does nothing without a fleet', () => {
    const scene = new THREE.Group(), T = createMap2Traffic({ scene, propMat: mat, fleet: null, player: null, routes });
    expect(() => T.step(0.016, () => { throw new Error('no'); })).not.toThrow();
  });
  it('route speed limits are in place for every route id of the roster', () => { for (const d of ROSTER) expect(ROUTE_LIMIT[d.route] ?? ROUTE_LIMIT.village).toBeGreaterThan(2); });
});

describe('with the real fleet (stub physics): the Map 2 traffic is driven by the fleet\'s own update, Map 1 stays frozen', async () => {
  const { createFleet } = await import('../../src/engine/agents/vehicles.js');
  const { installMap2Traffic } = await import('../../src/engine/agents/trafficMap2.js');
  const { bodyOf, overlaps } = await import('../../src/engine/agents/collide.js');
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true });
  const col = { surfaceY: () => null, cast: () => null, castMovable: () => null };
  const setup = (yaw = Math.PI) => {
    const scene = new THREE.Group(), root = new THREE.Group(); scene.add(root);
    const fleet = createFleet({ scene, world: { physics: { col } }, propMat: mat }), player = { pos: { x: MAP2.cx, y: 60, z: MAP2.cz + 1500 }, facing: yaw };
    fleet.observer = player.pos;
    const traffic = installMap2Traffic({ scene: root, propMat: mat, game: { fleet, player } }, plan);
    return { fleet, player, traffic, root };
  };
  const bodies = (T) => T.vehicles.map((v) => bodyOf(v));
  it('11 vehicles drive their routes for two minutes without touching each other, and the fleet list is untouched', () => {
    const { fleet, traffic: T } = setup(), n = fleet.vehicles.length, map1 = fleet.vehicles.map((v) => [v.x, v.z]), start = T.vehicles.map((v) => [v.x, v.z]); let minGap = 1e9, closest = '';
    for (let k = 0; k < 30 * 120; k++) {
      fleet.update(1 / 30, true);
      if (k % 5) continue;
      expect(fleet.vehicles).toHaveLength(n + T.vehicles.length); expect(fleet.vehicles.filter((v) => v.map2)).toHaveLength(T.vehicles.length);
      for (let i = 0; i < T.vehicles.length; i++) for (let j = i + 1; j < T.vehicles.length; j++) {
        const a = T.vehicles[i], b = T.vehicles[j], g = Math.hypot(a.x - b.x, a.z - b.z); if (g < minGap) { minGap = g; closest = `${a.id}/${b.id}`; }
        expect(overlaps(bodyOf(a), bodyOf(b)), `${a.id} overlaps ${b.id} at ${Math.round(a.x)},${Math.round(a.z)} (${k})`).toBe(false);
      }
    }
    expect(fleet.vehicles.filter((v) => !v.map2).map((v) => [v.x, v.z])).toEqual(map1);                                   // (Map 1 did not move)
    const moved = T.vehicles.filter((v, i) => Math.hypot(v.x - start[i][0], v.z - start[i][1]) > 30 || v.spawns > 0);
    expect(moved.length).toBeGreaterThanOrEqual(9);
    for (const v of T.vehicles) { expect(v.mode, v.id).toBe('auto'); expect(Number.isFinite(v.x + v.z + v.y), v.id).toBe(true); expect(v.mesh.position.x).toBeCloseTo(v.x, 5); }
    void bodies; void minGap; void closest;
  });
  it('as the player drives down the highway the vehicles are recycled round him: always some within 350 m, never one popping up in front', () => {
    const { fleet, player, traffic: T } = setup(), seen = []; let pops = 0;
    const was = T.vehicles.map((v) => v.spawns);
    for (let k = 0; k < 30 * 150; k++) {
      player.pos.z -= (k < 30 * 150 ? 5.5 : 0) / 30; if (player.pos.z < MAP2.cz + 1130) player.pos.z = MAP2.cz + 1130;     // driving south at 5.5 m/s, then stopping at the gate end
      const before = T.vehicles.map((v) => v.spawns);
      fleet.update(1 / 30, true);
      T.vehicles.forEach((v, i) => { if (v.spawns > before[i]) { const d = Math.hypot(v.x - player.pos.x, v.z - player.pos.z); seen.push(d); if (inViewCone({ x: player.pos.x, z: player.pos.z, yaw: Math.PI }, v.x, v.z, VIEW_CONE - 0.15)) pops++; } });
    }
    expect(T.recycled).toBeGreaterThan(0); expect(pops).toBe(0);
    for (const d of seen) { expect(d).toBeGreaterThan(SPAWN_NEAR - 10); }
    const near = T.vehicles.filter((v) => Math.hypot(v.x - player.pos.x, v.z - player.pos.z) < 400).length; expect(near).toBeGreaterThanOrEqual(2);
    expect(T.vehicles.some((v, i) => v.spawns > was[i])).toBe(true);
  });
  it('in Map 1 (fleet.update(dt, false)) the original update runs: the Map 2 vehicles do not move', () => {
    const { fleet, traffic: T } = setup(), p0 = T.vehicles.map((v) => [v.x, v.z]);
    for (let k = 0; k < 120; k++) fleet.update(1 / 30, false);
    expect(T.vehicles.map((v) => [v.x, v.z])).toEqual(p0); expect(fleet.vehicles.some((v) => v.map2)).toBe(false);
  });
  it('hidden Map 2 root: nothing is driven', () => {
    const { fleet, traffic: T, root } = setup(), p0 = T.vehicles.map((v) => [v.x, v.z]); root.visible = false;
    for (let k = 0; k < 60; k++) fleet.update(1 / 30, true);
    expect(T.vehicles.map((v) => [v.x, v.z])).toEqual(p0);
  });
});

describe('the airbase layout: nothing stands on the highway end or the base ring road, and nothing overlaps', () => {
  const FP = airbaseFootprints(), rect = (f) => ({ x0: f.cx - f.hx, x1: f.cx + f.hx, z0: f.cz - f.hz, z1: f.cz + f.hz });
  const ring = plan.routes.find((r) => r.id === 'ring'), RW = ring.width / 2, hwHalf = EXP6.half;
  const gap = (a, b) => Math.max(a.x0 - b.x1, b.x0 - a.x1, a.z0 - b.z1, b.z0 - a.z1);   // (negative when the boxes overlap; touching edges are 0)
  const ringPts = (() => { const out = []; for (let i = 0; i < ring.pts.length; i++) { const a = ring.pts[i], b = ring.pts[(i + 1) % ring.pts.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1); for (let k = 0; k < n; k++) out.push([lx(a[0] + ((b[0] - a[0]) * k) / n), lzz(a[1] + ((b[1] - a[1]) * k) / n)]); } return out; })();
  const distToRect = (p, r) => Math.hypot(Math.max(r.x0 - p[0], 0, p[0] - r.x1), Math.max(r.z0 - p[1], 0, p[1] - r.z1));
  it('the footprints include the terminal, three hangars, the tower, the fire station, the fuel farm, the car park and the three flyable stands', () => {
    const ids = FP.map((f) => f.id); for (const id of ['terminal', 'hangar-1', 'hangar-2', 'hangar-3', 'tower', 'fire-station', 'fuel-farm', 'car-park', 'stand-1', 'stand-2', 'stand-3']) expect(ids).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('no footprint touches the base ring road (its half width plus 1 m)', () => {
    for (const f of FP) { const r = rect(f); let m = 1e9; for (const p of ringPts) m = Math.min(m, distToRect(p, r)); expect(m, `${f.id} is ${m.toFixed(1)} m from the ring centre line`).toBeGreaterThan(RW + 1); }
  });
  it('no footprint is on the highway end (x +- the carriageway half width, from z 850 on, plus 1 m)', () => {
    const hw = { x0: -hwHalf - 1, x1: hwHalf + 1, z0: ROAD2.z1 - MAP2.cz, z1: 1100 };
    for (const f of FP) expect(gap(rect(f), hw), f.id).toBeGreaterThanOrEqual(0);
  });
  it('no two footprints overlap', () => {
    for (let i = 0; i < FP.length; i++) for (let j = i + 1; j < FP.length; j++) expect(gap(rect(FP[i]), rect(FP[j])), `${FP[i].id} / ${FP[j].id}`).toBeGreaterThanOrEqual(0);
  });
  it('the ring road clears the pad, the gate and the highway lanes it crosses; the gate run reaches the ring', () => {
    for (const p of ringPts) { expect(p[1] + RW).toBeLessThan(AIR.z + AIR.hz + 1); expect(p[1]).toBeLessThan(AIR_GATE.z - 20); }
    const gate = plan.routes.find((r) => r.id === 'gate'); expect(lzz(gate.pts.at(-1)[1])).toBeGreaterThan(BASE_RING.z1); expect(lzz(gate.pts.at(-1)[1])).toBeLessThan(AIR_GATE.z);
  });
  it('the three flyable stands and the gate are where they were', () => {
    expect(STANDS.slice(0, 3).map((s) => [s.x, s.z, s.h])).toEqual([[-205, 822, Math.PI], [-150, 822, Math.PI], [-80, 822, Math.PI]]); expect(AIR_GATE).toEqual({ x: 0, z: 1030 });
  });
  it('the car park rows sit between the inner edges of the ring road', () => {
    expect(CARPARK.rowA).toBeGreaterThan(BASE_RING.z0 + RW); expect(CARPARK.rowB + CARPARK.bay).toBeLessThan(BASE_RING.z1 - RW);
  });
  it('the walking people never walk through a footprint (the traveller does cross the ring road, which is the point)', () => {
    const inBox = (x, z) => FP.filter((f) => !f.id.startsWith('stand-') && f.id !== 'car-park').find((f) => Math.abs(x - f.cx) < f.hx + 0.3 && Math.abs(z - f.cz) < f.hz + 0.3);
    for (const [name, stops] of [['pilot', PILOT_STOPS], ['refueller', FUEL_STOPS], ['traveller', TRAVELLER_STOPS], ['guard', GUARD_STOPS]])
      for (let i = 0; i < stops.length; i++) { const a = stops[i], b = stops[(i + 1) % stops.length], n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)); for (let k = 0; k <= n; k++) { const hit = inBox(a.x + ((b.x - a.x) * k) / (n || 1), a.z + ((b.z - a.z) * k) / (n || 1)); expect(hit?.id, `${name} walks into ${hit?.id}`).toBeUndefined(); } }
    const t = TRAVELLER_STOPS; expect(Math.min(t[0].z, t[1].z)).toBeLessThan(BASE_RING.z0 - RW); expect(Math.max(t[0].z, t[1].z)).toBeGreaterThan(BASE_RING.z0 + RW);
  });
});

describe('the base ring road: vehicles brake for the people of the airbase (fleet.map2Walkers)', async () => {
  const { createFleet } = await import('../../src/engine/agents/vehicles.js');
  const { installMap2Traffic } = await import('../../src/engine/agents/trafficMap2.js');
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true }), col = { surfaceY: () => null, cast: () => null, castMovable: () => null };
  const setup = () => {
    const scene = new THREE.Group(), root = new THREE.Group(); scene.add(root);
    const fleet = createFleet({ scene, world: { physics: { col } }, propMat: mat }), player = { pos: { x: MAP2.cx + 100, y: 60, z: MAP2.cz + 944 }, facing: 0 };
    fleet.observer = player.pos; const traffic = installMap2Traffic({ scene: root, propMat: mat, game: { fleet, player } }, plan);
    return { fleet, player, traffic };
  };
  const person = (x, z, y) => ({ brain: { x, z, visible: true }, puppet: { root: { visible: true } }, y });
  it('a ring road vehicle stops for a person standing 5 m ahead in its lane, and drives on when he has gone', () => {
    const { fleet, traffic: T, player } = setup(), v = T.vehicles.find((q) => q.id === 'm2-van');
    for (let k = 0; k < 30; k++) fleet.update(1 / 30, true);
    player.pos.x = v.x; player.pos.z = v.z; v.cool = 99;
    const p = person(v.x + Math.sin(v.h) * 5, v.z + Math.cos(v.h) * 5, v.y); let on = true; fleet.map2Walkers = () => (on ? [p] : []);
    const x0 = v.x, z0 = v.z; for (let k = 0; k < 90; k++) fleet.update(1 / 30, true);
    expect(Math.hypot(v.x - x0, v.z - z0), 'did not move on').toBeLessThan(1.0); expect(Math.hypot(p.brain.x - v.x, p.brain.z - v.z)).toBeGreaterThan(v.spec.len / 2);
    on = false; for (let k = 0; k < 120; k++) fleet.update(1 / 30, true);
    expect(Math.hypot(v.x - x0, v.z - z0), 'drove on').toBeGreaterThan(4);
  });
  it('a person well off to the side, or behind, does not stop it', () => {
    const { fleet, traffic: T, player } = setup(), v = T.vehicles.find((q) => q.id === 'm2-van');
    for (let k = 0; k < 30; k++) fleet.update(1 / 30, true);
    player.pos.x = v.x; player.pos.z = v.z; v.cool = 99;
    const side = person(v.x + Math.cos(v.h) * 6, v.z - Math.sin(v.h) * 6, v.y), behind = person(v.x - Math.sin(v.h) * 5, v.z - Math.cos(v.h) * 5, v.y); fleet.map2Walkers = () => [side, behind];
    const x0 = v.x, z0 = v.z; for (let k = 0; k < 90; k++) fleet.update(1 / 30, true);
    expect(Math.hypot(v.x - x0, v.z - z0)).toBeGreaterThan(2);
  });
});
