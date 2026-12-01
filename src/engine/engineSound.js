/**
 * The engine of the player's GMC pickup truck: a big V8 petrol engine with an automatic gearbox, made in the browser (Web Audio, no sound files).
 *
 *   - a COLD START: the starter motor whirs and the engine chugs over unevenly, catches with a few stumbling firings, flares, then idles high
 *     (about 1200 rpm) and settles to a lumpy 700 rpm idle as it warms (about 15 s). Started again within a minute and a half it is a warm start:
 *     a short crank and a low idle straight away.
 *   - REVVING: the engine note follows the firing frequency (a four-stroke V8 fires 4 times a revolution), uneven like a cross-plane crank; the intake
 *     roar opens up with the throttle; the exhaust note is bassy at idle and brighter and louder under load.
 *   - ACCELERATION: the gearbox shifts up as the revs climb (the rpm falls at each shift), kicks down under hard throttle, and the exhaust
 *     crackles when you lift off at high revs.
 * `stepEngine` is the pure model (tested); `createEngineSound` plays it.
 */
export const ENGINE = { idle: 700, coldIdle: 1250, redline: 5200, gearTop: [14, 25, 38, 55], warmWithin: 90 };   // gearTop: km/h at about 5000 rpm in each gear (the game's trucks are slow: 32-37 km/h)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export const newEngine = () => ({ phase: 'off', t: 0, rpm: 0, gear: 1, shiftT: 0, coldT: 0, cold: true, crankDur: 1.7, lastStop: -1e9, clock: 0, throttle: 0, load: 0, popped: false, shifted: 0 });

/** switch the engine on: a cold start unless it was running less than 90 s ago */
export function startEngine(S) {
  S.cold = S.clock - S.lastStop > ENGINE.warmWithin; S.phase = 'crank'; S.t = 0; S.rpm = 0; S.gear = 1; S.shiftT = 0; S.coldT = 0; S.crankDur = S.cold ? 1.7 : 0.7; S.popped = false; S.shifted = 0;
}
export function stopEngine(S) { if (S.phase === 'run' || S.phase === 'catch' || S.phase === 'crank') { S.phase = 'stop'; S.t = 0; S.lastStop = S.clock; } }

/** the rpm the wheels ask for in a gear, at a speed (km/h) */
export const rpmInGear = (kmh, gear) => ENGINE.idle + (Math.abs(kmh) / ENGINE.gearTop[gear - 1]) * (5000 - ENGINE.idle);

/**
 * advance the model by dt: `kmh` is the road speed, `throttle` 0..1.
 * Returns S (S.rpm, S.gear, S.load 0..1, S.phase, S.shifted = number of shifts so far; S.event is set to 'up' | 'down' | 'pop' on the step it happens).
 */
export function stepEngine(S, dt, kmh = 0, throttle = 0) {
  S.clock += dt; S.t += dt; S.event = null;
  const prevThr = S.throttle; S.throttle = damp(S.throttle, throttle, 9, dt);
  if (S.phase === 'off') { S.rpm = 0; return S; }
  if (S.phase === 'crank') {
    const ramp = clamp(S.t / 0.3, 0, 1);
    S.rpm = ramp * (S.cold ? 175 + 28 * Math.sin(S.t * 11) + 12 * Math.sin(S.t * 23) : 215 + 14 * Math.sin(S.t * 13));      // the starter turns it over, unevenly against the compression strokes
    S.load = 0.2; if (S.t >= S.crankDur) { S.phase = 'catch'; S.t = 0; }
    return S;
  }
  if (S.phase === 'catch') {                                                                                                   // the first firings: it stumbles, catches, flares and drops
    const d = S.cold ? 1.5 : 0.8, k = S.t / d;
    const flare = S.cold ? 1900 : 1500, idle = S.cold ? ENGINE.coldIdle : ENGINE.idle + 120;
    S.rpm = k < 0.22 ? 230 + k * 1800 + 130 * Math.sin(S.t * 31) * (1 - k * 3) : k < 0.5 ? damp(S.rpm, flare, 11, dt) : damp(S.rpm, idle, 3.2, dt);
    S.load = 0.35; if (S.t >= d) { S.phase = 'run'; S.t = 0; S.coldT = S.cold ? 0 : 99; }
    return S;
  }
  if (S.phase === 'stop') {
    S.rpm = Math.max(0, S.rpm - (S.rpm * 5 + 250) * dt) * (1 + 0.02 * Math.sin(S.t * 40)); S.load = 0; if (S.rpm < 25 || S.t > 1.5) { S.phase = 'off'; S.rpm = 0; }
    return S;
  }
  // running
  S.coldT += dt;
  const warmth = S.cold ? Math.exp(-S.coldT / 9) : 0, idle = ENGINE.idle + (ENGINE.coldIdle - ENGINE.idle) * warmth * 0.9;
  const speed = Math.abs(kmh), thr = S.throttle;
  S.shiftT = Math.max(0, S.shiftT - dt);
  // the gearbox: up as the revs climb (later under more throttle), down when they sag, kick-down under hard throttle
  const driveRpm = rpmInGear(speed, S.gear), upAt = 2400 + thr * 2300, lowAt = 1250;
  if (S.shiftT <= 0.0001 && speed > 1) {
    if (S.gear < 4 && driveRpm > upAt) { S.gear++; S.shiftT = 0.42; S.shifted++; S.event = 'up'; }
    else if (S.gear > 1 && (driveRpm < lowAt || (thr > 0.85 && rpmInGear(speed, S.gear - 1) < 4300 && driveRpm < 3000))) { S.gear--; S.shiftT = 0.3; S.shifted++; S.event = 'down'; }
  }
  if (speed < 2 && S.gear > 1) S.gear = 1;
  const geared = rpmInGear(speed, S.gear);
  const stall = idle + thr * 2600 * (speed < 6 ? 1 - speed / 6 : 0);                    // in neutral / from rest the revs follow the pedal (the torque converter slips)
  let target = Math.max(idle, geared, stall);
  if (S.shiftT > 0) target = Math.min(target, idle + (geared - idle) * 0.35 + 250);      // the torque is cut for a moment: the revs dip, then pick up
  const up = target > S.rpm;
  S.rpm = clamp(damp(S.rpm, target, up ? (S.shiftT > 0 ? 6 : 7) : 3.2, dt), idle * 0.9, ENGINE.redline);
  S.load = clamp(thr * (S.shiftT > 0 ? 0.3 : 1) * (0.55 + 0.45 * Math.min(1, speed / 6)), 0, 1);
  if (prevThr > 0.5 && throttle < 0.12 && S.rpm > 2400) { S.event = 'pop'; }                // lifting off at high revs: the exhaust crackles
  return S;
}

/** the firing frequency of a four-stroke V8 */
export const fireHz = (rpm) => (rpm / 60) * 4;

/** the sound: oscillators at the firing frequency, intake and exhaust noise, a starter, and the pops; `dest` is the effects bus, `noise` a noise buffer */
export function createEngineSound(ctx, dest, noise) {
  const S = newEngine(); let N = null, popQ = 0;
  const g = (v = 0) => { const n = ctx.createGain(); n.gain.value = v; return n; };
  const osc = (type, f) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
  const src = () => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.start(Math.random() * 0.5); return s; };
  const filt = (type, f, q = 0.7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };

  function build() {
    const out = g(0); out.connect(dest);
    const body = g(1), lp = filt('lowpass', 600, 0.9); lp.connect(body); body.connect(out);
    const am = g(0.7), amLfo = osc('sine', 20), amDepth = g(0.3); amLfo.connect(amDepth); amDepth.connect(am.gain); am.connect(lp);    // the uneven, lumpy firing
    const a = osc('sawtooth', 47), ga = g(0.5), b = osc('sawtooth', 47.6), gb = g(0.4), c = osc('triangle', 23), gc = g(0.7), d2 = osc('square', 94), gd = g(0.06);
    a.connect(ga); ga.connect(am); b.connect(gb); gb.connect(am); c.connect(gc); gc.connect(am); d2.connect(gd); gd.connect(am);
    const wob = osc('sine', 6.5), wobAmt = g(14); wob.connect(wobAmt); for (const o of [a, b, c, d2]) wobAmt.connect(o.detune);              // a slow waver at idle (cents)
    const n1 = src(), inBp = filt('bandpass', 900, 0.8), inG = g(0); n1.connect(inBp); inBp.connect(inG); inG.connect(out);                  // the intake
    const n2 = src(), exLp = filt('lowpass', 500, 0.6), exG = g(0); n2.connect(exLp); exLp.connect(exG); exG.connect(out);                  // the exhaust
    const n3 = src(), stBp = filt('bandpass', 1100, 5), stG = g(0), st = osc('sawtooth', 300), stF = filt('bandpass', 700, 3), stOsc = g(0);   // the starter motor
    n3.connect(stBp); stBp.connect(stG); stG.connect(out); st.connect(stF); stF.connect(stOsc); stOsc.connect(out);
    N = { out, body, lp, am, amLfo, amDepth, a, b, c, d2, ga, gb, gc, gd, wob, wobAmt, inBp, inG, exLp, exG, stBp, stG, st, stF, stOsc, nodes: [a, b, c, d2, amLfo, wob, n1, n2, n3, st] };
  }
  function teardown() { if (!N) return; for (const n of N.nodes) { try { n.stop(); } catch { /* stopped */ } } try { N.out.disconnect(); } catch { /* gone */ } N = null; }
  const to = (p, v, k = 0.05) => p.setTargetAtTime(v, ctx.currentTime, k);
  function pop(vol = 0.2) {                                                                                                                  // one crackle from the exhaust
    const t = ctx.currentTime, s = ctx.createBufferSource(), f = filt('lowpass', 500 + Math.random() * 500, 1.1), e = g(0); s.buffer = noise; s.connect(f); f.connect(e); e.connect(N.out);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(vol, t + 0.004); e.gain.exponentialRampToValueAtTime(0.001, t + 0.07 + Math.random() * 0.05); s.start(t, Math.random()); s.stop(t + 0.15);
  }
  function thump(vol = 0.1) { const t = ctx.currentTime, o = ctx.createOscillator(), e = g(0); o.type = 'sine'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.12); o.connect(e); e.connect(N.out); e.gain.setValueAtTime(vol, t); e.gain.exponentialRampToValueAtTime(0.001, t + 0.14); o.start(t); o.stop(t + 0.2); }   // the gearbox clunk

  return {
    state: S,
    /** call every frame: `on` = the truck is being driven; `kmh` the signed road speed; `throttle` 0..1 */
    update(dt, { on = false, kmh = 0, throttle = 0 } = {}) {
      if (on && S.phase === 'off') { startEngine(S); if (!N) build(); } else if (!on && S.phase !== 'off' && S.phase !== 'stop') stopEngine(S);
      stepEngine(S, dt, kmh, throttle);
      if (!N) return;
      if (S.phase === 'off') { teardown(); return; }
      const rpm = Math.max(S.rpm, 1), f = fireHz(rpm), thr = S.throttle, load = S.load, idleness = clamp(1 - (rpm - 600) / 1800, 0, 1);
      const cranking = S.phase === 'crank';
      for (const o of [N.a, N.b]) to(o.frequency, f * (o === N.b ? 1.011 : 1), 0.02);
      to(N.c.frequency, f / 2, 0.02); to(N.d2.frequency, f * 2, 0.02);
      to(N.amLfo.frequency, f / 2, 0.03); to(N.amDepth.gain, 0.12 + 0.3 * idleness + (cranking ? 0.25 : 0), 0.1);                                // the lope: strong at idle, smooth at speed
      to(N.wobAmt.gain, 4 + 18 * idleness + (S.phase === 'catch' ? 20 : 0), 0.2);
      to(N.lp.frequency, 190 + rpm * 0.42 + load * 700 + thr * 300, 0.05);
      to(N.gc.gain, 0.45 + 0.45 * idleness, 0.1); to(N.gd.gain, 0.03 + 0.1 * load, 0.1);
      to(N.body.gain, cranking ? 0.5 : 0.8 + 0.7 * load + rpm / 9000, 0.05);
      to(N.inBp.frequency, 600 + rpm * 0.35, 0.06); to(N.inG.gain, (S.phase === 'run' ? 0.015 + 0.22 * thr * Math.min(1, rpm / 3200) : 0.01), 0.06);
      to(N.exLp.frequency, 380 + rpm * 0.1 + load * 500, 0.1); to(N.exG.gain, 0.05 + 0.2 * load + rpm / 40000, 0.08);
      // the starter: a whirr with the pinion's whine, only while cranking
      const crankRpm = cranking ? S.rpm : 0; to(N.stG.gain, cranking ? 0.07 : 0, 0.04); to(N.stBp.frequency, 900 + crankRpm * 1.7, 0.05);
      to(N.stOsc.gain, cranking ? 0.028 : 0, 0.04); to(N.st.frequency, 150 + crankRpm * 0.9, 0.04); to(N.stF.frequency, 500 + crankRpm * 3, 0.05);
      const master = S.phase === 'stop' ? clamp(S.rpm / 500, 0, 1) : 1;
      to(N.out.gain, 0.5 * master, 0.04);
      if (S.event === 'up' || S.event === 'down') thump(S.event === 'up' ? 0.05 + 0.05 * thr : 0.04);
      if (S.event === 'pop') popQ = 3 + Math.floor(Math.random() * 4);
      if (popQ > 0 && Math.random() < dt * 14) { popQ--; pop(0.12 + Math.random() * 0.16); }
      if (S.phase === 'catch' && S.t < 0.4 && Math.random() < dt * 22) pop(0.1);                                                                  // the first firings
    },
    dispose() { teardown(); },
  };
}
