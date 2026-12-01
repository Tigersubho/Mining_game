import { readFileSync } from 'node:fs';
import { newEngine, startEngine, stopEngine, stepEngine, rpmInGear, fireHz, ENGINE, PROFILES, KIND_PROFILE } from '../../src/engine/engineSound.js';
import { AIR_PROFILES, KIND_AIR } from '../../src/engine/audio/vehicleSound.js';
import { describe, it, expect } from 'vitest';
const run = (S, sec, kmh = 0, thr = 0, f) => { for (let t = 0; t < sec; t += 1 / 60) { stepEngine(S, 1 / 60, typeof kmh === 'function' ? kmh(t) : kmh, typeof thr === 'function' ? thr(t) : thr); f?.(S, t); } return S; };
describe('the GMC engine model', () => {
  it('a cold start: the starter cranks slowly, the engine catches, flares, idles high and settles to the normal idle', () => {
    const S = newEngine(); startEngine(S); expect(S.cold).toBe(true); expect(S.phase).toBe('crank');
    let maxCrank = 0; run(S, 1.5, 0, 0, (s) => { if (s.phase === 'crank') maxCrank = Math.max(maxCrank, s.rpm); });
    expect(maxCrank > 120 && maxCrank < 260).toBe(true);                                   // about 200 rpm while cranking
    let flare = 0; run(S, 1.9, 0, 0, (s) => { flare = Math.max(flare, s.rpm); });
    expect(S.phase).toBe('run'); expect(flare > 1000).toBe(true);                          // it catches and flares
    run(S, 2, 0, 0); const early = S.rpm; expect(early > ENGINE.idle + 100 && early < ENGINE.coldIdle + 200).toBe(true); // a high cold idle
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
    expect(fireHz(900)).toBe(60); expect(Math.round(rpmInGear(ENGINE.gearTop[0], 1))).toBe(ENGINE.peak);
  });
});
describe('the per-vehicle profile table', () => {
  it('every ground kind maps to a real profile, and the GMC is heavier and lower than the bike', () => {
    for (const p of Object.values(KIND_PROFILE)) expect(PROFILES[p]).toBeTruthy();
    for (const k of ['gmc', 'pickup', 'ptruck', 'sitetruck', 'car', 'police', 'taxi', 'jeep', 'tractor', 'bike', 'tuktuk', 'boat']) expect(KIND_PROFILE[k]).toBeTruthy();
    const gmc = PROFILES[KIND_PROFILE.gmc], bike = PROFILES[KIND_PROFILE.bike], tuk = PROFILES[KIND_PROFILE.tuktuk];
    expect(KIND_PROFILE.sitetruck).toBe('diesel'); expect(KIND_PROFILE.ptruck).toBe(KIND_PROFILE.gmc);
    expect(fireHz(gmc.idle, gmc.fpr) < 50).toBe(true);                                        // a deep idle rumble: the firing note is under 50 Hz
    expect(gmc.lp0 + gmc.lp1 * gmc.peak < bike.lp0 + bike.lp1 * bike.peak && tuk.vol < gmc.vol).toBe(true);
  });
  it('every profile runs through the model: starts, shifts up, stays under its redline', () => {
    for (const [name, P] of Object.entries(PROFILES)) {
      const S = newEngine(P); startEngine(S); run(S, 12, 0, 0); expect(S.phase, name).toBe('run');
      let kmh = 0, max = 0, up = 0; run(S, 15, () => kmh, 1, (s) => { kmh = Math.min(P.gearTop.at(-1), kmh + 0.12); max = Math.max(max, s.rpm); if (s.event === 'up') up++; });
      expect(max <= P.redline, name).toBe(true); expect(up >= 1, name).toBe(true);
    }
  });
});
describe('aircraft and drone voices', () => {
  it('every flying kind has a voice profile', () => {
    for (const k of ['heli', 'cargoheli', 'plane2', 'plane6', 'boat']) expect(AIR_PROFILES[KIND_AIR[k]], k).toBeTruthy();
    expect(AIR_PROFILES.drone).toBeTruthy();
  });
});
// Measured numbers: scripts/audioMeasure.mjs renders every voice offline (node-web-audio-api) and writes tests/unit/audioMeasured.json. Re-run it after changing a profile.
describe('measured: the vehicles and footsteps sound clearly different', () => {
  const M = JSON.parse(readFileSync(new URL('./audioMeasured.json', import.meta.url), 'utf8')), idle = (n) => M.engines[n].idle, c = (n) => idle(n).centroid;
  it('the GMC is a deep sub-bass rumble and the tuk-tuk a thin tinny rattle: a wide margin on both measures', () => {
    const gmc = idle(M.kinds.gmc), tuk = idle(M.kinds.tuktuk);
    expect(gmc.low120 > 0.8 && tuk.low120 < 0.05).toBe(true);                       // share of the power below 120 Hz
    expect(tuk.centroid > 6 * gmc.centroid).toBe(true);                             // spectral centroid, Hz
    expect(tuk.f0Strength < 0.3 && gmc.f0Strength > 0.8).toBe(true);                // the putt-putt is irregular, the V8 steady
  });
  it('every engine kind sits at its own place: V8 < diesel / boat / car < bike < tuk-tuk by centroid', () => {
    expect(c('car') > 1.2 * c('v8') && c('bike') > 2.5 * c('car') && c('tuktuk') > 1.25 * c('bike')).toBe(true);
    expect(c('diesel') > 3 * c('v8') && idle('diesel').low120 < 0.6 && idle('boat').low120 < 0.4).toBe(true);
    expect(idle('bike').low120 < 0.05).toBe(true);
  });
  it('helicopter, plane, drone differ from each other and from the road engines', () => {
    const a = M.air, cc = (n) => a[n].cruise.centroid;
    expect(cc('heli') > 5 * cc('plane2') && cc('drone') > 5 * cc('plane2') && a.plane2.cruise.low120 > 0.6 && a.drone.cruise.low120 < 0.01).toBe(true);
    expect(a.cargoheli.cruise.centroid < a.heli.cruise.centroid / 5).toBe(true);
  });
  it('grass is airy with no low end; stone, dirt and wood have a thud', () => {
    const S = M.steps;
    expect(S.grass.low200 < 0.005 && S.grass.centroid > 2500 && S.sand.low200 < 0.005).toBe(true);
    expect(S.stone.low200 > 0.03 && S.dirt.low200 > 0.5 && S.wood.low200 > 0.5).toBe(true);
    expect(S.gravel.centroid > S.stone.centroid && S.water.low200 < 0.05).toBe(true);
  });
});
