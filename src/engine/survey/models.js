import * as THREE from 'three';

/**
 * Low-poly survey hardware: the seven hand instruments (each a distinct silhouette + colour so they read at a
 * glance), the survey rover and the drone. Plain flat-shaded primitives, no textures.
 * Hand models are built around the grip at the origin (the character's hand), pointing forward (+Z).
 */
const matCache = new Map();
const M = (color, o = {}) => {
  const k = `${color}|${o.metal ?? 0}|${o.emissive ?? 0}|${o.opacity ?? 1}`;
  if (!matCache.has(k)) {
    matCache.set(k, new THREE.MeshStandardMaterial({
      color, flatShading: true, roughness: o.rough ?? 0.6, metalness: o.metal ?? 0.1,
      emissive: o.emissive ?? 0x000000, emissiveIntensity: o.emissive ? 0.9 : 0,
      transparent: (o.opacity ?? 1) < 1, opacity: o.opacity ?? 1, depthWrite: (o.opacity ?? 1) >= 1,
    }));
  }
  return matCache.get(k);
};
const add = (g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m;
};
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0, r1, h, n = 8) => new THREE.CylinderGeometry(r0, r1, h, n);
const STEEL = 0x9aa2aa, DARK = 0x22262b, SCREEN = 0x5fe0c0;

/**
 * The glowing bits of the hardware (instrument screens, the rover's light bar, the drone's lens and nav lamps). Each is ONE shared material whose emissiveIntensity
 * `setGearNight(glow)` changes (glow 0 day .. 1 night, `gearGlow(E.night)`): a uniform change only, so no shader recompile. HDR at night so the bloom picks them up.
 */
const GLOWS = [];
const G = (color, day, night) => { const m = M(color, { emissive: color }); if (!GLOWS.some((q) => q.m === m)) GLOWS.push({ m, day, night }); return m; };
let lastGlow = -1;
export function setGearNight(glow) {
  const k = Math.min(1, Math.max(0, glow)); if (Math.abs(k - lastGlow) < 0.004) return; lastGlow = k;
  for (const q of GLOWS) q.m.emissiveIntensity = q.day + (q.night - q.day) * k;
}

function screen(g, x, y, z, ry = 0) { add(g, box(0.12, 0.08, 0.02), G(SCREEN, 0.45, 2.1), x, y, z, 0, ry); }

const HAND = {
  // GPR: an orange antenna sled on a handle, pushed along the ground
  gpr() {
    const g = new THREE.Group();
    add(g, cyl(0.02, 0.02, 1.0, 6), M(DARK), 0, -0.38, 0.32, -0.95);
    add(g, box(0.46, 0.13, 0.36), M(0xf0a030), 0, -0.78, 0.62);
    add(g, box(0.4, 0.03, 0.3), M(DARK), 0, -0.86, 0.62);
    add(g, box(0.18, 0.12, 0.06), M(DARK), 0, 0.02, 0.06); screen(g, 0, 0.03, 0.095);
    return g;
  },
  // magnetometer: a tall staff with a white sensor bottle on top, kept away from the body
  mag() {
    const g = new THREE.Group();
    add(g, cyl(0.018, 0.018, 1.7, 6), M(0xd9dde2), 0, 0.3, 0.08);
    add(g, cyl(0.07, 0.07, 0.3, 10), M(0xf2f4f6), 0, 1.25, 0.08);
    add(g, cyl(0.075, 0.075, 0.05, 10), M(0x4aa3ff), 0, 1.42, 0.08);
    add(g, box(0.2, 0.14, 0.07), M(0x2a4a7a), 0, -0.05, 0.1); screen(g, 0, -0.04, 0.14);
    return g;
  },
  // gamma spectrometer: a yellow box with the black crystal tube along the bottom and a carry handle
  gamma() {
    const g = new THREE.Group();
    add(g, box(0.16, 0.16, 0.42), M(0xe8c81a), 0, -0.12, 0.16);
    add(g, cyl(0.055, 0.055, 0.46, 10), M(DARK), 0, -0.24, 0.18, Math.PI / 2);
    add(g, box(0.04, 0.06, 0.26), M(DARK), 0, 0.0, 0.14);
    screen(g, 0, -0.06, 0.375);
    add(g, box(0.17, 0.02, 0.05), M(0x101010), 0, -0.12, 0.365); // the radiation trefoil band
    return g;
  },
  // EMI: a long white boom with green coil pods at both ends, carried level at hip height
  emi() {
    const g = new THREE.Group();
    add(g, cyl(0.035, 0.035, 1.5, 8), M(0xf0f2f2), 0, -0.22, 0.2, Math.PI / 2);
    add(g, cyl(0.07, 0.07, 0.14, 10), M(0x38d6b0), 0, -0.22, -0.52, Math.PI / 2);
    add(g, cyl(0.07, 0.07, 0.14, 10), M(0x38d6b0), 0, -0.22, 0.92, Math.PI / 2);
    add(g, box(0.05, 0.22, 0.05), M(DARK), 0, -0.1, 0.02);
    add(g, box(0.14, 0.1, 0.08), M(DARK), 0, -0.12, 0.22); screen(g, 0, -0.08, 0.27);
    return g;
  },
  // resistivity: an orange cable reel with steel electrode stakes
  res() {
    const g = new THREE.Group();
    add(g, cyl(0.17, 0.17, 0.12, 12), M(0xff7a3a), 0, -0.25, 0.12, 0, 0, Math.PI / 2);
    add(g, cyl(0.07, 0.07, 0.14, 10), M(0x3a3f45), 0, -0.25, 0.12, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) add(g, cyl(0.012, 0.004, 0.55, 5), M(STEEL, { metal: 0.8 }), s * 0.12, -0.38, 0.35, 0.3);
    add(g, box(0.04, 0.2, 0.04), M(DARK), 0, -0.05, 0.12);
    return g;
  },
  // IP: a purple transmitter box with a whip antenna and a copper porous-pot electrode
  ip() {
    const g = new THREE.Group();
    add(g, box(0.26, 0.18, 0.18), M(0x6a3ac0), 0, -0.14, 0.14);
    add(g, cyl(0.006, 0.006, 0.6, 4), M(DARK), 0.09, 0.2, 0.1);
    add(g, cyl(0.05, 0.035, 0.2, 8), M(0xc87533, { metal: 0.7 }), -0.06, -0.33, 0.3);
    screen(g, 0, -0.1, 0.235);
    add(g, box(0.04, 0.1, 0.04), M(DARK), 0, 0, 0.12);
    return g;
  },
  // gravimeter: a boxy spring instrument on three short legs (only ever shown in the preview: it rides the rover or a plane)
  grav() {
    const g = new THREE.Group();
    add(g, box(0.26, 0.22, 0.26), M(0xff8fd8), 0, -0.15, 0.1);
    add(g, cyl(0.07, 0.07, 0.08, 10), M(DARK), 0, 0.0, 0.1);
    for (const [x, z] of [[-0.12, -0.02], [0.12, -0.02], [0, 0.24]]) add(g, cyl(0.012, 0.012, 0.22, 5), M(STEEL, { metal: 0.8 }), x, -0.36, z);
    return g;
  },
  // LiDAR: a black puck with a spinning green window (only ever shown in the preview: it is slung under the drone)
  lidar() {
    const g = new THREE.Group();
    add(g, cyl(0.1, 0.12, 0.2, 14), M(DARK), 0, -0.15, 0.12); add(g, cyl(0.105, 0.105, 0.06, 14), M(0x7cf5a0, { emissive: 0x7cf5a0 }), 0, -0.12, 0.12);
    add(g, box(0.2, 0.06, 0.16), M(0x2f3640), 0, -0.28, 0.12);
    return g;
  },
  // seismic: a sledgehammer source with a red geophone spike hanging off it
  seis() {
    const g = new THREE.Group();
    add(g, cyl(0.022, 0.022, 0.9, 6), M(0x9a6a3a), 0, -0.3, 0.18, 0.55);
    add(g, box(0.12, 0.12, 0.26), M(0x2b2b2b, { metal: 0.6 }), 0, -0.68, 0.42, 0.55);
    add(g, cyl(0.045, 0.045, 0.06, 8), M(0xff4a4a), 0.14, -0.35, 0.05);
    add(g, cyl(0.008, 0.002, 0.12, 4), M(STEEL, { metal: 0.8 }), 0.14, -0.44, 0.05);
    return g;
  },
};

/** the hand-held version of a sensor */
export function createHandSensor(id) { const g = HAND[id](); g.userData.sensor = id; return g; }

/** a compact pod version of a sensor, for mounting on the rover boom or under the drone */
export function createSensorPod(id, color) {
  const g = new THREE.Group();
  const c = M(color);
  switch (id) {
    case 'mag': add(g, cyl(0.06, 0.06, 0.55, 10), M(0xf2f4f6), 0, 0, 0, Math.PI / 2); add(g, cyl(0.065, 0.065, 0.06, 10), c, 0, 0, 0.28, Math.PI / 2); break;
    case 'emi': add(g, cyl(0.035, 0.035, 1.1, 8), M(0xf0f2f2), 0, 0, 0, 0, 0, Math.PI / 2); for (const s of [-1, 1]) add(g, cyl(0.07, 0.07, 0.12, 10), c, s * 0.55, 0, 0, 0, 0, Math.PI / 2); break;
    case 'gamma': add(g, box(0.36, 0.16, 0.2), M(0xe8c81a)); add(g, cyl(0.05, 0.05, 0.4, 10), M(DARK), 0, -0.1, 0, 0, 0, Math.PI / 2); break;
    case 'lidar': add(g, cyl(0.1, 0.12, 0.22, 14), M(DARK)); add(g, cyl(0.105, 0.105, 0.06, 14), c, 0, -0.04, 0); add(g, box(0.26, 0.05, 0.2), M(0x2f3640), 0, -0.14, 0); break;
    case 'gpr': add(g, box(0.5, 0.12, 0.38), c); add(g, box(0.44, 0.03, 0.32), M(DARK), 0, -0.07, 0); break;
    default: add(g, box(0.34, 0.2, 0.26), c); add(g, cyl(0.03, 0.03, 0.3, 6), M(STEEL, { metal: 0.8 }), 0, -0.22, 0); break;
  }
  return g;
}

/** the survey rover: a white four-wheeled buggy with a solar deck, a GNSS mast and a front sensor boom. Front is +Z. */
export function createRover() {
  const g = new THREE.Group(), body = new THREE.Group();
  g.add(body);
  add(body, box(1.5, 0.35, 2.4), M(0xe9ecef), 0, 0.75, 0);
  add(body, box(1.3, 0.3, 1.1), M(0xf28c28), 0, 1.07, -0.35);
  add(body, box(1.4, 0.04, 1.2), M(0x1f3a5a, { metal: 0.4 }), 0, 1.25, -0.35); // solar deck
  add(body, box(0.9, 0.25, 0.6), M(DARK), 0, 1.02, 0.65);
  add(body, cyl(0.025, 0.025, 1.1, 6), M(DARK), -0.55, 1.75, -0.8);
  add(body, cyl(0.12, 0.12, 0.05, 10), M(0xf2f4f6), -0.55, 2.3, -0.8); // GNSS antenna
  add(body, box(0.08, 0.08, 1.1), M(DARK), 0, 0.7, 1.65); // the sensor boom
  for (const [x, z] of [[-0.85, 0.85], [0.85, 0.85], [-0.85, -0.85], [0.85, -0.85]]) {
    add(g, cyl(0.38, 0.38, 0.3, 10), M(0x1d1f22), x, 0.38, z, 0, 0, Math.PI / 2);
    add(g, cyl(0.2, 0.2, 0.32, 8), M(0x8a9097, { metal: 0.6 }), x, 0.38, z, 0, 0, Math.PI / 2);
  }
  add(body, box(1.0, 0.06, 0.05), G(0xffd27a, 0.25, 2.4), 0, 0.85, 1.21); // light bar (work bar: dull by day, hot at night)
  const mount = new THREE.Group(); mount.position.set(0, 0.45, 2.15); body.add(mount);
  g.userData.mount = mount;
  return g;
}

/**
 * The drone's downward scan glow: a faint additive cone (apex at the sensor, opening down; teal) shown while it collects at night. `setScan(scan, k, agl, camDist)` sizes it to the
 * height above ground and fades it out when the camera is close to it (the additive overdraw near the camera is capped). One mesh, one MeshBasicMaterial, no light.
 */
export function createScanGlow() {
  const geo = new THREE.ConeGeometry(0.5, 1, 14, 1, true); geo.translate(0, -0.5, 0);          // apex at the origin, opening down to y = -1
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) col.fill(pos.getY(i) > -0.01 ? 1 : 0, i * 3, i * 3 + 3);   // bright at the sensor, black at the ground end
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x000000, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
  m.visible = false; m.frustumCulled = false; m.renderOrder = 6; m.name = 'scanGlow'; return m;
}
const SCAN_RGB = [0.16, 0.9, 0.75];
export function setScan(scan, k, agl = 5, camDist = 99) {
  if (!scan) return;
  const near = Math.min(1, Math.max(0, (camDist - 1.5) / 5)), a = k * near * 0.22;
  scan.visible = a > 0.004; if (!scan.visible) return;
  const len = Math.min(60, Math.max(1.2, agl)) / 1.35, r = Math.min(8, 0.45 * Math.max(1, agl)) / 1.35;     // (the drone group is scaled 1.35)
  scan.scale.set(r * 2, len, r * 2); scan.material.color.setRGB(SCAN_RGB[0] * a, SCAN_RGB[1] * a, SCAN_RGB[2] * a);
}

/** the survey drone: an X-frame quadcopter with skids and a sensor slung underneath. Front is +Z. */
export function createDrone() {
  const g = new THREE.Group(), frame = new THREE.Group();
  g.add(frame);
  add(frame, box(0.5, 0.16, 0.62), M(0x2b3138), 0, 0, 0);
  add(frame, box(0.32, 0.08, 0.3), M(0xf28c28), 0, 0.11, -0.05);
  add(frame, box(0.12, 0.08, 0.06), M(DARK), 0, -0.04, 0.33); // camera
  add(frame, box(0.05, 0.05, 0.02), G(0x6fb6ff, 0.4, 1.8), 0, -0.04, 0.365);
  const rotors = [];
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const ax = sx * 0.62, az = sz * 0.62;
    add(frame, box(0.06, 0.05, 0.9), M(0x2b3138), ax / 2, 0, az / 2, 0, Math.atan2(ax, az));
    add(frame, cyl(0.07, 0.07, 0.12, 8), M(DARK), ax, 0.06, az);
    const rotor = new THREE.Group(); rotor.position.set(ax, 0.14, az); frame.add(rotor);
    add(rotor, box(0.62, 0.012, 0.05), M(0x15181b));
    add(rotor, cyl(0.33, 0.33, 0.01, 18), M(0xb8c4cc, { opacity: 0.18 }));
    add(frame, box(0.04, 0.03, 0.03), G(sz > 0 ? 0xff3b3b : 0x3bff6b, 0.5, 1.6), ax, 0.02, az + sz * 0.08);
    rotors.push(rotor);
  }
  for (const s of [-1, 1]) {
    add(frame, box(0.03, 0.03, 0.62), M(DARK), s * 0.24, -0.34, 0);
    add(frame, box(0.03, 0.26, 0.03), M(DARK), s * 0.24, -0.2, 0.18);
    add(frame, box(0.03, 0.26, 0.03), M(DARK), s * 0.24, -0.2, -0.18);
  }
  add(frame, cyl(0.006, 0.006, 0.3, 4), M(DARK), 0, -0.22, 0); // the sling
  const mount = new THREE.Group(); mount.position.set(0, -0.42, 0); frame.add(mount);
  g.userData.mount = mount; g.userData.rotors = rotors; g.userData.frame = frame;
  g.userData.scan = createScanGlow(); g.userData.scan.position.set(0, -0.42, 0); g.add(g.userData.scan);
  g.scale.setScalar(1.35);
  return g;
}

export function mountOn(mount, sensorId, color) { mount.clear(); if (sensorId) mount.add(createSensorPod(sensorId, color)); }

/**
 * The excavator you call for deep ore: yellow tracked body, a cab on a swing ring and a three-part arm (boom, stick, bucket) that
 * the Excavator class animates. Front is +Z. userData: { house (swing), boom, stick, bucket } are the pivots.
 */
export function createExcavator() {
  const g = new THREE.Group(), YEL = 0xf2b21c, DK = 0x24272b;
  for (const s of [-1, 1]) {
    add(g, box(0.95, 0.75, 4.3), M(DK), s * 1.35, 0.4, 0);
    add(g, box(1.0, 0.12, 4.0), M(YEL), s * 1.35, 0.82, 0);
    for (const z of [-1.7, 1.7]) add(g, cyl(0.42, 0.42, 1.0, 8), M(0x3a3e44), s * 1.35, 0.42, z, 0, 0, Math.PI / 2);
  }
  add(g, box(2.2, 0.35, 2.2), M(0x34383d), 0, 0.9, 0);
  const house = new THREE.Group(); house.position.set(0, 1.1, 0); g.add(house);
  add(house, box(2.9, 0.9, 3.4), M(YEL), 0, 0.35, -0.35);
  add(house, box(1.2, 1.25, 1.3), M(0x2f3338), 0, 0.9, -1.45); // engine hood
  add(house, box(1.7, 1.5, 1.5), M(YEL), -0.55, 1.35, 0.55); // cab
  add(house, box(1.5, 0.95, 0.06), M(0x6fb6d6, { opacity: 0.8 }), -0.55, 1.5, 1.32); // windscreen
  add(house, cyl(0.12, 0.12, 0.9, 6), M(DK), 0.9, 1.8, -1.5); // exhaust
  add(house, box(0.18, 0.14, 0.5), M(0xffd27a, { emissive: 0xffd27a }), -0.55, 2.2, 1.0); // beacon
  const boom = new THREE.Group(); boom.position.set(0.55, 0.55, 1.1); house.add(boom);
  add(boom, box(0.5, 0.55, 4.6), M(YEL), 0, 0.45, 2.2, -0.0);
  const stick = new THREE.Group(); stick.position.set(0, 0.7, 4.5); boom.add(stick);
  add(stick, box(0.38, 0.42, 3.0), M(0xe0a516), 0, -0.1, 1.3);
  const bucket = new THREE.Group(); bucket.position.set(0, -0.2, 2.8); stick.add(bucket);
  // a backhoe bucket: the teeth point back TOWARDS the machine (it digs by pulling soil in), the closed back is on the far side
  add(bucket, box(1.3, 0.14, 1.1), M(0x4a4e54), 0, -0.45, -0.25);
  add(bucket, box(1.3, 0.8, 0.14), M(0x4a4e54), 0, -0.1, 0.3);
  for (const s of [-1, 1]) add(bucket, box(0.12, 0.7, 1.0), M(0x4a4e54), s * 0.62, -0.15, -0.1);
  for (let k = -2; k <= 2; k++) add(bucket, box(0.1, 0.18, 0.2), M(0x9aa0a6, { metal: 0.7 }), k * 0.26, -0.5, -0.8); // teeth
  add(bucket, box(1.1, 0.5, 0.9), M(0x5a4330), 0, -0.18, -0.2).name = 'load'; // the soil in the bucket (shown while it carries a load)
  g.userData = { house, boom, stick, bucket, load: bucket.getObjectByName('load') };
  g.scale.setScalar(0.95);
  return g;
}

/** a lofted hull strip (flat shaded): `st` = stations (z + named ring points [x, y]), `rings` = the point names joined along the hull, mirrored port/starboard; `ends` caps the first station */
function loft(st, rings, ends = false) {
  const p = [], tri = (a, b, c) => p.push(...a, ...b, ...c);
  for (let i = 0; i + 1 < st.length; i++) for (const side of [1, -1]) for (let k = 0; k + 1 < rings.length; k++) {
    const v = (s, r) => { const q = s[rings[r]]; return [side * q[0], q[1], s.z]; };
    const a = v(st[i], k), b = v(st[i], k + 1), c = v(st[i + 1], k + 1), d = v(st[i + 1], k);
    if (side > 0) { tri(a, b, c); tri(a, c, d); } else { tri(a, c, b); tri(a, d, c); }
  }
  if (ends) { const s = st[0]; for (let k = 0; k + 1 < rings.length; k++) { const q = s[rings[k]], r = s[rings[k + 1]]; tri([q[0], q[1], s.z], [-r[0], r[1], s.z], [r[0], r[1], s.z]); tri([q[0], q[1], s.z], [-q[0], q[1], s.z], [-r[0], r[1], s.z]); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.computeVertexNormals(); return geo;
}

/**
 * The dredge boat: a low work boat with a drilling arm (origin on the water line, bow +Z, about 11 m long). Named pivots in userData:
 *  slew (turntable, rotation.y) > boom (rotation.x, + is down) > stick (hinged on the boom end; PI = folded back along it) > rig (kept upright by the animation) with
 *  string (a cylinder scaled to the drill-string length, hanging down), motor (the rotary head on top) and drillHead (auger + cutter, at the string's lower end, hanging 1.8 m below its pivot);
 *  mast (radar/beacon mast: folds forward onto the roof, rotation.x PI/2) with radar + beacon; aframe (stern A-frame, folds aft); lines (mooring lines, driven by BoatExcavator).
 * Stowed, the whole boat is under 2.0 m above the water line (the hub bridges leave ~1.6 m under their slabs, the rest more than 3 m).
 */
export const BOAT_DRAFT = 0.55, BOAT_HALF_BEAM = 1.75;
export function createBoatExcavator() {
  const g = new THREE.Group(), HUL = 0x3f5663, TOP = 0xe8ecef, ORG = 0xff7a1a, DECK = 0x7a6a50;
  const S = (z, w, cw, ch, k, gy) => ({ z, gun: [w, gy], chine: [cw, ch], keel: [0, k], mid: [0, gy] });
  const st = [S(-5, 1.55, 1.2, -0.15, -0.35, 0.55), S(-3, 1.7, 1.3, -0.25, -0.55, 0.55), S(1, 1.75, 1.35, -0.25, -0.55, 0.55), S(3.5, 1.3, 0.8, -0.15, -0.5, 0.65), S(5, 0.6, 0.3, 0, -0.2, 0.75), S(6, 0.02, 0.02, 0.2, 0.2, 0.8)];
  const hull = (geo, c) => { const m = M(c).clone(); m.side = THREE.DoubleSide; const o = new THREE.Mesh(geo, m); o.castShadow = true; g.add(o); };   // (double sided: the loft's winding is not worth fussing over)
  hull(loft(st, ['chine', 'keel']), 0x2a3b45);                                                                                             // below the chine
  hull(loft(st, ['gun', 'chine'], true), HUL);                                                                                             // flared topsides + transom
  hull(loft(st, ['gun', 'mid']), DECK);                                                                                                    // plank deck
  for (const s of [-1, 1]) {
    add(g, box(0.07, 0.2, 7.4), M(ORG), s * 1.78, 0.65, -1.0);                                                                                                // gunwale cap
    for (const z of [-2.2, 0.4, 2.6]) add(g, cyl(0.17, 0.17, 0.3, 8), M(0x15171a), s * 1.82, 0.25, z, 0, 0, Math.PI / 2);                                       // tyre fenders
    for (const z of [-4.3, -1.6, 2.8]) add(g, cyl(0.1, 0.12, 0.4, 6), M(DARK), s * 1.4, 0.75, z);                                                             // bollards
  }
  // wheelhouse: kept low so the boat fits under the bridges; the helm (console, wheel, chair) shows through the glass
  add(g, box(2.3, 1.1, 2.1), M(TOP), 0, 1.1, -1.6); add(g, box(2.5, 0.1, 2.3), M(0x59636b), 0, 1.7, -1.6);
  const glass = M(0x7fc4e0, { opacity: 0.55 });
  add(g, box(2.0, 0.5, 0.05), glass, 0, 1.3, -0.54); for (const s of [-1, 1]) add(g, box(0.05, 0.45, 1.6), glass, s * 1.17, 1.3, -1.6);
  add(g, box(1.4, 0.28, 0.4), M(0x2c3238), 0, 0.85, -0.85); add(g, cyl(0.17, 0.17, 0.05, 10), M(0x5b3a1e), 0, 1.07, -0.9, 0.9);
  add(g, box(0.5, 0.35, 0.5), M(0x333a40), 0, 0.75, -1.6); add(g, box(0.5, 0.5, 0.08), M(0x333a40), 0, 1.1, -1.85);
  add(g, box(0.18, 0.12, 0.05), G(0xff3030, 0.4, 2.2), -1.18, 1.62, -0.7); add(g, box(0.18, 0.12, 0.05), G(0x30ff60, 0.4, 2.2), 1.18, 1.62, -0.7); // port / starboard lights
  add(g, box(0.16, 0.1, 0.1), G(0xfff2c0, 0.4, 2.4), 0, 0.85, -5.0);                                                                                           // stern light
  // radar / beacon mast: hinged at the back of the roof, folds forward onto it while sailing
  const mast = new THREE.Group(); mast.position.set(0, 1.78, -2.4); g.add(mast);
  add(mast, cyl(0.04, 0.05, 1.4, 6), M(STEEL), 0, 0.7, 0); add(mast, box(0.1, 0.1, 0.1), M(0x59636b), 0, 0.02, 0);
  const radar = new THREE.Group(); radar.position.y = 1.45; mast.add(radar); add(radar, box(0.7, 0.05, 0.13), M(0x59636b));
  const beacon = add(mast, cyl(0.07, 0.07, 0.12, 8), G(0xffb020, 0.4, 3), 0, 1.5, 0.12);
  // stern A-frame (a small lifting gantry), folds aft
  const aframe = new THREE.Group(); aframe.position.set(0, 0.55, -4.3); g.add(aframe);
  for (const s of [-1, 1]) add(aframe, box(0.1, 1.5, 0.1), M(ORG), s * 0.7, 0.75, 0);
  add(aframe, box(1.5, 0.1, 0.1), M(ORG), 0, 1.5, 0);
  // the drilling arm: turntable > boom > stick > upright drill rig
  const slew = new THREE.Group(); slew.position.set(0, 0.55, 1.0); g.add(slew);
  add(slew, cyl(0.55, 0.65, 0.4, 10), M(0x4a4e54), 0, 0.2, 0); add(slew, box(0.7, 0.5, 0.7), M(ORG), 0, 0.55, 0);
  const boom = new THREE.Group(); boom.position.set(0, 0.35, 0); slew.add(boom);
  add(boom, box(0.34, 0.34, 3.0), M(ORG), 0, 0, 1.5); add(boom, box(0.08, 0.08, 1.7), M(STEEL, { metal: 0.7 }), 0, -0.26, 1.0);                                // boom + hydraulic ram
  const stick = new THREE.Group(); stick.position.set(0, 0.28, 3.0); boom.add(stick);
  add(stick, box(0.26, 0.26, 2.6), M(0xe0a516), 0, 0, 1.3); add(stick, box(0.07, 0.07, 1.4), M(STEEL, { metal: 0.7 }), 0, 0.2, 0.8);
  const rig = new THREE.Group(); rig.position.set(0, 0, 2.6); stick.add(rig);
  const motor = add(rig, box(0.5, 0.55, 0.5), M(0x2c6fb5), 0, 0.1, 0); add(motor, cyl(0.1, 0.1, 0.3, 8), M(DARK), 0, 0.42, 0);                                   // the rotary motor on top
  const str = add(rig, cyl(0.07, 0.07, 1, 6), M(0xb3b9be, { metal: 0.6 }), 0, 0, 0); str.geometry.translate(0, -0.5, 0);                                         // the drill string (scaled to length)
  const head = new THREE.Group(); rig.add(head);
  const auger = new THREE.Group(); head.add(auger); add(auger, cyl(0.1, 0.1, 1.6, 6), M(0x6c7278), 0, -0.8, 0);
  for (let k = 0; k < 7; k++) add(auger, box(0.62 - k * 0.04, 0.05, 0.16), M(0xc9a227), 0, -0.2 - k * 0.2, 0, 0, k * 0.9);                                       // the spiral flight (a stack of turned blades)
  add(head, cyl(0.28, 0.02, 0.4, 6), M(0xd0d4d8, { metal: 0.8 }), 0, -1.6, 0);                                                                                 // the cutter head
  // the sediment hopper + sluice on the aft deck, fed by a hose from the slew
  add(g, box(1.0, 0.6, 1.2), M(0x6b5a40), -0.9, 0.85, -3.5); add(g, box(0.8, 0.06, 1.0), M(0x8a6a45), -0.9, 1.17, -3.5); add(g, box(0.5, 0.08, 1.4), M(STEEL), 0.7, 0.62, -3.5, 0.15);
  const hose = [[0.1, 0.7, 1.0], [0.0, 0.9, -0.4], [-0.5, 0.9, -2.2], [-0.9, 1.2, -3.1]], up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < hose.length - 1; i++) { const a = new THREE.Vector3(...hose[i]), d = new THREE.Vector3(...hose[i + 1]).sub(a), m = add(g, cyl(0.07, 0.07, d.length(), 6), M(0x1d2024)); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(up, d.normalize()); }
  const lines = [0, 1].map(() => [0, 1].map(() => { const m = add(g, box(0.04, 0.04, 1), M(0xcdbb90)); m.castShadow = false; m.visible = false; return m; }));
  g.userData = { slew, boom, stick, rig, string: str, motor, drillHead: head, auger, mast, radar, beacon, aframe, lines };
  return g;
}
