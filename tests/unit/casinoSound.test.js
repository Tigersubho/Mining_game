import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createCasinoSound, casinoMix } from '../../src/engine/audio/casinoSound.js';
import { at, floorY, DANCE_FLOOR } from '../../src/engine/world/casinoLayout.js';
import { CREDITS } from '../../src/ui/credits.js';

const fake = () => {
  const log = { starts: 0 };
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ gain: param(), frequency: param(), Q: param(), playbackRate: param(), connect() {}, start() { log.starts++; }, stop() {} });
  return { log, ctx: { currentTime: 10, createGain: node, createBiquadFilter: node, createOscillator: node, createBufferSource: node } };
};
const pos = (x, z, level) => ({ ...at(x, z), y: floorY(level) });
const inside = pos(0, -20, 'ground'), outside = pos(0, 100, 'ground');
const make = () => { const f = fake(); return { ...f, s: createCasinoSound(f.ctx, {}, {}, {}) }; };
const spy = (s) => { const calls = []; for (const k of Object.keys(s.sfx)) s.sfx[k] = () => calls.push(k); return calls; };
const store = (chips, l, panel = null) => ({ casino: { chips, panel, ledger: { cashedIn: 0, cashedOut: 0, wagered: 0, won: 0, ...l } } });

describe('casino sound', () => {
  it('is on only inside, with the club upstairs and the lounge pads by the bar', () => {
    expect(casinoMix(outside)).toEqual({ floor: 0, club: 0, lounge: 0 });
    expect(casinoMix(pos(DANCE_FLOOR.x, DANCE_FLOOR.z, 'first')).club).toBe(1);
    expect(casinoMix(inside).club).toBe(0);
    expect(casinoMix(pos(57, -25, 'ground')).lounge).toBe(1);
    const { s } = make();
    for (let i = 0; i < 120; i++) s.update(1 / 60, inside, {});
    expect(s.levels.floor).toBeGreaterThan(0.9);
    for (let i = 0; i < 300; i++) s.update(1 / 60, outside, {});
    expect(s.levels.floor).toBeLessThan(0.01);
  });
  it('every one-shot plays without throwing', () => {
    const { s, log } = make();
    for (const f of Object.values(s.sfx)) { const n = log.starts; f(); expect(log.starts).toBeGreaterThan(n); }
  });
  it('chip changes in the store pick the effect', () => {
    const { s } = make(), calls = spy(s), step = (v) => { calls.length = 0; s.update(1 / 60, outside, v); return calls.join(); };
    expect(step(store(0, {}))).toBe('');
    expect(step(store(100, { cashedIn: 100 }))).toBe('chip');
    expect(step(store(90, { cashedIn: 100, wagered: 10 }, 'blackjack'))).toBe('chip,cardDeal,cardDeal');
    // money coming back says nothing by itself: a refund is silent, a result is announced by the panel
    expect(step(store(110, { cashedIn: 100, wagered: 10, won: 20 }, 'blackjack'))).toBe('');
    expect(step(store(120, { cashedIn: 100, wagered: 0, won: 20 }, 'blackjack'))).toBe('');
    const said = (extra) => { const v = store(120, { cashedIn: 100, won: 20 }, 'slots'); Object.assign(v.casino, extra); return step(v); };
    expect(said({ result: { id: 1, lose: true } })).toBe('loseThud');
    expect(said({ result: { id: 1, lose: true } })).toBe('');
    expect(said({ result: { id: 2, win: true, amount: 50 } })).toBe('winJingle');
    expect(said({ result: { id: 3, push: true } })).toBe('');
    expect(said({ result: { id: 3 }, cue: { id: 4, name: 'rouletteBall' } })).toBe('rouletteBall');
    expect(step({ casinoBar: { holding: { sips: 4 } } })).toBe('pourDrink,sip');
    expect(step({ casinoBar: { holding: { sips: 3 } } })).toBe('sip');
  });
});
describe('credits', () => {
  it('lists every casino car in the manifest', () => {
    const text = CREDITS.flatMap((c) => c.lines).join('\n');
    for (const car of JSON.parse(readFileSync('public/models/luxury/manifest.json', 'utf8'))) expect(text).toContain(car.credit);
  });
});
