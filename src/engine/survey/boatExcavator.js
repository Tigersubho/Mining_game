import * as THREE from 'three';
import { createBoatExcavator } from './models.js';
import { heightAt, waterLevelAt } from '../world/terrain.js';
import { ISLAND_R, DEG } from '../config.js';
import { clamp, smoothstep } from '../math.js';
import { CYCLE, DIG_BASE, DIG_PER_M } from './excavator.js';
import { findRoute } from '../gameplay/ats/plan.js';

/**
 * The dredge boat for ore under water (the land excavator cannot go there). A work boat with a drilling arm (articulated boom, rotary auger to the bed), moored beside the boat quay next to the spawn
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

export const SPEED = 14, BITE = 5.2, DRAFT = 0.9, MAX_X = 10000;           // m/s, bite point ahead of the boat's origin, minimum water depth, Map 2 starts here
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

// ---- physics. Planar: surge u / sway v / yaw rate r with thrust, drag and a rudder lag. Vertical: heave / pitch / roll as spring-dampers on the water surface under 4 hull points.
const ACC = 1.6, D1 = 0.06, D2 = (ACC - D1 * SPEED) / (SPEED * SPEED);   // full-thrust accel, linear + quadratic drag, so the top speed is SPEED
const HEAVE = [5.5, 0.5], PITCH = [3.5, 0.4], ROLL = [2.8, 0.25];        // [natural frequency rad/s, damping ratio]
const PTS = [[0, 5.0], [0, -4.4], [-1.6, 0], [1.6, 0]];                   // bow, stern, port, starboard hull points (local x, z)
const L1 = 3, L2 = 2.6, TIP = 1.9, BASE_Z = 1.0;                          // boom / stick lengths, rig height over the water line, slew axis z
const DEPLOY = 3, LOWER = 3.5, STOW = 2.5, STEP = 1 / 30;                 // seconds: arm swings out, drill lowers (and lifts), arm folds away; physics step
export const HEAD = 1.8;                                                  // the auger + cutter hang this far below the string's end
export const BOAT_TOP = 1.9;                                              // highest point over the water line with the arm, mast and A-frame stowed (the test measures it)
/** the water surface: the lake/river level plus a small swell (spatial, so the hull pitches and rolls) */
export const swell = (x, z, T) => waterLevelAt(x, z) + 0.045 * Math.sin(0.7 * x + 0.4 * z + 1.6 * T) + 0.03 * Math.sin(-0.5 * x + 0.8 * z + 2.1 * T + 1) + 0.015 * Math.sin(1.3 * x + 1.1 * z + 3 * T);
const wrap = (e) => { while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI; return e; };
const accel = ([f, z], q, w, t) => -f * f * (q - t) - 2 * z * f * w;
const Z = new THREE.Vector3(0, 0, 1), dir = new THREE.Vector3();
const seg = (mesh, a, b) => { dir.subVectors(b, a); const len = dir.length() || 1e-3; mesh.position.copy(a).addScaledVector(dir, 0.5); mesh.scale.z = len; mesh.quaternion.setFromUnitVectors(Z, dir.divideScalar(len)); };

export class BoatExcavator {
  constructor(scene, particles) {
    this.particles = particles; this.scene = scene; this.mesh = createBoatExcavator(); scene.add(this.mesh);
    this.state = 'docked'; this.site = null; this.dur = 1; this.eta = 0; this.route = []; this.k = 0; this.stand = null; this.t = 0; this.T = 0;
    this.y = waterLevelAt(BOAT_DOCK.x, BOAT_DOCK.z); this.vy = this.p = this.vp = this.q = this.vq = 0; this.mastK = 1; this.f = [0, 0, 0, 0]; this.pt = [0, 0, 0, 0];
    this.ext = this.L = this.slew = this.D = this.spin = this.bf = this.lf = this.thr = this.rt = this.wk = 0; this.splashed = false;
    this._v = new THREE.Vector3(); this._w = new THREE.Vector3(); this._m = new THREE.Vector3(); this.reset();
  }
  get busy() { return this.state !== 'docked'; }
  get progress() { return this.state === 'digging' ? clamp(this.t / this.dur, 0, 1) : this.state === 'returning' ? 1 : 0; }

  /** send it to dig out `site` ({ x, z, depth }); returns the ETA to opened ground in seconds, or null (nothing changes) if no water route reaches it */
  call(site) {
    if (this.state === 'going' || this.state === 'digging' || site.x > MAX_X) return null;
    const stand = standPoint(site); if (!stand) return null;
    const route = sailRoute([this.x, this.z], stand); if (!route) return null;
    this.site = site; this.stand = stand; this.route = route; this.k = 1; this.state = 'going'; this.t = 0;
    this.dur = Math.ceil((DIG_BASE + DIG_PER_M * (site.depth ?? 4)) / CYCLE) * CYCLE;
    let len = 0; for (let i = 1; i < route.length; i++) len += Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]);
    this.eta = len / (SPEED * 0.8) + this.dur + 8; return this.eta;                               // (+8 s: it has to get up to speed)
  }

  /** straight back to the berth, whatever it is doing (Skip) */
  reset() {
    const u = this.mesh.userData; u.slew.rotation.y = u.boom.rotation.x = 0; u.stick.rotation.x = -Math.PI; u.rig.rotation.x = Math.PI;       // arm folded flat
    this.state = 'docked'; this.site = null; this.x = BOAT_DOCK.x; this.z = BOAT_DOCK.z; this.h = BOAT_DOCK.h; this.u = this.v = this.r = 0; this.ext = this.L = this.spin = 0; this.t = 0; this.pose();
  }

  /** steer along `route`: sets the throttle and yaw-rate demand; true on arrival at its end */
  sail() {
    const to = this.route[this.k] ?? this.route.at(-1), dx = to[0] - this.x, dz = to[1] - this.z, d = Math.hypot(dx, dz), last = this.k >= this.route.length - 1;
    if (last ? d < 0.5 : d < 4 + 0.6 * Math.abs(this.u)) { if (last) return true; this.k++; return false; }
    const e = wrap(Math.atan2(dx, dz) - this.h), vd = (last ? Math.min(SPEED, 0.3 + Math.sqrt(0.5 * d)) : SPEED) * (1 - 0.65 * clamp(Math.abs(e) / 0.8, 0, 1));
    this.thr = clamp((D1 * vd + D2 * vd * vd + 1.5 * (vd - this.u)) / ACC, -0.6, 1);
    this.rt = clamp(e * 1.6, -1.1, 1.1) * clamp(Math.abs(this.u) / 4, 0.4, 1); return false;       // the rudder bites with speed (a prop-wash floor at low speed)
  }

  /** arm + drill from the dig timeline: the arm swings out over the site, the drill lowers to the bed and burrows `site.depth` into it, lifts, and the arm folds away */
  armPose(t, step) {
    const s = this.site, T0 = DEPLOY + LOWER, T1 = this.dur - STOW - LOWER;
    this.ext = Math.min(smoothstep(0, DEPLOY, t), 1 - smoothstep(this.dur - STOW, this.dur, t));
    this.lf = Math.min(smoothstep(DEPLOY, T0, t), 1 - smoothstep(T1, T1 + LOWER, t));
    this.bf = clamp((t - T0) / Math.max(1, T1 - T0), 0, 1);
    const c = Math.cos(this.h), sn = Math.sin(this.h), dx = s.x - this.x, dz = s.z - this.z;
    const lx = dx * c - dz * sn, lz = dx * sn + dz * c - BASE_Z;                                   // the site in the boat's frame, from the slew axis
    this.slew = Math.atan2(lx, lz); this.D = clamp(Math.hypot(lx, lz), 2.4, L1 + L2 - 0.3);
    const dy = TIP - 0.9 - 0.28, d = Math.hypot(this.D, dy), a = Math.atan2(dy, this.D) + Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)), b = Math.atan2(dy - L1 * Math.sin(a), this.D - L1 * Math.cos(a));
    const e = this.ext, u = this.mesh.userData, boom = -a * e, stick = -Math.PI + (a - b + Math.PI) * e;   // (+ is down; the folded stick lies back along the boom)
    u.slew.rotation.y = this.slew * e; u.boom.rotation.x = boom; u.stick.rotation.x = stick; u.rig.rotation.x = -(boom + stick);
    this.L = Math.max(0, this.lf * (this.y + TIP - (heightAt(s.x, s.z) - (s.depth ?? 0) * this.bf)) - HEAD);   // (the cutter's tip reaches the bed)
    this.spin = this.L > 0.05 ? Math.min(1, this.spin + step * 0.8) : Math.max(0, this.spin - step * 1.5);
  }

  /** one fixed physics step of `d` seconds; returns 'dug' | 'gone' | null */
  step(d) {
    const s = this.site; this.T += d; this.t += d; let ev = null, ex = 0, ez = 0; this.thr = this.rt = 0;
    if (this.state === 'going' && this.sail()) { this.state = 'digging'; this.t = 0; }
    else if (this.state === 'returning' && this.sail()) { this.reset(); return 'gone'; }
    if (this.state === 'digging') {
      const hT = Math.atan2(s.x - this.x, s.z - this.z) - Math.PI / 2;                              // beam-on to the site: the arm works over the starboard side
      this.rt = clamp(wrap(hT - this.h) * 1.2, -0.5, 0.5); this.armPose(this.t, d);
      // dynamic positioning: thrusters hold the stand point against drift and against the drill's push-back
      const sn = Math.sin(this.h), c = Math.cos(this.h), wx = sn * this.u + c * this.v, wz = c * this.u - sn * this.v, push = 0.08 * this.bf * (this.L > 1 ? 1 : 0);
      let ax = 0.9 * (this.stand[0] - this.x) - 1.8 * wx - push * c, az = 0.9 * (this.stand[1] - this.z) - 1.8 * wz + push * sn; const am = Math.hypot(ax, az); if (am > 1) { ax /= am; az /= am; }
      ex = ax * sn + az * c; ez = ax * c - az * sn;
      this.plumes();
      if (this.t >= this.dur) {
        this.armPose(this.dur, d);                                                                  // (fully stowed before it sails)
        const back = sailRoute([this.x, this.z], [BOAT_DOCK.x, BOAT_DOCK.z]);
        this.route = back ?? [[this.x, this.z], [BOAT_DOCK.x, BOAT_DOCK.z]]; this.k = 1; this.state = 'returning'; this.t = 0; ev = 'dug';
      }
    } else { this.ext = this.L = this.bf = this.lf = 0; this.spin = Math.max(0, this.spin - d * 1.5); }
    if (this.state === 'docked') {                                                                  // moored: it only surges a few cm on its lines
      const o = 0.03 * Math.sin(0.5 * this.T); this.x = BOAT_DOCK.x - Math.cos(BOAT_DOCK.h) * o; this.z = BOAT_DOCK.z + Math.sin(BOAT_DOCK.h) * o; this.u = this.v = this.r = 0;
    } else {
      const u = this.u;
      this.u += (ACC * this.thr - D1 * u - D2 * u * Math.abs(u) + ex) * d;
      this.v += (-1.5 * this.v - 0.35 * u * this.r + ez) * d;                                      // sideslip: damped, thrown outward in turns
      this.r += (this.rt - this.r) * (1 - Math.exp(-d / 0.8));                                      // yaw inertia (rudder lag)
      this.h += this.r * d;
      this.x += (Math.sin(this.h) * this.u + Math.cos(this.h) * this.v) * d; this.z += (Math.cos(this.h) * this.u - Math.sin(this.h) * this.v) * d;
    }
    this.floatHull(d); this.wash(d); this.pose(d);
    return ev;
  }

  /** heave / pitch / roll: spring-dampers toward the surface under the 4 hull points, shifted by the arm's weight (list to its side, bow down) and the drill's chatter */
  floatHull(d) {
    const c = Math.cos(this.h), sn = Math.sin(this.h), f = this.f; let sum = 0;
    for (let i = 0; i < 4; i++) { f[i] = swell(this.x + PTS[i][0] * c + PTS[i][1] * sn, this.z - PTS[i][0] * sn + PTS[i][1] * c, this.T); sum += f[i]; }
    const e = this.ext, lat = this.D * Math.sin(this.slew) * e, fwd = this.D * Math.cos(this.slew) * e, drill = this.L > 1 ? 1 : 0, shake = this.spin * drill, u = this.u;
    const yT = sum / 4 - 0.03 * e - 0.004 * Math.abs(u);
    const pT = -Math.atan2(f[0] - f[1], 9.4) + 0.025 * e + 0.006 * fwd - 0.006 * u + 0.004 * shake * Math.sin(41 * this.T);
    const qT = Math.atan2(f[3] - f[2], 3.2) - 0.012 * lat * (1 + 0.4 * drill) + 0.006 * u * this.r + 0.005 * shake * Math.sin(29 * this.T);
    this.vy += accel(HEAVE, this.y, this.vy, yT) * d; this.y += this.vy * d;
    this.vp += accel(PITCH, this.p, this.vp, pT) * d; this.p += this.vp * d;
    this.vq += accel(ROLL, this.q, this.vq, qT) * d; this.q += this.vq * d;
  }

  /** bow wave and wake: foam bursts at the bow and the stern quarters while it moves */
  wash(d) {
    const u = Math.abs(this.u); if (u < 1.5 || !this.particles) return;
    this.wk -= d; if (this.wk > 0) return; this.wk = 0.12;
    const sn = Math.sin(this.h), c = Math.cos(this.h), w = swell(this.x, this.z, this.T) + 0.05;
    this.particles.burst(this.x + sn * 5.4, w, this.z + c * 5.4, 0xe8f4f8, 2, 0.8 + 0.15 * u, 0.8, 0.6);
    for (const k of [-1, 1]) this.particles.burst(this.x - sn * 5 + c * k * 1.2, w, this.z - c * 5 - sn * k * 1.2, 0xdcecf2, 1, 0.5, 0.3, 0.6);
  }

  /** drilling water effects: a splash as the head goes in, then pulsing silt at the bed, bubbles and a spoil cloud at the surface */
  plumes() {
    const s = this.site, P = this.particles, pt = this.pt, now = this.T; if (!P) return;
    if (this.L <= 0.5) { this.splashed = false; return; }
    if (!this.splashed) { this.splashed = true; P.burst(s.x, waterLevelAt(s.x, s.z), s.z, 0xcfe8f2, 10, 3.2, 3.6); }
    if (this.lf < 0.95) return;
    if (now - pt[0] > 0.5) { pt[0] = now; P.burst(s.x, heightAt(s.x, s.z) + 0.2, s.z, 0x6b5c45, 6, 1.4, 2.2); }
    if (now - pt[1] > 0.35) { pt[1] = now; P.burst(s.x, waterLevelAt(s.x, s.z), s.z, 0xcfe8f2, 2, 0.6, 1.5, 0.4); }
    if (now - pt[2] > 0.7) { pt[2] = now; P.burst(s.x, waterLevelAt(s.x, s.z) + 0.05, s.z, 0x8b7d5e, 3, 1.2, 1.0, 1.2); }
  }

  /** put the mesh where the physics says; animate the drill string and auger, the mast and A-frame, the mooring lines */
  pose(d = STEP) {
    const m = this.mesh, u = m.userData;
    m.position.set(this.x, this.y, this.z); m.rotation.set(this.p, this.h, this.q, 'YXZ');
    u.string.scale.y = Math.max(this.L, 0.001); u.string.visible = u.drillHead.visible = this.L > 0.02; u.drillHead.position.y = -this.L;
    u.rig.position.x = this.spin * 0.012 * (this.L > 1 ? 1 : 0) * Math.sin(53 * this.T);            // the head shudders
    u.auger.rotation.y += this.spin * 0.25; u.motor.rotation.y = u.auger.rotation.y;
    const up = this.state === 'docked' || this.state === 'digging' ? 1 : 0; this.mastK += (up - this.mastK) * (1 - Math.exp(-3 * d)); if (Math.abs(up - this.mastK) < 0.005) this.mastK = up;
    u.mast.rotation.x = (Math.PI / 2) * (1 - this.mastK); u.radar.rotation.y += this.mastK * 0.12; u.beacon.visible = this.mastK < 1 || Math.sin(this.T * 6) > -0.2;
    u.aframe.rotation.x = -(Math.PI / 2) * (1 - this.ext) - 0.2 * this.ext;
    this.moor();
  }

  /** two mooring lines from the starboard cleats to the quay: taut when the swell lifts / pushes the boat off, sagging when it comes in */
  moor() {
    const L = this.mesh.userData.lines, on = this.state === 'docked'; for (const l of L) for (const q of l) q.visible = on;
    if (!on) return;
    const q = this._v, a = this._w, b = this._m, S = ISLAND_R + 6; this.mesh.updateMatrixWorld(true);
    [[1.4, 2.8, 4.3], [1.4, -4.3, -5.8]].forEach(([cx, cz, qz], i) => {
      const p = at(S + qz, 2.8); q.set(p[0], DECK_Y, p[1]); this.mesh.worldToLocal(q);              // the quay bollard in boat coordinates
      a.set(cx, 0.75, cz); const rest = Math.hypot(1.0, DECK_Y - waterLevelAt(BOAT_DOCK.x, BOAT_DOCK.z) - 0.75, qz - cz), sag = clamp((rest + 0.04 - a.distanceTo(q)) * 8, 0, 0.4);
      b.copy(a).lerp(q, 0.5); b.y -= sag; seg(L[i][0], a, b); seg(L[i][1], b, q);
    });
  }

  /** advance `dt` seconds in fixed physics steps (dt is clamped at 0.25 s) */
  update(dt) {
    dt = Math.min(dt, 0.25); const n = Math.max(1, Math.ceil(dt / STEP)); let ev = null;
    for (let i = 0; i < n; i++) ev = this.step(dt / n) ?? ev; return ev;
  }
}
