import { describe, expect, it } from 'vitest';
import { getGeology } from '../../src/engine/survey/geology.js';
import { newContract, validateArea, normRect, MAPS, mapOf } from '../../src/engine/gameplay/aorvis/model.js';
import { runContractSurvey, aiAnalyse, buildFinalReport } from '../../src/engine/gameplay/aorvis/survey.js';
import * as M from '../../src/engine/gameplay/ats/model.js';
import { buildPlan, findRoute, stateAt } from '../../src/engine/gameplay/ats/plan.js';
import { MAP2 } from '../../src/engine/world/map2Terrain.js';
import { heightAt, waterLevelAt, outOfWorld } from '../../src/engine/world/terrain.js';

const geo = getGeology();
const rect = (x0, z0, x1, z1, map = 2) => validateArea(normRect({ x: x0, z: z0 }, { x: x1, z: z1 }, map));

describe('AORVIS offers two maps', () => {
  it('knows both territories and measures Map 2 as a plain square', () => {
    expect(MAPS[2].territory.x0).toBe(MAP2.cx - MAP2.half);
    const d = rect(19500, 500, 20500, 1500); expect(mapOf(d)).toBe(2); expect(d.m2).toBe(1e6); expect(d.pct).toBeCloseTo((100 * 1e6) / (MAP2.size ** 2), 6); expect(d.ok).toBe(true);
  });
  it('limits a Map 2 contract to the same percentage of its own map, and clamps drawing to it', () => {
    const big = rect(16000, -4000, 24000, 0); expect(big.ok).toBe(false); expect(big.reason).toMatch(/Highlands/);
    const off = normRect({ x: 0, z: 0 }, { x: 5, z: 5 }, 2); expect(off.x0).toBe(MAP2.cx - MAP2.half);          // a point in Map 1's space is pulled into Map 2
    expect(rect(0, 0, 200, 200, 1).ok).toBe(true);                                                                  // Map 1 behaves as before
  });
});

describe('the Highlands have ground to survey and dig', () => {
  const dep2 = geo.deposits.filter((f) => f.x > 10000);
  it('has deposits on land (not in the sea), spread over the map', () => {
    expect(dep2.length).toBeGreaterThan(100);
    for (const f of dep2) { expect(heightAt(f.x, f.z) - waterLevelAt(f.x, f.z)).toBeGreaterThan(0.5); expect(outOfWorld(f.x, f.z)).toBe(false); }
    expect(geo.deposits.filter((f) => f.x < 10000).length).toBeGreaterThan(50);                                      // Map 1 keeps its own
  });
  it('a real AORVIS contract over Map 2 finds them and ATS can plan an excavation there', () => {
    let rep = null;
    for (const [x0, z0] of [[19400, 600], [19400, 1600], [18500, 0], [20500, 0], [19000, -1000]]) {
      const d = rect(x0, z0, x0 + 1200, z0 + 1000), c = newContract(1, d, 'mag', 'hand'); c.survey = runContractSurvey(c, geo, 0); c.ai = aiAnalyse(c.survey, 0); c.finalReport = buildFinalReport(c); c.flow.finalSubmitted = true;
      const r = M.reportFromContract(c, 0); if (r.deposits.length) { rep = r; break; }
    }
    expect(rep, 'a Map 2 survey found no deposits').not.toBeNull();
    expect(rep.deposits.every((d) => d.x > 10000)).toBe(true);
    const stage = { x: MAP2.cx + 30, z: MAP2.cz + 930 }, blocked = (x, z) => outOfWorld(x, z, -20) || heightAt(x, z) < waterLevelAt(x, z) + 0.5;
    const plan = buildPlan({ start: stage, home: stage, stops: rep.deposits.slice(0, 3).map((d) => ({ id: d.id, x: d.x, z: d.z })), estimateSec: 90, route: (a, b) => findRoute(a, b, blocked, { cell: 12, pad: 260, limit: 4000, cx: MAP2.cx }) });
    expect(plan.events.some((e) => e.type === 'dig')).toBe(true);
    for (const t of [0, 20, 45, 80]) { const st = stateAt(plan, t); expect(st.x).toBeGreaterThan(15000); expect(Number.isFinite(st.z)).toBe(true); }
  });
});
