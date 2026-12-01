import * as THREE from 'three';

/**
 * The faint visible cone of the headlamp (only in dust: caves, and under water; `lampBeam().cone` says how strong). ONE additive mesh, ONE small shader, no real light:
 * the apex sits at the lamp and the cone opens along +z, bright near the lamp and fading to nothing at the far end and towards the rim (so it has no hard edge).
 * It also fades out as it gets close to the camera (the camera sits a few metres behind the head), which caps the additive overdraw. No flicker: the strength only follows `cone`.
 *   const c = createLampCone(); scene.add(c.mesh); each frame: c.update(strength, pos, dir, cameraPos)
 */
export const CONE = { len: 14, radius: 4.2, seg: 20, rings: 4, nearFade: [1.2, 5.0] };
const VS = `uniform float uLen; varying float vT; varying float vF; varying float vD;
void main() { vT = position.z / uLen; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z;
  vec3 n = normalize(normalMatrix * normal); vF = abs(dot(n, normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }`;
const FS = `uniform vec3 uColor; uniform float uK, uN0, uN1; varying float vT; varying float vF; varying float vD;
void main() { float along = pow(max(1.0 - vT, 0.0), 1.6), edge = pow(vF, 1.8), near = smoothstep(uN0, uN1, vD);
  float a = uK * along * edge * near; if (a < 0.002) discard; gl_FragColor = vec4(uColor * a, 1.0); }`;

export function createLampCone() {
  const g = new THREE.ConeGeometry(CONE.radius, CONE.len, CONE.seg, 1, true);
  g.rotateX(Math.PI / 2);                 // axis is now z (apex at -len/2 after the flip): then the apex is at the origin and the base at z = len
  g.scale(1, 1, -1); g.translate(0, 0, CONE.len / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uLen: { value: CONE.len }, uColor: { value: new THREE.Color(1, 0.93, 0.75) }, uK: { value: 0 }, uN0: { value: CONE.nearFade[0] }, uN1: { value: CONE.nearFade[1] } },
    vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.visible = false; mesh.name = 'lampCone';
  const _t = new THREE.Vector3();
  return {
    mesh, mat, geometry: g,
    /** k 0..1 (0 = hidden: the mesh is not drawn); pos = the lamp, dir = unit vector it points along; tint = the beam colour (hex) */
    update(k, pos, dir, tint = 0xffe9c4) {
      const on = k > 0.004; mesh.visible = on; if (!on) return;
      mat.uniforms.uK.value = k; mat.uniforms.uColor.value.setHex(tint);
      mesh.position.copy(pos); mesh.lookAt(_t.copy(pos).add(dir));
    },
    dispose() { g.dispose(); mat.dispose(); mesh.removeFromParent(); },
  };
}
