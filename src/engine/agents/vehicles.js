import * as THREE from 'three';
import { buildFleet } from './fleet.js';
import { Follower } from './follower.js';
import { SPECS, stepDrive, stepPlane } from './drive.js';
import { createVehicleModel, MODEL_COLORS } from './vehicleModels.js';
import { loadGLB } from '../world/assets.js';
import { heightAt, waterLevelAt, outOfWorld } from '../world/terrain.js';
import { bridgeDeckY } from '../world/layout.js';
import { wetAt, planCrossing } from './safety.js';
import { damp, clamp } from '../math.js';
import { isSolid, bodyOf, hitVehicle, boxAhead, mustYield } from './collide.js';
import { loadCar, rigOf } from './vehicleGlb.js';
import { createVehicleLights } from './vehicleLights.js';

/** where the car is and which way it points: the midpoint and direction of its front and rear axles on the route (so it never sits angled across a bend) */
function pose(v) {
  const f = v.follower;
  if (!v.spec) return f.pose();
  const half = v.spec.len * 0.3, a = f.path.sample(f.s + half), b = f.path.sample(f.s - half);
  return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, h: Math.atan2(a.x - b.x, a.z - b.z) };
}

const ROAD_CARS = ['car', 'police', 'taxi', 'gmc', 'pickup', 'jeep', 'ptruck', 'sitetruck'];
const PARK_TIME = 8; // seconds a car you left stays where you parked it before driving back to its route
const angleDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

/**
 * All road vehicles + the boat. Each follows a closed loop forever (no spawning, no vanishing), stopping at its stops
 * with the doors open (atStop) so NPCs can get on and off. The player can take the wheel of any road vehicle:
 *   mode 'auto' (AI on its route) -> 'driven' (you) -> 'parked' (waits PARK_TIME) -> 'return' (drives back) -> 'auto'
 */
export function createFleet({ scene, world, propMat }) {
  const defs = buildFleet();
  const vehicles = defs.map((d, i) => {
    const kind = d.kind === 'gmc' ? 'ptruck' : d.kind;
    const mesh = createVehicleModel(kind, propMat, { color: d.kind === 'gmc' ? 0x1b1d20 : MODEL_COLORS[i % MODEL_COLORS.length] });
    mesh.userData.fleetId = d.id;
    if (d.kind !== 'boat') mesh.scale.setScalar(0.94); // very slightly smaller
    scene.add(mesh);
    const follower = new Follower(d.path, { vmax: d.vmax, stops: d.stops, phase: d.phase });
    const p = pose({ follower, spec: SPECS[d.kind] });
    return {
      id: d.id, kind: d.kind, category: d.category, seats: d.seats, stopIds: d.stops.map((s) => s.id), passengers: [],
      spec: SPECS[d.kind] ?? null, follower, mesh, x: p.x, z: p.z, y: bridgeDeckY(p.x, p.z) ?? heightAt(p.x, p.z), h: p.h, pitch: 0, roll: 0,
      mode: 'auto', speed: 0, boost: 1, boosting: false, timer: 0, stuck: 0, relocations: 0,
      way: [], rec: { stuck: 0, phase: null, t: 0, tries: 0, free: 0, cool: 0, dir: 1 }, // way: bridge waypoints on the trip home; rec: stuck-recovery state
      get atStop() { return this.mode === 'auto' && this.follower.state === 'dwell' ? this.follower.atStop : null; },
    };
  });

  const col = world.physics.col;
  const api = { observer: null };
  const lights = createVehicleLights({ pool: () => world.lamps ?? null, observer: () => api.observer });   // headlights, tail / brake lights, indicators, nav lights (vehicleLights.js)
  api.lights = lights; for (const v of vehicles) lights.attach(v); // observer: the player's position {x, z}, so recovered cars never pop into view
  // never snap more than a ramp's rise above where we are (a probe that starts inside a building would hit its roof)
const ground = (x, z, hint) => { const y = col.surfaceY(x, z, hint + 2.5); return y === null || y > hint + 1.4 ? Math.min(heightAt(x, z), hint + 1.4) : y; };

  /** one driving step for a vehicle that is not on rails; returns true when it ran into something */
  /**
   * A helicopter: it lifts off with ctl.lift (+1 up, -1 down) and can only fly (forward, back, turn) once it is clear of the ground; at most 50 km/h
   * (SPECS.heli.top). It stops against solid things in its path, never leaves the island, and settles on whatever is under it (ground, roof, water).
   */
  function fly(v, ctl, dt) {
    const sp = v.spec, g = Math.max(ground(v.x, v.z, v.y), waterLevelAt(v.x, v.z) + 0.1), lift = clamp(ctl.lift ?? 0, -1, 1);
    v.vy = damp(v.vy ?? 0, lift * sp.climb, 2.5, dt);
    let ny = Math.min(v.y + v.vy * dt, g + sp.ceiling);
    if (ny <= g) { ny = g; v.vy = Math.max(0, v.vy); }
    const clear = ny - g, canFly = clear > 0.7;
    const target = canFly ? (ctl.throttle >= 0 ? ctl.throttle * sp.top : ctl.throttle * sp.top * 0.4) : 0;
    v.speed += clamp(target - v.speed, -sp.accel * 1.6 * dt, sp.accel * dt);
    v.speed = clamp(v.speed, -sp.top * 0.4, sp.top);
    if (canFly) v.h -= ctl.steer * sp.turn * dt;
    let move = v.speed * dt, blocked = false; const fx = Math.sin(v.h), fz = Math.cos(v.h);
    if (Math.abs(move) > 1e-4) {
      const dir = Math.sign(move), reach = Math.abs(move) + sp.len / 2, hit = col.cast(v.x, v.y + 1.2, v.z, fx * dir, 0, fz * dir, reach + 0.3), nx = v.x + fx * dir * reach, nz = v.z + fz * dir * reach;
      blocked = (hit !== null && hit < reach) || outOfWorld(nx, nz);
    }
    if (blocked) { v.speed = -v.speed * 0.2; move = 0; }
    v.x += fx * move; v.z += fz * move; v.y = ny; v.boost = 1; v.boosting = false;
    v.pitch = damp(v.pitch, canFly ? clamp(v.speed / sp.top, -1, 1) * 0.16 : 0, 4, dt); v.roll = damp(v.roll, canFly ? clamp(ctl.steer, -1, 1) * 0.22 * clamp(Math.abs(v.speed) / sp.top + 0.3, 0, 1) : 0, 4, dt);
    return blocked;
  }
  /**
   * A fixed-wing aeroplane (SPECS.plane2 / plane6): the flight model is the pure `stepPlane` (drive.js); this adds the world: the surface under it (ground, roof, deck, water),
   * the map edge, and solid things in its way (a ray from the nose and one from each wing tip: it loses all its speed against them, then stalls and sinks gently).
   */
  function flyPlane(v, ctl, dt) {
    const sp = v.spec, g = Math.max(ground(v.x, v.z, v.air ? v.y : Math.max(v.y, heightAt(v.x, v.z))), waterLevelAt(v.x, v.z) + 0.1);   // (on the ground it is never below the terrain, even if it was put down at a wrong height)
    const s = stepPlane({ v: v.speed, h: v.h, y: v.y, vy: v.vy ?? 0, pitch: v.nose ?? 0, roll: v.roll, thr: v.thr ?? 0, air: !!v.air }, sp, ctl, dt, { ground: g });
    let move = s.v * dt, blocked = false; const fx = Math.sin(s.h), fz = Math.cos(s.h);
    if (Math.abs(move) > 1e-4) {
      const dir = Math.sign(move), reach = Math.abs(move) + sp.len / 2, rx = Math.cos(s.h), rz = -Math.sin(s.h), nx = v.x + fx * dir * reach, nz = v.z + fz * dir * reach;
      blocked = outOfWorld(nx, nz);
      for (const lat of [0, -sp.wid * 0.45, sp.wid * 0.45]) {
        if (blocked) break;
        const hit = col.cast(v.x + rx * lat, s.y + 1.2, v.z + rz * lat, fx * dir, 0, fz * dir, reach + 0.3);
        blocked = hit !== null && hit < reach;
      }
    }
    if (blocked) { s.v = 0; move = 0; }
    v.speed = s.v; v.h = s.h; v.y = s.y; v.vy = s.vy; v.nose = s.pitch; v.roll = s.roll; v.thr = s.thr; v.air = s.air; v.stall = s.stall; v.touch = s.touch; v.agl = s.agl;
    v.x += fx * move; v.z += fz * move; v.boost = 1; v.boosting = false;
    let slope = 0;
    if (!s.air) { const L = sp.len * 0.3, gf = ground(v.x + fx * L, v.z + fz * L, v.y), gr = ground(v.x - fx * L, v.z - fz * L, v.y); slope = Math.atan2(gf - gr, 2 * L); }   // on the ground it follows the slope
    v.pitch = damp(v.pitch, -(s.pitch + clamp(slope, -0.3, 0.3)), 8, dt);
    return blocked;
  }
  /** speed-up while the player drives: boats +50 %, city cars +50 %, the player's own GMC +40 %; the player's other own vehicles, bikes, tractors, aircraft and the survey rover keep their specs */
  const driveMul = (v) => (v.mode !== 'driven' ? 1 : v.spec.boat ? 1.5 : v.personal ? (v.kind === 'gmc' ? 1.4 : 1) : ROAD_CARS.includes(v.kind) ? 1.5 : 1);
  function drive(v, ctl, dt) {
    v.lastCtl = ctl;                                                         // (the engine sound follows the pedal)
    if (v.spec?.plane) return flyPlane(v, ctl, dt);
    if (v.spec?.flies) return fly(v, ctl, dt);
    let sp = v.spec; const m = driveMul(v);
    if (m !== 1) { if (v.dMul !== m) { v.dMul = m; v.dSpec = { ...sp, top: sp.top * m, boost: sp.boost * m }; } sp = v.dSpec; }   // (cached: no object per frame)
    const s = stepDrive({ v: v.speed, h: v.h, boost: v.boost }, sp, ctl, dt);
    let move = s.v * dt, blocked = false;
    const fx = Math.sin(s.h), fz = Math.cos(s.h);
    if (Math.abs(move) > 1e-4) {
      const dir = Math.sign(move), reach = Math.abs(move) + sp.len / 2;
      const slope = clamp(-v.pitch, -0.7, 0.7), cs = Math.cos(slope), sn = Math.sin(slope) * dir; // probe along the slope so hills can be climbed
      const hit = col.cast(v.x, v.y + 0.9, v.z, fx * dir * cs, sn, fz * dir * cs, reach + 0.3);
      const nx = v.x + fx * dir * reach, nz = v.z + fz * dir * reach;
      const deep = waterLevelAt(nx, nz) - heightAt(nx, nz), wet = sp.boat ? deep < 0.6 : deep > 0.5;   // (a boat is stopped by the bank, a car by the water)
      const edge = outOfWorld(nx, nz);
      blocked = hit !== null && hit < reach || wet || edge;
    }
    if (!blocked && Math.abs(move) > 1e-4 && isSolid(v) && !hitVehicle(vehicles, v, bodyOf(v), v.y) && hitVehicle(vehicles, v, bodyOf(v, v.x + fx * move, v.z + fz * move, s.h), v.y)) blocked = true;   // two vehicles never pass through each other
    if (blocked) { s.v = -s.v * 0.2; move = 0; }
    v.speed = s.v; v.h = s.h; v.boost = s.boost; v.boosting = s.boosting;
    v.x += fx * move; v.z += fz * move;
    return blocked;
  }

  const resetRec = (v) => { v.rec.stuck = 0; v.rec.phase = null; v.rec.t = 0; v.rec.tries = 0; v.rec.free = 0; v.rec.cool = 0; };
  function board(v) {
    v.mode = 'driven'; v.boost = 1; v.stuck = 0; v.way = []; v.asleep = false; showRider(v, true); v.onBoard?.(v);   // (a parked aircraft's collider is taken out at once)
    if (v.follower) { v.speed = v.follower.state === 'dwell' ? 0 : v.follower.v; resetRec(v); } // (the survey rover is not on a route)
    else v.speed = 0;
  }
  const showRider = (v, on) => { const r = v.mesh.userData.rider; if (r) r.visible = on; };
  function release(v) { v.mode = 'parked'; v.timer = PARK_TIME; v.boosting = false; showRider(v, false); v.onRelease?.(v); }
  /**
   * The player own vehicle (the U menu): one at a time. It appears just ahead of (x, z) facing h, and stays exactly where it is left
   * (it has no route to go back to). Returns the vehicle, or null while the previous one is still being driven.
   */
  function spawnPersonal(kind, x, z, h) {
    const old = vehicles.find((q) => q.personal);
    if (old?.mode === 'driven') return null;
    if (old) { lights.detach(old); scene.remove(old.mesh); vehicles.splice(vehicles.indexOf(old), 1); }
    const glb = carModels[kind], mesh = glb ? new THREE.Group() : createVehicleModel(kind, propMat, {});   // (the jeep and the taxi are the 3D models, with their wheel rigs)
    if (glb) mesh.add(glb.clone(true)); else if (!SPECS[kind]?.plane && kind !== 'cargoheli') mesh.scale.setScalar(0.94);
    scene.add(mesh);
    const ahead = kind === 'plane2' || kind === 'plane6' || kind === 'cargoheli' ? SPECS[kind].len / 2 + 3.5 : 4.5;   // (the big aircraft appear clear of the player)
    let px = x + Math.sin(h) * ahead, pz = z + Math.cos(h) * ahead;
    for (const turn of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) { const ax = x + Math.sin(h + turn) * ahead, az = z + Math.cos(h + turn) * ahead; if (!wetAt(ax, az)) { px = ax; pz = az; break; } }
    const y = bridgeDeckY(px, pz) ?? heightAt(px, pz);
    const v = {
      id: `personal-${kind}`, kind, category: 'personal', personal: true, seats: 0, passengers: [], stopIds: [], spec: SPECS[kind], follower: null, mesh,
      x: px, z: pz, y, h, pitch: 0, roll: 0, mode: 'parked', speed: 0, boost: 1, boosting: false, timer: 0, stuck: 0, relocations: 0,
      way: [], rec: { stuck: 0, phase: null, t: 0, tries: 0, free: 0, cool: 0, dir: 1 }, atStop: null,
    };
    if (glb) { v.rig = rigOf(mesh); v.rig.kind = kind; v.px = v.x; v.pz = v.z; v.ph = v.h; v.spinA = 0; v.steerA = 0; }
    vehicles.push(v); mesh.position.set(v.x, v.y, v.z); mesh.rotation.set(0, v.h, 0); lights.attach(v, { glb: !!glb });
    return v;
  }
  let staticN = 0;
  /**
   * A parked aircraft that stays where it is (the airbase: 'plane2', 'plane6', 'cargoheli'). It is never removed (spawnPersonal keeps only one personal vehicle), the player
   * boards it with K and leaves it on the ground when it has stopped; it stays where it was left. `h` = heading in radians, 0 = nose to +z, PI/2 = nose to +x
   * (the Map 2 runway runs along x). `y` defaults to the terrain height. The mesh is a top-level child of the scene (the portals hide it by its x > 10000 while the player is in Map 1).
   * Returns the vehicle, or null for an unknown kind.
   */
  function spawnStatic(kind, x, z, h = 0, y = undefined) {
    const spec = SPECS[kind]; if (!spec?.flies) return null;
    const mesh = createVehicleModel(kind, propMat, {}); scene.add(mesh);
    const v = {
      id: `static-${kind}-${++staticN}`, kind, category: 'static', static: true, seats: 0, passengers: [], stopIds: [], spec, follower: null, mesh,
      x, z, y: y ?? heightAt(x, z), h, pitch: 0, roll: 0, mode: 'parked', speed: 0, boost: 1, boosting: false, timer: 0, stuck: 0, relocations: 0, vy: 0, thr: 0, air: false, asleep: false,
      way: [], rec: { stuck: 0, phase: null, t: 0, tries: 0, free: 0, cool: 0, dir: 1 }, atStop: null,
    };
    vehicles.push(v); mesh.position.set(v.x, v.y, v.z); mesh.rotation.set(0, v.h, 0); lights.attach(v);
    return v;
  }
  /** the nearest road vehicle within `reach` metres (the player K key); a big aircraft is reachable from its wing tips and tail, not only its middle */
  function nearest(x, y, z, reach = 6) {
    let best = null, bd = reach;
    for (const v of vehicles) {
      if (!v.spec || v.mode === 'driven' || Math.abs(v.y - y) > 4) continue;
      const d = Math.hypot(v.x - x, v.z - z) - (v.spec.plane || v.spec.len > 12 ? v.spec.len * 0.3 : 0);
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }

  function rejoin(v) {
    const f = v.follower, s = f.path.nearestS(v.x, v.z);
    f.resume(s, Math.abs(v.speed)); const p = pose(v); v.x = p.x; v.z = p.z; v.h = p.h; v.mode = 'auto'; v.speed = 0; v.way = []; resetRec(v);
  }

  /**
   * Last resort for a car that cannot free itself (or ended up in water): put it back on its own route somewhere else -
   * on dry road, away from the player's eyes and from other cars. It carries on from there in automatic mode.
   */
  function relocate(v) {
    const f = v.follower, path = f.path, here = v.mode === 'auto' ? f.s : path.nearestS(v.x, v.z), ob = api.observer;
    let best = null, fallback = null;
    for (let k = 0; k < 40 && best === null; k++) {
      const s = path.wrap(here + 30 + k * 13), q = path.sample(s);
      if (wetAt(q.x, q.z)) continue;
      fallback ??= s;
      if (ob && Math.hypot(q.x - ob.x, q.z - ob.z) < 50) continue; // not in front of the player
      if (vehicles.some((o) => o !== v && o.spec && Math.hypot(o.x - q.x, o.z - q.z) < 9)) continue;
      best = s;
    }
    f.resume(best ?? fallback ?? here, 0);
    const p = pose(v);
    v.x = p.x; v.z = p.z; v.h = p.h; v.y = bridgeDeckY(p.x, p.z) ?? heightAt(p.x, p.z); v.pitch = v.roll = 0;
    v.mode = 'auto'; v.speed = 0; v.way = []; v.timer = 0; v.stuck = 0; resetRec(v);
    v.relocations++;
  }

  /** a bridge-aware trip back to the route: through the nearest bridge when water is in the way */
  function startReturn(v) {
    const f = v.follower, q = f.path.sample(f.path.nearestS(v.x, v.z));
    v.way = v.kind === 'boat' ? [] : planCrossing(v.x, v.z, q.x, q.z).map(([x, z]) => ({ x, z }));
    v.stuck = 0; resetRec(v);
  }

  function steerHome(v, dt) {
    const f = v.follower, s = f.path.nearestS(v.x, v.z), q = f.path.sample(s);
    v.timer += dt;
    while (v.way.length && Math.hypot(v.way[0].x - v.x, v.way[0].z - v.z) < 6) v.way.shift();
    const t = v.way.length ? v.way[0] : f.path.sample(s + 10);
    const d = Math.hypot(q.x - v.x, q.z - v.z), err = angleDiff(Math.atan2(t.x - v.x, t.z - v.z), v.h);
    if (!v.way.length && d < 2.5 && Math.abs(angleDiff(q.h, v.h)) < 0.9) return rejoin(v);
    if (v.timer > 90) return relocate(v);
    const r = v.rec;
    let ctl;
    if (r.phase === 'reverse') { // free yourself: back up with the wheel turned
      r.t -= dt; ctl = { throttle: -0.85, steer: r.dir * 0.9, boost: false, brake: false };
      if (r.t <= 0) { r.phase = null; r.stuck = 0; }
    } else ctl = { throttle: Math.abs(err) > 1.2 ? 0.35 : v.speed < v.spec.cruise ? 0.8 : 0, steer: clamp(-err * 1.6, -1, 1), boost: false, brake: false };
    const blocked = drive(v, ctl, dt);
    if (r.phase === 'reverse') return;
    // stuck = pressed against something, or hardly moving while asked to drive
    r.stuck = blocked || (Math.abs(v.speed) < 0.4 && ctl.throttle > 0.3) ? r.stuck + dt : Math.max(0, r.stuck - dt * 2);
    if (r.stuck > 1.6) {
      if (++r.tries > 2) return relocate(v); // reversing did not help: put it somewhere else on its route
      r.phase = 'reverse'; r.t = 1.7; r.dir = Math.random() < 0.5 ? -1 : 1; r.stuck = 0;
    }
  }

  /**
   * A route-follower never drives through solid things: it brakes in front of them. If it stays blocked it backs up along
   * its route and tries again; after three failed attempts it is put somewhere else on its route (relocate).
   * Returns true when the car must not advance this frame.
   */
  function guardAuto(v, dt) {
    const f = v.follower, r = v.rec;
    if (r.phase === 'reverse') {
      r.t -= dt; f.s = f.path.wrap(f.s - 3 * dt); f.v = 0;
      if (r.t <= 0) { r.phase = null; r.stuck = 0; }
      return true;
    }
    if (f.state !== 'drive') { r.stuck = 0; return false; }
    // other vehicles and people on foot: wait for the one that has the way; go round something that stands still; and come back into lane afterwards
    {
      const look = 2.5 + Math.abs(f.v ?? 0) * 1.4, me = vehicles.indexOf(v), lat = v.lat ?? 0, fx = Math.sin(v.h), fz = Math.cos(v.h), rx = Math.cos(v.h), rz = -Math.sin(v.h);
      const o = hitVehicle(vehicles, v, boxAhead(v, look, lat), v.y);
      if (o) {
        if (mustYield(v, o, me, vehicles.indexOf(o))) { f.v = 0; r.stuck += dt * 0.2; return true; }
        if (!(Math.abs(o.speed ?? 0) > 0.8 || (o.follower?.v ?? 0) > 0.8)) {
          let found = null;
          for (const side of [3.4, -3.4]) {
            const sg = Math.sign(side), pxx = v.x + rx * side, pzz = v.z + rz * side;
            if (!hitVehicle(vehicles, v, boxAhead(v, look + o.spec.len, side), v.y) && col.cast(v.x, v.y + 0.9, v.z, rx * sg, 0, rz * sg, 3.8) === null && !wetAt(pxx, pzz)) { found = side; break; }
          }
          if (found === null) { f.v = 0; r.stuck += dt * 0.2; return true; }
          v.latT = found; if (Math.abs(lat) < 2.6) f.v = Math.min(f.v, 1.2);      // ease past until it is far enough out to clear the other car
        }
      } else if (v.latT) {
        const lanex = v.x - rx * lat, lanez = v.z - rz * lat;
        if (!hitVehicle(vehicles, v, bodyOf(v, lanex, lanez, v.h, 1.2), v.y)) v.latT = 0;                 // nothing beside the lane any more: back in
      }
      const w = api.walkers?.();
      if (w) for (const q of w) {
        const b = q.brain; if (!b.visible || !q.puppet.root.visible) continue;
        const dx = b.x - v.x, dz = b.z - v.z, fwd = dx * fx + dz * fz, side = dx * rx + dz * rz - lat;
        if (fwd > 0 && fwd < v.spec.len / 2 + look && Math.abs(side) < 1.3 && Math.abs(q.y - v.y) < 2.2) { f.v = 0; return true; }   // someone is crossing: stop for them
      }
    }
    // only movable things count (the player, crates, barrels, cones): a route may brush past fixed scenery, but a car never drives through something that can be in its way
    const reach = v.spec.len / 2 + 0.9;
    const hit = col.castMovable(v.x, v.y + 0.9, v.z, Math.sin(v.h), 0, Math.cos(v.h), reach + 0.3);
    if (hit === null || hit >= reach) {
      r.stuck = Math.max(0, r.stuck - dt * 2);
      r.free += f.v * dt; if (r.free > 60) { r.tries = 0; r.free = 0; }
      return false;
    }
    f.v = 0; // brake
    const ob = api.observer;
    if (ob && Math.hypot(ob.x - v.x, ob.z - v.z) < reach + 4) return true; // it is the player in the way: just wait
    r.stuck += dt;
    if (r.stuck > 1.4) {
      if (++r.tries > 2) { relocate(v); return true; }
      r.phase = 'reverse'; r.t = 1.8; r.stuck = 0;
    }
    return true;
  }

  const FAR_CAR = 150, FAR_STEP = 0.15;   // a car further than this from the player is simulated in coarser steps (about 7 a second): nobody sees it move smoothly
  function update(dt0, onlyDriven = false) {
    const ob = api.observer; lights.frame(dt0);
    for (const v of vehicles) {
      if (onlyDriven && v.mode !== 'driven' && !(v.static && !v.asleep)) continue;                                  // (the player is on another map: only the car they drive moves)
      let dt = dt0;
      if (ob && v.mode !== 'driven' && !v.personal && !v.static && (v.x - ob.x) ** 2 + (v.z - ob.z) ** 2 > FAR_CAR * FAR_CAR) {
        v.acc = (v.acc ?? 0) + dt0; if (v.acc < FAR_STEP) continue; dt = v.acc; v.acc = 0;
      } else v.acc = 0;
      if (v.mode === 'parked') {
        if (!v.asleep) {
          drive(v, { throttle: 0, steer: 0, boost: false, brake: true }, dt);
          if (v.static) v.asleep = !v.air && Math.abs(v.speed) < 0.02 && v.thr < 0.01 && Math.abs(v.vy ?? 0) < 0.05 && (v.spin ?? 0) < 0.02;   // (a parked aircraft at rest costs nothing)
        }
        if (!v.personal && !v.static && (v.timer -= dt) <= 0) { v.mode = 'return'; v.timer = 0; startReturn(v); }   // (your own vehicle stays where you left it)
      } else if (v.mode === 'return') steerHome(v, dt);
      else if (v.mode === 'auto') {
        const held = v.spec ? guardAuto(v, dt) : false;
        if (!held) v.follower.step(dt);
        const p = pose(v);
        v.x = p.x; v.z = p.z; v.h = p.h;
        v.lat = damp(v.lat ?? 0, v.latT ?? 0, 3, dt); if (Math.abs(v.lat) > 0.01) { v.x += Math.cos(v.h) * v.lat; v.z -= Math.sin(v.h) * v.lat; }   // going round an obstacle
      } else { v.lat = 0; v.latT = 0; }
      if (v.spec?.flies) {                                                      // a helicopter sets its own height and tilt; the rotors spin up while it is flown
        const u = v.mesh.userData, r = u.rotor; v.spin = damp(v.spin ?? 0, v.mode !== 'driven' ? 0 : v.spec.plane ? 0.25 + 0.75 * (v.thr ?? 0) : 1, 1.2, dt);   // (an aeroplane propeller follows the power lever)
        if (r) { r.rotation.y += dt * 38 * v.spin; if (u.tailRotor) u.tailRotor.rotation.x += dt * 60 * v.spin; }
        if (u.rotor2) u.rotor2.rotation.y -= dt * 34 * v.spin;                  // (the rear rotor of the tandem cargo helicopter turns the other way)
        for (const p of u.props ?? []) p.rotation.z += dt * 75 * v.spin;
      } else if (v.kind === 'boat') {
        const t = performance.now() * 0.001;
        v.y = waterLevelAt(v.x, v.z) - 0.3 + Math.sin(t * 1.3) * 0.05; v.pitch = Math.sin(t * 0.9) * 0.015; v.roll = damp(v.roll, v.mode === 'driven' ? -(v.lastCtl?.steer ?? 0) * Math.min(1, Math.abs(v.speed) / 3) * 0.12 : 0, 3, dt);
      } else {
        if (v.mode !== 'driven' && !v.personal && wetAt(v.x, v.z)) relocate(v); // never sit in water: back onto dry road at once
        const sx = Math.sin(v.h), cz = Math.cos(v.h), L = (v.spec?.len ?? 4.6) * 0.33, W = 0.9;
        // on its route a car follows the road: the bridge deck on a bridge, else the bare terrain (so it can never climb onto a roof or awning); driven cars use the full collision surface
        const gy = v.mode === 'auto' ? (x, z) => bridgeDeckY(x, z) ?? heightAt(x, z) : (x, z) => ground(x, z, v.y);
        const yf = gy(v.x + sx * L, v.z + cz * L), yr = gy(v.x - sx * L, v.z - cz * L);
        const yl = gy(v.x + cz * W, v.z - sx * W), yR = gy(v.x - cz * W, v.z + sx * W); // left / right of the car
        v.y = damp(v.y, (yf + yr + yl + yR) / 4, 12, dt);
        v.pitch = damp(v.pitch, -Math.atan2(yf - yr, 2 * L), 10, dt); v.roll = damp(v.roll, Math.atan2(yl - yR, 2 * W), 10, dt);
      }
      if (v.rig && dt > 0) {                                                                // wheels: roll with the distance driven, the front pair turns with the car's yaw
        const ds = (v.x - v.px) * Math.sin(v.h) + (v.z - v.pz) * Math.cos(v.h), sp = ds / dt, dh = angleDiff(v.h, v.ph) / dt;
        v.px = v.x; v.pz = v.z; v.ph = v.h;
        if (Math.abs(ds) < 5) { v.spinA += ds; const want = clamp(Math.atan2(dh * 2.6, Math.max(Math.abs(sp), 1.2)) * (sp < -0.2 ? -1 : 1), -0.55, 0.55); v.steerA = damp(v.steerA, want, 10, dt); }
        for (const n of v.rig.spin) { const u = n.userData, a = (v.spinA / (u.radius || 0.35)) * u.spin; n.rotation.set(0, 0, 0); n.rotation[u.axle] = a; }
        for (const n of v.rig.steer) n.rotation.y = v.steerA;
      }
      v.mesh.position.set(v.x, v.y, v.z);
      v.mesh.rotation.set(v.pitch, v.h, v.roll, 'YXZ');
      if (v.vl) lights.tick(v, dt);
    }
  }

  /** swap a vehicle's stand-in body for a .glb (the front is found / told so the car drives forwards along its road) */
  async function loadModel(url, fit, front, pick, flip = false) {
    try {
      const model = await loadGLB({ url, fit, front, flip });
      for (const v of vehicles.filter(pick)) { v.mesh.clear(); v.mesh.add(model.clone(true)); lights.attach(v, { glb: true }); }
    } catch (e) { console.warn(`${url} unavailable, keeping the stand-ins:`, e?.message); }
  }
  const loadGmc = () => loadModel('/models/gmc_sierra_hd2500.glb', { length: 5.9 }, 'auto', (v) => v.kind === 'gmc');
  /** a 3D-model car (the safari jeep, the taxi) for every vehicle of that kind: the wheels turn with the drive and the front ones with the steering */
  const carModels = {};   // the loaded 3D cars by kind (a vehicle you spawn later gets a copy too)
  async function loadCarModel(kind) {
    try {
      const model = await loadCar(kind); carModels[kind] = model;
      for (const v of vehicles.filter((q) => q.kind === kind)) { v.mesh.clear(); const m = model.clone(true); v.mesh.add(m); v.rig = rigOf(m); v.rig.kind = kind; v.px = v.x; v.pz = v.z; v.ph = v.h; v.spinA = 0; v.steerA = 0; lights.attach(v, { glb: true }); }
    } catch (e) { console.warn(`${kind} model unavailable, keeping the stand-in:`, e?.message); }
  }
  /** night: the lamps of the 3D-model cars glow (their light parts share one material) */
  api.setNight = (n) => { lights.setNight(n); const seen = new Set(); for (const v of vehicles) for (const g of v.rig?.glow ?? []) { const m = g.material; if (!m || seen.has(m)) continue; seen.add(m); m.emissive?.set(0xfff0c0); m.emissiveIntensity = n * 2.2; } };
  const loadJeep = () => loadCarModel('jeep'), loadPtruck = () => loadCarModel('ptruck');   // (the player's pickup truck from the U menu is the GMC Sierra model)
  const loadSiteTruck = () => loadCarModel('sitetruck');   // the yellow site truck on the construction route (public/models/sitetruck.glb)
  const loadTruck = () => loadModel('/models/truck1.glb', { length: 10.5 }, 'auto', (v) => v.kind === 'pickup');
  const loadTaxi = () => loadCarModel('taxi');
  /** put a vehicle somewhere else at once (through a map portal): on the ground there, stopped, facing `h` (0 = +z) */
  function place(v, x, z, h, y = heightAt(x, z)) {
    v.x = x; v.z = z; v.h = h; v.y = y; v.speed = 0; v.pitch = 0; v.roll = 0; v.vy = 0; v.thr = 0; v.air = false; v.nose = 0; v.px = x; v.pz = z; v.ph = h; v.lat = 0; v.latT = 0;
  }
  return Object.assign(api, { vehicles, update, place, loadGmc, loadTaxi, loadJeep, loadPtruck, loadSiteTruck, loadTruck, drive, board, release, nearest, relocate, spawnPersonal, spawnStatic, byId: (id) => vehicles.find((v) => v.id === id), road: vehicles.filter((v) => v.kind !== 'boat') });
}