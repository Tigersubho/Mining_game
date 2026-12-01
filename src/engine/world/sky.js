import * as THREE from 'three';
import { SUN_DIR } from './water.js';
import { starField } from './skyLook.js';

export const HORIZON = new THREE.Color(0xcfe4f2);
export const ZENITH = new THREE.Color(0x3f86d6);

/**
 * The sky dome: one sphere, one small shader. Gradient horizon -> zenith (the horizon colour IS the fog colour, so the land fades into it with no seam: below the
 * horizon and right at it the dome is exactly uHorizon), a sunset band (orange / pink / purple, stronger toward the sun) scaled by uDusk, the sun disc + halo, the moon + halo.
 * update(E, moonDir, grade, time) only writes uniforms.
 */
export function createSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {
      uHorizon: { value: HORIZON },
      uTop: { value: ZENITH },
      uSun: { value: SUN_DIR },
      uSunCol: { value: new THREE.Color(1, 0.9, 0.7) },
      uMoon: { value: new THREE.Vector3(0, 1, 0) },
      uMoonVis: { value: 0 },
      uDusk: { value: 0 },
      uNight: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHorizon, uTop, uSun, uSunCol, uMoon;
      uniform float uMoonVis, uDusk, uNight;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 col = mix(uHorizon, uTop, pow(h, 0.5));
        float sd = dot(d, uSun), toSun = max(sd, 0.0);
        // sunset band: orange at the horizon, pink above it, purple higher; strongest on the sun's side (all of it is 0 at h = 0, so the fog seam stays closed)
        vec2 sh = normalize(uSun.xz + vec2(1e-4)), dh = normalize(d.xz + vec2(1e-4));
        float side = 0.3 + 0.7 * pow(0.5 + 0.5 * dot(sh, dh), 2.0), lift = smoothstep(0.0, 0.03, h);
        vec3 orange = vec3(1.0, 0.45, 0.16), pink = vec3(0.9, 0.34, 0.5), purple = vec3(0.34, 0.2, 0.52);
        col = mix(col, orange, uDusk * lift * exp(-h * 7.0) * side * 0.85);
        col = mix(col, pink, uDusk * 0.5 * exp(-pow((h - 0.2) / 0.12, 2.0)) * (0.35 + 0.65 * side));
        col = mix(col, purple, uDusk * 0.4 * smoothstep(0.25, 0.9, h));
        // sun: a bright disc, a soft halo and (at dusk) a wide warm glow band along the horizon toward it
        float day = 1.0 - uNight;
        float disc = 1.0 - smoothstep(1.6e-4, 2.6e-4, 1.0 - sd);
        vec3 sunC = mix(vec3(1.0, 0.97, 0.88), uSunCol * 1.15, uDusk);
        float glow = (pow(toSun, 10.0) * 0.28 + pow(toSun, 90.0) * 0.55) * (0.6 + 1.0 * uDusk);
        float band = pow(toSun, 3.0) * uDusk * lift * exp(-h * 5.0) * 0.55;
        col += uSunCol * (glow * lift + band) * day;
        col = mix(col, sunC * 1.4, disc * smoothstep(-0.01, 0.015, d.y) * day);
        // moon: disc with a faint darker patch for craters, a halo
        float md = dot(d, uMoon), mc = 1.0 - md;
        float mdisc = 1.0 - smoothstep(2.4e-4, 3.3e-4, mc);
        vec3 moonC = vec3(0.93, 0.95, 1.0) * (0.9 + 0.1 * smoothstep(0.0, 2.4e-4, mc));
        float mhalo = pow(max(md, 0.0), 60.0) * 0.28 + pow(max(md, 0.0), 700.0) * 0.5;
        col += vec3(0.5, 0.62, 1.0) * mhalo * uMoonVis;
        col = mix(col, moonC, mdisc * uMoonVis);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  const u = mat.uniforms;
  mesh.userData.update = (E, moonDir, grade) => {
    u.uSunCol.value.copy(E.sun); u.uMoon.value.copy(moonDir); u.uDusk.value = grade.dusk; u.uNight.value = E.night;
    u.uMoonVis.value = Math.min(1, Math.max(0, (E.night - 0.3) / 0.5)) * Math.min(1, Math.max(0, (moonDir.y - 0.02) / 0.1));
  };
  return mesh;
}

/** the stars: bright ones and dim ones, a gentle twinkle, fading toward the horizon; one Points draw. update(opacity, time) */
export function createStars(n = 1800) {
  const f = starField(n);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(f.pos, 3));
  g.setAttribute('aMag', new THREE.BufferAttribute(f.mag, 1));
  g.setAttribute('aPhase', new THREE.BufferAttribute(f.phase, 1));
  g.setAttribute('aTint', new THREE.BufferAttribute(f.tint, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, fog: false,
    uniforms: { uOpacity: { value: 0 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aMag, aPhase; attribute vec3 aTint; uniform float uTime; varying float vA; varying vec3 vC;
      void main() {
        float tw = 0.78 + 0.22 * sin(uTime * (1.4 + aPhase * 0.35) + aPhase * 40.0);
        vA = (0.3 + 0.7 * aMag) * tw * smoothstep(0.0, 0.14, normalize(position).y + 0.05); vC = aTint;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = 1.4 + 3.4 * aMag;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity; varying float vA; varying vec3 vC;
      void main() {
        float d = length(gl_PointCoord - 0.5), a = smoothstep(0.5, 0.05, d) * vA * uOpacity;
        gl_FragColor = vec4(vC * a * 1.25, a);
        #include <colorspace_fragment>
      }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.renderOrder = -9; pts.frustumCulled = false;
  pts.userData.update = (opacity, time) => { mat.uniforms.uOpacity.value = opacity; mat.uniforms.uTime.value = time; };
  return pts;
}

/** soft clouds: shaded blobs with feathered edges, tinted by the look (E.cloud), their sun side and undersides catching the orange light at dusk. setLook() only writes uniforms. */
export function createClouds() {
  const g = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uCol: { value: new THREE.Color(1, 1, 1) }, uSunCol: { value: new THREE.Color(1, 0.6, 0.3) }, uSun: { value: SUN_DIR }, uDusk: { value: 0 }, uOpacity: { value: 0.92 } },
    vertexShader: /* glsl */ `
      varying vec3 vN, vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uCol, uSunCol, uSun; uniform float uDusk, uOpacity; varying vec3 vN, vW;
      void main() {
        vec3 n = normalize(vN), V = normalize(cameraPosition - vW);
        float ndv = abs(dot(n, V)), l = dot(n, uSun) * 0.5 + 0.5;
        vec3 col = uCol * (0.6 + 0.4 * l);
        col = mix(col, uSunCol * 1.15, uDusk * pow(l, 2.0) * 0.6);
        gl_FragColor = vec4(col, uOpacity * smoothstep(0.0, 0.5, ndv));
        #include <colorspace_fragment>
      }`,
  });
  const geo = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0; i < 16; i++) {
    const c = new THREE.Group();
    const n = 4 + ((i * 7) % 4);
    for (let k = 0; k < n; k++) {
      const m = new THREE.Mesh(geo, mat);
      const s = 14 + ((k * 13 + i * 5) % 14);
      m.scale.set(s * 1.5, s * 0.55, s);
      m.position.set((k - n / 2) * 18, ((k * 3) % 4) * 2, ((k * 5 + i) % 5) * 5);
      c.add(m);
    }
    const a = (i / 16) * Math.PI * 2 + i;
    const r = 150 + ((i * 97) % 650);
    c.position.set(Math.cos(a) * r, 150 + ((i * 17) % 40), Math.sin(a) * r);
    c.rotation.y = i;
    g.add(c);
  }
  g.userData.update = (dt) => {
    g.children.forEach((c) => {
      c.position.x += dt * 1.5;
      if (c.position.x > 900) c.position.x = -900;
    });
  };
  g.userData.setLook = (E, dusk) => { const u = mat.uniforms; u.uCol.value.copy(E.cloud); u.uSunCol.value.copy(E.sun); u.uDusk.value = dusk; u.uOpacity.value = 0.92 - 0.25 * E.night; };
  return g;
}

