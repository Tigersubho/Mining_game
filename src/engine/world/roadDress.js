import * as THREE from 'three';
import { heightAt } from './terrain.js';
import { placeProp } from './propInstances.js';
import { ROUTES, HIGHWAY2, bridgeSurface, bridgeDeckY } from './layout.js';
import { EXPRESSWAY, HWY4, EXP6 } from './highways.js';
import { signMesh } from './textures.js';
import { getRoadMaterial, setRoadAttrs, CELL } from './roadAtlas.js';

/**
 * Draws the roads the way a real road is built (world/highways.js is the plan):
 *   - every asphalt road outside the towns gets its lane lines: a dashed centre line (yellow on a two-lane road), solid edge lines;
 *   - the two divided roads (the 4-lane highway, the 6-lane expressway) get a raised median with a concrete barrier that is real physics, white dashed
 *     lane lines, a yellow line each side of the median, solid white edge lines, paved shoulders, double-arm lamps in the median and overhead sign gantries;
 *   - the expressway ends in a twin-bore tunnel through the hill: a floor, walls, a divider wall, a roof, strip lights, and the portal; its far end is
 *     the PORTAL (the exported TUNNEL_PORTAL says where the trigger is).
 * Everything is one vertex-coloured mesh (plus the shared batches for the solid parts) so it costs a few draw calls.
 */
const WHITE = 0xf2f0e6, YELLOW = 0xe3b926, CONC = 0xb9b6ac, CONC_D = 0x8e8b82, SHOULDER = 0x4a4c51, MEDIAN = 0x575a52, ASPH = 0x3b3d42;
const DASH = 3, GAP = 9;

const tmp = new THREE.Color();
/** an accumulating triangle soup with vertex colours */
class Soup {
  constructor() { this.pos = []; this.col = []; this.cells = []; }
  /** `cell`: the road-atlas cell of this quad (roadAtlas.js CELL; default NONE = plain vertex colour: lane lines, barrier sides) */
  quad(a, b, c, d, color, cell = CELL.NONE) { tmp.set(color); for (const v of [a, d, b, b, d, c]) { this.pos.push(v[0], v[1], v[2]); this.col.push(tmp.r, tmp.g, tmp.b); this.cells.push(cell); } }
  mesh(offset, { double = false } = {}) {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.computeVertexNormals();
    const n = g.attributes.normal; for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    setRoadAttrs(g, (i) => this.cells[i]);
    const m = new THREE.Mesh(g, getRoadMaterial({ offset, side: double ? THREE.DoubleSide : THREE.FrontSide }));   // (the shared textured road material)
    m.receiveShadow = true; return m;
  }
}

/** a polyline with arc length, and the position / tangent at any distance */
function Line(pts, yFn) {
  const s = [0], tg = [];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  for (let i = 0; i < pts.length; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; tg.push([(b[0] - a[0]) / d, (b[1] - a[1]) / d]); }
  const len = s.at(-1);
  const at = (d) => {
    d = Math.max(0, Math.min(len, d)); let i = 1; while (i < pts.length - 1 && s[i] < d) i++;
    const seg = s[i] - s[i - 1] || 1, t = (d - s[i - 1]) / seg, x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, z = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t;
    let tx = tg[i - 1][0] + (tg[i][0] - tg[i - 1][0]) * t, tz = tg[i - 1][1] + (tg[i][1] - tg[i - 1][1]) * t; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    return { x, z, tx, tz, nx: -tz, nz: tx, y: yFn(x, z, i - 1, t) };
  };
  return { pts, s, len, at };
}

/** a ribbon between lateral offsets o0 and o1 (right of travel is +), optionally dashed, lifted `lift` above the road */
function ribbon(soup, L, o0, o1, color, lift, { dash = 0, gap = 0, from = 0, to = L.len, step = 3, cell = CELL.NONE } = {}) {
  const seg = (a, b) => {
    const n = Math.max(1, Math.ceil((b - a) / step)); let prev = null;
    for (let k = 0; k <= n; k++) {
      const p = L.at(a + ((b - a) * k) / n), q = [[p.x + p.nx * o0, p.y + lift, p.z + p.nz * o0], [p.x + p.nx * o1, p.y + lift, p.z + p.nz * o1]];
      if (prev) soup.quad(prev[0], prev[1], q[1], q[0], color, cell); prev = q;
    }
  };
  if (!dash) { seg(from, to); return; }
  for (let d = from; d < to - 0.5; d += dash + gap) seg(d, Math.min(to, d + dash));
}

/** a raised concrete box along the line (the median barrier): top + both sides, closed at the ends; returns its collider chords */
function barrier(soup, L, off, w, h, color, topColor, lift = 0) {
  const n = Math.max(1, Math.ceil(L.len / 3)), hw = w / 2; const P = (k) => L.at((L.len * k) / n);
  for (let k = 0; k < n; k++) {
    const a = P(k), b = P(k + 1);
    const A0 = [a.x + a.nx * (off - hw), a.y + lift, a.z + a.nz * (off - hw)], A1 = [a.x + a.nx * (off + hw), a.y + lift, a.z + a.nz * (off + hw)], B0 = [b.x + b.nx * (off - hw), b.y + lift, b.z + b.nz * (off - hw)], B1 = [b.x + b.nx * (off + hw), b.y + lift, b.z + b.nz * (off + hw)];
    const up = (v, dy) => [v[0], v[1] + dy, v[2]];
    soup.quad(up(A0, h), up(A1, h), up(B1, h), up(B0, h), topColor, CELL.CONCRETE);                // the top
    soup.quad(A0, up(A0, h), up(B0, h), B0, color); soup.quad(A1, B1, up(B1, h), up(A1, h), color);   // the two sides
  }
}

export { Soup };
export const TUNNEL_PORTAL = { x: 0, z: 0, y: 0, ux: 0, uz: 1, trigger: { x: 0, z: 0, r: 6 }, mouth: { x: 0, z: 0 }, ready: false, inside: () => false };

/**
 * The twin-bore tunnel (floor, walls, divider, roof, lights, portal head wall, sealed far end): `ET` = { ax, az, ux, uz, L, y } in world space.
 * Returns the portal record: the mouth, the far end (the PORTAL: the trigger zone world/portals use), and `inside(x, y, z)`.
 */
export function buildTunnel(ctx, ET, { name = 'HIGHLANDS TUNNEL', far = 'HIGHLANDS', farSub = 'PORTAL AHEAD  ·  SLOW DOWN' } = {}) {
  const { col, scene } = ctx, B = ctx.b.bridge, G = ctx.glow, portal = {};
  {
    const { ax, az, ux, uz, L: TL, y: y0 } = ET, nx = -uz, nz = ux, ry = Math.atan2(ux, uz), phi = Math.atan2(uz, ux), half = EXP6.half, m = EXP6.m, H = 7.4, ROOF = 1.4;
    const P = (a, l) => ({ x: ax + ux * a + nx * l, z: az + uz * a + nz * l });
    // a box in tunnel coordinates (along a0..a1, lateral l0..l1, height y1..y2 above the road), drawn and solid
    const R = ctx.b.bridgeRoad;                                                                              // (the road-material batch: `cell` textures a block: asphalt floor, concrete walls / roof)
    const blk = (a0, a1, l0, l1, h0, h1, color, solid = true, cell = CELL.NONE) => {
      const c = P((a0 + a1) / 2, (l0 + l1) / 2), la = a1 - a0, lw = l1 - l0, T = R && cell !== CELL.NONE ? R : B; if (T === R) R.cell = cell;
      T.box(c.x, y0 + (h0 + h1) / 2, c.z, lw, h1 - h0, la, color, ry); if (solid) col.addBox(c.x, c.z, la / 2, lw / 2, phi, y0 + h0 - 0.1, y0 + h1);
    };
    blk(-2, TL, -half - 1.5, half + 1.5, -1.0, 0, ASPH, true, CELL.ASPHALT);                                                    // the floor slab (its top is the road)
    for (const sg of [-1, 1]) blk(0, TL, sg > 0 ? half : -half - 0.9, sg > 0 ? half + 0.9 : -half, 0, H, CONC, true, CELL.CONCRETE);   // the outer walls
    blk(0, TL, -m, m, 0, H, CONC_D, true, CELL.CONCRETE);                                                                        // the divider wall between the bores
    blk(-1, TL, -half - 1.5, half + 1.5, H, H + ROOF, 0x8a877e, true, CELL.CONCRETE);                                            // the roof
    blk(0.2, TL + 1.2, -half - 3, half + 3, H + ROOF, 24, 0x5f7f43);                                        // the hill over the tunnel (the terrain has a hole here): solid, up to the top of the ridge
    blk(TL, TL + 1.2, -half - 1.5, half + 1.5, 0, H + ROOF, 0x2a2d33);                                      // the sealed end: the PORTAL
    for (let a = 8; a < TL - 4; a += 11) for (const c of [(m + half) / 2, -(m + half) / 2]) { const q = P(a, c); G.box(q.x, y0 + H - 0.12, q.z, 0.7, 0.1, 4.2, 0xfff2cc, ry); G.lamps?.add({ x: q.x, y: y0 + H - 0.5, z: q.z, color: 0xfff0cc, intensity: 34, range: 15, onAt: -1, size: 2.4, prio: 1.2 }); }   // strip lights along each bore
    for (let a = 4; a < TL - 3; a += 22) for (const sg of [-1, 1]) { const q = P(a, sg * (half - 0.35)); G.box(q.x, y0 + 0.55, q.z, 0.12, 0.2, 1.6, sg > 0 ? 0xff5a3a : 0xffb02e, ry); }   // reflector studs on the walls
    // the portal at the mouth: a head wall with a bore opening each way, wing walls, a lintel with the name
    const W = half + 7;
    blk(-1.2, 0.2, -W, -half, 0, 24, 0x9c998f); blk(-1.2, 0.2, half, W, 0, 24, 0x9c998f);                    // wing walls
    blk(-1.2, 0.2, -m, m, 0, 24, 0x9c998f);                                                                 // the pier between the bores
    blk(-1.2, 0.2, -half, half, H + ROOF, 24, 0x9c998f);                                                    // the lintel
    for (const sg of [-1, 1]) { const q = P(-1.3, sg * (half + 3.4)); B.cyl(q.x, y0 + 4, q.z, 0.1, 0.1, 8, 0x8b95a0, 6); G.box(q.x, y0 + 8.1, q.z, 0.9, 0.2, 0.9, 0xfff3c4); G.lamps?.add({ x: q.x, y: y0 + 7.9, z: q.z, color: 0xffe2a8, intensity: 70, range: 24, onAt: 0.05, size: 3.4 }); }
    const nm = P(-1.5, 0), sg = signMesh([{ text: name, size: 130, color: '#ffffff' }, { text: 'TWIN-BORE  ·  6 LANES  ·  HEADLIGHTS ON', size: 54, color: '#ffe14a' }], 22, 2.8, { w: 1024, h: 205, bg: '#0f6b3a', border: '#ffffff' });
    sg.position.set(nm.x, y0 + 12.6, nm.z); sg.rotation.y = ry + Math.PI; scene.add(sg);
    // the far end is plain dark concrete: no board. The trip to the other map is a fade to black as you go deeper (engine/gameplay/portals.js)
    const t = P(TL - 14, 0); const inside = (px, py, pz, pad = 0) => { const dx = px - ax, dz = pz - az, a = dx * ux + dz * uz, l = dx * nx + dz * nz; return a > -1 - pad && a < TL + 1 + pad && Math.abs(l) < half + 1 + pad && py > y0 - 2 && py < y0 + H + ROOF + 0.5; };
    Object.assign(portal, { inside, x: ax, z: az, y: y0, ux, uz, L: TL, mouth: { x: ax, z: az }, end: P(TL, 0), trigger: { x: t.x, z: t.z, r: 9 }, ready: true });
  }
  return portal;
}

/** dress one divided road `d` = { spec, pts, yFn, tunnel?, bridge?, base? } into the soups and shared batches; `d.line` is set. `base`: also lay the asphalt (a road that is not one of the world's routes) */
export function dressDivided(ctx, d, soup, top) {
  const { col } = ctx, B = ctx.b.bridge, G = ctx.glow;
  const S = d.spec, L = Line(d.pts, d.yFn), side = S.m + S.lanes * S.laneW;
  d.line = L;
  if (d.base) ribbon(soup, L, -S.half, S.half, ASPH, 0.1, { cell: CELL.ASPHALT });
    // shoulders and the median surface, then the lines
    // where slip roads join a side (a junction): no shoulder and no solid edge line there (the slip road runs alongside, the edge line is broken)
    const gaps = (sg) => (d.junctions ?? []).filter((q) => q.side === sg).map((q) => [Math.max(0, q.a0), Math.min(L.len, q.a1)]).sort((x, y) => x[0] - y[0]);
    const outside = (sg, fn) => { let at = 0; for (const [g0, g1] of gaps(sg)) { if (g0 > at) fn(at, g0); at = Math.max(at, g1); } if (at < L.len) fn(at, L.len); };
    outside(-1, (a, b) => ribbon(soup, L, -S.half + 0.15, -side, SHOULDER, 0.115, { from: a, to: b, cell: CELL.WORN })); outside(1, (a, b) => ribbon(soup, L, side, S.half - 0.15, SHOULDER, 0.115, { from: a, to: b, cell: CELL.WORN }));
    ribbon(soup, L, -S.m, S.m, MEDIAN, 0.13, { cell: CELL.CONCRETE });
    for (const sg of [-1, 1]) {
      ribbon(soup, L, sg * (S.m + 0.08), sg * (S.m + 0.28), YELLOW, 0.14);                                 // the yellow line along each side of the median
      outside(sg, (a, b) => ribbon(soup, L, sg * (side - 0.12), sg * (side + 0.08), WHITE, 0.14, { from: a, to: b }));   // the solid white edge line
      for (const [g0, g1] of gaps(sg)) ribbon(soup, L, sg * (side - 0.12), sg * (side + 0.08), WHITE, 0.14, { from: g0, to: g1, dash: DASH, gap: GAP });   // (broken where the slip roads run alongside)
      for (let k = 1; k < S.lanes; k++) { const o = sg * (S.m + k * S.laneW); ribbon(soup, L, o - 0.08, o + 0.08, WHITE, 0.14, { dash: DASH, gap: GAP }); }   // dashed lane lines
    }
    // the median barrier: concrete, 0.95 m high, with a solid collider along it
    if (!d.tunnel) {
      barrier(top, L, 0, 0.62, 0.95, CONC, CONC_D, 0.12);
      const step = d.bridge ? 8 : 12;
      for (let a = 0; a < L.len; a += step) {
        const p = L.at(a), q = L.at(Math.min(L.len, a + step)), len = Math.hypot(q.x - p.x, q.z - p.z); if (len < 0.5) continue;
        const phi = Math.atan2(q.z - p.z, q.x - p.x), y = Math.min(p.y, q.y);
        col.addBox((p.x + q.x) / 2, (p.z + q.z) / 2, len / 2 + 0.05, 0.31, phi, y - 0.4, y + 1.1);
      }
      // double-arm lamps in the median every 32 m
      for (let a = 14; a < L.len - 8; a += 32) {
        const p = L.at(a), ry = Math.atan2(p.tx, p.tz), h = d.spec === EXP6 ? 10 : 8.5, y = p.y;
        const inst = placeProp('lamp2', p.x, y, p.z, ry, 1, h / 8.5, 1, 0x4b5157);   // (the instanced double-arm model replaces the pole and arm boxes; glow heads, lamp pool and the collider are unchanged)
        if (!inst) B.cyl(p.x, y + h / 2, p.z, 0.1, 0.16, h, 0x4b5157, 6); col.addCircle(p.x, p.z, 0.22, y - 1, y + h);
        for (const sg of [-1, 1]) {
          const ax = p.nx * sg * 2.4, az = p.nz * sg * 2.4;
          if (!inst) B.box(p.x + ax / 2, y + h, p.z + az / 2, 2.4, 0.12, 0.12, 0x4b5157, Math.atan2(ax, az) + Math.PI / 2);
          G.box(p.x + ax, y + h - 0.1, p.z + az, 0.7, 0.14, 0.4, 0xfff3c4, ry);
          if (!d.base) G.lamps?.add({ x: p.x + ax, y: y + h - 0.3, z: p.z + az, color: 0xffe2a8, intensity: 70, range: 20, onAt: 0.05, size: 3.2 });   // (the expressway's median lamps join the lamp pool)
        }
      }
    }
}

export function buildRoadDress(ctx) {
  const { col, scene } = ctx, B = ctx.b.bridge, G = ctx.glow, soup = new Soup(), top = new Soup();
  const onGround = (lift = 0) => (x, z) => heightAt(x, z) + lift;
  const E = EXPRESSWAY, ET = E.tunnel;

  // ---------------------------------------------------------------- divided roads
  const divided = [];
  const route = (id) => ROUTES.find((r) => r.id === id);
  for (const id of ['highway2-a', 'highway2-b']) { const r = route(id); if (r) divided.push({ spec: HWY4, id, pts: r.pts, yFn: (x, z) => heightAt(x, z) }); }
  { const br = HIGHWAY2.bridge?.b; if (br) { const hl = br.length / 2, a = [br.x - br.dirx * hl, br.z - br.dirz * hl], b = [br.x + br.dirx * hl, br.z + br.dirz * hl]; divided.push({ spec: HWY4, id: 'highway2-bridge', pts: [a, [br.x, br.z], b], yFn: (x, z) => bridgeSurface(br, Math.min(br.length, Math.max(0, (x - br.x) * br.dirx + (z - br.z) * br.dirz + hl))), bridge: true }); } }
  divided.push({ spec: EXP6, id: 'expressway', pts: E.pts.slice(0, E.iT + 1), yFn: (x, z) => bridgeDeckY(x, z) ?? heightAt(x, z), junctions: E.junctions });
  divided.push({ spec: EXP6, id: 'expressway-tunnel', pts: E.pts.slice(E.iT, E.iEnd + 1), yFn: () => ET.y, tunnel: true });

  for (const d of divided) dressDivided(ctx, d, soup, top);

  // ---------------------------------------------------------------- the rest of the asphalt roads: centre line and edge lines
  const MARKED = /^(ringA|ringB|ringC|perimeter|branch|ramp|hub-avenue)/;
  for (const r of ROUTES) {
    if (!r.id || !MARKED.test(r.id) || r.kind === 'rail' || r.spec) continue;
    const L = Line(r.pts, onGround(0)), hw = r.hw;
    if (L.len < 20) continue;
    ribbon(soup, L, -(hw - 0.3), -(hw - 0.45), WHITE, 0.115); ribbon(soup, L, hw - 0.45, hw - 0.3, WHITE, 0.115);   // edge lines
    if (!r.oneWay) ribbon(soup, L, -0.07, 0.07, YELLOW, 0.115, { dash: 4, gap: 6 });                                                    // a dashed yellow centre line
  }

  // ---------------------------------------------------------------- gantries: overhead signs over the divided roads
  const gantry = (L, a, S, lines, bg) => {
    const p = L.at(a), y = p.y, ry = Math.atan2(p.tx, p.tz), span = S.half + 0.6;
    for (const sg of [-1, 1]) { const x = p.x + p.nx * sg * span, z = p.z + p.nz * sg * span; B.box(x, y + 3.4, z, 0.5, 6.8, 0.5, 0x6f7a84); col.addBox(x, z, 0.3, 0.3, 0, y - 1, y + 6.8); }
    B.box(p.x, y + 6.8, p.z, span * 2 + 0.6, 0.5, 0.5, 0x6f7a84, ry + Math.PI / 2);
    const m = signMesh(lines, Math.min(span * 1.3, 15), 2.6, { w: 1024, h: 260, bg, border: '#ffffff' }); m.position.set(p.x - p.tx * 0.35, y + 5.2, p.z - p.tz * 0.35); m.rotation.y = ry + Math.PI; scene.add(m);
    const m2 = signMesh(lines, Math.min(span * 1.3, 15), 2.6, { w: 1024, h: 260, bg, border: '#ffffff' }); m2.position.set(p.x + p.tx * 0.35, y + 5.2, p.z + p.tz * 0.35); m2.rotation.y = ry; scene.add(m2);
    for (const sg of [-1, 1]) for (const fw of [-1, 1]) {            // lit gantry signs: a lamp over each end of the sign, both faces (a bulb on the beam + a pooled lamp)
      const lx = p.x + p.nx * sg * span * 0.42 + p.tx * fw * 1.4, lz = p.z + p.nz * sg * span * 0.42 + p.tz * fw * 1.4;
      G.box(lx, y + 7.2, lz, 0.4, 0.14, 0.4, 0xfff3c4, ry); G.lamps?.add({ x: lx, y: y + 7.0, z: lz, color: 0xfff1d0, intensity: 30, range: 12, onAt: 0.05, size: 1.8, prio: 1.9 });
    }
  };
  { const d = divided.find((q) => q.id === 'expressway'); if (d) {
    gantry(d.line, 160, EXP6, [{ text: 'EXPRESSWAY  NORTH', size: 120, color: '#ffffff' }, { text: 'HIGHLANDS TUNNEL', size: 70, color: '#ffe14a' }], '#0f6b3a');
    gantry(d.line, d.line.len * 0.4, EXP6, [{ text: 'CITY 1  ·  BRANCH ROAD', size: 100, color: '#ffffff' }, { text: 'EXIT 2 KM', size: 70, color: '#ffe14a' }], '#0f6b3a');
    gantry(d.line, d.line.len - 110, EXP6, [{ text: 'HIGHLANDS TUNNEL', size: 120, color: '#ffffff' }, { text: 'HEADLIGHTS ON  ·  NO OVERTAKING', size: 56, color: '#ffe14a' }], '#0f6b3a');
  } }
  { const d = divided.find((q) => q.id === 'highway2-a'); if (d) gantry(d.line, 60, HWY4, [{ text: 'HIGHWAY  EAST', size: 120, color: '#ffffff' }, { text: 'GUWAHATI', size: 80, color: '#ffe14a' }], '#0f6b3a'); }
  { const d = divided.find((q) => q.id === 'highway2-b'); if (d) gantry(d.line, 60, HWY4, [{ text: 'HIGHWAY  WEST', size: 120, color: '#ffffff' }, { text: 'CITY 1', size: 80, color: '#ffe14a' }], '#0f6b3a'); }

  Object.assign(TUNNEL_PORTAL, buildTunnel(ctx, ET));

  const dress = soup.mesh(-4), barriers = top.mesh(0);
  if (dress) scene.add(dress);
  if (barriers) { barriers.castShadow = true; scene.add(barriers); }
}
