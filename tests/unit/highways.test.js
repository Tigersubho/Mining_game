import { describe, it, expect } from 'vitest';
import { EXPRESSWAY, HWY4, EXP6 } from '../../src/engine/world/highways.js';
import { HIGHWAY2, NETWORK, ROUTES, EXPRESSWAY_ROUTE, roadGraph, bridgeDeckY } from '../../src/engine/world/layout.js';
import { heightAt, waterLevelAt } from '../../src/engine/world/terrain.js';

describe('the divided roads', () => {
  it('the highway is 4 lanes (2 each way) and the expressway 6 (3 each way), each with its own median', () => {
    expect(HWY4.lanes * 2).toBe(4); expect(EXP6.lanes * 2).toBe(6); expect(EXP6.width).toBeGreaterThan(HWY4.width);
    for (const r of [HIGHWAY2.a, HIGHWAY2.b]) { expect(r.spec).toBe(HWY4); expect(r.width).toBeCloseTo(HWY4.width, 3); }
    expect(EXPRESSWAY_ROUTE.route.spec).toBe(EXP6); expect(EXPRESSWAY_ROUTE.route.width).toBeCloseTo(EXP6.width, 3);
    expect(HWY4.laneCentre(0)).toBeGreaterThan(HWY4.m); expect(EXP6.laneCentre(2)).toBeLessThan(EXP6.half);
  });
  it('the expressway is ruler-straight, dead level and on a plain', () => {
    const { pts, h, iT } = EXPRESSWAY; for (const p of pts) expect(Math.abs(p[0] - pts[0][0])).toBeLessThan(1e-6); for (const v of h) expect(v).toBe(h[0]);
    for (let i = 2; i < iT - 2; i += 7) for (const o of [-28, -14, 0, 14, 28]) if (bridgeDeckY(pts[i][0], pts[i][1]) === null) expect(Math.abs(heightAt(pts[i][0] + o, pts[i][1]) - h[0]), `${i}/${o}`).toBeLessThan(0.6);
  });
  it('the expressway runs north - south along the west side of the map, never steeper than 4%, and always above the water', () => {
    const { pts, h, n } = EXPRESSWAY; expect(pts[0][1]).toBeLessThan(-1100); expect(pts.at(-1)[1]).toBeGreaterThan(600); for (const p of pts) expect(p[0]).toBeLessThan(-700);
    for (let i = 1; i < n; i++) expect(Math.abs(h[i] - h[i - 1]) / EXPRESSWAY.DS).toBeLessThanOrEqual(0.0401);
    for (let i = 0; i < EXPRESSWAY.iT; i++) expect(h[i]).toBeGreaterThan(waterLevelAt(pts[i][0], pts[i][1]) + 1.2);
  });
  it('the land under the expressway is graded to the road bed: level across the road and its shoulders, within 1 m of the planned grade along it', () => {
    const { pts, h, iT } = EXPRESSWAY;
    for (let i = 4; i < iT - 4; i += 9) { const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], l = Math.hypot(x1 - x0, z1 - z0) || 1, nx = -(z1 - z0) / l, nz = (x1 - x0) / l;
      const c = heightAt(x0, z0); expect(Math.abs(c - h[i]), `sample ${i}`).toBeLessThan(1.0);
      for (const o of [-14, -6, 6, 14]) expect(Math.abs(heightAt(x0 + nx * o, z0 + nz * o) - c), `sample ${i} offset ${o}`).toBeLessThan(0.5); }
  });
  it('ends in a straight twin-bore tunnel under a hill', () => {
    const t = EXPRESSWAY.tunnel; expect(t.L).toBeGreaterThanOrEqual(120); expect(Math.abs(t.ux)).toBeLessThan(0.01);
    const mid = [t.ax + t.ux * t.L / 2, t.az + t.uz * t.L / 2]; expect(heightAt(mid[0], mid[1]) - t.y).toBeGreaterThan(15);   // the hill is well above the road
    expect(heightAt(t.ax - t.ux * 12, t.az - t.uz * 12) - t.y).toBeLessThan(3);                                                  // the approach is level, the hill starts at the portal
  });
  it('the branch road meets the expressway, and the whole network is still one piece with no dead ends', () => {
    expect(EXPRESSWAY_ROUTE.branch).toBeTruthy(); const g = roadGraph(10); expect(g.components).toHaveLength(1); expect(g.dangling).toEqual([]); expect(NETWORK.failures).toEqual([]);
    const end = EXPRESSWAY_ROUTE.entry.pts.at(-1), onIt = EXPRESSWAY_ROUTE.route.pts.some((p) => Math.hypot(p[0] - end[0], p[1] - end[1]) < EXP6.half); expect(onIt).toBe(true);   // (through its slip roads)
    expect(ROUTES.filter((r) => r.id === 'branch-road')).toHaveLength(1);
  });
});

describe('the junction of the branch road and the expressway', () => {
  it('is a proper junction: a two-way branch, an entry slip road with an acceleration lane, an exit slip road with a deceleration lane', () => {
    const { branch, entry, exit, route } = EXPRESSWAY_ROUTE; expect(branch && entry && exit).toBeTruthy(); expect(entry.oneWay && exit.oneWay).toBe(true);
    expect(branch.width).toBeGreaterThan(entry.width);                                                      // a two-way road splits into two one-way ramps
    const dMain = (p) => { let d = 1e9; for (const q of route.pts) d = Math.min(d, Math.hypot(q[0] - p[0], q[1] - p[1])); return d; };
    expect(dMain(entry.pts.at(-1))).toBeLessThan(EXP6.m + EXP6.lanes * EXP6.laneW);                          // the entry ramp ends inside the outer lane (it tapers into it)
    expect(dMain(exit.pts[0])).toBeLessThan(EXP6.m + EXP6.lanes * EXP6.laneW);                               // the exit ramp starts inside it
    const mid = entry.pts[Math.floor(entry.pts.length * 0.62)]; expect(dMain(mid)).toBeGreaterThan(EXP6.m + EXP6.lanes * EXP6.laneW);   // between, it runs beside the lanes, not on them
    const e0 = entry.pts[0], x0 = exit.pts.at(-1); expect(Math.hypot(e0[0] - x0[0], e0[1] - x0[1])).toBeLessThan(8);   // both ramps meet at the branch's end
    expect(Math.hypot(e0[0] - branch.pts.at(-1)[0], e0[1] - branch.pts.at(-1)[1])).toBeLessThan(8);
    expect(EXPRESSWAY.junctions[0].a1).toBeGreaterThan(EXPRESSWAY.junctions[0].a0 + 400);
  });
  it('the land under the slip roads is level with the expressway, and no road is steeper than 8% on them', () => {
    const { entry, exit } = EXPRESSWAY_ROUTE;
    for (const r of [entry, exit]) for (let i = 0; i + 6 < r.pts.length; i += 3) { const a = r.pts[i], b = r.pts[i + 6]; if (bridgeDeckY(...a) !== null || bridgeDeckY(...b) !== null) continue; expect(Math.abs(heightAt(a[0], a[1]) - heightAt(b[0], b[1])) / Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]))).toBeLessThan(0.08); }
  });
});
