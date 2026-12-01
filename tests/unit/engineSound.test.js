import { newEngine, startEngine, stopEngine, stepEngine, rpmInGear, fireHz, ENGINE } from '../../src/engine/engineSound.js';
import { describe, it, expect } from 'vitest';
const run = (S, sec, kmh = 0, thr = 0, f) => { for (let t = 0; t < sec; t += 1 / 60) { stepEngine(S, 1 / 60, typeof kmh === 'function' ? kmh(t) : kmh, typeof thr === 'function' ? thr(t) : thr); f?.(S, t); } return S; };
describe('the GMC engine model', () => {
  it('a cold start: the starter cranks slowly, the engine catches, flares, idles high and settles to the normal idle', () => {
    const S = newEngine(); startEngine(S); expect(S.cold).toBe(true); expect(S.phase).toBe('crank');
    let maxCrank = 0; run(S, 1.5, 0, 0, (s) => { if (s.phase === 'crank') maxCrank = Math.max(maxCrank, s.rpm); });
    expect(maxCrank > 120 && maxCrank < 260).toBe(true);                                   // about 200 rpm while cranking
    let flare = 0; run(S, 1.9, 0, 0, (s) => { flare = Math.max(flare, s.rpm); });
    expect(S.phase).toBe('run'); expect(flare > 1500).toBe(true);                          // it catches and flares
    run(S, 2, 0, 0); const early = S.rpm; expect(early > 1000 && early < 1500).toBe(true); // a high cold idle
    run(S, 30, 0, 0); expect(Math.abs(S.rpm - ENGINE.idle) < 60).toBe(true);              // settled
  });
  it('started again within 90 s it is a warm start: a short crank, a low idle at once', () => {
    const S = newEngine(); startEngine(S); run(S, 8, 0, 0); stopEngine(S); run(S, 3, 0, 0); expect(S.phase).toBe('off'); run(S, 20, 0, 0);
    startEngine(S); expect(S.cold).toBe(false); expect(S.crankDur < 1).toBe(true); run(S, 3, 0, 0); expect(S.phase).toBe('run'); expect(S.rpm < 900).toBe(true);
    const T = newEngine(); T.clock = 500; startEngine(T); expect(T.cold).toBe(true);        // (a long time since it last ran: cold again)
  });
  it('accelerating from rest shifts up through the gears, the revs dipping at each shift, never past the redline', () => {
    const S = newEngine(); startEngine(S); run(S, 20, 0, 0);
    let kmh = 0, gears = [1], dips = 0, last = S.rpm, max = 0, shifts = 0;
    run(S, 14, () => kmh, 1, (s) => { kmh = Math.min(36, kmh + 0.07); max = Math.max(max, s.rpm); if (s.gear !== gears.at(-1)) { gears.push(s.gear); } if (s.event === 'up') shifts++; if (s.shiftT > 0.2 && s.rpm < last - 5) dips++; last = s.rpm; });
    expect(gears.slice(0, 4)).toEqual([1, 2, 3, 4].slice(0, Math.min(gears.length, 4)));   // 1 -> 2 -> 3 (-> 4)
    expect(shifts >= 2).toBe(true); expect(dips > 5).toBe(true); expect(max <= ENGINE.redline).toBe(true);
  });
  it('the revs follow the pedal at rest, and the idle is the floor', () => {
    const S = newEngine(); startEngine(S); run(S, 25, 0, 0); const idle = S.rpm; run(S, 1.5, 0, 1); const revved = S.rpm; run(S, 4, 0, 0);
    expect(revved > idle + 1500).toBe(true); expect(Math.abs(S.rpm - idle) < 80).toBe(true);
  });
  it('lifting off at high revs makes the exhaust crackle (a pop event)', () => {
    const S = newEngine(); startEngine(S); run(S, 20, 0, 0); let pops = 0; run(S, 4, 30, 1); run(S, 1, 30, 0, (s) => { if (s.event === 'pop') pops++; }); expect(pops >= 1).toBe(true);
  });
  it('stopping winds the engine down to silence; a V8 fires four times a revolution; the revs are 5000 at the top of a gear', () => {
    const S = newEngine(); startEngine(S); run(S, 10, 0, 0); stopEngine(S); run(S, 2, 0, 0); expect(S.phase).toBe('off'); expect(S.rpm).toBe(0);
    expect(fireHz(900)).toBe(60); expect(Math.round(rpmInGear(ENGINE.gearTop[0], 1))).toBe(5000);
  });
});
