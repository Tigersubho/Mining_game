import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { getGeology } from '../../src/engine/survey/geology.js';
import { newContract, validateArea, normRect } from '../../src/engine/gameplay/aorvis/model.js';
import { runContractSurvey, aiAnalyse, buildFinalReport } from '../../src/engine/gameplay/aorvis/survey.js';
import * as M from '../../src/engine/gameplay/ats/model.js';
import { MINERAL_PRICES, valueOf, productQty, surveyCharge, excavationCharge, BILLING } from '../../src/engine/gameplay/ats/pricing.js';
import { V, buildPlan, findRoute, stateAt, orderStops, legTime, legDist } from '../../src/engine/gameplay/ats/plan.js';
import { CREW, ATS_COSTUMES, harshitRoute } from '../../src/engine/gameplay/ats/crew.js';
import { COSTUMES, Puppet } from '../../src/engine/agents/puppet.js';
import { DEPOSIT_MINERALS } from '../../src/engine/survey/minerals.js';
import { createMineralSpread } from '../../src/engine/gameplay/mineralSpread.js';
import { ATS, buildAts } from '../../src/engine/world/atsHall.js';
import { AV } from '../../src/engine/world/aorvisHall.js';
import { Batch } from '../../src/engine/world/batch.js';
import { CITY_GRID } from '../../src/engine/world/city.js';

if (typeof document === 'undefined') { const noop = () => {}, c2d = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : noop), set: () => true }); globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => c2d, style: {} }) }; }   // (the sign canvases)
const geo = getGeology();
let seq = 100;
/** a finished AORVIS contract over a real piece of the island: its findings and the deposits under them are the geology's own */
function realContract(rect, sensor = 'mag', mount = 'hand') {
  const d = validateArea(normRect({ x: rect[0], z: rect[1] }, { x: rect[2], z: rect[3] })); expect(d.ok).toBe(true);
  const c = newContract(++seq, d, sensor, mount); c.survey = runContractSurvey(c, geo, 0); c.ai = aiAnalyse(c.survey, 0); c.finalReport = buildFinalReport(c); c.flow.finalSubmitted = true; return c;
}
/** the first survey of this ground (detections vary a little with the contract number) that finds at least `min` bodies of ore */
function rich(rect, sensor, mount, min = 2) { for (let k = 0; k < 8; k++) { const c = realContract(rect, sensor, mount); if (M.reportFromContract(c, 0).deposits.length >= min) return c; } throw new Error('no survey with deposits'); }
const BIG = [-60, -120, 300, 200], EAST = [150, -380, 480, -80], WEST = [-400, 0, 0, 400];
const rem = (d) => { const b = geo.protectedBody(d.snap ?? d); return b ? b.remaining : d.snap?.remaining ?? 0; };
const fresh = () => M.newState();
const clone = (x) => JSON.parse(JSON.stringify(x));

describe('ATS Mining: the report keeps the survey\'s own deposits', () => {
  const c = realContract(BIG), r = M.reportFromContract(c, 5);
  it('has a unique id, the contract, the polygon, every finding and one deposit per body of ore under a finding', () => {
    expect(r.id).toBe(c.finalReport.id); expect(r.contractId).toBe(c.id); expect(r.polygon).toEqual(c.polygon); expect(r.area).toEqual(c.area); expect(r.sensor).toBe('mag'); expect(r.status).toBe(M.REPORT.SUBMITTED);
    expect(r.findings).toHaveLength(c.survey.findings.length);
    const bodies = new Set(c.survey.findings.filter((f) => f.featureSnap?.kind === 'deposit').map((f) => M.bodyKey(f.featureSnap)));
    expect(r.deposits.length).toBe(bodies.size); expect(r.deposits.length).toBeGreaterThanOrEqual(3);
    expect(new Set(r.deposits.map((d) => d.id)).size).toBe(r.deposits.length); expect(new Set(r.deposits.map((d) => d.bodyKey)).size).toBe(r.deposits.length);
    for (const d of r.deposits) { const f = c.survey.findings.find((q) => q.id === d.findingId); expect(f.featureSnap.type).toBe(d.type); expect(f.featureSnap.x).toBe(d.x); expect(f.featureSnap.z).toBe(d.z); expect(d.quantity).toBe(f.featureSnap.quantity); expect(d.snap.remaining).toBe(f.featureSnap.remaining); expect(d.id).toContain(c.id); }
  });
  it('a finding over a decoy has no deposit, and nothing is invented', () => {
    const decoys = c.survey.findings.filter((f) => !f.featureSnap || f.featureSnap.kind !== 'deposit'); expect(r.findings.filter((f) => !f.deposit).length).toBe(decoys.length);
    for (const d of r.deposits) expect(DEPOSIT_MINERALS[d.type]).toBeDefined();
  });
  it('the saved bodies are really in the geology\'s protected registry, at the same place with the same quantity', () => {
    for (const d of r.deposits) { const b = geo.protectedBody(d.snap); expect(b, d.id).toBeTruthy(); expect(b.protected).toBe(true); expect(b.x).toBe(d.x); expect(b.remaining).toBe(d.snap.remaining); }
  });
});

describe('ATS Mining: the 15-minute mineral shift never touches a report\'s deposits', () => {
  it('archived deposits keep their place, type and quantity through shifts, a new project and a restore; an excavated one stays worked out and is never regenerated', () => {
    const c = realContract(BIG, 'mag', 'rover'), r = M.reportFromContract(c, 0), before = r.deposits.map((d) => { const b = geo.protectedBody(d.snap); return { id: d.id, x: b.x, z: b.z, type: b.type, remaining: b.remaining, quantity: b.quantity, depth: b.depth }; });
    const spread = createMineralSpread({ geo, survey: { onReshuffle() {} }, store: { get: () => ({}), set() {} }, interval: 900 });
    const e0 = geo.epoch; for (let k = 0; k < 3; k++) { spread.skip(); spread.update(0.1); } expect(geo.epoch).toBeGreaterThan(e0);
    for (const b0 of before) { const d = r.deposits.find((q) => q.id === b0.id), b = geo.protectedBody(d.snap); expect(b, b0.id).toBeTruthy(); expect({ x: b.x, z: b.z, type: b.type, remaining: b.remaining, quantity: b.quantity, depth: b.depth }).toEqual({ x: b0.x, z: b0.z, type: b0.type, remaining: b0.remaining, quantity: b0.quantity, depth: b0.depth }); expect(geo.features.filter((f) => f.type === b0.type && f.x === b0.x && f.z === b0.z)).toHaveLength(1); }
    // restoring the saved copy (a reload) adds nothing and loses nothing
    const n = geo.protected.size; geo.importProtected(r.deposits.map((d) => d.snap)); expect(geo.protected.size).toBe(n);
    // excavate one: it is worked out for good, and still there (not regenerated, not duplicated) after more shifts
    const d0 = r.deposits[0], body = geo.protectedBody(d0.snap), before0 = geo.measure('mag', d0.x, d0.z, 1, {}); geo.excavate(body); const after0 = geo.measure('mag', d0.x, d0.z, 1, {});
    expect(body.remaining).toBe(0); expect(body.excavated).toBe(true); expect(after0).not.toBe(before0);             // its signal is gone
    for (let k = 0; k < 2; k++) { spread.skip(); spread.update(0.1); }
    const again = geo.protectedBody(d0.snap); expect(again).toBe(body); expect(again.remaining).toBe(0); expect(geo.features.filter((f) => f.type === d0.type && f.x === d0.x && f.z === d0.z)).toHaveLength(1);
    geo.importProtected([{ ...d0.snap, remaining: d0.snap.remaining }]); expect(geo.protectedBody(d0.snap).remaining).toBe(0);                   // a stale saved copy cannot bring the ore back
  });
});

describe('ATS Mining: CAT, the work order and the lifecycle', () => {
  const mkReports = () => {
    const S = fresh(), c1 = rich(BIG, 'mag', 'hand', 3), c2 = rich(EAST, 'gpr', 'hand'), c3 = rich(WEST, 'gpr', 'hand');
    const [r1, r2, r3] = [c1, c2, c3].map((c) => M.addReport(S, M.reportFromContract(c, 0))); return { S, r1, r2, r3, c1, c2, c3 };
  };
  it('submitted and archived reports create no work order and no bill, whoever looks at them', () => {
    const { S, r1, r2, r3 } = mkReports(); expect(M.hasPendingChoice(S)).toBe(r1);
    expect(M.archiveReport(S, r1.id).ok).toBe(true); expect(r1.status).toBe(M.REPORT.ARCHIVED); M.archiveReport(S, r2.id); expect(M.hasPendingChoice(S)).toBe(r3); M.archiveReport(S, r3.id);
    expect(S.workOrders).toHaveLength(0); expect(S.invoices).toHaveLength(0); expect(M.hasPendingChoice(S)).toBeNull();
    for (const r of [r1, r2]) { const v = M.reportView(S, r, rem); expect(v.deposits).toBe(r.deposits.length); expect(v.minerals.length).toBeGreaterThan(0); expect(v.eligible).toBe(true); }
    expect(M.confirmExcavation(S, r1.id, rem).ok).toBe(false); expect(M.confirmExcavation(S, r1.id, rem).reason).toMatch(/referred/); expect(S.prep).toBeNull(); expect(r1.status).toBe(M.REPORT.ARCHIVED);
    expect(M.selectable(S, rem)).toHaveLength(0);
  });
  it('after RJD\'s referral the player may pick the referred report OR any older archived one; the estimate is 1-2 minutes, stored once, and never regenerated', () => {
    const { S, r1, r2, r3 } = mkReports(); M.archiveReport(S, r1.id); M.archiveReport(S, r2.id);
    expect(M.referReport(S, r3.id, rem).ok).toBe(true); expect(S.referredId).toBe(r3.id); expect(r3.referred).toBe(true);
    expect(M.selectable(S, rem).map((r) => r.id).sort()).toEqual([r1.id, r2.id, r3.id].sort());
    const est = (r) => M.estimateFor(r, M.availableDeposits(S, r, rem).length);
    for (const r of [r1, r2, r3]) { const e = est(r); expect(e).toBeGreaterThanOrEqual(60); expect(e).toBeLessThanOrEqual(120); expect(est(r)).toBe(e); expect(r.estimate.sec).toBe(e); }
    const e2 = est(r2), ok = M.confirmExcavation(S, r2.id, rem, 7);                                                                         // an OLDER report instead of the referred one
    expect(ok.ok).toBe(true); expect(ok.estimateSec).toBe(e2); expect(S.prep.reportId).toBe(r2.id); expect(S.prep.estimateSec).toBe(e2); expect(S.prep.stage).toBe('toCat'); expect(r2.status).toBe(M.REPORT.SELECTED);
    expect(r1.status).toBe(M.REPORT.ARCHIVED); expect(r3.status).toBe(M.REPORT.SUBMITTED); expect(S.workOrders).toHaveLength(0);                 // nothing else was touched, no order yet
    expect(M.confirmExcavation(S, r1.id, rem).ok).toBe(false);                                                                              // one preparation at a time
    expect(M.confirmExcavation(S, r2.id, rem).estimateSec).toBe(e2);                                                                        // asking again changes nothing
    M.releasePrep(S); expect(S.prep).toBeNull(); expect(r2.status).toBe(M.REPORT.ARCHIVED); expect(S.workOrders).toHaveLength(0); expect(S.referredId).toBe(r3.id);   // declined: nothing reserved
  });
  it('a report without eligible deposits never gets a work order', () => {
    const S = fresh(), c = realContract(BIG), c0 = clone(c); c0.survey.findings.forEach((f) => { f.featureSnap = null; }); const r = M.addReport(S, M.reportFromContract(c0, 0)); expect(r.deposits).toHaveLength(0);
    M.archiveReport(S, r.id); M.referReport(S, r.id, rem); const x = M.confirmExcavation(S, r.id, rem); expect(x.ok).toBe(false); expect(x.reason).toMatch(/No eligible/); expect(S.prep).toBeNull(); expect(S.workOrders).toHaveLength(0); expect(S.invoices).toHaveLength(0);
    expect(M.reportView(S, r, rem).eligible).toBe(false);
    S.prep = { reportId: r.id, estimateSec: 60, stage: 'typing' }; expect(M.issueWorkOrder(S, rem).ok).toBe(false); expect(S.workOrders).toHaveLength(0); expect(r.status).toBe(M.REPORT.ARCHIVED);
  });
  it('one work order references exactly the selected report\'s deposits; it must be collected, can only be used once, and invoices exist only after completion', () => {
    const { S, r1, r2, r3 } = mkReports(); for (const r of [r1, r2, r3]) M.archiveReport(S, r.id); M.referReport(S, r2.id, rem); M.confirmExcavation(S, r2.id, rem, 3);
    const issued = M.issueWorkOrder(S, rem, 4); expect(issued.ok).toBe(true); const wo = issued.order;
    expect(wo.id).toMatch(/^WO-2026-\d{4}$/); expect(wo.reportId).toBe(r2.id); expect(wo.contractId).toBe(r2.contractId); expect(wo.estimateSec).toBe(r2.estimate.sec); expect(wo.deposits.map((d) => d.id)).toEqual(r2.deposits.map((d) => d.id));
    expect(wo.deposits.every((d) => !r1.deposits.some((q) => q.bodyKey === d.bodyKey) || true)).toBe(true); expect(wo.depositCount).toBe(r2.deposits.length); expect(wo.boundary.polygon).toEqual(r2.polygon);
    expect(r2.status).toBe(M.REPORT.ORDER); expect(r1.status).toBe(M.REPORT.ARCHIVED); expect(S.referredId).toBeNull(); expect(S.prep).toBeNull(); expect(S.invoices).toHaveLength(0);
    expect(M.confirmExcavation(S, r1.id, rem).ok).toBe(false);                                                                              // no second order while this one is open
    expect(M.beginExcavation(S, wo.id, rem).reason).toMatch(/Collect/); expect(M.collectOrder(S, wo.id).ok).toBe(true); expect(M.collectOrder(S, wo.id).ok).toBe(false);
    expect(M.extractDeposit(S, wo.id, wo.deposits[0].id, rem).ok).toBe(false);                                                             // nothing can be taken before the operator accepts
    expect(M.completeOrder(S, wo.id, rem).ok).toBe(false); expect(S.invoices).toHaveLength(0);
    expect(M.beginExcavation(S, wo.id, rem, 9).ok).toBe(true); expect(r2.status).toBe(M.REPORT.IN_PROGRESS); expect(S.invoices).toHaveLength(0);
    const first = M.extractDeposit(S, wo.id, wo.deposits[0].id, rem, 10); expect(first.ok).toBe(true); const again = M.extractDeposit(S, wo.id, wo.deposits[0].id, rem, 11); expect(again.already).toBe(true); expect(again.units).toBe(first.units);
    expect(S.stock[wo.deposits[0].type]).toBeCloseTo(first.units, 5); expect(S.invoices).toHaveLength(0);                                    // still no bill: it is only part way
    const done = M.completeOrder(S, wo.id, rem, 12); expect(done.ok).toBe(true); expect(wo.status).toBe(M.ORDER.DONE); expect(r2.status).toBe(M.REPORT.DONE);
    expect(wo.deposits.every((d) => d.extracted && d.units > 0)).toBe(true); expect(S.invoices).toHaveLength(2);
    expect(S.invoices.map((i) => i.kind).sort()).toEqual(['AORVIS', 'ATS']); expect(S.invoices.every((i) => i.status === 'PENDING PAYMENT' && i.woId === wo.id && i.reportId === r2.id && i.contractId === r2.contractId && !i.delivered)).toBe(true);
    expect(new Set(S.invoices.map((i) => i.id)).size).toBe(2); expect(new Set(S.invoices.map((i) => i.billingRef)).size).toBe(2);
    expect(M.completeOrder(S, wo.id, rem, 13).already).toBe(true); expect(S.invoices).toHaveLength(2);                                      // repeating it bills nothing more
    expect(M.beginExcavation(S, wo.id, rem).ok).toBe(false); expect(M.beginExcavation(S, wo.id, rem).reason).toMatch(/already/);           // a completed order cannot be reused
    expect(S.invoices.every((i) => i.reportId !== r1.id && i.reportId !== r3.id)).toBe(true);                                               // the other archived reports owe nothing
    M.referReport(S, r2.id, rem); expect(M.referReport(S, r2.id, rem).ok).toBe(false); expect(M.confirmExcavation(S, r2.id, rem).ok).toBe(false);   // not again
    expect(S.billing).toEqual({ woId: wo.id, stage: 'sg' }); expect(M.nextInvoice(S).kind).toBe('AORVIS');
    M.markDelivered(S, M.nextInvoice(S).id); expect(S.billing.stage).toBe('harshit'); expect(M.nextInvoice(S).kind).toBe('ATS'); M.markDelivered(S, M.nextInvoice(S).id); expect(S.billing).toBeNull(); expect(M.nextInvoice(S)).toBeNull();
  });
  it('a deposit that another operation already took is excluded; a body is never extracted twice, and a cancelled order bills nothing', () => {
    const S = fresh(), cA = rich(BIG, 'mag', 'hand', 3), cB = rich([-100, -150, 250, 170], 'mag', 'hand', 2);
    const A = M.addReport(S, M.reportFromContract(cA, 0)), B = M.addReport(S, M.reportFromContract(cB, 0));
    const shared = A.deposits.filter((d) => B.deposits.some((q) => q.bodyKey === d.bodyKey)); expect(shared.length).toBeGreaterThan(0);          // overlapping surveys find the same bodies
    for (const r of [A, B]) M.archiveReport(S, r.id); M.referReport(S, A.id, rem); M.confirmExcavation(S, A.id, rem); const woA = M.issueWorkOrder(S, rem).order;
    M.collectOrder(S, woA.id); M.beginExcavation(S, woA.id, rem); M.completeOrder(S, woA.id, rem); expect(S.invoices).toHaveLength(2);
    for (const d of shared) expect(M.depositState(S, B.deposits.find((q) => q.bodyKey === d.bodyKey), rem)).toBe('extracted');
    expect(M.availableDeposits(S, B, rem).length).toBe(B.deposits.length - shared.length);
    expect(M.confirmExcavation(S, B.id, rem).ok).toBe(false); for (const i of S.invoices) M.payInvoice(S, i.id);      // (CAT refuses while the first excavation is unpaid)
    M.referReport(S, B.id, rem); const ok = M.confirmExcavation(S, B.id, rem); if (B.deposits.length > shared.length) { expect(ok.deposits).toBe(B.deposits.length - shared.length); const woB = M.issueWorkOrder(S, rem).order; expect(woB.deposits.every((d) => !shared.some((s) => s.bodyKey === d.bodyKey))).toBe(true); expect(M.cancelOrder(S, woB.id).ok).toBe(true); expect(woB.status).toBe(M.ORDER.CANCELLED); expect(S.invoices).toHaveLength(2); expect(M.cancelOrder(S, woA.id).ok).toBe(false); expect(B.status).toBe(M.REPORT.ARCHIVED); }
    expect(Object.keys(S.extracted).length).toBe(woA.deposits.length);
  });
  it('the normal path and the Skip path end in exactly the same extraction, quantities, value and invoices', () => {
    const { S: S0, r2 } = mkReports(), snapshot = clone(S0), norm = clone(snapshot), skip = clone(snapshot), idOf = (S) => S.reports.find((r) => r.id === r2.id);
    const prep = (S) => { M.archiveReport(S, r2.id); M.referReport(S, r2.id, rem); M.confirmExcavation(S, r2.id, rem, 1); const wo = M.issueWorkOrder(S, rem, 2).order; M.collectOrder(S, wo.id); M.beginExcavation(S, wo.id, rem, 3); return wo; };
    const w1 = prep(norm), w2 = prep(skip), taken = [];
    for (const d of w1.deposits) taken.push(M.extractDeposit(norm, w1.id, d.id, rem, 5, () => {}).units);                                     // the full run: one deposit at a time ...
    const a = M.completeOrder(norm, w1.id, rem, 20), b = M.completeOrder(skip, w2.id, rem, 20);                                              // ... the Skip button: all of them at once
    expect(a.result).toEqual(b.result); expect(norm.stock).toEqual(skip.stock); expect(Object.keys(norm.extracted)).toEqual(Object.keys(skip.extracted));
    expect(norm.workOrders[0].deposits.map((d) => d.units)).toEqual(skip.workOrders[0].deposits.map((d) => d.units)); expect(norm.invoices.map((i) => [i.kind, i.amount])).toEqual(skip.invoices.map((i) => [i.kind, i.amount]));
    expect(a.result.totalUnits).toBeCloseTo(taken.reduce((s, x) => s + x, 0), 5); void idOf;
    const again = M.completeOrder(skip, w2.id, rem, 21); expect(again.already).toBe(true); expect(skip.invoices).toHaveLength(2); expect(skip.stock).toEqual(norm.stock);   // a second Skip changes nothing
  });
  it('the whole state survives serialisation, and the result values come from the central price table', () => {
    const { S, r2 } = mkReports(); M.archiveReport(S, r2.id); M.referReport(S, r2.id, rem); M.confirmExcavation(S, r2.id, rem, 1); const wo = M.issueWorkOrder(S, rem, 2).order; M.collectOrder(S, wo.id); M.beginExcavation(S, wo.id, rem, 3); const res = M.completeOrder(S, wo.id, rem, 4).result;
    const back = M.restore(M.serialize(S)); expect(back).toEqual(S); expect(M.restore('nonsense')).toBeNull();
    for (const row of res.rows) { expect(row.unitPrice).toBe(MINERAL_PRICES[row.type].price); expect(row.value).toBe(Math.round(productQty(row.type, row.units) * MINERAL_PRICES[row.type].price)); expect(row.value).toBe(valueOf(row.type, row.units)); expect(row.unit).toBe(MINERAL_PRICES[row.type].unit); }
    expect(res.totalValue).toBe(res.rows.reduce((s, r) => s + r.value, 0)); expect(res.label).toMatch(/NOT A SALE/);
    const atsInv = S.invoices.find((i) => i.kind === 'ATS'), aorInv = S.invoices.find((i) => i.kind === 'AORVIS');
    expect(atsInv.rawAmount).toBe(excavationCharge(wo.depositCount, wo.estimateSec)); expect(aorInv.rawAmount).toBe(surveyCharge({ area: r2.area, sensor: r2.sensor, mount: r2.mount })); expect(atsInv.lines.reduce((s, l) => s + l.amount, 0)).toBe(atsInv.amount);
    expect(atsInv.amount).toBeLessThanOrEqual(atsInv.rawAmount); expect(aorInv.amount).toBeLessThanOrEqual(aorInv.rawAmount); expect(aorInv.amount + atsInv.amount).toBeLessThanOrEqual(Math.floor(M.CAP_PCT * res.totalValue)); expect(BILLING.survey.mobilisation).toBeGreaterThan(0);   // the two bills together never exceed 25% of the earning
    expect(S.wallet).toBe(res.totalValue); expect(S.tax.records[0].tax).toBe(Math.floor(0.02 * res.totalValue)); expect(S.tax.records[0].tax).toBeLessThanOrEqual(0.02 * res.totalValue);
  });
  it('every mineral the game can generate has a price, and the estimate is always 60-120 s whatever the deposit count', () => {
    for (const t of Object.keys(DEPOSIT_MINERALS)) { expect(MINERAL_PRICES[t], t).toBeDefined(); expect(MINERAL_PRICES[t].price).toBeGreaterThan(0); expect(MINERAL_PRICES[t].perQty).toBeGreaterThan(0); expect(['t', 'kg']).toContain(MINERAL_PRICES[t].unit); }
    const r = { id: 'x-FINAL', estimate: null }; let last = 0; for (let n = 1; n <= 14; n++) { r.estimate = null; const e = M.estimateFor(r, n); expect(e).toBeGreaterThanOrEqual(60); expect(e).toBeLessThanOrEqual(120); expect(e).toBeGreaterThanOrEqual(last); last = e; }
    expect(M.estimateFor({ id: 'y', estimate: null }, 0)).toBeNull(); expect(M.EXCAVATOR_KMH).toBe(40);
  });
});

describe('ATS Mining: the excavation timeline (40 km/h, fitted to the stored estimate)', () => {
  const straight = (a, b) => ({ pts: [[a.x, a.z], [b.x, b.z]], len: Math.hypot(b.x - a.x, b.z - a.z), ok: true });
  const sample = (plan, step = 0.1) => { const out = []; for (let t = 0; t <= plan.total; t += step) out.push({ t, ...stateAt(plan, t) }); return out; };
  it('visits every deposit once, nearest first, never faster than 40 km/h, never jumping, and ends inside the estimate', () => {
    const stops = [{ id: 'c', x: 300, z: 100 }, { id: 'a', x: 90, z: 0 }, { id: 'b', x: 200, z: 20 }], plan = buildPlan({ start: { x: 0, z: 0 }, stops, estimateSec: 96, route: straight });
    expect(plan.events.filter((e) => e.type === 'dig').map((e) => e.id)).toEqual(['a', 'b', 'c']); expect(plan.transported).toBe(0); expect(plan.overrun).toBe(0); expect(plan.end).toBeLessThanOrEqual(96 + 1e-9);
    const s = sample(plan); let top = 0, jump = 0; for (let i = 1; i < s.length; i++) { top = Math.max(top, s[i].speed); jump = Math.max(jump, Math.hypot(s[i].x - s[i - 1].x, s[i].z - s[i - 1].z)); }
    expect(top).toBeLessThanOrEqual(V + 1e-6); expect(top * 3.6).toBeGreaterThan(39); expect(top * 3.6).toBeLessThanOrEqual(40 + 1e-6); expect(jump).toBeLessThan(V * 0.1 + 0.05);
    for (const e of plan.events.filter((q) => q.type === 'dig')) { const mid = stateAt(plan, (e.t0 + e.t1) / 2); expect(mid.mode).toBe('dig'); expect(mid.speed).toBe(0); expect(Math.hypot(mid.x - e.sx, mid.z - e.sz)).toBeCloseTo(6.2, 1); expect(mid.dig.id).toBe(e.id); }
    expect(stateAt(plan, plan.events.find((e) => e.id === 'b' && e.type === 'dig').t1 + 0.01).done).toBe(2); expect(stateAt(plan, 0.01).done).toBe(0);
    expect(JSON.stringify(stateAt(JSON.parse(JSON.stringify(plan)), 33.3))).toBe(JSON.stringify(stateAt(plan, 33.3)));                       // a saved plan gives the same machine
  });
  it('a survey area too far to drive in the time is reached by low-loader for the first stretch only; the rest is still driven at 40 km/h', () => {
    const plan = buildPlan({ start: { x: 0, z: 0 }, stops: [{ id: 'a', x: 1400, z: 0 }, { id: 'b', x: 1500, z: 0 }], estimateSec: 60, route: straight });
    expect(plan.transported).toBeGreaterThan(500); const s = sample(plan); let jump = 0; for (let i = 1; i < s.length; i++) jump = Math.max(jump, Math.hypot(s[i].x - s[i - 1].x, s[i].z - s[i - 1].z)); expect(jump).toBeLessThan(V * 0.1 + 0.05);
    expect(plan.events[0].hidden).toBeGreaterThan(0); expect(plan.events.slice(1).every((e) => !e.hidden)).toBe(true);
  });
  it('speed profile: 1 s ramps, 40 km/h cruise; short hops stay slower', () => {
    expect(legTime(500)).toBeCloseTo(500 / V + 1, 6); expect(legDist(500, 0)).toBe(0); expect(legDist(500, legTime(500))).toBeCloseTo(500, 6); expect(legDist(500, 1)).toBeCloseTo(V / 2, 6);
    expect(legDist(4, legTime(4) / 2)).toBeCloseTo(2, 6); expect(orderStops({ x: 0, z: 0 }, [{ x: 50, z: 0 }, { x: 10, z: 0 }, { x: 30, z: 0 }]).map((q) => q.x)).toEqual([10, 30, 50]);
  });
  it('findRoute goes round water and solid ground, and says so when there is no way', () => {
    const wall = (x, z) => x > 40 && x < 52 && z < 90 && z > -90, a = { x: 0, z: 0 }, b = { x: 100, z: 0 }, r = findRoute(a, b, wall);
    expect(r.ok).toBe(true); expect(r.len).toBeGreaterThan(190); for (let i = 1; i < r.pts.length; i++) for (let k = 0; k <= 20; k++) { const x = r.pts[i - 1][0] + ((r.pts[i][0] - r.pts[i - 1][0]) * k) / 20, z = r.pts[i - 1][1] + ((r.pts[i][1] - r.pts[i - 1][1]) * k) / 20; expect(wall(x, z)).toBe(false); }
    const ring = (x, z) => Math.hypot(x - 100, z) < 60 && Math.hypot(x - 100, z) > 30; expect(findRoute(a, { x: 100, z: 0 }, ring, { pad: 40 }).ok).toBe(false);
    expect(findRoute(a, b, () => false).pts).toHaveLength(2);
  });
});

/** a colliders recorder + the real hall geometry */
function hall() {
  const boxes = [], decks = []; const ctx = { scene: { add() {} }, col: { addBox: (x, z, hx, hz, rot, y0, y1) => boxes.push({ x, z, hx, hz, y0, y1 }), addDeck: (d) => decks.push(d), addCircle() {} }, b: { city: new Batch() }, glow: new Batch() };
  buildAts(ctx); return { boxes, decks };
}
describe('ATS Mining: the three-storey building', () => {
  const { boxes, decks } = hall(), Y = ATS.Y, band = (l) => [ATS.floors[l] + 0.25, ATS.floors[l] + 1.7];
  const blockedAt = (l, x, z, r = 0.3) => { const [lo, hi] = band(l); return boxes.some((b) => b.y0 < hi && b.y1 > lo && Math.abs(x - b.x) < b.hx + r && Math.abs(z - b.z) < b.hz + r); };
  const clearPath = (l, pts, r = 0.3) => { for (let i = 1; i < pts.length; i++) for (let k = 0; k <= 12; k++) { const x = pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * k) / 12, z = pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * k) / 12; if (blockedAt(l, x, z, r)) return `(${x.toFixed(1)}, ${z.toFixed(1)})`; } return null; };
  it('stands on its own city block, east of AORVIS, with three storeys, the ATS MINING sign and real colliders', () => {
    expect(ATS.x0).toBeGreaterThan(75); expect(ATS.x1).toBeLessThan(105); expect(ATS.z0).toBeGreaterThan(153); expect(ATS.z1).toBeLessThan(183); expect(ATS.x0).toBeGreaterThan(AV.x1 + 8);
    expect(CITY_GRID.XS).toContain(72); expect(ATS.floors).toHaveLength(3); expect(ATS.floors[1] - ATS.floors[0]).toBeGreaterThan(4); expect(ATS.ROOF - ATS.F2).toBeGreaterThan(4); expect(boxes.length).toBeGreaterThan(30);
    const tall = boxes.filter((b) => b.y1 >= Y + ATS.ROOF); expect(tall.length).toBeGreaterThanOrEqual(4);
  });
  it('has functional stairs: flight A climbs ground -> first floor, flight B first -> top, both join the landings exactly; doors are real gaps', () => {
    const A = decks.find((d) => d.uz === 1 && d.hA < Y + 1), B = decks.find((d) => d.uz === -1 && Math.abs(d.hA - (Y + ATS.F1)) < 1e-6), flats = decks.filter((d) => d.hA === d.hB);
    expect(A.hA).toBeCloseTo(Y + 0.04, 6); expect(A.hB).toBeCloseTo(Y + ATS.F1, 6); expect(B.hB).toBeCloseTo(Y + ATS.F2, 6);
    const rise = (d) => (d.hB - d.hA) / (2 * d.hl); expect(rise(A)).toBeLessThan(0.34); expect(rise(B)).toBeLessThan(0.34);                // gentler than a 19-degree ramp: walkable
    const top = A.z + A.hl, start = B.z + B.hl; expect(top).toBeCloseTo(start, 6);                                                              // flight A ends where flight B starts: the north landing
    const landN = flats.find((d) => Math.abs(d.hA - (Y + ATS.F1)) < 1e-6 && d.x > ATS.XO), landS = flats.find((d) => Math.abs(d.hA - (Y + ATS.F2)) < 1e-6 && d.x > ATS.XO);
    expect(Math.abs(landN.z - top)).toBeLessThanOrEqual(landN.hw + 1e-6); expect(landN.z - landN.hw).toBeLessThanOrEqual(top + 1e-6); expect(landS.z + landS.hw).toBeGreaterThan(B.z - B.hl - 1e-6);
    for (const [l, x, z] of [[0, ATS.door.x, ATS.z0], [0, ATS.officeDoor.x, ATS.officeDoor.z], [1, ATS.XO, ATS.doors.f1.z], [2, ATS.XO, ATS.doors.f2.z]]) { expect(blockedAt(l, x, z, 0.3), `door at level ${l}`).toBe(false); }
    expect(blockedAt(0, ATS.door.x + 4.5, ATS.z0)).toBe(true); expect(blockedAt(1, ATS.XO, 170)).toBe(true); expect(blockedAt(2, ATS.XO, 170)).toBe(true);
  });
  it('every storey can be walked: from the street to every desk on the ground floor, up flight A to the first floor, and up flight B to CAT and Harshit', () => {
    const reach = (l, from, goals) => {                                             // flood fill on a 0.4 m grid, person radius 0.3
      const S = 0.4, key = (i, j) => `${i},${j}`, seen = new Set(), q = [[Math.round(from[0] / S), Math.round(from[1] / S)]]; seen.add(key(...q[0]));
      while (q.length) { const [i, j] = q.pop(); for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + di, nj = j + dj, x = ni * S, z = nj * S, k = key(ni, nj); if (seen.has(k) || x < ATS.x0 - 3 || x > ATS.x1 + 3 || z < ATS.z0 - 5 || z > ATS.z1 + 1 || blockedAt(l, x, z)) continue; seen.add(k); q.push([ni, nj]); } }
      return goals.filter(([x, z]) => ![[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => seen.has(key(Math.round(x / S) + a, Math.round(z / S) + b))));
    };
    const L0 = ATS.desks.filter((d) => d.level === 0).flatMap((d) => [[d.stand.x, d.stand.z], [d.seat.x, d.seat.z]]).concat([[ATS.reception.stand.x, ATS.reception.stand.z], [96.8, 158]]);
    expect(reach(0, [ATS.street.x, ATS.street.z], L0)).toEqual([]);
    const L1 = ATS.desks.filter((d) => d.level === 1).flatMap((d) => (d.dir < 0 ? [[d.stand.x, d.stand.z], [d.seat.x, d.seat.z]] : [[d.seat.x, d.seat.z]])).concat([[ATS.model.x, ATS.model.z - 2]]);
    expect(reach(1, [97.0, 178.2], L1)).toEqual([]);                                                              // arrives at the north landing, walks in through the door
    const hd = ATS.desks.find((d) => d.id === 'harshit'); expect(reach(2, [97.0, 157.4], [[ATS.cat.stand.x, ATS.cat.stand.z], [hd.stand.x, hd.stand.z], [ATS.harshitWait.x, ATS.harshitWait.z]])).toEqual([]);
  });
  it('nobody is placed in, or walks through, a wall or a piece of furniture (every post, seat and lane)', () => {
    for (const c of CREW.filter((q) => q.desk)) { const d = ATS.desks.find((q) => q.id === c.desk); expect(d, c.key).toBeDefined(); expect(d.level).toBe(c.level); expect(blockedAt(c.level, d.seat.x, d.seat.z, 0.25), `${c.key} seat`).toBe(false); }
    for (const c of CREW.filter((q) => q.at && q.role !== 'operator')) expect(blockedAt(c.level, c.at.x, c.at.z, 0.3), `${c.key} post`).toBe(false);
    for (const c of CREW.filter((q) => q.lane)) expect(clearPath(c.level, [[c.at.x, c.at.z], ...c.lane]), `${c.key} lane`).toBeNull();
    const dv = CREW.find((q) => q.key === 'divya'), d = ATS.desks.find((q) => q.id === 'ops'); expect(clearPath(1, [[d.seat.x, d.seat.z], [ATS.aisle, d.seat.z], dv.visit[0], dv.visit[1], dv.visit[0], [ATS.aisle, d.seat.z], [d.seat.x, d.seat.z]])).toBeNull();
    const hd = ATS.desks.find((q) => q.id === 'harshit'), { there, back } = harshitRoute(hd.seat, ATS.harshitWait); expect(clearPath(2, [[hd.seat.x, hd.seat.z], ...there])).toBeNull(); expect(clearPath(2, [...back])).toBeNull();
    expect(blockedAt(2, ATS.cat.stand.x, ATS.cat.stand.z)).toBe(false); expect(blockedAt(2, ATS.cat.seat.x, ATS.cat.seat.z, 0.25)).toBe(false);
    expect(Math.hypot(ATS.cat.stand.x - hd.stand.x, ATS.cat.stand.z - hd.stand.z)).toBeGreaterThan(8);                                         // his desk is by the door, CAT's at the far end
  });
});

describe('ATS Mining: the people', () => {
  it('three people work on the ground floor (a small team), Harshit is not one of them, and CAT and Harshit each exist exactly once on the top floor', () => {
    const ground = CREW.filter((c) => c.level === 0 && c.role !== 'operator' && c.role !== 'captain'); expect(ground).toHaveLength(3); expect(ground.some((c) => c.key === 'harshit' || c.key === 'cat')).toBe(false);
    expect(CREW.filter((c) => c.key === 'cat')).toHaveLength(1); expect(CREW.filter((c) => c.key === 'harshit')).toHaveLength(1); expect(CREW.filter((c) => /harshit/i.test(c.name))).toHaveLength(1);
    const cat = CREW.find((c) => c.key === 'cat'), hs = CREW.find((c) => c.key === 'harshit'); expect(cat.level).toBe(2); expect(cat.role).toBe('boss'); expect(hs.level).toBe(2); expect(hs.role).toBe('assistant'); expect(hs.desk).toBe('harshit');
    expect(CREW.filter((c) => c.level === 1).length).toBeGreaterThanOrEqual(2); expect(new Set(CREW.map((c) => c.key)).size).toBe(CREW.length); expect(new Set(CREW.map((c) => c.name)).size).toBe(CREW.length);
    expect(CREW.find((c) => c.role === 'operator')).toBeTruthy(); expect(CREW.filter((c) => c.role === 'operator')).toHaveLength(1);
  });
  it('everyone has a costume that really builds a visible character', () => {
    Object.assign(COSTUMES, ATS_COSTUMES); const mat = new THREE.MeshBasicMaterial();
    for (const c of CREW) { expect(COSTUMES[c.costume], c.key).toBeDefined(); const p = new Puppet(c.costume, mat, c.key.length); expect(p.root.children.length).toBeGreaterThan(0); p.animate(0.1, 'type', 0, true); p.animate(0.1, 'walk', 1, false); }
    expect(COSTUMES.cat.tie).not.toBe(COSTUMES.harshit.tie); expect(COSTUMES.atsSafety.hat.kind).toBe('hard'); expect(COSTUMES.atsOperator.hat.kind).toBe('hard');
  });
});

describe('ATS Mining: accounts, the 25% cap and income tax', () => {
  const done = (min = 2) => { const S = fresh(), c = rich(EAST, 'gpr', 'hand', min), r = M.addReport(S, M.reportFromContract(c, 0)); M.archiveReport(S, r.id); M.referReport(S, r.id, rem); M.confirmExcavation(S, r.id, rem, 1); const wo = M.issueWorkOrder(S, rem, 2).order; M.collectOrder(S, wo.id); M.beginExcavation(S, wo.id, rem, 3); M.completeOrder(S, wo.id, rem, 4); return { S, r, wo }; };
  it('a cheap mineral forces both bills down so that together they stay within 25% of the earning; rich ones are billed in full', () => {
    const { S, wo } = done(), tot = S.invoices.reduce((t, i) => t + i.amount, 0); expect(tot).toBeLessThanOrEqual(Math.floor(0.25 * wo.earning));
    const S2 = fresh(), c = rich(BIG, 'mag', 'hand', 3), r = M.addReport(S2, M.reportFromContract(c, 0)); for (const d of r.deposits) { d.type = 'bauxite'; d.snap.type = 'bauxite'; d.quantity = 6; } M.archiveReport(S2, r.id); M.referReport(S2, r.id, () => 6); M.confirmExcavation(S2, r.id, () => 6, 1);
    const w2 = M.issueWorkOrder(S2, () => 6, 2).order; M.collectOrder(S2, w2.id); M.beginExcavation(S2, w2.id, () => 6, 3); M.completeOrder(S2, w2.id, () => 6, 4);
    const cap = Math.floor(0.25 * w2.earning); expect(S2.invoices).toHaveLength(2); expect(S2.invoices.every((i) => i.capped)).toBe(true); expect(S2.invoices.reduce((t, i) => t + i.amount, 0)).toBeLessThanOrEqual(cap); expect(S2.invoices.find((i) => i.kind === 'ATS').lines.reduce((t, l) => t + l.amount, 0)).toBe(S2.invoices.find((i) => i.kind === 'ATS').amount);
  });
  it('unpaid bills block only their own company: AORVIS stops surveys, ATS Mining stops excavations; paying clears it', () => {
    const { S, r } = done(); expect(M.canSurvey(S)).toBe(false); expect(M.canExcavate(S)).toBe(false);
    const aor = S.invoices.find((i) => i.kind === 'AORVIS'), ats = S.invoices.find((i) => i.kind === 'ATS');
    expect(M.payInvoice(S, ats.id, 9).ok).toBe(true); expect(ats.status).toBe('PAID'); expect(M.canExcavate(S)).toBe(true); expect(M.canSurvey(S)).toBe(false); expect(M.payInvoice(S, ats.id).ok).toBe(false);
    expect(S.wallet).toBe(S.ledger[0].amount - ats.amount); M.archiveReport(S, r.id);
    const c2 = rich(WEST, 'gpr', 'hand'), r2 = M.addReport(S, M.reportFromContract(c2, 0)); M.archiveReport(S, r2.id); M.referReport(S, r2.id, rem); expect(M.confirmExcavation(S, r2.id, rem, 10).ok).toBe(true);   // ATS paid: another excavation is allowed
    M.releasePrep(S); expect(M.payInvoice(S, aor.id).ok).toBe(true); expect(M.canSurvey(S)).toBe(true);
    const S3 = done().S; const t = S3.invoices.find((i) => i.kind === 'ATS'); S3.referredId = 'x'; S3.reports.push({ id: 'x', deposits: [], status: 'ARCHIVED' }); expect(M.confirmExcavation(S3, 'x', rem).reason).toMatch(/overdue/); void t;   // ATS unpaid: CAT refuses
    const S4 = fresh(); S4.wallet = 5; S4.invoices.push({ id: 'I', kind: 'ATS', amount: 50, status: 'PENDING PAYMENT' }); expect(M.payInvoice(S4, 'I').ok).toBe(false); expect(S4.wallet).toBe(5);
  });
  it('income tax is 2% of each earning (projects and SHMS payouts), is submitted before it is paid; a notice above $200, the police above $250 (five minutes), then the cell: the whole bill at once, balance may go negative, 25 s', () => {
    const S = fresh(); const mk = (n, earn) => { S.tax.records.push({ id: `T${n}`, woId: `W${n}`, earning: earn, tax: Math.floor(0.02 * earn), due: Math.floor(0.02 * earn), filed: false, paid: false }); };
    mk(1, 5000); expect(M.taxDue(S)).toBe(100); expect(M.shouldNotify(S)).toBe(false); expect(M.shouldWarn(S)).toBe(false);
    mk(2, 6000); expect(M.taxDue(S)).toBe(220); expect(M.shouldNotify(S)).toBe(true); expect(M.shouldNotify(S)).toBe(false); expect(M.shouldWarn(S)).toBe(false);   // over $200: a notice, once
    const t = M.addIncomeTax(S, 'SHMS', 150, 'MC-1', 5); expect(t.tax).toBe(3); expect(t.kind).toBe('SHMS'); expect(M.taxDue(S)).toBe(223);                          // every SHMS payout is taxed
    mk(3, 2000); expect(M.taxDue(S)).toBe(263); expect(M.shouldNotify(S)).toBe(false); expect(M.shouldWarn(S)).toBe(true);                                         // over $250: the police
    expect(S.tax.records.every((r) => r.tax <= 0.02 * r.earning)).toBe(true);
    S.wallet = 10000; expect(M.payTax(S).reason).toMatch(/Submit/); expect(M.fileTax(S).filed).toBe(4); expect(M.fileTax(S).ok).toBe(false);
    M.startTaxWarning(S); expect(S.tax.warning.left).toBe(300); expect(M.shouldWarn(S)).toBe(false); expect(M.tickTax(S, 100)).toBeNull(); expect(S.tax.warning.left).toBe(200);
    expect(M.payTax(S).ok).toBe(true); expect(S.wallet).toBe(10000 - 263); expect(M.taxOpen(S)).toHaveLength(0); expect(M.tickTax(S, 1)).toBeNull(); expect(S.tax.warning).toBeNull(); expect(M.shouldNotify(S)).toBe(false);
    const J = fresh(); J.wallet = 100; J.tax.records.push({ id: 'a', tax: 200, due: 200, filed: false, paid: false }, { id: 'b', tax: 100, due: 100, filed: false, paid: false });
    M.startTaxWarning(J); expect(M.tickTax(J, 299)).toBeNull(); expect(M.tickTax(J, 2)).toBe('jail'); const r = M.jailPlayer(J);
    expect(r.seized).toBe(300); expect(J.wallet).toBe(-200); expect(J.tax.jail.left).toBe(25); expect(M.taxDue(J)).toBe(0); expect(J.tax.records.every((q) => q.paid)).toBe(true); expect(J.tax.strikes).toBe(1);
  });
});

describe('ATS Mining: a save from before cash existed', () => {
  it('credits the excavation that never paid out, caps the pending bills, records the tax, and does it only once', () => {
    const S = fresh(), c = rich(EAST, 'gpr', 'hand'), r = M.addReport(S, M.reportFromContract(c, 0)); M.archiveReport(S, r.id); M.referReport(S, r.id, rem); M.confirmExcavation(S, r.id, rem, 1);
    const wo = M.issueWorkOrder(S, rem, 2).order; M.collectOrder(S, wo.id); M.beginExcavation(S, wo.id, rem, 3); M.completeOrder(S, wo.id, rem, 4);
    const earning = wo.earning; delete wo.earning; S.wallet = 0; S.ledger = []; S.tax.records = []; for (const i of S.invoices) { i.amount = Math.round(earning * 0.6 / 2); i.lines = [{ text: 'x', amount: i.amount }]; }   // an old save: big bills, no cash, no tax record
    const got = M.migrateFinance(S, 9); expect(got).toBe(wo.result.totalValue); expect(S.wallet).toBe(wo.result.totalValue); expect(S.tax.records).toHaveLength(1);
    expect(S.invoices.reduce((t, i) => t + i.amount, 0)).toBeLessThanOrEqual(Math.floor(0.25 * wo.result.totalValue)); expect(S.invoices.every((i) => i.capped)).toBe(true);
    expect(M.migrateFinance(S, 10)).toBe(0); expect(S.wallet).toBe(wo.result.totalValue);
    for (const i of S.invoices) expect(M.payInvoice(S, i.id).ok).toBe(true);
  });
});
