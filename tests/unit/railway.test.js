import { describe, expect, it } from 'vitest';
import { RAIL, WAYPOINTS, MAX_GRADE, STATION_HALF } from '../../src/engine/world/railway.js';
import { heightAt, waterLevelAt, riverS } from '../../src/engine/world/terrain.js';
import { nearKeepOut } from '../../src/engine/world/keepout.js';
import { CORRIDORS, HILLS, TERRAIN_SIZE, WORLD_R } from '../../src/engine/config.js';
import { CITY2 } from '../../src/engine/config.js';

describe('the island is twice the area', () => {
  it('2380 m across (1.4 x the old 1700 m: 1.96x the area), with the rim at 1.4 x the old radius', () => {
    expect(TERRAIN_SIZE).toBe(2380); expect(WORLD_R).toBe(1090); expect(Math.round(((TERRAIN_SIZE / 1700) ** 2) * 100) / 100).toBeCloseTo(1.96, 2);
  });
});

describe('the railway: City 1 -> Jungle Village -> the outer edge (two tunnels) -> Guwahati', () => {
  const [city, village, gw] = RAIL.stations;
  it('has three stations in order, on dry level ground, with a flat platform zone', () => {
    expect(RAIL.stations.map((s) => s.id)).toEqual(['city', 'village', 'guwahati']); expect(city.s).toBeLessThan(village.s); expect(village.s).toBeLessThan(gw.s);
    for (const st of RAIL.stations) {
      for (let a = -STATION_HALF; a <= STATION_HALF; a += 4) { const p = RAIL.sample(st.s + a); expect(Math.abs(p.y - st.y), `${st.id} ${a}`).toBeLessThan(0.05); expect(heightAt(p.x, p.z), `${st.id} dry`).toBeGreaterThan(waterLevelAt(p.x, p.z) + 0.5); }
    }
  });
  it('the City 1 station is just outside the city; the Guwahati terminus is just south of the town; the jungle halt is in the jungle sector', () => {
    expect(Math.hypot(city.x - 0, city.z - 140)).toBeGreaterThan(200); expect(Math.hypot(city.x, city.z - 140)).toBeLessThan(330);
    expect(Math.hypot(gw.x - CITY2.x, gw.z - CITY2.z)).toBeGreaterThan(CITY2.half + 40); expect(Math.hypot(gw.x - CITY2.x, gw.z - CITY2.z)).toBeLessThan(CITY2.gate + 80);
    const ang = (Math.atan2(village.z, village.x) * 180) / Math.PI + 360; expect(ang % 360).toBeGreaterThan(190); expect(ang % 360).toBeLessThan(250);
    expect(RAIL.s.at(-1)).toBe(RAIL.len); expect(RAIL.len).toBeGreaterThan(2000);
  });
  it('never climbs more than 4.5%, never runs in water except on a bridge, and every bridge deck is clear of the water', () => {
    for (let i = 1; i < RAIL.n; i++) expect(Math.abs(RAIL.h[i] - RAIL.h[i - 1]) / RAIL.DS).toBeLessThanOrEqual(MAX_GRADE + 1e-6);
    for (let i = 0; i < RAIL.n; i++) { const [x, z] = RAIL.pts[i], t = RAIL.s[i]; if (RAIL.onBridge(t)) { expect(RAIL.h[i] - waterLevelAt(x, z), `bridge ${t}`).toBeGreaterThan(2.9); } else if (!RAIL.inTunnel(t)) expect(heightAt(x, z), `ground ${t}`).toBeGreaterThan(waterLevelAt(x, z) + 0.2); }
    expect(RAIL.bridges.length).toBeGreaterThanOrEqual(2); expect(RAIL.bridges.filter((b) => { const m = RAIL.sample((b.s0 + b.s1) / 2); return riverS(m.x, m.z) < 14; }).length).toBeGreaterThanOrEqual(2);   // both rivers
  });
  it('the open line sits on a graded bed: the terrain under the rails is within a metre of the track', () => {
    expect(CORRIDORS.length).toBeGreaterThan(40);
    for (let i = 0; i < RAIL.n; i++) { const t = RAIL.s[i]; if (RAIL.inTunnel(t) || RAIL.onBridge(t)) continue; expect(Math.abs(heightAt(RAIL.pts[i][0], RAIL.pts[i][1]) - RAIL.h[i]), `s ${t}`).toBeLessThan(1.2); }
  });
  it('two tunnels: a ridge always at least 5.8 m over the track between the portals, open cutting leading up to each portal', () => {
    expect(RAIL.tunnels).toHaveLength(2); expect(HILLS).toHaveLength(2);
    for (const t of RAIL.tunnels) {
      for (let s = t.portalA + 3; s <= t.portalB - 3; s += 4) { const p = RAIL.sample(s); for (const lat of [-3, 0, 3]) expect(heightAt(p.x - p.uz * lat, p.z + p.ux * lat) - p.y, `tunnel ${s} lat ${lat}`).toBeGreaterThan(5.8); }
      const out = RAIL.sample(t.s0 - 10); expect(heightAt(out.x, out.z) - out.y).toBeLessThan(1.2);
    }
    const ang = RAIL.tunnels.map((t) => { const p = RAIL.sample((t.s0 + t.s1) / 2); return Math.hypot(p.x, p.z); }); for (const r of ang) expect(r).toBeGreaterThan(550);   // round the edge
  });
  it('trees are kept off the track, and the route passes through the jungle and construction sectors near the island edge', () => {
    for (let t = 0; t < RAIL.len; t += 16) { const p = RAIL.sample(t); expect(nearKeepOut(p.x, p.z)).toBe(true); }
    let maxR = 0; for (const p of RAIL.pts) maxR = Math.max(maxR, Math.hypot(p[0], p[1])); expect(maxR).toBeGreaterThan(650); expect(WAYPOINTS.length).toBeGreaterThan(20);
  });
});
