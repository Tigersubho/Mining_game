/**
 * Minecraft-like footsteps: a short, distinct sound per surface with a little random pitch each step, plus wading and swimming splashes. All synthesised
 * (no sample files, nothing copied from any game).
 */
export const SURFACES = ['grass', 'stone', 'sand', 'gravel', 'dirt', 'wood', 'water'];

const SPEC = {   // f: [filter type, Hz, Q, seconds, volume, attack seconds, extra highpass Hz (0 = none)] of the noise part; t: [Hz start, Hz end, seconds, volume] of the thud (only stone, dirt, wood have one); n = rapid repeats (gravel crunch)
  grass: { f: ['bandpass', 3200, 0.5, 0.09, 0.2, 0.012, 1500] },                      // a soft, short, airy rustle: no low end at all
  stone: { f: ['highpass', 2200, 0.7, 0.04, 0.6, 0.001, 0], t: [260, 170, 0.05, 0.2] },
  sand: { f: ['bandpass', 3000, 0.4, 0.15, 0.22, 0.02, 1200] },                       // a soft hiss
  gravel: { f: ['highpass', 1800, 0.8, 0.03, 0.4, 0.002, 0], n: 3 },                  // a crunch of small hits
  dirt: { f: ['lowpass', 800, 0.8, 0.09, 0.6, 0.003, 0], t: [95, 55, 0.09, 0.35] },
  wood: { f: ['bandpass', 1000, 1.2, 0.04, 0.3, 0.001, 0], t: [200, 120, 0.09, 0.45] },
};

export function createFootsteps(ctx, dest, noise) {
  const env = (g, t, vol, dur) => { g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); };
  function puff(t, [type, f, q, dur, vol, atk, hp], rate, v) {
    const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; fl.type = type; fl.frequency.value = f * rate; fl.Q.value = q;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * v, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); let last = fl; if (hp) { const h = ctx.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = hp; h.Q.value = 0.7; fl.connect(h); last = h; }
    last.connect(g); g.connect(dest); s.start(t, Math.random() * 1.5, dur + 0.05);
  }
  function thud(t, [a, b, dur, vol], rate, v) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(a * rate, t); o.frequency.exponentialRampToValueAtTime(b * rate, t + dur); env(g, t, vol * v, dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  function step(surface, v = 1) {
    const t = ctx.currentTime, rate = 0.88 + Math.random() * 0.24, sp = SPEC[surface];
    if (surface === 'water') return splash(0.4 * v, t);
    for (let i = 0; i < (sp.n ?? 1); i++) puff(t + i * 0.018, sp.f, rate * (0.95 + Math.random() * 0.1), v);
    if (sp.t) thud(t, sp.t, rate, v);
  }
  /** a splash: wide water noise that sweeps down, with a few bubble blips; `big` 0..1 (a footstep in a puddle .. a dive) */
  function splash(big = 0.5, t = ctx.currentTime) {
    const dur = 0.18 + 0.35 * big, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; f.type = 'bandpass'; f.Q.value = 0.6;
    f.frequency.setValueAtTime(2600 + Math.random() * 600, t); f.frequency.exponentialRampToValueAtTime(700, t + dur); env(g, t, 0.35 + 0.5 * big, dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 1.5, dur + 0.05);
    for (let i = 0; i < 1 + Math.round(big * 3); i++) {   // bubbles
      const o = ctx.createOscillator(), e = ctx.createGain(), tt = t + 0.03 + Math.random() * dur * 0.8, fr = 500 + Math.random() * 700;
      o.frequency.setValueAtTime(fr, tt); o.frequency.exponentialRampToValueAtTime(fr * 1.8, tt + 0.05); env(e, tt, 0.06 + 0.06 * big, 0.06); o.connect(e); e.connect(dest); o.start(tt); o.stop(tt + 0.1);
    }
  }
  return { step, splash };
}
