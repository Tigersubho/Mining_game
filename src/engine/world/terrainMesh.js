import { GRADE_U, GLSL_UNIFORMS, GLSL_TERRAIN } from './skyLook.js';
import * as THREE from 'three';
import { patchGround } from './groundAtlas.js';
import { TERRAIN_SIZE, TERRAIN_SEG, CHUNK, WATER_Y } from '../config.js';
import { heightAt, colorAt, cellHeld, waterLevelAt } from './terrain.js';

export const CELL = TERRAIN_SIZE / TERRAIN_SEG; // metres per cell
export const CHUNK_M = CHUNK * CELL; // metres per chunk edge
export const chunkKey = (x, z) => `${Math.floor((x + TERRAIN_SIZE / 2) / CHUNK_M)},${Math.floor((z + TERRAIN_SIZE / 2) / CHUNK_M)}`;

/**
 * Level of detail: LOD 0 = every cell, 1 = every 2nd grid line, 2 = every 4th. The three index lists share ONE vertex array and ONE combined index buffer
 * (a LOD swap is a setDrawRange: no allocation, no re-upload).
 */
export const LOD_STRIDES = [1, 2, 4];
export const LOD_DIST = [260, 520];   // m from the chunk centre: < 260 full detail, < 520 stride 2, beyond that stride 4
export const SKIRT_DROP = 5;          // m: each chunk edge has a wall hanging this far down, so neighbouring chunks of different LOD never show a crack between them
const ticks = (CH, s) => { const t = []; for (let a = 0; a < CH; a += s) t.push(a); t.push(CH); return t; };   // grid lines of a stride; the chunk edge (CH) is always one of them

/**
 * The combined index buffer of one chunk: for each LOD the surface triangles (a coarse cell is dropped if ANY fine cell under it is a hole) plus the skirt wall around the chunk.
 * Vertices 0..V*V-1 are the chunk grid; V*V.. are the skirt bottoms (edge e = 0: b=0, 1: b=V-1, 2: a=0, 3: a=V-1; V of them each, running along the edge).
 * `held` is a CH*CH array (non-zero = hole) or null. Returns { index: Uint16Array, ranges: [{ start, count }] per LOD }.
 */
export function buildChunkLod(CH, held = null) {
  const V = CH + 1, S = V * V, out = [], ranges = [];
  for (const s of LOD_STRIDES) {
    const start = out.length, t = ticks(CH, s);
    for (let bi = 0; bi < t.length - 1; bi++) {
      for (let ai = 0; ai < t.length - 1; ai++) {
        const a0 = t[ai], a1 = t[ai + 1], b0 = t[bi], b1 = t[bi + 1];
        if (held) {
          let h = false;
          for (let b = b0; b < b1 && !h; b++) for (let a = a0; a < a1; a++) if (held[b * CH + a]) { h = true; break; }
          if (h) continue;
        }
        const k = b0 * V + a0, k1 = b0 * V + a1, k2 = b1 * V + a0, k3 = b1 * V + a1;
        out.push(k, k2, k1, k1, k2, k3);
      }
    }
    for (let e = 0; e < 4; e++) {
      const top = (q) => (e === 0 ? q : e === 1 ? (V - 1) * V + q : e === 2 ? q * V : q * V + V - 1), fwd = e === 0 || e === 3;
      for (let i = 0; i < t.length - 1; i++) {
        const T0 = top(t[i]), T1 = top(t[i + 1]), B0 = S + e * V + t[i], B1 = S + e * V + t[i + 1];
        if (fwd) out.push(T0, T1, B0, T1, B1, B0); else out.push(T0, B0, T1, T1, B0, B1);
      }
    }
    ranges.push({ start, count: out.length - start });
  }
  return { index: Uint16Array.from(out), ranges };
}

/**
 * Per-frame chunk manager: picks each chunk's LOD from the distance to the camera (with hysteresis, so nothing flickers on a border) and lets a chunk cast a shadow only when it is
 * near the camera (the sun's shadow box is only ~56 m wide). `chunks` = [{ mesh, x0, x1, z0, z1, lod? }] (`lod` = the ranges from buildChunkLod; absent = shadows only).
 * It re-evaluates at most every 0.25 s and only if the camera moved. Call `update(camX, camZ)` yourself, or do nothing: a zero-area marker mesh is added to `group`
 * and calls it from the render loop (so it needs no hook).
 */
export function createLodDriver(group, chunks, { lodDist = LOD_DIST, shadowOn = 75, shadowOff = 95, hyst = 20, every = 250 } = {}) {
  let last = -1e9, lx = 1e9, lz = 1e9, first = true;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const drv = {
    stats: { lod: [0, 0, 0], shadows: 0 },
    update(x, z, force = false) {
      const t = now();
      if (!force && !first && (t - last < every || Math.hypot(x - lx, z - lz) < 1)) return false;
      last = t; lx = x; lz = z;
      const h = first ? 0 : hyst, st = drv.stats;
      st.lod[0] = st.lod[1] = st.lod[2] = 0; st.shadows = 0;
      for (const c of chunks) {
        const dx = x < c.x0 ? c.x0 - x : x > c.x1 ? x - c.x1 : 0, dz = z < c.z0 ? c.z0 - z : z > c.z1 ? z - c.z1 : 0, near = Math.hypot(dx, dz);   // distance to the chunk's footprint (0 inside it)
        const want = near < (c.mesh.castShadow ? shadowOff : shadowOn);
        if (want !== c.mesh.castShadow) c.mesh.castShadow = want;
        if (want) st.shadows++;
        if (!c.lod) continue;
        const d = Math.hypot((c.x0 + c.x1) / 2 - x, (c.z0 + c.z1) / 2 - z);
        let L = c.level < 0 ? 0 : c.level;   // (level -1 = not applied yet: the first pass sets every draw range)
        while (L < 2 && d > lodDist[L] + h) L++;
        while (L > 0 && d < lodDist[L - 1] - h) L--;
        if (L !== c.level) { c.level = L; const r = c.lod[L]; c.mesh.geometry.setDrawRange(r.start, r.count); }
        st.lod[L]++;
      }
      first = false;
      return true;
    },
  };
  for (const c of chunks) { c.level = c.lod ? -1 : 0; c.mesh.castShadow = false; }
  const marker = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  marker.frustumCulled = false; marker.castShadow = marker.receiveShadow = false;
  marker.onBeforeRender = (r, sc, cam) => { const e = cam.matrixWorld.elements; drv.update(e[12], e[14]); };
  group.add(marker);
  return drv;
}

/**
 * Whole-world terrain as a grid of chunk meshes (so the GPU can cull what is off-screen) plus the
 * global height/colour arrays (physics heightfield, minimap). Water gets its own meshes, only for
 * chunks that actually contain water, with a per-vertex depth for shading.
 */
export function buildTerrain(waterMat, onProgress = () => {}) {
  const N = TERRAIN_SEG + 1, half = TERRAIN_SIZE / 2;
  const heights = new Float32Array(N * N), colors = new Float32Array(N * N * 3);
  const c = new THREE.Color();
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = -half + i * CELL, z = -half + j * CELL, k = j * N + i;
      const h = heightAt(x, z);
      heights[k] = h;
      colorAt(x, z, h, c);
      colors[k * 3] = c.r; colors[k * 3 + 1] = c.g; colors[k * 3 + 2] = c.b;
    }
    if (j % 20 === 0) onProgress(j / N);
  }

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  mat.onBeforeCompile = (sh) => {     // the evening / night grade: warm light on slopes facing the low sun, a cool moonlit tint at night (uniforms are shared and updated per frame by the engine)
    Object.assign(sh.uniforms, GRADE_U);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
${GLSL_UNIFORMS}`).replace('#include <tonemapping_fragment>', `${GLSL_TERRAIN}
#include <tonemapping_fragment>`);
    patchGround(sh, { waterY: WATER_Y });   // ground texture splat (grass / dirt / rock / sand), tinted by the vertex colour
  };
  mat.customProgramCacheKey = () => 'terrainGrade+ground';
  const group = new THREE.Group(), waterGroup = new THREE.Group();
  const H = (i, j) => heights[Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i))];
  const nc = TERRAIN_SEG / CHUNK, V = CHUNK + 1, VS = V * V + 4 * V, chunks = [];

  for (let cj = 0; cj < nc; cj++) {
    for (let ci = 0; ci < nc; ci++) {
      const pos = new Float32Array(VS * 3), nor = new Float32Array(VS * 3), col = new Float32Array(VS * 3), dep = new Float32Array(V * V);   // (the last 4*V vertices are the skirt)
      const widx = [], held = new Uint8Array(CHUNK * CHUNK);
      let wet = false;
      for (let b = 0; b < V; b++) {
        for (let a = 0; a < V; a++) {
          const i = ci * CHUNK + a, j = cj * CHUNK + b, k = b * V + a, g = j * N + i;
          const x = -half + i * CELL, z = -half + j * CELL;
          pos[k * 3] = x; pos[k * 3 + 1] = heights[g]; pos[k * 3 + 2] = z;
          const dx = (H(i + 1, j) - H(i - 1, j)) / (2 * CELL), dz = (H(i, j + 1) - H(i, j - 1)) / (2 * CELL), l = Math.hypot(dx, 1, dz);
          nor[k * 3] = -dx / l; nor[k * 3 + 1] = 1 / l; nor[k * 3 + 2] = -dz / l;
          col[k * 3] = colors[g * 3]; col[k * 3 + 1] = colors[g * 3 + 1]; col[k * 3 + 2] = colors[g * 3 + 2];
          dep[k] = Math.max(0, waterLevelAt(x, z) - heights[g]);
          if (dep[k] > 0) wet = true;
        }
      }
      for (let b = 0; b < CHUNK; b++) {
        for (let a = 0; a < CHUNK; a++) {
          const k = b * V + a, k1 = k + 1, k2 = k + V, k3 = k2 + 1;
          const cx = -half + (ci * CHUNK + a + 0.5) * CELL, cz = -half + (cj * CHUNK + b + 0.5) * CELL;
          if (cellHeld(cx, cz)) held[b * CHUNK + a] = 1;
          if (wet && (dep[k] > 0 || dep[k1] > 0 || dep[k2] > 0 || dep[k3] > 0)) widx.push(k, k2, k1, k1, k2, k3);
        }
      }
      for (let e = 0; e < 4; e++) for (let q = 0; q < V; q++) {   // skirt bottoms: a copy of the edge vertex, SKIRT_DROP lower
        const src = e === 0 ? q : e === 1 ? (V - 1) * V + q : e === 2 ? q * V : q * V + V - 1, d = V * V + e * V + q;
        for (let u = 0; u < 3; u++) { pos[d * 3 + u] = pos[src * 3 + u]; nor[d * 3 + u] = nor[src * 3 + u]; col[d * 3 + u] = col[src * 3 + u]; }
        pos[d * 3 + 1] -= SKIRT_DROP;
      }
      const lod = buildChunkLod(CHUNK, held);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(new THREE.BufferAttribute(lod.index, 1));
      g.setDrawRange(lod.ranges[0].start, lod.ranges[0].count);
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat);
      m.castShadow = m.receiveShadow = true;   // (castShadow is then switched by the LOD driver: only chunks near the camera cast)
      group.add(m);
      chunks.push({ mesh: m, x0: -half + ci * CHUNK_M, x1: -half + (ci + 1) * CHUNK_M, z0: -half + cj * CHUNK_M, z1: -half + (cj + 1) * CHUNK_M, lod: lod.ranges });

      if (widx.length) {
        const wp = pos.slice(0, V * V * 3);
        for (let k = 0; k < V * V; k++) wp[k * 3 + 1] = waterLevelAt(pos[k * 3], pos[k * 3 + 2]);
        const wg = new THREE.BufferGeometry();
        wg.setAttribute('position', new THREE.BufferAttribute(wp, 3));
        wg.setAttribute('aDepth', new THREE.BufferAttribute(dep, 1));
        wg.setIndex(widx);
        wg.computeBoundingSphere();
        const wm = new THREE.Mesh(wg, waterMat);
        wm.renderOrder = 2;
        waterGroup.add(wm);
      }
    }
    onProgress((cj + 1) / nc);
  }
  const lod = createLodDriver(group, chunks);
  return { group, waterGroup, N, heights, colors, chunks, lod, updateLod: (x, z, force) => lod.update(x, z, force) };
}


