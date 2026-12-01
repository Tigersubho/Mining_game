import { RAIL, DS } from './railway.js';
import { addSeat } from './seats.js';
import { heightAt, waterLevelAt } from './terrain.js';
import { signMesh } from './textures.js';
import { addKeepOut } from './keepout.js';
import { porchLight } from './cityLights.js';
import { CELL } from './roadAtlas.js';
import * as THREE from 'three';
import { vcModel } from './vcModels.js';

/**
 * Draws the railway (world/railway.js is the plan): ballast, sleepers and rails, the two river bridges, the two tunnel portals, the three
 * stations, and the jungle village beside its halt. Everything is low-poly boxes in the shared batches.
 */
const BALLAST = 0x6f6a62, SLEEPER = 0x4a3a28, STEEL = 0x9aa1a8, CONC = 0xb9b6ae, DARKC = 0x3d4148;
export const RAIL_TOP = 0.36;     // the rail head above the bed
export const PLATFORM = { offset: 1.95, width: 4.4, height: 0.65 };

/** a point on a station, `a` metres along the line from its middle and `l` metres out to the platform side */
export const onStation = (st, a, l) => ({ x: st.x + st.ux * a + st.nx * st.side * l, z: st.z + st.uz * a + st.nz * st.side * l });

/** the jungle village: a clearing beside the halt (pure data, so the villagers and the tests can use it) */
export const VILLAGE = (() => {
  const st = RAIL.stations[1], c = onStation(st, 0, 50), huts = [];
  for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2 + 0.3, r = 13 + (k % 3) * 5, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r; huts.push({ x, z, ry: Math.atan2(c.x - x, c.z - z), w: 4.2 + (k % 2) * 0.8, d: 3.6, color: [0x7a5a38, 0x8a6a45, 0x6d4f30][k % 3] }); }
  return { x: c.x, z: c.z, y: heightAt(c.x, c.z), huts, station: st };
})();
addKeepOut(VILLAGE.x, VILLAGE.z, 46);

export function buildRailway(ctx) {
  const B = ctx.b.rail, G = ctx.glow, S = ctx.shop ?? ctx.glow, LP = ctx.lamps, col = ctx.col, scene = ctx.scene, P = RAIL.pts, H = RAIL.h, n = RAIL.n;
  // ---- the track: a gravel ballast bed (the road atlas gravel texture, with shoulders), a wooden sleeper every 1.33 m with tie plates, and two steel rails
  //      (foot, web, head) -- the rail head stays at RAIL_TOP above the bed. Ballast, bridge decks, tunnel faces and platforms go in `ctx.b.railBed` (one textured road material).
  const BED = ctx.b.railBed ?? B, plate = new THREE.PlaneGeometry(0.3, 0.36).rotateX(-Math.PI / 2), WOODS = [0x4a3a28, 0x3f3022, 0x57452f, 0x6a5a48, 0x35291d];
  BED.cell = CELL.GRAVEL;
  for (let i = 0; i < n - 1; i++) {
    const [x0, z0] = P[i], [x1, z1] = P[i + 1], len = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / len, dz = (z1 - z0) / len, ry = Math.atan2(dx, dz);
    const y0 = H[i], y1 = H[i + 1], slope = -Math.atan2(y1 - y0, len), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, my = (y0 + y1) / 2, bridge = RAIL.onBridge(i * DS);
    if (!bridge) { BED.box(mx, my + 0.12, mz, 3.1, 0.3, len + 0.1, BALLAST, ry, slope); for (const s of [-1, 1]) BED.box(mx - dz * s * 1.78, my + 0.07, mz + dx * s * 1.78, 0.75, 0.16, len + 0.1, BALLAST, ry, slope, s * 0.5); }   // (the shoulders slope away)
    for (const s of [-0.72, 0.72]) {
      const rx = mx - dz * s, rz = mz + dx * s;
      B.box(rx, my + 0.3, rz, 0.05, 0.05, len + 0.05, STEEL, ry, slope);                                   // the web
      B.box(rx, my + 0.345, rz, 0.085, 0.05, len + 0.05, 0xb4bac0, ry, slope);                             // the head (top = RAIL_TOP + 0.01)
      B.box(rx, my + 0.283, rz, 0.15, 0.03, len + 0.05, 0x6d7278, ry, slope);                              // the foot
    }
    for (let t = 0.5; t < len; t += 1.33) {
      const f = t / len, x = x0 + dx * t, z = z0 + dz * t, y = y0 + (y1 - y0) * f, k = (i * 7 + Math.round(t * 3)) % WOODS.length;
      B.box(x, y + 0.22, z, 2.6, 0.12, 0.24, WOODS[k], ry + (k % 2 ? 0.012 : -0.012), slope);              // a wooden sleeper (each its own shade and slightly out of square)
      for (const s of [-0.72, 0.72]) B.geo(plate.clone(), x - dz * s, y + 0.283, z + dx * s, 0x2b2d30, ry, slope);   // the tie plate under each rail
    }
  }
  // ---- trackside: a telegraph pole every 48 m on the left of the line (not at stations, bridges, tunnels) with a cross-arm, two insulators and a sagging wire to the next pole
  { const POLE_S = 48, wire = (a, c, color) => { const dx = c.x - a.x, dy = c.y - a.y, dz = c.z - a.z, len = Math.hypot(dx, dy, dz); B.box((a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2, 0.025, 0.025, len, color, Math.atan2(dx, dz), -Math.atan2(dy, Math.hypot(dx, dz))); }; let prev = null;
    for (let s = 40; s < RAIL.len - 20; s += POLE_S) {
      const q = RAIL.sample(s), nx = -q.uz, nz = q.ux, x = q.x + nx * 3.6, z = q.z + nz * 3.6, ground = heightAt(x, z), top = Math.max(q.y, ground) + 6.2, ry = Math.atan2(q.ux, q.uz);
      const skip = RAIL.onBridge(s) || RAIL.inTunnel(s) || RAIL.stations.some((st) => Math.abs(s - st.s) < st.half + 12) || RAIL.tunnels.some((tn) => Math.abs(s - tn.portalA) < 30 || Math.abs(s - tn.portalB) < 30);
      if (skip) { prev = null; continue; }
      B.cyl(x, (ground - 0.3 + top) / 2, z, 0.09, 0.13, top - ground + 0.3, 0x5a4630, 6);
      B.box(x, top - 0.45, z, 1.3, 0.09, 0.09, 0x4a3a28, ry);                                              // the cross-arm (across the line)
      const here = [-0.55, 0.55].map((o) => { const ix = x + q.uz * o, iz = z - q.ux * o; B.cyl(ix, top - 0.32, iz, 0.03, 0.05, 0.16, 0x8fb0a8, 5); return { x: ix, y: top - 0.2, z: iz }; });
      if (prev) for (let k = 0; k < 2; k++) { const a = prev[k], c = here[k], m = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 - 0.5, z: (a.z + c.z) / 2 }; wire(a, m, 0x24272b); wire(m, c, 0x24272b); }
      prev = here;
    }
  }
  // ---- bridges: concrete deck with side girders and rails, piers down to the bed, a walkable deck collider
  for (const b of RAIL.bridges) {
    for (let i = b.i0; i < b.i1; i++) {
      const [x0, z0] = P[i], [x1, z1] = P[i + 1], len = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / len, dz = (z1 - z0) / len, ry = Math.atan2(dx, dz);
      const y0 = H[i], y1 = H[i + 1], slope = -Math.atan2(y1 - y0, len), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, my = (y0 + y1) / 2;
      BED.cell = CELL.CONCRETE; BED.box(mx, my + 0.05, mz, 4.4, 0.5, len + 0.08, CONC, ry, slope);
      for (const s of [-1, 1]) { B.box(mx - dz * s * 2.1, my + 0.75, mz + dx * s * 2.1, 0.12, 1.0, len + 0.08, STEEL, ry, slope); B.box(mx - dz * s * 2.1, my + 1.25, mz + dx * s * 2.1, 0.16, 0.1, len + 0.08, STEEL, ry, slope); }
      col.addDeck({ x: mx, z: mz, ux: dx, uz: dz, hl: len / 2, hw: 2.1, hA: y0 + 0.3, hB: y1 + 0.3 });
      if ((i - b.i0) % 3 === 0 && i > b.i0 + 1 && i < b.i1 - 1) { const bed = Math.min(heightAt(mx, mz), waterLevelAt(mx, mz) - 0.5), top = my - 0.2; B.box(mx, (bed + top) / 2, mz, 1.5, top - bed, 1.1, DARKC, ry); }
    }
    for (const i of [b.i0, b.i1]) { const [x, z] = P[i]; B.box(x, H[i] - 0.9, z, 5, 1.6, 1.6, DARKC); }
  }
  // ---- tunnel portals: a stone face with the black mouth in it, wing walls, a lintel; the train is swallowed by the dark
  for (const t of RAIL.tunnels) for (const [sPos, dir] of [[t.portalA, 1], [t.portalB, -1]]) {
    const p = RAIL.sample(sPos), ry = Math.atan2(p.ux, p.uz), nx = -p.uz, nz = p.ux, out = -dir, ox = p.ux * out, oz = p.uz * out, y = p.y;
    BED.cell = CELL.COBBLE; BED.box(p.x, y + 3.7, p.z, 15, 7.4, 0.9, 0x8a8880, ry);                                                   // the stone face
    B.box(p.x + ox * 0.5, y + 2.7, p.z + oz * 0.5, 4.5, 5.4, 0.9, 0x07080a, ry);                           // the mouth
    B.box(p.x + ox * 0.55, y + 5.7, p.z + oz * 0.55, 6.4, 0.7, 1.0, 0xa59f92, ry); for (const s of [-1, 1]) B.box(p.x + nx * s * 2.6 + ox * 0.55, y + 2.9, p.z + nz * s * 2.6 + oz * 0.55, 0.8, 5.8, 1.0, 0xa59f92, ry);
    for (const s of [-1, 1]) BED.box(p.x + nx * s * 8.2 + ox * 3, y + 1.8, p.z + nz * s * 8.2 + oz * 3, 0.8, 3.6, 7, 0x8a8880, ry);          // wing walls
    col.addBox(p.x, p.z, 7.5, 0.5, -ry, y - 0.5, y + 7.4);
    for (const s of [-1, 1]) { const lx = p.x + nx * s * 3.4 + ox * 0.9, lz = p.z + nz * s * 3.4 + oz * 0.9; B.box(lx, y + 4.3, lz, 0.14, 0.14, 0.5, DARKC, ry); G.box(lx, y + 4.15, lz, 0.4, 0.2, 0.4, 0xffe2a8); LP?.add({ x: lx, y: y + 4.05, z: lz, color: 0xffd9a0, intensity: 45, range: 15, onAt: 0.05, size: 3, prio: 1.3 }); }   // a lamp each side of the mouth
    const nm = signMesh([{ text: t === RAIL.tunnels[0] ? 'TUNNEL 1' : 'TUNNEL 2', size: 90, color: '#ffffff' }], 3.2, 0.7, { w: 1024, h: 224, bg: '#2a2f38' }); nm.position.set(p.x + ox * 1.05, y + 6.6, p.z + oz * 1.05); nm.rotation.y = Math.atan2(ox, oz); scene.add(nm);
  }
  // ---- buffer stops at both ends of the line
  for (const sPos of [0, RAIL.len - 3]) { const p = RAIL.sample(sPos), ry = Math.atan2(p.ux, p.uz); B.box(p.x, p.y + 0.8, p.z, 3.2, 1.2, 0.5, 0xc2531b, ry); B.box(p.x, p.y + 0.4, p.z, 0.5, 0.8, 0.5, DARKC, ry); for (const s of [-1, 1]) B.box(p.x - p.uz * s * 0.8, p.y + 0.9, p.z + p.ux * s * 0.8, 0.5, 0.3, 0.6, STEEL, ry); }

  // ---- the stations
  RAIL.stations.forEach((st, k) => {
    const ry = Math.atan2(st.ux, st.uz), look = [{ roof: 0x2b6f88, wall: 0xd9d6cc, trim: 0x2f3640, post: 0x2f3640 }, { roof: 0xb8963a, wall: 0x8a6a45, trim: 0x5a3a20, post: 0x5a3a20 }, { roof: 0xa04a30, wall: 0xb5693f, trim: 0x4a2a1a, post: 0x2a2a2a }][k];
    const at = (a, l) => onStation(st, a, l), half = st.half, pl = PLATFORM, lc = pl.offset + pl.width / 2;
    const c = at(0, lc);
    BED.cell = CELL.PAVING; BED.box(c.x, st.y + pl.height / 2, c.z, pl.width, pl.height, half * 2, 0xc9c6be, ry); col.addBox(c.x, c.z, pl.width / 2, half, -ry, st.y - 0.2, st.y + pl.height);
    const e = at(0, pl.offset + 0.12); B.box(e.x, st.y + pl.height + 0.01, e.z, 0.24, 0.03, half * 2, 0xf2c230, ry);                  // the yellow edge line
    for (let a = -half + 4; a <= half - 4; a += 11) { const q = at(a, lc + 1.2); B.cyl(q.x, st.y + 1.9, q.z, 0.1, 0.1, 3.0, look.post, 6); col.addCircle(q.x, q.z, 0.14, st.y - 0.2, st.y + 3.5); }   // (the roof posts are solid)
    const roof = at(0, lc + 1.0); B.box(roof.x, st.y + 3.45, roof.z, 4.0, 0.22, half * 1.6, look.roof, ry); B.box(roof.x, st.y + 3.6, roof.z, 4.4, 0.1, half * 1.6 + 0.6, look.trim, ry);
    col.addBox(roof.x, roof.z, 2.2, half * 0.8 + 0.3, -ry, st.y + 3.3, st.y + 3.68);                                  // the platform roof: a helicopter, or a jumper from above, lands on it instead of passing through
    { const fa = at(0, lc - 1.05); B.box(fa.x, st.y + 3.3, fa.z, 0.12, 0.42, half * 1.6 + 0.6, look.trim, ry);                      // the canopy: a fascia board on the track edge,
      for (let a = -half * 0.8; a <= half * 0.8; a += 1.6) { const q = at(a, lc + 1.0); B.box(q.x, st.y + 3.7, q.z, 4.1, 0.06, 0.1, look.trim, ry); }   // corrugation ribs on the roof,
      for (let a = -half + 4; a <= half - 4; a += 11) { const q = at(a, lc + 1.2), br = at(a, lc + 0.2), pl2 = at(a, lc + 1.2); B.box(br.x, st.y + 3.2, br.z, 2.0, 0.1, 0.12, look.post, ry + Math.PI / 2); B.box(pl2.x, st.y + 0.62, pl2.z, 0.42, 0.24, 0.42, CONC, ry); void q; } }   // a cross beam on each post and a concrete foot
    for (let a = -half + 6; a <= half - 6; a += 12) { const q = at(a, lc + 1.3); for (const o of [-0.5, 0.5]) addSeat(q.x + st.ux * o, q.z + st.uz * o, st.y + pl.height, Math.atan2(-st.nx * st.side, -st.nz * st.side), 0.5); B.box(q.x, st.y + 1.1, q.z, 0.5, 0.1, 1.9, 0x6b4a2b, ry); B.box(q.x + st.nx * st.side * 0.3, st.y + 1.45, q.z + st.nz * st.side * 0.3, 0.1, 0.7, 1.9, 0x6b4a2b, ry); col.addBox(q.x, q.z, 0.3, 0.95, -ry, st.y + 0.05, st.y + 1.2); }   // benches
    for (const a of [-half + 3, 0, half - 3]) { const q = at(a, pl.offset + 0.6); B.cyl(q.x, st.y + 2.35, q.z, 0.06, 0.08, 3.4, 0x2b2f35, 6); col.addCircle(q.x, q.z, 0.1, st.y - 0.2, st.y + 4.2); G.box(q.x, st.y + 4.1, q.z, 0.5, 0.14, 0.5, 0xfff1c0); LP?.add({ x: q.x, y: st.y + 3.95, z: q.z, color: 0xffe9b8, intensity: 60, range: 15, onAt: 0.05, size: 3 }); }   // lamps (and their pooled light)
    for (const a of [-half + 6, half - 6]) { const q = at(a, pl.offset + pl.width - 0.5), sg = signMesh([{ text: st.name, size: 118, color: '#ffffff' }, { text: ['CITY 1  ·  GUWAHATI', 'HALT', 'TERMINUS'][k], size: 46, color: '#ffd24a' }], 3.2, 0.9, { w: 1024, h: 288, bg: ['#1d5f9a', '#2f5a34', '#8a2f2f'][k] }); sg.position.set(q.x, st.y + 2.5, q.z); sg.rotation.y = Math.atan2(-st.nx * st.side, -st.nz * st.side); scene.add(sg); B.cyl(q.x, st.y + 1.2, q.z, 0.05, 0.05, 2.4, look.post, 5);
      for (const sd of [-1.4, 1.4]) { const lx = q.x + st.ux * sd, lz = q.z + st.uz * sd; B.box(lx, st.y + 3.05, lz, 0.1, 0.1, 0.1, look.post); G.box(lx, st.y + 3.0, lz, 0.22, 0.1, 0.22, 0xfff1c0); }
      porchLight(ctx, q.x - st.nx * st.side * 0.6, st.y + 2.9, q.z - st.nz * st.side * 0.6, { color: 0xfff1d0, intensity: 16, range: 8, size: 2.4, prio: 1.8, onAt: 0.06 }); }   // the sign is lit from above
    // the station building behind the platform
    const bd = at(-8, lc + 6.4), bw = k === 1 ? 6.5 : 10, bh = k === 1 ? 3.0 : 4.0;
    B.box(bd.x, st.y + bh / 2, bd.z, 5.0, bh, bw, look.wall, ry); col.addBox(bd.x, bd.z, 2.5, bw / 2, -ry, st.y - 0.5, st.y + bh + (k === 1 ? 0 : 0.4));         // (with the flat roof on top)
    if (k === 1) { col.addCircle(bd.x, bd.z, 2.6, st.y + bh - 0.1, st.y + bh + 1.9); B.cone(bd.x, st.y + bh + 1.0, bd.z, 5.4, 2.0, look.roof, 4, ry + Math.PI / 4); } else B.box(bd.x, st.y + bh + 0.2, bd.z, 5.6, 0.4, bw + 0.6, look.roof, ry);
    for (const s of [-1, 1]) { const w = at(-8 + s * 2.4, lc + 3.9); S.box(w.x, st.y + 2.0, w.z, 0.04, 1.2, 1.4, 0xffd98a, ry); B.box(w.x, st.y + 2.0, w.z, 0.03, 1.4, 1.6, look.trim, ry); }   // the ticket windows (in a frame): dark by day, lit at dusk
    { const wc = at(-8, lc + 3.7); porchLight(ctx, wc.x, st.y + 3.0, wc.z, { color: 0xffd9a0, intensity: 24, range: 10, size: 3, prio: 1.6, onAt: 0.06 });
      const ck = at(-8, lc + 3.9), hd = at(-8, lc + 3.8), cy = st.y + bh - 0.45;        // the clock over the door: a lit face and two dark hands
      S.box(ck.x, cy, ck.z, 0.12, 0.55, 0.55, 0xfff0c8, ry); B.box(hd.x, cy + 0.1, hd.z, 0.03, 0.2, 0.04, 0x20232a, ry); B.box(hd.x, cy, hd.z + st.uz * 0.0, 0.03, 0.04, 0.16, 0x20232a, ry); }
    const door = at(-8, lc + 3.88); B.box(door.x, st.y + 1.1, door.z, 0.1, 2.2, 1.3, 0x2a1a0e, ry);
    { const dc = at(-8, lc + 3.4), ch = at(-6.5, lc + 7.2), pl0 = at(-8, lc + 6.4);
      B.box(dc.x, st.y + 2.5, dc.z, 1.4, 0.1, 2.0, look.trim, ry + Math.PI / 2);                                  // the door canopy (a shallow hood on two posts)
      for (const s of [-1, 1]) { const q = at(-8 + s * 0.95, lc + 2.6); B.cyl(q.x, st.y + 1.3, q.z, 0.05, 0.05, 2.6, look.post, 5); }
      B.box(pl0.x, st.y + 0.22, pl0.z, 5.2, 0.44, bw + 0.2, CONC, ry);                                              // the plinth of the building
      if (k !== 1) B.box(ch.x, st.y + bh + 1.0, ch.z, 0.7, 1.6, 0.7, 0x7a4a36, ry); }                              // a chimney
  });

  // ---- the jungle village: huts with thatched roofs round a fire, a well, drying racks, a fence with a gate, a welcome sign
  const V = VILLAGE, st = V.station, vy = (x, z) => heightAt(x, z);
  const hutM = vcModel('village_hut'), wellM = vcModel('village_well'); let hutI = 0;
  for (const h of V.huts) {
    const y = vy(h.x, h.z);
    if (hutM) {                                                                                       // a round thatched hut (village_hut.glb): the door, window and lantern sit on its wall radius
      const R = 1.95, fx = Math.sin(h.ry), fz = Math.cos(h.ry), sx = Math.cos(h.ry), sz = -Math.sin(h.ry);
      B.addVc(hutM.body, h.x, y, h.z, h.ry, 1, 0.92 + (hutI++ % 3) * 0.06);
      B.box(h.x + fx * (R + 0.03), y + 1.0, h.z + fz * (R + 0.03), 1.0, 2.0, 0.08, 0x2a1a0e, h.ry); B.box(h.x + sx * (R + 0.02), y + 1.5, h.z + sz * (R + 0.02), 0.08, 0.7, 0.8, 0x14181d, h.ry);
      S.box(h.x + sx * (R + 0.07), y + 1.5, h.z + sz * (R + 0.07), 0.05, 0.55, 0.65, 0xffc070, h.ry);
    } else {
    B.box(h.x, y + 1.2, h.z, h.w, 2.4, h.d, h.color, h.ry); B.cone(h.x, y + 2.4 + 1.0, h.z, Math.max(h.w, h.d) * 0.82, 2.0, 0xb8963a, 4, h.ry + Math.PI / 4);
      B.box(h.x + Math.sin(h.ry) * (h.d / 2 + 0.02), y + 1.0, h.z + Math.cos(h.ry) * (h.d / 2 + 0.02), 1.0, 2.0, 0.08, 0x2a1a0e, h.ry); B.box(h.x + Math.cos(h.ry) * (h.w / 2 + 0.02), y + 1.5, h.z - Math.sin(h.ry) * (h.w / 2 + 0.02), 0.08, 0.7, 0.8, 0x14181d, h.ry);
      S.box(h.x + Math.cos(h.ry) * (h.w / 2 + 0.07), y + 1.5, h.z - Math.sin(h.ry) * (h.w / 2 + 0.07), 0.05, 0.55, 0.65, 0xffc070, h.ry);   // the window glows (a lit hut at dusk)
    }
    { const rr = hutM ? 2.45 : h.d / 2 + 0.5, lx = h.x + Math.sin(h.ry) * rr + Math.cos(h.ry) * 0.7, lz = h.z + Math.cos(h.ry) * rr - Math.sin(h.ry) * 0.7;
      B.cyl(lx, y + 0.9, lz, 0.04, 0.04, 1.8, 0x4a2f1b, 4); G.box(lx, y + 1.85, lz, 0.2, 0.26, 0.2, 0xffb050);      // a lantern on a post by the door
      LP?.add({ x: lx, y: y + 1.85, z: lz, color: 0xffb860, intensity: 18, range: 8, onAt: 0.06, size: 2, prio: 2, flick: 0.12 }); }
    col.addBox(h.x, h.z, h.w / 2, h.d / 2, -h.ry, y - 0.5, y + 2.4);
  }
  const fy = vy(V.x, V.z); for (let k = 0; k < 10; k++) { const a = (k / 10) * 6.283; B.box(V.x + Math.cos(a) * 1.1, fy + 0.2, V.z + Math.sin(a) * 1.1, 0.45, 0.4, 0.45, 0x7a7770); } B.box(V.x, fy + 0.15, V.z, 1.2, 0.3, 0.3, 0x4a2f1b, 0.6); B.box(V.x, fy + 0.15, V.z, 1.2, 0.3, 0.3, 0x4a2f1b, -0.6); B.box(V.x, fy + 0.4, V.z, 0.7, 0.2, 0.7, 0x2a1a10);
  LP?.add({ x: V.x, y: fy + 1.0, z: V.z, color: 0xff8a2a, intensity: 120, range: 24, onAt: 0.02, size: 6, prio: 0.7, flick: 0.28 });   // the fire: a flickering pooled light (the flame cones are drawn by agents/train.js)
  { const wx = V.x + 6, wz = V.z - 7, y = vy(wx, wz); if (wellM) B.addVc(wellM.body, wx, y, wz, 0.4); else { B.cyl(wx, y + 0.5, wz, 0.9, 0.9, 1.0, 0x7a7770, 10); B.cyl(wx, y + 0.45, wz, 0.65, 0.65, 1.02, 0x14405a, 10); for (const s of [-1, 1]) B.box(wx + s * 0.9, y + 1.5, wz, 0.12, 2.0, 0.12, 0x5a3a20); B.box(wx, y + 2.6, wz, 2.4, 0.15, 1.5, 0xb8963a); } col.addCircle(wx, wz, 1.0, y - 1, y + 1.2); }
  for (const [dx, dz] of [[-8, 9], [9, 7], [-11, -6]]) { const x = V.x + dx, z = V.z + dz, y = vy(x, z); for (const s of [-1, 1]) B.box(x + s * 1.3, y + 0.9, z, 0.12, 1.8, 0.12, 0x5a3a20); B.box(x, y + 1.7, z, 2.8, 0.1, 0.1, 0x5a3a20); B.box(x, y + 1.3, z, 2.4, 0.5, 0.05, 0xc9a96b); }
  for (let k = 0; k < 28; k++) { const a = (k / 28) * 6.283; if (Math.abs(Math.atan2(Math.sin(a - Math.atan2(st.z - V.z, st.x - V.x)), Math.cos(a - Math.atan2(st.z - V.z, st.x - V.x)))) < 0.22) continue; const x = V.x + Math.cos(a) * 31, z = V.z + Math.sin(a) * 31, y = vy(x, z); B.box(x, y + 0.7, z, 0.14, 1.4, 0.14, 0x5a3a20); B.box(x + Math.cos(a + 1.57) * 1.1, y + 1.0, z + Math.sin(a + 1.57) * 1.1, 0.06, 0.08, 2.4, 0x5a3a20, -a); }
  { const ga = Math.atan2(st.z - V.z, st.x - V.x), gx = V.x + Math.cos(ga) * 31, gz = V.z + Math.sin(ga) * 31, y = vy(gx, gz); for (const s of [-1, 1]) B.box(gx + Math.cos(ga + 1.57) * s * 2.2, y + 1.4, gz + Math.sin(ga + 1.57) * s * 2.2, 0.3, 2.8, 0.3, 0x4a2f1b); B.box(gx, y + 2.8, gz, 0.3, 0.3, 4.7, 0x4a2f1b, -ga + Math.PI / 2);
    const sg = signMesh([{ text: 'JUNGLE VILLAGE', size: 110, color: '#f6e2b0' }], 3.4, 0.8, { w: 1024, h: 241, bg: '#4a2f1b', border: '#c9a96b' }); sg.position.set(gx - Math.cos(ga) * 0.2, y + 2.4, gz - Math.sin(ga) * 0.2); sg.rotation.y = Math.atan2(-Math.cos(ga), -Math.sin(ga)); scene.add(sg); }
  for (let t = 4; t < 50; t += 2.2) { const q = onStation(st, 0, PLATFORM.offset + PLATFORM.width + t), y = vy(q.x, q.z); B.box(q.x, y + 0.02, q.z, 1.6, 0.05, 2.2, 0x8a6a45); }   // the dirt path from the halt to the village
  for (let k = 0; k < 6; k++) { const a = k * 1.07, x = V.x + Math.cos(a) * 8.5, z = V.z + Math.sin(a) * 8.5, y = vy(x, z); B.box(x, y + 0.45, z, 0.8, 0.9, 0.8, 0xa9894f); B.box(x, y + 0.95, z, 0.9, 0.1, 0.9, 0x6b4a2b); }                     // crates
}
