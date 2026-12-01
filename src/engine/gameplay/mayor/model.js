import { MUNICIPALITIES, municipalityById, mayorById } from '../../world/municipal.js';

/**
 * The two Mayors' bridge-monitoring projects (pure rules, no three.js / DOM). One shared state holds BOTH municipalities' offers, contracts and
 * payments, always tagged with the Mayor and city they belong to; the bridges come from the unified registry (gameplay/bridges.js).
 *
 *   scheduler  - the Mayors take turns: one offer at most every OFFER_GAP seconds, alternating (the first may be either)
 *   offer      - presented -> accepted (a contract in negotiation) | rejected | delayed (comes back after DELAY_SECONDS, same bridge, same Mayor)
 *   contract   - negotiating -> agreed -> installed -> reported -> submitted -> active (payments) ; or declined
 *   payment    - the agreed rate every PAY_INTERVAL seconds, from the moment the City Council confirms execution
 * Time is the model's own clock (seconds of play), saved with it, so every interval survives a save and load.
 */
export const OFFER_GAP = 300, DELAY_SECONDS = 600, PAY_INTERVAL = 600, FIRST_OFFER_AT = 90, MAX_ROUNDS = 3, MAX_NOTES = 80;
export const CONTRACT = { NEGOTIATING: 'NEGOTIATING', AGREED: 'AGREED', INSTALLED: 'SENSORS INSTALLED', REPORTED: 'REPORT READY', SUBMITTED: 'AWAITING EXECUTION', ACTIVE: 'ACTIVE', DECLINED: 'DECLINED' };
export const OFFER = { PRESENTED: 'PRESENTED', ACCEPTED: 'ACCEPTED', REJECTED: 'REJECTED', DELAYED: 'DELAYED' };
export const OPEN = [CONTRACT.NEGOTIATING, CONTRACT.AGREED, CONTRACT.INSTALLED, CONTRACT.REPORTED, CONTRACT.SUBMITTED, CONTRACT.ACTIVE];   // a bridge with one of these is taken
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
export const pad = (n, w = 3) => String(n).padStart(w, '0');
export const round5 = (v) => Math.max(5, Math.round(v / 5) * 5);

export function newState() {
  return { v: 1, clock: 0, scheduler: { lastMayor: null, lastAt: null, nextAt: FIRST_OFFER_AT, nextMayor: null }, offers: [], contracts: [], payments: [], seq: { offer: 0, contract: 0, payment: 0, note: 0 }, notes: [] };
}
const cityOf = (mayorId) => MUNICIPALITIES.find((m) => m.mayor.id === mayorId);
/** a message for the J tab (kept with its time, city and Mayor) */
export function note(S, text, kind = 'info', mayorId = null, ref = {}) {
  const key = ref.key ?? null;                                                       // the same event is never recorded twice (a key names it: offer + status, contract + state, payment id...)
  if (key && S.notes.some((n) => n.key === key)) return null;
  const n = { id: ++S.seq.note, at: S.clock, text, kind, mayor: mayorId, city: cityOf(mayorId)?.id ?? null, bridge: ref.bridge ?? null, contract: ref.contract ?? null, status: ref.status ?? null, key };
  S.notes.push(n); if (S.notes.length > MAX_NOTES) S.notes.splice(0, S.notes.length - MAX_NOTES); return n;
}

// ------------------------------------------------------------------ bridges a Mayor can assign
export const contractOnBridge = (S, bridgeId) => S.contracts.find((c) => c.bridgeId === bridgeId && OPEN.includes(c.state)) ?? null;
/** the bridges of this Mayor's city that are free to be offered: in the registry, eligible, no open contract, not already held by a presented / delayed offer */
export function eligibleBridges(S, mayorId, registry) {
  const city = cityOf(mayorId)?.id; if (!city) return [];
  const held = new Set(S.offers.filter((o) => o.status === OFFER.PRESENTED || o.status === OFFER.DELAYED).map((o) => o.bridgeId));
  return registry.filter((b) => b.city === city && b.eligible !== false && !contractOnBridge(S, b.id) && !held.has(b.id));
}
/** what the city is willing to pay per interval for a bridge (the ceiling of the negotiation) */
export const budgetFor = (bridge) => 100 + 10 * (hash(bridge.id) % 9) + (bridge.type === 'HUB ROAD BRIDGE' ? 20 : 0);

// ------------------------------------------------------------------ offers
function presentOffer(S, offer) { offer.status = OFFER.PRESENTED; offer.presentedAt = S.clock; offer.delayedUntil = null; const m = cityOf(offer.mayorId); note(S, `${m.mayor.name} (${m.name}) has offered a bridge-monitoring project: ${offer.bridgeName}.`, 'offer', offer.mayorId, { bridge: offer.bridgeId, status: 'OFFERED', key: `${offer.id}:presented:${offer.times}` }); return offer; }
function freshOffer(S, mayorId, bridge) {
  const m = cityOf(mayorId); return { id: `OFF-${pad(++S.seq.offer)}`, mayorId, cityId: m.id, bridgeId: bridge.id, bridgeName: `${bridge.name} (${bridge.id})`, status: OFFER.PRESENTED, createdAt: S.clock, presentedAt: null, delayedUntil: null, times: 0 };
}
export const pendingOffer = (S) => S.offers.find((o) => o.status === OFFER.PRESENTED) ?? null;

/**
 * One tick of the alternating scheduler. Returns the offer presented now, or null. Rules: never while another offer is waiting for an answer;
 * never before the gap since the previous Mayor's offer; always the OTHER Mayor than last time; a delayed offer returns (same bridge) when its
 * Mayor's turn comes and its ten minutes are over.
 */
export function tickOffers(S, registry, seed = 1) {
  const sc = S.scheduler; if (pendingOffer(S) || S.clock < sc.nextAt) return null;
  const ids = MUNICIPALITIES.map((m) => m.mayor.id);
  const order = sc.lastMayor ? ids.filter((id) => id !== sc.lastMayor).concat(sc.lastMayor) : (hash(`first${seed}`) % 2 ? ids : ids.slice().reverse());
  for (const mayorId of order) {
    const back = S.offers.find((o) => o.mayorId === mayorId && o.status === OFFER.DELAYED && S.clock >= o.delayedUntil);
    let offer = back ?? null;
    if (!offer) { const free = eligibleBridges(S, mayorId, registry); if (!free.length) continue; const b = free[hash(`${seed}:${mayorId}:${S.seq.offer}`) % free.length]; offer = freshOffer(S, mayorId, b); S.offers.push(offer); }
    presentOffer(S, offer); if (back) note(S, `The delayed offer from ${cityOf(mayorId).mayor.name} is available again.`, 'offer', mayorId, { bridge: back.bridgeId, status: 'AVAILABLE AGAIN', key: `${back.id}:again:${back.times}` });
    sc.lastMayor = mayorId; sc.lastAt = S.clock; sc.nextAt = S.clock + OFFER_GAP; sc.nextMayor = ids.find((id) => id !== mayorId);
    return offer;
  }
  return null;
}

/** the player's answer to an offer */
export function respond(S, offerId, answer) {
  const o = S.offers.find((q) => q.id === offerId); if (!o || o.status !== OFFER.PRESENTED) return { ok: false, reason: 'That offer is not open.' };
  const m = cityOf(o.mayorId);
  if (answer === 'reject') { o.status = OFFER.REJECTED; note(S, `You rejected ${m.mayor.name}'s offer (${o.bridgeName}).`, 'info', o.mayorId, { bridge: o.bridgeId, status: 'REJECTED', key: `${o.id}:rejected` }); return { ok: true, offer: o }; }
  if (answer === 'delay') { o.status = OFFER.DELAYED; o.delayedUntil = S.clock + DELAY_SECONDS; o.times++; note(S, `You delayed ${m.mayor.name}'s offer (${o.bridgeName}); it returns in ${DELAY_SECONDS / 60} minutes.`, 'info', o.mayorId, { bridge: o.bridgeId, status: 'DELAYED', key: `${o.id}:delayed:${o.times}` }); return { ok: true, offer: o }; }
  if (answer === 'accept') { if (contractOnBridge(S, o.bridgeId)) { o.status = OFFER.REJECTED; return { ok: false, reason: 'That bridge already has a contract.' }; } o.status = OFFER.ACCEPTED; const c = openContract(S, o); note(S, `You accepted ${m.mayor.name}'s project. Agree a monitoring rate.`, 'info', o.mayorId, { bridge: o.bridgeId, contract: c.id, status: 'ACCEPTED', key: `${o.id}:accepted` }); return { ok: true, offer: o, contract: c }; }
  return { ok: false, reason: 'unknown answer' };
}
/** the player walks into a Town Hall and asks for work: a Mayor assigns one of his own city's free bridges (the scheduler is not touched) */
export function requestProject(S, mayorId, registry) {
  const m = cityOf(mayorId); if (!m) return { ok: false, reason: 'unknown Mayor' };
  const waiting = S.contracts.find((c) => c.mayorId === mayorId && c.state === CONTRACT.NEGOTIATING);
  if (waiting) return { ok: false, reason: `${m.mayor.name} is already waiting for your rate.`, contract: waiting };
  const free = eligibleBridges(S, mayorId, registry); if (!free.length) return { ok: false, reason: 'No new projects are available at the moment.' };
  const b = free[hash(`direct:${mayorId}:${S.seq.offer}`) % free.length], offer = freshOffer(S, mayorId, b); offer.status = OFFER.ACCEPTED; offer.presentedAt = S.clock; offer.direct = true; S.offers.push(offer);
  const c = openContract(S, offer); note(S, `${m.mayor.name} assigned you ${offer.bridgeName}. Agree a monitoring rate.`, 'info', mayorId, { bridge: offer.bridgeId, contract: c.id, status: 'ASSIGNED', key: `${c.id}:assigned` }); return { ok: true, offer, contract: c };
}

// ------------------------------------------------------------------ contracts and the price negotiation
function openContract(S, offer) {
  const m = cityOf(offer.mayorId);
  const c = { id: `MC-${pad(++S.seq.contract)}`, mayorId: offer.mayorId, cityId: m.id, bridgeId: offer.bridgeId, bridgeName: offer.bridgeName, offerId: offer.id, state: CONTRACT.NEGOTIATING, rate: null, interval: PAY_INTERVAL, negotiation: { rounds: 0, proposal: null, counter: null }, acceptedAt: S.clock, agreedAt: null, activatedAt: null, lastPayAt: null, total: 0, reportId: null, executionConfirmed: false };
  S.contracts.push(c); return c;
}
/** the player proposes a rate; the Mayor accepts it (at or under his ceiling) or counters with his ceiling */
export function propose(S, contractId, rate, bridge) {
  const c = S.contracts.find((q) => q.id === contractId); if (!c || c.state !== CONTRACT.NEGOTIATING) return { ok: false, reason: 'No rate is being negotiated.' };
  rate = Math.round(+rate); if (!(rate > 0) || rate > 100000) return { ok: false, reason: 'Enter a rate in dollars.' };
  const ceiling = budgetFor(bridge), m = cityOf(c.mayorId).mayor; c.negotiation.rounds++; c.negotiation.proposal = rate;
  if (rate <= ceiling) { agree(S, c, rate); return { ok: true, result: 'accepted', rate, line: `${m.name}: Agreed: $${rate} every ${PAY_INTERVAL / 60} minutes.` }; }
  const counter = round5(Math.min(ceiling, rate * 0.9)); c.negotiation.counter = counter;
  return { ok: true, result: 'counter', counter, line: `${m.name}: That is more than the city can pay. I can offer $${counter} every ${PAY_INTERVAL / 60} minutes.` };
}
export function answerCounter(S, contractId, accept) {
  const c = S.contracts.find((q) => q.id === contractId); if (!c || c.state !== CONTRACT.NEGOTIATING || c.negotiation.counter == null) return { ok: false, reason: 'There is no counteroffer.' };
  if (accept) { agree(S, c, c.negotiation.counter); return { ok: true, result: 'accepted', rate: c.rate }; }
  c.negotiation.counter = null; if (c.negotiation.rounds >= MAX_ROUNDS) { decline(S, c.id); return { ok: true, result: 'declined' }; }
  return { ok: true, result: 'open' };
}
function agree(S, c, rate) { c.rate = rate; c.state = CONTRACT.AGREED; c.agreedAt = S.clock; c.negotiation.counter = null; note(S, `Rate confirmed: $${rate} every ${PAY_INTERVAL / 60} minutes for ${c.bridgeName}.`, 'ok', c.mayorId, { bridge: c.bridgeId, contract: c.id, status: 'RATE AGREED', key: `${c.id}:agreed` }); }
export function decline(S, contractId) {
  const c = S.contracts.find((q) => q.id === contractId); if (!c || c.state === CONTRACT.ACTIVE || c.state === CONTRACT.DECLINED) return false;
  c.state = CONTRACT.DECLINED; note(S, `You turned down the contract for ${c.bridgeName}.`, 'info', c.mayorId, { bridge: c.bridgeId, contract: c.id, status: 'DECLINED', key: `${c.id}:declined` }); return true;
}

/**
 * Move a contract along from what the SHMS says about its bridge: { installed: n of 6, monitored, report: {at}|null, submittedAt, maintenance }. Only things that
 * happened AFTER the contract was agreed count for the report, the hand-over and the execution (sensors that were already there are simply reused).
 */
export function advance(S, snapshotOf) {
  const out = [];
  for (const c of S.contracts) {
    if (![CONTRACT.AGREED, CONTRACT.INSTALLED, CONTRACT.REPORTED, CONTRACT.SUBMITTED].includes(c.state)) continue;
    const b = snapshotOf(c.bridgeId); if (!b) continue; const city = cityOf(c.mayorId);
    if (c.state === CONTRACT.AGREED && b.installed >= 6 && b.monitored) { c.state = CONTRACT.INSTALLED; note(S, `All six sensors are monitoring ${c.bridgeName}.`, 'ok', c.mayorId, { bridge: c.bridgeId, contract: c.id, status: 'SENSORS INSTALLED', key: `${c.id}:installed` }); out.push(c); }
    if (c.state === CONTRACT.INSTALLED && b.report && b.report.at >= c.agreedAt && (!b.report.contract || b.report.contract === c.id)) { c.state = CONTRACT.REPORTED; c.reportId = `RPT-${c.bridgeId}-${Math.round(b.report.at)}`; note(S, `SHMS report generated and printed for ${c.bridgeName}.`, 'ok', c.mayorId, { bridge: c.bridgeId, contract: c.id, status: 'REPORT READY', key: `${c.id}:reported` }); out.push(c); }
    if (c.state === CONTRACT.REPORTED && b.submittedAt != null && b.submittedAt >= c.agreedAt) { c.state = CONTRACT.SUBMITTED; note(S, `Report submitted to the City Council. Awaiting execution (${city.name}).`, 'info', c.mayorId, { bridge: c.bridgeId, contract: c.id, status: 'AWAITING EXECUTION', key: `${c.id}:submitted` }); out.push(c); }
    if (c.state === CONTRACT.SUBMITTED && b.maintenance === 'COMPLETED' && !c.executionConfirmed) {
      c.executionConfirmed = true; c.state = CONTRACT.ACTIVE; c.activatedAt = S.clock; c.lastPayAt = S.clock;
      note(S, `City Council execution confirmed. ${city.short} monitoring payments activated: $${c.rate} every ${PAY_INTERVAL / 60} minutes.`, 'ok', c.mayorId, { bridge: c.bridgeId, contract: c.id, status: 'ACTIVE', key: `${c.id}:active` }); out.push(c);
    }
  }
  return out;
}
/** pay every interval that has fully passed, once each; returns the new payments (the caller credits the wallet) */
export function tickPayments(S) {
  const paid = [];
  for (const c of S.contracts) {
    if (c.state !== CONTRACT.ACTIVE) continue;
    while (S.clock >= c.lastPayAt + c.interval) {
      c.lastPayAt += c.interval; c.total += c.rate;
      const p = { id: `PAY-${pad(++S.seq.payment, 4)}`, contractId: c.id, mayorId: c.mayorId, cityId: c.cityId, amount: c.rate, at: c.lastPayAt, status: 'PAID' }; S.payments.push(p); paid.push(p);
      note(S, `Monitoring payment received: $${c.rate} (${cityOf(c.mayorId).short}, ${c.bridgeId}).`, 'ok', c.mayorId, { bridge: c.bridgeId, contract: c.id, status: 'PAID', key: p.id });
    }
  }
  return paid;
}

// ------------------------------------------------------------------ save / load
export const serialize = (S) => JSON.stringify(S);
export function restore(text) {
  try { const d = JSON.parse(text); if (d?.v !== 1) return null; const b = newState(); return { ...b, ...d, scheduler: { ...b.scheduler, ...d.scheduler }, seq: { ...b.seq, ...d.seq } }; } catch { return null; }
}
export { mayorById };
