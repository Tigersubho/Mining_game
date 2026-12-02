// Casino sound, synthesised like the rest of the game (see audio.js): floor ambience, nightclub loop, bar lounge pads, panel one-shots.
// It listens to the store: casino ledger (chips, cards), casino.result / casino.cue (sent by the panels as things happen), bar drink.
import { insideCasino } from '../gameplay/casino/core.js';
import { BAR, DANCE_FLOOR, local, floorY } from '../world/casinoLayout.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
const BEAT = 60 / 124;
const BASS = [33, 33, 36, 31];                                       // one root per bar: A A C G
const PADS = [[57, 60, 64, 67], [50, 57, 60, 65], [55, 59, 62, 65], [48, 55, 59, 64]];   // Am7 Dm7 G7 Cmaj7

/** where the player is in the casino: floor, club and lounge levels, each 0..1 */
export function casinoMix(p) {
  if (!insideCasino(p)) return { floor: 0, club: 0, lounge: 0 };
  const l = local(p.x, p.z), up = p.y > floorY('first') - 1;
  if (up) return { floor: 0.25, club: clamp(1 - (Math.hypot(l.x - DANCE_FLOOR.x, l.z - DANCE_FLOOR.z) - 12) / 50, 0.15, 1), lounge: 0 };
  const c = BAR.counter, z = clamp(l.z, c[0].z0, c[c.length - 1].z1);
  return { floor: 1, club: 0, lounge: clamp(1 - (Math.hypot(l.x - BAR.gate.x, l.z - z) - 8) / 18, 0, 1) };
}

export function createCasinoSound(ctx, ambBus, sfxBus, noise) {
  const gain = (dest, v = 0) => { const g = ctx.createGain(); g.gain.value = v; g.connect(dest); return g; };
  const floor = gain(ambBus), club = gain(ambBus), lounge = gain(ambBus), fx = gain(sfxBus, 1);
  const filter = (type, freq, q) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; };
  const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
  const murmur = filter('bandpass', 480, 0.7), murmurG = gain(floor, 0.09); src.connect(murmur); murmur.connect(murmurG); src.start();

  function tone(freq, dur, type, vol, dest, t, slide = 0, atk = 0.01) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  function hiss(vol, dur, type, freq, dest, t, q = 1, atk = 0.003) {
    const s = ctx.createBufferSource(); s.buffer = noise; s.playbackRate.value = 1.5; const f = filter(type, freq, q), g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 1.5, dur + 0.05);
  }
  const at = (delay) => ctx.currentTime + delay;
  const clicks = (dest, vol, t) => { for (let i = 0; i < 3; i++) { const u = t + i * 0.045 + Math.random() * 0.02; hiss(vol, 0.03, 'bandpass', 3200 + Math.random() * 1500, dest, u, 4); tone(2400 + Math.random() * 900, 0.025, 'triangle', vol * 0.4, dest, u, 0, 0.002); } };
  const sfx = {
    chip: (delay = 0) => clicks(fx, 0.09, at(delay)),
    cardDeal: (delay = 0) => hiss(0.1, 0.11, 'highpass', 1800, fx, at(delay), 0.7, 0.03),
    reelStop: (delay = 0) => { const t = at(delay); tone(190, 0.09, 'square', 0.04, fx, t, 0.5, 0.003); hiss(0.08, 0.04, 'bandpass', 1500, fx, t, 2); },
    rouletteBall: (delay = 0) => { let t = at(delay), gap = 0.05; for (let i = 0; i < 28; i++, t += gap, gap *= 1.07) hiss(0.06, 0.025, 'bandpass', 2800 - i * 40, fx, t, 6); },
    winJingle: (size = 0, delay = 0) => { const n = size >= 500 ? 8 : size >= 100 ? 5 : 3; for (let i = 0; i < n; i++) tone(midi([72, 76, 79, 84][i % 4] + (i > 3 ? 12 : 0)), 0.28, 'triangle', 0.07, fx, at(delay + i * 0.09)); },
    loseThud: (delay = 0) => tone(120, 0.35, 'sine', 0.14, fx, at(delay), 0.4),
    pourDrink: (delay = 0) => { const t = at(delay); hiss(0.07, 1.2, 'bandpass', 900, fx, t, 1.5, 0.2); for (let i = 0; i < 6; i++) tone(350 + i * 90, 0.07, 'sine', 0.025, fx, t + 0.15 + i * 0.16, 1.5); },
    sip: (delay = 0) => { const t = at(delay); hiss(0.05, 0.28, 'bandpass', 1300, fx, t, 3, 0.12); tone(160, 0.12, 'sine', 0.05, fx, t + 0.35, 1.6); },
  };

  const st = { floor: 0, club: 0, lounge: 0, beat: 0, nextBeat: 0, bar: 0, nextPad: 0, nextChime: 0, nextClick: 0 };
  let money = null, sips = null;

  function react(s) {
    const c = s.casino, l = c?.ledger;
    if (l) {
      const m = { chips: c.chips, in: l.cashedIn, out: l.cashedOut, wagered: l.wagered, result: c.result?.id, cue: c.cue?.id };
      if (money) {
        if (m.chips !== money.chips && (m.in !== money.in || m.out !== money.out)) sfx.chip();
        if (m.wagered > money.wagered) { sfx.chip(); if (c.panel === 'blackjack' || c.panel === 'poker') { sfx.cardDeal(0.2); sfx.cardDeal(0.4); } }
        if (m.cue !== money.cue) sfx[c.cue?.name]?.();
        if (m.result !== money.result) { if (c.result?.win) sfx.winJingle(c.result.amount); else if (c.result?.lose) sfx.loseThud(); }
      }
      money = m;
    }
    const now = s.casinoBar?.holding?.sips ?? 0;
    if (sips !== null) { if (now > 0 && sips === 0) { sfx.pourDrink(); sfx.sip(1.5); } else if (now > 0 && now < sips) sfx.sip(); }
    sips = now;
  }

  function beat(t) {
    const b = st.beat % 4, root = midi(BASS[Math.floor(st.beat / 4) % 4]);
    tone(130, 0.22, 'sine', 0.2, club, t, 0.35, 0.004);                                   // kick on every beat
    hiss(0.05, 0.06, 'highpass', 7000, club, t + BEAT / 2);                               // off-beat hat
    tone(root * (b === 3 ? 2 : 1), BEAT * 0.45, 'sawtooth', 0.045, club, t + BEAT / 2);
    if (b === 1 || b === 3) hiss(0.06, 0.12, 'bandpass', 1700, club, t);                  // clap
  }

  /** returns how much the casino has taken over (0..1), so audio.js can fade the outdoors and the pad */
  function update(dt, pos, s) {
    const now = ctx.currentTime, mix = casinoMix(pos);
    for (const [k, node, level] of [['floor', floor, 0.8], ['club', club, 1], ['lounge', lounge, 0.8]]) { st[k] = damp(st[k], mix[k], 2.5, dt); node.gain.value = st[k] * level; }
    react(s);
    if (mix.floor && now > st.nextChime) { st.nextChime = now + 0.8 + Math.random() * 3; const n = 76 + [0, 4, 7, 12][Math.floor(Math.random() * 4)]; for (let i = 0; i < 3; i++) tone(midi(n + i * 4), 0.18, 'sine', 0.018, floor, now + i * 0.11); }
    if (mix.floor && now > st.nextClick) { st.nextClick = now + 0.6 + Math.random() * 2.5; clicks(floor, 0.025, now); }
    if (mix.club) { if (st.nextBeat < now) st.nextBeat = now + 0.05; while (st.nextBeat < now + 0.25) { beat(st.nextBeat); st.nextBeat += BEAT; st.beat++; } }
    if (mix.lounge > 0.01 && now >= st.nextPad) { st.nextPad = now + 4; PADS[st.bar++ % 4].forEach((n, i) => { tone(midi(n), 4.2, 'triangle', 0.022, lounge, now + i * 0.07, 0, 0.03); }); }
    return Math.max(st.floor, st.club);
  }

  return { update, sfx, levels: st };
}
