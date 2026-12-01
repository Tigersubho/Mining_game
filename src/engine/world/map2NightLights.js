import { placeProp } from './propInstances.js';
import * as THREE from 'three';
import { Batch } from './batch.js';
import { lampOnFactor } from './lampPool.js';

/**
 * The night look of the Map 2 airbase and roads (shared by map2Airbase.js and map2Roads.js). Nothing here allocates per frame.
 *
 *   createNightLights(ctx)  -> NL: a few "light groups". A group is ONE merged mesh of small light fixtures (one MeshBasicMaterial with vertex colours, so
 *                              ONE draw call per group) plus ONE Points object of soft glow sprites; the group's brightness is `material.color` (a scalar) and
 *                              the sprite uniform `uK`, both driven by k(night, t): 0 by day (the fixture is a dark lens, `base`), 1 when on. Blinking = k contains blink().
 *   NL.group(name, { base, gain, k, fade })  -> g.box(x, y, z, w, h, d, color, glowSize?)   (world coordinates)
 *   NL.pool(x, y, z, r, color, gain)   a pool of light on the ground (additive disc, brighter in the middle), all pools one mesh
 *   NL.lamp({ x, y, z, ... })          a lamp of the shared pool (ctx.lamps, absent in a bare ctx): glow sprite + a real light when it is among the nearest
 *   NL.posts                           a Batch of ordinary (unlit) posts / poles, built with ctx.propMat
 *   NL.finish()                        builds everything into ctx.scene and starts the per-frame updater (night = ctx.lamps.night, set by the lamp pool each frame)
 */
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** the street / mast lamp heads: fully on 0.15 after the lamps' onAt (0.05), as the pooled lamps */
export const lampK = (night) => lampOnFactor(night, 0.05);
/** airfield lights (runway, taxiway, PAPI, beacon): fully on from EVENING (E.night about 0.18), off by day */
export const runwayK = (night) => clamp01((night - 0.02) / 0.1);
/** a shared square wave 0/1: `duty` of every `period` seconds is on */
export const blink = (t, period = 1, duty = 0.5, phase = 0) => ((((t + phase) % period) + period) % period < period * duty ? 1 : 0);
/** the flash of an obstruction / barrier light: runway lights' level times a 1 s blink */
export const flashK = (night, t, phase = 0) => runwayK(night) * blink(t, 1, 0.45, phase);

const VS = `attribute vec3 aColor; attribute float aSize; uniform float uK, uB, uScale, uF0, uF1; varying vec3 vC; varying float vA;
  void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z;
    vA = uK * uB * (1.0 - smoothstep(uF0, uF1, d)) * smoothstep(0.8, 3.0, d); vC = aColor;
    gl_PointSize = clamp(aSize * uScale / max(d, 0.5), 3.0, 88.0); gl_Position = projectionMatrix * mv; }`;
const FS = `varying vec3 vC; varying float vA;
  void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float q = max(1.0 - r, 0.0); float a = pow(q, 1.7) * vA; if (a < 0.003) discard; gl_FragColor = vec4(vC * a * 1.35 + vec3(0.45) * pow(q, 7.0) * vA, 1.0); }`;

function spritesOf(g) {
  const n = g.sprites.length; if (!n) return null;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), c = new THREE.Color();
  g.sprites.forEach((l, i) => { pos.set([l.x, l.y, l.z], i * 3); c.set(l.color); col.set([c.r, c.g, c.b], i * 3); size[i] = l.size; });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3)); geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const m = new THREE.ShaderMaterial({ uniforms: g.uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, vertexShader: VS, fragmentShader: FS });
  const p = new THREE.Points(geo, m); p.frustumCulled = false; p.renderOrder = 5; p.name = `${g.name} glow`; p.visible = false; return p;
}

/** every pool of light on the ground as one geometry: concentric elliptical rings whose colour falls off smoothly (about (1 - t)^3 in linear light, so it looks soft in sRGB
 *  and has no hard rim); the centre is a warm pale tone, never full white (the material scales it again). `rz` = the radius along z (r along x). */
const POOL_RINGS = 7;
function poolsGeometry(list, seg = 24) {
  const pos = [], col = [], idx = [], c = new THREE.Color();
  for (const p of list) {
    const o = pos.length / 3; c.set(p.color); const rz = p.rz ?? p.r;
    pos.push(p.x, p.y, p.z); col.push(c.r, c.g, c.b);
    for (let j = 1; j <= POOL_RINGS; j++) {
      const t = j / POOL_RINGS, f = (1 - t) ** 3;
      for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; pos.push(p.x + Math.cos(a) * p.r * t, p.y, p.z + Math.sin(a) * rz * t); col.push(c.r * f, c.g * f, c.b * f); }
    }
    for (let i = 0; i < seg; i++) idx.push(o, o + 1 + ((i + 1) % seg), o + 1 + i);
    for (let j = 1; j < POOL_RINGS; j++) {
      const a0 = o + 1 + (j - 1) * seg, a1 = o + 1 + j * seg;
      for (let i = 0; i < seg; i++) { const n = (i + 1) % seg; idx.push(a0 + i, a0 + n, a1 + i, a0 + n, a1 + n, a1 + i); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeBoundingSphere();
  return g;
}

export function createNightLights(ctx, { name = 'night lights' } = {}) {
  const groups = [], pools = [], posts = new Batch(), root = new THREE.Group();
  root.name = name;
  const NL = {
    root, posts, groups, pools, built: false, poolMesh: null, poolMat: null, tickCount: 0,
    group(gname, { base = 0.08, gain = 1.25, k = lampK, fade = [160, 320] } = {}) {
      const g = {
        name: gname, base, gain, k, batch: new Batch(), sprites: [], mesh: null, points: null, mat: null, kv: 0,
        uni: { uK: { value: 0 }, uB: { value: 1 }, uScale: { value: 700 }, uF0: { value: fade[0] }, uF1: { value: fade[1] } },
        count: 0,
        box(x, y, z, w, h, d, color, glow = 0, ry = 0) { g.batch.box(x, y, z, w, h, d, color, ry); g.count++; if (glow) g.sprites.push({ x, y, z, color, size: glow }); return g; },
      };
      groups.push(g); return g;
    },
    pool(x, y, z, r, color = 0xfff1c4, rz = r) { pools.push({ x, y, z, r, rz, color }); return NL; },
    lamp(o) { return ctx.lamps?.add({ color: 0xfff1c4, intensity: 90, range: 24, onAt: 0.05, size: 3.2, prio: 1.2, ...o }) ?? null; },
    /** drive the groups; no allocation */
    update(night, t, scale = 700) {
      NL.tickCount++;
      for (const g of groups) {
        const k = g.k(night, t); g.kv = k;
        if (g.mat) g.mat.color.setScalar(g.base + (g.gain - g.base) * k);
        g.uni.uK.value = k; g.uni.uB.value = 0.75 + 0.5 * clamp01(night); g.uni.uScale.value = scale;   // (the glow sprites are a little stronger at night than at evening)
        if (g.points) g.points.visible = k > 0.01;
      }
      if (NL.poolMesh) { const k = lampK(night); NL.poolMat.color.setScalar(0.4 * k); NL.poolMesh.visible = k > 0.01; }
    },
    finish() {
      if (NL.built) return NL; NL.built = true;
      for (const g of groups) {
        g.mat = new THREE.MeshBasicMaterial({ vertexColors: true });
        g.mesh = g.batch.build(g.mat, { castShadow: false, receiveShadow: false });
        if (g.mesh) { g.mesh.name = g.name; root.add(g.mesh); }
        g.points = spritesOf(g); if (g.points) root.add(g.points);
      }
      const pm = posts.build(ctx.propMat ?? new THREE.MeshStandardMaterial({ vertexColors: true }), { castShadow: true, receiveShadow: false }); if (pm) { pm.name = `${name} posts`; root.add(pm); }
      if (pools.length) {
        NL.poolMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -12, fog: false });
        NL.poolMesh = new THREE.Mesh(poolsGeometry(pools), NL.poolMat); NL.poolMesh.renderOrder = 3; NL.poolMesh.frustumCulled = false; NL.poolMesh.visible = false; NL.poolMesh.name = `${name} pools`; root.add(NL.poolMesh);
      }
      ctx.scene?.add(root);
      NL.update(0, 0);
      ctx.updaters?.push((dt, time) => { if (ctx.scene && ctx.scene.visible === false) return; NL.update(ctx.lamps?.night ?? 0, time, ctx.lamps?.uni?.uScale?.value ?? 700); });
      return NL;
    },
  };
  return NL;
}

/** a street lamp post with a lit head: pole + arm in NL.posts, head in `grp`, a pooled lamp. (x, z) world, y = ground; `ry` = the direction the arm points */
export function streetLamp(NL, grp, x, y, z, { h = 8, arm = 1.6, ry = 0, color = 0x4b5157, intensity = 150, range = 26, size = 3.6 } = {}) {
  const ax = Math.sin(ry) * arm, az = Math.cos(ry) * arm;
  const inst = placeProp('lamp', x, y, z, ry, h / 6, h / 6, arm / 1.2, color);      // (the instanced arm-lamp model; its head frame fits a 0.5 x 0.14 x 0.34 glow box)
  if (!inst) {
    NL.posts.cyl(x, y + h / 2, z, 0.08, 0.13, h, color, 6);
    NL.posts.box(x + ax / 2, y + h, z + az / 2, Math.abs(ax) + 0.14, 0.12, Math.abs(az) + 0.14, color);
  }
  if (inst) grp.box(x + ax, y + h - 0.08, z + az, 0.5, 0.14, 0.34, 0xfff3c4, 0, ry); else grp.box(x + ax, y + h - 0.12, z + az, 0.7, 0.14, 0.4, 0xfff3c4, 0, ry);
  return NL.lamp({ x: x + ax, y: y + h - 0.3, z: z + az, intensity, range, size });
}
