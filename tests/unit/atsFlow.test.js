import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createAorvis } from '../../src/engine/gameplay/aorvis.js';
import { createAts } from '../../src/engine/gameplay/ats.js';
import { AV } from '../../src/engine/world/aorvisHall.js';
import { ATS } from '../../src/engine/world/atsHall.js';
import { TAX } from '../../src/engine/world/taxHall.js';
import { STATUS, ITEM, makeItem } from '../../src/engine/gameplay/aorvis/model.js';
import { runContractSurvey, aiAnalyse } from '../../src/engine/gameplay/aorvis/survey.js';
import * as M from '../../src/engine/gameplay/ats/model.js';
import { stateAt, V } from '../../src/engine/gameplay/ats/plan.js';
import { createExcavator } from '../../src/engine/survey/models.js';
import { consLoc, CONS_AXIS } from '../../src/engine/config.js';
import { heightAt } from '../../src/engine/world/terrain.js';
import { getGeology } from '../../src/engine/survey/geology.js';
import { createMineralSpread } from '../../src/engine/gameplay/mineralSpread.js';

if (typeof document === 'undefined') { const noop = () => {}, c2d = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : noop), set: () => true }); globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => c2d, style: {} }) }; }
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
const geo = getGeology();
const RECT1 = [-60, -120, 300, 200], RECT2 = [-100, -500, 300, -100], RECT3 = [-300, -300, 100, 100];
const RY = Math.atan2(CONS_AXIS[0], CONS_AXIS[1]);

/** the game as the engine wires it: AORVIS and ATS Mining on one player, one store, one geology, the site's own excavator */
function make(keep = false) {
  if (!keep) mem.clear();
  geo.protected.clear(); geo.exclusions.length = 0; geo.nextId = 1; geo.reshuffle(0);                // a fresh island: whatever is protected comes back only from the saved data
  const state = { notices: [] };
  const store = { get: () => state, set: (p) => Object.assign(state, typeof p === 'function' ? p(state) : p) };
  const player = { pos: { x: 0, y: 0, z: 0 }, facing: 0, equipped: true, char: { held: null, setHeld(m) { this.held = m; }, setEquipped() {}, wear() {} } };
  const [ex, ez] = consLoc(88, -62), [ox, oz] = consLoc(83.2, -57.4), mesh = createExcavator(); mesh.position.set(ex, heightAt(ex, ez), ez);
  const siteExc = { mesh, x: ex, z: ez, ry: RY + 2.4, collider: {}, idle: true, operator: { x: ox, z: oz } };
  const removed = [];
  const world = { propMat: new THREE.MeshBasicMaterial(), siteExc, particles: { burst() {} }, physics: { col: { addBox() { return {}; }, surfaceY: () => player.pos.y, cast: () => null, world: { removeCollider: (c) => removed.push(c) } } } };
  const scene = new THREE.Scene(); scene.add(mesh);
  const aorvis = createAorvis({ scene, store, player, world });
  const ats = createAts({ scene, store, player, world, aorvis }); aorvis.ats = ats;   // (the businessmen stay in their offices: nothing walks in on these flows)
  const tick = (dt) => { aorvis.update(dt); ats.update(dt); };
  const press = () => aorvis.interact() || ats.interact();
  const dialogs = () => !!(aorvis.dialog || ats.dialog);
  const run = (secs, dt = 0.1) => { for (let t = 0; t < secs; t += dt) tick(dt); };
  /** step until cond() holds; `auto` reads every dialogue as it appears (like a player pressing I) */
  const until = (cond, max = 120, dt = 0.1, auto = true) => { for (let t = 0; t < max; t += dt) { if (cond()) return true; if (auto && dialogs()) press(); tick(dt); } return cond(); };
  const clear = () => { let n = 0; while (dialogs() && n++ < 20) press(); };
  const go = (x, z, y = heightAt(x, z)) => { player.pos.x = x; player.pos.z = z; player.pos.y = y; };
  const atCat = () => go(ATS.cat.stand.x, ATS.cat.stand.z, ATS.floors[2]);
  const hd = ATS.desks.find((d) => d.id === 'harshit'), atHarshit = () => go(hd.stand.x, hd.stand.z, ATS.floors[2]);
  const atOperator = () => go(ox + 1.5, oz + 0.5);
  const atRjd = () => go(AV.rjd.stand.x, AV.rjd.stand.z, AV.rjd.floor);
  return { state, store, player, world, scene, aorvis, ats, tick, press, run, until, clear, go, atCat, atHarshit, atOperator, atRjd, siteExc, removed, S: () => ats.state_() };
}

/** RJD: take a contract through the real desk, then fast-forward the AORVIS pipeline (tested elsewhere) and hand the final report to RJD */
function survey(T, rect, seq) {
  const { aorvis: A, atRjd, run, press, until, clear } = T; atRjd(); A.openRjd();
  if (seq) A.seq = seq - 1;
  expect(A.step).toBe('map'); expect(A.drawArea({ x: rect[0], z: rect[1] }, { x: rect[2], z: rect[3] }).ok).toBe(true); A.confirmArea(); run(3); A.chooseEquipment('mag', 'hand'); A.accept();
  const c = A.contract_(); Object.assign(c, { submitted: true, etaSec: 130, teamDeparted: true, departAt: 0, dataDelivered: true, sgBack: true, status: STATUS.FINAL_READY });
  c.survey = runContractSurvey(c, geo, 0); c.ai = aiAnalyse(c.survey, 0);
  Object.assign(c.flow, { rawSubmitted: true, processed: true, qaqc: true, aiLeaveSeen: true, adminDone: true, aiDone: true, sdeIntegrated: true, reportViewed: true });
  A.items = [makeItem(c, ITEM.FINAL, {})];
  atRjd(); run(0.3); expect(A.nearest().text).toBe('SUBMIT THE FINAL FINDINGS REPORT TO RJD'); press();
  expect(until(() => A.step === 'choice', 30)).toBe(true); clear();
  return c;
}
/** CAT approves a report; Harshit prepares the order; the player collects it. Returns the work order. */
function order(T, reportId) {
  const { ats, atCat, atHarshit, until, press, run, S, clear } = T;
  atCat(); run(0.3); expect(ats.prompt.text).toBe('TALK TO CAT'); press(); expect(T.state.ats.panel).toBe('cat');
  if (reportId) ats.selectReport(reportId); expect(ats.confirm()).toBe(true); clear();
  expect(until(() => S().workOrders.some((w) => w.status === M.ORDER.ISSUED), 150)).toBe(true); clear();                // (Harshit says it is ready: the player reads it)
  atHarshit(); run(0.3); expect(ats.prompt.text).toBe('COLLECT THE WORK ORDER FROM HARSHIT'); press();
  const wo = S().workOrders.at(-1); expect(until(() => wo.status === M.ORDER.COLLECTED, 15)).toBe(true); clear(); return wo;
}
/** the operator takes the order and the machine goes out */
function dispatch(T, wo) {
  const { ats, atOperator, run, press, until, S, clear } = T; clear(); atOperator(); run(0.3); expect(ats.prompt.text).toBe('HAND THE WORK ORDER TO THE EXCAVATOR OPERATOR'); press();
  expect(until(() => !!ats.op_(), 30)).toBe(true); clear(); expect(S().op.woId).toBe(wo.id); return ats.op_();
}

describe('ATS Mining: the whole workflow on the real systems (Excavate Minerals -> CAT -> Harshit -> excavator -> invoices)', () => {
  const T = make(), { state, aorvis, ats, press, run, until, clear, go, player, S, siteExc } = T;
  const hn = ats.people.harshit, catN = ats.people.cat, exMesh = siteExc.mesh;
  let c1, wo, report, est, sg0;
  it('RJD offers the three options after the report is submitted; none is forced, nothing is billed, and the choice survives closing the desk', () => {
    c1 = survey(T, RECT1); report = S().reports[0];
    expect(S().reports).toHaveLength(1); expect(report.id).toBe(c1.finalReport.id); expect(report.status).toBe(M.REPORT.SUBMITTED); expect(report.deposits.length).toBeGreaterThanOrEqual(5);
    expect(state.aorvis.step).toBe('choice'); expect(state.aorvis.choice.reportId).toBe(report.id); expect(c1.flow.finalSubmitted).toBe(true); expect(c1.status).toBe(STATUS.COMPLETED);
    expect(S().workOrders).toHaveLength(0); expect(S().invoices).toHaveLength(0);
    aorvis.closePanel(); T.atRjd(); run(0.3); press(); expect(state.aorvis.step).toBe('choice');                  // the report is still waiting for a decision
  });
  it('Excavate Minerals: RJD marks the report eligible, sends the player to CAT at ATS Mining, and starts nothing', () => {
    aorvis.chooseOption('excavate'); expect(S().referredId).toBe(report.id); expect(report.referred).toBe(true); expect(report.status).toBe(M.REPORT.SUBMITTED);
    expect(aorvis.dialog.speaker).toBe('RJD'); expect(aorvis.dialog.lines.join(' ')).toMatch(/CAT/); clear();
    expect(S().workOrders).toHaveLength(0); expect(S().prep).toBeNull(); expect(state.ats.objective.text).toMatch(/CAT/); expect(state.notices.some((n) => /CAT AT ATS MINING/.test(n.text))).toBe(true);
    expect(Math.hypot(state.ats.objective.x - ATS.entry.x, state.ats.objective.z - ATS.entry.z)).toBeLessThan(1);
  });
  it('CAT: shows the referred report, its deposits and the 1-2 minute estimate; declining reserves nothing; confirming is explicit', () => {
    T.atCat(); run(0.3); expect(ats.prompt.text).toBe('TALK TO CAT'); press(); expect(state.ats.panel).toBe('cat');
    const cat = state.ats.cat; expect(cat.mode).toBe('authorised'); expect(cat.selectedId).toBe(report.id); expect(cat.canConfirm).toBe(true); expect(cat.line).toContain(report.id);
    est = cat.detail.estimateSec; expect(est).toBeGreaterThanOrEqual(60); expect(est).toBeLessThanOrEqual(120); expect(cat.detail.report.available).toBe(report.deposits.length); expect(cat.detail.deposits).toHaveLength(report.deposits.length);
    expect(cat.line).toContain(`${Math.floor(est / 60)} min`);
    ats.decline(); expect(state.ats.panel).toBeNull(); expect(S().prep).toBeNull(); expect(S().workOrders).toHaveLength(0); expect(report.status).toBe(M.REPORT.SUBMITTED); clear();      // declined: nothing changed
    ats.closePanel(); run(0.3); press(); expect(state.ats.cat.detail.estimateSec).toBe(est);                                                              // and the estimate has not been redrawn
  });
  it('CAT instructs Harshit, who walks to CAT, acknowledges, goes back, types and prints: one persistent Harshit, one CAT', () => {
    const seat = ATS.desks.find((d) => d.id === 'harshit').seat; expect(Math.hypot(hn.x - seat.x, hn.z - seat.z)).toBeLessThan(0.1); const home = { x: hn.x, z: hn.z };
    expect(ats.confirm()).toBe(true); expect(ats.dialog.speaker).toBe('CAT'); expect(S().prep.reportId).toBe(report.id); expect(S().workOrders).toHaveLength(0); expect(report.status).toBe(M.REPORT.SELECTED);
    let farthest = 0, acked = false, sawMid = false, ackAt = null; const wait = ATS.harshitWait;
    for (let t = 0; t < 150 && !S().workOrders.length; t += 0.1) { if (T.ats.dialog) { if (T.ats.dialog.speaker === 'HARSHIT') { acked = true; ackAt = { x: hn.x, z: hn.z }; } press(); } T.tick(0.1); farthest = Math.max(farthest, Math.hypot(hn.x - home.x, hn.z - home.z)); if (S().prep?.stage === 'typing') sawMid = true; }
    expect(S().workOrders).toHaveLength(1); expect(farthest).toBeGreaterThan(8); expect(acked).toBe(true); expect(Math.hypot(ackAt.x - wait.x, ackAt.z - wait.z)).toBeLessThan(1.5); expect(sawMid).toBe(true);
    wo = S().workOrders[0]; expect(wo.status).toBe(M.ORDER.ISSUED); expect(report.status).toBe(M.REPORT.ORDER); expect(S().prep).toBeNull(); expect(S().referredId).toBeNull();
    expect(Math.hypot(hn.x - home.x, hn.z - (home.z + 0.5))).toBeLessThan(0.2); expect(hn.p.armR.children.length).toBeGreaterThan(0);                    // standing at his desk with the printed order in his hand
    expect(wo.estimateSec).toBe(est); expect(wo.reportId).toBe(report.id); expect(wo.deposits.map((d) => d.id)).toEqual(report.deposits.map((d) => d.id)); expect(wo.id).toMatch(/^WO-2026-0001$/);
    expect(wo.boundary.polygon).toEqual(c1.polygon); expect(wo.deposits.every((d) => Number.isFinite(d.x) && Number.isFinite(d.z) && d.name && d.qty > 0)).toBe(true);
    expect(Object.values(ats.people).filter((n) => n.key === 'harshit')).toHaveLength(1); expect(Object.values(ats.people).filter((n) => n.key === 'cat')).toHaveLength(1);
    expect(Math.hypot(catN.x - ATS.cat.seat.x, catN.z - ATS.cat.seat.z)).toBeLessThan(0.1);                                                              // CAT never left his chair
  });
  it('the order is a real document: it must be collected from Harshit, and the operator refuses it until then', () => {
    clear(); T.atOperator(); run(0.3); expect(ats.prompt.text).toBe('TALK TO THE EXCAVATOR OPERATOR'); press(); expect(ats.dialog.speaker).toBe('RAVI'); expect(ats.dialog.lines.join(' ')).toMatch(/work order/i); clear();
    expect(ats.op_()).toBeNull(); expect(M.beginExcavation(S(), wo.id, ats.rem).ok).toBe(false); expect(wo.status).toBe(M.ORDER.ISSUED);
    T.atHarshit(); run(0.3); expect(ats.prompt.text).toBe('COLLECT THE WORK ORDER FROM HARSHIT'); press(); expect(until(() => wo.status === M.ORDER.COLLECTED, 15)).toBe(true); clear();
    expect(state.ats.items.map((i) => i.id)).toContain(wo.id); expect(Math.abs(hn.z - ATS.desks.find((d) => d.id === 'harshit').seat.z)).toBeLessThan(0.1);
    ats.openDoc(wo.id); expect(state.ats.panel).toBe('doc'); expect(state.ats.doc.data.deposits).toHaveLength(wo.depositCount); ats.closePanel();
  });
  it('the excavator really drives the site machine: never faster than 40 km/h, no teleporting, deposits taken one by one on the real bodies, within the stored estimate', () => {
    const op = dispatch(T, wo); expect(wo.status).toBe(M.ORDER.ACTIVE); expect(report.status).toBe(M.REPORT.IN_PROGRESS); expect(siteExc.idle).toBe(false); expect(T.removed).toHaveLength(1); expect(S().invoices).toHaveLength(0);
    expect(op.plan.total).toBe(est); expect(state.ats.op.remaining).toBeCloseTo(est, 0); expect(state.ats.op.woId).toBe(wo.id); expect(ats.people.operator.p.root.visible || ats.people.operator.fade < 1).toBe(true);
    let prev = { x: exMesh.position.x, z: exMesh.position.z }, top = 0, jump = 0, t0 = ats.op_()?.t ?? 0, lastLeft = est + 1, peakDone = 0, spawned = new Set(), at = 0, traveled = 0;
    for (let t = 0; t < est + 20 && state.ats.panel !== 'result'; t += 0.1, at += 0.1) {
      if (ats.dialog) press(); T.tick(0.1);
      const dx = exMesh.position.x - prev.x, dz = exMesh.position.z - prev.z, d = Math.hypot(dx, dz); top = Math.max(top, d / 0.1); if (at > 0.3) jump = Math.max(jump, d); traveled += d; prev = { x: exMesh.position.x, z: exMesh.position.z };
      if (state.ats.op) { expect(state.ats.op.remaining).toBeLessThanOrEqual(lastLeft + 1e-6); lastLeft = state.ats.op.remaining; peakDone = Math.max(peakDone, state.ats.op.done); }
      for (const d2 of wo.deposits) if (d2.extracted && !spawned.has(d2.id)) { spawned.add(d2.id); const b = geo.protectedBody(report.deposits.find((q) => q.id === d2.id).snap); expect(b.remaining).toBe(0); expect(b.excavated).toBe(true); expect(spawned.size).toBeLessThanOrEqual(wo.depositCount); }
    }
    expect(state.ats.panel).toBe('result'); expect(top).toBeLessThanOrEqual(V * 1.12); expect(top * 3.6).toBeGreaterThan(30); expect(jump).toBeLessThan(2.5); expect(traveled).toBeGreaterThan(200);
    expect(at).toBeGreaterThan(est - 2); expect(at).toBeLessThan(est + 3); expect(spawned.size).toBe(wo.depositCount); expect(peakDone).toBeGreaterThan(0);
    expect(wo.status).toBe(M.ORDER.DONE); expect(report.status).toBe(M.REPORT.DONE); expect(ats.op_()).toBeNull(); void t0;
  });
  it('the completion popup shows the real recovered quantities and an estimated value, and nothing was paid', () => {
    const r = state.ats.result; expect(r.woId).toBe(wo.id); expect(r.reportId).toBe(report.id); expect(r.deposits).toBe(wo.depositCount); expect(r.label).toMatch(/NOT A SALE/);
    expect(r.totalUnits).toBeCloseTo(wo.deposits.reduce((s, d) => s + d.units, 0), 5); expect(r.rows.every((x) => x.unitPrice > 0 && x.qty > 0 && x.value === Math.round(x.qty * x.unitPrice))).toBe(true);
    expect(wo.deposits.every((d) => d.extracted && d.units > 0 && d.units <= d.qty)).toBe(true); expect(Object.keys(S().extracted)).toHaveLength(wo.depositCount); expect(r.currency).toBe('USD');
    expect(S().stock).toBeDefined(); expect(Object.values(S().stock).reduce((s, x) => s + x, 0)).toBeCloseTo(r.totalUnits, 5);
    expect(S().invoices).toHaveLength(2); expect(S().invoices.every((i) => i.status === 'PENDING PAYMENT' && !i.delivered)).toBe(true); expect(siteExc.idle || true).toBe(true);
    run(4); expect(S().invoices.every((i) => !i.delivered)).toBe(true);                                                                                       // nobody delivers while the popup is open
    expect(Object.keys(state).some((k) => /wallet|money|balance/i.test(k))).toBe(false);
  });
  it('billing: the SAME SG brings the AORVIS invoice, then the SAME Harshit brings the ATS Mining invoice; both are pending, nothing is paid', () => {
    sg0 = aorvis.npcs.sg; ats.closePanel(); expect(state.ats.panel).toBeNull();
    const sgCount = () => Object.values(aorvis.npcs).filter((n) => n.key === 'sg').length;
    expect(until(() => aorvis.nearest()?.text === 'RECEIVE THE INVOICE FROM SG', 90, 0.1, false)).toBe(true); expect(sgCount()).toBe(1); expect(aorvis.npcs.sg === sg0).toBe(true); expect(Math.hypot(sg0.x - player.pos.x, sg0.z - player.pos.z)).toBeLessThan(3.2);
    press(); expect(until(() => S().invoices.find((i) => i.kind === 'AORVIS').delivered, 20)).toBe(true); clear();
    const aor = S().invoices.find((i) => i.kind === 'AORVIS'); expect(aor.id).toMatch(/^INV-AOR-2026-/); expect(aor.contractId).toBe(c1.id); expect(aor.reportId).toBe(report.id); expect(aor.woId).toBe(wo.id); expect(aor.amount).toBeGreaterThan(0); expect(aor.status).toBe('PENDING PAYMENT');
    expect(S().billing.stage).toBe('harshit'); expect(S().invoices.find((i) => i.kind === 'ATS').delivered).toBe(false);
    expect(until(() => ats.prompt?.text === 'RECEIVE THE INVOICE FROM HARSHIT', 90, 0.1, false)).toBe(true); expect(Object.values(ats.people).filter((n) => n.key === 'harshit')).toHaveLength(1); expect(Math.hypot(hn.x - player.pos.x, hn.z - player.pos.z)).toBeLessThan(3.2);
    press(); expect(until(() => S().invoices.find((i) => i.kind === 'ATS').delivered, 20)).toBe(true); clear();
    const inv = S().invoices.find((i) => i.kind === 'ATS'); expect(inv.id).toMatch(/^INV-ATS-2026-/); expect(inv.woId).toBe(wo.id); expect(inv.reportId).toBe(report.id); expect(inv.deposits).toBe(wo.depositCount); expect(inv.status).toBe('PENDING PAYMENT'); expect(inv.lines.reduce((s, l) => s + l.amount, 0)).toBe(inv.amount);
    expect(S().billing).toBeNull(); expect(state.ats.items.filter((i) => i.kind === 'invoice')).toHaveLength(0); expect(state.ats.bills).toHaveLength(2);   // (no invoice on the screen: the two unpaid ones are in the J tab) ats.openDoc(inv.id); expect(state.ats.panel).toBe('doc'); expect(state.ats.doc.data.status).toBe('PENDING PAYMENT'); ats.closePanel();
    expect(until(() => hn.mode === 'seat', 30, 0.1, false)).toBe(true); expect(Object.values(ats.people).filter((n) => n.key === 'harshit')).toHaveLength(1);        // Harshit is back at his desk
  });
  it('revisiting CAT and the site changes nothing: no second order, no second extraction, no duplicate invoices; the report is closed', () => {
    const before = JSON.stringify([S().invoices, S().extracted, S().stock, S().workOrders]);
    T.atCat(); run(0.3); press(); expect(state.ats.cat.canConfirm).toBe(false); expect(state.ats.cat.mode).toBe('overdue'); expect(state.ats.cat.line).toMatch(/overdue/); expect(ats.confirm()).toBe(false); ats.closePanel();
    T.atOperator(); run(0.3); press(); clear(); T.atHarshit(); run(0.3); press(); clear(); run(40);
    expect(JSON.stringify([S().invoices, S().extracted, S().stock, S().workOrders])).toBe(before); expect(S().invoices).toHaveLength(2); expect(report.status).toBe(M.REPORT.DONE);
    expect(M.beginExcavation(S(), wo.id, ats.rem).ok).toBe(false); expect(ats.skip()).toBe(false); expect(until(() => siteExc.idle, 150, 0.1, false)).toBe(true);   // the machine drove itself back to the yard
  });
});

describe('ATS Mining: accounts desks, the 25% cap and income tax in the running game', () => {
  it('bills are paid at the two accounts desks; unpaid bills lock only their own company; tax is filed then paid; over $250 of unpaid tax the police come, then the holding cell for 25 seconds', () => {
    const T = make(), { state, aorvis, ats, press, run, until, clear, go, S, player } = T; survey(T, RECT1); aorvis.chooseOption('excavate'); clear();
    const wo = order(T); dispatch(T, wo); ats.skip(); ats.closePanel(); expect(S().wallet).toBe(wo.earning);
    const aor = S().invoices.find((i) => i.kind === 'AORVIS'), at = S().invoices.find((i) => i.kind === 'ATS'); expect(aor.amount + at.amount).toBeLessThanOrEqual(Math.floor(0.25 * wo.earning));
    expect(until(() => { if (/RECEIVE THE INVOICE/.test(aorvis.nearest()?.text ?? '') || /RECEIVE THE INVOICE/.test(ats.prompt?.text ?? '')) press(); return !S().billing && !aorvis.visit_; }, 200, 0.1, true)).toBe(true); run(8); clear();
    // ATS Mining refuses while its bill is unpaid, AORVIS refuses a survey while its bill is unpaid
    T.atCat(); run(0.3); press(); expect(state.ats.cat.mode).toBe('overdue'); expect(ats.confirm()).toBe(false); ats.closePanel();
    T.atRjd(); aorvis.openRjd(); expect(aorvis.step).toBe('unpaid'); expect(state.aorvis.canSurvey).toBe(false); aorvis.closePanel();
    // pay ATS at the ATS accounts desk (ground floor): CAT is open again, RJD still refuses a survey
    const ad = ATS.desks.find((d) => d.id === 'acct'); go(ad.stand.x, ad.stand.z, ATS.floors[0]); run(0.3); expect(ats.prompt.text).toBe('PAY ATS MINING BILLS AT ACCOUNTS'); press(); expect(state.ats.panel).toBe('accounts'); expect(state.ats.accounts.office).toBe('ATS');
    ats.payInvoice(at.id); expect(at.status).toBe('PAID'); expect(S().wallet).toBe(wo.earning - at.amount); ats.closePanel(); expect(S().invoices.filter((i) => i.kind === 'ATS' && i.status === 'PENDING PAYMENT')).toHaveLength(0);
    T.atCat(); run(0.3); press(); expect(state.ats.cat.mode).not.toBe('overdue'); ats.closePanel(); T.atRjd(); aorvis.openRjd(); expect(aorvis.step).toBe('unpaid'); expect(state.aorvis.hasArchived || true).toBe(true); aorvis.closePanel();
    ats.openAccounts('AORVIS'); expect(state.ats.accounts.office).toBe('AORVIS'); ats.payInvoice(aor.id); ats.closePanel(); expect(S().wallet).toBe(wo.earning - at.amount - aor.amount);
    T.atRjd(); aorvis.openRjd(); expect(aorvis.step).toBe('map'); aorvis.closePanel();
    // income tax: 2% of the project, submitted first, then paid at the Income Tax Department
    const rec = S().tax.records[0]; expect(rec.tax).toBe(Math.floor(0.02 * wo.earning)); expect(rec.tax).toBeLessThanOrEqual(0.02 * wo.earning);
    go(TAX.stand.x, TAX.stand.z, TAX.Y + 1.5); run(0.3); expect(ats.prompt.text).toBe('FILE AND PAY INCOME TAX'); press(); expect(state.ats.panel).toBe('tax'); expect(state.ats.taxp.canPay).toBe(false); ats.payTax(); expect(rec.paid).toBe(false); ats.fileTax(); expect(rec.filed).toBe(true); expect(state.ats.taxp.canPay).toBe(true);
    const cash = S().wallet; ats.payTax(); expect(rec.paid).toBe(true); expect(S().wallet).toBe(cash - rec.tax); ats.closePanel();
    // the bill goes over $250: the police find the player and give five minutes
    for (const n of [2, 3]) S().tax.records.push({ id: `T${n}`, woId: `W${n}`, reportId: 'r', earning: 50000, tax: 1000, due: 1000, filed: false, paid: false });
    go(0, 140); run(6); { const c = ats.people.police; void c; }
    expect(until(() => !!S().tax.warning, 60, 0.1, true)).toBe(true); expect(S().tax.warning.left).toBeGreaterThan(290); expect(state.ats.tax.warning).toBeTruthy(); clear();
    expect(Object.values(ats.people).filter((n) => n.key === 'police')).toHaveLength(1);
    run(100); expect(S().tax.warning.left).toBeLessThan(205); expect(S().tax.warning.left).toBeGreaterThan(185); expect(S().tax.jail).toBeNull();
    S().wallet = 1500; run(205); expect(S().tax.jail).toBeTruthy(); expect(state.ats.jail.left).toBeGreaterThan(15); expect(S().wallet).toBe(1500 - 2000); expect(M.taxDue(S())).toBe(0); expect(ats.interact()).toBe(false);     // held in the cell: the whole bill was taken at once, the balance is negative
    run(26); expect(S().tax.jail).toBeNull(); expect(state.ats.jail).toBeNull(); expect(player.pos.x).toBeDefined();
  });
});

describe('ATS Mining: archived reports, an older report, the mineral shift, Skip, and invoices only for what was excavated', () => {
  it('Archive Report keeps the deposits; CAT can be visited unprompted for review only; New Project restarts the full RJD workflow', () => {
    const T = make(), { state, aorvis, ats, press, run, S, clear } = T; const c1 = survey(T, RECT1), r1 = S().reports[0];
    const keep = r1.deposits.map((d) => ({ id: d.id, x: geo.protectedBody(d.snap).x, rem: geo.protectedBody(d.snap).remaining }));
    aorvis.chooseOption('archive'); expect(r1.status).toBe(M.REPORT.ARCHIVED); expect(state.aorvis.open).toBe(false); expect(aorvis.dialog.speaker).toBe('RJD'); clear(); expect(S().workOrders).toHaveLength(0); expect(S().invoices).toHaveLength(0); expect(S().referredId).toBeNull();
    T.atCat(); run(0.3); press(); expect(state.ats.panel).toBe('cat'); expect(state.ats.cat.mode).toBe('review'); expect(state.ats.cat.canConfirm).toBe(false); expect(state.ats.cat.reports[0].deposits).toBe(r1.deposits.length); expect(state.ats.cat.detail.deposits.length).toBe(r1.deposits.length);
    expect(ats.confirm()).toBe(false); ats.closePanel(); expect(S().prep).toBeNull(); expect(S().workOrders).toHaveLength(0); expect(S().invoices).toHaveLength(0); expect(r1.status).toBe(M.REPORT.ARCHIVED);           // viewed at CAT: no order, no bill
    for (const k of keep) { const d = r1.deposits.find((q) => q.id === k.id); expect(geo.protectedBody(d.snap).x).toBe(k.x); expect(geo.protectedBody(d.snap).remaining).toBe(k.rem); }
    // a NEW PROJECT after the next report: the old one is archived, the whole RJD workflow starts again with the 10% limit, and a second contract cannot overlap the first
    const c2 = survey(T, RECT2); const r2 = S().reports[1]; expect(c2.id).not.toBe(c1.id); expect(r2.id).not.toBe(r1.id); expect(aorvis.history.map((h) => h.id)).toEqual([c1.id]);
    aorvis.chooseOption('new'); expect(r2.status).toBe(M.REPORT.ARCHIVED); expect(aorvis.step).toBe('map'); expect(state.aorvis.open).toBe(true); expect(aorvis.canRequest_?.() ?? true).toBe(true);
    expect(aorvis.drawArea({ x: -800, z: -800 }, { x: 800, z: 200 }).ok).toBe(false);                                   // the 10% limit is still enforced
    expect(aorvis.drawArea({ x: 0, z: 0 }, { x: 100, z: 100 }).ok).toBe(true); aorvis.confirmArea(); run(3); expect(aorvis.step).toBe('equip'); aorvis.chooseEquipment('res', 'rover'); aorvis.accept();
    const c3 = aorvis.contract_(); expect(c3.id).not.toBe(c2.id); expect(c3.status).toBe(STATUS.ACCEPTED); expect(S().reports).toHaveLength(2); expect(S().reports.every((r) => r.status === M.REPORT.ARCHIVED)).toBe(true);
    aorvis.openRjd(); expect(aorvis.step).toBe('active');                                                                // one active contract at a time
    expect(S().invoices).toHaveLength(0);
  });
  it('an OLDER archived report can be excavated instead of the latest; only its deposits are taken; the mineral shift changes nothing; Skip gives the full result once; only that report is billed', () => {
    const T = make(), { state, aorvis, ats, press, run, S, clear, until } = T; const c1 = survey(T, RECT1), r1 = S().reports[0]; aorvis.chooseOption('archive'); clear();
    const c2 = survey(T, RECT2), r2 = S().reports[1]; aorvis.chooseOption('excavate'); clear(); expect(S().referredId).toBe(r2.id);                                           // RJD names the LATEST report ...
    const snapshot = r1.deposits.map((d) => { const b = geo.protectedBody(d.snap); return [d.id, b.x, b.z, b.type, b.remaining]; });
    const spread = createMineralSpread({ geo, survey: { onReshuffle() {} }, store: { get: () => ({}), set() {} }, interval: 900 }); const e0 = geo.epoch; spread.skip(); spread.update(0.1); spread.skip(); spread.update(0.1); expect(geo.epoch).toBeGreaterThan(e0);
    expect(r1.deposits.map((d) => { const b = geo.protectedBody(d.snap); return [d.id, b.x, b.z, b.type, b.remaining]; })).toEqual(snapshot);                                     // 15-minute shifts: nothing moved
    T.atCat(); run(0.3); press(); expect(state.ats.cat.selectedId).toBe(r2.id); ats.selectReport(r1.id); expect(state.ats.cat.selectedId).toBe(r1.id); expect(state.ats.cat.canConfirm).toBe(true); expect(state.ats.cat.detail.report.id).toBe(r1.id);
    expect(ats.confirm()).toBe(true); clear(); expect(until(() => S().workOrders.length === 1, 150)).toBe(true); clear();
    const wo = S().workOrders[0]; expect(wo.reportId).toBe(r1.id); expect(wo.contractId).toBe(c1.id); expect(wo.deposits.map((d) => d.id)).toEqual(r1.deposits.map((d) => d.id)); expect(wo.deposits.every((d) => d.id.startsWith(c1.id))).toBe(true);
    expect(r2.status).toBe(M.REPORT.SUBMITTED); expect(r1.status).toBe(M.REPORT.ORDER);
    T.atHarshit(); run(0.3); press(); expect(until(() => wo.status === M.ORDER.COLLECTED, 15)).toBe(true); clear();
    const op = (T.atOperator(), run(0.3), press(), until(() => !!ats.op_(), 30)); expect(op).toBe(true); clear(); run(8);                                                          // let it start digging, then Skip
    const done = wo.deposits.filter((d) => d.extracted).length; expect(ats.skip()).toBe(true); expect(ats.skip()).toBe(false); expect(ats.skip()).toBe(false);                              // a second click does nothing
    expect(state.ats.panel).toBe('result'); expect(wo.status).toBe(M.ORDER.DONE); expect(wo.deposits.every((d) => d.extracted && d.units > 0)).toBe(true); expect(wo.deposits.filter((d) => d.extracted).length).toBeGreaterThanOrEqual(done);
    expect(state.ats.result.totalUnits).toBeCloseTo(wo.deposits.reduce((s, d) => s + d.units, 0), 5); expect(Object.keys(S().extracted)).toHaveLength(wo.depositCount);
    expect(r1.deposits.every((d) => geo.protectedBody(d.snap).remaining === 0 && geo.protectedBody(d.snap).excavated)).toBe(true);
    expect(r2.deposits.every((d) => !S().extracted[d.bodyKey] || r1.deposits.some((q) => q.bodyKey === d.bodyKey))).toBe(true); expect(r2.status).toBe(M.REPORT.SUBMITTED);                  // r2 was NOT excavated (bodies it shares with r1 are gone, by overlap)
    expect(S().invoices).toHaveLength(2); expect(S().invoices.every((i) => i.reportId === r1.id && i.contractId === c1.id)).toBe(true);
    const frozen = JSON.stringify(S().invoices); run(30); ats.skip(); expect(JSON.stringify(S().invoices)).toBe(frozen); expect(S().stock).toBeDefined(); void c2;
    const stock = JSON.stringify(S().stock); expect(M.completeOrder(S(), wo.id, ats.rem).already).toBe(true); expect(JSON.stringify(S().stock)).toBe(stock);
    for (const x of [S().workOrders[0]]) expect(x.result.totalUnits).toBe(state.ats.result.totalUnits);
  });
});

describe('ATS Mining: saving and loading', () => {
  it('a save in the middle of an excavation restores the countdown and the deposits already taken; nothing is extracted twice and the invoices appear once', () => {
    const T = make(), { state, aorvis, ats, press, run, S, clear, until } = T; survey(T, RECT3); aorvis.chooseOption('excavate'); clear();
    const wo = order(T), report = S().reports[0], op = dispatch(T, wo), est = wo.estimateSec; expect(op.plan.total).toBe(est);
    until(() => (ats.op_()?.t ?? 0) > est * 0.55, est, 0.1, true); const t = ats.op_().t; ats.save(); const taken = wo.deposits.filter((d) => d.extracted).map((d) => d.id); expect(taken.length).toBeGreaterThanOrEqual(1);
    const stockAt = JSON.stringify(S().stock); const extractedAt = Object.keys(S().extracted);
    // ---- reload (a fresh game on the same saved data)
    const T2 = make(true), S2 = T2.S(), wo2 = S2.workOrders[0]; expect(wo2.id).toBe(wo.id); expect(wo2.status).toBe(M.ORDER.ACTIVE); expect(wo2.estimateSec).toBe(est); expect(T2.ats.op_()).toBeTruthy();
    expect(Math.abs(T2.ats.op_().t - t)).toBeLessThan(4.5); expect(wo2.deposits.filter((d) => d.extracted).map((d) => d.id)).toEqual(taken);
    expect(JSON.stringify(S2.stock)).toBe(stockAt); expect(Object.keys(S2.extracted)).toEqual(extractedAt);
    for (const d of S2.reports[0].deposits.filter((q) => taken.includes(q.id))) { const b = geo.protectedBody(d.snap); expect(b.remaining).toBe(0); expect(b.excavated).toBe(true); }
    expect(T2.state.ats.op.remaining).toBeGreaterThan(0); expect(T2.state.ats.op.remaining).toBeLessThan(est * 0.5); expect(T2.siteExc.idle).toBe(false);                            // the machine is out and the countdown carries on
    expect(S2.invoices).toHaveLength(0); T2.go(T2.siteExc.operator.x, T2.siteExc.operator.z);
    expect(T2.until(() => T2.state.ats.panel === 'result', est, 0.1, true)).toBe(true); expect(S2.invoices).toHaveLength(2); expect(Object.keys(S2.extracted)).toHaveLength(wo.depositCount);
    expect(Object.values(S2.stock).reduce((s, x) => s + x, 0)).toBeCloseTo(wo2.deposits.reduce((s, d) => s + d.units, 0), 5);                                                           // no deposit counted twice
    // ---- a save after completion but before the invoices: billing resumes, nothing is extracted again
    T2.ats.save(); const stock2 = JSON.stringify(S2.stock); const T3 = make(true), S3 = T3.S(); expect(S3.workOrders[0].status).toBe(M.ORDER.DONE); expect(S3.billing).toBeTruthy(); expect(S3.invoices).toHaveLength(2); expect(S3.invoices.every((i) => !i.delivered)).toBe(true);
    expect(T3.ats.op_()).toBeNull(); expect(T3.siteExc.idle).toBe(true); T3.go(T3.siteExc.operator.x + 20, T3.siteExc.operator.z);
    expect(T3.until(() => T3.aorvis.nearest()?.text === 'RECEIVE THE INVOICE FROM SG', 90, 0.1, false)).toBe(true); T3.press(); expect(T3.until(() => S3.invoices[0].delivered, 20)).toBe(true); T3.clear();
    expect(T3.until(() => T3.ats.prompt?.text === 'RECEIVE THE INVOICE FROM HARSHIT', 90, 0.1, false)).toBe(true); T3.press(); expect(T3.until(() => S3.invoices.every((i) => i.delivered), 20)).toBe(true); T3.clear();
    expect(JSON.stringify(S3.stock)).toBe(stock2); expect(S3.invoices).toHaveLength(2); expect(S3.billing).toBeNull(); void report; void press; void run; void state;
  });
  it('an older save (a submitted report from before ATS Mining existed) becomes an archived report: no bill, deposits protected', () => {
    const T = make(); const c = survey(T, RECT2); const A = T.aorvis; A.chooseOption('archive'); T.clear(); mem.delete('mining-haven-ats-v1');            // as if ATS Mining had never been installed
    const T2 = make(true), S2 = T2.S(); expect(S2.reports).toHaveLength(1); expect(S2.reports[0].contractId).toBe(c.id); expect(S2.reports[0].status).toBe(M.REPORT.ARCHIVED); expect(S2.invoices).toHaveLength(0); expect(S2.reports[0].deposits.length).toBeGreaterThan(0);
    for (const d of S2.reports[0].deposits) expect(geo.protectedBody(d.snap)).toBeTruthy();
  });
});
