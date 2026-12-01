import { describe, it, expect } from 'vitest';
import { SEATS, addSeat, addRow, nearestSeat } from '../../src/engine/world/seats.js';
import { createSit } from '../../src/engine/gameplay/sit.js';

const mk = (seat) => {
  SEATS.length = 0; addSeat(10, 10, 0, Math.PI, 0.5);
  const state = { sit: null }, store = { get: () => state, set: (p) => Object.assign(state, p) };
  const player = { pos: { x: 10.6, y: 0, z: 10.2 }, seat: null, sitDown(s) { this.seat = s; }, standUp(x, z) { this.seat = null; this.pos.x = x; this.pos.z = z; } };
  let occ = []; const sit = createSit({ player, store, col: { cast: () => null }, occupants: () => occ });
  return { sit, player, state, setOcc: (o) => { occ = o; } };
};
describe('sitting', () => {
  it('seats register once and the nearest free one is found', () => {
    SEATS.length = 0; addRow(0, 0, 0, 0, 0.5, 1, 0, [-0.45, 0.45]); expect(SEATS.length).toBe(2); expect(addSeat(0.45, 0, 0, 0, 0.5)).toBe(null);
    expect(nearestSeat(0.5, 0, 0)?.x).toBeCloseTo(0.45, 5); expect(nearestSeat(0.5, 0, 5)).toBe(null); expect(nearestSeat(9, 9, 0)).toBe(null);
    expect(nearestSeat(0.5, 0, 0, 1.5, (s) => s.x < 0)?.x).toBeCloseTo(-0.45, 5);
  });
  it('1 sits on a free seat, 1 again stands up; a prompt says which', () => {
    const { sit, player, state } = mk(); sit.update(); expect(state.sit.text).toBe('SIT'); expect(sit.wants()).toBe(true);
    expect(sit.toggle()).toBe(true); expect(player.seat).not.toBe(null); expect(state.sit.text).toBe('STAND UP'); expect(sit.wants()).toBe(true);
    sit.update(); expect(player.seat).not.toBe(null);
    expect(sit.toggle()).toBe(true); expect(player.seat).toBe(null); expect(state.sit).toBe(null);
    expect(Math.hypot(player.pos.x - 10, player.pos.z - 10)).toBeGreaterThan(0.5);
  });
  it('a seat somebody sits on is not offered, and nothing is offered far away or while busy', () => {
    const { sit, player, state, setOcc } = mk(); setOcc([{ x: 10, z: 10, y: 0 }]); sit.update(); expect(state.sit).toBe(null); expect(sit.wants()).toBe(false); expect(sit.toggle()).toBe(false);
    setOcc([]); player.pos.x = 30; sit.update(); expect(state.sit).toBe(null);
    player.pos.x = 10.6; state.talk = {}; sit.update(); expect(state.sit).toBe(null); expect(sit.wants()).toBe(false);
  });
  it('a person on another floor of the same spot does not take the seat', () => {
    const { sit, state, setOcc } = mk(); setOcc([{ x: 10, z: 10, y: 4.8 }]); sit.update(); expect(state.sit.text).toBe('SIT');
  });
});
