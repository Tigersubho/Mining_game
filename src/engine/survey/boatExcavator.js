import * as THREE from 'three';
import { createBoatExcavator } from './models.js';
import { heightAt, waterLevelAt } from '../world/terrain.js';
import { ISLAND_R, DEG } from '../config.js';
import { damp, clamp } from '../math.js';
import { armPose, armIK, CYCLE, DIG_BASE, DIG_PER_M } from './excavator.js';
import { findRoute } from '../gameplay/ats/plan.js';

/**
 * The dredge boat for ore under water (the land excavator cannot go there). A barge with a backhoe, moored beside the boat quay next to the spawn
 * (hub.js: the jetty at 150 degrees); its captain waits on the quay planks while it is out. Same API as Excavator: call(site) -> ETA seconds,
 * update(dt) -> 'dug' | 'gone' | null, state, site, progress, busy. States: docked -> going -> digging -> returning -> docked.
 * `call` also works while it is returning (it turns round from where it is); it returns null when the site cannot be reached over water.
 */
const QX = Math.cos(150 * DEG), QZ = Math.sin(150 * DEG), at = (s, l) => [QX * s - QZ * l, QZ * s + QX * l];
const DECK_Y = 2.0;                                                   // the quay deck height (hub.js `Y`)
export const BOAT_DOCK = (() => {
  const s = ISLAND_R + 6, [x, z] = at(s, 5.2), [dx, dz] = at(s, 1.4);   // the berth beside the quay, and the captain's spot on its planks
  return { x, z, h: Math.atan2(QX, QZ), driver: { x: dx, z: dz, y: DECK_Y, h: Math.atan2(x - dx, z - dz) } };
})();

const SPEED = 14, BITE = 5.2, DRAFT = 0.9, MAX_X = 10000;           // m/s, bite point ahead of the boat's origin, minimum water depth, Map 2 starts here
/** water a barge can float in */
export const floats = (x, z) => waterLevelAt(x, z) - heightAt(x, z) > DRAFT;

/** where the boat parks to dig `site`: the first floating point on rings round it (the bite point right over it if possible), within 20 m; null if none */
export function standPoint(site, wet = floats) {
  for (const r of [BITE, 3.5, 0, 8, 12, 16, 20]) {
    for (let k = 0; k < 16; k++) { const a = (k * Math.PI) / 8, x = site.x + Math.cos(a) * r, z = site.z + Math.sin(a) * r; if (wet(x, z)) return [x, z]; }
  }
  return null;
}
/** a route over water from `a` to `b` ([x, z] points, ends included) or null */
export function sailRoute(a, b, wet = floats) {
  const r = findRoute({ x: a[0], z: a[1] }, { x: b[0], z: b[1] }, (x, z) => !wet(x, z), { cell: 6, pad: 140, limit: 1090 });
  return r.ok ? r.pts : null;
}

export class BoatExcavator {
  constructor(scene, particles) {
    this.particles = particles; this.scene = scene; this.mesh = createBoatExcavator(); scene.add(this.mesh);
    this.x = BOAT_DOCK.x; this.z = BOAT_DOCK.z; this.h = BOAT_DOCK.h; this.t = 0; this.state = 'docked'; this.site = null; this.dur = 1; this.eta = 0; this.route = []; this.k = 0; this.stand = null; this.prevC = 0;
    this._v = new THREE.Vector3(); this.pose(0);
  }
  get busy() { return this.state !== 'docked'; }
  get progress() { return this.state === 'digging' ? clamp(this.t / this.dur, 0, 1) : this.state === 'returning' ? 1 : 0; }

  /** send it to dig out `site` ({ x, z, depth }); returns the ETA to opened ground in seconds, or null (nothing changes) if no water route reaches it */
  call(site) {
    if (this.state === 'going' || this.state === 'digging' || site.x > MAX_X) return null;
    const stand = standPoint(site); if (!stand) return null;
    const route = sailRoute([this.x, this.z], stand); if (!route) return null;
    this.site = site; this.stand = stand; this.route = route; this.k = 1; this.state = 'going'; this.t = 0; this.prevC = 0;
    this.dur = Math.ceil((DIG_BASE + DIG_PER_M * (site.depth ?? 4)) / CYCLE) * CYCLE;
    let len = 0; for (let i = 1; i < route.length; i++) len += Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]);
    this.eta = len / (SPEED * 0.8) + this.dur; return this.eta;
  }

  /** straight back to the berth, whatever it is doing (Skip) */
  reset() { this.state = 'docked'; this.site = null; this.x = BOAT_DOCK.x; this.z = BOAT_DOCK.z; this.h = BOAT_DOCK.h; this.pose(0); }

  /** steer along `route`; true on arrival at its end */
  sail(dt) {
    const to = this.route[this.k] ?? this.route.at(-1), dx = to[0] - this.x, dz = to[1] - this.z, d = Math.hypot(dx, dz), last = this.k >= this.route.length - 1;
    if (last ? d < 0.5 : d < 4) { if (last) return true; this.k++; return false; }
    let e = Math.atan2(dx, dz) - this.h; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI;
    this.h += clamp(e, -1.1 * dt, 1.1 * dt);
    const v = Math.min(SPEED, last ? d * 1.5 + 0.5 : SPEED) * (Math.abs(e) > 0.7 ? 0.35 : 1);
    this.x += Math.sin(this.h) * v * dt; this.z += Math.cos(this.h) * v * dt; return false;
  }

  pose(_dt, arm = null) {
    const m = this.mesh, u = m.userData, a = arm ?? { swing: 0, ...armIK(3.7, 0.5, 0.6), loaded: false };
    m.position.set(this.x, waterLevelAt(this.x, this.z) - 0.05 + Math.sin(this.t * 1.7 + this.x) * 0.04, this.z); m.rotation.set(Math.sin(this.t * 1.3) * 0.01, this.h, Math.sin(this.t * 1.1) * 0.012, 'YXZ');
    u.house.rotation.y = a.swing; u.boom.rotation.x = a.boom; u.stick.rotation.x = a.stick; u.bucket.rotation.x = a.bucket; if (u.load) u.load.visible = !!a.loaded;

  }
  bucketWorld() { this.mesh.updateMatrixWorld(true); return this.mesh.userData.bucket.getWorldPosition(this._v); }

  update(dt) {
    const s = this.site;
    if (this.state === 'docked') { this.t += dt; this.pose(dt); return null; }
    this.t += dt;
    if (this.state === 'going') {
      if (this.sail(dt)) { this.h = Math.atan2(s.x - this.x, s.z - this.z); this.state = 'digging'; this.t = 0; this.prevC = 0; }
      this.pose(dt); return null;
    }
    if (this.state === 'digging') {
      const arm = armPose(this.t, this.dur), w = waterLevelAt(s.x, s.z);
      this.h = damp(this.h, Math.atan2(s.x - this.x, s.z - this.z), 4, dt);
      this.pose(dt, arm);
      if (this.prevC < 0.24 && arm.c >= 0.24) this.particles?.burst(s.x, w, s.z, 0xcfe8f2, 10, 3.2, 3.6);                                       // the bucket bites in: a splash
      if (this.prevC < 0.76 && arm.c >= 0.76) { const b = this.bucketWorld(); this.particles?.burst(b.x, b.y - 0.3, b.z, 0x4a5a4e, 12, 1.6, 0.6); } // ... and tips its silt overboard
      this.prevC = arm.c;
      if (this.t >= this.dur) {
        const back = sailRoute([this.x, this.z], [BOAT_DOCK.x, BOAT_DOCK.z]);
        this.route = back ?? [[this.x, this.z], [BOAT_DOCK.x, BOAT_DOCK.z]]; this.k = 1; this.state = 'returning'; this.t = 0; return 'dug';
      }
      return null;
    }
    if (this.sail(dt)) { this.reset(); return 'gone'; }                                              // returning
    this.pose(dt); return null;
  }
}

