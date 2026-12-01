import * as THREE from 'three';
import META from './groundAtlas.json';

/**
 * Ground textures for the terrain (Map 1 terrainMesh.js, Map 2 map2.js via map2Look.js gradeTerrain2). ONE atlas image (public/textures/ground_atlas.jpg, built by
 * scripts/assets/make_ground_atlas.mjs) holds 4 tileable cells: grass, dirt, rock, sand. The terrain keeps its ONE mesh / material per map (no extra draw calls): the
 * fragment shader splats the 4 cells, picking the weights from what it already has: the vertex colour (green = grass, grey = rock, pale warm = sand, the rest = dirt;
 * in Map 2 saturated red / orange strata = rock), the slope (steep = rock, sampled triplanar on high quality so cliffs do not stretch) and the height (sand and wet
 * sand at the water line). The texture is only a DETAIL layer around 1.0 (each cell divided by its mean colour): the vertex colour stays the base tint, so the evening /
 * night grade, the slope warming and the Map 2 canyon darkening (applied afterwards, on gl_FragColor) work unchanged. The detail repeats every TILE_M metres, fades to the plain
 * vertex colour between FADE[0] and FADE[1] metres from the camera (and by mip footprint, as in roadAtlas.js: no shimmer, no tiling pattern far away).
 * `groundWeights` / `groundFade` / `groundAmp` are the pure JS twins of the GLSL (unit-tested in tests/unit/groundAtlas.test.js).
 */
export const GCELL = { GRASS: 0, DIRT: 1, ROCK: 2, SAND: 3 };
export const GROUND = META;
export const GROUND_URL = '/textures/ground_atlas.jpg';
export const TILE_M = 8;               // one repeat of a cell, metres
export const FADE = [150, 250];        // metres from the camera: full detail up to FADE[0], plain vertex colour beyond FADE[1]
const INNER = META.cell - 2 * META.pad;

/** inner rect of a cell in atlas uv: [u0, v0, du, dv] (v up; the image is flipY). The bleed ring around it is never sampled at mip 0. */
export function groundRect(i) {
  const { cols, cell, pad, width, height } = META, cx = i % cols, cy = Math.floor(i / cols);
  return [(cx * cell + pad) / width, 1 - (cy * cell + pad + INNER) / height, INNER / width, INNER / height];
}
export const groundMean = (i) => META.means[i];

// ---------------------------------------------------------------------------------------------------------------- pure weights (mirrors gndW in the GLSL)
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/**
 * Layer weights [grass, dirt, rock, sand] (sum 1, never NaN) from a LINEAR vertex colour, the surface normal's y, the height and the local water level.
 * red = Map 2 mode: saturated red / orange strata count as rock (mesas, canyon walls); in Map 1 brown stays dirt.
 */
export function groundWeights(r, g, b, ny, h, waterY = -0.2, red = false, out = [0, 0, 0, 0]) {
  r = Number.isFinite(r) ? Math.max(0, r) : 0; g = Number.isFinite(g) ? Math.max(0, g) : 0; b = Number.isFinite(b) ? Math.max(0, b) : 0;
  ny = Number.isFinite(ny) ? Math.min(1, Math.max(-1, ny)) : 1; h = Number.isFinite(h) ? h : 1e3;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = (mx - mn) / (mx + 0.02), lum = 0.3 * r + 0.59 * g + 0.11 * b;
  const grass = sstep(1.08, 1.35, g / (Math.max(r, b) + 0.02));
  const nearW = 1 - sstep(waterY + 0.2, waterY + 1.6, h);                                    // the beach / river bank: sand (and the sea bed)
  const sandC = sstep(0.25, 0.45, lum) * sstep(0.12, 0.28, sat) * (1 - grass);                // pale and warm
  const sand = Math.max(nearW * (1 - 0.6 * grass), sandC);
  const slope = sstep(0.3, 0.6, 1 - ny);
  const grey = (1 - sstep(0.3, 0.6, sat)) * (1 - sstep(0.55, 0.8, lum));                     // grey ground (not snow)
  const redRock = red ? sstep(1.3, 1.6, r / (g + 0.02)) * sstep(0.25, 0.4, sat) * (1 - nearW) * (1 - grass) : 0;
  const R = Math.max(slope, 0.75 * grey, redRock), S = sand * (1 - R), G = grass * Math.max(0, 1 - R - S);
  out[0] = G; out[2] = R; out[3] = S; out[1] = Math.max(0, 1 - R - S - G);
  return out;
}
/** distance fade of the detail: 1 near .. 0 beyond FADE[1] */
export const groundFade = (d, near = FADE[0], far = FADE[1]) => 1 - sstep(near, far, Number.isFinite(d) ? d : 1e9);
/** detail strength: 1, less on snow (pale and unsaturated) */
export function groundAmp(r, g, b) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), lum = 0.3 * r + 0.59 * g + 0.11 * b; return 1 - 0.6 * sstep(0.6, 0.85, lum) * (1 - sstep(0.1, 0.2, (mx - mn) / (mx + 0.02))); }

// ---------------------------------------------------------------------------------------------------------------- shader
const GLSL_V_DECL = 'varying vec3 vGW; varying vec3 vGN;';
const glslF = (waterY, red) => /* glsl */ `varying vec3 vGW; varying vec3 vGN;
uniform sampler2D uGndMap; uniform vec4 uGRects[4]; uniform vec3 uGMeans[4]; uniform float uGndTex, uGndReady, uGndTri, uGndTile, uGndPx; uniform vec2 uGndFade;
vec4 gndW(vec3 c, float ny, float h) {
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), sat = (mx - mn) / (mx + 0.02), lum = dot(c, vec3(0.3, 0.59, 0.11));
  float grass = smoothstep(1.08, 1.35, c.g / (max(c.r, c.b) + 0.02));
  float nearW = 1.0 - smoothstep(${waterY.toFixed(2)} + 0.2, ${waterY.toFixed(2)} + 1.6, h);
  float sandC = smoothstep(0.25, 0.45, lum) * smoothstep(0.12, 0.28, sat) * (1.0 - grass);
  float sand = max(nearW * (1.0 - 0.6 * grass), sandC);
  float slope = smoothstep(0.3, 0.6, 1.0 - ny);
  float grey = (1.0 - smoothstep(0.3, 0.6, sat)) * (1.0 - smoothstep(0.55, 0.8, lum));
  float redRock = ${red ? '1.0' : '0.0'} * smoothstep(1.3, 1.6, c.r / (c.g + 0.02)) * smoothstep(0.25, 0.4, sat) * (1.0 - nearW) * (1.0 - grass);
  float R = max(slope, max(0.75 * grey, redRock)), S = sand * (1.0 - R), G = grass * max(0.0, 1.0 - R - S);
  return vec4(G, max(0.0, 1.0 - R - S - G), R, S);
}
vec3 gndS(int ci, vec2 uv, vec2 dx, vec2 dy) {      // explicit gradients of the UNWRAPPED uv: no seam at the fract() jump
  vec4 R = uGRects[ci];
  return textureGrad(uGndMap, R.xy + fract(uv) * R.zw, dx * R.zw, dy * R.zw).rgb / uGMeans[ci];
}`;
const GLSL_COLOR = /* glsl */ `
#ifdef USE_COLOR
  {
    vec2 uvT = vGW.xz / uGndTile, uvX = vGW.zy / uGndTile, uvZ = vGW.xy / uGndTile;
    vec2 tdx = dFdx(uvT), tdy = dFdy(uvT), xdx = dFdx(uvX), xdy = dFdy(uvX), zdx = dFdx(uvZ), zdy = dFdy(uvZ);   // (all derivatives before any branch)
    float gd = distance(vGW, cameraPosition);
    float foot = max(length(tdx), length(tdy)) * uGndPx;
    float gf = uGndTex * uGndReady * (1.0 - smoothstep(uGndFade.x, uGndFade.y, gd)) * (1.0 - smoothstep(3.0, 5.5, log2(max(foot, 1e-4))));
    if (gf > 0.003) {
      vec3 gn = normalize(vGN);
      vec4 w = gndW(vColor.rgb, gn.y, vGW.y);
      vec3 det = vec3(0.0); float ws = 0.0;
      if (w.x > 0.02) { det += w.x * gndS(0, uvT, tdx, tdy); ws += w.x; }
      if (w.y > 0.02) { det += w.y * gndS(1, uvT, tdx, tdy); ws += w.y; }
      if (w.w > 0.02) { det += w.w * gndS(3, uvT, tdx, tdy); ws += w.w; }
      if (w.z > 0.02) {                                              // rock: triplanar on high quality (cliffs do not stretch), plain top-down otherwise
        vec3 rk = vec3(0.0); float rw = 0.0;
        if (uGndTri > 0.5) {
          vec3 tw = pow(abs(gn), vec3(4.0)); tw /= (tw.x + tw.y + tw.z + 1e-4);
          if (tw.y > 0.03) { rk += tw.y * gndS(2, uvT, tdx, tdy); rw += tw.y; }
          if (tw.x > 0.03) { rk += tw.x * gndS(2, uvX, xdx, xdy); rw += tw.x; }
          if (tw.z > 0.03) { rk += tw.z * gndS(2, uvZ, zdx, zdy); rw += tw.z; }
        } else { rk = gndS(2, uvT, tdx, tdy); rw = 1.0; }
        det += w.z * rk / max(rw, 1e-3); ws += w.z;
      }
      det = clamp(det / max(ws, 1e-3), 0.0, 2.6);
      float lum = dot(vColor.rgb, vec3(0.3, 0.59, 0.11)), mx = max(vColor.r, max(vColor.g, vColor.b)), mn = min(vColor.r, min(vColor.g, vColor.b));
      float amp = gf * 0.9 * (1.0 - 0.6 * smoothstep(0.6, 0.85, lum) * (1.0 - smoothstep(0.1, 0.2, (mx - mn) / (mx + 0.02))));   // (snow: less detail)
      det *= 1.0 - 0.25 * w.w * (1.0 - smoothstep(GND_WY, GND_WY + 0.7, vGW.y));                                                    // wet sand: a little darker at the water line
      diffuseColor.rgb *= mix(vec3(1.0), det, amp);
    }
  }
#endif`;

let tex = null, loadStarted = false, patched = false, quality = 'high';
const shared = { uGndTex: { value: 1 }, uGndReady: { value: 0 }, uGndTri: { value: 1 }, uGndTile: { value: TILE_M }, uGndPx: { value: INNER }, uGndFade: { value: new THREE.Vector2(FADE[0], FADE[1]) } };
const rectU = { value: Array.from({ length: 4 }, (_, i) => new THREE.Vector4(...groundRect(i))) }, meanU = { value: META.means.map((v) => new THREE.Vector3(...v)) };

function groundTexture() {
  if (tex) return tex;
  tex = new THREE.Texture();                                       // (image-less until the file arrives; uGndReady keeps the shader on flat colour meanwhile)
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.anisotropy = 4; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  return tex;
}
/** lazy load: the first time a terrain program is compiled with a non-low quality (or when quality is raised afterwards). loader: anything with .load(url, onLoad) (tests pass null to skip) */
function startLoad(loader) {
  if (loadStarted) return; loadStarted = true;
  const t = groundTexture();
  if (loader === undefined && typeof document !== 'undefined' && typeof document.createElementNS === 'function') loader = new THREE.ImageLoader();
  if (loader) loader.load(GROUND_URL, (img) => { t.image = img; t.needsUpdate = true; shared.uGndReady.value = 1; }, undefined, () => {});
}
export const _groundLoader = { loader: undefined };

/**
 * Patch a terrain shader (call it at the END of the material's onBeforeCompile, after the slope grade is inserted): adds the splat to the colour. Returns false (and changes
 * nothing) if the shader lacks the hooks (unit tests with a stub). opts: { waterY: local water level, red: Map 2 red rock }.
 */
export function patchGround(sh, { waterY = -0.2, red = false } = {}) {
  if (!sh.vertexShader || !sh.fragmentShader?.includes('#include <color_fragment>') || !sh.fragmentShader.includes('#include <common>') || !sh.vertexShader.includes('#include <begin_vertex>')) return false;
  patched = true; if (quality !== 'low') startLoad(_groundLoader.loader);
  Object.assign(sh.uniforms, shared, { uGndMap: { value: groundTexture() }, uGRects: rectU, uGMeans: meanU });
  sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${GLSL_V_DECL}`).replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGW = (modelMatrix * vec4(transformed, 1.0)).xyz; vGN = normal;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n#define GND_WY ${waterY.toFixed(2)}\n${glslF(waterY, red)}`).replace('#include <color_fragment>', `#include <color_fragment>${GLSL_COLOR}`);
  return true;
}

/** low: no texture, vertex colour only; medium: textured, rock top-down (no triplanar); high: textured + triplanar cliffs */
export function setGroundQuality(q) {
  quality = q; shared.uGndTex.value = q === 'low' ? 0 : 1; shared.uGndTri.value = q === 'high' ? 1 : 0;
  if (q !== 'low' && patched) startLoad(_groundLoader.loader);
}
export const groundQuality = () => quality;
export const _groundShared = shared;
