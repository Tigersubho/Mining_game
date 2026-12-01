import * as THREE from 'three';

/**
 * VEHICLE LIGHTS (graphics phase: night look of every vehicle). Pure rules on top, three.js below. Nothing here allocates per frame.
 *
 * ONE additive mesh per vehicle (one draw call, hidden by day and when far): head lenses, tail lenses, indicator lenses, window panes, a taxi roof sign, aircraft navigation lights,
 * soft glow sprites (camera-facing quads made in the vertex shader, no extra draw call) and the headlight beam cones. The mesh uses ONE shared shader; each vehicle has its own
 * material instance only for its 4 + 2 uniform values (head / tail / indicator-right / indicator-left, interior, two flashers), so its brake light and indicators differ per car.
 * The geometry is built once per (kind, model) and shared by all vehicles of that kind.
 *   vertex attribute aK (what the part is):  0 head / landing light   1 tail   2 right side (x < 0: indicator or green nav light)   3 left side (x > 0: red nav light)
 *                                            4 interior / windows / sign   5 flasher A (police red, amber beacon, aircraft white strobe)   6 flasher B (police blue, aircraft red beacon)
 * The car faces +z; its right is -x.
 *
 * Real lights: the PLAYER'S vehicle and the nearest cars share the lamp pool (world.lamps) through ONE `moving` lamp record each (the point on the ground ahead of the car); the pool
 * lights only the few nearest to the camera, a vehicle that is dark (day, parked, far) is excluded (onAt = 9). No real light is ever added beyond the pool.
 *
 *   VL                     the knobs (beam length / glow, light strength of the pooled lamp, indicator rate, culling distance)
 *   headLevel(night)       0 by day .. ~0.12 at night 0.1 .. 0.6 at EVENING (0.18) .. 1 at NIGHT
 *   stepLights(st, i, dt)  the pure brake / indicator state machine
 *   createVehicleLights({ pool, observer })  -> { attach(v, { glb }), detach(v), tick(v, dt), setNight(n), frame(dt), attachProp(group, key) }
 */
export const VL = { beamLen: 15, beamR: 3.0, beamGlow: 0.22, fanGlow: 0.42, poolI: 24, poolIPlayer: 42, poolRange: 14, poolAhead: 6.5, blinkHz: 1.5, cull: 300, headOn: 0.05, headFull: 0.28, turnRate: 0.2, turnHold: 1.3 };
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const kdamp = (rate, dt) => 1 - Math.exp(-rate * dt);
export const headLevel = (night) => { const x = clamp01((night - VL.headOn) / (VL.headFull - VL.headOn)); return x * x * (3 - 2 * x); };
export const blinkPhase = (t, hz = VL.blinkHz) => ((t * hz) % 1 + 1) % 1 < 0.5;
/** aircraft white anti-collision strobe: two quick flashes every 1.2 s */
export const strobeAt = (t) => { const p = ((t % 1.2) + 1.2) % 1.2; return p < 0.07 || (p > 0.2 && p < 0.27) ? 1 : 0; };
/** the red rotating beacon: a soft pulse of 0.35 s once a second */
export const beaconAt = (t) => { const p = ((t % 1) + 1) % 1; return p < 0.35 ? Math.sin((p / 0.35) * Math.PI) : 0; };
/** police bar: red and blue take turns (quick triple flashes) */
export const policeAt = (t) => { const p = ((t % 0.8) + 0.8) % 0.8; const a = p < 0.4 && p % 0.13 < 0.07 ? 1 : 0, b = p >= 0.4 && (p - 0.4) % 0.13 < 0.07 ? 1 : 0; return [a, b]; };

const angleDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

/** brake / indicator state of one vehicle */
export const newLightState = () => ({ sps: 0, brake: 0, dhs: 0, tL: 0, tR: 0 });
/**
 * i = { ds (metres moved forward this step, signed), dh (heading change this step, rad), driven, parked, brake (ctl), throttle (ctl) }.
 * brake lights: lit while slowing down (> 1 m/s^2), while an automatic car waits (stopped), and while the player holds the brake / reverses against the motion.
 * indicators: a sustained turn (|rate| > VL.turnRate rad/s while moving) holds the matching side for VL.turnHold seconds. Turning right = heading decreases.
 */
export function stepLights(st, i, dt) {
  if (!(dt > 0)) return st;
  const sp = Math.abs(i.ds) < 5 ? i.ds / dt : st.sps, prev = st.sps;
  st.sps += (sp - st.sps) * kdamp(8, dt);
  const decel = (prev - st.sps) / dt;
  let tgt = 0;
  if (i.driven) tgt = i.brake || (i.throttle < -0.05 && st.sps > 0.6) ? 1 : 0;
  else if (!i.parked) tgt = decel > 1 || Math.abs(st.sps) < 0.25 ? 1 : 0;
  st.brake += (tgt - st.brake) * kdamp(14, dt);
  const dh = Math.abs(i.dh) < 1 ? i.dh / dt : st.dhs;
  st.dhs += (dh - st.dhs) * kdamp(5, dt);
  if (Math.abs(st.sps) > 0.5 && Math.abs(st.dhs) > VL.turnRate) { if (st.dhs < 0) { st.tR = VL.turnHold; st.tL = 0; } else { st.tL = VL.turnHold; st.tR = 0; } }
  else { st.tR = Math.max(0, st.tR - dt); st.tL = Math.max(0, st.tL - dt); }
  return st;
}

// ------------------------------------------------------------------------------------------------ geometry
const rgb = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
const HEAD = 0xfff0c8, TAIL = 0xff2418, AMBER = 0xff9a18, WINDOW = 0xffd890, RED = 0xff2a2a, GREEN = 0x28ff60, WHITE = 0xffffff, BLUE = 0x3a6aff;

class Acc {
  constructor() { this.pos = []; this.col = []; this.k = []; this.c = []; this.s = []; this.idx = []; this.n = 0; }
  v(x, y, z, col, k, cx = 9, cy = 9, s = 0) { this.pos.push(x, y, z); this.col.push(col[0], col[1], col[2]); this.k.push(k); this.c.push(cx, cy); this.s.push(s); return this.n++; }
  /** a lit box (kind k, colour hex, brightness g) */
  box(x, y, z, w, h, d, hex, k, g = 1) {
    const c = rgb(hex).map((q) => q * g), hw = w / 2, hh = h / 2, hd = d / 2, b = this.n;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) this.v(x + sx * hw, y + sy * hh, z + sz * hd, c, k);
    // corner index = (sx>0)*4 + (sy>0)*2 + (sz>0)
    for (const f of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) this.idx.push(b + f[0], b + f[1], b + f[2], b + f[0], b + f[2], b + f[3]);
  }
  /** a soft round glow of `size` metres that always faces the camera */
  sprite(x, y, z, size, hex, k, g = 1) {
    const c = rgb(hex).map((q) => q * g), b = this.n;
    for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.v(x, y, z, c, k, cx, cy, size);
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  /** a faint beam: apex at (x,y,z), opening along +z (len, half-width r, vertical squash, dropping `drop` metres per metre), bright at the lamp, black at the far end */
  cone(x, y, z, len, r, drop, hex, k, g = VL.beamGlow, seg = 8) {
    const c = rgb(hex).map((q) => q * g), a = this.v(x, y, z, c, k);
    const first = this.n;
    for (let i = 0; i < seg; i++) { const t = (i / seg) * Math.PI * 2; this.v(x + Math.cos(t) * r, y - len * drop + Math.sin(t) * r * 0.5, z + len, [0, 0, 0], k); }
    for (let i = 0; i < seg; i++) this.idx.push(a, first + i, first + ((i + 1) % seg));
  }
  /** a soft light pool lying on the road ahead: trapezoid from z0 (half-width w0, bright) to z0 + len (half-width w1, black), at height y, centred on x */
  fan(x, z0, len, w0, w1, y, hex, k, g) {
    const c = rgb(hex).map((q) => q * g), b = this.n;
    this.v(x - w0, y, z0, c, k); this.v(x + w0, y, z0, c, k); this.v(x + w1, y, z0 + len, [0, 0, 0], k); this.v(x - w1, y, z0 + len, [0, 0, 0], k);
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aK', new THREE.Float32BufferAttribute(this.k, 1)); g.setAttribute('aC', new THREE.Float32BufferAttribute(this.c, 2)); g.setAttribute('aS', new THREE.Float32BufferAttribute(this.s, 1));
    g.setIndex(this.idx); g.computeBoundingSphere(); return g;
  }
}

/**
 * Road vehicle layouts (metres, in the model's own frame, nose to +z). f / r = front / rear z of the lenses, hw / thw = half spacing of the head / tail lenses, hy / ty = their heights.
 * Optional: hxs / txs (explicit x lists, e.g. one lamp on a bike), bf / br (indicator x lists), bfy bfz bry brz, panes [[x, y, zc, len, h, hex?, g?]], boxes / sprites (extras), s (lens scale),
 * beam [len, r], flash ('police' | 'amber'), flashAt [x, y, z].
 */
const CAR = { f: 2.17, r: -2.17, hw: 0.62, thw: 0.66, hy: 0.72, ty: 0.8, panes: [[0.835, 1.22, -0.15, 1.75, 0.3]] };
export const ROAD_LAYOUT = {
  car: CAR,
  taxi: { ...CAR, boxes: [[0, 1.64, -0.15, 0.74, 0.25, 0.37, 0xffd070, 4, 1.1]], sprites: [[0, 1.7, -0.15, 1.1, 0xffc860, 4, 0.7]] },
  police: { ...CAR, boxes: [[-0.3, 1.7, -0.1, 0.38, 0.16, 0.32, RED, 5, 1.3], [0.3, 1.7, -0.1, 0.38, 0.16, 0.32, BLUE, 6, 1.3]], sprites: [[-0.3, 1.78, -0.1, 1.3, RED, 5, 1], [0.3, 1.78, -0.1, 1.3, BLUE, 6, 1]] },
  jeep: { f: 1.83, r: -1.83, hw: 0.62, thw: 0.7, hy: 0.85, ty: 0.9 },
  pickup: { f: 1.74, r: -2.2, hw: 0.7, thw: 0.8, hy: 0.85, ty: 0.8, panes: [[0.915, 1.5, 0.45, 1.1, 0.3]] },
  ptruck: { f: 2.56, r: -2.56, hw: 0.7, thw: 0.75, hy: 0.85, ty: 0.85, panes: [[0.915, 1.52, 0.3, 1.25, 0.34]] },
  sitetruck: { f: 3.95, r: -4.0, hw: 0.9, thw: 1.0, hy: 1.1, ty: 1.3, s: 1.3, beam: [20, 3.6], sprites: [[0, 3.2, 2.6, 0.9, AMBER, 5, 1]], boxes: [[0, 3.05, 2.6, 0.22, 0.14, 0.22, AMBER, 5, 1.3]], flash: 'amber' },
  tractor: { f: 1.98, r: -1.46, hw: 0.5, thw: 0.7, hy: 1.2, ty: 2.0, panes: [[0.76, 2.25, -0.7, 1.3, 0.9]] },
  tuktuk: { f: 1.23, r: -1.27, hw: 0, thw: 0.55, hy: 0.88, ty: 0.85, hxs: [0], bf: [-0.3, 0.3], bfy: 0.8, bfz: 1.14, br: [-0.72, 0.72], bry: 0.9, sprites: [[0, 1.65, -0.4, 1.2, WINDOW, 4, 0.55]], beam: [12, 2.4] },
  bike: { f: 0.62, r: -1.12, hw: 0, thw: 0, hy: 1.0, ty: 0.8, hxs: [0], txs: [0], bf: [-0.37, 0.37], bfy: 1.12, bfz: 0.42, br: [-0.14, 0.14], bry: 0.78, brz: -1.1, beam: [11, 2.2], s: 0.8 },
  bus: { f: 4.77, r: -4.77, hw: 0.9, thw: 1.0, hy: 0.75, ty: 0.95, s: 1.4, beam: [22, 3.8], boxes: [[0, 3.15, 4.74, 1.6, 0.3, 0.05, AMBER, 4, 0.9]],
    panes: [-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6].flatMap((z) => [[1.285, 2.55, z, 1.0, 0.72, 0xffe0a0, 0.95], [-1.285, 2.55, z, 1.0, 0.72, 0xffe0a0, 0.95]]) },
  truck: { f: 4.02, r: -4.02, hw: 0.8, thw: 1.0, hy: 0.95, ty: 0.9, s: 1.4, beam: [22, 3.8], panes: [[1.22, 2.35, 3.0, 0.9, 0.55]] },
  tanker: { f: 4.12, r: -4.12, hw: 0.8, thw: 0.95, hy: 0.95, ty: 0.95, s: 1.4, beam: [22, 3.8], panes: [[1.22, 2.35, 3.1, 0.9, 0.55]], boxes: [[0, 3.6, -1.3, 0.2, 0.14, 0.2, AMBER, 5, 1.3]], flash: 'amber', flashAt: [0, 3.65, -1.3] },
  van: { f: 2.65, r: -2.45, hw: 0.72, thw: 0.8, hy: 0.72, ty: 0.95, s: 1.2, beam: [18, 3.4], panes: [[1.02, 1.65, 2.2, 0.7, 0.5]], boxes: [[0, 2.3, -0.4, 0.3, 0.16, 0.2, AMBER, 5, 1.3]], sprites: [[0, 2.4, -0.4, 1.0, AMBER, 5, 1]], flash: 'amber' },
};
ROAD_LAYOUT.gmc = ROAD_LAYOUT.pickup;
/** the 3D-model variants (their size is told by the loaders): the lenses sit on the model's own lamps */
export const ROAD_LAYOUT_GLB = {
  taxi: { f: 2.47, r: -2.47, hw: 0.68, thw: 0.7, hy: 0.7, ty: 0.85, boxes: [[0, 1.78, -0.2, 0.62, 0.2, 0.3, 0xffd070, 4, 1.0]], sprites: [[0, 1.85, -0.2, 1.1, 0xffc860, 4, 0.6]] },
  jeep: { f: 1.82, r: -1.64, hw: 0.53, thw: 0.64, hy: 0.94, ty: 0.85, bf: [-0.7, 0.7], bfy: 0.8, br: [-0.74, 0.74], bry: 1.0 },   // measured on the 3.9 m olive 4x4 (lamps at z +1.82 / -1.64, spare wheel to -1.95)
  ptruck: { f: 2.97, r: -2.97, hw: 0.78, thw: 0.8, hy: 0.98, ty: 1.02, s: 1.15 },
  gmc: { f: 2.97, r: -2.97, hw: 0.78, thw: 0.8, hy: 0.98, ty: 1.02, s: 1.15, beam: [18, 3.4] },
  pickup: { f: 5.27, r: -5.27, hw: 1.05, thw: 1.17, hy: 1.3, ty: 1.36, s: 1.4, beam: [22, 3.8] },
  sitetruck: { f: 3.18, r: -2.62, hw: 0.85, thw: 0.85, hy: 1.6, ty: 1.02, s: 1.2, bf: [-0.85, 0.85], bfy: 1.33, br: [-0.6, 0.6], beam: [20, 3.6], sprites: [[0, 3.1, 2.1, 0.9, AMBER, 5, 1]], boxes: [[0, 3.05, 2.1, 0.22, 0.14, 0.22, AMBER, 5, 1.3]], flash: 'amber', flashAt: [0, 3.1, 2.1] },   // measured on the 6.5 m yellow dump truck (headlamps z +3.16 y 1.6, indicators y 1.33, brake lamps z -2.61 y 1.02, cab roof 2.95 m)
};

function buildRoad(o) {
  const a = new Acc(), s = o.s ?? 1, hxs = o.hxs ?? [-o.hw, o.hw], txs = o.txs ?? [-o.thw, o.thw], bl = o.beam ?? [VL.beamLen, VL.beamR];
  const bf = o.bf ?? [-(o.hw + 0.26), o.hw + 0.26], br = o.br ?? [-(o.thw + 0.22), o.thw + 0.22];
  for (const x of hxs) {
    a.box(x, o.hy, o.f + 0.02, 0.34 * s, 0.16 * s, 0.07, HEAD, 0, 1.3); a.sprite(x, o.hy, o.f + 0.12, 0.5 * s, HEAD, 0, 0.7);
    a.cone(x, o.hy, o.f + 0.06, bl[0], bl[1], o.hy / bl[0] * 0.8, HEAD, 0);
    a.fan(x * 0.6, o.f + 0.4, bl[0] * 0.95, 0.45 * s, bl[1] * 0.5, 0.1, HEAD, 0, VL.fanGlow);
  }
  for (const x of txs) { a.box(x, o.ty, o.r - 0.02, 0.3 * s, 0.14 * s, 0.07, TAIL, 1, 1.2); a.sprite(x, o.ty, o.r - 0.12, 0.5 * s, TAIL, 1, 0.7); }
  for (const x of bf) { a.box(x, o.bfy ?? o.hy, o.bfz ?? o.f, 0.14 * s, 0.1 * s, 0.07, AMBER, x < 0 ? 2 : 3, 1.2); a.sprite(x, o.bfy ?? o.hy, (o.bfz ?? o.f) + 0.08, 0.4 * s, AMBER, x < 0 ? 2 : 3, 0.8); }
  for (const x of br) { a.box(x, o.bry ?? o.ty, o.brz ?? o.r, 0.14 * s, 0.1 * s, 0.07, AMBER, x < 0 ? 2 : 3, 1.2); a.sprite(x, o.bry ?? o.ty, (o.brz ?? o.r) - 0.08, 0.4 * s, AMBER, x < 0 ? 2 : 3, 0.8); }
  for (const [x, y, zc, len, h, hex = WINDOW, g = 0.5] of o.panes ?? []) a.box(x, y, zc, 0.03, h, len, hex, 4, g);
  for (const p of o.boxes ?? []) a.box(...p);
  for (const p of o.sprites ?? []) a.sprite(...p);
  return a.build();
}

/** aircraft / boat: nav lights (red on the left = +x, green on the right = -x, white at the tail), white strobes, red beacon, a landing light beam, lit windows */
const AIR = {
  heli: { port: [0.98, 1.4, 0.6], tail: [0, 2.2, -5.2], strobe: [[0, 2.6, -5.0]], beacon: [[0, 3.1, -0.2]], land: [0, 1.1, 1.5, 28, 4.5, 0.32], cockpit: [0, 1.78, 2.2, 1.3],
    panes: [[0.995, 1.7, 0.7, 1.5, 0.66], [-0.995, 1.7, 0.7, 1.5, 0.66], [0.995, 1.7, -0.8, 0.9, 0.66], [-0.995, 1.7, -0.8, 0.9, 0.66]] },
  plane2: { port: [5.05, 2.2, 0.55], tail: [0, 2.0, -4.7], strobe: [[5.05, 2.35, 0.55], [-5.05, 2.35, 0.55]], beacon: [[0, 3.3, -4.2]], land: [0, 0.95, 3.25, 30, 5, 0.3], cockpit: [0, 1.95, 1.9, 1.1],
    panes: [[0.69, 1.55, 0.7, 1.7, 0.62], [-0.69, 1.55, 0.7, 1.7, 0.62]] },
  plane6: { port: [7.05, 1.0, 0.7], tail: [0, 1.9, -6.5], strobe: [[7.05, 1.15, 0.7], [-7.05, 1.15, 0.7]], beacon: [[0, 4.35, -5.85]], land: [0, 1.4, 5.05, 34, 5.5, 0.28], cockpit: [0, 2.45, 3.6, 1.2],
    panes: [0, 1, 2, 3].flatMap((k) => [[1.0, 2.1, 2.3 - k * 1.55, 1.0, 0.6], [-1.0, 2.1, 2.3 - k * 1.55, 1.0, 0.6]]) },
  cargoheli: { port: [1.95, 1.3, 5.2], tail: [0, 3.2, -9.7], strobe: [[0, 5.4, 6.4]], beacon: [[0, 7.1, -6.5]], land: [0, 1.1, 10.4, 34, 5.5, 0.26], cockpit: [0, 3.5, 10.7, 1.6],
    panes: [[1.64, 3.15, 9.2, 1.6, 0.9], [-1.64, 3.15, 9.2, 1.6, 0.9], ...[0, 1, 2, 3, 4].flatMap((k) => [[1.64, 3.0, 5.2 - k * 2.2, 0.7, 0.5], [-1.64, 3.0, 5.2 - k * 2.2, 0.7, 0.5]])] },
  boat: { port: [1.0, 1.3, 1.6], tail: [0, 2.65, -0.4], strobe: [], beacon: [], land: [0, 1.5, 2.2, 16, 3.5, 0.06], cockpit: null, panes: [[0.88, 1.95, -0.4, 2.0, 0.42], [-0.88, 1.95, -0.4, 2.0, 0.42]] },
  rover: { port: [0.78, 0.9, 1.1], tail: [-0.55, 2.4, -0.8], strobe: [[0, 1.4, -0.35]], beacon: [], land: [0, 0.85, 1.22, 14, 3, 0.05], cockpit: null, panes: [] },
  drone: { port: [0.62, 0.02, 0.7], tail: [0, 0.2, -0.45], strobe: [[0, 0.2, 0.0]], beacon: [], land: null, cockpit: null, panes: [] },
};
function buildAir(o, scale = 1) {
  const a = new Acc(), z = scale;
  const [px, py, pz] = o.port;
  a.box(px, py, pz, 0.22 * z * 1.5, 0.16 * z * 1.5, 0.22 * z * 1.5, RED, 3, 1.4); a.sprite(px, py, pz, 0.9 * z, RED, 3, 1);
  a.box(-px, py, pz, 0.22 * z * 1.5, 0.16 * z * 1.5, 0.22 * z * 1.5, GREEN, 2, 1.4); a.sprite(-px, py, pz, 0.9 * z, GREEN, 2, 1);
  a.sprite(o.tail[0], o.tail[1], o.tail[2], 0.7 * z, WHITE, 3, 0.9); a.box(o.tail[0], o.tail[1], o.tail[2], 0.14 * z, 0.14 * z, 0.14 * z, WHITE, 3, 1.2);
  for (const [x, y, zz] of o.strobe) { a.sprite(x, y, zz, 1.4 * z, WHITE, 5, 1.2); a.box(x, y, zz, 0.12 * z, 0.12 * z, 0.12 * z, WHITE, 5, 1.6); }
  for (const [x, y, zz] of o.beacon) { a.sprite(x, y, zz, 1.3 * z, RED, 6, 1.1); a.box(x, y, zz, 0.14 * z, 0.14 * z, 0.14 * z, RED, 6, 1.5); }
  if (o.land) { const [x, y, zz, len, r, drop] = o.land; a.sprite(x, y, zz + 0.1, 0.9 * z, HEAD, 0, 1); a.cone(x, y, zz + 0.05, len, r, drop, HEAD, 0, 0.2); }
  if (o.cockpit) a.sprite(o.cockpit[0], o.cockpit[1], o.cockpit[2], o.cockpit[3], WINDOW, 4, 0.5);
  for (const [x, y, zc, len, h] of o.panes) a.box(x, y, zc, 0.03, h, len, WINDOW, 4, 0.5);
  return a.build();
}
/** the rotor tip beacon (a red flasher B glow on the end of a blade) */
function buildTip(x, y, z, size = 1.0) { const a = new Acc(); a.sprite(x, y, z, size, RED, 6, 1.2); a.box(x, y, z, 0.12, 0.1, 0.12, RED, 6, 1.5); return a.build(); }

const geoCache = new Map();
/** the shared geometry of a kind (and of its 3D-model variant): built once */
export function lightGeometry(kind, glb = false) {
  const key = `${kind}${glb ? ':glb' : ''}`;
  if (!geoCache.has(key)) {
    const road = (glb && ROAD_LAYOUT_GLB[kind]) || ROAD_LAYOUT[kind];
    geoCache.set(key, road ? buildRoad(road) : AIR[kind] ? buildAir(AIR[kind], kind === 'drone' ? 0.25 : kind === 'rover' ? 0.5 : 1) : null);
  }
  return geoCache.get(key);
}
export const lightKinds = () => [...new Set([...Object.keys(ROAD_LAYOUT), ...Object.keys(AIR)])];
const isAir = (kind) => kind === 'heli' || kind === 'plane2' || kind === 'plane6' || kind === 'cargoheli';

const VS = `attribute vec3 aCol; attribute float aK; attribute vec2 aC; attribute float aS;
uniform vec4 uLev; uniform vec2 uX; uniform float uInt;
varying vec3 vC; varying vec2 vP; varying float vA; varying float vSp;
void main() {
  float lev = aK < 0.5 ? uLev.x : aK < 1.5 ? uLev.y : aK < 2.5 ? uLev.z : aK < 3.5 ? uLev.w : aK < 4.5 ? uInt : aK < 5.5 ? uX.x : uX.y;
  vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z;
  float sp = step(0.001, aS);
  mv.xy += aC * max(aS, d * 0.012) * 0.5 * sp;
  vA = lev * (1.0 - smoothstep(170.0, 300.0, d)) * mix(1.0, smoothstep(1.5, 6.0, d), sp);
  vC = aCol; vP = aC; vSp = sp;
  gl_Position = projectionMatrix * mv;
}`;
const FS = `varying vec3 vC; varying vec2 vP; varying float vA; varying float vSp;
void main() { float a = 1.0; if (vSp > 0.5) { float r = length(vP); a = pow(max(1.0 - r, 0.0), 2.2); } float f = a * vA; if (f < 0.003) discard; gl_FragColor = vec4(vC * f, 1.0); }`;
export function makeLightMaterial() {
  const m = new THREE.ShaderMaterial({
    uniforms: { uLev: { value: new THREE.Vector4() }, uX: { value: new THREE.Vector2() }, uInt: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, vertexShader: VS, fragmentShader: FS,
  });
  m.name = 'vehicleLights'; return m;
}

// ------------------------------------------------------------------------------------------------ the system
/**
 * pool: () => the LampPool (or null), observer: () => { x, z } of the player (vehicles further than VL.cull are hidden and give no light).
 * A vehicle record gets `v.vl` (its handle). Everything is plain data after attach: tick() allocates nothing.
 */
export function createVehicleLights({ pool = () => null, observer = () => null } = {}) {
  const L = { night: 0, head: 0, time: 0, registry: new Set(), freeLamps: [], pool, observer };
  const mk = (kind, glb) => { const geo = lightGeometry(kind, glb); if (!geo) return null; const mesh = new THREE.Mesh(geo, null); mesh.frustumCulled = true; mesh.renderOrder = 4; mesh.visible = false; mesh.name = 'vehicleLights'; return mesh; };

  /** give a vehicle its lights (again, after its model was swapped for a .glb: pass glb true). Returns the handle, or null for a kind without lights. */
  L.attach = (v, { glb = false } = {}) => {
    const old = v.vl;
    if (old) { old.mesh.removeFromParent(); old.extra?.removeFromParent(); }
    const mesh = mk(v.kind, glb); if (!mesh) return null;
    const h = old ?? { st: newLightState(), mat: makeLightMaterial(), lamp: null, on: 0, lx: v.x, lz: v.z, lh: v.h, cls: isAir(v.kind) ? 'air' : v.kind === 'boat' ? 'boat' : 'road', extra: null };
    h.mesh = mesh; h.glb = glb; mesh.material = h.mat; v.vl = h; v.mesh.add(mesh);
    const u = v.mesh.userData;
    if (h.cls === 'air' && (v.kind === 'heli' || v.kind === 'cargoheli') && u.rotor) {                  // the rotor tip beacon turns with the rotor
      h.extra ??= new THREE.Mesh(buildTip(v.kind === 'heli' ? 5.2 : 0, 0.05, v.kind === 'heli' ? 0 : 7.1, 1.1), h.mat); h.extra.renderOrder = 4; h.extra.frustumCulled = false; h.extra.visible = false; u.rotor.add(h.extra);
    }
    L.registry.add(v);
    return h;
  };
  L.detach = (v) => {
    const h = v.vl; if (!h) return;
    h.mesh.removeFromParent(); h.extra?.removeFromParent();
    if (h.lamp) { h.lamp.onAt = 9; h.lamp.intensity = 0; L.freeLamps.push(h.lamp); h.lamp = null; }
    L.registry.delete(v); v.vl = null;
  };
  /** lights for something that is not in the fleet (the survey rover 'rover', the drone 'drone'): add to its group, then call handle.tick(dt, { on, x, z, h }) each frame */
  L.attachProp = (group, key) => {
    const geo = lightGeometry(key); if (!geo) return null;
    const mat = makeLightMaterial(), mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 4; mesh.visible = false; group.add(mesh);
    const lev = mat.uniforms.uLev.value, X = mat.uniforms.uX.value;
    return { mesh, mat, tick(dt, { on = true, x = 0, z = 0, dist = 0 } = {}) {
      const k = on && dist < VL.cull ? 1 : 0, nav = k, strobe = k * strobeAt(L.time), beacon = k * beaconAt(L.time);
      lev.set(k * 0.6, 0, nav, nav); X.set(strobe, beacon); mat.uniforms.uInt.value = 0; mesh.visible = k > 0;
    } };
  };

  /** E.night each frame (fleet.setNight): the shared night level; road vehicles that are dark are hidden at once (no draw call by day) */
  L.setNight = (n) => {
    L.night = n; L.head = headLevel(n);
    if (L.head < 0.004) for (const v of L.registry) { const h = v.vl; if (h && h.cls !== 'air') { h.mesh.visible = false; if (h.lamp) h.lamp.onAt = 9; } }
  };
  L.frame = (dt) => { L.time += dt > 0 ? dt : 0; };

  /** one vehicle, once per frame (after its position was set) */
  L.tick = (v, dt) => {
    const h = v.vl; if (!h || !(dt > 0)) return;
    const ob = L.observer(), dx = ob ? v.x - ob.x : 0, dz = ob ? v.z - ob.z : 0, far = dx * dx + dz * dz > VL.cull * VL.cull;
    const driven = v.mode === 'driven', air = h.cls === 'air', t = L.time, lev = h.mat.uniforms.uLev.value, X = h.mat.uniforms.uX.value;
    const fx = Math.sin(v.h), fz = Math.cos(v.h);
    // motion (brake lights, indicators)
    const ds = (v.x - h.lx) * fx + (v.z - h.lz) * fz, dh = angleDiff(v.h, h.lh);
    h.lx = v.x; h.lz = v.z; h.lh = v.h;
    let head = L.head, tail = 0, blinkR = 0, blinkL = 0, interior = 0, a = 0, b = 0, nav = 0;
    if (air) {
      h.on = driven ? 1 : 0;
      const agl = v.agl ?? 0, low = driven && (v.air ? agl < 90 : true) ? 1 : 0;
      nav = h.on; a = h.on * strobeAt(t); b = h.on * beaconAt(t);
      head = h.on * low * (0.35 + 0.65 * L.head); interior = h.on * L.head; tail = 0; blinkR = blinkL = nav;
    } else if (h.cls === 'boat') {
      nav = L.head; blinkR = blinkL = nav; head = L.head * 0.8; interior = L.head * 0.7; tail = 0;
    } else {
      h.on += ((v.mode === 'parked' ? 0 : 1) - h.on) * kdamp(3, dt);
      const st = h.st; stepLights(st, { ds, dh, driven, parked: v.mode === 'parked', brake: !!v.lastCtl?.brake, throttle: v.lastCtl?.throttle ?? 0 }, dt);
      head = L.head * h.on; tail = head * (0.3 + 0.7 * st.brake); interior = head * 0.8;
      const ph = blinkPhase(t) ? head : 0; blinkR = st.tR > 0 ? ph : 0; blinkL = st.tL > 0 ? ph : 0;
      const lay = (h.glb && ROAD_LAYOUT_GLB[v.kind]) || ROAD_LAYOUT[v.kind];
      if (v.kind === 'police') { const [pa, pb] = policeAt(t); a = pa * head; b = pb * head; }
      else if (lay?.flash === 'amber') a = beaconAt(t * 1.4) * head;
    }
    const lit = head > 0.004 || tail > 0.004 || nav > 0.004 || a > 0.004 || b > 0.004 || interior > 0.004;
    const show = lit && !far;
    h.mesh.visible = show; if (h.extra) h.extra.visible = show;
    if (show) { lev.set(head, tail, blinkR, blinkL); if (air || h.cls === 'boat') lev.z = lev.w = nav; X.set(a, b); h.mat.uniforms.uInt.value = interior; }
    // the pooled real light on the ground ahead (one record per vehicle; the pool decides which few are nearest to the camera)
    const P = L.pool();
    if (P) {
      let lp = h.lamp;
      if (!lp) { lp = L.freeLamps.pop() ?? P.add({ x: v.x, y: v.y, z: v.z, color: 0xfff0cc, intensity: 0, range: VL.poolRange, onAt: 9, prio: 1.4, moving: true }); h.lamp = lp; }
      const on = show && head > 0.05 && (!air || driven);
      if (on) {
        const ahead = (air ? 14 : VL.poolAhead) + (v.spec?.len ?? 4) * 0.5, gy = air ? v.y - Math.min(Math.max(v.agl ?? 0, 0), 10) + 0.5 : v.y + 0.6;
        lp.x = v.x + fx * ahead; lp.y = gy; lp.z = v.z + fz * ahead; lp.onAt = 0.05; lp.intensity = (driven ? VL.poolIPlayer : VL.poolI) * Math.min(1, head * 1.2); lp.prio = driven || v.personal ? 0.5 : 1.4;
      } else { lp.onAt = 9; lp.intensity = 0; }
    }
  };
  return L;
}
