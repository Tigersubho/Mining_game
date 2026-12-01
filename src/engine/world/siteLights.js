import * as THREE from 'three';
import { railLit, glowPoints } from './railLights.js';
import { heightAt } from './terrain.js';

/**
 * Phase 4: the night look of everything on Map 1 that is outside the cities, the railway and the villages: the construction site, the expressway and
 * its tunnel, the mines, the lake pier, the company halls' fronts, the farmers' lanterns, the camp. Reuses the lamp pool (lampPool.js: glow sprite + the
 * few real lights that follow the player), and adds only three shared things, all driven by ONE `update(night, t)` per frame:
 *   - an AMBER BEACON material (`look.beacon`): dull amber by day, a bright flash about once a second at night (HDR, so the bloom picks it up)
 *   - a WORK-LIGHT material (`look.work`): a pale lamp housing by day, a hot white lamp at night
 *   - ONE additive mesh with every light CONE and light POOL on the ground (`look.geo`: floodlight beams, door pools), black by day
 *   plus one Points object for the static beacons' glow (`look.flash(x, y, z)`).
 * Nothing allocates per frame; by day `update` returns at once.
 */
export const siteLit = railLit;                                           // 0 by day .. ~0.28 at EVENING .. 1 at NIGHT
export const SITE_KNOBS = { beaconHz: 0.9, beaconDuty: 0.22, beaconLow: 0.07, coneGlow: 0.17, poolGlow: 0.22, workDay: 0.62, workNight: 2.1, beaconNight: 3.0 };

/** 1 while an amber beacon is lit, `low` (a dull glint) between flashes */
export const beaconBlink = (t, hz = SITE_KNOBS.beaconHz, duty = SITE_KNOBS.beaconDuty, low = SITE_KNOBS.beaconLow) => (((t * hz) % 1 + 1) % 1 < duty ? 1 : low);

/** register a lamp with the shared pool when there is one (a ctx, or a Batch the pool was hung on) */
export const addLamp = (src, o) => (src?.lamps ?? src?.glow?.lamps)?.add(o) ?? null;

/** a bulb (glow batch: pale by day, bright at night) + its pooled lamp. `o` = lamp options (intensity, range, size, prio, color, onAt, flick) */
export function bulb(ctx, x, y, z, o = {}, size = 0.3, ry = 0) {
  ctx.glow.box(x, y, z, size, size * 0.75, size, o.color ?? 0xfff1c0, ry);
  return addLamp(ctx, { x, y: y - 0.15, z, color: o.color ?? 0xffe2a8, intensity: 55, range: 18, onAt: 0.05, size: 2.4, prio: 1.4, ...o });
}

/** merged additive geometry of light cones (apex at a lamp, fading to nothing at the far end) and ground pools (terrain-following fans) */
export class NightGeo {
  constructor() { this.pos = []; this.col = []; this.idx = []; }
  get count() { return this.pos.length / 3; }
  _v(x, y, z, r, g, b) { this.pos.push(x, y, z); this.col.push(r, g, b); return this.pos.length / 3 - 1; }
  /** a cone from (ax,ay,az) opening towards (bx,by,bz), radius r at the far end */
  cone(ax, ay, az, bx, by, bz, r, rgb = [1, 0.93, 0.72], k = 1, seg = 10) {
    let dx = bx - ax, dy = by - ay, dz = bz - az; const L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L;
    let ux = dy * 0 - dz * 1, uy = dz * 0 - dx * 0, uz = dx * 1 - dy * 0;                     // dir x up(0,1,0)
    if (Math.hypot(ux, uy, uz) < 1e-3) { ux = 1; uy = 0; uz = 0; }
    const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
    const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
    const a = this._v(ax, ay, az, rgb[0] * k, rgb[1] * k, rgb[2] * k), ring = [];
    for (let i = 0; i < seg; i++) { const t = (i / seg) * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r; ring.push(this._v(bx + ux * c + vx * s, by + uy * c + vy * s, bz + uz * c + vz * s, 0, 0, 0)); }
    for (let i = 0; i < seg; i++) this.idx.push(a, ring[i], ring[(i + 1) % seg]);
  }
  /** a soft pool of light on the ground (follows the terrain, `lift` metres above it): bright in the middle, nothing at the rim */
  pool(cx, cz, r, rgb = [1, 0.9, 0.62], k = 1, { rings = 3, seg = 16, lift = 0.16, y = null } = {}) {
    const H = (x, z) => (y == null ? heightAt(x, z) : y) + lift;                                  // (y: a flat surface such as a rig deck, instead of the terrain)
    const c = this._v(cx, H(cx, cz), cz, rgb[0] * k, rgb[1] * k, rgb[2] * k);
    let prev = null;
    for (let q = 1; q <= rings; q++) {
      const f = q / rings, w = Math.pow(1 - f, 1.7) * k, cur = [];
      for (let i = 0; i < seg; i++) { const t = (i / seg) * Math.PI * 2, x = cx + Math.cos(t) * r * f, z = cz + Math.sin(t) * r * f; cur.push(this._v(x, H(x, z), z, rgb[0] * w, rgb[1] * w, rgb[2] * w)); }
      for (let i = 0; i < seg; i++) {
        const j = (i + 1) % seg;
        if (!prev) this.idx.push(c, cur[i], cur[j]); else this.idx.push(prev[i], cur[i], cur[j], prev[i], cur[j], prev[j]);
      }
      prev = cur;
    }
  }
  build(material) {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setIndex(this.idx);
    const m = new THREE.Mesh(g, material); m.frustumCulled = false; m.renderOrder = 4; m.name = 'siteLightGeo'; return m;
  }
}

/** the shared night look of the sites of a world (one per ctx: `getSiteLook(ctx)`); `finish(scene)` adds its meshes once everything is built */
export function createSiteLook() {
  const uni = { uK: { value: 0 }, uScale: { value: 600 } };
  const beacon = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.17, 0.02), fog: false });
  const work = new THREE.MeshBasicMaterial({ color: new THREE.Color(SITE_KNOBS.workDay, SITE_KNOBS.workDay, SITE_KNOBS.workDay * 0.94) });
  const cone = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, color: 0x000000 });
  const flashes = [];
  const look = {
    geo: new NightGeo(), uni, beacon, work, cone, flashes, k: 0, blink: 1, mesh: null, points: null,
    /** a static flashing beacon's glow sprite (in the Points object made by finish) */
    flash(x, y, z, size = 2.2, color = 0xffa81c) { flashes.push({ x, y, z, size, color }); },
    /** once per frame: night = E.night (0..1), t = seconds */
    update(night, t) {
      const k = railLit(night);
      if (k === 0 && look.k === 0) return k;
      look.k = k; const b = beaconBlink(t); look.blink = b;
      uni.uK.value = k * b;
      const on = k * b, N = SITE_KNOBS.beaconNight;
      beacon.color.setRGB(0.3 + (N - 0.3) * on, 0.17 + (N * 0.55 - 0.17) * on, 0.02 + 0.2 * on);
      const w = SITE_KNOBS.workDay + (SITE_KNOBS.workNight - SITE_KNOBS.workDay) * k; work.color.setRGB(w, w, w * (0.94 - 0.1 * k));
      cone.color.setScalar(k);       // (the vertex colours hold the shape; this is the 0..1 night level)
      if (look.mesh) look.mesh.visible = k > 0.005;
      if (look.points) look.points.visible = k > 0.005;
      return k;
    },
    finish(scene) {
      if (!look.mesh) { look.mesh = look.geo.build(cone); if (look.mesh) { look.mesh.visible = false; scene?.add(look.mesh); } }
      if (!look.points && flashes.length) { look.points = glowPoints(flashes, uni); look.points.name = 'siteFlash'; look.points.visible = false; scene?.add(look.points); }
      return look;
    },
    dispose() { beacon.dispose(); work.dispose(); cone.dispose(); look.mesh?.geometry.dispose(); look.points?.geometry.dispose(); look.points?.material.dispose(); },
  };
  return look;
}

/** the world's shared look: created on first use; its per-frame update is hung on `ctx.updaters` (reads the lamp pool's night level) */
export function getSiteLook(ctx) {
  if (ctx.site) return ctx.site;
  const look = ctx.site = createSiteLook();
  ctx.updaters?.push((dt, t) => { look.uni.uScale.value = ctx.lamps?.uni?.uScale?.value ?? 600; look.update(ctx.lamps?.night ?? 0, t); });
  return look;
}

/** the lit front of a company hall / office: two wall lamps beside the door (bulb + pooled lamp), a warm pool on the pavement, a spot lamp for the sign.
 *  (x, z) = the door, (nx, nz) = the unit vector pointing OUT of the building, w = door width, h = door height; signY = world y of the sign (optional) */
export function hallFront(ctx, { x, z, Y, nx = 0, nz = -1, w = 3.6, h = 3.4, signY = null, color = 0xffe2b0, pool = true }) {
  const tx = -nz, tz = nx, out = [];
  for (const s of [-1, 1]) {
    const px = x + tx * s * (w / 2 + 0.9) + nx * 0.4, pz = z + tz * s * (w / 2 + 0.9) + nz * 0.4;
    out.push(bulb(ctx, px, Y + h + 0.3, pz, { color, intensity: 48, range: 16, size: 2.2, prio: 1.5 }, 0.3));
  }
  if (signY != null) out.push(addLamp(ctx, { x: x + nx * 1.6, y: signY + 1.4, z: z + nz * 1.6, color: 0xfff1d0, intensity: 40, range: 14, onAt: 0.05, size: 1.8, prio: 1.9 }));
  if (pool) getSiteLook(ctx).geo.pool(x + nx * 2.6, z + nz * 2.6, 4.6, [1, 0.86, 0.55], SITE_KNOBS.poolGlow * 2);
  return out;
}

/** warm lit window panes (dark glass by day, shop-front light at night: they go in the shared `ctx.shop` batch) */
export function litPane(ctx, x, y, z, w, h, d, ry = 0, color = 0xffd890) { ctx.shop?.box(x, y, z, w, h, d, color, ry); }

/** a standalone layer of ground pools for a site that has no shared site look (the Map 2 rig deck): `layer.geo.pool(...)`, then `layer.finish()` once; lit by railLit(ctx.lamps.night) */
export function createPoolLayer(ctx) {
  const geo = new NightGeo();
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, color: 0x000000 });
  return {
    geo,
    finish() {
      const mesh = geo.build(mat); if (!mesh) return null;
      mesh.visible = false; ctx.scene.add(mesh);
      ctx.updaters?.push(() => { const k = railLit(ctx.lamps?.night ?? 0); mat.color.setScalar(k); mesh.visible = k > 0.005; });
      return mesh;
    },
  };
}
