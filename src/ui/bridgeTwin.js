import * as THREE from 'three';
import { COMPONENTS, SENSORS, SEV_COLOR, deckY } from '../engine/gameplay/shms/model.js';
import { sensorModel } from '../engine/gameplay/shms/props.js';

/**
 * DIGITAL TWIN: an interactive 3D model of one bridge, built in bridge-local coordinates (x along the span, y up with the deck
 * surface at 0, z across). Every structural component is its own selectable, movable group, coloured by the assessment.
 *   - drag on empty space: orbit  · right / middle drag: pan  · wheel: zoom
 *   - drag ON a component: pull it out of the structure (it stays where you leave it)
 *   - EXPLODE slider, CUT (a section plane with the two halves pushed apart), X-RAY, ISOLATE, FOCUS, RESET
 * One WebGL renderer is created once and re-used (a second context per opening would leak).
 */
const MAT = { concrete: 0xa8a59b, steel: 0x6c7d8c, asphalt: 0x3b3d42, parapet: 0xb9b6ac, rust: 0x9a5a2c, crack: 0x1a1512, line: 0xf2f2f2 };
const TINT = [0.22, 0.42, 0.62, 0.8];                                   // how strongly the severity colour shows
const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return (n) => { const x = Math.sin(h * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); }; };

export const EXTRA = [{ id: 'A1', type: 'abutment', label: 'ABUTMENT A' }, { id: 'A2', type: 'abutment', label: 'ABUTMENT B' }];
/** where each part flies to when you explode the model (units of the bridge width) */
const EXPLODE = (L, W) => ({ D1: [-0.1 * L, 0.55 * W, 0], D2: [0, 0.7 * W, 0], D3: [0.1 * L, 0.55 * W, 0], G1: [0, -0.35 * W, -0.75 * W], G2: [0, -0.35 * W, 0.75 * W], P1: [-0.12 * L, -0.5 * W, 0], P2: [0.12 * L, -0.5 * W, 0], M1: [-0.06 * L, -0.15 * W, 0], M2: [0.06 * L, -0.15 * W, 0], A1: [-0.2 * L, -0.1 * W, 0], A2: [0.2 * L, -0.1 * W, 0] });

export class BridgeTwin {
  constructor() {
    this.canvas = document.createElement('canvas'); this.canvas.className = 'tw-canvas'; this.canvas.setAttribute('aria-label', 'Digital twin of the bridge');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true }); this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); this.renderer.localClippingEnabled = true; this.renderer.setClearColor(0x0a1219);
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog(0x0a1219, 90, 220);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 500);
    this.scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x2a2f36, 1.05)); const sun = new THREE.DirectionalLight(0xffffff, 1.9); sun.position.set(30, 50, 25); this.scene.add(sun); const fill = new THREE.DirectionalLight(0x88aacc, 0.7); fill.position.set(-30, 10, -30); this.scene.add(fill);
    this.world = new THREE.Group(); this.scene.add(this.world);
    this.opt = { explode: 0, cut: false, cutPos: 0, cutGap: 0, cutAxis: 'across', xray: false, isolate: null, sensors: true };
    this.sel = null; this.offsets = new Map(); this.onSelect = null; this.bridgeId = null; this.sev = {}; this.halves = [];
    this.o = { th: 0.7, ph: 1.0, r: 60, target: new THREE.Vector3(0, -1.5, 0) };
    this.ray = new THREE.Raycaster(); this.mouse = new THREE.Vector2(); this.running = false; this.t = 0;
    this._events();
  }

  // ---------------------------------------------------------------- lifecycle
  attach(container) {
    this.container = container; container.appendChild(this.canvas);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(container); this.resize();
    if (!this.running) { this.running = true; const loop = () => { if (!this.running) return; this.frame(); this.raf = requestAnimationFrame(loop); }; loop(); }
  }
  detach() { this.running = false; cancelAnimationFrame(this.raf); this.ro?.disconnect(); this.canvas.remove(); }
  resize() { const w = this.container.clientWidth || 600, h = this.container.clientHeight || 400; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  // ---------------------------------------------------------------- the model
  /** (re)build for a bridge: `b` = {id, length, width}, `installed` = [{id, mount:{x,y,z}}] in world coordinates with the bridge frame */
  setBridge(b, sensors) {
    if (this.bridgeId === b.id && this.L === b.length) { this.setSensors(sensors); return; }
    this.bridgeId = b.id; this.L = b.length; this.W = b.width; this.offsets.clear(); this.sel = null; this.opt = { ...this.opt, isolate: null, cut: false, explode: 0 };
    this.world.clear(); this.halves = [];
    for (let k = 0; k < 2; k++) { const g = this._build(k); this.halves.push(g); this.world.add(g.group); }
    this._environment(); this.setSensors(sensors); this.resetView(); this.apply();
  }
  _mat(color, extra = {}) { return new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.15, flatShading: true, side: THREE.DoubleSide, ...extra }); }
  _build(half) {
    const L = this.L, W = this.W, hw = W / 2, group = new THREE.Group(), comps = new Map(), ex = EXPLODE(L, W);
    const mk = (id, type, label, base, ox = 0, oy = 0, oz = 0) => { const g = new THREE.Group(); g.position.set(base[0], base[1], base[2]); g.userData = { id, type, label, base, explode: ex[id] ?? [0, 0, 0] }; comps.set(id, g); group.add(g); return g; };
    const box = (g, w, h, d, x, y, z, color, rot = null) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this._mat(color)); m.position.set(x, y, z); if (rot) m.rotation.set(...rot); m.userData.base = color; m.userData.part = true; g.add(m); return m; };
    const hsh = hash('twin' + this.bridgeId);
    // deck spans
    for (const c of COMPONENTS.filter((q) => q.type === 'deck')) {
      const x0 = c.t0 * L, x1 = c.t1 * L, len = x1 - x0 - 0.04, cx = (x0 + x1) / 2, g = mk(c.id, 'deck', c.label, [0, 0, 0]);
      box(g, len, 0.54, W, cx, -0.3, 0, MAT.concrete); box(g, len, 0.06, W - 1.4, cx, -0.0, 0, MAT.asphalt);
      for (const s of [-1, 1]) { box(g, len, 0.12, 0.7, cx, 0.03, s * (hw - 0.35), 0x9b988e); box(g, len, 0.95, 0.4, cx, 0.45, s * (hw - 0.2), MAT.parapet); box(g, len, 0.08, 0.5, cx, 0.97, s * (hw - 0.2), 0x8e8b82); }
      for (let t = x0 + 2; t < x1 - 1.5; t += 5) box(g, 2.4, 0.02, 0.2, t, 0.045, 0, MAT.line);
    }
    // edge girders (steel I-sections)
    for (const c of COMPONENTS.filter((q) => q.type === 'girder')) {
      const g = mk(c.id, 'girder', c.label, [0, 0, 0]), z = c.side * (hw + 0.05), len = L - 10;
      box(g, len, 0.5, 0.06, 0, -0.78, z, MAT.steel); box(g, len, 0.05, 0.3, 0, -0.55, z, MAT.steel); box(g, len, 0.05, 0.3, 0, -1.03, z, MAT.steel);
      for (let t = -len / 2 + 3; t < len / 2; t += 6) box(g, 0.08, 0.5, 0.34, t, -0.78, z, 0x56646f);
    }
    // piers (two columns each, a cap beam, cross-bracing, a footing) pivot at their base so they can lean
    for (const c of COMPONENTS.filter((q) => q.type === 'pier')) {
      const px = c.t * L, g = mk(c.id, 'pier', c.label, [px, -6.5, 0]), colH = 6.5 - 0.62;
      for (const s of [-1, 1]) { box(g, 0.9, colH, 0.9, 0, colH / 2, s * (hw - 1.2), MAT.concrete); box(g, 2.0, 0.6, 2.0, 0, 0.3, s * (hw - 1.2), 0x8d8a82); }
      box(g, 1.3, 0.2, W - 0.6, 0, 6.5 - 0.72, 0, MAT.concrete); box(g, 0.5, 0.4, W - 2.4 - 0.9, 0, 3.0, 0, 0x98958b);
    }
    // bearings
    for (const c of COMPONENTS.filter((q) => q.type === 'steel')) { const g = mk(c.id, 'steel', c.label, [c.t * L, -0.82, 0]); for (const s of [-1, 1]) { box(g, 1.2, 0.2, 1.2, 0, 0, s * (hw - 1.2), MAT.steel); box(g, 0.5, 0.12, 0.5, 0, -0.14, s * (hw - 1.2), 0x4a5762); } }
    // abutments
    for (const [i, c] of EXTRA.entries()) { const g = mk(c.id, 'abutment', c.label, [0, 0, 0]), s = i ? 1 : -1; box(g, 2.6, 4.4, W, s * (L / 2 + 1.3), -2.4, 0, 0x94918a); box(g, 6, 0.3, W, s * (L / 2 + 4.5), -0.18, 0, 0x7d7a74); }
    // sensors live inside the group of the component they are bolted to
    group.userData.comps = comps; group.userData.half = half;
    const sg = new THREE.Group(); sg.name = 'sensors'; group.add(sg); group.userData.sensorRoot = sg;
    void hsh; return { group, comps };
  }
  _environment() {
    if (this.env) this.scene.remove(this.env);
    const L = this.L, W = this.W, env = new THREE.Group();
    const water = new THREE.Mesh(new THREE.PlaneGeometry(L * 3, W * 5), new THREE.MeshStandardMaterial({ color: 0x1d5f86, transparent: true, opacity: 0.55, roughness: 0.2, metalness: 0.2 })); water.rotation.x = -Math.PI / 2; water.position.y = -2.3; env.add(water);
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(L * 3, W * 5), new THREE.MeshStandardMaterial({ color: 0x3a342c, roughness: 1 })); bed.rotation.x = -Math.PI / 2; bed.position.y = -6.5; env.add(bed);
    const grid = new THREE.GridHelper(L * 2.2, Math.round(L * 2.2 / 4), 0x2a4a5e, 0x16232d); grid.position.y = -6.49; env.add(grid);
    this.env = env; this.scene.add(env);
  }
  /** instruments: bolted to the component group they belong to, drawn at 2.6x so they can be seen */
  setSensors(list) {
    const att = { anemometer: 'D2', temperature: 'D2', humidity: 'D1', strain: 'G1', tilt: 'P2', corrosion: 'M1' };
    for (const h of this.halves) {
      for (const g of h.comps.values()) for (const c of [...g.children]) if (c.userData.isSensor) g.remove(c);
      for (const s of list ?? []) {
        const g = h.comps.get(att[s.id]); if (!g) continue; const m = sensorModel(s.id); m.userData.isSensor = true; m.scale.setScalar(2.6);
        const bs = g.userData.base, p = new THREE.Vector3(s.x - bs[0], s.y - bs[1], s.z - bs[2]); m.position.copy(p); m.rotation.y = s.z >= 0 ? 0 : Math.PI; m.traverse((o) => { o.userData.comp = g.userData.id; }); g.add(m);
      }
    }
    this.sensorList = list; this.apply();
  }

  // ---------------------------------------------------------------- state -> visuals
  /** severities from the assessment: { P1: 0..3, ... }; null = not assessed yet (neutral colours) */
  setAssessment(sev) { this.sev = sev ?? {}; this.assessed = !!sev; this.apply(); }
  set(opt) { Object.assign(this.opt, opt); this.apply(); }
  select(id) { this.sel = id; this.onSelect?.(id); this.apply(); }
  apply() {
    const o = this.opt, planeA = new THREE.Plane(), planeB = new THREE.Plane(), ax = o.cutAxis === 'across' ? 'x' : 'z', half = (ax === 'x' ? this.L : this.W) * o.cutPos, gap = o.cutGap * (ax === 'x' ? this.L : this.W) * 0.4;
    if (o.cut) { const n = ax === 'x' ? [1, 0, 0] : [0, 0, 1]; planeA.set(new THREE.Vector3(-n[0], 0, -n[2]), half); planeB.set(new THREE.Vector3(n[0], 0, n[2]), -(half + gap)); }
    this.halves.forEach((h, k) => {
      h.group.visible = k === 0 || o.cut;
      h.group.position.set(k && ax === 'x' ? gap : 0, 0, k && ax === 'z' ? gap : 0);
      for (const [id, g] of h.comps) {
        const d = g.userData.explode, off = this.offsets.get(id) ?? [0, 0, 0], b = g.userData.base;
        g.position.set(b[0] + d[0] * o.explode + off[0], b[1] + d[1] * o.explode + off[1], b[2] + d[2] * o.explode + off[2]);
        const sev = this.sev[id] ?? -1, vis = !o.isolate || o.isolate === id;
        g.visible = vis; g.userData.sev = sev;
        g.rotation.set(0, 0, g.userData.type === 'pier' && sev >= 1 ? sev * 0.014 * (id === 'P2' ? 1 : 0.6) : 0); // a distressed pier leans
        this._decals(g, sev);
        g.traverse((m) => {
          if (!m.isMesh || !m.userData.part) return;
          const tint = sev >= 0 ? TINT[sev] : 0, c = new THREE.Color(m.userData.base).lerp(new THREE.Color(SEV_COLOR[Math.max(0, sev)]), tint);
          m.material.color.copy(c); m.material.transparent = o.xray || !vis; m.material.opacity = o.xray ? 0.32 : 1; m.material.depthWrite = !o.xray;
          m.material.clippingPlanes = o.cut ? [k ? planeB : planeA] : null; m.material.emissive.setHex(0); m.material.emissiveIntensity = 0;
          m.userData.sevColor = sev >= 2 ? SEV_COLOR[sev] : null;
          if (id === this.sel) { m.material.emissive.setHex(0x2a7fa8); m.material.emissiveIntensity = 0.6; }
        });
        for (const c of g.children) if (c.userData.isSensor) c.visible = o.sensors;
        this._outline(g, id === this.sel);
      }
    });
  }
  /** crack lines, spalling, potholes and rust: the problem areas drawn on the model */
  _decals(g, sev) {
    const key = `${sev}`; if (g.userData.decalKey === key) return; g.userData.decalKey = key;
    for (const c of [...g.children]) if (c.userData.decal) g.remove(c);
    if (sev < 1) return;
    const h = hash(g.userData.id + this.bridgeId), mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1 }), L = this.L, W = this.W, hw = W / 2, t = g.userData.type, add = (w, hh, d, x, y, z, c, r = null) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), mat(c)); m.position.set(x, y, z); if (r) m.rotation.set(...r); m.userData.decal = true; g.add(m); };
    const n = sev * 2;
    if (t === 'pier') for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1, y = 1.2 + h(i) * 4; add(0.05, 0.9 + h(i + 9) * 0.8, 0.05, (h(i + 3) - 0.5) * 0.5, y, s * (hw - 1.2) + (s > 0 ? 0.47 : -0.47), MAT.crack, [0, 0, (h(i + 5) - 0.5) * 0.9]); if (sev >= 3 && i < 2) add(0.04, 0.5, 0.5, 0.47, y + 1, s * (hw - 1.2), 0x5b3a22); }
    if (t === 'deck') { const c = COMPONENTS.find((q) => q.id === g.userData.id), cx = ((c.t0 + c.t1) / 2) * L, len = (c.t1 - c.t0) * L; for (let i = 0; i < n + 1; i++) { const x = cx + (h(i) - 0.5) * len * 0.8, z = (h(i + 4) - 0.5) * (W - 3); add(0.8 + h(i + 2) * 1.2, 0.03, 0.6 + h(i + 6), x, 0.05, z, 0x1c1c1c); if (sev >= 2) add(len * 0.3, 0.012, 0.05, x, 0.052, z + 0.9, MAT.crack, [0, (h(i + 8) - 0.5) * 0.5, 0]); } }
    if (t === 'girder') for (let i = 0; i < n; i++) { const x = (h(i) - 0.5) * (L - 14), z = (g.userData.id === 'G1' ? -1 : 1) * (hw + 0.05); add(0.04, 0.35, 0.34, x, -0.78, z + (g.userData.id === 'G1' ? -0.01 : 0.01), MAT.crack); add(0.5 + h(i + 3) * 0.6, 0.4, 0.04, x + 0.4, -0.78, z + (g.userData.id === 'G1' ? -0.17 : 0.17), MAT.rust); }
    if (t === 'steel') for (let i = 0; i < n + 1; i++) for (const s of [-1, 1]) add(0.3 + h(i) * 0.5, 0.05, 0.3 + h(i + 2) * 0.5, (h(i + 4) - 0.5) * 0.6, 0.11, s * (hw - 1.2) + (h(i + 6) - 0.5) * 0.4, MAT.rust);
  }
  _outline(g, on) {
    let o = g.userData.outline;
    if (!o) { o = new THREE.Group(); g.userData.outline = o; g.add(o); g.traverse((m) => { if (m.isMesh && m.userData.part) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0xffffff })); e.position.copy(m.position); e.rotation.copy(m.rotation); o.add(e); } }); }
    o.visible = on;
  }
  focus(id) {
    const g = this.halves[0]?.comps.get(id); if (!g) return;
    const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()).length();
    this.o.target.copy(c); this.o.r = Math.max(8, sz * 1.8);
  }
  resetView() { this.o.th = 0.75; this.o.ph = 1.05; this.o.r = this.L * 1.15; this.o.target.set(0, -1.8, 0); this.offsets.clear(); this.opt = { ...this.opt, explode: 0, cut: false, cutGap: 0, isolate: null, xray: false }; this.apply(); }

  // ---------------------------------------------------------------- mouse: orbit, pan, zoom, pull components apart
  _events() {
    const c = this.canvas; let drag = null;
    const pick = (e) => {
      const r = c.getBoundingClientRect(); this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); this.ray.setFromCamera(this.mouse, this.camera);
      const meshes = []; this.world.traverse((m) => { if (m.isMesh && m.visible && !m.userData.decal) { let p = m, ok = true; while (p) { if (p.visible === false) ok = false; p = p.parent; } if (ok) meshes.push(m); } });
      const hit = this.ray.intersectObjects(meshes, false).find((h) => { let p = h.object; while (p && !p.userData.id) p = p.parent; return !!p; });
      if (!hit) return null; let p = hit.object; while (p && !p.userData.id) p = p.parent; return { id: p.userData.id, point: hit.point, group: p };
    };
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId); const h = e.button === 0 ? pick(e) : null;
      if (h) { this.select(h.id); const g = this.halves[0].comps.get(h.id), n = this.camera.getWorldDirection(new THREE.Vector3()), plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, h.point); const start = new THREE.Vector3(); this.ray.ray.intersectPlane(plane, start); drag = { kind: 'part', id: h.id, plane, start, off: [...(this.offsets.get(h.id) ?? [0, 0, 0])], moved: false, g }; }
      else drag = { kind: e.button === 0 ? 'orbit' : 'pan', x: e.clientX, y: e.clientY, th: this.o.th, ph: this.o.ph, tgt: this.o.target.clone(), moved: false };
    });
    c.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (drag.kind === 'part') {
        const r = c.getBoundingClientRect(); this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); this.ray.setFromCamera(this.mouse, this.camera);
        const p = new THREE.Vector3(); if (this.ray.ray.intersectPlane(drag.plane, p)) { const d = p.sub(drag.start); this.offsets.set(drag.id, [drag.off[0] + d.x, drag.off[1] + d.y, drag.off[2] + d.z]); drag.moved = true; this.apply(); }
      } else {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved = drag.moved || Math.abs(dx) + Math.abs(dy) > 3;
        if (drag.kind === 'orbit') { this.o.th = drag.th - dx * 0.007; this.o.ph = Math.min(Math.PI - 0.05, Math.max(0.08, drag.ph - dy * 0.007)); }
        else { const k = this.o.r * 0.0016, right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1); this.o.target.copy(drag.tgt).addScaledVector(right, -dx * k).addScaledVector(up, dy * k); }
      }
    });
    const up = (e) => { if (drag && drag.kind !== 'part' && !drag.moved && e.button === 0) this.select(null); drag = null; };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', () => { drag = null; });
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.o.r = Math.min(240, Math.max(4, this.o.r * (e.deltaY > 0 ? 1.12 : 1 / 1.12))); }, { passive: false });
    c.addEventListener('dblclick', (e) => { const h = pick(e); this.set({ isolate: h && this.opt.isolate !== h.id ? h.id : null }); if (h) this.focus(h.id); });
  }
  frame() {
    this.t += 0.016; const o = this.o;
    this.camera.position.set(o.target.x + o.r * Math.sin(o.ph) * Math.sin(o.th), o.target.y + o.r * Math.cos(o.ph), o.target.z + o.r * Math.sin(o.ph) * Math.cos(o.th)); this.camera.lookAt(o.target);
    const pulse = 0.35 + 0.35 * Math.sin(this.t * 5);
    for (const h of this.halves) for (const g of h.comps.values()) if (g.userData.sev >= 2) g.traverse((m) => { if (m.isMesh && m.userData.part && m.userData.sevColor && g.userData.id !== this.sel) { m.material.emissive.set(m.userData.sevColor); m.material.emissiveIntensity = pulse * (g.userData.sev === 3 ? 1.2 : 0.8); } });
    this.renderer.render(this.scene, this.camera);
  }
}

let twin = null;
export const getTwin = () => (twin ??= new BridgeTwin());
export { SENSORS, deckY };
