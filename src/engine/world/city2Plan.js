import { CITY2 } from '../config.js';
import { heightAt, waterLevelAt, riverS } from './terrain.js';
import { HIGHWAY2, nearRoad, BRIDGES } from './layout.js';
import { HWY4 } from './highways.js';

/**
 * The roadside along the highway from City 1 to City 2: hotels, motels, diners, shops and fuel stops, set a little back from the road
 * on dry, level ground and facing it. Pure geometry: planned once, from the real highway and the real terrain.
 */
const KINDS = {
  shop: { w: 14, d: 9, h: 5, names: ['GENERAL STORE', 'MINI MART', 'SOUVENIR SHOP', 'FARM SHOP'], colors: [0xc7b9a0, 0xa9c0b0, 0xd0b48a, 0xb8a58c], tags: ['rs_shop', 'rs_shop'] },
  diner: { w: 16, d: 10, h: 5.2, names: ['TRUCKERS REST DINER', 'ROAD GRILL', 'MILE 5 DINER', 'HIGHWAY CAFE'], colors: [0xb7593f, 0xc9803f, 0xa04a3a, 0xbf6a4a], tags: ['rs_diner', 'rs_diner'] },
  hotel: { w: 22, d: 11, h: 8, names: ['ROADSIDE INN', 'TWO CITIES HOTEL', 'HIGHWAY LODGE'], colors: [0xd8cdb8, 0xc9d3d8, 0xe0d3b8], tags: ['rs_hotel', 'rs_hotel'] },
  motel: { w: 30, d: 8, h: 4.6, names: ['HIGHWAY MOTEL', 'SLEEP EASY MOTEL'], colors: [0x9fb4b8, 0xb9a98c], tags: ['rs_hotel', 'rs_hotel'] },
  gas: { w: 16, d: 11, h: 4.4, names: ['FUEL STOP', 'ROADSIDE FUEL'], colors: [0xe8e4d8, 0xdad4c4], tags: ['rs_pump', 'rs_shop'] },
};
const ORDER = ['shop', 'diner', 'hotel', 'gas', 'diner', 'shop', 'motel', 'diner', 'shop', 'hotel', 'gas', 'shop'];
const HW = HWY4.half, CLEAR = 7;                // the highway's half width (the 4-lane divided road), and the gap between its edge and a building

const dry = (x, z) => heightAt(x, z) > waterLevelAt(x, z) + 1 && riverS(x, z) > 8;

/** points every `step` metres along a polyline, with the unit tangent */
function stations(pts, step = 5) {
  const out = []; let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [x0, z0] = pts[i - 1], [x1, z1] = pts[i], L = Math.hypot(x1 - x0, z1 - z0); if (L < 1e-6) continue;
    const tx = (x1 - x0) / L, tz = (z1 - z0) / L;
    for (let s = carry; s < L; s += step) out.push({ x: x0 + tx * s, z: z0 + tz * s, tx, tz });
    carry = ((carry - L) % step + step) % step;
  }
  return out;
}

let PLAN = null;
export function roadsidePlan() {
  if (PLAN) return PLAN;
  const items = [], patrol = [];
  const routes = [HIGHWAY2.a, HIGHWAY2.b].filter(Boolean);
  const st = routes.flatMap((r) => stations(r.pts).filter((p) => Math.hypot(p.x, p.z) > 250 && Math.hypot(p.x - CITY2.x, p.z - CITY2.z) > 225
    && !BRIDGES.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < b.length / 2 + 22)));
  const used = [];
  const fits = (p, side, k) => {
    const sx = -p.tz * side, sz = p.tx * side, off = HW + CLEAR + k.d / 2, cx = p.x + sx * off, cz = p.z + sz * off;
    if (used.some(([ux, uz, uw]) => Math.hypot(ux - cx, uz - cz) < (uw + k.w) / 2 + 3)) return null;
    const ry = Math.atan2(-sx, -sz), c = Math.cos(ry), s = Math.sin(ry);   // local +z faces the road
    let lo = 1e9, hi = -1e9, sum = 0, n = 0;
    for (const a of [-1, -0.5, 0, 0.5, 1]) for (const b of [-1, 0, 1]) {
      const lx = a * (k.w / 2 + 3), lz = b * (k.d / 2 + 3), x = cx + c * lx + s * lz, z = cz - s * lx + c * lz;   // (local x -> (cos, -sin), local z -> (sin, cos))
      if (!dry(x, z) || nearRoad(x, z) < (b > 0 ? 1.2 : 2.5)) return null;
      const h = heightAt(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); sum += h; n++;
    }
    if (hi - lo > 8.5) return null;
    return { cx, cz, ry, side: [sx, sz], y0: (lo + hi) / 2, lo, hi, road: [p.x, p.z], t: [p.tx, p.tz] };
  };
  ORDER.forEach((kind, i) => {
    const k = KINDS[kind], target = Math.floor(((i + 0.5) / ORDER.length) * st.length);
    for (let d = 0; d < 60; d++) for (const idx of d ? [target + d, target - d] : [target]) {
      const p = st[idx]; if (!p) continue;
      for (const side of [1, -1]) {
        const fit = fits(p, side, k);
        if (!fit) continue;
        const nth = items.filter((q) => q.kind === kind).length;
        const nx = -fit.side[0], nz = -fit.side[1];                                  // toward the road
        const front = k.tags.map((tag, j) => { const u = (j - (k.tags.length - 1) / 2) * Math.min(5, k.w * 0.3), lx = -nz, lz = nx; return { tag, x: fit.cx + nx * (k.d / 2 + 3.2) + lx * u, z: fit.cz + nz * (k.d / 2 + 3.2) + lz * u }; });
        items.push({ id: `rs-${i}`, kind, name: k.names[nth % k.names.length], w: k.w, d: k.d, h: k.h, color: k.colors[nth % k.colors.length], n: [nx, nz], ...fit, front });
        used.push([fit.cx, fit.cz, k.w]);
        return;
      }
    }
  });
  // the road crew's stretch of shoulder: the longest run of free, dry shoulder (a chain of walk nodes beside the highway, up to ~120 m)
  {
    const free = (p, side) => { const x = p.x - p.tz * (HW + 1.6) * side, z = p.z + p.tx * (HW + 1.6) * side; return dry(x, z) && !items.some((q) => Math.hypot(q.cx - x, q.cz - z) < q.w / 2 + 7) ? [x, z] : null; };
    let best = [];
    for (const side of [1, -1]) {
      let run = [];
      for (let i = 0; i < st.length; i += 3) { const q = free(st[i], side); if (q && (!run.length || Math.hypot(q[0] - run.at(-1)[0], q[1] - run.at(-1)[1]) < 20)) run.push(q); else { run = q ? [q] : []; } if (run.length > best.length) best = run.slice(); }
    }
    patrol.push(...best.slice(0, 9));
  }
  return (PLAN = { items, patrol });
}
