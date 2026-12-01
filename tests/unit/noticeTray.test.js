import { describe, it, expect } from 'vitest';
import { addNotice, cashLine, MAX_NOTICES } from '../../src/ui/noticeTray';

describe('notice tray', () => {
  it('keeps at most 3, dropping the oldest', () => {
    let l = [];
    for (let i = 1; i <= 5; i++) l = addNotice(l, { id: i, text: `m${i}`, kind: 'info' });
    expect(l.length).toBe(MAX_NOTICES);
    expect(l.map((n) => n.id)).toEqual([3, 4, 5]);
  });
  it('merges identical messages and bumps the timer', () => {
    let l = addNotice([], { id: 1, text: 'a', kind: 'info' });
    l = addNotice(l, { id: 2, text: 'b', kind: 'info' });
    l = addNotice(l, { id: 3, text: 'a', kind: 'info' });
    expect(l.map((n) => n.id)).toEqual([2, 1]);
    expect(l[1].bump).toBe(1);
  });
  it('keeps the next line', () => {
    const l = addNotice([], { id: 1, text: 'a', kind: 'ok', next: 'Go to the desk' });
    expect(l[0].next).toBe('Go to the desk');
  });
  it('cash line shows owed only when unpaid', () => {
    expect(cashLine(1200, [])).toBe('cash $1,200');
    expect(cashLine(1200, [{ amount: 300 }, { amount: 50 }])).toBe('cash $1,200 - owed $350');
    expect(cashLine(null, [])).toBe(null);
  });
});
