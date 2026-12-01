import * as THREE from 'three';
import { BED_Y } from '../config.js';
import { heightAt } from './terrain.js';
import { BRIDGES, ROUTES, bridgeRamps, bridgeSurface } from './layout.js';
import { segmentStops } from './bridgeProfile.js';
import { lamp } from './props.js';
import { slabGeo } from './structures.js';
import { getRoadMaterial, setRoadAttrs, routeCell, CELL } from './roadAtlas.js';

/** all dirt trails / haul roads / connector streets as one terrain-hugging ribbon mesh */
export function buildRouteMesh() {
  // overlapping roads of different kinds (a gravel haul road across asphalt) sit at the same height: one mesh per kind, each with its own depth offset, so the upper kind always wins (no sawtooth z-fighting)
  const group = new THREE.Group(), rank = (r) => { const c = routeCell(r); return c === CELL.ASPHALT ? 2 : c === CELL.GRAVEL ? 1 : 0; };
  for (let k = 0; k < 3; k++) { const rs = ROUTES.filter((r) => rank(r) === k); if (rs.length) group.add(routeMesh(rs, -2 - k)); }
  return group;
}
function routeMesh(routes, offset) {
  // Every road is a ribbon laid just above the ground. The ground is a 2 m grid, so a ribbon sampled coarsely lets the terrain poke through between samples: the ribbon is
  // sampled every 2 m along the road and at five points across it, each lifted 10 cm above the ground there, so it follows the ground's shape and stays on top.
  const pos = [], col = [], cells = [], idx = [], ACROSS = [-1, -0.5, 0, 0.5, 1], LIFT = 0.1, STEP = 2;
  const c = new THREE.Color();
  let base = 0;
  for (const r of routes) {
    const dense = [r.pts[0]];
    for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], b = r.pts[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP)); for (let k = 1; k <= n; k++) dense.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); }
    c.set(r.color);
    const cell = routeCell(r);
    for (let i = 0; i < dense.length; i++) {
      const a = dense[Math.max(0, i - 2)], b = dense[Math.min(dense.length - 1, i + 2)];
      let tx = b[0] - a[0], tz = b[1] - a[1];
      const L = Math.hypot(tx, tz) || 1;
      tx /= L; tz /= L;
      const nx = -tz, nz = tx;
      for (const f of ACROSS) {
        const x = dense[i][0] + nx * r.hw * f, z = dense[i][1] + nz * r.hw * f;
        pos.push(x, heightAt(x, z) + LIFT, z);
        const edge = Math.abs(f) === 1 ? 0.92 : 1;
        col.push(c.r * edge, c.g * edge, c.b * edge); cells.push(cell);
      }
      if (i < dense.length - 1) {
        const k = base + i * 5;
        for (let q = 0; q < 4; q++) idx.push(k + q, k + q + 1, k + q + 5, k + q + 1, k + q + 6, k + q + 5);
      }
    }
    base += dense.length * 5;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // ensure up-facing normals regardless of winding
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  setRoadAttrs(g, (i) => cells[i]);                    // world-metre uv + the atlas cell (asphalt / gravel / dirt by the route)
  const mesh = new THREE.Mesh(g, getRoadMaterial({ offset }));
  mesh.receiveShadow = true;
  return mesh;
}

/** the 3 hub bridges, the river / ring-road bridges, the flyovers and the station overbridges: decks in short straight pieces that follow the approach profile (bridgeProfile.js) */
export function buildBridges(ctx) {
  const { col } = ctx;
  const B = ctx.b.bridge, R = ctx.b.bridgeRoad ?? B;   // R: the road-material batch (textured decks / parapets); B when a context has none
  for (const br of BRIDGES) {
    const { x, z, dirx: dx, dirz: dz, length: L, width: W, h } = br;
    const hl = L / 2, [rA, rB] = bridgeRamps(br), yAt = (u) => bridgeSurface(br, u);
    const phi = Math.atan2(dz, dx), ry = -phi;
    const road = br.kind === 'road';
    const px = -dz, pz = dx; // perpendicular
    const stops = segmentStops(br);
    for (let k = 1; k < stops.length; k++) {
      const u0 = stops[k - 1], u1 = stops[k], t0 = u0 - hl, t1 = u1 - hl, h0 = yAt(u0), h1 = yAt(u1);
      const len = u1 - u0, tm = (t0 + t1) / 2;
      const cx = x + dx * tm, cz = z + dz * tm;
      const sx = x + dx * t0, sz = z + dz * t0;
      col.addDeck({ x: cx, z: cz, ux: dx, uz: dz, hl: len / 2, hw: W / 2, hA: h0, hB: h1 });
      const slope = Math.atan2(h1 - h0, len), rl = Math.hypot(len, h1 - h0) + 0.08;   // (a hair longer: the pieces overlap where the slope changes)
      if (road) {
        R.cell = CELL.CONCRETE; R.geo(slabGeo(len, W, h0 - 0.6, h1 - 0.6, 0.54), sx, 0, sz, 0x9c998f, ry);
        R.cell = CELL.ASPHALT; R.geo(slabGeo(len, W - 1.4, h0 - 0.06, h1 - 0.06, 0.06), sx, 0, sz, 0x3b3d42, ry);
      } else {
        B.geo(slabGeo(len, W, h0 - 0.35, h1 - 0.35, 0.35), sx, 0, sz, 0x8a6a45, ry);
      }
      for (const side of [-1, 1]) {
        const off = side * (W / 2 - 0.2);
        const mx = cx + px * off, mz = cz + pz * off;
        const lo = Math.min(h0, h1), hi = Math.max(h0, h1);
        if (road) {
          R.cell = CELL.CONCRETE;
          R.box(mx, (h0 + h1) / 2 + 0.55, mz, rl, 1.1, 0.4, 0xb9b6ac, ry, 0, slope);
          R.box(mx, (h0 + h1) / 2 + 1.12, mz, rl, 0.08, 0.5, 0x8e8b82, ry, 0, slope);
        } else {
          B.box(mx, (h0 + h1) / 2 + 1.1, mz, rl, 0.1, 0.12, 0x6b4a2b, ry, 0, slope);
          const n = Math.max(1, Math.round(len / 2));
          for (let q = 0; q <= n; q++) {
            const tt = t0 + (len * q) / n;
            const hh = h0 + ((h1 - h0) * q) / n;
            B.cyl(x + dx * tt + px * off, hh + 0.5, z + dz * tt + pz * off, 0.07, 0.07, 1.0, 0x6b4a2b, 5);
          }
        }
        col.addBox(mx, mz, len / 2, 0.2, phi, lo - 0.5, hi + 1.1);
      }
    }

    const ta = -hl + rA, tb = hl - rB, S = tb - ta, tc = (ta + tb) / 2;   // the level span: from t = ta to tb
    if (road) {
      // what holds the deck up (and what the SHMS instruments are bolted to): two pier bents with a cap beam and steel bearings, and steel edge girders
      const STEEL = 0x6c7d8c, CONC = 0xa8a59b;
      const bentOff = br.ped ? S / 2 + 0.3 : Math.max(S / 4, S / 2 - 4);   // (a footbridge's bents stand just outside the track and platform it spans)
      for (const tp of [tc - bentOff, tc + bentOff]) {
        const cx = x + dx * tp, cz = z + dz * tp, hh = yAt(tp + hl), bot = Math.min(heightAt(cx, cz), hh - 3) - 1.5, top = hh - 0.62;
        for (const side of [-1, 1]) {
          const ox = cx + px * side * (W / 2 - 1.2), oz = cz + pz * side * (W / 2 - 1.2);
          B.box(ox, (bot + top) / 2, oz, 0.9, top - bot, 0.9, CONC, ry);
          B.box(ox, hh - 0.82, oz, 1.2, 0.2, 1.2, STEEL, ry); // steel bearing plate
        }
        B.box(cx, hh - 0.72, cz, 1.3, 0.2, W - 0.6, CONC, ry); // cap beam
      }
      for (const side of [-1, 1]) B.box(x + dx * tc + px * side * (W / 2 + 0.05), h - 0.78, z + dz * tc + pz * side * (W / 2 + 0.05), S, 0.5, 0.3, STEEL, ry); // steel edge girder
    }
    if (road) {
      if (br.ped || W > 15) {   // (a footway has no lanes; the divided highway draws its own: only the level span carries the old centre dashes)
        for (let t = ta + 1.5; t < tb - 1; t += 5) B.box(x + dx * t, h + 0.02, z + dz * t, 2.4, 0.02, 0.2, 0xf2f2f2, ry);
      } else {
        for (let u = 4; u <= L - 4; u += 5) { const y0 = yAt(u - 1), y1 = yAt(u + 1); B.box(x + dx * (u - hl), (y0 + y1) / 2 + 0.02, z + dz * (u - hl), 2.4, 0.02, 0.2, 0xf2f2f2, ry, 0, Math.atan2(y1 - y0, 2)); }   // lane dashes follow the ramps too
      }
      if (br.ped) {
        // lamps along the whole footway, ramps included, alternate sides
        for (let u = 3, k = 0; u < L - 1; u += 14, k++) {
          const side = k % 2 ? 1 : -1, t = u - hl, lx = x + dx * t + px * side * (W / 2 - 0.5), lz = z + dz * t + pz * side * (W / 2 - 0.5);
          lamp(B, ctx.glow, col, lx, lz, yAt(u), { h: 4.4, arm: 1.0, ry: Math.atan2(-px * side, -pz * side) });
        }
      } else {
        for (let t = ta + 4; t <= tb - 3; t += 15) {
          for (const side of [-1, 1]) {
            const lx = x + dx * t + px * side * (W / 2 - 0.5), lz = z + dz * t + pz * side * (W / 2 - 0.5);
            lamp(B, ctx.glow, col, lx, lz, h, { h: 7, arm: 1.1, ry: Math.atan2(-px * side, -pz * side) });
          }
        }
      }
    } else {
      for (let t = ta + 0.4; t < tb; t += 0.9) {
        B.box(x + dx * t, h + 0.01, z + dz * t, 0.07, 0.02, W - 0.3, 0x5e4630, ry);
      }
      for (const t of [ta + 1, tb - 1]) {
        for (const side of [-1, 1]) {
          const lx = x + dx * t + px * side * (W / 2 - 0.2), lz = z + dz * t + pz * side * (W / 2 - 0.2);
          lamp(B, ctx.glow, col, lx, lz, h, { h: 3.0, arm: 0.0, ry: 0, color: 0x5a4632 });
        }
      }
    }

    // piers wherever the deck is over water / low ground (the ramps too: a long ramp stands on its piers, it is not a fill)
    for (let u = 4; u < L - 2; u += 8) {
      const t = u - hl;
      if (br.clear && Math.abs(t) < br.clear) continue;                      // (nothing stands on the rails under a flyover)
      if (br.ped && t > ta - 0.5 && t < tb + 0.5) continue;                  // (the footbridge span is carried by its bents, clear of the platform)
      const hh = yAt(u);
      for (const side of [-1, 1]) {
        const ox = x + dx * t + px * side * (W / 2 - 1), oz = z + dz * t + pz * side * (W / 2 - 1);
        const gh = heightAt(ox, oz);
        if (gh < hh - 1.2) {
          const top = hh - (road ? 0.6 : 0.35), bot = Math.min(gh, BED_Y) - 1;
          B.cyl(ox, (top + bot) / 2, oz, 0.55, 0.75, top - bot, road ? 0x9c998f : 0x7d7a70, 8);
          col.addCircle(ox, oz, 0.8, -10, top);
        }
      }
    }
  }
}
