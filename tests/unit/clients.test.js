import { describe, it, expect } from 'vitest';
import * as CL from '../../src/engine/gameplay/ats/clients.js';
import { newState } from '../../src/engine/gameplay/ats/model.js';
import { valueOf } from '../../src/engine/gameplay/ats/pricing.js';
import { TERRITORY_M2 } from '../../src/engine/gameplay/aorvis/model.js';

const deps = [{ type: 'copper', x: 100, z: 100, quantity: 30 }, { type: 'gold', x: -300, z: 200, quantity: 20 }, { type: 'iron', x: 500, z: -400, quantity: 40 }, { type: 'copper', x: 140, z: 90, quantity: 12 }];
const inArea = (a, d) => d.x >= a.x0 && d.x <= a.x1 && d.z >= a.z0 && d.z <= a.z1;
describe('the four companies and their work orders', () => {
  it('two companies in each city', () => { expect(CL.COMPANIES).toHaveLength(4); expect(CL.COMPANIES.filter((c) => c.city === 'city1')).toHaveLength(2); expect(CL.COMPANIES.filter((c) => c.city === 'city2')).toHaveLength(2); });
  it('work orders never exceed 5% of the island and pay 1.5x the ore value', () => {
    for (let seed = 1; seed < 60; seed++) for (const c of CL.COMPANIES) {
      const S = newState(), o = CL.offerFor(S, c.key, deps, seed); expect(!!o).toBe(true); expect(o.client).toBe(c.key);
      expect(o.area.pct <= CL.CLIENT_MAX_PCT + 1e-9).toBe(true); expect(Math.abs(100 * o.area.m2 / TERRITORY_M2 - o.area.pct) < 1e-6).toBe(true);
      const inside = deps.filter((d) => d.type === o.type && inArea(o.area, d)); expect(inside.length >= 1).toBe(true);
      const base = inside.reduce((t, d) => t + valueOf(d.type, d.quantity), 0); expect(Math.abs(o.reward - base * 1.5) <= 5).toBe(true);
    }
  });
  it('the order on the table stays until it is accepted or declined; one open order per company', () => {
    const S = newState(), a = CL.offerFor(S, 'mehta', deps, 1); expect(CL.offerFor(S, 'mehta', deps, 99).id).toBe(a.id);
    expect(CL.decline(S, 'mehta')).toBe(true); expect(CL.jobOf(S, 'mehta')).toBe(null); expect(S.clients.history.at(-1).outcome).toBe('DECLINED');
    const b = CL.offerFor(S, 'mehta', deps, 2); expect(b.id).not.toBe(a.id); CL.accept(S, 'mehta', 5); expect(CL.decline(S, 'mehta')).toBe(false);
  });
  it('accept -> survey (report holds the ore) -> excavation -> final report to the businessman -> payment at the accounts desk', () => {
    const S = newState(), o = CL.offerFor(S, 'khan', deps, 4); expect(CL.waiting(S)).toHaveLength(0); CL.accept(S, 'khan', 0); expect(CL.waiting(S)).toHaveLength(1);
    const dep = deps.find((d) => d.type === o.type && inArea(o.area, d));
    expect(CL.surveyed(S, o.id, { id: 'R', deposits: [{ type: 'tin', x: dep.x, z: dep.z }] })).toBe(false); expect(CL.jobOf(S, 'khan').status).toBe('ACCEPTED');
    expect(CL.surveyed(S, o.id, { id: 'R1', deposits: [{ type: o.type, x: dep.x, z: dep.z }] }).status).toBe('SURVEYED');
    expect(CL.excavated(S, { reportId: 'OTHER', deposits: [{ ...dep, extracted: true }] })).toHaveLength(0);
    expect(CL.excavated(S, { reportId: 'R1', deposits: [{ ...dep, extracted: false }] })).toHaveLength(0);
    expect(CL.excavated(S, { reportId: 'R1', deposits: [{ ...dep, extracted: true }] })).toHaveLength(1); expect(CL.jobOf(S, 'khan').status).toBe('EXCAVATED');
    expect(CL.pay(S, 'khan', 1)).toBe(null);                                                      // nothing is paid before the businessman has the report
    expect(CL.deliver(S, 'khan').status).toBe('REPORTED'); expect(CL.deliver(S, 'khan')).toBe(null);
    const w = S.wallet; CL.pay(S, 'khan', 2); expect(S.wallet).toBe(w + o.reward); expect(CL.jobOf(S, 'khan')).toBe(null); expect(S.clients.done).toBe(1);
  });
});
