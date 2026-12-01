import { describe, it, expect } from 'vitest';
import { newState, issue, submit, coverage, cellsOf, rectOf, LEN, WID, NEED, FEE } from '../../src/engine/gameplay/nhidcl.js';

const road = Array.from({ length: 200 }, (_, i) => [i * 10, 50]);   // a straight east-west road, 2 km
describe('NHIDCL LiDAR work orders', () => {
  it('a corridor is 400 x 120 m and its cell count matches', () => {
    const r = rectOf([[0, 50], [LEN, 50]]); expect(r.len).toBe(LEN); expect(cellsOf(r).length).toBe((LEN / 2) * (WID / 2));
  });
  it('coverage is the share of the corridor cells that have data', () => {
    const r = rectOf([[0, 50], [LEN, 50]]), all = cellsOf(r), half = new Set(all.slice(0, all.length / 2).map(([i, j]) => `${i},${j}`));
    expect(coverage(r, () => true)).toBe(1); expect(coverage(r, () => false)).toBe(0); expect(coverage(r, (i, j) => half.has(`${i},${j}`))).toBeCloseTo(0.5, 2);
  });
  it('issue -> refuse under 80 % -> accept at 80 % and pay once -> next order differs', () => {
    const S = newState(), dry = () => true, o = issue(S, road, dry);
    expect(o.fee).toBe(FEE); expect(issue(S, road, dry)).toBe(o);                 // one open order at a time
    expect(submit(S, NEED - 0.01).ok).toBe(false); expect(S.order).toBe(o); expect(S.earned).toBe(0);
    const r = submit(S, NEED); expect(r.ok).toBe(true); expect(S.order).toBeNull(); expect(S.earned).toBe(FEE); expect(S.done).toBe(1);
    expect(submit(S, 1).ok).toBe(false);                                           // nothing left to submit
    expect(issue(S, road, dry).cx).not.toBe(o.cx);
  });
  it('no order when the road has no dry straight stretch', () => { expect(issue(newState(), road, () => false)).toBeNull(); });
});
