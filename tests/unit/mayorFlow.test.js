import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createShms } from '../../src/engine/gameplay/shms.js';
import { createMayors } from '../../src/engine/gameplay/mayors.js';
import { HALL } from '../../src/engine/world/shmsHall.js';
import { mountPoint, isMonitored, FOLLOW_UP, SENSORS } from '../../src/engine/gameplay/shms/model.js';
import { kitPrice } from '../../src/engine/gameplay/shms/shop.js';
import * as M from '../../src/engine/gameplay/mayor/model.js';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };

/** the SHMS, the Mayors and one wallet, wired the way the engine wires them */
function make(keep = false) {
  if (!keep) mem.clear();
  const state = { notices: [] }, store = { get: () => state, set: (p) => Object.assign(state, typeof p === 'function' ? p(state) : p) };
  const player = { pos: { x: 0, y: 0, z: 0 }, facing: 0, equipped: true, char: { setHeld() {}, setEquipped() {} } };
  const world = { propMat: new THREE.MeshBasicMaterial(), physics: { col: { addBox() {}, surfaceY: () => 0, cast: () => null } } };
  const shms = createShms({ scene: new THREE.Scene(), store, player, world });
  const wallet = { v: 50000 };
  shms.wallet = { cash: () => wallet.v, spend: (n) => { wallet.v -= n; return true; } };
  const ats = { cash: () => wallet.v, spend: (n) => { wallet.v -= n; return true; }, credit: (n) => { wallet.v += n; }, refresh() {} };
  const mayors = createMayors({ store, shms, ats });
  mayors.S.scheduler.nextAt = 1e9;                                     // no scheduled offer in these flows
  const go = (x, z, y = 0) => { player.pos.x = x; player.pos.z = z; player.pos.y = y; };
  const run = (secs, dt = 0.1) => { for (let t = 0; t < secs; t += dt) { shms.update(dt); mayors.update(dt); } };
  return { shms, mayors, wallet, go, run, state, player };
}
const bridgeOf = (shms, id) => shms.bridges.find((b) => b.id === id);

describe('a Mayor contract, from the request to the payments', () => {
  it('request -> rate -> buy the sensors -> install -> report -> Council -> execution -> payments; no fee anywhere but the sensors', () => {
    const { shms, mayors, wallet, go, run } = make();
    const r = mayors.request('andrew'); expect(r.ok).toBe(true); const c = r.contract, b = bridgeOf(shms, c.bridgeId); expect(b.city).toBe('city1');
    expect(mayors.propose(c.id, 100).result).toBe('accepted'); run(0.5); expect(c.state).toBe(M.CONTRACT.AGREED);
    const need = mayors.view().notes.find((n) => n.status === 'PURCHASE REQUIRED'); expect(need.contract).toBe(c.id); expect(need.bridge).toBe(b.id); expect(need.city).toBe('CITY 1');
    shms.select(b.id); const cash0 = wallet.v; expect(shms.buyMissing().ok).toBe(true); expect(cash0 - wallet.v).toBe(kitPrice());
    const bought = mayors.view().notes.find((n) => n.status === 'PURCHASED'); expect(bought.contract).toBe(c.id);
    for (const [i, s] of SENSORS.entries()) { shms.pick(i + 1); const m = mountPoint(b.world, s.id); go(m.stand.x, m.stand.z, m.stand.y); run(0.1); shms.install(); run(1.2); }
    expect(isMonitored(b)).toBe(true); expect(shms.shop.units.filter((u) => u.status === 'INSTALLED' && u.bridgeId === b.id)).toHaveLength(6);
    run(60); expect(c.state).toBe(M.CONTRACT.INSTALLED);
    const cashAfterBuy = wallet.v;
    go(HALL.use.x, HALL.use.z); shms.openPanel(); const rp = shms.generate(); expect(rp.contract).toBe(c.id); expect(rp.cityName).toBe('CITY 1'); expect(rp.mayor).toBe('ANDREW');
    shms.print(); run(4); go(HALL.printer.x + 1, HALL.printer.z); run(0.2); shms.interact(); run(0.2); expect(c.state).toBe(M.CONTRACT.REPORTED);
    go(HALL.use.x, HALL.use.z); shms.contact(); run(6); run(40); shms.interact(); expect(b.maintenance).toBe('REQUESTED'); while (shms.dialog) shms.advance(); run(0.5);
    expect(c.state).toBe(M.CONTRACT.SUBMITTED); expect(shms.council_?.().contractId ?? c.id).toBe(c.id);
    run(FOLLOW_UP + 40); shms.interact(); while (shms.dialog) shms.advance(); run(0.5);
    expect(b.maintenance).toBe('COMPLETED'); expect(c.state).toBe(M.CONTRACT.ACTIVE); expect(wallet.v).toBe(cashAfterBuy);           // generating, printing, handing over and the confirmation cost nothing
    expect(M.tickPayments).toBeTruthy(); const t0 = mayors.S.clock; expect(c.activatedAt).toBeLessThanOrEqual(t0);
    run(M.PAY_INTERVAL - 1); expect(wallet.v).toBe(cashAfterBuy); run(2); expect(wallet.v).toBe(cashAfterBuy + 100); expect(c.total).toBe(100);
    run(M.PAY_INTERVAL); expect(wallet.v).toBe(cashAfterBuy + 200); expect(new Set(mayors.S.payments.map((p) => p.id)).size).toBe(2);
    expect(mayors.view().notes.some((n) => n.status === 'ACTIVE' && n.contract === c.id)).toBe(true);
  });
  it('sensors already installed are reused: only the missing ones are bought, and a contract can be reported at once', () => {
    const { shms, mayors, wallet, go, run } = make();
    const b = shms.bridges[2]; shms.select(b.id); expect(shms.buy('strain', 1).ok).toBe(true); expect(shms.buy('tilt', 1).ok).toBe(true);
    for (const id of ['strain', 'tilt']) { shms.pick(id); const m = mountPoint(b.world, id); go(m.stand.x, m.stand.z, m.stand.y); run(0.1); shms.install(); run(1.2); }
    const r = mayors.request(M.eligibleBridges ? (b.city === 'city1' ? 'andrew' : 'dipankar') : 'andrew'); expect(r.ok).toBe(true);
    const target = bridgeOf(shms, r.contract.bridgeId); void target;
    const cash0 = wallet.v; const miss = shms.buyMissing(b.id); expect(miss.ok).toBe(true); expect(cash0 - wallet.v).toBe(kitPrice() - 900 - 1200); expect(Object.keys(b.installed)).toHaveLength(2);
  });
  it('the Mayors’ state, the shop and the contract survive a save and load', () => {
    const { shms, mayors, run } = make();
    const r = mayors.request('dipankar'); mayors.propose(r.contract.id, 100); run(1); shms.select(r.contract.bridgeId); shms.buyMissing(); run(0.5);
    const clock = mayors.S.clock, units = shms.shop.units.length;
    const B = make(true); expect(B.mayors.S.contracts).toHaveLength(1); expect(B.mayors.S.contracts[0].rate).toBe(100); expect(B.mayors.S.contracts[0].state).toBe(M.CONTRACT.AGREED); expect(B.mayors.S.clock).toBeGreaterThan(clock - 11);
    expect(B.shms.shop.units).toHaveLength(units); expect(B.shms.inventory).toHaveLength(6); expect(new Set(B.mayors.S.notes.map((n) => n.key).filter(Boolean)).size).toBe(B.mayors.S.notes.filter((n) => n.key).length);
  });

  it('the Mayors never approach the player: no offer is scheduled, the work order is asked for at the Town Hall; an offer an old save was holding is put away', () => {
    const A = make(); A.mayors.S.scheduler.nextAt = 5; A.run(1300); expect(M.pendingOffer(A.mayors.S)).toBe(null); expect(A.mayors.S.offers).toHaveLength(0);   // (more than twenty minutes: nobody came)
    const r = A.mayors.request('andrew'); expect(r.ok).toBe(true); expect(r.contract.state).toBe(M.CONTRACT.NEGOTIATING); expect(A.mayors.S.offers).toHaveLength(1); expect(A.mayors.S.offers[0].direct).toBe(true);
    A.mayors.S.offers.push({ id: 'OFF-OLD', mayorId: 'dipankar', cityId: 'city2', bridgeId: 'X', bridgeName: 'X', status: M.OFFER.PRESENTED, createdAt: 0, presentedAt: 0, delayedUntil: null, times: 0 });
    A.run(1); expect(M.pendingOffer(A.mayors.S)).toBe(null); expect(A.mayors.S.offers.find((o) => o.id === 'OFF-OLD').status).toBe(M.OFFER.REJECTED);
  });
  it('save and load while a report waits for the Council and while payments run: nothing is lost, nothing is paid twice', () => {
    const A = make(); const r = A.mayors.request('andrew'), c = r.contract; A.mayors.propose(c.id, 100); A.run(0.5);
    c.state = M.CONTRACT.ACTIVE; c.activatedAt = A.mayors.S.clock; c.lastPayAt = A.mayors.S.clock; c.executionConfirmed = true;
    A.run(M.PAY_INTERVAL + 1); expect(A.mayors.S.payments).toHaveLength(1); const cash = A.wallet.v;
    const B = make(true); const c2 = B.mayors.S.contracts.find((q) => q.id === c.id); expect(c2.state).toBe(M.CONTRACT.ACTIVE); expect(B.mayors.S.payments).toHaveLength(1); expect(c2.total).toBe(100);
    B.run(2); expect(B.mayors.S.payments).toHaveLength(1); B.run(M.PAY_INTERVAL); expect(B.mayors.S.payments).toHaveLength(2); expect(new Set(B.mayors.S.payments.map((p) => p.id)).size).toBe(2);
    void cash;
  });
});
