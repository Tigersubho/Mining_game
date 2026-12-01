import * as THREE from 'three';
import { flickerAt } from './lampPool.js';

/**
 * Shared bits of the night look of the railway, the train and the villages (phase 3). Nothing here allocates per frame.
 *   railLit(night)      0 by day .. about 0.28 at EVENING (E.night ~ 0.18) .. 1 at NIGHT: how "on" the train, a fire or a lantern is
 *   createTrainLook()   the lit parts of the train: ONE vertex-colour material for window panes / lens / tail lamps (dark glass by day, warm at night),
 *                       ONE additive glow-sprite material, ONE additive headlight-cone material; `look.set(night)` drives all three
 *   headCone(), glowPoints(list)   geometry for the headlight beam and the soft glow sprites (positions in the car's own frame)
 *   createFlames(x, y, z)  a few flame cones that flicker (fire pits); `.update(t, k)` k = railLit
 */
export const railLit = (night) => { const x = Math.min(1, Math.max(0, (night - 0.04) / 0.4)); return x * x * (3 - 2 * x); };

export const TRAIN_KNOBS = { coneLen: 40, coneR: 5.5, coneGlow: 0.2, beam: 150, spill: 22, cab: 26 };

const DAY_GLASS = new THREE.Color(0.17, 0.25, 0.31), WHITE = new THREE.Color(1, 1, 1);

const SPRITE_VS = `attribute vec3 aColor; attribute float aSize; uniform float uK, uScale; varying vec3 vC; varying float vA;
  void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z;
    vA = uK * (1.0 - smoothstep(110.0, 240.0, d)) * smoothstep(0.8, 3.0, d); vC = aColor;
    gl_PointSize = clamp(aSize * uScale / max(d, 0.5), 2.0, 96.0); gl_Position = projectionMatrix * mv; }`;
const SPRITE_FS = `varying vec3 vC; varying float vA;
  void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(1.0 - r, 0.0), 2.4) * vA; if (a < 0.003) discard; gl_FragColor = vec4(vC * a * 1.15, 1.0); }`;

/** the apex at the origin, opening along +z: a faint additive beam (bright at the lamp, black at the far end) */
export function headCone(len = TRAIN_KNOBS.coneLen, r = TRAIN_KNOBS.coneR, seg = 12) {
  const pos = [0, 0, 0], col = [1, 0.95, 0.75], idx = [];
  for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; pos.push(Math.cos(a) * r, Math.sin(a) * r * 0.6, len); col.push(0, 0, 0); idx.push(0, 1 + i, 1 + ((i + 1) % seg)); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}

/** one Points object of soft glow sprites: list = [{ x, y, z, color, size }] */
export function glowPoints(list, uniforms) {
  const n = list.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), c = new THREE.Color();
  list.forEach((l, i) => { pos.set([l.x, l.y, l.z], i * 3); c.set(l.color ?? 0xfff1c4); col.set([c.r, c.g, c.b], i * 3); size[i] = l.size ?? 2; });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aColor', new THREE.BufferAttribute(col, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const m = new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, vertexShader: SPRITE_VS, fragmentShader: SPRITE_FS });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 5; p.name = 'trainGlow'; return p;
}

export function createTrainLook() {
  const uni = { uK: { value: 0 }, uScale: { value: 600 } };
  const lit = new THREE.MeshBasicMaterial({ vertexColors: true, color: DAY_GLASS.clone() });                                  // window panes, lens, tail lamps
  const cone = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, color: 0x000000 });
  const look = {
    lit, cone, uni, k: 0,
    /** drive everything from E.night */
    set(night) {
      const k = railLit(night); look.k = k; uni.uK.value = k;
      lit.color.lerpColors(DAY_GLASS, WHITE, k);
      cone.color.setScalar(TRAIN_KNOBS.coneGlow * k);
      return k;
    },
    sprites(list) { return glowPoints(list, uni); },
    dispose() { lit.dispose(); cone.dispose(); },
  };
  return look;
}

/** a fire: three flame cones round one point; update(t, k) with k = railLit(night): small embers by day, a lively flicker at night */
export function createFlames(x, y, z, phase = 0) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xff8a1e, fog: false }), group = new THREE.Group(), flames = [];
  group.position.set(x, y, z);
  [[0, 0, 0.5, 1.0], [0.18, 0.1, 0.4, 0.8], [-0.15, -0.12, 0.34, 0.7]].forEach(([dx, dz, h, w], i) => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(0.2 * w, h, 5), mat); m.position.set(dx, h / 2 + 0.25, dz); m.userData.h = h; m.userData.i = i; group.add(m); flames.push(m);
  });
  return {
    group, mat, flames,
    update(t, k) {
      const dim = 0.35 + 0.65 * k;
      for (let i = 0; i < flames.length; i++) {
        const f = flames[i], fl = flickerAt(t + i * 0.37, phase + i * 2.1), s = dim * (1 + 0.28 * fl);
        f.scale.set(0.7 + 0.5 * dim + 0.15 * fl, Math.max(0.05, s), 0.7 + 0.5 * dim - 0.15 * fl); f.position.y = (f.userData.h * f.scale.y) / 2 + 0.25;
      }
      mat.color.setRGB(0.9 + 0.1 * k, 0.32 + 0.2 * k, 0.06 + 0.04 * k).multiplyScalar(0.55 + 0.45 * k);
    },
  };
}
