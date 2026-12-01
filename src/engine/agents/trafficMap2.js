import * as THREE from 'three';
import { makePath, offsetPoints, chaikin } from './path.js';
import { Follower } from './follower.js';
import { SPECS } from './drive.js';
import { createVehicleModel } from './vehicleModels.js';
import { Batch } from '../world/batch.js';
import { heightAt } from '../world/terrain.js';
import { MAP2 } from '../world/map2Terrain.js';
import { EXP6, AIRROAD } from '../world/roadSpecs.js';

/**
 * MAP 2 TRAFFIC: 11 vehicles of different kinds on the Highlands' roads, which feel like many more because they are RECYCLED: a vehicle that is far from the player and out of
 * sight is taken off the road and put back on a road point 150 - 320 m from the player, outside the view cone, heading along its lane. They obey the same rules as Map 1's
 * road vehicles: they ARE the same kind of object (v.follower on a closed route, v.mode 'auto'), driven by the fleet's own update (vehicles.js guardAuto: yield with collide.js
 * mustYield, go round a stopped car, stop for walkers and for the player's own vehicle, ground height, wheel rig), so nothing about collision is duplicated here.
 *
 * ZONES (each vehicle drives only the routes of a zone its kind belongs to - never a sedan or a taxi on a dirt road, never a tuk-tuk on the highway):
 *   highway  the 6-lane expressway (lanes 1 and 2; lane 0, the inner one, belongs to the gate)       weight 3
 *   apron    the gate run (inner lane, from just north of the gate down to the base) and the base ring road   weight 3
 *   village  the two-lane roads to HAFLONG and JATINGA (asphalt, gravel, dirt) with a turn-around circle   weight 1
 * Everything here that does not need three.js or the fleet (rules, routes, the respawn choice) is pure and tested (tests/unit/trafficMap2.test.js).
 */
export const ZONE_WEIGHT = { highway: 3, apron: 3, village: 1 };
/** which kinds may drive in which zone (an unknown pairing is a bug: tests check the dirt rules) */
export const ZONE_KINDS = {
  highway: ['truck', 'bus', 'car', 'taxi', 'ptruck', 'van', 'tanker', 'bike'],
  apron: ['taxi', 'car', 'bus', 'tanker', 'van', 'ptruck', 'jeep'],
  village: ['tuktuk', 'bike', 'jeep', 'ptruck'],
};
export const kindAllowed = (kind, zone) => !!ZONE_KINDS[zone]?.includes(kind);
export const zonesFor = (kind) => Object.keys(ZONE_KINDS).filter((z) => kindAllowed(kind, z));
/** kinds that must never be on a dirt / gravel road */
export const PAVED_ONLY = ['car', 'taxi', 'bus', 'truck', 'van', 'tanker'];

/** the kinds the base fleet does not have (drive.js SPECS has no bus, truck, tanker or van): every top speed is at least the highest route limit that applies to it */
export const KIND_SPECS = {
  bus: { name: 'Bus', top: 6.0, boost: 6.0, accel: 5, turn: 1.2, cruise: 5.0, len: 9.6, wid: 2.6 },
  truck: { name: 'Cargo truck', top: 5.8, boost: 5.8, accel: 5, turn: 1.2, cruise: 4.8, len: 8.4, wid: 2.6 },
  tanker: { name: 'Fuel tanker', top: 5.0, boost: 5.0, accel: 4.5, turn: 1.2, cruise: 4.2, len: 8.6, wid: 2.6 },
  van: { name: 'Airport van', top: 6.2, boost: 6.2, accel: 7, turn: 1.6, cruise: 5.2, len: 5.4, wid: 2.2 },
};
export const specOf = (kind) => KIND_SPECS[kind] ?? SPECS[kind];

/** the speed limit of every route (m/s). All the kinds allowed on a route have a top speed at least this high, so everything on a route drives the same speed and never runs into the one in front */
export const ROUTE_LIMIT = { 'hw-l1': 5.0, 'hw-l2': 4.6, 'gate-spur': 3.8, 'ring-a': 3.4, 'ring-b': 3.4, village: 3.4 };
export const limitOf = (id) => ROUTE_LIMIT[id] ?? ROUTE_LIMIT.village;

/** the 11 vehicles: kind, home zone, home route, where on it they start (0..1), body colour */
export const ROSTER = [
  { id: 'm2-truck', kind: 'truck', zone: 'highway', route: 'hw-l2', phase: 0.12, color: 0xb23a2e },
  { id: 'm2-bus', kind: 'bus', zone: 'highway', route: 'hw-l2', phase: 0.58, color: 0x2f8f5b },
  { id: 'm2-pickup', kind: 'ptruck', zone: 'highway', route: 'hw-l1', phase: 0.3, color: 0x2471a3 },
  { id: 'm2-sedan', kind: 'car', zone: 'highway', route: 'hw-l1', phase: 0.8, color: 0xe5e8ea },
  { id: 'm2-taxi', kind: 'taxi', zone: 'apron', route: 'gate-spur', phase: 0.4 },
  { id: 'm2-tanker', kind: 'tanker', zone: 'apron', route: 'ring-a', phase: 0.1 },
  { id: 'm2-van', kind: 'van', zone: 'apron', route: 'ring-b', phase: 0.2 },
  { id: 'm2-patrol', kind: 'jeep', zone: 'apron', route: 'ring-b', phase: 0.7 },
  { id: 'm2-tuktuk', kind: 'tuktuk', zone: 'village', route: 'haflong-road', phase: 0.2, color: 0x3a9a6a },
  { id: 'm2-farmjeep', kind: 'jeep', zone: 'village', route: 'haflong-road', phase: 0.65, color: 0xb59a5a },
  { id: 'm2-bike', kind: 'bike', zone: 'village', route: 'jatinga-road', phase: 0.35, color: 0x1f6fb5 },
];

// ---------------------------------------------------------------- the traffic routes (closed loops)
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const unit = (a, b) => { const l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const lz = (p) => p[1] - MAP2.cz;

/** a closed route from a centre line: right-hand lane out, a U-turn, right-hand lane back, a U-turn (the way Map 1's out-and-back routes are made) */
export function outAndBackLoop(c, lane, e = lane + 4) {
  const out = offsetPoints(c, lane), back = offsetPoints([...c].reverse(), lane);
  const dEnd = unit(c.at(-2), c.at(-1)), dStart = unit(c[1], c[0]);
  const cap1 = [[out.at(-1)[0] + dEnd[0] * e, out.at(-1)[1] + dEnd[1] * e], [back[0][0] + dEnd[0] * e, back[0][1] + dEnd[1] * e]];
  const cap0 = [[back.at(-1)[0] + dStart[0] * e, back.at(-1)[1] + dStart[1] * e], [out[0][0] + dStart[0] * e, out[0][1] + dStart[1] * e]];
  return chaikin([...out, ...cap1, ...back, ...cap0], true, 2);
}
/** the same for a village road: instead of a U-turn the route runs once round a turn-around circle of radius R at the village (right-hand traffic, anticlockwise) */
export function villageLoop(c, lane, R = 9, e = 6) {
  // the centre line ends at the village centre: stop R metres short, circle round the centre, and come back
  let cut = c.length - 1, acc = 0; while (cut > 1 && acc < R) { acc += dist(c[cut], c[cut - 1]); cut--; }
  const cc = c.slice(0, cut + 1), end = cc.at(-1), d = unit(cc.at(-2), end), w = [-d[1], d[0]], C = [end[0] + d[0] * R, end[1] + d[1] * R];
  const out = offsetPoints(cc, lane), back = offsetPoints([...cc].reverse(), lane), Rc = Math.hypot(R, lane), delta = Math.atan2(lane, R), a0 = Math.PI - delta, a1 = -Math.PI + delta;
  const arc = [], n = Math.max(8, Math.ceil(((a0 - a1) * Rc) / 3));
  for (let k = 0; k <= n; k++) { const a = a0 + ((a1 - a0) * k) / n; arc.push([C[0] + Rc * (Math.cos(a) * d[0] + Math.sin(a) * w[0]), C[1] + Rc * (Math.cos(a) * d[1] + Math.sin(a) * w[1])]); }
  const dStart = unit(cc[1], cc[0]);
  const cap0 = [[back.at(-1)[0] + dStart[0] * e, back.at(-1)[1] + dStart[1] * e], [out[0][0] + dStart[0] * e, out[0][1] + dStart[1] * e]];
  return chaikin([...out, ...arc.slice(1, -1), ...back, ...cap0], true, 1);
}

/** a route object the traffic can use: { id, zone, limit, pts, path, len, samples: [{ s, x, z, h }] every 6 m } */
export function makeRoute(id, zone, pts, limit = limitOf(id), step = 6) {
  const path = makePath(pts, true), samples = [];
  for (let s = 0; s < path.len; s += step) { const q = path.sample(s); samples.push({ s, x: q.x, z: q.z, h: q.h }); }
  return { id, zone, limit, pts, path, len: path.len, samples };
}

/** all the traffic routes from the road plan (map2Roads.planMap2Roads()): [{ id, zone, limit, pts (closed loop), path, len, samples }] */
export function buildTrafficRoutes(plan) {
  const out = [], by = (id) => plan.routes.find((r) => r.id === id);
  const hw = by('highway'), gate = by('gate'), ring = by('ring'), lane = plan.baseRing?.lane ?? 3;
  if (hw) {
    const c = hw.pts.filter((p) => lz(p) <= 1860 && lz(p) >= 1115);                                    // (the highway between the tunnel mouth and the gate: the gate end is the airbase's)
    out.push(makeRoute('hw-l1', 'highway', outAndBackLoop(c, EXP6.laneCentre(1))), makeRoute('hw-l2', 'highway', outAndBackLoop(c, EXP6.laneCentre(2))));
  }
  if (gate) out.push(makeRoute('gate-spur', 'apron', outAndBackLoop(gate.pts, AIRROAD.laneCentre(0), 9)));   // (the base access road's lane)
  if (ring) out.push(makeRoute('ring-a', 'apron', offsetPoints(ring.pts, lane, true)), makeRoute('ring-b', 'apron', offsetPoints([...ring.pts].reverse(), lane, true)));
  for (const r of plan.routes) if (r.zone === 'village') out.push(makeRoute(r.id, 'village', villageLoop(r.pts, 1.9, plan.villages.find((v) => v.id === r.village)?.turn?.R ?? 9)));
  return out;
}

// ---------------------------------------------------------------- the respawn choice (pure)
/** the view cone: is the point (x, z) inside `half` radians of the view direction (yaw: 0 = +z, as everywhere) seen from `view` = { x, z, yaw }? */
export function inViewCone(view, x, z, half = 1.1) {
  const dx = x - view.x, dz = z - view.z, d = Math.hypot(dx, dz); if (d < 1e-6) return true;
  return (dx * Math.sin(view.yaw) + dz * Math.cos(view.yaw)) / d > Math.cos(half);
}
export const RECYCLE_FAR = 350, SPAWN_NEAR = 150, SPAWN_FAR = 320, SPAWN_CLEAR = 16, SPAWN_GAP_S = 45, VIEW_CONE = 1.1;
/** should this vehicle be taken off the road? (far from the player, and out of sight) */
export const shouldRecycle = (d, visible, far = RECYCLE_FAR) => d > far && !visible;

/**
 * Where to put a recycled vehicle: a point on a route of a zone its kind may drive in, `near`..`far` metres from the player, outside the view cone, clear of every other vehicle
 * (`others`: [{ x, z, route?, s? }]; the same route needs a gap along it too). Zones are chosen by weight (highway 3, apron 3, village 1), points that lead TOWARD the player are
 * twice as likely (the vehicle comes to you). Returns { route, s, x, z, h } or null. With `fallback` and nothing in the window, the nearest allowed point (outside the cone, at
 * least 60 m away) is returned instead, so vehicles gather near the player even when no road is close.
 */
export function pickRespawn({ routes, kind, view, others = [], rnd = Math.random, near = SPAWN_NEAR, far = SPAWN_FAR, cone = VIEW_CONE, clear = SPAWN_CLEAR, gapS = SPAWN_GAP_S, fallback = false, visible = null, weights = ZONE_WEIGHT }) {
  let best = null, bestKey = -1, near2 = null, nearD = 1e18;
  for (const r of routes) {
    if (!kindAllowed(kind, r.zone)) continue;
    const wz = weights[r.zone] ?? 1;
    for (const q of r.samples) {
      const dx = q.x - view.x, dz = q.z - view.z, d = Math.hypot(dx, dz);
      const inWin = d >= near && d <= far;
      if (!inWin && !(fallback && d >= 60 && d < nearD)) continue;
      if (inViewCone(view, q.x, q.z, cone) || (visible && visible(q.x, q.z))) continue;
      let ok = true;
      for (const o of others) {
        if (Math.hypot(o.x - q.x, o.z - q.z) < clear) { ok = false; break; }
        if (o.route === r.id && o.s !== undefined) { const ds = Math.abs(o.s - q.s), dd = Math.min(ds, r.len - ds); if (dd < gapS) { ok = false; break; } }
      }
      if (!ok) continue;
      if (inWin) {
        const toward = (-dx * Math.sin(q.h) - dz * Math.cos(q.h)) / (d || 1) > 0.3 ? 2 : 1, w = wz * toward, key = Math.pow(rnd(), 1 / w);   // (weighted random choice: the largest of rnd^(1/w))
        if (key > bestKey) { bestKey = key; best = { route: r, s: q.s, x: q.x, z: q.z, h: q.h }; }
      } else if (d < nearD) { nearD = d; near2 = { route: r, s: q.s, x: q.x, z: q.z, h: q.h }; }
    }
  }
  return best ?? (fallback ? near2 : null);
}

// ---------------------------------------------------------------- models for the kinds the base fleet lacks
const wheel = (b, x, y, z, r = 0.45, w = 0.3) => b.cyl(x, y, z, r, r, w, 0x1c1c1c, 10, 0, 0, Math.PI / 2);
const GLASS = 0x22303c;
const CUSTOM = {
  bus(b, c = 0x2f8f5b) {
    b.box(0, 2.0, 0, 2.5, 2.7, 9.4, c); b.box(0, 2.55, 0, 2.54, 0.9, 8.2, GLASS); b.box(0, 3.42, 0, 2.3, 0.12, 9.2, 0xe8e8e0);
    b.box(0, 2.4, 4.72, 2.2, 1.2, 0.06, GLASS); b.box(0, 1.2, 0, 2.54, 0.22, 9.42, 0xf2f2f2); b.box(0, 0.7, 4.72, 2.0, 0.3, 0.1, 0x333333); b.box(0, 0.7, -4.72, 2.0, 0.3, 0.1, 0x333333);
    for (const sz of [-3.2, 3.0]) for (const sx of [-1.2, 1.2]) wheel(b, sx, 0.5, sz, 0.5, 0.34);
  },
  truck(b, c = 0xb23a2e) {
    b.box(0, 0.8, 0, 2.2, 0.3, 8.0, 0x333333); b.box(0, 1.9, 3.0, 2.4, 1.9, 2.0, c); b.box(0, 2.35, 3.98, 2.1, 0.8, 0.06, GLASS); b.box(0, 2.9, 3.0, 2.2, 0.1, 1.8, 0xe8e8e0);
    b.box(0, 2.25, -1.4, 2.5, 2.4, 5.2, 0xe8e6df); b.box(0, 3.5, -1.4, 2.4, 0.08, 5.0, 0xc9ced3); b.box(0, 0.62, 4.0, 2.3, 0.3, 0.25, 0x333333);
    for (const sz of [3.0, -1.2, -3.2]) for (const sx of [-1.1, 1.1]) wheel(b, sx, 0.55, sz, 0.55, 0.36);
  },
  tanker(b, c = 0xd35400) {
    b.box(0, 0.8, 0, 2.2, 0.3, 8.2, 0x333333); b.box(0, 1.9, 3.1, 2.4, 1.9, 2.0, c); b.box(0, 2.35, 4.08, 2.1, 0.8, 0.06, GLASS);
    b.cyl(0, 2.15, -1.3, 1.25, 1.25, 5.8, 0xdfe3e6, 14, 0, Math.PI / 2, 0); b.cyl(0, 2.15, -1.3, 1.28, 1.28, 0.5, 0xc0392b, 14, 0, Math.PI / 2, 0); b.box(0, 3.45, -1.3, 0.8, 0.25, 0.8, 0x999999);
    for (const sz of [3.1, -1.8, -3.5]) for (const sx of [-1.1, 1.1]) wheel(b, sx, 0.55, sz, 0.55, 0.36);
  },
  van(b, c = 0xf1f1ea) {
    b.box(0, 1.25, -0.4, 2.0, 1.7, 4.0, c); b.box(0, 1.0, 1.9, 2.0, 1.0, 1.4, c); b.box(0, 1.65, 2.2, 1.9, 0.7, 0.8, GLASS); b.box(0, 1.1, -0.4, 2.04, 0.22, 4.02, 0xe67e22);
    b.box(0, 0.55, 2.62, 2.0, 0.25, 0.14, 0x333333); b.box(0, 0.55, -2.4, 2.0, 0.25, 0.14, 0x333333); b.box(0, 2.15, -0.4, 0.5, 0.14, 0.3, 0xe67e22);
    for (const sz of [1.8, -1.6]) for (const sx of [-0.95, 0.95]) wheel(b, sx, 0.4, sz, 0.4, 0.28);
  },
};
export function buildModel(kind, propMat, color) {
  if (!CUSTOM[kind]) return createVehicleModel(kind, propMat, color === undefined ? {} : { color });
  const b = new Batch(); CUSTOM[kind](b, color); const g = new THREE.Group(), m = b.build(propMat); if (m) g.add(m); return g;
}

// ---------------------------------------------------------------- the live traffic
const poseOf = (f, spec) => { const half = spec.len * 0.3, a = f.path.sample(f.s + half), b = f.path.sample(f.s - half); return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, h: Math.atan2(a.x - b.x, a.z - b.z) }; };
const resetRec = (v) => { v.rec.stuck = 0; v.rec.phase = null; v.rec.t = 0; v.rec.tries = 0; v.rec.free = 0; v.rec.cool = 0; };
const _frustum = new THREE.Frustum(), _pv = new THREE.Matrix4(), _sph = new THREE.Sphere(new THREE.Vector3(), 6), _dir = new THREE.Vector3();
const COOL = 6;   // seconds after a respawn before a vehicle may be recycled again

/**
 * Build the vehicles on the routes. `fleet` is the game's fleet: while the player is in Map 2 the vehicles are in fleet.vehicles and `step` has the fleet's own update drive them
 * (with Map 1's cars lent out for the call, so they stay frozen); in Map 1 they are not in the list at all. `player` gives the position and the camera.
 */
export function createMap2Traffic({ scene, propMat, fleet = null, player = null, routes, rnd = Math.random, roster = ROSTER }) {
  const byId = new Map(routes.map((r) => [r.id, r])), vehicles = [];
  for (const d of roster) {
    let route = byId.get(d.route) ?? routes.find((r) => r.zone === d.zone && kindAllowed(d.kind, r.zone));
    if (!route || !kindAllowed(d.kind, route.zone)) continue;
    const spec = specOf(d.kind), mesh = buildModel(d.kind, propMat, d.color); mesh.userData.fleetId = d.id; mesh.scale.setScalar(0.94); scene.add(mesh);
    const follower = new Follower(route.path, { vmax: Math.min(spec.top, route.limit), stops: [], phase: d.phase }), p = poseOf(follower, spec);
    const v = {
      id: d.id, kind: d.kind, category: 'map2', zone: route.zone, seats: 0, stopIds: [], passengers: [], spec, follower, mesh, map2: true, route,
      x: p.x, z: p.z, y: heightAt(p.x, p.z), h: p.h, pitch: 0, roll: 0, mode: 'auto', speed: 0, boost: 1, boosting: false, timer: 0, stuck: 0, relocations: 0, cool: COOL, spawns: 0,
      way: [], rec: { stuck: 0, phase: null, t: 0, tries: 0, free: 0, cool: 0, dir: 1 }, get atStop() { return null; },
    };
    mesh.position.set(v.x, v.y, v.z); mesh.rotation.set(0, v.h, 0); fleet?.lights?.attach(v);   // (headlights, brake lights, indicators: vehicleLights.js)
    vehicles.push(v);
  }
  let cursor = 0;
  const T = { vehicles, routes, enabled: true, recycled: 0, view: { x: 0, z: 0, yaw: 0 }, haveCam: false };

  /** where the player is and looks (from the camera when there is one) */
  function updateView() {
    const cam = player?.camera, p = player?.pos; if (!p) return false;
    T.view.x = p.x; T.view.z = p.z;
    if (cam?.projectionMatrix && cam.matrixWorldInverse) {
      cam.getWorldDirection(_dir); T.view.yaw = Math.atan2(_dir.x, _dir.z); _pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _frustum.setFromProjectionMatrix(_pv); T.haveCam = true;
    } else { T.view.yaw = player.facing ?? 0; T.haveCam = false; }
    return true;
  }
  /** can the player see a point? (the camera frustum when there is a camera, else the view cone) */
  T.visible = (x, y, z) => { if (!T.haveCam) return inViewCone(T.view, x, z, VIEW_CONE); _sph.center.set(x, y, z); return _frustum.intersectsSphere(_sph); };
  const othersOf = (self) => {
    const o = [];
    for (const q of vehicles) if (q !== self) o.push({ x: q.x, z: q.z, route: q.route.id, s: q.follower.s });
    for (const q of fleet?.vehicles ?? []) if (q.x > 10000 && !q.map2 && q.spec) o.push({ x: q.x, z: q.z });   // (the player's own car and anything left in Map 2)
    return o;
  };
  /** put a vehicle on a route at distance s, driving, at 85 % of its speed limit */
  T.place = (v, route, s) => {
    const vmax = Math.min(v.spec.top, route.limit);
    v.route = route; v.zone = route.zone; v.follower = new Follower(route.path, { vmax, stops: [], phase: 0 }); v.follower.resume(s, vmax * 0.85);
    const p = poseOf(v.follower, v.spec); v.x = p.x; v.z = p.z; v.h = p.h; v.y = heightAt(p.x, p.z); v.pitch = v.roll = 0; v.speed = 0; v.lat = 0; v.latT = 0; v.acc = 0;
    v.mode = 'auto'; v.way = []; v.timer = 0; v.stuck = 0; v.cool = COOL; v.spawns++; resetRec(v); v.mesh.position.set(v.x, v.y, v.z); v.mesh.rotation.set(0, v.h, 0);
  };
  /** take one vehicle off the road if it is far and unseen, and put it back near the player. Returns true when it moved. */
  T.recycle = (v) => {
    if (v.mode !== 'auto' || v.cool > 0) return false;
    const d = Math.hypot(v.x - T.view.x, v.z - T.view.z);
    if (!shouldRecycle(d, T.visible(v.x, v.y + 1, v.z))) return false;
    const pick = pickRespawn({ routes, kind: v.kind, view: T.view, others: othersOf(v), rnd, fallback: true, visible: (x, z) => T.haveCam && T.visible(x, heightAt(x, z) + 1, z) });
    if (!pick || (d - Math.hypot(pick.x - T.view.x, pick.z - T.view.z)) < 100) return false;   // (nothing closer than where it is: leave it driving)
    T.place(v, pick.route, pick.s); T.recycled++; return true;
  };
  /** the Map 2 vehicles join the fleet's list while the player is in Map 2 (so his own driving, the K key, the engine sounds and every collision check see them) and leave it again in Map 1 (a vehicle somebody drives stays) */
  T.attached = false;
  T.attach = () => { if (T.attached || !fleet) return; T.attached = true; for (const v of vehicles) if (!fleet.vehicles.includes(v)) fleet.vehicles.push(v); };
  T.detach = () => { if (!T.attached || !fleet) return; T.attached = false; for (const v of vehicles) if (v.mode !== 'driven') { const i = fleet.vehicles.indexOf(v); if (i >= 0) fleet.vehicles.splice(i, 1); } };
  /** one Map 2 frame: staggered recycling (2 vehicles a frame), then the fleet's own update drives them - together with the vehicle the player drives and anything he left in Map 2 - while Map 1's cars are lent out of the list for that call (they stay frozen) */
  T.step = (dt, base) => {
    if (!fleet) return;
    T.attach();
    if (updateView() && vehicles.length) { for (const v of vehicles) v.cool = Math.max(0, v.cool - dt); for (let k = 0; k < 2; k++) T.recycle(vehicles[cursor++ % vehicles.length]); }
    const arr = fleet.vehicles, saved = arr.slice(), walkers = fleet.walkers;
    arr.length = 0;
    for (const v of saved) if (v.map2 || v.mode === 'driven' || (v.personal && v.x > 10000)) arr.push(v);
    if (fleet.map2Walkers) fleet.walkers = () => [...(walkers?.() ?? []), ...fleet.map2Walkers()];   // (hook for the airbase people: { brain: { x, z, visible }, puppet: { root: { visible } }, y } like the townspeople, so Map 2 vehicles stop for them too)
    try { base(dt, false); } finally { arr.length = 0; for (const v of saved) arr.push(v); fleet.walkers = walkers; }
  };
  return T;
}

/**
 * Start the Map 2 traffic (called by map2Roads.addMap2Roads): builds the routes and vehicles, and wraps fleet.update so that, while the player is in Map 2 (fleet.update(dt, true)
 * with the Map 2 root shown), the Map 2 vehicles are driven too. In Map 1 the original update runs unchanged and the Map 2 vehicles do not exist for it.
 */
export function installMap2Traffic(ctx, plan) {
  const game = ctx.game ?? {}, fleet = game.fleet ?? null;
  const traffic = createMap2Traffic({ scene: ctx.scene, propMat: ctx.propMat, fleet, player: game.player ?? null, routes: buildTrafficRoutes(plan) });
  if (fleet && !fleet.map2Traffic) {
    const base = fleet.update;
    fleet.update = (dt, onlyDriven = false) => {
      if (onlyDriven && traffic.enabled && ctx.scene.visible) return traffic.step(dt, base);
      traffic.detach(); return base(dt, onlyDriven);
    };
    fleet.map2Traffic = traffic;
  }
  return traffic;
}
