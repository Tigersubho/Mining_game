import { describe, it, expect } from 'vitest';
import * as P from '../../src/engine/gameplay/shms/shop.js';

describe('SHMS sensor shop', () => {
  it('the cap is N of each type (one complete kit per bridge, both cities); buying beyond it or without cash changes nothing', () => {
    const shop = P.newShop(), N = 3;
    expect(P.buy(shop, 'strain', 3, N, 1e6).ok).toBe(true); expect(P.owned(shop, 'strain')).toBe(3);
    const over = P.buy(shop, 'strain', 1, N, 1e6); expect(over.ok).toBe(false); expect(over.reason).toMatch(/at most 3/); expect(P.owned(shop, 'strain')).toBe(3);
    const poor = P.buy(shop, 'tilt', 1, N, 100); expect(poor.ok).toBe(false); expect(poor.reason).toMatch(/Not enough cash/); expect(P.owned(shop, 'tilt')).toBe(0); expect(shop.purchases).toHaveLength(1);
    expect(P.buy(shop, 'nothing', 1, N, 1e6).ok).toBe(false); expect(P.buy(shop, 'tilt', 0, N, 1e6).ok).toBe(false);
  });
  it('every unit has its own id; the cost is the configured price; purchases are recorded', () => {
    const shop = P.newShop(), r = P.buy(shop, 'anemometer', 2, 12, 1e6, 50);
    expect(r.cost).toBe(2 * P.PRICES.anemometer); expect(r.units.map((u) => u.id)).toEqual(['SN-ANE-001', 'SN-ANE-002']); expect(new Set(r.units.map((u) => u.id)).size).toBe(2);
    expect(shop.purchases[0].cost).toBe(r.cost); expect(shop.units.every((u) => u.status === P.STATUS.STOCK && u.bridgeId === null && u.boughtAt === 50)).toBe(true);
    expect(P.kitPrice()).toBe(Object.values(P.PRICES).reduce((a, b) => a + b, 0));
  });
  it('a bridge that already has sensors is only charged for what it lacks', () => {
    const shop = P.newShop(), installed = { anemometer: {}, tilt: {}, strain: {} };
    expect(P.missing(installed)).toEqual(['temperature', 'humidity', 'corrosion']); expect(P.toBuy(shop, installed)).toEqual(['temperature', 'humidity', 'corrosion']);
    const k = P.buyKit(shop, P.toBuy(shop, installed), 12, 1e6); expect(k.ok).toBe(true); expect(k.cost).toBe(P.PRICES.temperature + P.PRICES.humidity + P.PRICES.corrosion);
    expect(P.toBuy(shop, installed)).toEqual([]);                                         // already in stock: nothing more to buy
    expect(P.owned(shop, 'anemometer')).toBe(0);
  });
  it('installing uses a stock unit, ties it to its bridge and cannot be done without one', () => {
    const shop = P.newShop(); expect(P.install(shop, 'tilt', 'BR-02')).toBe(null);
    P.buy(shop, 'tilt', 1, 5, 1e6); const u = P.install(shop, 'tilt', 'BR-02', 99); expect(u.status).toBe(P.STATUS.INSTALLED); expect(u.bridgeId).toBe('BR-02'); expect(u.installedAt).toBe(99);
    expect(P.inStock(shop, 'tilt')).toBe(0); expect(P.owned(shop, 'tilt')).toBe(1); expect(P.install(shop, 'tilt', 'BR-03')).toBe(null); expect(P.stockTypes(shop)).toEqual([]);
  });
  it('an older save with free-kit instruments is adopted: they count as owned, at no price, once', () => {
    const shop = P.newShop(), bridges = [{ id: 'BR-01', installed: { strain: { t: 5 }, tilt: { t: 6 } } }, { id: 'BR-02', installed: {} }];
    P.adoptLegacy(shop, bridges); P.adoptLegacy(shop, bridges); expect(shop.units).toHaveLength(2); expect(shop.units.every((u) => u.legacy && u.price === 0 && u.status === P.STATUS.INSTALLED)).toBe(true); expect(P.owned(shop, 'strain')).toBe(1);
    const r = P.buy(shop, 'strain', 1, 2, 1e6); expect(r.units[0].id).not.toBe(shop.units[0].id);
  });
  it('the shop survives a save and load', () => {
    const shop = P.newShop(); P.buy(shop, 'humidity', 2, 9, 1e6); P.install(shop, 'humidity', 'BR-07');
    const back = P.restoreShop(JSON.parse(JSON.stringify(P.serializeShop(shop)))); expect(back.units).toHaveLength(2); expect(P.inStock(back, 'humidity')).toBe(1); expect(back.seq).toBe(2); expect(P.restoreShop(null).units).toEqual([]);
  });
});
