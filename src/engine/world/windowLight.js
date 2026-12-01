import * as THREE from 'three';

/**
 * Lit windows. The buildings share ONE material (`windowMat`); which windows glow is decided in its fragment shader by a hash of
 * (window cell, building seed, wall) against one uniform, so the whole city lights up with no per-building work:
 *   - `aSeed` (a per-building number, written by Batch.add for UV batches) makes every building different,
 *   - uLit (0..1) is the share of windows that are on: about a third at EVENING, about two thirds at NIGHT, none by day,
 *   - each lit window is orange, warm yellow, pale or cool blue-white at its own (never saturated) brightness, some with a darker curtain band; the emissive is clamped.
 * The emissive map is only the window MASK (white where a pane is).
 */
export const windowLit = (night) => (night <= 0.02 ? 0 : Math.min(0.7, 0.22 + 0.48 * night));
export const windowGlow = (night) => Math.min(1, Math.max(0, night) * 6) * 1.15;      // (full strength from E.night ~ 0.17, i.e. already at EVENING)

const HASH = `
float wHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }`;
const FRAG = `
#ifdef USE_EMISSIVEMAP
  float wMask = texture2D( emissiveMap, vEmissiveMapUv ).g;
  vec2 wCell = floor( vEmissiveMapUv * 4.0 + 0.001 );
  float wFace = floor( vWinN.x * 2.0 + 2.5 ) + 5.0 * floor( vWinN.z * 2.0 + 2.5 );
  vec3 wP = vec3( wCell, floor( vWinSeed + 0.5 ) * 7.0 + wFace );
  float wH1 = wHash( wP ), wH2 = wHash( wP + 19.19 ), wH3 = wHash( wP + 7.7 );
  vec3 wTint = wH2 < 0.34 ? vec3( 1.0, 0.62, 0.28 ) : wH2 < 0.62 ? vec3( 1.0, 0.8, 0.5 ) : wH2 < 0.82 ? vec3( 0.92, 0.88, 0.76 ) : wH2 < 0.94 ? vec3( 0.6, 0.76, 1.0 ) : vec3( 0.5, 0.58, 1.0 );
  vec2 wF = fract( vEmissiveMapUv * 4.0 );
  float wCur = wH3 > 0.62 ? mix( 0.3, 1.0, smoothstep( 0.42, 0.62, wF.y ) ) : 1.0;       // curtains: a darker band over the upper part of some panes
  float wBr = ( 0.28 + 0.42 * wH3 ) * ( wH2 > 0.94 ? 0.6 : 1.0 );                                       // 0.28..0.70, never the full 1.0
  totalEmissiveRadiance = min( totalEmissiveRadiance * wMask * step( wH1, uWinLit ) * wBr * wCur * wTint, vec3( 0.78 ) );   // (clamped so ACES and the bloom do not blow the glass out to flat white)
#endif
`;

/** put the lit-window shader on `mat` (a MeshStandardMaterial with the window mask as emissiveMap); returns the uniform */
export function patchWindowMaterial(mat) {
  const uLit = { value: 0 };
  mat.userData.winLit = uLit;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWinLit = uLit;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSeed;\nvarying float vWinSeed;\nvarying vec3 vWinN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWinSeed = aSeed; vWinN = objectNormal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uWinLit;\nvarying float vWinSeed;\nvarying vec3 vWinN;${HASH}`)
      .replace('#include <emissivemap_fragment>', FRAG);
  };
  mat.customProgramCacheKey = () => 'winLit2';
  return uLit;
}

const DAY_GLASS = new THREE.Color(0.17, 0.25, 0.31), WHITE = new THREE.Color(1, 1, 1);
const _t = new THREE.Color();
/** everything that glows with the dark, driven by E.night: windows, lit shop fronts (`shopMat`: unlit; dark glass by day, warm light at night), bulbs */
export function applyNightLook(world, night) {
  const wm = world.windowMat;
  if (wm) { wm.emissiveIntensity = windowGlow(night); if (wm.userData?.winLit) wm.userData.winLit.value = windowLit(night); }
  const k = Math.min(1, Math.max(0, (night - 0.02) / 0.2)), s = k * k * (3 - 2 * k);
  if (world.shopMat) world.shopMat.color.copy(_t.copy(DAY_GLASS).lerp(WHITE, s));
  if (world.glowMat) world.glowMat.color.setScalar(0.72 + 0.28 * s);     // (a lamp bulb is just a pale fixture by day)
}
