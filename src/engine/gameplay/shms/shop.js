/**
 * Buying SHMS sensors (pure rules, no three.js / DOM). The SHMS Control Room is the only place sensors are bought; there are no free kits beside bridges.
 *
 *   price        - PRICES: a configurable price for each of the six types (the only cost of the whole SHMS workflow: reports, printing, hand-over and
 *                  the Council's confirmation never charge anything)
 *   cap          - at most N of each type may be owned (in stock + installed), N = the number of eligible bridges of BOTH cities, i.e. N complete kits
 *   unit         - every sensor has its own id (SN-ANE-001...), status IN STOCK / INSTALLED, and the bridge it is installed on
 *   reuse        - sensors already installed on a bridge are never charged again: `missing` lists only what a bridge still lacks
 */
export const PRICES = { anemometer: 1800, temperature: 350, humidity: 400, strain: 900, tilt: 1200, corrosion: 1000 };
export const TYPES = ['anemometer', 'temperature', 'humidity', 'strain', 'tilt', 'corrosion'];
export const CODE = { anemometer: 'ANE', temperature: 'TMP', humidity: 'HUM', strain: 'STR', tilt: 'TLT', corrosion: 'COR' };
export const kitPrice = (types = TYPES) => types.reduce((t, k) => t + (PRICES[k] ?? 0), 0);
export const STATUS = { STOCK: 'IN STOCK', INSTALLED: 'INSTALLED' };

export const newShop = () => ({ v: 1, units: [], purchases: [], seq: 0 });
export const owned = (shop, type) => shop.units.filter((u) => u.type === type).length;
export const inStock = (shop, type) => shop.units.filter((u) => u.type === type && u.status === STATUS.STOCK).length;
/** the types you hold at least one of (what the 1-6 keys can take in hand) */
export const stockTypes = (shop) => TYPES.filter((t) => inStock(shop, t) > 0);
export const countsOf = (shop, N) => TYPES.map((type) => ({ type, price: PRICES[type], owned: owned(shop, type), stock: inStock(shop, type), room: Math.max(0, N - owned(shop, type)) }));

/** what a bridge still lacks: its sensor types with no instrument installed (`installed` = the bridge's installed map) */
export const missing = (installed) => TYPES.filter((t) => !installed?.[t]);
/** of those, what must still be BOUGHT: whatever is missing and not already in stock (one in stock per missing type) */
export const toBuy = (shop, installed) => missing(installed).filter((t) => inStock(shop, t) < 1);

/** buy `qty` of one type. `cash` is the wallet; returns { ok, cost, units } or { ok: false, reason } and changes nothing */
export function buy(shop, type, qty, N, cash, clock = 0) {
  if (!PRICES[type]) return { ok: false, reason: 'Unknown sensor.' };
  qty = Math.floor(qty); if (!(qty >= 1)) return { ok: false, reason: 'Choose a quantity.' };
  if (owned(shop, type) + qty > N) return { ok: false, reason: `You can own at most ${N} of each sensor (one complete kit for every bridge).` };
  const cost = PRICES[type] * qty; if (cash < cost) return { ok: false, reason: `Not enough cash: ${cost - cash} short.` };
  const units = [];
  for (let i = 0; i < qty; i++) { const id = `SN-${CODE[type]}-${String(++shop.seq).padStart(3, '0')}`; const u = { id, type, status: STATUS.STOCK, bridgeId: null, price: PRICES[type], boughtAt: clock, installedAt: null }; shop.units.push(u); units.push(u); }
  const p = { id: `PUR-${String(shop.purchases.length + 1).padStart(3, '0')}`, type, qty, cost, at: clock }; shop.purchases.push(p);
  return { ok: true, cost, units, purchase: p };
}
/** buy exactly what the listed types lack (one each); all-or-nothing */
export function buyKit(shop, types, N, cash, clock = 0) {
  const need = types.filter((t) => true); let cost = 0;
  for (const t of need) { if (owned(shop, t) + 1 > N) return { ok: false, reason: `You can own at most ${N} of each sensor.` }; cost += PRICES[t]; }
  if (cash < cost) return { ok: false, reason: `Not enough cash: ${cost - cash} short.` };
  const units = []; for (const t of need) units.push(...buy(shop, t, 1, N, cash, clock).units);
  return { ok: true, cost, units };
}
/** take one in-stock unit of a type to install it (marks it installed on that bridge) */
export function install(shop, type, bridgeId, clock = 0) {
  const u = shop.units.find((q) => q.type === type && q.status === STATUS.STOCK); if (!u) return null;
  u.status = STATUS.INSTALLED; u.bridgeId = bridgeId; u.installedAt = clock; return u;
}
/** an older save installed instruments from a free kit: record them as owned (price 0) so the cap and the ids stay consistent */
export function adoptLegacy(shop, bridges, clock = 0) {
  for (const b of bridges) for (const type of Object.keys(b.installed ?? {})) {
    if (shop.units.some((u) => u.bridgeId === b.id && u.type === type)) continue;
    const id = `SN-${CODE[type] ?? type.slice(0, 3).toUpperCase()}-${String(++shop.seq).padStart(3, '0')}`; shop.units.push({ id, type, status: STATUS.INSTALLED, bridgeId: b.id, price: 0, boughtAt: clock, installedAt: b.installed[type].t ?? clock, legacy: true });
  }
}
export const serializeShop = (shop) => shop;
export const restoreShop = (x) => (x && x.v === 1 && Array.isArray(x.units) ? { ...newShop(), ...x } : newShop());
