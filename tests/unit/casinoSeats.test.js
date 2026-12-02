import { describe, it, expect } from 'vitest';
import { casinoSeats, addCasinoSeats } from '../../src/engine/world/casinoSeats.js';
import { TABLES, SLOTS, BAR, BOOTHS, PODIUM, SEAT, floorY, at, worldH } from '../../src/engine/world/casinoLayout.js';

const seats = casinoSeats();
const by = (f) => seats.filter(f);
const angle = (s, t) => {                       // angle between the seat heading and the direction to the target (world frame)
  const tw = at(t.x, t.z), dx = tw.x - s.x, dz = tw.z - s.z, d = Math.hypot(dx, dz);
  return Math.acos((Math.sin(s.h) * dx + Math.cos(s.h) * dz) / d) * 180 / Math.PI;
};

describe('casinoSeats', () => {
  it('counts match the layout', () => {
    expect(by((s) => s.kind === 'table').length).toBe(TABLES.reduce((n, t) => n + t.seats.length, 0));
    expect(by((s) => s.game === 'slot').length).toBe(SLOTS.length);
    expect(by((s) => s.game === 'bar').length).toBe(24);
    expect(by((s) => s.game === 'booth').length).toBe(10);
    expect(by((s) => s.game === 'lounge').length).toBe(12);
    expect(by((s) => s.game === 'restaurant').length).toBe(12);
    expect(seats.every((s) => s.seatH === SEAT.h)).toBe(true);
  });
  it('unique ids, venue, labels, seats inside the podium on the right floor', () => {
    expect(new Set(seats.map((s) => s.id)).size).toBe(seats.length);
    for (const s of seats) {
      expect(s.venue).toBe('casino'); expect(s.label).toBeTruthy(); expect(s.ref).toBeTruthy();
      const lx = s.z - 10, lz = 885 - s.x;
      expect(lx > PODIUM.x0 && lx < PODIUM.x1 && lz > PODIUM.z0 && lz < PODIUM.z1).toBe(true);
      expect([floorY('ground'), floorY('first')]).toContain(s.floor);
    }
    expect(by((s) => s.ref.startsWith('hl-') || s.game === 'booth' || s.game === 'lounge').every((s) => s.floor === floorY('first'))).toBe(true);
  });
  it('headings face the table / machine / counter / dancer', () => {
    for (const s of by((x) => x.kind === 'table')) expect(angle(s, { x: s.z - 10, z: TABLES.find((t) => t.id === s.ref).z })).toBeLessThan(1);   // square on to the table edge
    for (const s of by((x) => x.game === 'slot')) expect(angle(s, SLOTS.find((t) => t.id === s.ref))).toBeLessThan(35);
    for (const s of by((x) => x.game === 'bar')) expect(angle(s, { x: BAR.counter[0].x, z: BAR.stools[0] && -43 + by((q) => q.game === 'bar').indexOf(s) * 1.5 })).toBeLessThan(35);
    for (const s of by((x) => x.game === 'booth')) expect(angle(s, BOOTHS.find((b) => b.id === s.ref).dancer)).toBeLessThan(35);
    expect(worldH(0)).toBeDefined();
  });
  it('addCasinoSeats twice adds no duplicates', () => {
    const list = [];
    addCasinoSeats(list); const n = list.length; addCasinoSeats(list);
    expect(n).toBe(seats.length); expect(list.length).toBe(n);
  });
});
