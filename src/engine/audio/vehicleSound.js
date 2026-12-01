/**
 * Non-road vehicle sounds, all synthesised in the browser (Web Audio, no files):
 *   heli / cargoheli  a looped blade-slap pulse whose playback rate IS the blade-pass rate (so the chop speeds up with the rotor), a turbine whine, a rumble
 *   plane2 / plane6   a flat 4 / 6-cylinder engine at its firing rate, the propeller's blade-pass drone, and the airflow; revs follow the power lever
 *   drone             four detuned motors buzzing, pitch up with speed
 *   hull              the water against a boat: slosh and wake hiss (added to the boat's outboard)
 * Every voice is `update(dt, { on, load, speed })` (load 0..1 = power lever / stick, speed 0..1 = of top speed) and builds its nodes only while it is needed.
 */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export const AIR_PROFILES = {
  heli: { kind: 'rotor', hz: [15, 24], pitch: 62, whine: 1700, rumble: 0.5, vol: 0.55, up: 0.35 },            // a 4-blade rotor: chop 15-24 Hz, spooling up in about 8 s
  cargoheli: { kind: 'rotor', hz: [11, 17], pitch: 48, whine: 1100, rumble: 0.9, vol: 0.7, up: 0.25 },         // bigger, slower rotor, deeper thump, more rumble
  plane2: { kind: 'prop', cyl: 4, rpm: [800, 2500], lp: 900, vol: 0.45, up: 0.9 },
  plane6: { kind: 'prop', cyl: 6, rpm: [750, 2400], lp: 650, vol: 0.5, up: 0.7 },
  drone: { kind: 'multirotor', vol: 0.12, up: 3 },
  hull: { kind: 'hull', vol: 0.5, up: 2 },
};
/** which voice a vehicle kind (or the survey drone) uses */
export const KIND_AIR = { heli: 'heli', cargoheli: 'cargoheli', plane2: 'plane2', plane6: 'plane6', drone: 'drone', boat: 'hull' };

/** one loop of two blade passes (the second a little weaker: no two blades hit the air alike): a low thump plus a short crack */
export function rotorLoop(ctx, baseHz, pitch) {
  const sr = ctx.sampleRate, n = Math.round((2 * sr) / baseHz), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  let seed = 12345, lp = 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
  for (let k = 0; k < 2; k++) {
    const t0 = Math.round((k * n) / 2), a = k ? 0.7 : 1;
    for (let i = 0; i < (n / 2) * 0.85; i++) {
      const t = i / sr; lp += 0.35 * (rnd() - lp);
      d[(t0 + i) % n] += a * (Math.sin(2 * Math.PI * pitch * (1 - 0.3 * Math.min(1, t * 12)) * t) * Math.exp(-t * 55) + 0.8 * lp * Math.exp(-t * 130));
    }
  }
  return buf;
}

export function createAirSound(ctx, dest, noise, P) {
  let N = null, s = 0, hz = 0;
  const g = (v = 0) => { const n = ctx.createGain(); n.gain.value = v; return n; };
  const osc = (type, f) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
  const src = (buf = noise) => { const x = ctx.createBufferSource(); x.buffer = buf; x.loop = true; x.start(0, Math.random() * 0.5); return x; };
  const filt = (type, f, q = 0.7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  const to = (p, v, k = 0.06) => p.setTargetAtTime(v, ctx.currentTime, k);
  const chain = (...a) => { for (let i = 0; i < a.length - 1; i++) a[i].connect(a[i + 1]); };

  function build() {
    const out = g(0); out.connect(dest); const nodes = [], keep = (n) => { nodes.push(n); return n; };
    if (P.kind === 'rotor') {
      const loop = keep(src(rotorLoop(ctx, 20, P.pitch))), lp = filt('lowpass', 900), pulse = g(0); chain(loop, lp, pulse, out);
      const w1 = keep(osc('sine', 1700)), w2 = keep(osc('triangle', 3400)), w2g = g(0.3), wg = g(0); w1.connect(wg); chain(w2, w2g, wg); wg.connect(out);
      const hiss = keep(src()), hp = filt('bandpass', 3200, 0.6), hg = g(0); chain(hiss, hp, hg, out);
      const rum = keep(src()), rl = filt('lowpass', 140), rg = g(0); chain(rum, rl, rg, out);
      N = { out, nodes, loop, pulse, w1, w2, wg, hg, rg };
    } else if (P.kind === 'prop') {
      const a = keep(osc('sawtooth', 80)), b = keep(osc('sawtooth', 80.4)), lp = filt('lowpass', P.lp, 0.8), eg = g(0); a.connect(lp); b.connect(lp); chain(lp, eg, out);
      const bl = keep(osc('square', 40)), bd = g(0); chain(bl, bd, eg.gain);                                              // the cylinders firing unevenly: the engine note beats
      const pr = keep(osc('sawtooth', 45)), pl = filt('lowpass', 260), pg = g(0), pa = keep(osc('sine', 45)), pad = g(0); chain(pr, pl, pg, out); chain(pa, pad, pg.gain);   // the propeller's chop
      const air = keep(src()), ab = filt('bandpass', 600, 0.5), ag = g(0); chain(air, ab, ag, out);
      N = { out, nodes, a, b, lp, eg, bl, bd, pr, pl, pg, pa, pad, ab, ag };
    } else if (P.kind === 'multirotor') {
      const ms = [1, 1.018, 0.982, 1.5].map((r, i) => ({ o: keep(osc(i === 3 ? 'triangle' : 'sawtooth', 300)), r }));
      const bp = filt('bandpass', 900, 0.9), lp = filt('lowpass', 2600), mg = g(0.25); ms.forEach(({ o }) => o.connect(bp)); chain(bp, lp, mg, out);
      const nz = keep(src()), hp = filt('highpass', 3500), ng = g(0); chain(nz, hp, ng, out);
      const wob = keep(osc('sine', 7)), wa = g(8); wob.connect(wa); ms.forEach(({ o }) => wa.connect(o.detune));
      N = { out, nodes, ms, bp, ng };
    } else {   // hull: water along a boat
      const a = keep(src()), al = filt('lowpass', 450, 0.6), ag = g(0), lfo = keep(osc('sine', 0.6)), ld = g(0); chain(a, al, ag, out); chain(lfo, ld, ag.gain);   // slosh swelling and ebbing
      const b = keep(src()), bb = filt('bandpass', 1500, 0.4), bg = g(0); chain(b, bb, bg, out);
      const c = keep(src()), cl = filt('highpass', 3200), cg = g(0); chain(c, cl, cg, out);
      N = { out, nodes, ag, ld, bg, cg, lfo };
    }
  }
  function teardown() { if (!N) return; for (const n of N.nodes) { try { n.stop(); } catch { /* stopped */ } } try { N.out.disconnect(); } catch { /* gone */ } N = null; hz = 0; }

  function tune(load, speed) {
    to(N.out.gain, P.vol * clamp(s * 1.2, 0, 1), 0.1);
    if (P.kind === 'rotor') {
      hz = P.hz[0] * s * (1 + (P.hz[1] / P.hz[0] - 1) * load);                    // blade passes a second: the rotor winds up with the lever
      N.loop.playbackRate.setTargetAtTime(Math.max(0.05, hz / 20), ctx.currentTime, 0.1);
      to(N.pulse.gain, (0.4 + 0.5 * load + 0.2 * speed) * s * s, 0.1); to(N.wg.gain, 0.006 + 0.014 * s * s * (0.5 + load), 0.2);
      to(N.w1.frequency, P.whine * (0.35 + 0.65 * s) * (1 + 0.12 * load), 0.15); to(N.w2.frequency, P.whine * 2.02 * (0.35 + 0.65 * s), 0.15);
      to(N.hg.gain, 0.02 * s * (0.5 + load), 0.2); to(N.rg.gain, P.rumble * 0.2 * s * (0.6 + 0.4 * load), 0.2);
    } else if (P.kind === 'prop') {
      const rpm = (P.rpm[0] + load * (P.rpm[1] - P.rpm[0])) * clamp(s * 1.3, 0.15, 1), f = (rpm / 60) * (P.cyl / 2), rev = rpm / 60;
      to(N.a.frequency, f, 0.05); to(N.b.frequency, f * 1.004, 0.05); to(N.bl.frequency, f / 2, 0.05); to(N.bd.gain, 0.3, 0.2);
      to(N.lp.frequency, P.lp + rpm * 0.1 + load * 250, 0.1); to(N.eg.gain, 0.35 + 0.35 * load, 0.1);
      to(N.pr.frequency, rev * 2, 0.05); to(N.pa.frequency, rev * 2, 0.05); to(N.pad.gain, 0.5, 0.2); to(N.pl.frequency, 200 + rpm * 0.1, 0.1); to(N.pg.gain, 0.5 + 0.4 * load, 0.1);
      to(N.ab.frequency, 450 + speed * 900, 0.2); to(N.ag.gain, (0.01 + 0.05 * speed + 0.03 * load) * s, 0.2);
    } else if (P.kind === 'multirotor') {
      const f = 190 + 150 * speed + 40 * load;
      N.ms.forEach(({ o, r }) => to(o.frequency, f * r, 0.12)); to(N.bp.frequency, 700 + f * 2, 0.15); to(N.ng.gain, 0.01 + 0.03 * speed, 0.2);
    } else {
      to(N.ag.gain, (0.05 + 0.5 * speed) * 0.5, 0.2); to(N.ld.gain, (0.05 + 0.35 * speed) * 0.5, 0.2); N.lfo.frequency.setTargetAtTime(0.5 + speed, ctx.currentTime, 0.3);
      to(N.bg.gain, 0.01 + 0.12 * speed, 0.2); to(N.cg.gain, 0.12 * speed * speed, 0.2);
    }
  }
  return {
    /** `on`: being driven; `load` 0..1 the power lever / stick; `speed` 0..1 of top speed */
    update(dt, { on = false, load = 0, speed = 0 } = {}) {
      s = damp(s, on ? 1 : 0, on ? P.up : 1.6, dt);
      if (on && !N) build();
      if (!N) return;
      if (!on && s < 0.01) { teardown(); return; }
      tune(clamp(load, 0, 1), clamp(speed, 0, 1));
    },
    get hz() { return hz; },
    dispose() { teardown(); },
  };
}
