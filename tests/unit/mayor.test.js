import { describe, it, expect } from 'vitest';
import * as M from '../../src/engine/gameplay/mayor/model.js';
import { cityOfPoint, MUNICIPALITIES } from '../../src/engine/world/municipal.js';

const reg = [
  { id: 'BR-01', name: 'HUB CITY BRIDGE', city: 'city1', type: 'HUB ROAD BRIDGE' }, { id: 'BR-02', name: 'RIVER BRIDGE I', city: 'city1', type: 'RIVER BRIDGE' }, { id: 'BR-03', name: 'RIVER BRIDGE II', city: 'city1', type: 'RIVER BRIDGE' },
  { id: 'BR-04', name: 'RIVER BRIDGE III', city: 'city2', type: 'RIVER BRIDGE' }, { id: 'BR-05', name: 'RING ROAD BRIDGE I', city: 'city2', type: 'RING ROAD BRIDGE' }, { id: 'BR-06', name: 'RING ROAD BRIDGE II', city: 'city2', type: 'RING ROAD BRIDGE' },
];
const at = (S, t) => { S.clock = t; return M.tickOffers(S, reg); };

describe('two municipalities, two Mayors', () => {
  it('the data: two cities, two different Mayors; bridges belong to the nearest city', () => {
    expect(MUNICIPALITIES).toHaveLength(2); expect(new Set(MUNICIPALITIES.map((m) => m.mayor.id)).size).toBe(2); expect(MUNICIPALITIES[0].mayor.name).toBe('ANDREW');
    expect(cityOfPoint(10, 150)).toBe('city1'); expect(cityOfPoint(640, 20)).toBe('city2');
  });
  it('offers alternate between the Mayors and are at least five minutes apart; nobody appears while an offer waits', () => {
    const S = M.newState(); expect(at(S, 10)).toBe(null);
    const a = at(S, 95); expect(a).not.toBe(null); const first = a.mayorId;
    expect(at(S, 400)).toBe(null);                                                   // (the first one is still unanswered)
    M.respond(S, a.id, 'reject'); expect(at(S, 394)).toBe(null);                    // 299 s after the first
    const b = at(S, 396); expect(b.mayorId).not.toBe(first); expect(b.cityId).not.toBe(a.cityId);
    M.respond(S, b.id, 'reject'); expect(at(S, 600)).toBe(null); const c = at(S, 700); expect(c.mayorId).toBe(first);
    expect(S.offers.filter((o) => o.status === M.OFFER.PRESENTED)).toHaveLength(1);
  });
  it('a Mayor only offers bridges of his own city', () => {
    const S = M.newState(); let t = 95;
    for (let k = 0; k < 8; k++) { const o = at(S, t); if (o) { expect(reg.find((b) => b.id === o.bridgeId).city).toBe(o.cityId); M.respond(S, o.id, 'reject'); } t += 301; }
    expect(S.offers.length).toBeGreaterThan(3);
  });
  it('reject creates nothing; delay keeps the same offer and brings it back after ten minutes without breaking the alternation', () => {
    const S = M.newState(); const a = at(S, 95), first = a.mayorId; M.respond(S, a.id, 'reject'); expect(S.contracts).toHaveLength(0); expect(S.payments).toHaveLength(0);
    const b = at(S, 396); M.respond(S, b.id, 'delay'); expect(b.status).toBe(M.OFFER.DELAYED); expect(S.contracts).toHaveLength(0);
    const c = at(S, 700); expect(c.mayorId).toBe(first);                                // the other Mayor's turn, not the delayed offer's
    M.respond(S, c.id, 'reject');
    expect(at(S, 990)).toBe(null);                                                     // five minutes not over
    const d = at(S, 1001); expect(d.id).toBe(b.id); expect(d.bridgeId).toBe(b.bridgeId); expect(d.mayorId).toBe(b.mayorId); expect(d.status).toBe(M.OFFER.PRESENTED);   // 10 min later, same offer
  });
  it('direct requests: each Mayor assigns his own city only, independent of the schedule; nothing when no bridge is free', () => {
    const S = M.newState(), n0 = S.scheduler.nextAt;
    for (const [id, city] of [['andrew', 'city1'], ['dipankar', 'city2']]) { const r = M.requestProject(S, id, reg); expect(r.ok).toBe(true); expect(reg.find((b) => b.id === r.contract.bridgeId).city).toBe(city); expect(r.contract.state).toBe(M.CONTRACT.NEGOTIATING); }
    expect(S.scheduler.nextAt).toBe(n0); expect(M.requestProject(S, 'andrew', reg).ok).toBe(false);
    const T = M.newState(); for (let k = 0; k < 3; k++) { const r = M.requestProject(T, 'andrew', reg); expect(r.ok).toBe(true); M.propose(T, r.contract.id, 50, reg.find((b) => b.id === r.contract.bridgeId)); }
    const none = M.requestProject(T, 'andrew', reg); expect(none.ok).toBe(false); expect(none.reason).toMatch(/No new projects/);
  });
  it('price negotiation: at or under the ceiling is accepted; over it the Mayor counters; the agreed rate is fixed', () => {
    const S = M.newState(), r = M.requestProject(S, 'andrew', reg), c = r.contract, br = reg.find((b) => b.id === c.bridgeId), ceil = M.budgetFor(br);
    const hi = M.propose(S, c.id, ceil * 3, br); expect(hi.result).toBe('counter'); expect(hi.counter).toBeLessThanOrEqual(ceil); expect(c.state).toBe(M.CONTRACT.NEGOTIATING);
    expect(M.answerCounter(S, c.id, false).result).toBe('open'); const ok = M.propose(S, c.id, ceil, br); expect(ok.result).toBe('accepted'); expect(c.rate).toBe(ceil); expect(c.state).toBe(M.CONTRACT.AGREED);
    expect(M.propose(S, c.id, 10, br).ok).toBe(false); expect(c.rate).toBe(ceil);
    const T = M.newState(), r2 = M.requestProject(T, 'dipankar', reg), b2 = reg.find((b) => b.id === r2.contract.bridgeId);
    expect(M.propose(T, r2.contract.id, 99999, b2).result).toBe('counter'); expect(M.answerCounter(T, r2.contract.id, true).result).toBe('accepted'); expect(r2.contract.rate).toBeLessThanOrEqual(M.budgetFor(b2));
  });
  it('after three refused counteroffers the contract is declined and the bridge is free again', () => {
    const S = M.newState(), r = M.requestProject(S, 'andrew', reg), br = reg.find((b) => b.id === r.contract.bridgeId);
    for (let k = 0; k < 3; k++) { M.propose(S, r.contract.id, 5000, br); M.answerCounter(S, r.contract.id, false); }
    expect(r.contract.state).toBe(M.CONTRACT.DECLINED); expect(M.contractOnBridge(S, br.id)).toBe(null);
  });
  it('payments begin only after the Council confirms; each interval once; separate streams for the two Mayors; survives save and load', () => {
    const S = M.newState(), ra = M.requestProject(S, 'andrew', reg), rb = M.requestProject(S, 'dipankar', reg);
    for (const r of [ra, rb]) { const b = reg.find((q) => q.id === r.contract.bridgeId); M.propose(S, r.contract.id, 100, b); }
    const snap = { v: { installed: 0, monitored: false, report: null, submittedAt: null, maintenance: 'NONE' } };
    const view = (id) => snap[id] ?? snap.v;
    S.clock = 100; M.advance(S, view); M.tickPayments(S); expect(S.payments).toHaveLength(0);
    snap.v = { installed: 6, monitored: true, report: null, submittedAt: null, maintenance: 'NONE' }; M.advance(S, view); expect(ra.contract.state).toBe(M.CONTRACT.INSTALLED);
    snap.v = { installed: 6, monitored: true, report: { at: 120 }, submittedAt: null, maintenance: 'NONE' }; M.advance(S, view); expect(ra.contract.state).toBe(M.CONTRACT.REPORTED);
    snap.v = { installed: 6, monitored: true, report: { at: 120 }, submittedAt: 130, maintenance: 'REQUESTED' }; M.advance(S, view); expect(ra.contract.state).toBe(M.CONTRACT.SUBMITTED);
    S.clock = 5000; M.tickPayments(S); expect(S.payments).toHaveLength(0);                              // nothing before execution is confirmed
    snap.v = { installed: 6, monitored: true, report: { at: 120 }, submittedAt: 130, maintenance: 'COMPLETED' }; S.clock = 1000; M.advance(S, view);
    expect(ra.contract.state).toBe(M.CONTRACT.ACTIVE); expect(rb.contract.state).toBe(M.CONTRACT.ACTIVE);
    S.clock = 1599; expect(M.tickPayments(S)).toHaveLength(0); S.clock = 1600; const p = M.tickPayments(S); expect(p).toHaveLength(2); expect(new Set(p.map((x) => x.mayorId)).size).toBe(2); expect(p.every((x) => x.amount === 100)).toBe(true);
    expect(M.tickPayments(S)).toHaveLength(0);                                                        // no duplicate for the same interval
    const T = M.restore(M.serialize(S)); T.clock = 2200; expect(M.tickPayments(T)).toHaveLength(2); expect(T.payments).toHaveLength(4); expect(new Set(T.payments.map((x) => x.id)).size).toBe(4);
    S.clock = 4000; M.tickPayments(S); expect(S.contracts.find((c) => c.id === ra.contract.id).total).toBe(500);       // 5 intervals of 100 from t = 1000
  });
  it('sensors that were installed before the contract are reused; a report older than the contract does not count', () => {
    const S = M.newState(); S.clock = 500; const r = M.requestProject(S, 'andrew', reg), b = reg.find((q) => q.id === r.contract.bridgeId); M.propose(S, r.contract.id, 100, b);
    const snap = { installed: 6, monitored: true, report: { at: 300 }, submittedAt: 350, maintenance: 'COMPLETED' };       // all of it from before
    M.advance(S, () => snap); expect(r.contract.state).toBe(M.CONTRACT.INSTALLED);                    // installed, yes: no repurchase; the old report does not count
    snap.report = { at: 520 }; M.advance(S, () => snap); expect(r.contract.state).toBe(M.CONTRACT.REPORTED);
  });
  it('save and load keep the scheduler (last Mayor, next time)', () => {
    const S = M.newState(), a = at(S, 95); const T = M.restore(M.serialize(S)); expect(T.scheduler.lastMayor).toBe(a.mayorId); expect(T.scheduler.nextAt).toBe(395); T.clock = 300; M.respond(T, a.id, 'reject'); expect(M.tickOffers(T, reg)).toBe(null);
  });
});
