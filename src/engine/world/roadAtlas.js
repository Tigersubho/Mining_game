import * as THREE from 'three';
import META from './roadAtlas.json';
import { GRADE_U } from './skyLook.js';

/**
 * Road textures. ONE atlas image (public/textures/roads_atlas.jpg, built by scripts/assets/make_road_atlas.mjs) holds 8 tileable cells; every road mesh
 * (asphalt, shoulders, sidewalks, gravel / dirt tracks, concrete) uses ONE shared material per polygon-offset, so there are no extra draw calls.
 * A mesh opts in with two vertex attributes (see setRoadAttrs): `uv` = world metres / TILE_M, and `aCell` = the cell index (-1 = no texture, plain vertex colour:
 * lane markings, barrier sides). The fragment shader does fract(uv) and maps it into the cell's inner rect (the wrap-around bleed of PAD px stays outside it),
 * samples with explicit gradients (so the fract seam does not pick the smallest mip) and fades the detail to flat past mip ~5 (no shimmer, no cell bleed).
 * The texture is a DETAIL layer around 1.0 (divided by the cell's mean colour): the vertex colour is still the base colour / tint.
 */
export const TILE_M = 8;
export const CELL = { NONE: -1, ASPHALT: 0, WORN: 1, GRAVEL: 2, DIRT: 3, CONCRETE: 4, KERB: 5, PAVING: 6, COBBLE: 7 };
export const ATLAS = META;
export const ATLAS_URL = '/textures/roads_atlas.jpg';

/** inner rect of a cell in atlas uv: [u0, v0, du, dv] (v up; the image is flipY). The pad ring around it is never sampled at mip 0. */
export function cellRect(i) {
  const { cols, cell, pad, width, height } = META, cx = i % cols, cy = Math.floor(i / cols), inner = cell - 2 * pad;
  return [(cx * cell + pad) / width, 1 - (cy * cell + pad + inner) / height, inner / width, inner / height];
}
export const cellMean = (i) => META.means[i];
export const roadUV = (x, z, tile = TILE_M) => [x / tile, z / tile];
/** repeats per TILE_M of a cell whose pattern is finer than the 8 m default (the paving slabs: ~0.7 m each) */
export const CELL_REPEAT = { [CELL.PAVING]: 3 };
export const cellRepeat = (cell) => CELL_REPEAT[Math.round(cell)] ?? 1;

/** which cell a colour belongs to on a "walk" flat: lawns stay plain (no texture) */
export function isGrassy(color) { const c = new THREE.Color(color); return c.g > c.r * 1.12 && c.g > c.b * 1.2; }
/** which cell a quad of a pavement layer uses by its colour: lawns plain, dark = asphalt (crossings), mid = gravel (yards), light = paving */
export function walkCell(color) {
  if (isGrassy(color)) return CELL.NONE;
  const c = new THREE.Color(color), l = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
  return l < 0.12 ? CELL.ASPHALT : l < 0.38 ? CELL.GRAVEL : CELL.PAVING;
}
/** which cell a ROUTES entry uses: dark = asphalt, light on a trail = dirt, otherwise gravel */
export function routeCell(r) {
  const c = new THREE.Color(r.color), l = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
  if (r.kind === 'highway' || r.kind === 'street' || r.kind === 'road' || l < 0.1) return CELL.ASPHALT;
  return r.kind === 'trail' ? CELL.DIRT : CELL.GRAVEL;
}

/** add `uv` (world metres / TILE_M, from x,z) and `aCell` to a geometry. cell: a number, or fn(vertexIndex, x, y, z) -> number */
export function setRoadAttrs(g, cell, tile = TILE_M) {
  const p = g.attributes.position, n = p.count, uv = new Float32Array(n * 2), ac = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), z = p.getZ(i), c = typeof cell === 'function' ? cell(i, x, p.getY(i), z) : cell, k = cellRepeat(c) / tile;
    uv[i * 2] = x * k; uv[i * 2 + 1] = z * k;
    ac[i] = c;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aCell', new THREE.BufferAttribute(ac, 1));
  return g;
}

const GLSL_V_DECL = 'attribute float aCell; varying vec2 vRUv; varying float vRCell;';
const GLSL_F_DECL = /* glsl */ `varying vec2 vRUv; varying float vRCell;
uniform vec4 uRects[8]; uniform vec3 uMeans[8]; uniform vec2 uAtlasPx; uniform float uRoadTex, uRoadReady, uWet; uniform vec3 uGTint;`;
const GLSL_MAP = /* glsl */ `
  vec4 sampledDiffuseColor = vec4(1.0);
  {
    int ci = int(clamp(vRCell + 0.5, 0.0, 7.0));
    vec4 R = uRects[ci];
    vec2 gx = dFdx(vRUv) * R.zw, gy = dFdy(vRUv) * R.zw;      // gradients of the UNWRAPPED uv: no seam at the fract() jump
    float foot = max(length(gx * uAtlasPx), length(gy * uAtlasPx));
    float fade = (1.0 - smoothstep(3.0, 5.5, log2(max(foot, 1e-4)))) * uRoadTex * uRoadReady * step(-0.5, vRCell);
    vec3 d = textureGrad(map, R.xy + fract(vRUv) * R.zw, gx, gy).rgb / uMeans[ci];
    sampledDiffuseColor.rgb = mix(vec3(1.0), clamp(d, 0.0, 2.6), fade);
  }
  diffuseColor *= sampledDiffuseColor;`;

const cache = new Map();
let atlasTex = null, quality = 'high';
const shared = { uRoadTex: { value: 1 }, uRoadReady: { value: 0 } };

function atlasTexture(loader) {
  if (atlasTex) return atlasTex;
  atlasTex = new THREE.Texture();                                  // (an image-less texture until the file arrives; uRoadReady keeps the shader on flat colour meanwhile)
  atlasTex.colorSpace = THREE.SRGBColorSpace; atlasTex.wrapS = atlasTex.wrapT = THREE.ClampToEdgeWrapping; atlasTex.anisotropy = 4; atlasTex.generateMipmaps = true; atlasTex.minFilter = THREE.LinearMipmapLinearFilter; atlasTex.magFilter = THREE.LinearFilter;
  if (loader === undefined && typeof document !== 'undefined' && typeof document.createElementNS === 'function') loader = new THREE.ImageLoader();
  if (loader) loader.load(ATLAS_URL, (img) => { atlasTex.image = img; atlasTex.needsUpdate = true; shared.uRoadReady.value = 1; }, undefined, () => {});
  return atlasTex;
}

/**
 * The shared road material for a polygon offset (negative = toward the camera) and side. The same instance is returned for the same arguments, so
 * all road meshes of a kind share one program and one texture. `loader`: anything with .load(url, onLoad) (tests pass null to skip loading).
 */
export function getRoadMaterial({ offset = -2, side = THREE.FrontSide, loader } = {}) {
  const key = `${offset}|${side}`;
  let m = cache.get(key);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ map: atlasTexture(loader), vertexColors: true, roughness: 0.9, metalness: 0, side, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset });
  m.name = 'road atlas';
  m.customProgramCacheKey = () => 'roadAtlas';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared, { uWet: GRADE_U.uWet, uGTint: GRADE_U.uGTint, uAtlasPx: { value: new THREE.Vector2(META.width, META.height) }, uRects: { value: Array.from({ length: 8 }, (_, i) => new THREE.Vector4(...cellRect(i))) }, uMeans: { value: META.means.map((v) => new THREE.Vector3(...v)) } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${GLSL_V_DECL}`).replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRUv = uv; vRCell = aCell;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL_F_DECL}`).replace('#include <map_fragment>', GLSL_MAP)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.55, uWet * 0.6);')   // wetter at evening / night
      .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb *= uGTint * (1.0 - 0.2 * uWet);\n#include <tonemapping_fragment>');   // the terrain's grade, plus a little darker when wet
  };
  cache.set(key, m);
  return m;
}

/** low quality: no texture, vertex colour only (the shader mixes to flat colour); medium / high: textured */
export function setRoadQuality(q) { quality = q; shared.uRoadTex.value = q === 'low' ? 0 : 1; }
export const roadQuality = () => quality;
export const _roadShared = shared;
