import { mineralName, productQty, valueOf, priceOf, surveyCharge, excavationCharge, BILLING, CURRENCY } from './pricing.js';

/**
 * ATS Mining: the pure rules and the persistent record (no three.js, no DOM). One state object holds every report, work order, extraction and
 * invoice; the game's AORVIS contracts, the geology's protected deposits and the NPCs are the SAME entities the rest of the game uses - this file
 * only adds the lifecycle on top of them.
 *
 *   report:  SUBMITTED -> ARCHIVED -> SELECTED FOR EXCAVATION -> WORK ORDER ISSUED -> EXCAVATION IN PROGRESS -> EXCAVATION COMPLETED
 *   work order: ISSUED -> COLLECTED (in the player's inventory) -> IN PROGRESS (handed to the excavator) -> COMPLETED   (or CANCELLED)
 * Invoices exist ONLY for a completed work order. Nothing here ever moves money.
 */
export const REPORT = { SUBMITTED: 'SUBMITTED', ARCHIVED: 'ARCHIVED', SELECTED: 'SELECTED FOR EXCAVATION', ORDER: 'WORK ORDER ISSUED', IN_PROGRESS: 'EXCAVATION IN PROGRESS', DONE: 'EXCAVATION COMPLETED' };
export const ORDER = { ISSUED: 'ISSUED', COLLECTED: 'COLLECTED', ACTIVE: 'IN PROGRESS', DONE: 'COMPLETED', CANCELLED: 'CANCELLED' };
export const INVOICE_PENDING = 'PENDING PAYMENT';
export const ESTIMATE_MIN = 60, ESTIMATE_MAX = 120;      // CAT's estimate: one to two minutes
export const EXCAVATOR_KMH = 40;                          // the machine's travelling speed between deposits
export const YEAR = 2026;
// ---- money rules
export const CAP_PCT = 0.25;            // the survey bill and the excavation bill TOGETHER never exceed 25% of what the excavation earned
export const TAX_PCT = 0.02;            // income tax on a project is 2% of its earning, never more
export const TAX_NOTIFY = 200;          // a notice (nothing more) once the tax bill is above this
export const TAX_POLICE = 250;          // the police come and hold you once the bill is above this
export const TAX_DEADLINE = 300;        // ... and give five minutes to file and pay
export const JAIL_SECONDS = 25;         // then the holding cell: the whole bill is taken at once and the gate opens exactly this long afterwards

const pad = (n, w = 4) => String(n).padStart(w, '0');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const r2 = (v) => +v.toFixed(2);

export function newState() {
  return { v: 1, seq: { wo: 0, inv: 0 }, reports: [], workOrders: [], invoices: [], extracted: {}, stock: {}, referredId: null, prep: null, billing: null, op: null, npc: {}, wallet: 0, ledger: [], tax: { records: [], warning: null, jail: null, strikes: 0, notified: false } };
}

// ------------------------------------------------------------------ the deposits behind a report
/** the identity of a body of ore in the world: type and place (ids are per session, places are not) */
export const bodyKey = (s) => `${s.layer ?? 'surface'}:${s.type}@${(+s.x).toFixed(2)},${(+s.z).toFixed(2)}`;
/** ore under water (the dredge boat's job) rather than under the ground (the excavator operator's): agent-defined `layer: 'water'` / `underwater` on the body or its snapshot */
export const isWater = (d) => (d.layer ?? d.snap?.layer) === 'water' || !!(d.underwater ?? d.snap?.underwater);
export const areaText = (a) => `E ${a.x0.toFixed(0)}…${a.x1.toFixed(0)} · N ${(-a.z1).toFixed(0)}…${(-a.z0).toFixed(0)} m`;

/**
 * The report record kept for a submitted contract: every finding in brief and the exact deposits under them (a finding over a decoy has no deposit).
 * The deposit keeps a full copy of the body (`snap`), so it can be put back into the world after the game has been closed.
 */
export function reportFromContract(c, clock = 0) {
  const sv = c?.survey; if (!sv) return null;
  const fr = c.finalReport, grade = Object.fromEntries((c.ai?.findings ?? []).map((g) => [g.id, g]));
  const byKey = new Map(), deposits = [];
  for (const f of sv.findings) {
    const s = f.featureSnap; if (!s || s.kind !== 'deposit') continue;
    const k = bodyKey(s), have = byKey.get(k);
    if (have) { have.findingIds.push(f.id); continue; }
    const d = { id: '', findingId: f.id, findingIds: [f.id], bodyKey: k, type: s.type, name: mineralName(s.type), layer: s.layer ?? 'surface', x: s.x, z: s.z, depth: s.depth, grade: s.grade, quantity: s.quantity, class: grade[f.id]?.class ?? null, snap: { ...s } };
    byKey.set(k, d); deposits.push(d);
  }
  deposits.forEach((d, i) => { d.id = `${c.id}-D${pad(i + 1, 2)}`; });
  return {
    id: fr?.id ?? `${c.id}-FINAL`, contractId: c.id, submittedAt: clock, status: REPORT.SUBMITTED, referred: false,
    sensor: c.sensor, mount: c.mount, area: { ...c.area }, polygon: c.polygon, location: areaText(c.area), potentialTargets: fr?.potentialTargets ?? c.ai?.potentialTargets ?? 0,
    findings: sv.findings.map((f) => ({ id: f.id, n: f.n, x: f.x, z: f.z, type: f.type, intensity: f.intensity, confidence: f.confidence, class: grade[f.id]?.class ?? null, rank: grade[f.id]?.rank ?? null, minerals: f.minerals.map((m) => m.name), deposit: !!(f.featureSnap && f.featureSnap.kind === 'deposit') })),
    deposits, estimate: null, workOrderId: null, invoiceIds: [],
  };
}

/**
 * A survey PROJECT (the player's saved findings, see survey.js) as an excavation report: no AORVIS contract stands behind it, so it is never billed
 * for a survey. Only findings over real surface ore become deposits (a finding over a decoy has none, as in a contract report). Maps 1 and 2 mix freely.
 */
export function reportFromProject(prj, seq, clock = 0) {
  const byKey = new Map(), deposits = [], id = `${prj.id}-R${pad(seq, 2)}`;
  for (const it of prj.items) {
    const s = it.dep; if (!s || s.kind !== 'deposit' || !['surface', 'water'].includes(it.layer ?? 'surface')) continue;
    const k = bodyKey(s); if (byKey.has(k)) continue;
    const d = { id: '', findingId: it.fid, findingIds: [it.fid], bodyKey: k, type: s.type, name: mineralName(s.type), layer: s.layer ?? it.layer ?? 'surface', x: s.x, z: s.z, depth: s.depth, grade: s.grade, quantity: s.quantity, class: null, snap: { ...s } };
    byKey.set(k, d); deposits.push(d);
  }
  if (!deposits.length) return null;
  deposits.forEach((d, i) => { d.id = `${id}-D${pad(i + 1, 2)}`; });
  const xs = prj.items.map((i) => i.x), zs = prj.items.map((i) => i.z), x0 = Math.min(...xs) - 30, x1 = Math.max(...xs) + 30, z0 = Math.min(...zs) - 30, z1 = Math.max(...zs) + 30;
  return {
    id, contractId: prj.id, project: true, submittedAt: clock, status: REPORT.ARCHIVED, referred: false, sensor: 'multi', mount: 'project',
    area: { x0, x1, z0, z1, m2: (x1 - x0) * (z1 - z0), pct: 0 }, polygon: null, location: `${prj.name} (${prj.items.length} finding${prj.items.length === 1 ? '' : 's'}${deposits.some((d) => d.x > 10000) ? ', Highlands included' : ''})`, potentialTargets: prj.items.length,
    findings: prj.items.map((i) => ({ id: i.fid, n: i.id, x: i.x, z: i.z, type: i.level, intensity: i.confidence, confidence: i.confidence, class: null, rank: null, minerals: i.candidates ?? [], deposit: !!i.dep })),
    deposits, estimate: null, workOrderId: null, invoiceIds: [],
  };
}

/** is a deposit still there to be taken? (`rem(dep)` is the live remaining quantity of its body in the world) */
export function depositState(S, d, rem) {
  if (S.extracted[d.bodyKey]) return 'extracted';
  return (rem ? rem(d) : d.snap.remaining) > 0 ? 'available' : 'depleted';
}
export const availableDeposits = (S, r, rem) => r.deposits.filter((d) => depositState(S, d, rem) === 'available');
export const reportById = (S, id) => S.reports.find((r) => r.id === id) ?? null;
export const orderById = (S, id) => S.workOrders.find((w) => w.id === id) ?? null;
export const openOrder = (S) => S.workOrders.find((w) => w.status === ORDER.ISSUED || w.status === ORDER.COLLECTED || w.status === ORDER.ACTIVE) ?? null;
export const invoicesOf = (S, woId) => S.invoices.filter((i) => i.woId === woId);

/** CAT's estimate: 1-2 minutes from the number of deposits, drawn ONCE per report (kept: revisits, reloads and the countdown use the same number) */
export function estimateFor(r, n) {
  if (!n) return null;
  if (r.estimate && r.estimate.n === n) return r.estimate.sec;
  const sec = clamp(60 + (n - 1) * 10 + (hash(r.id) % 11), ESTIMATE_MIN, ESTIMATE_MAX);
  r.estimate = { n, sec }; return sec;
}

/** what the UI shows for a report */
export function reportView(S, r, rem) {
  const live = availableDeposits(S, r, rem), types = [...new Set(r.deposits.map((d) => d.name))];
  return {
    id: r.id, contractId: r.contractId, location: r.location, status: r.status, deposits: r.deposits.length, available: live.length, minerals: types, findings: r.findings.length, sensor: r.sensor, mount: r.mount, areaKm2: +(r.area.m2 / 1e6).toFixed(3),
    submittedAt: r.submittedAt, referred: S.referredId === r.id, workOrderId: r.workOrderId, excavated: r.status === REPORT.DONE, eligible: live.length > 0 && [REPORT.SUBMITTED, REPORT.ARCHIVED, REPORT.SELECTED].includes(r.status),
    note: r.status === REPORT.DONE ? 'Already excavated' : r.status === REPORT.ORDER || r.status === REPORT.IN_PROGRESS ? `Work order ${r.workOrderId} is open` : !r.deposits.length ? 'No mineral deposits under the findings' : !live.length ? 'No deposit left to excavate' : '',
  };
}

// ------------------------------------------------------------------ the report archive
export function addReport(S, r, status = null) {
  if (!r) return null; const have = reportById(S, r.id); if (have) return have;
  if (status) r.status = status; S.reports.push(r); return r;
}
/** report -> the permanent archive (a no-op for one that has moved on). Never touches the deposits. */
export function archiveReport(S, id) {
  const r = reportById(S, id); if (!r) return { ok: false, reason: 'No such report' };
  if (r.status === REPORT.SUBMITTED) r.status = REPORT.ARCHIVED;
  if (S.referredId === id) S.referredId = null;
  return { ok: true, report: r };
}
/** RJD: "excavate these minerals" - the report is marked eligible and CAT will deal with it (no work order, nothing starts here) */
export function referReport(S, id, rem) {
  const r = reportById(S, id); if (!r) return { ok: false, reason: 'No such report' };
  if (![REPORT.SUBMITTED, REPORT.ARCHIVED].includes(r.status)) return { ok: false, reason: `Report ${id} is ${r.status.toLowerCase()}` };
  r.referred = true; S.referredId = id; return { ok: true, report: r, available: availableDeposits(S, r, rem).length };
}
export const hasPendingChoice = (S) => S.reports.find((r) => r.status === REPORT.SUBMITTED && !r.referred) ?? null;

// ------------------------------------------------------------------ CAT: choose, confirm; Harshit: prepare; the player: collect
/** reports CAT can put on a work order right now, if the player has been sent by RJD */
export function selectable(S, rem) { return S.referredId ? S.reports.filter((r) => reportView(S, r, rem).eligible) : []; }

/**
 * The player agreed at CAT's desk: the report is selected, the estimate is fixed, and CAT instructs Harshit (stage 'toCat').
 * No work order exists yet: it is created when Harshit finishes it. Declining never calls this.
 */
export function confirmExcavation(S, id, rem, clock = 0) {
  if (!S.referredId) return { ok: false, reason: 'RJD has not referred you for excavation. Archived reports can only be reviewed.' };
  const r = reportById(S, id); if (!r) return { ok: false, reason: 'No such report' };
  if (!canExcavate(S)) return { ok: false, reason: 'Your ATS Mining account is overdue. Settle the excavation invoice at the Accounts desk (ground floor) before CAT takes another order.' };
  const open = openOrder(S); if (open) return { ok: false, reason: `Work order ${open.id} is still open: finish it or cancel it first.` };
  if (S.prep && S.prep.reportId !== id) return { ok: false, reason: 'Harshit is already preparing another work order.' };
  if (![REPORT.SUBMITTED, REPORT.ARCHIVED, REPORT.SELECTED].includes(r.status)) return { ok: false, reason: `Report ${id} is ${r.status.toLowerCase()}` };
  const live = availableDeposits(S, r, rem); if (!live.length) return { ok: false, reason: 'No eligible mineral deposits are left in this report.' };
  const sec = estimateFor(r, live.length);
  r.status = REPORT.SELECTED; S.prep ??= { reportId: id, estimateSec: sec, stage: 'toCat', at: clock };
  return { ok: true, report: r, estimateSec: S.prep.estimateSec, deposits: live.length };
}
/** the player left (declined, or closed the panel before confirming): nothing was reserved, nothing changes */
export function releasePrep(S) { const p = S.prep; if (!p) return; const r = reportById(S, p.reportId); if (r && r.status === REPORT.SELECTED) r.status = r.referred ? REPORT.SUBMITTED : REPORT.ARCHIVED; S.prep = null; }

/** Harshit has finished the document: the work order exists (once), with the exact deposits of the selected report and the stored estimate */
export function issueWorkOrder(S, rem, clock = 0) {
  const p = S.prep; if (!p) return { ok: false, reason: 'Nothing to prepare' };
  const r = reportById(S, p.reportId); if (!r) { S.prep = null; return { ok: false, reason: 'No such report' }; }
  const dup = S.workOrders.find((w) => w.reportId === r.id && [ORDER.ISSUED, ORDER.COLLECTED, ORDER.ACTIVE].includes(w.status)); if (dup) { S.prep = null; return { ok: true, order: dup, duplicate: true }; }
  const live = availableDeposits(S, r, rem);
  if (!live.length) { S.prep = null; r.status = REPORT.ARCHIVED; return { ok: false, reason: 'No eligible deposits' }; }          // never an empty work order
  S.seq.wo++;
  const wo = {
    id: `WO-${YEAR}-${pad(S.seq.wo)}`, seq: S.seq.wo, reportId: r.id, contractId: r.contractId, location: r.location, boundary: { ...r.area, polygon: r.polygon }, sensor: r.sensor, mount: r.mount,
    deposits: live.map((d) => ({ id: d.id, findingId: d.findingId, bodyKey: d.bodyKey, type: d.type, name: d.name, class: d.class, layer: d.layer ?? 'surface', x: d.x, z: d.z, depth: d.depth, grade: d.grade, qty: Math.min(d.quantity ?? d.snap.remaining, rem ? rem(d) : d.snap.remaining), extracted: false, units: 0 })),
    depositCount: live.length, estimateSec: p.estimateSec, issuedAt: clock, status: ORDER.ISSUED, startedAt: null, completedAt: null, result: null, invoiceIds: [],
  };
  S.workOrders.push(wo); r.status = REPORT.ORDER; r.workOrderId = wo.id; S.referredId = null; S.prep = null;
  return { ok: true, order: wo };
}
/** the player takes the document from Harshit */
export function collectOrder(S, woId) {
  const w = orderById(S, woId); if (!w) return { ok: false, reason: 'No such work order' };
  if (w.status !== ORDER.ISSUED) return { ok: false, reason: `Work order ${w.id} is ${w.status.toLowerCase()}` };
  w.status = ORDER.COLLECTED; return { ok: true, order: w };
}
/** CAT cancels an order that has not reached the excavator: the report goes back to the archive and the referral is kept */
export function cancelOrder(S, woId) {
  const w = orderById(S, woId); if (!w) return { ok: false, reason: 'No such work order' };
  if (w.status !== ORDER.ISSUED && w.status !== ORDER.COLLECTED) return { ok: false, reason: `Work order ${w.id} cannot be cancelled (${w.status.toLowerCase()})` };
  w.status = ORDER.CANCELLED; const r = reportById(S, w.reportId); if (r) { r.status = REPORT.ARCHIVED; r.workOrderId = null; S.referredId = r.id; } return { ok: true, order: w };
}

// ------------------------------------------------------------------ the construction site
/** the operator takes the work order: it must be THIS player's collected, current order for a report that still has deposits */
export function beginExcavation(S, woId, rem, clock = 0) {
  const w = orderById(S, woId); if (!w) return { ok: false, reason: 'No such work order' };
  if (w.status === ORDER.DONE) return { ok: false, reason: `Work order ${w.id} has already been completed.` };
  if (w.status === ORDER.CANCELLED) return { ok: false, reason: `Work order ${w.id} was cancelled.` };
  if (w.status === ORDER.ACTIVE) return { ok: true, order: w, resumed: true };
  if (w.status !== ORDER.COLLECTED) return { ok: false, reason: 'Collect the work order from Harshit first.' };
  const r = reportById(S, w.reportId); if (!r || r.status !== REPORT.ORDER) return { ok: false, reason: 'The report for this work order is not ready for excavation.' };
  let live = 0; for (const d of w.deposits) { const dep = r.deposits.find((q) => q.id === d.id); d.unavailable = !dep || depositState(S, dep, rem) !== 'available'; if (!d.unavailable) live++; }
  if (!live) return { ok: false, reason: 'Every deposit on this order has already been taken.' };
  w.status = ORDER.ACTIVE; w.startedAt = clock; r.status = REPORT.IN_PROGRESS; S.op = { woId: w.id, t: 0, plan: null };
  return { ok: true, order: w };
}
/** take ONE deposit: idempotent (the same body is never taken twice, whichever path calls it). `apply(dep, units)` updates the world's body. */
export function extractDeposit(S, woId, depId, rem, clock = 0, apply = null) {
  const w = orderById(S, woId); if (!w || w.status !== ORDER.ACTIVE) return { ok: false, reason: 'No active work order' };
  const d = w.deposits.find((q) => q.id === depId); if (!d || d.unavailable) return { ok: false, reason: 'Not on this work order' };
  if (d.extracted) return { ok: true, already: true, units: d.units };
  if (S.extracted[d.bodyKey] && S.extracted[d.bodyKey].woId !== w.id) { d.unavailable = true; return { ok: false, reason: 'Already taken by another operation' }; }
  const r = reportById(S, w.reportId), dep = r?.deposits.find((q) => q.id === d.id);
  const units = Math.max(0, Math.min(d.qty, dep && rem ? rem(dep) : d.qty));
  S.extracted[d.bodyKey] = { woId: w.id, depId: d.id, type: d.type, units, at: clock };
  S.stock[d.type] = r2((S.stock[d.type] ?? 0) + units);
  d.extracted = true; d.units = units; if (dep) dep.snap.remaining = 0;
  apply?.(dep ?? d, units);
  return { ok: true, units };
}
/** the result of an order: what was recovered and what it is worth on paper */
export function summarise(w) {
  const by = new Map();
  for (const d of w.deposits) if (d.extracted) { const e = by.get(d.type) ?? { type: d.type, name: d.name, deposits: 0, units: 0 }; e.deposits++; e.units += d.units; by.set(d.type, e); }
  const rows = [...by.values()].map((e) => { const p = priceOf(e.type); return { ...e, units: r2(e.units), unit: p?.unit ?? '', qty: productQty(e.type, e.units), product: p?.product ?? '', unitPrice: p?.price ?? 0, value: valueOf(e.type, e.units) }; });
  return { woId: w.id, reportId: w.reportId, contractId: w.contractId, location: w.location, deposits: rows.reduce((s, r) => s + r.deposits, 0), rows, totalUnits: r2(rows.reduce((s, r) => s + r.units, 0)), totalValue: rows.reduce((s, r) => s + r.value, 0), currency: CURRENCY, label: 'ESTIMATED MARKET VALUE - NOT A SALE, NOTHING HAS BEEN PAID' };
}
/**
 * THE one completion path (normal finish and Skip both end here). Transaction-like: everything is worked out first and written in one go, and a
 * completed order returns its stored result - so repeating it (a second click on Skip, a reload) can never extract or bill twice.
 */
export function completeOrder(S, woId, rem, clock = 0, apply = null) {
  const w = orderById(S, woId); if (!w) return { ok: false, reason: 'No such work order' };
  if (w.status === ORDER.DONE) return { ok: true, order: w, result: w.result, already: true };
  if (w.status !== ORDER.ACTIVE) return { ok: false, reason: `Work order ${w.id} is ${w.status.toLowerCase()}` };
  for (const d of w.deposits) if (!d.unavailable && !d.extracted) { const e = extractDeposit(S, w.id, d.id, rem, clock, apply); if (!e.ok && !e.already) d.unavailable = true; }
  const r = reportById(S, w.reportId), taken = w.deposits.filter((d) => d.extracted);
  if (!taken.length) return { ok: false, reason: 'Nothing was extracted' };
  const result = summarise(w), n = S.invoices.length, earning = result.totalValue, cap = Math.floor(CAP_PCT * earning);
  const mkInv = (kind, seq, lines, amount, raw) => ({ id: `INV-${kind === 'AORVIS' ? 'AOR' : 'ATS'}-${YEAR}-${pad(seq)}`, kind, billingRef: `${w.id}:${kind}`, woId: w.id, reportId: w.reportId, contractId: w.contractId, location: w.location, lines, amount, rawAmount: raw, capped: amount < raw, currency: CURRENCY, status: INVOICE_PENDING, issuedAt: clock, delivered: false, paidAt: null });
  const sv = { area: r?.area ?? w.boundary, sensor: w.sensor, mount: w.mount }, svcRaw = r?.project ? 0 : surveyCharge(sv), excRaw = excavationCharge(taken.length, w.estimateSec);
  let svc = svcRaw, exc = excRaw; if (svcRaw + excRaw > cap) { const f = cap / (svcRaw + excRaw); svc = Math.floor(svcRaw * f); exc = Math.floor(excRaw * f); }   // the two bills together stay within 25% of the earning
  const excLines = fitLines([{ text: 'Mobilisation and site works', amount: BILLING.excavation.mobilisation }, { text: `Excavation of ${taken.length} deposit${taken.length === 1 ? '' : 's'}`, amount: taken.length * BILLING.excavation.perDeposit }, { text: `Machine time ${w.estimateSec} s`, amount: w.estimateSec * BILLING.excavation.perMachineSecond }], exc);
  const list = [];
  if (!r?.project && !S.invoices.some((i) => i.billingRef === `${w.id}:AORVIS`)) list.push({ ...mkInv('AORVIS', S.seq.inv + list.length + 1, [{ text: `Geophysical survey, contract ${w.contractId}`, amount: svc }], svc, svcRaw), sensor: w.sensor, mount: w.mount, areaKm2: +(sv.area.m2 / 1e6).toFixed(3) });
  if (!S.invoices.some((i) => i.billingRef === `${w.id}:ATS`)) list.push({ ...mkInv('ATS', S.seq.inv + list.length + 1, excLines, exc, excRaw), deposits: taken.length });
  // ---- commit
  w.status = ORDER.DONE; w.completedAt = clock; w.result = result; w.earning = earning; if (r) r.status = REPORT.DONE;
  S.wallet = Math.round(S.wallet + earning); S.ledger.push({ kind: 'EARNING', amount: earning, ref: w.id, text: `Minerals recovered, work order ${w.id}`, at: clock });
  const tax = Math.floor(TAX_PCT * earning); if (!S.tax.records.some((q) => q.woId === w.id)) S.tax.records.push({ id: `TAX-${w.id}`, woId: w.id, reportId: w.reportId, earning, tax, due: tax, filed: false, paid: false });
  S.invoices.push(...list); S.seq.inv += list.length; w.invoiceIds = S.invoices.filter((i) => i.woId === w.id).map((i) => i.id); if (r) r.invoiceIds = w.invoiceIds;
  S.op = null; S.billing = S.invoices.some((i) => i.woId === w.id && !i.delivered) ? { woId: w.id, stage: 'sg' } : null;
  return { ok: true, order: w, result, invoices: S.invoices.length - n };
}
/** scales a bill's lines so they add up to exactly `target` (the remainder goes on the last line) */
export function fitLines(lines, target) {
  const sum = lines.reduce((t, l) => t + l.amount, 0); if (sum <= target) return lines;
  const out = lines.map((l) => ({ ...l, amount: Math.floor((l.amount * target) / sum) })); out[out.length - 1].amount += target - out.reduce((t, l) => t + l.amount, 0); return out;
}

// ------------------------------------------------------------------ the money: bills, accounts, income tax
export const invoicesPending = (S, kind) => S.invoices.filter((i) => i.kind === kind && i.status === INVOICE_PENDING);
/** AORVIS will not take another survey until its invoice is paid; ATS Mining will not take another excavation until its own is */
export const canSurvey = (S) => invoicesPending(S, 'AORVIS').length === 0;
export const canExcavate = (S) => invoicesPending(S, 'ATS').length === 0;
export function payInvoice(S, id, clock = 0) {
  const i = S.invoices.find((q) => q.id === id); if (!i) return { ok: false, reason: 'No such invoice' };
  if (i.status !== INVOICE_PENDING) return { ok: false, reason: `Invoice ${i.id} is already paid` };
  if (S.wallet < i.amount) return { ok: false, reason: `Not enough cash: ${i.amount - S.wallet} short` };
  S.wallet -= i.amount; i.status = 'PAID'; i.paidAt = clock; S.ledger.push({ kind: 'PAYMENT', amount: -i.amount, ref: i.id, text: `${i.kind === 'AORVIS' ? 'AORVIS' : 'ATS Mining'} invoice ${i.id}`, at: clock }); return { ok: true, invoice: i };
}
export const taxOpen = (S) => S.tax.records.filter((r) => !r.paid);
export const taxDue = (S) => taxOpen(S).reduce((t, r) => t + r.due, 0);
/** the player submits the tax report: every project with tax outstanding is declared (the amounts are 2% of each project's earning) */
export function fileTax(S, clock = 0) {
  const open = taxOpen(S).filter((r) => !r.filed); if (!open.length) return { ok: false, reason: taxOpen(S).length ? 'The report is already submitted: pay the tax.' : 'No tax is due.' };
  for (const r of open) { r.filed = true; r.filedAt = clock; } return { ok: true, filed: open.length };
}
export function payTax(S, clock = 0) {
  const open = taxOpen(S); if (!open.length) return { ok: false, reason: 'No tax is due.' };
  if (open.some((r) => !r.filed)) return { ok: false, reason: 'Submit the tax report first.' };
  const due = taxDue(S); if (S.wallet < due) return { ok: false, reason: `Not enough cash: ${due - S.wallet} short` };
  S.wallet -= due; for (const r of open) { r.paid = true; r.due = 0; r.paidAt = clock; } S.ledger.push({ kind: 'TAX', amount: -due, ref: 'TAX', text: 'Income tax paid', at: clock }); S.tax.warning = null; return { ok: true, paid: due };
}
export const shouldWarn = (S) => taxDue(S) > TAX_POLICE && !S.tax.warning && !S.tax.jail;
/** true once, when the bill first goes above the notice level (it re-arms when the bill is paid down) */
export function shouldNotify(S) {
  const due = taxDue(S);
  if (due <= TAX_NOTIFY) { S.tax.notified = false; return false; }
  if (S.tax.notified || due > TAX_POLICE) return false;
  S.tax.notified = true; return true;
}
/** income tax on an SHMS (bridge monitoring) payout: a record of its own, so every ten-minute payment is taxed */
export function addIncomeTax(S, kind, amount, ref, clock = 0) {
  const tax = Math.floor(TAX_PCT * amount); if (tax <= 0) return null;
  const rec = { id: `TAX-${kind}-${S.tax.records.length + 1}`, woId: ref, reportId: kind, kind, earning: amount, tax, due: tax, filed: false, paid: false, at: clock };
  S.tax.records.push(rec); return rec;
}
export function startTaxWarning(S) { S.tax.warning = { left: TAX_DEADLINE }; return S.tax.warning; }
/** counts the deadline down; 'jail' when it has run out with tax still unpaid, 'cleared' when it was settled in time */
export function tickTax(S, dt) {
  const w = S.tax.warning; if (!w) return null;
  if (!taxOpen(S).length) { S.tax.warning = null; return 'cleared'; }
  w.left -= dt; return w.left <= 0 ? 'jail' : null;
}
/** the player is put in the holding cell: the WHOLE bill is taken at once (the balance goes negative if the cash is not there) and the tax is deemed filed and paid */
export function jailPlayer(S, clock = 0) {
  const seized = taxDue(S);
  for (const r of taxOpen(S)) { r.filed = true; r.paid = true; r.due = 0; r.paidAt = clock; }
  S.wallet -= seized; if (seized) S.ledger.push({ kind: 'SEIZURE', amount: -seized, ref: 'TAX', text: 'Tax recovered by the court', at: clock });
  S.tax.warning = null; S.tax.jail = { left: JAIL_SECONDS }; S.tax.strikes++; S.tax.notified = false; return { seized, jail: S.tax.jail };
}
/**
 * A save from before cash existed: every completed excavation that never paid out is credited now (its recovered minerals at their value),
 * its tax is recorded, and any unpaid bill is brought within 25% of that earning. Safe to run any number of times.
 */
export function migrateFinance(S, clock = 0) {
  let credited = 0;
  for (const w of S.workOrders) {
    if (w.status !== ORDER.DONE || w.earning != null) continue;
    const res = w.result ?? summarise(w), earning = res.totalValue, cap = Math.floor(CAP_PCT * earning);
    w.earning = earning; S.wallet = Math.round(S.wallet + earning); credited += earning;
    S.ledger.push({ kind: 'EARNING', amount: earning, ref: w.id, text: `Minerals recovered, work order ${w.id} (credited late)`, at: clock });
    if (!S.tax.records.some((q) => q.woId === w.id)) { const tax = Math.floor(TAX_PCT * earning); S.tax.records.push({ id: `TAX-${w.id}`, woId: w.id, reportId: w.reportId, earning, tax, due: tax, filed: false, paid: false }); }
    const mine = S.invoices.filter((i) => i.woId === w.id && i.status === INVOICE_PENDING), total = mine.reduce((t, i) => t + i.amount, 0);
    if (total > cap && total > 0) for (const i of mine) { i.rawAmount ??= i.amount; i.amount = Math.floor((i.amount * cap) / total); i.lines = fitLines(i.lines, i.amount); i.capped = true; }
  }
  return credited;
}
/** a bill has been put in the player's hands: the next one is due, then billing is over */
export function markDelivered(S, invId) {
  const i = S.invoices.find((q) => q.id === invId); if (!i) return { ok: false, reason: 'No such invoice' };
  i.delivered = true; const left = S.invoices.filter((q) => q.woId === i.woId && !q.delivered);
  S.billing = left.length ? { woId: i.woId, stage: left[0].kind === 'AORVIS' ? 'sg' : 'harshit' } : null; return { ok: true, invoice: i };
}
export const nextInvoice = (S) => (S.billing ? S.invoices.find((q) => q.woId === S.billing.woId && !q.delivered && (S.billing.stage === 'sg' ? q.kind === 'AORVIS' : q.kind === 'ATS')) ?? null : null);

// ------------------------------------------------------------------ persistence
export const serialize = (S) => JSON.stringify(S);
export function restore(text) {
  try { const d = JSON.parse(text); if (d?.v !== 1) return null; return { ...newState(), ...d, seq: { wo: 0, inv: 0, ...d.seq }, tax: { records: [], warning: null, jail: null, strikes: 0, notified: false, ...d.tax } }; } catch { return null; }
}
/** the compact copy the UI gets (no body snapshots) */
export function publicState(S, rem) {
  return {
    reports: S.reports.map((r) => reportView(S, r, rem)), referredId: S.referredId, openOrderId: openOrder(S)?.id ?? null, stock: S.stock,
    orders: S.workOrders.map((w) => ({ ...w, deposits: w.deposits })), invoices: S.invoices,
  };
}
