import * as THREE from 'three';
import { SENSOR_BY_ID } from './model.js';

/** Low-poly props for the SHMS: six compact monitoring instruments, their brackets, the report paper and the sensor case. */
const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.25, flatShading: true, ...extra });
const M = { steel: std(0x8793a0), dark: std(0x1f262d), white: std(0xe9edf0), yellow: std(0xf2b705), led: new THREE.MeshBasicMaterial({ color: 0x58e07a }) };
const mats = {}; const colorMat = (hex) => (mats[hex] ??= std(hex));
const part = (g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m; };
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (rt, rb, h, s = 8) => new THREE.CylinderGeometry(rt, rb, h, s);

const labelTex = {};
/** a small identification plate: "STR-01" on the instrument colour */
function plate(sensorId) {
  const s = SENSOR_BY_ID[sensorId];
  if (!labelTex[sensorId]) {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas'); c.width = 128; c.height = 40; const g = c.getContext('2d');
    g.fillStyle = '#0f1419'; g.fillRect(0, 0, 128, 40); g.fillStyle = s.color; g.fillRect(0, 0, 128, 6);
    g.fillStyle = '#ffffff'; g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.fillText(`${s.code}-01`, 64, 31);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; labelTex[sensorId] = t;
  }
  const p = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.075), new THREE.MeshBasicMaterial({ map: labelTex[sensorId] }));
  return p;
}

/** each instrument is a different SHAPE and colour, roughly 25-35 cm, with its identification plate on the +Z face */
export function sensorModel(id) {
  const g = new THREE.Group(), c = colorMat(SENSOR_BY_ID[id].hex);
  switch (id) {
    case 'anemometer': // sonic anemometer: a head with three transducer arms and a crossbar
      part(g, cyl(0.07, 0.09, 0.18), c, 0, 0.09); part(g, box(0.34, 0.03, 0.03), M.steel, 0, 0.3, 0); part(g, box(0.03, 0.03, 0.34), M.steel, 0, 0.3, 0);
      for (const [x, z] of [[0.17, 0], [-0.17, 0], [0, 0.17]]) part(g, cyl(0.025, 0.025, 0.16, 6), M.dark, x, 0.37, z); part(g, cyl(0.02, 0.02, 0.1, 6), M.dark, 0, 0.4, -0.17);
      break;
    case 'temperature': // radiation shield: stacked louvre discs
      for (let k = 0; k < 5; k++) part(g, cyl(0.13 - k * 0.006, 0.15 - k * 0.006, 0.035, 10), k % 2 ? M.white : colorMat(0xf5e6d6), 0, 0.04 + k * 0.06); part(g, cyl(0.03, 0.03, 0.12, 6), M.dark, 0, 0.38); part(g, cyl(0.14, 0.14, 0.03, 10), c, 0, 0.35);
      break;
    case 'humidity': // vented box with a grille cap
      part(g, box(0.26, 0.2, 0.16), c, 0, 0.1); part(g, cyl(0.07, 0.07, 0.12, 8), M.dark, 0, 0.26); for (let k = 0; k < 4; k++) part(g, box(0.2, 0.012, 0.012), M.dark, 0, 0.03 + k * 0.045, 0.085);
      break;
    case 'strain': // yellow clamp-on gauge with two flanges
      part(g, box(0.34, 0.12, 0.12), c, 0, 0.06); part(g, box(0.05, 0.2, 0.2), M.steel, -0.16, 0.06); part(g, box(0.05, 0.2, 0.2), M.steel, 0.16, 0.06); part(g, cyl(0.02, 0.02, 0.2, 6), M.dark, 0, 0.14, 0, 0, 0, Math.PI / 2);
      break;
    case 'tilt': // box with a level vial and levelling feet
      part(g, box(0.28, 0.16, 0.2), c, 0, 0.1); part(g, cyl(0.025, 0.025, 0.22, 8), colorMat(0xdfe9ef), 0, 0.2, 0, 0, 0, Math.PI / 2); for (const x of [-0.11, 0.11]) part(g, cyl(0.025, 0.025, 0.05, 6), M.steel, x, 0.01);
      break;
    case 'corrosion': // probe stick on a coloured box
      part(g, box(0.24, 0.18, 0.14), c, 0, 0.09); part(g, cyl(0.012, 0.012, 0.3, 5), M.steel, 0.07, 0.3); part(g, cyl(0.035, 0.035, 0.04, 6), M.dark, 0.07, 0.46); part(g, box(0.05, 0.05, 0.05), M.dark, -0.07, 0.2);
      break;
    default: part(g, box(0.25, 0.2, 0.15), c, 0, 0.1);
  }
  const p = plate(id); if (p) { p.position.set(0, id === 'anemometer' ? 0.09 : 0.1, id === 'humidity' || id === 'tilt' || id === 'strain' ? 0.105 : id === 'corrosion' ? 0.075 : 0.092); if (id === 'temperature') p.position.set(0, 0.21, 0.152); g.add(p); }
  const led = part(g, new THREE.SphereGeometry(0.018, 6, 4), M.led, 0.1, 0.18, 0.06); led.castShadow = false; g.userData.led = led;
  return g;
}

/** the post / mast / clamp the instrument is bolted to, from `fromY` up to the instrument at `toY` (local coordinates: y up) */
export function bracketModel(kind, fromY, toY) {
  const g = new THREE.Group(), h = Math.max(0.1, toY - fromY);
  if (kind === 'mast' || kind === 'post') { part(g, cyl(0.045, 0.055, h, 6), M.steel, 0, h / 2); part(g, box(0.2, 0.03, 0.2), M.steel, 0, 0.01); if (kind === 'mast') for (const k of [-1, 1]) part(g, cyl(0.012, 0.012, 1.1, 4), M.steel, k * 0.3, 0.45, 0, 0, 0, k * 0.5); }
  else part(g, box(0.4, 0.06, 0.26), M.steel, 0, -0.03);       // a clamp plate under the instrument (girder / pier / bearing)
  return g;
}

/** a sheet of A4: a title bar, text lines and a threat-level stamp */
export function paperModel(level = null, color = '#4fd36b') {
  const g = new THREE.Group();
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.42, 0.008), std(0xf6f3e8, { metalness: 0 })); g.add(sheet);
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas'); c.width = 96; c.height = 134; const x = c.getContext('2d');
    x.fillStyle = '#f6f3e8'; x.fillRect(0, 0, 96, 134); x.fillStyle = '#1b2a3a'; x.fillRect(6, 6, 84, 14); x.fillStyle = '#9aa4ad'; for (let k = 0; k < 9; k++) x.fillRect(8, 28 + k * 8, k % 3 === 2 ? 50 : 80, 3);
    x.fillStyle = color; x.fillRect(8, 108, 48, 16); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.42), new THREE.MeshBasicMaterial({ map: t })); face.position.z = 0.0045; g.add(face);
  }
  return g;
}

/** the yellow DCU sensor case beside the bridge: body, lid (hinged at the back) and a label */
export function caseModel() {
  const g = new THREE.Group(), body = part(g, box(0.9, 0.34, 0.55), M.yellow, 0, 0.17), lid = new THREE.Group(); lid.position.set(0, 0.34, -0.27); g.add(lid);
  part(lid, box(0.9, 0.08, 0.55), M.yellow, 0, 0.04, 0.27); part(g, box(0.92, 0.04, 0.04), M.dark, 0, 0.22, 0.28); for (const x of [-0.3, 0.3]) part(g, box(0.06, 0.1, 0.04), M.steel, x, 0.34, 0.28);
  for (let k = 0; k < 6; k++) { const s = sensorModel(['anemometer', 'temperature', 'humidity', 'strain', 'tilt', 'corrosion'][k]); s.scale.setScalar(0.7); s.position.set(-0.33 + k * 0.132, 0.3, 0.02); s.visible = false; s.name = `kit${k}`; g.add(s); }
  g.userData.lid = lid; g.userData.body = body;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#111'; x.fillRect(0, 0, 256, 64); x.fillStyle = '#f2b705'; x.font = 'bold 34px sans-serif'; x.textAlign = 'center'; x.fillText('DCU SENSOR KIT', 128, 44);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const l = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.15), new THREE.MeshBasicMaterial({ map: t })); l.position.set(0, 0.2, 0.2775 + 0.04); g.add(l);
  }
  return g;
}

/** flat translucent block used to colour a structural component in the world (green / yellow / orange / red) */
export const overlayBox = (color) => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false }));
