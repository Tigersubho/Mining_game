import * as THREE from 'three';
import { MAP2, SEA, FALL2, seaDist, riverStations } from './map2Terrain.js';
import { LOOK2, riverLook } from './map2Look.js';

/**
 * The water of the Highlands (Map 2): the river KOPILI as a flowing ribbon that follows the water surface from the north-east mountains to the sea, white-water rapids
 * in the canyon, the WATERFALL (a curved sheet hugging the real 22 m step in the river bed, foam at its foot, drifting mist) and the plunge pool.
 * The shapes come from the same pure functions as the terrain (map2Terrain.js riverStations / FALL2), so the water always sits exactly in the carved bed.
 * Added from map2Features.js `addMap2Features`; everything animates through ctx.updaters (only while Map 2 is the visible map).
 */
const WX = MAP2.cx, WZ = MAP2.cz;
const hasDom = typeof document !== 'undefined';
const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

/** a small canvas texture (null where there is no DOM: the tests) */
function canvasTex(w, h, draw, { wrapS = THREE.ClampToEdgeWrapping } = {}) {
  if (!hasDom) return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = wrapS; t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const rnd = (() => { let s = 90210; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
/** vertical streaks that tile top to bottom: n streaks, each a soft line drawn twice (wrapped) so the texture repeats seamlessly */
function streaks(g, w, h, n, lenMin, lenMax, wMin, wMax, colour, alpha) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, len = lenMin + rnd() * (lenMax - lenMin), sw = wMin + rnd() * (wMax - wMin), a = alpha * (0.4 + 0.6 * rnd());
    for (const oy of [0, -h, h]) {
      const gr = g.createLinearGradient(0, y + oy, 0, y + oy + len); gr.addColorStop(0, `rgba(${colour},0)`); gr.addColorStop(0.5, `rgba(${colour},${a})`); gr.addColorStop(1, `rgba(${colour},0)`);
      g.fillStyle = gr; g.fillRect(x - sw / 2, y + oy, sw, len);
    }
  }
}
const edgeFade = (g, w, h, f) => { g.globalCompositeOperation = 'destination-in'; const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(f, 'rgba(0,0,0,1)'); gr.addColorStop(1 - f, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; };

const flowTexture = () => canvasTex(128, 256, (g, w, h) => {
  g.fillStyle = 'rgba(196,226,230,1)'; g.fillRect(0, 0, w, h);
  streaks(g, w, h, 60, 40, 130, 2, 7, '255,255,255', 0.5); streaks(g, w, h, 40, 30, 110, 3, 9, '70,130,150', 0.35);
  edgeFade(g, w, h, 0.16);
});
const rippleTexture = () => canvasTex(128, 128, (g, w, h) => {
  g.clearRect(0, 0, w, h); streaks(g, w, h, 90, 10, 40, 1.5, 4, '255,255,255', 0.55); edgeFade(g, w, h, 0.2);
});
const rapidsTexture = () => canvasTex(128, 256, (g, w, h) => {
  g.clearRect(0, 0, w, h); streaks(g, w, h, 110, 14, 70, 3, 11, '255,255,255', 0.8);
  for (let i = 0; i < 40; i++) { const x = rnd() * w, y = rnd() * h, r = 4 + rnd() * 9; for (const oy of [0, -h, h]) { const gr = g.createRadialGradient(x, y + oy, 0, x, y + oy, r); gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - r, y + oy - r, r * 2, r * 2); } }
  edgeFade(g, w, h, 0.1);
});
const fallTexture = () => canvasTex(128, 256, (g, w, h) => {
  g.fillStyle = 'rgba(170,215,228,0.85)'; g.fillRect(0, 0, w, h);
  streaks(g, w, h, 90, 80, 230, 2, 8, '255,255,255', 0.85); streaks(g, w, h, 40, 60, 200, 3, 9, '110,170,195', 0.5); edgeFade(g, w, h, 0.07);
});
const foamTexture = () => canvasTex(256, 256, (g, w, h) => {
  g.clearRect(0, 0, w, h); for (let i = 0; i < 420; i++) { const x = rnd() * w, y = rnd() * h, r = 3 + rnd() * 12, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(255,255,255,${0.35 + 0.5 * rnd()})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
}, { wrapS: THREE.RepeatWrapping });
const mistTexture = () => canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });

/** the river stations from the head to the sea: the ones in the sea are dropped, the waterfall's 6 m step is cut out (the falling sheet fills it) -> { upper, lower } station lists */
export function riverRows() {
  const all = riverStations().filter((p) => seaDist(p.x, p.z) < -3), sf = FALL2.s, at = (s) => { let i = 0; while (i < all.length - 2 && all[i + 1].s < s) i++; const a = all[i], b = all[i + 1], t = (s - a.s) / (b.s - a.s); return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, hw: a.hw + (b.hw - a.hw) * t, cw: a.cw + (b.cw - a.cw) * t, s }; };
  const lip = { ...at(sf - 3), hw: FALL2.width / 2 + 0.3, y: FALL2.top }, foot = { ...at(sf + 3), y: FALL2.bottom };
  return { upper: [...all.filter((p) => p.s < sf - 3), lip], lower: [foot, ...all.filter((p) => p.s > sf + 3)], lip, foot };
}

/** a flat strip of quads along a list of stations: half width hw(p) + pad, uv u across (0..1), v along (metres / tile) */
function ribbon(rows, { pad = 2.5, tile = 22, lift = 0, widen = 1, filter = null } = {}) {
  const pos = [], uv = [], idx = [];
  const list = filter ? rows.filter(filter) : rows;
  for (let i = 0; i < list.length; i++) {
    const p = list[i], a = list[Math.max(0, i - 1)], b = list[Math.min(list.length - 1, i + 1)], tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1, nx = -tz / l, nz = tx / l, w = p.hw * widen + pad;
    pos.push(WX + p.x + nx * w, p.y + lift, WZ + p.z + nz * w, WX + p.x - nx * w, p.y + lift, WZ + p.z - nz * w); uv.push(0, p.s / tile, 1, p.s / tile);
    if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k, k - 1, k + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const nor = new Float32Array(pos.length); for (let i = 1; i < nor.length; i += 3) nor[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.computeBoundingSphere(); return g;
}

/** the waterfall sheet: a curved strip hugging the rock face from the lip (FALL2.top) to the pool (FALL2.bottom), pushed a little out from the stone */
function fallSheet(rows) {
  const { lip, foot } = rows, N = 16, C = 7, nx = -FALL2.uz, nz = FALL2.ux, W = lip.hw + 1.1, pos = [], uv = [], idx = [];
  for (let r = 0; r <= N; r++) {
    const u = r / N, out = 0.45 + 1.7 * u, y = FALL2.top - FALL2.drop * smooth(u) + 0.06, cx = lip.x + (foot.x - lip.x) * u, cz = lip.z + (foot.z - lip.z) * u;   // (the step in the river bed is smoothstep(u) over 6 m: the sheet follows it)
    for (let c = 0; c <= C; c++) {
      const q = (c / C) * 2 - 1, o = out + (0.7 * Math.sin(Math.PI * u) + 0.5 * u) * (1 - q * q);
      pos.push(WX + cx + nx * q * W + FALL2.ux * o, y, WZ + cz + nz * q * W + FALL2.uz * o); uv.push(c / C, (1 - u) * (FALL2.drop / 7));
    }
    if (r) for (let c = 0; c < C; c++) { const a = (r - 1) * (C + 1) + c, b = a + 1, d = r * (C + 1) + c, e = d + 1; idx.push(a, d, b, b, d, e); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

export function addMap2Water(ctx) {
  const rows = riverRows(), root = new THREE.Group(); root.name = 'KOPILI river and waterfall'; ctx.scene.add(root);
  const flow = flowTexture(), ripple = rippleTexture(), rapids = rapidsTexture(), fall = fallTexture(), foam = foamTexture(), mist = mistTexture();
  const mk = (o) => new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...o });
  const riverMat = mk({ color: 0x4aa6b4, roughness: 0.12, metalness: 0, opacity: 0.88, map: flow, emissive: 0x0b3640, emissiveIntensity: 0.25 });
  const rippleMat = mk({ color: 0xffffff, roughness: 0.4, opacity: 0.42, map: ripple, emissive: 0x4a6a70, emissiveIntensity: 0.3 });
  const rapidsMat = mk({ color: 0xffffff, roughness: 0.6, opacity: 0.82, map: rapids, emissive: 0x8a9aa0, emissiveIntensity: 0.35 });
  const fallMat = mk({ color: 0xe8f6fa, roughness: 0.3, opacity: 0.86, map: fall, side: THREE.DoubleSide, emissive: 0x9fbfc9, emissiveIntensity: 0.4 });
  const foamMat = mk({ color: 0xffffff, roughness: 1, opacity: 0.85, map: foam, emissive: 0xaab6ba, emissiveIntensity: 0.4 });
  const add = (g, m, order = 3) => { const mesh = new THREE.Mesh(g, m); mesh.renderOrder = order; mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = true; root.add(mesh); return mesh; };
  for (const part of [rows.upper, rows.lower]) { add(ribbon(part), riverMat, 3); add(ribbon(part, { pad: 1, tile: 9, lift: 0.04 }), rippleMat, 4); }
  const canyon = (p) => p.cw > 0.15 || Math.abs(p.s - FALL2.s) < 60;                                    // white water through the canyon and below the fall
  for (const part of [rows.upper, rows.lower]) { const g = ribbon(part, { pad: -1.2, tile: 14, lift: 0.07, filter: canyon }); if (g.getIndex().count > 0) add(g, rapidsMat, 5); }
  add(fallSheet(rows), fallMat, 6);
  // foam on the plunge pool and below the fall
  const fx = WX + rows.foot.x + FALL2.ux * 5, fz = WZ + rows.foot.z + FALL2.uz * 5;
  const ringG = new THREE.RingGeometry(2.5, 17, 40, 3); ringG.rotateX(-Math.PI / 2); const foamRing = add(ringG, foamMat, 6); foamRing.position.set(fx, FALL2.bottom + 0.1, fz);
  const ringUv = ringG.attributes.uv; for (let i = 0; i < ringUv.count; i++) ringUv.setXY(i, ringUv.getX(i) * 2, ringUv.getY(i) * 2);
  // mist: a few big soft sprites rising from the foot of the fall and drifting down the gorge
  const sprites = [];
  for (let i = 0; i < 26; i++) {
    const m = new THREE.SpriteMaterial({ map: mist, color: 0xdbe9ee, transparent: true, opacity: 0, depthWrite: false, fog: true }), sp = new THREE.Sprite(m); sp.renderOrder = 7; root.add(sp);
    sprites.push({ sp, t: rnd() * 6, life: 4 + rnd() * 3, ox: (rnd() - 0.5) * 18, oz: (rnd() - 0.5) * 12, size: 12 + rnd() * 16, drift: 0.8 + rnd() * 1.4 });
  }
  // the look: every surface remembers its day colours; each frame they are tinted (dusk warm / night dim), get the reflected sky in the emissive, and the mist glows at evening
  const lookMats = [riverMat, rippleMat, rapidsMat, fallMat, foamMat].map((m) => ({ m, c: m.color.clone(), e: m.emissive.clone() })), RL = riverLook(LOOK2);
  let lastKey = -1;
  const upd = (dt, time) => {
    if (!ctx.scene.visible) return;
    const key = LOOK2.night * 7 + LOOK2.dusk * 13 + LOOK2.sky.r + LOOK2.sky.g * 3 + LOOK2.sky.b * 5;
    if (Math.abs(key - lastKey) > 1e-4) {                                                            // (only when the look changed: no per-frame work in a steady look)
      lastKey = key; riverLook(LOOK2, RL);
      for (const o of lookMats) { o.m.color.copy(o.c).multiply(RL.tint); o.m.emissive.copy(o.e).multiplyScalar(RL.emiK).add(RL.skyEmi); }
      for (const s of sprites) s.sp.material.color.copy(RL.mist);
    }
    if (flow) flow.offset.y -= dt * 0.1;                                                               // downstream = +v: the pattern slides that way
    if (ripple) { ripple.offset.y -= dt * 0.35; ripple.offset.x = Math.sin(time * 0.4) * 0.03; }
    if (rapids) rapids.offset.y -= dt * 0.55;
    if (fall) fall.offset.y += dt * 1.15;                                                              // falling: the pattern slides toward the pool
    if (foam) { foam.offset.x += dt * 0.02; foam.offset.y -= dt * 0.03; }
    foamRing.scale.setScalar(1 + Math.sin(time * 1.7) * 0.05);
    for (const s of sprites) {
      s.t += dt; if (s.t > s.life) { s.t = 0; s.ox = (Math.random() - 0.5) * 18; s.oz = (Math.random() - 0.5) * 12; }
      const k = s.t / s.life, a = Math.sin(Math.PI * k);
      s.sp.position.set(fx + s.ox + FALL2.ux * s.drift * s.t * 2, FALL2.bottom + 1 + k * 15, fz + s.oz + FALL2.uz * s.drift * s.t * 2); s.sp.scale.setScalar(s.size * (0.7 + 0.8 * k)); s.sp.material.opacity = 0.26 * a * RL.mistA;
    }
  };
  ctx.updaters.push(upd);
  return { root, rows, sea: SEA.y };
}
