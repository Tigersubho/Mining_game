import { valueOf, mineralName, MINERAL_PRICES } from './pricing.js';
import { validateArea, TERRITORY_M2, normRect } from '../aorvis/model.js';

/**
 * The four businessmen and their companies (pure rules, no three.js). Two companies stand in each city; a businessman never walks up to the player:
 * you go to his office, take a WORK ORDER (a survey of ONE mineral in ONE area, never more than 5% of the island) and carry it through:
 *
 *   OFFER      the businessman shows the order; you accept or decline it
 *   ACCEPTED   you hold it: in the AORVIS office RJD pre-draws the area, you pay AORVIS as usual and survey it
 *   SURVEYED   the AORVIS report holds the mineral inside the area: have it excavated (RJD refers you to CAT at ATS Mining)
 *   EXCAVATED  the ATS excavation took the ore out of that ground: take the final report to the businessman
 *   REPORTED   he has the report: go to his accounts desk
 *   PAID       the accountant pays you 1.5 times what the ore is worth (the normal earning of the same survey and excavation done directly)
 */
export const CLIENT_MAX_PCT = 5;
export const PREMIUM = 1.5;
export const JOB = { OFFER: 'OFFER', ACCEPTED: 'ACCEPTED', SURVEYED: 'SURVEYED', EXCAVATED: 'EXCAVATED', REPORTED: 'REPORTED' };

export const COMPANIES = [
  { key: 'mehta', name: 'MR MEHTA', company: 'Mehta Metals', city: 'city1', costume: 'bizMehta', staff: ['bizStaffA', 'bizStaffB'], accountant: { name: 'MS RAO', costume: 'bizAcct1' } },
  { key: 'dsouza', name: 'MR D’SOUZA', company: 'D’Souza Industries', city: 'city1', costume: 'bizDsouza', staff: ['bizStaffB', 'bizStaffA'], accountant: { name: 'MR FERNANDES', costume: 'bizAcct2' } },
  { key: 'iyer', name: 'MR IYER', company: 'Iyer & Sons Trading', city: 'city2', costume: 'bizIyer', staff: ['bizStaffA', 'bizStaffB'], accountant: { name: 'MS NAIR', costume: 'bizAcct1' } },
  { key: 'khan', name: 'MR KHAN', company: 'Khan Resources', city: 'city2', costume: 'bizKhan', staff: ['bizStaffB', 'bizStaffA'], accountant: { name: 'MR QURESHI', costume: 'bizAcct2' } },
];
export const BUSINESSMEN = COMPANIES;
export const companyOf = (key) => COMPANIES.find((c) => c.key === key) ?? null;
export const BIZ_COSTUMES = {
  bizMehta: { shirt: 0xf4f1ea, pants: 0x1b2230, jacket: 0x1b2230, tie: 0xb0262e, badge: true, glasses: true, boots: 0x0e0e10, hair: 0x2a1d14 },
  bizDsouza: { shirt: 0xdfe8f2, pants: 0x3a3f4a, jacket: 0x4a5160, tie: 0x2f6f9f, boots: 0x15181c, hair: 0x4a3626 },
  bizIyer: { shirt: 0xf2e9d8, pants: 0x4a4636, jacket: 0x6b5a3a, tie: 0x2c5a3a, glasses: true, boots: 0x2b2420, hair: 0x9a9aa0 },
  bizKhan: { shirt: 0xffffff, pants: 0x111317, jacket: 0x111317, tie: 0xd4af37, boots: 0x0a0a0c, hair: 0x1a1410 },
  bizAcct1: { shirt: 0xe8eef4, pants: 0x30363f, tie: 0x2c5a3a, glasses: true, badge: true, boots: 0x1a1a1c, hair: 0x2a1d14 },
  bizAcct2: { shirt: 0xf2e6e0, pants: 0x3a2f3a, jacket: 0x5a3a4a, glasses: true, boots: 0x1a1a1c, hair: 0x3a2a1c },
  bizStaffA: { shirt: 0xdde3e8, pants: 0x3a3f49, tie: 0x7a2f2f, boots: 0x15181c, hair: 0x3a2a1c },
  bizStaffB: { shirt: 0xcfe0ee, pants: 0x2a2f3a, glasses: true, boots: 0x1a1a1c, hair: 0x5a3b22 },
};

export const newClients = () => ({ seq: 0, jobs: {}, done: 0, earned: 0, history: [] });
/** the state of the clients inside the ATS state (an old save, with the walk-up offers, is brought across) */
export function ensure(S) {
  const C = (S.clients ??= newClients());
  if (!C.jobs) { C.jobs = {}; delete C.offer; delete C.job; delete C.nextAt; delete C.offerLeft; }
  return C;
}
const inRect = (a, x, z) => x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1;
const rnd = (seed) => { let s = seed >>> 0 || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };
export const rewardFor = (items) => Math.round((items.reduce((t, d) => t + valueOf(d.type, d.quantity ?? 0), 0) * PREMIUM) / 10) * 10;

/**
 * A fresh work order from the real ground: `deposits` are the world's real (surface) deposits { type, x, z, quantity }. The mineral is the one of a
 * real deposit, the rectangle (1 to 4.8% of the island, never over CLIENT_MAX_PCT) is drawn around it at a random offset, and the price is
 * PREMIUM x the value of every such deposit inside the rectangle.
 */
export function makeOffer(S, deposits, seed = 1, key = null) {
  const C = ensure(S), r = rnd(seed * 7919 + C.seq * 104729 + 17), pool = deposits.filter((d) => (d.layer ?? 'surface') === 'surface' && MINERAL_PRICES[d.type] && (d.remaining ?? 1) > 0);
  if (!pool.length) return null;
  const biz = (key && companyOf(key)) ?? COMPANIES[Math.floor(r() * COMPANIES.length)];
  for (let tries = 0; tries < 40; tries++) {
    const d = pool[Math.floor(r() * pool.length)], f = 1.0 + r() * 3.8, side = Math.sqrt((f / 100) * TERRITORY_M2), w = side * (0.8 + r() * 0.5), h = (side * side) / w;
    const ox = (r() - 0.5) * 0.7, oz = (r() - 0.5) * 0.7, cx = d.x - ox * w, cz = d.z - oz * h;
    const area = validateArea(normRect({ x: cx - w / 2, z: cz - h / 2 }, { x: cx + w / 2, z: cz + h / 2 }));
    if (!area.ok || area.pct > CLIENT_MAX_PCT) continue;
    const inside = pool.filter((q) => q.type === d.type && inRect(area, q.x, q.z)); if (!inside.length) continue;
    const reward = rewardFor(inside); if (reward < 200) continue;
    return { id: `CJ-${String(C.seq + 1).padStart(3, '0')}`, client: biz.key, name: biz.name, company: biz.company, city: biz.city, type: d.type, mineral: mineralName(d.type), area: { x0: area.x0, z0: area.z0, x1: area.x1, z1: area.z1, m2: area.m2, pct: area.pct }, reward, expected: inside.length, status: JOB.OFFER };
  }
  return null;
}

export const jobOf = (S, key) => ensure(S).jobs[key] ?? null;
export const jobById = (S, id) => Object.values(ensure(S).jobs).find((j) => j && j.id === id) ?? null;
export const activeJobs = (S) => Object.values(ensure(S).jobs).filter(Boolean);
/** the work orders you hold that still wait for a survey (what the AORVIS desk offers) */
export const waiting = (S) => activeJobs(S).filter((j) => j.status === JOB.ACCEPTED);

/** the businessman's order for the player: the one on the table, or a fresh one (kept until it is accepted or declined) */
export function offerFor(S, key, deposits, seed = 1) {
  const C = ensure(S); if (C.jobs[key]) return C.jobs[key];
  const o = makeOffer(S, deposits, seed, key); if (!o) return null;
  C.seq++; C.jobs[key] = o; return o;
}
export function accept(S, key, clock = 0) {
  const j = jobOf(S, key); if (!j || j.status !== JOB.OFFER) return null;
  j.status = JOB.ACCEPTED; j.acceptedAt = clock; return j;
}
export function decline(S, key) {
  const C = ensure(S), j = C.jobs[key]; if (!j || j.status !== JOB.OFFER) return false;
  C.history.push({ ...j, outcome: 'DECLINED' }); C.history = C.history.slice(-10); C.jobs[key] = null; return true;
}
/** AORVIS handed in a report: it counts for a work order you hold when the mineral is really inside his area */
export const matchesReport = (job, report) => !!job && !!report && (report.deposits ?? []).some((d) => d.type === job.type && inRect(job.area, d.x, d.z));
export function surveyed(S, jobId, report) {
  const j = jobById(S, jobId); if (!j || j.status !== JOB.ACCEPTED) return null;
  if (!matchesReport(j, report)) return false;
  j.status = JOB.SURVEYED; j.reportId = report.id; return j;
}
/** an ATS excavation finished: every surveyed order whose report it was, and whose ore was taken out of the ground inside the area, is excavated */
export function excavated(S, workOrder) {
  const out = [];
  for (const j of activeJobs(S)) {
    if (j.status !== JOB.SURVEYED || j.reportId !== workOrder.reportId) continue;
    if ((workOrder.deposits ?? []).some((d) => d.extracted && d.type === j.type && inRect(j.area, d.x, d.z))) { j.status = JOB.EXCAVATED; out.push(j); }
  }
  return out;
}
/** the final report is handed to the businessman */
export function deliver(S, key) { const j = jobOf(S, key); if (!j || j.status !== JOB.EXCAVATED) return null; j.status = JOB.REPORTED; return j; }
/** the accountant pays (the wallet is the ATS state's: the same cash as everything else) */
export function pay(S, key, clock = 0) {
  const C = ensure(S), j = C.jobs[key]; if (!j || j.status !== JOB.REPORTED) return null;
  S.wallet = Math.round(S.wallet + j.reward); S.ledger.push({ kind: 'CLIENT', amount: j.reward, ref: j.id, text: `${j.company}: ${j.mineral} survey ${j.id}`, at: clock });
  C.done++; C.earned += j.reward; C.history.push({ ...j, outcome: 'PAID' }); C.history = C.history.slice(-10); C.jobs[key] = null; return j;
}
/** what the player should do next for a work order (the line the tracker and the businessman use) */
export function nextStep(j) {
  switch (j.status) {
    case JOB.ACCEPTED: return `Survey ${j.mineral.toLowerCase()} in the area at the AORVIS office (RJD pre-draws it).`;
    case JOB.SURVEYED: return 'Have the ore excavated: RJD refers you to CAT at ATS Mining.';
    case JOB.EXCAVATED: return `Take the final report to ${j.name} at ${j.company}.`;
    case JOB.REPORTED: return `Collect your payment at the ${j.company} accounts desk.`;
    default: return '';
  }
}
