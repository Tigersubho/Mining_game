import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Batch } from '../../src/engine/world/batch.js';
import { buildCasinoBar } from '../../src/engine/world/casinoBar.js';
import { buildCasinoClub } from '../../src/engine/world/casinoClub.js';
import * as L from '../../src/engine/world/casinoLayout.js';

if (typeof document === 'undefined') { const noop = () => {}, c2d = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : noop), set: () => true }); globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => c2d, style: {} }) }; }

const stub = () => {
  const lamps = [], added = [], boxes = [];
  const col = { addBox: (...a) => boxes.push(a), addCircle: (...a) => boxes.push(a), addDeck: () => {} };
  const b = { casino: new Batch() }, glow = Object.assign(new Batch(), { lamps: { add: (l) => lamps.push(l) } });
  return { ctx: { scene: { add: (o) => added.push(o) }, col, b, glow }, lamps, added, boxes, tris: () => [b.casino, glow].reduce((s, m) => s + m.geos.reduce((n, g) => n + g.attributes.position.count / 3, 0), 0) };
};
const finite = (a) => a.every((p) => [p.x, p.y, p.z, p.h].every(Number.isFinite));
const near = (p, local, level) => { const w = L.at(local.x, local.z); return Math.hypot(p.x - w.x, p.z - w.z) < 1e-6 && Math.abs(p.y - L.floorY(level)) < 1e-6; };

describe('casino bar', () => {
  it('builds stools, bartender spots, serve spots in world coordinates within budget', () => {
    const s = stub(), r = buildCasinoBar(s.ctx);
    expect(r.stools.length).toBe(24); expect(r.bartenderSpots.length).toBe(4); expect(r.serveSpots.length).toBe(24);
    expect(r.taps.length).toBe(L.BAR.taps.length);
    for (const k of ['stools', 'bartenderSpots', 'serveSpots']) expect(finite(r[k])).toBe(true);
    r.stools.forEach((p, i) => expect(near(p, L.BAR.stools[i], 'ground')).toBe(true));
    expect(r.bottles).toBe(60); expect(s.boxes.length).toBeGreaterThan(2); expect(s.lamps.length).toBeLessThanOrEqual(6);
    expect(s.tris()).toBeLessThan(25000);
  });
});

describe('casino club', () => {
  it('builds dancers, DJ, booths, lounge in world coordinates within budget; update runs', () => {
    const s = stub(), r = buildCasinoClub(s.ctx);
    expect(r.dancerSpots.length).toBe(4); expect(r.boothSeats.length).toBe(10); expect(r.boothDancerSpots.length).toBe(5);
    expect(r.loungeSeats.length).toBe(L.LOUNGE.seats.length);
    for (const k of ['dancerSpots', 'boothSeats', 'boothDancerSpots', 'loungeSeats']) expect(finite(r[k])).toBe(true);
    expect(finite([r.djSpot])).toBe(true);
    expect(r.dancerSpots[0].y).toBeCloseTo(L.floorY('first') + L.STAGE.h);
    expect(near(r.djSpot, L.STAGE.djBooth.spot, 'first')).toBe(true);
    expect(r.boothSeats.every((p) => L.BOOTHS.some((b) => b.id === p.boothId))).toBe(true);
    expect(s.lamps.length).toBeLessThanOrEqual(6); expect(s.tris()).toBeLessThan(25000);
    const c0 = r.tiles.instanceColor.array.slice(0, 3);
    r.update(0.5); r.update(0.016);
    expect(r.tiles.instanceColor.array.slice(0, 3)).not.toEqual(c0);
    expect(Number.isFinite(r.discoBall.rotation.y)).toBe(true);
    expect(r.tiles.instanceColor.array.every(Number.isFinite)).toBe(true);
  });
});
