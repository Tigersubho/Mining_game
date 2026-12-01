import * as THREE from 'three';
import { GRADE_U, GLSL_UNIFORMS, GLSL_TERRAIN, GLSL_FOLIAGE, fireflyTarget, waterLook } from './skyLook.js';
import { wind } from './foliage.js';
import { patchGround } from './groundAtlas.js';
import { SEA } from './map2Terrain.js';

/**
 * The evening / night LOOK of Map 2 (the Highlands): extends the same mechanisms Map 1 uses (skyLook.js grade uniforms and GLSL snippets) to Map 2's terrain, jungle,
 * river, waterfall mist, open sea and night insects. Allocation-free per frame; the GL-free parts (setMap2Look, riverLook, buildSeaGeometry) are unit-tested (tests/unit/map2Look.test.js).
 * The engine (index.js) calls setMap2Look() once per frame; everything here reads the shared LOOK2 / LOOK2_U objects.
 */
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** the shared state (plain colours / numbers) and the uniform wrappers that point at the same objects */
export const LOOK2 = { sky: new THREE.Color(0xa9d4f5), tint: new THREE.Color(1, 1, 1), sunCol: new THREE.Color(1, 0.95, 0.8), sunDir: new THREE.Vector3(0, 1, 0), moonDir: new THREE.Vector3(0, 1, 0), glint: new THREE.Vector2(1, 0), night: 0, dusk: 0, flies: 0 };
export const LOOK2_U = {
  uTime: wind.uTime, uSky: { value: LOOK2.sky }, uTint: { value: LOOK2.tint }, uSunCol: { value: LOOK2.sunCol }, uSun: { value: LOOK2.sunDir }, uMoon: { value: LOOK2.moonDir }, uGlint: { value: LOOK2.glint },
  uNightK: { value: 0 }, uFlies: { value: 0 },
};
const WL = { sky: new THREE.Color(), tint: new THREE.Color(), sunGlint: 0, moonGlint: 0 };
/** E: timeOfDay.cur, grade: updateGrade() result ({ dusk }). Fills LOOK2 in place. */
export function setMap2Look(E, sunDir, moonDir, grade) {
  const wl = waterLook(E, grade.dusk, WL);
  LOOK2.sky.copy(wl.sky); LOOK2.tint.copy(wl.tint); LOOK2.sunCol.copy(E.sun); LOOK2.sunDir.copy(sunDir); LOOK2.moonDir.copy(moonDir);
  LOOK2.glint.set(wl.sunGlint, wl.moonGlint); LOOK2.night = E.night; LOOK2.dusk = grade.dusk;
  LOOK2.flies = fireflyTarget(E.night, 1) * 0.9; LOOK2_U.uNightK.value = E.night; LOOK2_U.uFlies.value = LOOK2.flies;
  return LOOK2;
}

// ------------------------------------------------------------------------------------------------------------------ terrain
/** KNOBS: rock = how steep a slope must be to count as cliff (smoothstep edges), sunward cliffs get RIM_BOOST x the warm light, walls away from the sun are darkened by up to WALL_DARK */
export const TERRAIN2 = { rockLo: 0.3, rockHi: 0.75, rimBoost: 1.7, wallDark: 0.12, shadeDark: 0.14 };
export const GLSL_TERRAIN2 = /* glsl */ `
  { vec3 wn2 = inverseTransformDirection(normal, viewMatrix);
    float rock = smoothstep(${TERRAIN2.rockLo.toFixed(2)}, ${TERRAIN2.rockHi.toFixed(2)}, 1.0 - wn2.y);
    float face = dot(normalize(wn2.xz + vec2(1e-4)), normalize(uSunW.xz + vec2(1e-4)));
    gl_FragColor.rgb += uGRim * rock * max(face, 0.0) * ${TERRAIN2.rimBoost.toFixed(2)};
    gl_FragColor.rgb *= 1.0 - rock * (${TERRAIN2.wallDark.toFixed(2)} + ${TERRAIN2.shadeDark.toFixed(2)} * max(-face, 0.0)); }`;
/** Map 2's ground material: Map 1's slope grade (warm at evening, cool moonlit at night) plus orange mesas and darker canyon walls */
export function gradeTerrain2(mat) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, GRADE_U);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
${GLSL_UNIFORMS}`).replace('#include <tonemapping_fragment>', `${GLSL_TERRAIN}${GLSL_TERRAIN2}
#include <tonemapping_fragment>`);
    patchGround(sh, { waterY: SEA.y, red: true });   // ground texture splat: red rock on mesas / canyon walls, sand on the beach, grass in the jungle
  };
  mat.customProgramCacheKey = () => 'map2TerrainGrade+ground';
  return mat;
}

// ------------------------------------------------------------------------------------------------------------------ jungle
/** Map 2's tree material: the batch prop material with the shared foliage grade, and wind: green vertices (leaves) sway in the shared wind clock (the batch has no per-tree anchor, so only leaf-green vertices move, a little) */
export const SWAY2 = 0.14;
export function makeMap2Foliage(base) {
  const mat = base.clone();
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, GRADE_U); sh.uniforms.uTime = wind.uTime;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
${GLSL_UNIFORMS}`).replace('#include <tonemapping_fragment>', `${GLSL_FOLIAGE}
#include <tonemapping_fragment>`);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_COLOR
        { float leaf = smoothstep(1.7, 2.6, color.g / (color.r + 0.02)), ph = position.x * 0.11 + position.z * 0.07;
          transformed.x += (sin(uTime * 1.1 + ph) + 0.35 * sin(uTime * 2.7 + ph * 2.0)) * ${SWAY2.toFixed(3)} * leaf;
          transformed.z += cos(uTime * 0.9 + ph) * ${SWAY2.toFixed(3)} * 0.7 * leaf; }
      #endif`);
  };
  mat.customProgramCacheKey = () => 'map2Foliage';
  return mat;
}

// ------------------------------------------------------------------------------------------------------------------ river
/** how the river, rapids, waterfall and mist follow the look. out: { tint: Color (multiplies the surface colour), emiK, skyEmi: Color (added to the emissive: the reflected sky), mist: Color, mistA } */
const _T = new THREE.Color();
export function riverLook(L, out = { tint: new THREE.Color(), emiK: 1, skyEmi: new THREE.Color(), mist: new THREE.Color(), mistA: 1 }) {
  out.tint.setRGB(1, 1, 1).lerp(L.tint, 0.55);                                       // slight dimming (night) / warmth (dusk), not the full unlit-water tint
  out.emiK = 1 - 0.72 * L.night;                                                     // (the emissive is what makes the streaks readable by day: it fades with the light)
  out.skyEmi.copy(L.sky).multiplyScalar((0.1 + 0.12 * L.dusk) * (1 - 0.5 * L.night));      // sky reflection: orange at evening, deep blue at night
  out.mist.setRGB(0.86, 0.91, 0.93).lerp(L.sunCol, L.dusk * 0.55).multiplyScalar(1 + 0.25 * L.dusk).lerp(L.sky, L.night * 0.5).multiply(_T.setRGB(1, 1, 1).lerp(L.tint, L.night));
  out.mistA = 1 + 0.45 * L.dusk - 0.45 * L.night;                                    // the mist glows faintly at evening
  return out;
}

// ------------------------------------------------------------------------------------------------------------------ sea
/**
 * a gridded sea surface: world-space positions at y; x / z lines are fine (`step`) inside the fine window and coarse outside it; `aDepth` = metres of water over the ground there (depthAt(x, z)),
 * a constant `deepDepth` on the coarse part. Triangles face up. Returns { positions, depths, index, nx, nz }.
 */
export function seaAxis(a0, a1, f0, f1, step) {
  const out = [a0], push = (v) => { if (v > out[out.length - 1] + 1e-6 && v <= a1 + 1e-6) out.push(v); };
  if (f0 > a0 + 1) push(a0 + (f0 - a0) * 0.5);
  for (let v = f0; v < f1; v += step) push(v);
  push(f1); if (f1 < a1 - 1) push(f1 + (a1 - f1) * 0.5); push(a1);
  return out;
}
export function buildSeaGeometry({ x0, x1, z0, z1, fx0, fx1, fz0, fz1, step = 12, y = 0 }, depthAt, deepDepth = 60) {
  const xs = seaAxis(x0, x1, fx0, fx1, step), zs = seaAxis(z0, z1, fz0, fz1, step), nx = xs.length, nz = zs.length;
  const positions = new Float32Array(nx * nz * 3), depths = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = xs[i], z = zs[j]; positions[k * 3] = x; positions[k * 3 + 1] = y; positions[k * 3 + 2] = z;
    depths[k] = x >= fx0 && x <= fx1 && z >= fz0 && z <= fz1 ? depthAt(x, z) : deepDepth;
  }
  const index = new Uint32Array((nx - 1) * (nz - 1) * 6); let n = 0;
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; index[n++] = a; index[n++] = c; index[n++] = b; index[n++] = b; index[n++] = c; index[n++] = d; }
  return { positions, depths, index, nx, nz };
}

/** KNOBS of the sea: colours are linear; waves = slope amplitudes of the two scrolling normal layers; foam = how far (m of depth) the surf reaches */
export const SEA2 = { shallow: [0.03, 0.30, 0.32], deep: [0.004, 0.045, 0.125], swell: 1.6, ripple: 0.45, foam: 1.1 };
export function createSeaMaterial(origin = { x: 20000, z: 0 }) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]);
  Object.assign(uniforms, LOOK2_U, { uShallow: { value: new THREE.Color(...SEA2.shallow) }, uDeep: { value: new THREE.Color(...SEA2.deep) } });
  return new THREE.ShaderMaterial({
    uniforms, fog: true, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aDepth; varying vec3 vW; varying float vDepth;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vDepth = aDepth; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uSun, uMoon, uSky, uSunCol, uTint, uShallow, uDeep, fogColor; uniform vec2 uGlint; uniform float fogDensity;
      varying vec3 vW; varying float vDepth;
      float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
      vec2 wgrad(vec2 p, vec2 vel, float sc, float t) { vec2 q = p * sc + vel * t; float h0 = vn(q); return vec2(vn(q + vec2(0.03, 0.0)) - h0, vn(q + vec2(0.0, 0.03)) - h0) / 0.03 * sc; }
      void main() {
        float depth = vDepth; if (depth < -0.4) discard;
        vec2 p = vW.xz - vec2(${origin.x.toFixed(1)}, ${origin.z.toFixed(1)}); float t = uTime;
        vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 V = toCam / dist;
        vec2 n2 = wgrad(p, vec2(0.35, 0.2), 0.06, t * 0.5) * ${SEA2.swell.toFixed(2)} + wgrad(p + 17.0, vec2(-0.5, 0.9), 0.31, t * 0.7) * ${SEA2.ripple.toFixed(2)};
        n2 *= mix(1.0, 0.2, smoothstep(120.0, 1600.0, dist));                       // (far waves flatten: no shimmer, the horizon stays calm)
        vec3 N = normalize(vec3(-n2.x, 1.0, -n2.y));
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        vec3 body = mix(uShallow, uDeep, smoothstep(0.2, 14.0, depth));             // turquoise by the beach, deep blue out at sea
        vec3 col = mix(body, uSky, clamp(fres * 1.05 + 0.1, 0.0, 1.0));             // sky reflection (orange at evening, deep blue at night)
        col *= uTint;
        vec3 R = reflect(-uSun, N), RM = reflect(-uMoon, N);
        float sp = 0.45 + 0.9 * vn(p * 1.9 + t * 0.6);                              // sparkle: the glitter path breaks up into glints
        float rs = max(dot(R, V), 0.0), rm = max(dot(RM, V), 0.0);
        col += uSunCol * (pow(rs, 380.0) * 1.6 + pow(rs, 24.0) * 0.35 * sp) * uGlint.x * smoothstep(-0.02, 0.06, uSun.y);
        col += vec3(0.7, 0.82, 1.0) * (pow(rm, 300.0) * 1.3 + pow(rm, 28.0) * 0.28 * sp) * uGlint.y * smoothstep(0.0, 0.1, uMoon.y);
        float surf = smoothstep(${SEA2.foam.toFixed(2)}, 0.0, depth + (vn(p * 0.35 + t * 0.15) - 0.5) * 0.7);
        float bands = 0.5 + 0.5 * sin(depth * 6.0 - t * 1.3 + vn(p * 0.7) * 4.0);
        float foam = surf * clamp(0.35 + bands * 0.8, 0.0, 1.0) * (0.7 + 0.3 * vn(p * 2.3));
        col = mix(col, vec3(0.92, 0.96, 1.0) * mix(uTint, vec3(1.0), 0.4) + uSunCol * 0.04, foam * 0.8);
        float alpha = clamp(0.62 + depth * 0.06, 0.62, 1.0);
        alpha = max(max(alpha, smoothstep(250.0, 1400.0, dist)), foam * 0.9) * smoothstep(-0.3, 0.12, depth);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float ff = 1.0 - exp(-fogDensity * fogDensity * dist * dist);                // (fog per pixel: the 9 km triangles must not interpolate it) = the horizon colour: no edge
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, ff);
      }`,
  });
}

// ------------------------------------------------------------------------------------------------------------------ night insects
/** fireflies / night insects of the jungle: one Points system in a box around the camera; night only (LOOK2_U.uFlies), not over the sea (z beyond `seaZ`) nor high in the air */
export function createMap2Fireflies(n = 360, seaZ = -1350) {
  let s = 4242; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const off = new Float32Array(n * 3); for (let i = 0; i < n; i++) { off[i * 3] = rng() * 90; off[i * 3 + 1] = rng(); off[i * 3 + 2] = rng() * 90; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aOff', new THREE.BufferAttribute(off, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: LOOK2_U.uTime, uFlies: LOOK2_U.uFlies },
    vertexShader: /* glsl */ `
      attribute vec3 aOff; uniform float uTime; varying float vB;
      void main() {
        vec2 rel = mod(aOff.xz - cameraPosition.xz + 45.0, 90.0) - 45.0;
        vec3 w = vec3(cameraPosition.x + rel.x + sin(uTime * 0.5 + aOff.z) * 1.4, cameraPosition.y - 1.2 + aOff.y * 5.0 + sin(uTime * 0.8 + aOff.x) * 0.6, cameraPosition.z + rel.y + cos(uTime * 0.4 + aOff.x) * 1.4);
        vec4 mv = viewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * mv;
        float inland = smoothstep(${seaZ.toFixed(1)}, ${(seaZ + 120).toFixed(1)}, w.z), low = 1.0 - smoothstep(230.0, 330.0, cameraPosition.y);
        vB = (0.5 + 0.5 * sin(uTime * 2.0 + aOff.x * 7.0)) * inland * low;
        gl_PointSize = clamp(55.0 / -mv.z, 2.0, 13.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uFlies; varying float vB;
      void main() {
        float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)) * vB * uFlies; gl_FragColor = vec4(vec3(0.7, 1.0, 0.4) * a, a);
        #include <colorspace_fragment>
      }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.name = 'map2 fireflies'; return pts;
}
