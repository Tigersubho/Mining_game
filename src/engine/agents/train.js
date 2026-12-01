import * as THREE from 'three';
import { Batch } from '../world/batch.js';
import { RAIL } from '../world/railway.js';
import { onStation, PLATFORM, VILLAGE, RAIL_TOP } from '../world/railwayBuild.js';
import { heightAt } from '../world/terrain.js';
import { Puppet } from './puppet.js';
import { mulberry32 } from '../noise.js';
import { vcModel, mergeVc } from '../world/vcModels.js';
import { createTrainLook, createFlames, headCone, railLit, TRAIN_KNOBS } from '../world/railLights.js';

/**
 * The train: one diesel engine and two coaches on the whole line (City 1 <-> Jungle Village <-> Guwahati, back and forth). It accelerates, runs at
 * 22 m/s (about 80 km/h), brakes to stop with its middle at each platform, stands for 20 s with the doors open, and goes on. At every station a few
 * people get off (walking from the doors to the way out) and a few come in from the way in (walking to the doors and going inside); at the two ends
 * everyone gets off. The villagers of the jungle village sit and work round their fire.
 * Night look (phase 3): `lit` parts (window panes, the headlight lens, the tail lamps) are in their own meshes with ONE shared material that is dark glass
 * by day and warm at night; the engine has a headlight beam (additive cone) and glow sprites, and the engine headlight and the coaches' window spill are
 * MOVING lamps of the shared lamp pool (`lamps`, the same few real lights). `rail.setNight(E.night)` drives it all (index.js, once a frame).
 */
export const TRAIN = { vmax: 22, acc: 0.8, dec: 1.0, dwell: 20, engine: 12, coach: 15, gap: 1.6 };
const L = TRAIN.engine + TRAIN.coach * 2 + TRAIN.gap * 2;
/** offsets of the car centres from the middle of the train along +s (the engine leads when the train runs towards the Guwahati end) */
export const CARS = [{ kind: 'coach', off: -(L / 2 - TRAIN.coach / 2) }, { kind: 'coach', off: -(L / 2 - TRAIN.coach * 1.5 - TRAIN.gap) }, { kind: 'engine', off: L / 2 - TRAIN.engine / 2 }];
export const DOOR_AT = [-4.6, 4.6];   // door positions along a coach

const body = (b, w, h, len, y, c) => b.box(0, y + h / 2, 0, w, h, len, c);
function bogie(b, z) { b.box(0, 0.62, z, 2.3, 0.5, 3.6, 0x1c1f24); for (const dz of [-1.2, 1.2]) for (const s of [-1, 1]) b.cyl(s * 1.1, 0.5, z + dz, 0.5, 0.5, 0.18, 0x30343a, 10, 0, 0, Math.PI / 2); }
const BUILD = {
  engine(b, L) {
    body(b, 2.9, 1.0, TRAIN.engine, 0.9, 0x1f4d8f); b.box(0, 2.6, -2.4, 2.9, 2.3, 4.4, 0x1f4d8f); b.box(0, 2.0, 3.0, 2.6, 1.3, 5.8, 0x1f4d8f);          // chassis, cab (rear), hood
    b.box(0, 1.5, 6.05, 2.5, 1.2, 0.3, 0xe8e6df); b.box(0, 1.55, 6.25, 1.6, 0.4, 0.1, 0x8a8a84);                                                  // the nose and its headlight
    b.box(0, 3.85, -2.4, 3.0, 0.2, 4.6, 0xc8ccd0); b.box(0, 3.0, -0.18, 2.5, 1.1, 0.05, 0x2a4a6a); for (const s of [-1, 1]) b.box(s * 1.46, 3.0, -2.6, 0.05, 1.0, 1.6, 0x2a4a6a);
    b.box(0, 1.35, 0, 3.0, 0.22, TRAIN.engine - 0.4, 0xff7a1a); b.box(0, 2.9, 5.2, 1.2, 0.5, 1.6, 0x2b2f35);                                       // the orange band, the radiator grille
    L.box(0, 1.55, 6.3, 1.46, 0.32, 0.04, 0xfff2c0); for (const s of [-1, 1]) L.box(s * 1.0, 1.0, 6.2, 0.3, 0.2, 0.06, 0xffe9b0);   // the headlight lens, two marker lamps
    L.box(0, 3.0, -0.15, 2.3, 0.9, 0.03, 0xffe2a8); for (const s of [-1, 1]) L.box(s * 1.495, 3.0, -2.6, 0.03, 0.8, 1.4, 0xffe2a8);   // the cab: its lit windows (the cab lamp)
    bogie(b, -3.6); bogie(b, 3.6);
  },
  coach(b, L, first) {
    body(b, 2.9, 2.7, TRAIN.coach, 0.9, 0xe8e0c8); b.box(0, 1.5, 0, 2.94, 0.3, TRAIN.coach - 0.1, 0x1f4d8f); b.box(0, 3.72, 0, 2.7, 0.22, TRAIN.coach - 0.3, 0xcfd4d8);
    for (const s of [-1, 1]) {
      for (const z of [-6, -3.3, 3.3, 6]) b.box(s * 1.46, 2.8, z, 0.05, 1.0, 1.5, 0x2a4a6a);
      for (const z of DOOR_AT) { b.box(s * 1.46, 2.2, z, 0.06, 2.1, 1.1, 0x4a5058); b.box(s * 1.47, 2.5, z, 0.06, 0.8, 0.8, 0x2a4a6a); }
    }
    for (const z of [-TRAIN.coach / 2 + 0.05, TRAIN.coach / 2 - 0.05]) b.box(0, 2.3, z, 2.2, 2.4, 0.08, 0x2a2f36);
    for (const s of [-1, 1]) {
      for (const z of [-6, -3.3, 3.3, 6]) L.box(s * 1.49, 2.8, z, 0.03, 0.8, 1.3, 0xffe0a0);             // lit carriage windows
      for (const z of DOOR_AT) L.box(s * 1.515, 2.5, z, 0.03, 0.62, 0.62, 0xffe0a0);                       // and the lit panes of the doors
    }
    if (first) for (const s of [-1, 1]) L.box(s * 0.8, 1.9, -TRAIN.coach / 2 - 0.02, 0.36, 0.22, 0.05, 0xff2a1a);   // the rear red lamps (on the last coach)
    bogie(b, -5); bogie(b, 5);
  },
};

/** what goes on top of a loaded model: the coach doors (a dark panel + a lit pane at DOOR_AT, so the passengers walk to a real door) and the rear red lamps; the engine's windows and lamps are in its file */
const MODEL_EXTRA = {
  coach(b, L, first) {
    for (const s of [-1, 1]) for (const z of DOOR_AT) { b.box(s * 1.46, 1.95, z, 0.06, 1.9, 1.1, 0x4a5058); b.box(s * 1.47, 2.3, z, 0.06, 0.8, 0.8, 0x2a4a6a); L.box(s * 1.515, 2.3, z, 0.03, 0.62, 0.62, 0xffe0a0); }
    if (first) for (const s of [-1, 1]) L.box(s * 0.8, 1.9, -TRAIN.coach / 2 - 0.02, 0.36, 0.22, 0.05, 0xff2a1a);
  },
};

const LOOKS = ['civilian', 'office', 'farmer', 'miner', 'driver', 'guide', 'staff', 'civilian'];
const _v = new THREE.Vector3();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createRailLife({ scene, material, observer = null, seed = 4242, physics = null, lamps = null }) {
  const rng = mulberry32(seed), api = { cars: [], pax: [], villagers: [], look: null, fire: null, night: 0, t: 0, state: 'dwell', sC: 0, dir: 1, v: 0, idx: 0, timer: 8, riders: 0, observer, points: () => [], update, setNight };
  const look = createTrainLook();
  CARS.forEach((c, ci) => { const b = new Batch(), L = new Batch(), vc = vcModel(c.kind === 'engine' ? 'train_engine' : 'train_coach');
    if (vc) MODEL_EXTRA[c.kind]?.(b, L, ci === 0); else BUILD[c.kind](b, L, ci === 0);                       // a loaded model (train_*.glb) replaces the boxes; only the doors / rear lamps are added on top
    const g = new THREE.Group(), bm = b.build(material);
    if (vc) { const mesh = new THREE.Mesh(mergeVc(vc.body, bm?.geometry), material); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); } else g.add(bm);
    scene.add(g);
    const lm = vc ? (() => { const el = L.build(look.lit, { castShadow: false, receiveShadow: false }), geo = vc.lit ? mergeVc(vc.lit, el?.geometry) : el?.geometry; return geo ? new THREE.Mesh(geo, look.lit) : null; })() : L.build(look.lit, { castShadow: false, receiveShadow: false });
    if (lm) { lm.name = 'trainLit'; lm.castShadow = lm.receiveShadow = false; g.add(lm); }
    const car = { ...c, g };
    if (c.kind === 'engine') {                                                               // the headlight beam and the glow sprites on the nose / in the cab
      const cone = new THREE.Mesh(headCone(), look.cone); cone.position.set(0, 1.6, 6.4); cone.rotation.x = 0.05; cone.frustumCulled = false; cone.renderOrder = 4; cone.name = 'headBeam'; g.add(cone); car.cone = cone;
      car.glow = look.sprites([{ x: 0, y: 1.6, z: 6.55, color: 0xfff4d0, size: 3.4 }, { x: 0, y: 3.3, z: -0.4, color: 0xffd9a0, size: 1.6 }]); g.add(car.glow);
    } else if (ci === 0) { car.glow = look.sprites([{ x: -0.8, y: 1.9, z: -TRAIN.coach / 2 - 0.12, color: 0xff3020, size: 1.1 }, { x: 0.8, y: 1.9, z: -TRAIN.coach / 2 - 0.12, color: 0xff3020, size: 1.1 }]); g.add(car.glow); }
    if (lamps) {                                                                              // moving pool lamps: the headlight, and a window spill beside each coach
      const rec = c.kind === 'engine' ? lamps.add({ x: 0, y: 0, z: 0, moving: true, color: 0xfff1d0, intensity: TRAIN_KNOBS.beam, range: 34, onAt: 0.05, prio: 1.2 })
        : lamps.add({ x: 0, y: 0, z: 0, moving: true, color: 0xffe2a8, intensity: TRAIN_KNOBS.spill, range: 10, onAt: 0.08, prio: 2.2 });
      car.lamp = rec; car.lampAt = c.kind === 'engine' ? [0, 1.7, 8.5] : [0, 2.6, 0];
    }
    if (physics?.R && physics?.world) {                                                      // a solid, moving body: nothing (player, helicopter, a car) passes through the train
      const R = physics.R, len = c.kind === 'engine' ? TRAIN.engine : TRAIN.coach, hh = c.kind === 'engine' ? 1.85 : 1.7;
      car.body = physics.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
      physics.world.createCollider(R.ColliderDesc.cuboid(1.5, hh, len / 2).setTranslation(0, 0.45 + hh, c.kind === 'engine' ? 0.3 : 0).setFriction(0.8), car.body);
    }
    api.cars.push(car); });
  const st = RAIL.stations, stops = st.map((q) => q.s); api.sC = stops[0];
  const lc = PLATFORM.offset + PLATFORM.width / 2;
  const platY = (s) => s.y + PLATFORM.height;

  // ---- passengers: a pool of eight per station
  st.forEach((s, k) => { for (let i = 0; i < 8; i++) { const p = new Puppet(LOOKS[(i + k * 3) % LOOKS.length], material, i + k * 5); p.root.visible = false; scene.add(p.root); api.pax.push({ p, st: k, mode: 'off', path: [], x: 0, z: 0, y: 0, h: 0, fade: 0, wait: 0 }); } });
  // ---- villagers round the fire
  [['farmer', 0.4, 'hoe'], ['civilian', 1.7, 'idle'], ['farmer', 3.0, 'idle'], ['civilian', 4.3, 'coffee'], ['guide', 5.4, 'idle']].forEach(([look, a, anim], i) => {
    const p = new Puppet(look, material, i + 2), x = VILLAGE.x + Math.cos(a) * 2.6, z = VILLAGE.z + Math.sin(a) * 2.6; scene.add(p.root); p.place(x, heightAt(x, z), z, Math.atan2(VILLAGE.x - x, VILLAGE.z - z)); api.villagers.push({ p, anim, x, z, a });
  });

  api.look = look;
  // ---- the fire pit of the jungle village: flame cones that flicker (its pooled light is registered by buildRailway)
  api.fire = createFlames(VILLAGE.x, VILLAGE.y, VILLAGE.z, 1.3); scene.add(api.fire.group);
  /** E.night 0..1: window panes, headlight, beam, glow sprites, the fire; the beam and sprites are only drawn while on */
  function setNight(n) {
    api.night = n; const k = look.set(n);
    for (const c of api.cars) { if (c.cone) c.cone.visible = k > 0.02; if (c.glow) c.glow.visible = k > 0.02; }
    return k;
  }

  const pose = () => {
    for (const c of api.cars) {
      const s = api.sC + c.off, q = RAIL.sample(s), pitch = -Math.atan2(q.slope * RAIL.DS, RAIL.DS);
      c.g.position.set(q.x, q.y + RAIL_TOP - 0.05, q.z); c.g.rotation.set(pitch, Math.atan2(q.ux, q.uz), 0, 'YXZ'); c.s = s; c.q = q;
      if (c.lamp) { _v.set(c.lampAt[0], c.lampAt[1], c.lampAt[2]).applyQuaternion(c.g.quaternion).add(c.g.position); c.lamp.x = _v.x; c.lamp.y = _v.y; c.lamp.z = _v.z; }
      if (c.body) { const p = c.g.position, r = c.g.quaternion; c.body.setNextKinematicTranslation({ x: p.x, y: p.y, z: p.z }); c.body.setNextKinematicRotation({ x: r.x, y: r.y, z: r.z, w: r.w }); }
    }
  };
  /** where door `k` (0..3) of the coaches is, on the platform side, at platform height */
  const doorPos = (stIdx, k) => { const s = st[stIdx], car = api.cars[k >> 1], q = RAIL.sample(api.sC + car.off + DOOR_AT[k & 1]); return { x: q.x + s.nx * s.side * 3.3, z: q.z + s.nz * s.side * 3.3, y: platY(s) }; };
  const waitSpot = (stIdx, k) => { const s = st[stIdx]; return onStation(s, k * 4 - 6, lc + 7.5); };
  const free = (k) => api.pax.find((q) => q.st === k && q.mode === 'off');
  const near = (k) => api.observer && Math.hypot(api.observer.x - st[k].x, api.observer.z - st[k].z) < 260;

  function arrive(k) {
    const terminus = k === 0 || k === st.length - 1;
    const alight = terminus && api.ran ? api.riders : Math.min(api.riders, 1 + Math.floor(rng() * 3)), board = 2 + Math.floor(rng() * 2);
    api.ran = true;
    api.boardAt = [];
    for (let i = 0; i < alight; i++) { const q = near(k) && i < 4 ? free(k) : null; if (q) { const d = doorPos(k, i % 4); Object.assign(q, { mode: 'out', x: d.x, z: d.z, y: d.y, fade: 0.01, wait: i * 1.6, path: [[...Object.values(onStation(st[k], (i - 1.5) * 3, lc))], [...Object.values(waitSpot(k, i))], [...Object.values(onStation(st[k], -st[k].half + 2, lc + 11))]] }); q.p.root.visible = false; } }
    api.riders -= alight;
    for (let i = 0; i < board; i++) { const q = near(k) ? free(k) : null; api.riders++; if (q) { const w = waitSpot(k, i), d = doorPos(k, (i * 3 + 1) % 4); Object.assign(q, { mode: 'in', x: w.x + 12, z: w.z, y: platY(st[k]), fade: 0.01, wait: 5 + i * 2.5, path: [[...Object.values(onStation(st[k], -st[k].half + 2, lc + 11))], [...Object.values(onStation(st[k], (i - 1.5) * 3 - 6, lc + 4))], [d.x, d.z]] }); const o = onStation(st[k], -st[k].half + 2, lc + 11); q.x = o.x; q.z = o.z; q.p.root.visible = false; } }
  }
  function stepPax(q, dt) {
    if (q.mode === 'off') return;
    if (q.wait > 0) { q.wait -= dt; q.p.root.visible = false; return; }
    q.p.root.visible = true; let anim = 'idle', sp = 0;
    if (q.path.length) { const [tx, tz] = q.path[0], dx = tx - q.x, dz = tz - q.z, d = Math.hypot(dx, dz), step = 1.35 * dt; if (d <= step) { q.x = tx; q.z = tz; q.path.shift(); } else { q.x += (dx / d) * step; q.z += (dz / d) * step; let e = Math.atan2(dx, dz) - q.h; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI; q.h += e * Math.min(1, dt * 8); } anim = 'walk'; sp = 1.0; }
    else { q.fade -= dt * 1.5; if (q.fade <= 0) { q.mode = 'off'; q.p.root.visible = false; return; } }   // arrived (the way out, or the door): they vanish into the crowd / the carriage
    if (q.fade < 1 && q.path.length) q.fade = Math.min(1, q.fade + dt * 1.5);
    q.p.root.scale.setScalar(clamp(q.fade, 0.01, 1)); q.p.animate(dt, anim, sp, false); q.p.place(q.x, q.y, q.z, q.h);
  }

  function update(dt) {
    const T = TRAIN, here = stops[api.idx];
    if (api.state === 'dwell') {
      if (api.arrived !== api.idx) { api.arrived = api.idx; arrive(api.idx); api.timer = T.dwell; }
      api.timer -= dt;
      if (api.timer <= 0 && !api.pax.some((q) => q.mode !== 'off' && q.st === api.idx)) { api.dir = api.idx === stops.length - 1 ? -1 : api.idx === 0 ? 1 : api.dir; api.state = 'run'; api.arrived = null; }
      else if (api.timer <= 0) api.timer = 0.5;
    } else {
      const target = stops[api.idx + api.dir], d = Math.abs(target - api.sC), vdes = Math.min(T.vmax, Math.sqrt(2 * T.dec * Math.max(0, d)) + 0.1);
      api.v += clamp(vdes - api.v, -T.dec * dt * 1.5, T.acc * dt); api.sC += api.dir * api.v * dt;
      if (d < 0.25 && api.v < 0.5 || (api.sC - target) * api.dir >= 0) { api.sC = target; api.v = 0; api.idx += api.dir; api.state = 'dwell'; }
    }
    void here; pose();
    for (const q of api.pax) stepPax(q, dt);
    for (const v of api.villagers) v.p.animate(dt, v.anim, 0, false);
    api.t += dt; api.fire.update(api.t, railLit(api.night));
  }
  api.points = () => api.cars.map((c) => ({ x: c.q?.x ?? 0, z: c.q?.z ?? 0 }));
  pose();
  return api;
}
