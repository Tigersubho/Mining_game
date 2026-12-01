import { notify } from '../../ui/store.js';
import { MUNICIPALITIES, municipalityById } from '../world/municipal.js';
import * as M from './mayor/model.js';
import { isMonitored, SENSOR_BY_ID } from './shms/model.js';
import * as SH from './shms/shop.js';

const KEY = 'mining-haven-mayors-v1';

/**
 * The Mayors at runtime: both cities share ONE state (gameplay/mayor/model.js), the one SHMS Control Room (its bridges ARE the unified registry),
 * the one wallet (ATS Mining's) and the one J tab. Work orders asked for at either Town Hall (the Mayors no longer approach the player), the rate negotiation,
 * the contract's progress with the SHMS, and the recurring payments all go through here.
 */
export function createMayors({ store, shms, ats }) {
  let S = (() => { try { const t = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY); return (t && M.restore(t)) || M.newState(); } catch { return M.newState(); } })();
  const save = () => { try { if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, M.serialize(S)); } catch { /* quota */ } };
  const A = { S, saveT: 0 };

  // ---------------------------------------------------------------- the unified bridge registry (the SHMS's own bridges, both cities, with their city and type)
  const raw = () => shms.bridges ?? [];
  A.registry = () => raw().map((b) => ({ id: b.id, name: b.name, city: b.city, type: b.type, eligible: true, x: b.world.x, z: b.world.z, installed: Object.keys(b.installed).length, monitored: isMonitored(b) }));
  const snapshotOf = (id) => { const b = raw().find((q) => q.id === id); return b ? { installed: Object.keys(b.installed).length, monitored: isMonitored(b), report: b.report ? { at: b.report.at, contract: b.report.contract ?? null } : null, submittedAt: b.submittedAt ?? null, maintenance: b.maintenance } : null; };
  shms.contractMeta = (id) => { const c = M.contractOnBridge(S, id), b = raw().find((q) => q.id === id), city = b ? municipalityById(b.city) : null; return { cityName: city?.name ?? null, contractId: c?.id ?? null, mayorName: c ? municipalityById(c.cityId).mayor.name : null }; };
  shms.contractOf = (id) => { const c = M.contractOnBridge(S, id); return c ? `${c.id} · ${municipalityById(c.cityId).short}` : null; };

  // the shop's events become J entries (tied to the bridge's contract, when it has one)
  shms.events = (e) => {
    if (e.type !== 'purchase') return;
    const c = e.bridgeId ? M.contractOnBridge(S, e.bridgeId) : null;
    M.note(S, `Sensor purchase completed: ${e.types.map((t) => SENSOR_BY_ID[t].short).join(', ')} ($${e.cost}).`, 'ok', c?.mayorId ?? null, { bridge: e.bridgeId ?? null, contract: c?.id ?? null, status: 'PURCHASED', key: `purchase:${e.units[0]?.id}` });
    save(); publishView();
  };
  /** a contract waiting for its sensors: say once what has to be bought (nothing already installed or in stock) */
  function purchaseHints() {
    for (const c of S.contracts) {
      if (c.state !== M.CONTRACT.AGREED) continue; const b = raw().find((q) => q.id === c.bridgeId); if (!b) continue;
      const need = SH.toBuy(shms.shop, b.installed); if (!need.length) continue;
      M.note(S, `Sensor purchase required for ${c.bridgeName}: ${need.map((t) => SENSOR_BY_ID[t].short).join(', ')}. Buy them in the SENSOR STORE at the SHMS monitor.`, 'warn', c.mayorId, { bridge: c.bridgeId, contract: c.id, status: 'PURCHASE REQUIRED', key: `${c.id}:needbuy` });
    }
  }

  // ---------------------------------------------------------------- the J tab
  const ledger = (amount, text, ref) => ats.credit?.(amount, text, ref);
  const view = () => {
    const offer = M.pendingOffer(S), bridgeOf = (id) => A.registry().find((b) => b.id === id);
    const mayor = (id) => { const m = MUNICIPALITIES.find((q) => q.mayor.id === id); return { id, name: m.mayor.name, title: m.mayor.title, city: m.name, cityId: m.id }; };
    return {
      offer: offer ? { ...offer, mayor: mayor(offer.mayorId), line: `${mayor(offer.mayorId).name}: We need continuous monitoring of ${offer.bridgeName}. Will you take the project?` } : null,
      delayed: S.offers.filter((o) => o.status === M.OFFER.DELAYED).map((o) => ({ id: o.id, mayor: mayor(o.mayorId), bridge: o.bridgeName, back: Math.max(0, Math.round(o.delayedUntil - S.clock)) })),
      contracts: S.contracts.filter((c) => c.state !== M.CONTRACT.DECLINED).map((c) => ({ id: c.id, mayor: mayor(c.mayorId), bridgeId: c.bridgeId, bridge: c.bridgeName, state: c.state, rate: c.rate, total: c.total, interval: c.interval, negotiation: c.state === M.CONTRACT.NEGOTIATING ? { rounds: c.negotiation.rounds, counter: c.negotiation.counter, line: c.negotiation.counter != null ? `${mayor(c.mayorId).name}: I can offer $${c.negotiation.counter} every ${c.interval / 60} minutes.` : `${mayor(c.mayorId).name}: What would you charge for monitoring ${c.bridgeName}?` } : null, next: c.state === M.CONTRACT.ACTIVE ? Math.max(0, Math.round(c.lastPayAt + c.interval - S.clock)) : null, bridgeCity: bridgeOf(c.bridgeId)?.city })),
      notes: S.notes.slice(-24).reverse().map((n) => ({ id: n.id, at: n.at, text: n.text, kind: n.kind, city: n.city ? municipalityById(n.city).short : null, mayor: n.mayor ? MUNICIPALITIES.find((m) => m.mayor.id === n.mayor)?.mayor.name : null, bridge: n.bridge, contract: n.contract, status: n.status })),
      payments: S.payments.length, earned: S.payments.reduce((t, p) => t + p.amount, 0),
    };
  };
  A.view = view;
  const publishView = () => ats.refresh?.();
  A.publish = publishView;

  // ---------------------------------------------------------------- what the player can do
  A.respond = (offerId, answer) => {
    const r = M.respond(S, offerId, answer);
    if (!r.ok) notify(store, r.reason, 'warn'); else if (answer === 'accept') notify(store, `PROJECT ACCEPTED: AGREE A RATE WITH ${r.contract ? municipalityById(r.contract.cityId).mayor.name : 'THE MAYOR'} (PRESS J)`, 'ok');
    save(); publishView(); return r;
  };
  A.request = (mayorId) => { const r = M.requestProject(S, mayorId, A.registry()); if (!r.ok) notify(store, r.reason, 'warn'); save(); publishView(); return r; };
  A.propose = (contractId, rate) => {
    const c = S.contracts.find((q) => q.id === contractId), b = c && A.registry().find((q) => q.id === c.bridgeId); if (!b) return { ok: false, reason: 'unknown contract' };
    const r = M.propose(S, contractId, rate, b); if (!r.ok) notify(store, r.reason, 'warn'); else if (r.result === 'accepted') notify(store, `RATE AGREED: $${r.rate} EVERY 10 MINUTES`, 'ok'); save(); publishView(); return r;
  };
  A.answerCounter = (contractId, accept) => { const r = M.answerCounter(S, contractId, accept); if (!r.ok) notify(store, r.reason, 'warn'); save(); publishView(); return r; };
  A.decline = (contractId) => { M.decline(S, contractId); save(); publishView(); };
  A.state_ = () => S;

  // ---------------------------------------------------------------- per frame
  let seenNote = S.seq.note;
  A.update = (dt) => {
    S.clock += dt; let changed = false;
    if (M.pendingOffer(S)) { const o = M.pendingOffer(S); o.status = M.OFFER.REJECTED; changed = true; }   // (an offer an older save was still holding is put away: work orders are asked for at the Town Hall)
    // (the Mayors no longer come to you: visit either Town Hall and ask the Mayor for the bridge-monitoring work order)
    if (M.advance(S, snapshotOf).length) changed = true;
    purchaseHints();
    for (const p of M.tickPayments(S)) { ledger(p.amount, `${municipalityById(p.cityId).short} monitoring payment ${p.id}`, p.contractId); notify(store, `MONITORING PAYMENT RECEIVED: $${p.amount} (${municipalityById(p.cityId).short})`, 'ok'); changed = true; }
    if (S.seq.note !== seenNote) { seenNote = S.seq.note; changed = true; }
    if ((A.saveT -= dt) <= 0) { A.saveT = 10; save(); }
    if (changed) { save(); publishView(); }
  };
  if (typeof window !== 'undefined') window.addEventListener('pagehide', save);
  return A;
}
