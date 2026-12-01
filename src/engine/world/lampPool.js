import * as THREE from 'three';

/**
 * The shared lamp system (street lights, shop signs, porch lights, airbase / village lamps ...).
 *
 *   (`onAt: -1` = lit day and night, e.g. the tunnel's ceiling lamps)
 *   (`cave: true` = a lamp for the mines: lit (day and night) only while the player is underground; every other lamp is off there)
 *   world.lamps.add({ x, y, z, color = 0xffe2a8, intensity = 70, range = 16, onAt = 0.05, size = 2.6, prio = 1 })
 *     x y z      where the bulb is (world metres)
 *     onAt       the E.night level (0 day .. 1 night) at which it turns on; it is fully on 0.15 later (0.05: comes on at EVENING, full at NIGHT)
 *     intensity  candela of the real light it may get (see below), range = its reach in metres
 *     size       diameter in metres of the soft additive glow sprite (no light cost)   prio  > 1 = a less important lamp (signs 1.8, porches 2.2)
 *
 * EVERY lamp gets a glow sprite (one Points draw call, additive, fades with distance). A small POOL of real PointLights (3 / 5 / 8 on low / medium / high)
 * is moved to the lamps nearest the camera: assignment is stable (a lamp keeps its light while it stays among the nearest N, with hysteresis), a light is
 * only moved after it has faded out and then fades in again at the new lamp, nothing is allocated per frame, and the number of lights never changes while
 * playing: after the first dusk every light stays in the scene and simply sits at intensity 0 when off (day, caves, governor halving), so no shader recompiles.
 * Street lamps (plain default-priority 30..100 cd lamps, or `street: true`) get a longer reach (STREET) and a soft additive ground disc (second Points pass, medium / high only, off by day and underground).
 * The sprite size clamp is the `uMaxPx` uniform (MAX_PX: low none, medium 64, high 96).
 */
export const POOL_SIZE = { low: 3, medium: 5, high: 8 };
/** a cheap flicker in -1..1 (three sines, no allocation) for fires and lanterns: `ph` is the lamp's own phase */
export const flickerAt = (t, ph = 0) => 0.5 * Math.sin(t * 11.3 + ph) + 0.3 * Math.sin(t * 23.7 + ph * 1.7 + 1.3) + 0.2 * Math.sin(t * 5.1 + ph * 0.6);
export const lampOnFactor = (night, onAt) => Math.min(1, Math.max(0, (night - onAt) / 0.15));
/** sprite size clamp (px) by quality: low draws none */
export const MAX_PX = { low: 0, medium: 64, high: 96 };
/** street-lamp class (a plain default-priority lamp of 30..100 cd on a pole): reaches further than its nominal numbers so the road is visibly lit */
export const STREET = { i: 1.6, range: 1.5, maxRange: 30, decay: 1.5, ground: 0.34 };
const NEAR_R = 80, KEEP = 0.55, FADE = 7, SELECT_EVERY = 0.1;

export class LampPool {
  constructor({ size = POOL_SIZE.high, quality = 'high' } = {}) {
    this.max = size; this.quality = quality;
    this.lamps = []; this.time = 0; this.dirty = true; this.nCave = 0; this.nAlways = 0; this.cave = 0; this.night = 0; this.t = SELECT_EVERY; this.forceVisible = false; this.armed = false;
    this.slotLamp = new Int32Array(size).fill(-1);         // pool slot -> lamp index
    this.cur = new Float32Array(size);                      // pool slot -> current light intensity
    this.best = new Int32Array(size); this.bestD = new Float32Array(size); this.nBest = 0;
    this.active = Math.min(size, POOL_SIZE[quality] ?? size);
    this.group = new THREE.Group(); this.group.name = 'lamps';
    this.lights = [];
    for (let i = 0; i < size; i++) { const L = new THREE.PointLight(0xffe2a8, 0, 16, 2); L.castShadow = false; L.visible = false; this.lights.push(L); this.group.add(L); }
    this.points = null; this.sprites = quality !== 'low';
    this.uni = { uNight: { value: 0 }, uScale: { value: 600 }, uOn: { value: 1 }, uIn: { value: 0 }, uMaxPx: { value: MAX_PX[quality] ?? 96 } };
    this.ground = null;
  }

  /** register a lamp (before or after the pool is attached); returns the record */
  add(o) {
    const c = new THREE.Color(o.color ?? 0xffe2a8), I = o.intensity ?? 70, onAt = o.onAt ?? 0.05, size = o.moving ? 0 : (o.size ?? 2.6);
    const street = o.street ?? (!o.moving && !o.cave && onAt === 0.05 && (o.prio ?? 1) <= 1 && I >= 30 && I <= 100 && size >= 2);
    const range = o.range ?? 16;
    const l = { x: o.x, y: o.y, z: o.z, r: c.r, g: c.g, b: c.b, intensity: street ? I * STREET.i : I, range: street ? Math.min(STREET.maxRange, range * STREET.range) : range, decay: street ? STREET.decay : 2, street: !!street, gnd: street ? (I >= 60 ? 9 : 6) : 0, drop: street ? (I >= 60 ? 6.2 : 3.6) : 0, onAt, size, prio: o.prio ?? 1, cv: !!o.cave, slot: -1, want: false, moving: !!o.moving, flick: o.flick ?? 0, ph: o.ph ?? this.lamps.length * 1.618 };
    this.lamps.push(l); if (l.cv) this.nCave++; if (l.onAt < 0) this.nAlways++; this.dirty = true; return l;
  }
  get count() { return this.lamps.length; }

  /** put the lights and the sprites into the scene */
  attach(scene) { scene.add(this.group); return this; }

  /** low: 3 lights, no glow sprites; medium: 5; high: 8. `gov` = the adaptive governor's level (2+: half the lights) */
  setQuality(q, gov = 0) {
    this.quality = q; this.sprites = q !== 'low'; this.uni.uMaxPx.value = MAX_PX[q] ?? 96;
    this.active = Math.max(1, Math.min(this.max, Math.round((POOL_SIZE[q] ?? this.max) * (gov >= 2 ? 0.5 : 1))));
    if (this.points) this.points.visible = this.sprites;
    if (this.ground) this.ground.visible = this.sprites;
  }

  _buildSprites() {
    this.dirty = false;
    const n = this.lamps.length;
    if (this.points) { this.group.remove(this.points); this.points.geometry.dispose(); this.points.material.dispose(); this.points = null; }
    if (this.ground) { this.group.remove(this.ground); this.ground.material.dispose(); this.ground = null; }
    if (!n) return;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), on = new Float32Array(n), cvA = new Float32Array(n), gnd = new Float32Array(n), drop = new Float32Array(n);
    this.lamps.forEach((l, i) => { pos.set([l.x, l.y, l.z], i * 3); col.set([l.r, l.g, l.b], i * 3); size[i] = l.size; on[i] = l.onAt; cvA[i] = l.cv ? 1 : 0; gnd[i] = l.cv ? 0 : l.gnd; drop[i] = l.drop; });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); g.setAttribute('aOn', new THREE.BufferAttribute(on, 1)); g.setAttribute('aCv', new THREE.BufferAttribute(cvA, 1));
    g.setAttribute('aGnd', new THREE.BufferAttribute(gnd, 1)); g.setAttribute('aDrop', new THREE.BufferAttribute(drop, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: `attribute vec3 aColor; attribute float aSize; attribute float aOn; attribute float aCv; uniform float uNight, uScale, uIn, uMaxPx; varying vec3 vC; varying float vA;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z;
          float on = aCv > 0.5 ? uIn : clamp((uNight - aOn) / 0.15, 0.0, 1.0) * (1.0 - uIn);       // (a cave lamp (aCv) is lit only underground; every other lamp fades out as you go in)
          vA = on * step(0.001, aSize) * (1.0 - smoothstep(110.0, 240.0, d)) * smoothstep(0.8, 3.0, d); vC = aColor;
          gl_PointSize = clamp(aSize * uScale / max(d, 0.5), 2.0, max(uMaxPx, 2.0)); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vC; varying float vA; uniform float uOn;
        void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(1.0 - r, 0.0), 2.4) * vA * uOn; if (a < 0.003) discard; gl_FragColor = vec4(vC * a * 1.15, 1.0); }`,
    });
    // the soft pooled glow on the road under each lit street lamp: the same geometry again, each point dropped to the ground, an additive disc that fades in with distance
    const gmat = new THREE.ShaderMaterial({
      uniforms: this.uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: `attribute vec3 aColor; attribute float aGnd; attribute float aDrop; attribute float aOn; attribute float aCv; uniform float uNight, uScale, uIn, uMaxPx; varying vec3 vC; varying float vA;
        void main() { vec3 p = position; p.y -= aDrop - 0.35; vec4 mv = modelViewMatrix * vec4(p, 1.0); float d = -mv.z;
          float on = clamp((uNight - aOn) / 0.15, 0.0, 1.0) * (1.0 - uIn);
          vA = on * step(0.001, aGnd) * (1.0 - smoothstep(90.0, 200.0, d)) * smoothstep(4.0, 16.0, d); vC = aColor;
          gl_PointSize = clamp(aGnd * uScale / max(d, 0.5), 2.0, max(uMaxPx, 2.0)); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vC; varying float vA; uniform float uOn;
        void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(1.0 - r, 0.0), 1.7) * vA * uOn * ${STREET.ground.toFixed(2)}; if (a < 0.003) discard; gl_FragColor = vec4(vC * a, 1.0); }`,
    });
    this.ground = new THREE.Points(g, gmat); this.ground.frustumCulled = false; this.ground.renderOrder = 4; this.ground.visible = false; this.ground.name = 'lampGround'; this.group.add(this.ground);
    this.points = new THREE.Points(g, mat); this.points.frustumCulled = false; this.points.renderOrder = 5; this.points.visible = this.sprites; this.points.name = 'lampGlow';
    this.group.add(this.points);
  }

  /** pick the `active` nearest switched-on lamps into best[] (no allocation) */
  _select(cx, cy, cz) {
    const N = this.active, best = this.best, bd = this.bestD, R2 = NEAR_R * NEAR_R; let n = 0;
    for (let i = 0; i < this.lamps.length; i++) {
      const l = this.lamps[i]; l.want = false;
      if (l.cv ? this.cave <= 0.5 : (this.cave > 0.5 || this.night - l.onAt <= 0.01)) continue;
      const dx = l.x - cx, dy = l.y - cy, dz = l.z - cz, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > R2) continue;
      const d = d2 * l.prio * l.prio * (l.slot >= 0 ? KEEP : 1);            // (a lamp that already has a light has to be clearly farther than a rival to lose it)
      if (n === N && d >= bd[N - 1]) continue;
      let k = n < N ? n++ : N - 1;
      while (k > 0 && bd[k - 1] > d) { bd[k] = bd[k - 1]; best[k] = best[k - 1]; k--; }
      bd[k] = d; best[k] = i;
    }
    this.nBest = n;
    for (let k = 0; k < n; k++) this.lamps[best[k]].want = true;
  }

  /** once per frame. `cam` = anything with x y z (the camera position); `night` = E.night; opts: cave 0..1, height (drawing-buffer pixels), fov (degrees) */
  update(dt, cam, night, { cave = 0, height = 800, fov = 60 } = {}) {
    this.night = night; this.cave = cave; this.time += Math.max(0, dt);
    if (this.dirty) this._buildSprites();
    const off = cave > 0.5 ? this.nCave === 0 : night < 0.04 && this.nAlways === 0;                 // (underground only the cave lamps (`cave: true`) are lit)
    this.uni.uNight.value = night; this.uni.uIn.value = Math.min(1, cave * 2); this.uni.uOn.value = 1;
    this.uni.uScale.value = height / (2 * Math.tan((fov * Math.PI) / 360));
    if (this.points) this.points.visible = this.sprites && (cave > 0.02 ? this.nCave > 0 || night > 0.02 : night > 0.02 || this.nAlways > 0);
    if (this.ground) this.ground.visible = this.sprites && cave < 0.02 && night > 0.04;      // (off by day and underground)
    if ((this.t += dt) >= SELECT_EVERY) {
      this.t = 0;
      if (off) { for (let i = 0; i < this.lamps.length; i++) this.lamps[i].want = false; this.nBest = 0; } else this._select(cam.x, cam.y, cam.z);
    }
    const k = 1 - Math.exp(-FADE * Math.max(0, dt));
    for (let s = 0; s < this.max; s++) {
      const idx = this.slotLamp[s];
      if (idx < 0) { this.cur[s] = 0; continue; }
      const l = this.lamps[idx], tgt = s < this.active && l.want && !off ? l.intensity * (l.cv ? 1 : lampOnFactor(night, l.onAt)) * (l.flick ? 1 + l.flick * flickerAt(this.time, l.ph) : 1) : 0;
      if (l.moving) this.lights[s].position.set(l.x, l.y, l.z);          // (a lamp on the train: its record is moved every frame by its owner)
      this.cur[s] += (tgt - this.cur[s]) * k;
      if (tgt === 0 && this.cur[s] < 0.02) { this.cur[s] = 0; l.slot = -1; this.slotLamp[s] = -1; }       // faded out: the slot is free to move
    }
    // give every wanted lamp without a light a free slot (it fades in from 0)
    for (let q = 0; q < this.nBest; q++) {
      const i = this.best[q], l = this.lamps[i]; if (l.slot >= 0 || !l.want) continue;
      let f = -1; for (let s = 0; s < this.active; s++) if (this.slotLamp[s] < 0) { f = s; break; }
      if (f < 0) break;
      this.slotLamp[f] = i; l.slot = f; this.cur[f] = 0;
      const L = this.lights[f]; L.position.set(l.x, l.y, l.z); L.color.setRGB(l.r, l.g, l.b); L.distance = l.range; L.decay = l.decay;
    }
    let anyOn = false;
    for (let s = 0; s < this.max; s++) { this.lights[s].intensity = this.cur[s]; if (this.cur[s] > 0.002) anyOn = true; }
    // the number of real lights in the scene never changes once the pool has been lit (a different count recompiles every lit material): lights that are off, or beyond the governor's `active`, sit at intensity 0
    if (anyOn) this.armed = true;
    const vis = this.armed || this.forceVisible;
    for (let s = 0; s < this.max; s++) { const L = this.lights[s]; L.visible = vis; }
    return anyOn;
  }

  /** slot -> lamp index (for tests / debugging) */
  assignment() { return Array.from(this.slotLamp); }
  dispose() { this.points?.geometry.dispose(); this.points?.material.dispose(); this.ground?.material.dispose(); this.group.removeFromParent(); }
}

export const createLampPool = (opts) => new LampPool(opts);
