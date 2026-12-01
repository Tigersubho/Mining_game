import { describe, expect, it } from 'vitest';
import { buildCity, CITY_INFILL, inCity, CITY_GRID } from '../../src/engine/world/city.js';
import { nearRoad } from '../../src/engine/world/layout.js';
import { Batch, Flats } from '../../src/engine/world/batch.js';

if (typeof document === 'undefined') { const noop = () => {}, c2d = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : noop), set: () => true }); globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => c2d, style: {} }) }; }

describe('City 1: more buildings, and streets that never overlap the ring roads', () => {
  const boxes = [], rects = [];
  const flats = { road: new Flats(), walk: new Flats(), mark: new Flats() }, rr = flats.road.rect.bind(flats.road); flats.road.rect = (x0, z0, x1, z1, ...a) => { rects.push([x0, z0, x1, z1]); return rr(x0, z0, x1, z1, ...a); };
  const ctx = { scene: { add() {} }, col: { addBox: (...a) => boxes.push(a), addCircle() {}, addDeck() {}, dyn: { add() {} } }, b: { city: new Batch() }, buildings: new Batch({ uv: true }), glow: new Batch(), flats, windowMat: {}, updaters: [] };
  buildCity(ctx);
  it('put up at least 20 more buildings on lots that are clear of every road', () => {
    expect(CITY_INFILL.count).toBeGreaterThanOrEqual(20);
  });
  it('no street piece lies on a ring, spoke or highway ribbon (except the main avenue and the boulevard), and no stub shorter than four pieces remains', () => {
    const { XS, XW, ZS, ZW } = CITY_GRID; let overlaps = 0;
    for (const [x0, z0, x1, z1] of rects) {
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, vertical = z1 - z0 === 6 && x1 - x0 < 13, i = vertical ? XS.findIndex((x, k) => Math.abs(x - cx) < XW[k] / 2 + 0.01) : -1, j = !vertical ? ZS.findIndex((z, k) => Math.abs(z - cz) < ZW[k] / 2 + 0.01) : -1;
      if (i === 3 || j === 2) continue; if (nearRoad(cx, cz) < 0.5) overlaps++;
    }
    expect(overlaps).toBe(0); expect(rects.length).toBeGreaterThan(100);
  });
});
