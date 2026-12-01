import { nearRoad } from '../world/layout.js';
import { inCity } from '../world/city.js';
import { heightAt, waterLevelAt, regionWeights } from '../world/terrain.js';

/**
 * Minecraft-like footsteps: a short, distinct sound per surface with a little random pitch each step, plus wading and swimming splashes. All synthesised
 * (no sample files, nothing copied from any game).
 */
export const SURFACES = ['grass', 'stone', 'sand', 'gravel', 'dirt', 'wood', 'water'];

/** what is under the feet: a rough guess from the world (road, city paving, beach, construction yard, raised structure) */
export function surfaceAt(x, z, y, inside = false, wading = false) {
  if (wading) return 'water';
  const h = heightAt(x, z);
  if (inside) return 'stone';
  if (y > h + 0.6) return 'wood';                                      // on a bridge, deck, pier, stair or roof
  const road = nearRoad(x, z);
  if (road < 0.4 || inCity(x, z)) return 'stone';
  if (road < 3) return 'gravel';                                       // the road shoulder
  if (h < waterLevelAt(x, z) + 1.2) return 'sand';                     // the beach
  return regionWeights(x, z).construction > 0.5 ? 'dirt' : 'grass';
}

const SPEC = {   // [filter type, Hz, Q, seconds, volume] of the noise part, then [Hz start, Hz end, seconds, volume] of the thud (0 = none); `n` = rapid repeats (gravel crunch)
  grass: { f: ['bandpass', 1900, 0.7, 0.1, 0.5], t: [110, 70, 0.07, 0.25] },
  stone: { f: ['highpass', 2200, 0.7, 0.035, 0.35], t: [240, 150, 0.06, 0.4] },
  sand: { f: ['bandpass', 2600, 0.35, 0.16, 0.35], t: [90, 60, 0.07, 0.12] },
  gravel: { f: ['highpass', 1500, 0.8, 0.03, 0.45], n: 3, t: [140, 100, 0.05, 0.12] },
  dirt: { f: ['lowpass', 800, 0.8, 0.09, 0.6], t: [95, 55, 0.09, 0.35] },
  wood: { f: ['bandpass', 1000, 1.2, 0.04, 0.3], t: [200, 120, 0.09, 0.45] },
};

export function createFootsteps(ctx, dest, noise) {
  const env = (g, t, vol, dur) => { g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); };
  function puff(t, [type, f, q, dur, vol], rate, v, nodeDest = dest) {
    const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; fl.type = type; fl.frequency.value = f * rate; fl.Q.value = q;
    env(g, t, vol * v, dur); s.connect(fl); fl.connect(g); g.connect(nodeDest); s.start(t, Math.random() * 1.5, dur + 0.05);
  }
  function thud(t, [a, b, dur, vol], rate, v) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(a * rate, t); o.frequency.exponentialRampToValueAtTime(b * rate, t + dur); env(g, t, vol * v, dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  function step(surface, v = 1) {
    const t = ctx.currentTime, rate = 0.88 + Math.random() * 0.24, sp = SPEC[surface];
    if (surface === 'water') return splash(0.4 * v, t);
    for (let i = 0; i < (sp.n ?? 1); i++) puff(t + i * 0.018, sp.f, rate * (0.95 + Math.random() * 0.1), v);
    thud(t, sp.t, rate, v);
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
