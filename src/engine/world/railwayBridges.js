import { BRIDGES, ROUTES, NETWORK, lay, planThrough, roadSamples, joinDeadEnds, RIVER_BRIDGE_W } from './layout.js';
import { GRADE, fitRamp } from './bridgeProfile.js';
import { RAIL } from './railway.js';
import { planRoad, setExistingRoads } from './roadplan.js';
import { heightAt, waterLevelAt } from './terrain.js';
import { CITY2 } from '../config.js';
import { XS2, ZS2, RING2 } from './city2Grid.js';

/**
 * The station OVERBRIDGES: a covered walkway with a flight of steps at each end, over the tracks of the two big stations (City 1 and the Guwahati terminus).
 * They are real bridges: entries of BRIDGES (so the SHMS lists them, in the city whose centre is nearest), drawn and given deck colliders by roads.js,
 * but `ped` (people only: cars never use their deck, and the road graph does not count them). Their deck is 6.2 m above the rails (the train is 4.2 m tall).
 */
const NAMES = { city: 'CITY 1 STATION OVERBRIDGE', guwahati: 'GUWAHATI STATION OVERBRIDGE' };
export const STATION_BRIDGES = [];
export const FOOT_W = 4.4;   // the overbridge deck (was 3.2 m): 3.6 m clear between the parapets
export const FOOT_W2 = 7.2;  // the Guwahati (City 2) overbridge: wider for the bigger terminus crowds, 6.4 m clear between the parapets
for (const st of RAIL.stations) {
  const name = NAMES[st.id]; if (!name || BRIDGES.some((b) => b.station === st.id)) continue;
  const a = 8, cx = st.x + st.ux * a, cz = st.z + st.uz * a;                                  // beside the roof posts and benches, clear of the station building
  // a 14 m level span over the track and platform, then a long gentle ramp down to the ground at each end (the gentlest of 12 / 14 / 15 % that lands on dry ground, ended by a vertical
  // curve). Each ramp is the shortest one that reaches the ground where it lands (the ground can fall away: a longer ramp lands lower), so the two may differ; the span stays over the track.
  const h = st.y + 5.8, span = 14, F = span / 2, landing = (sg, R) => { const x = cx + st.nx * sg * (F + R), z = cz + st.nz * sg * (F + R); return { g: heightAt(x, z), dry: heightAt(x, z) > waterLevelAt(x, z) + 0.5 }; };
  const rampFor = (sg) => {
    for (const grade of [0.12, 0.14, GRADE.footMax]) for (let R = 20; R <= 110; R++) { const q = landing(sg, R); if (q.dry && fitRamp(h - q.g, grade, 20) <= R) return { R, grade }; }
    return { R: 110, grade: GRADE.footMax };
  };
  const ra = rampFor(-1), rb = rampFor(1), len = span + ra.R + rb.R, shift = (ra.R - rb.R) / 2;   // (the span's centre is at the track: the bridge's own centre is shifted by (ra - rb) / 2 towards the A end's opposite)
  const b = { kind: 'road', ped: true, station: st.id, label: name, x: cx - st.nx * shift, z: cz - st.nz * shift, dirx: st.nx, dirz: st.nz, length: len, width: st.id === 'guwahati' ? FOOT_W2 : FOOT_W, h, ramp: Math.max(ra.R, rb.R), rampA: ra.R, rampB: rb.R };
  BRIDGES.push(b); STATION_BRIDGES.push(b);
}
/** a bridge never ends in the open: each end gets a paved approach road to the nearest road (a bridge head is where roads meet it) */
export function connectBridgeEnds(b, tag) {
  const hl = b.length / 2;
  for (const sg of [-1, 1]) {
    const ex = b.x + b.dirx * hl * sg, ez = b.z + b.dirz * hl * sg;
    let best = null;
    for (const r of ROUTES) { if (r.kind === 'rail' || r.id === `${tag}-${sg}`) continue; for (let i = 0; i < r.samples.length; i += 2) { const d = Math.hypot(r.samples[i] - ex, r.samples[i + 1] - ez); if (d > 6 && (!best || d < best.d)) best = { d, x: r.samples[i], z: r.samples[i + 1] }; } }
    if (!best || best.d < 8) continue;
    setExistingRoads(roadSamples());
    const p = planRoad(ex, ez, best.x, best.z) ?? planRoad(ex, ez, best.x, best.z, { slope: 0.42, free: 60 }) ?? planRoad(ex, ez, best.x, best.z, { slope: 0.7, free: 150 }) ?? planRoad(ex, ez, best.x, best.z, { slope: 1.0, free: 400 });
    if (p) lay([[ex, ez], ...p.slice(1)], `${tag}-${sg}`, { width: 5, kind: 'street' }); else NETWORK.failures.push(`${tag}: no land route from the bridge end`);
  }
}
for (const b of STATION_BRIDGES) connectBridgeEnds(b, `approach-${b.station}`);

// Guwahati's North Road: it leaves the northern boundary street and crosses the railway on a FLYOVER (the rail runs on an embankment across its way:
  // a road at ground level would cross the tracks). The crossing is the straight, dry, gentle one nearest to the town; the deck is 8 m above the rails with 55 m ramps (the deck is 11 m wide: a 7 m road and its shoulders).
const USED = [];
function flyover({ id, label, start, x0, x1 }) {
  {
    const rail = []; for (let s = 0; s < RAIL.len; s += 3) { const q = RAIL.sample(s); rail.push([q.x, q.z, q.y]); }
    let best = null;
    for (let X = x0; X <= x1; X += 4) if (USED.every((u) => Math.abs(u - X) > 45)) for (let i = 1; i < rail.length; i++) {
      const a = rail[i - 1], b = rail[i]; if ((a[0] - X) * (b[0] - X) >= 0 || a[1] > -300 || a[1] < -700) continue;
      const t = (X - a[0]) / (b[0] - a[0]), cz = a[1] + t * (b[1] - a[1]), cy = a[2] + t * (b[2] - a[2]), h = cy + 8;
      let wet = false; for (let d = -75; d <= 75; d += 5) if (heightAt(X, cz + d) < waterLevelAt(X, cz + d) + 0.5) wet = true; if (wet) continue;
      const sl = Math.max(Math.abs(h - heightAt(X, cz + 75)), Math.abs(h - heightAt(X, cz - 75))) / 55 + Math.hypot(X - CITY2.x, cz - CITY2.z) * 0.0004;
      if (!best || sl < best.sl) best = { X, cz, cy, h, sl };
    }
    if (best) {
      const { X, cz, h } = best, A = [X, cz + 75], B2 = [X, cz - 75], S0 = start[0], S1 = start[1];
      const hilly = (p, q, tag) => { setExistingRoads(roadSamples()); const r = planRoad(p[0], p[1], q[0], q[1]) ?? planRoad(p[0], p[1], q[0], q[1], { slope: 0.42, free: 60 }) ?? planRoad(p[0], p[1], q[0], q[1], { slope: 0.7, free: 150 }) ?? planRoad(p[0], p[1], q[0], q[1], { slope: 1.0, free: 400 }); if (!r) NETWORK.failures.push(`${tag}: no land route`); return r; };   // (the ground round the railway is hilly: a steeper road rather than none)
      const a = hilly(S1, A, `${id} (to the flyover)`), c = hilly(B2, [X, B2[1] - 100], `${id} (beyond the flyover)`);
      if (a && c) {
        const pts = [S0, S1, ...a.slice(1), B2, ...c.slice(1)], r = lay(pts, id, { kind: 'street' });
        BRIDGES.push({ kind: 'road', flyover: true, over: 'rail', routeId: r.id, label, x: X, z: cz, dirx: 0, dirz: -1, length: 150, width: RIVER_BRIDGE_W, h, ramp: 55, clear: 7 });
        USED.push(X); joinDeadEnds();                                                                  // (the far end joins the nearest road)
      }
    }
  }
}
flyover({ id: 'guwahati-north-road', label: 'GUWAHATI NORTH FLYOVER', start: [[XS2[2], CITY2.z - 125], [XS2[2], CITY2.z - 176]], x0: 500, x1: 700 });
flyover({ id: 'guwahati-west-road', label: 'GUWAHATI WEST FLYOVER', start: [[RING2[1][0], RING2[1][1]], [RING2[1][0] - 10, RING2[1][1] - 55]], x0: 470, x1: 640 });
