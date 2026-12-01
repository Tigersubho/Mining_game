import { DEPOSIT_MINERALS } from '../../survey/minerals.js';

/**
 * The one place where mineral prices and service charges live. Nothing else in the excavation code hard-codes a price: change a number
 * here and the result popup, the work-order summary and the invoices follow.
 *
 * A deposit's `quantity` is the game's own unit of ore (6..48 per deposit). `perQty` converts one such unit into the product the price is
 * quoted for (`unit`), so   estimated value = extracted quantity x perQty x price   -  an INDICATIVE market value, never a sale.
 */
export const CURRENCY = 'USD';
export const PRICE_BASIS = 'Indicative market levels (mid-2025), rounded. Not a quotation and not a sale: nothing is paid out.';

export const MINERAL_PRICES = {
  copper:    { unit: 't',  price: 9500,   perQty: 0.4,  product: 'contained copper' },
  gold:      { unit: 'kg', price: 95000,  perQty: 0.05, product: 'contained gold' },
  silver:    { unit: 'kg', price: 1050,   perQty: 0.8,  product: 'contained silver' },
  iron:      { unit: 't',  price: 105,    perQty: 12,   product: 'iron ore (62% Fe)' },
  magnetite: { unit: 't',  price: 130,    perQty: 10,   product: 'magnetite concentrate' },
  bauxite:   { unit: 't',  price: 55,     perQty: 15,   product: 'bauxite ore' },
  nickel:    { unit: 't',  price: 15500,  perQty: 0.2,  product: 'contained nickel' },
  cobalt:    { unit: 't',  price: 24500,  perQty: 0.15, product: 'contained cobalt' },
  lithium:   { unit: 't',  price: 10500,  perQty: 0.25, product: 'lithium carbonate equivalent' },
  graphite:  { unit: 't',  price: 850,    perQty: 1.2,  product: 'flake graphite' },
  tin:       { unit: 't',  price: 32500,  perQty: 0.12, product: 'contained tin' },
  tungsten:  { unit: 't',  price: 30000,  perQty: 0.1,  product: 'tungsten concentrate' },
  uranium:   { unit: 't',  price: 165000, perQty: 0.02, product: 'U3O8' },
  thorium:   { unit: 't',  price: 12000,  perQty: 0.05, product: 'thorium oxide (no liquid market: placeholder)' },
  ree:       { unit: 't',  price: 70000,  perQty: 0.06, product: 'NdPr oxide equivalent' },
  cee:       { unit: 't',  price: 45000,  perQty: 0.05, product: 'niobium / tantalum oxides' },
};

/** the service charges that appear on the two invoices (virtual money: they are only RECORDED as owed, never paid here) */
export const BILLING = {
  survey: {
    mobilisation: 1800,
    perKm2: { gpr: 14000, mag: 7500, gamma: 6500, emi: 8200, res: 11000, ip: 13000, seis: 15000, grav: 16000 },
    mountFactor: { hand: 1, rover: 1.35, drone: 1.6, plane2: 1.9, plane6: 2.2 },
  },
  excavation: { mobilisation: 3500, perDeposit: 2200, perMachineSecond: 45 },
};

export const priceOf = (type) => MINERAL_PRICES[type] ?? null;
export const mineralName = (type) => DEPOSIT_MINERALS[type]?.name ?? type.toUpperCase();
/** product quantity (in the price unit) for a number of ore units */
export const productQty = (type, units) => +(units * (MINERAL_PRICES[type]?.perQty ?? 0)).toFixed(3);
/** estimated market value of `units` ore units of a mineral (USD) */
export const valueOf = (type, units) => Math.round(productQty(type, units) * (MINERAL_PRICES[type]?.price ?? 0));

/** AORVIS survey charge for a contract (area, sensor, mounting) */
export const surveyCharge = (c) => Math.round((BILLING.survey.mobilisation + (c.area.m2 / 1e6) * (BILLING.survey.perKm2[c.sensor] ?? 9000) * (BILLING.survey.mountFactor[c.mount] ?? 1)) / 10) * 10;
/** ATS Mining excavation charge for a work order */
export const excavationCharge = (deposits, seconds) => BILLING.excavation.mobilisation + BILLING.excavation.perDeposit * deposits + BILLING.excavation.perMachineSecond * seconds;
export const fmtMoney = (v) => `$${Math.round(v).toLocaleString('en-US')}`;
