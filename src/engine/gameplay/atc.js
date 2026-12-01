/**
 * THE AIR TRAFFIC CONTROL VOICE of the Highlands airbase (Map 2).
 * From time to time (every 20-45 s) the tower says a short radio message built from what is really happening on the airfield (the scripted airliner and jet:
 * their phase of flight; the player's own aircraft; the wind). It is spoken with the browser's speech synthesis (a low, clipped, slightly fast voice) between two
 * short radio squelch clicks, and it is heard ONLY while the player is at the airport (within ~600 m of the airbase centre, in Map 2, tab visible).
 *
 * The message generation, the wind and the scheduling are pure functions (exported, unit-tested in tests/unit/atc.test.js). `createAtc` is the browser part;
 * it needs window.speechSynthesis and does nothing (and never throws) where that does not exist (tests, node, old browsers).
 */
export const ATC = { radius: 600, leave: 660, minGap: 20, maxGap: 45, firstMin: 6, firstMax: 14 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ------------------------------------------------------------------------------------------------------------------------------------ words
const DIGIT = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'niner'];
const NATO = { A: 'alpha', B: 'bravo', C: 'charlie', D: 'delta', K: 'kilo', L: 'lima', E: 'echo', T: 'tango' };
/** '27' -> 'two-seven'; 101 -> 'one-zero-one' (radio style digits; 9 is "niner" only on request) */
export function spell(n, niner = false) { return String(n).split('').map((c) => (/\d/.test(c) ? (niner && c === '9' ? 'niner' : DIGIT[+c]) : (NATO[c.toUpperCase()] ?? c))).join('-'); }
export const knots = (n) => `${spell(Math.round(n))} knot${Math.round(n) === 1 ? '' : 's'}`;
export const hdg = (d) => spell(String(Math.round(d / 10) * 10 % 360 || 360).padStart(3, '0'), true);

/** the wind: from about 270 degrees, 3-9 knots, drifting slowly with the game clock `t` (s) */
export function windAt(t) {
  const dir = 270 + 22 * Math.sin(t / 530 + 1) + 8 * Math.sin(t / 97), kt = 6 + 3 * Math.sin(t / 310) + 1.2 * Math.sin(t / 41);
  return { dir: Math.round(dir / 10) * 10, kt: Math.round(kt), rad: ((dir % 360) * Math.PI) / 180 };
}
export const windText = (w) => `wind ${hdg(w.dir)} at ${knots(w.kt)}`;

// ------------------------------------------------------------------------------------------------------------------------------------ messages
const pick = (rng, a) => a[Math.min(a.length - 1, Math.floor(rng() * a.length))];

/**
 * The messages that make sense right now. `snap` = { time, wind, dep, arr, flights: [{ spoken, kind, standN, ph, segT, segDur, x, z, y }],
 * player: { near, aircraft: 'cargoheli' | 'plane2' | 'plane6' | null (the aircraft the player is flying), airborne, onFoot } }.
 * Returns [{ w (weight), text, key }]; `composeMessage` picks one.
 */
export function candidates(snap) {
  const { wind, flights = [], player = {} } = snap, dep = spell(snap.dep ?? '27'), arr = spell(snap.arr ?? '09', true), W = windText(wind), out = [];
  const add = (w, key, text) => out.push({ w, key, text });
  const landing = flights.find((f) => f.ph === 'final' || (f.ph === 'approach' && f.y < 120));
  for (const f of flights) {
    const c = f.spoken, n = spell(f.standN);
    if (f.ph === 'pushback') add(3, `push-${f.kind}`, `${c}, pushback approved, expect runway ${dep}.`);
    else if (f.ph === 'taxi-out') add(3, `taxi-${f.kind}`, `${c}, taxi to the holding point runway ${dep} via Alpha, hold short.`);
    else if (f.ph === 'hold') {
      if (landing) add(8, `hold-${f.kind}`, `${c}, hold short, landing traffic.`);
      else add(6, `hold-${f.kind}`, `${c}, hold position, report ready.`);
    } else if (f.ph === 'lineup') add(7, `lineup-${f.kind}`, `${c}, line up and wait, runway ${dep}.`);
    else if (f.ph === 'ready') add(9, `clear-${f.kind}`, `${c}, cleared for take-off runway ${dep}, ${W}.`);
    else if (f.ph === 'takeoff' || (f.ph === 'climb' && f.y < 140)) add(5, `contact-${f.kind}`, `${c}, airborne, continue the climb, contact departure, good day.`);
    else if (f.ph === 'cruise') add(2, `radar-${f.kind}`, `${c}, radar contact, continue the circuit, report downwind runway ${arr}.`);
    else if (f.ph === 'approach') add(5, `report-${f.kind}`, `${c}, number one, report final runway ${arr}.`);
    else if (f.ph === 'final') add(9, `land-${f.kind}`, `${c}, runway ${arr}, cleared to land, wind ${hdg(wind.dir)} at ${knots(Math.min(wind.kt, 5))}.`);
    else if (f.ph === 'rollout') add(6, `vacate-${f.kind}`, `${c}, vacate right at Charlie, taxi to the apron.`);
    else if (f.ph === 'taxi-in') add(7, `welcome-${f.kind}`, `${c}, welcome to the Highlands, taxi to stand ${n}, the marshaller will meet you.`);
    else if (f.ph === 'stand') add(1.5, `stand-${f.kind}`, `${c}, ground, the fuel truck is on its way to stand ${n}.`);
  }
  const a = player.aircraft;
  if (a === 'cargoheli') add(player.airborne ? 4 : 9, 'heli', player.airborne ? 'Cargo helicopter, Highlands tower, remain clear of the circuit, report leaving the zone.' : 'Cargo helicopter, you are cleared to lift from stand three, remain below the circuit height.');
  else if (a === 'plane2') add(player.airborne ? 4 : 9, 'p2', player.airborne ? `Twin-seater, Highlands tower, ${W}, you are free to leave the circuit.` : `Twin-seater at stand one, taxi to the holding point runway ${arr}, hold short.`);
  else if (a === 'plane6') add(player.airborne ? 4 : 9, 'p6', player.airborne ? `Six-seater, Highlands tower, ${W}, radar contact.` : `Six-seater at stand two, taxi to the holding point runway ${arr}, hold short.`);
  add(2.2, 'wind', `All stations, Highlands tower, ${W}, runway ${dep} for departures, runway ${arr} for arrivals.`);
  add(1.6, 'greet', player.onFoot ? 'Good day, Highlands tower. Please keep clear of the runway and the apron markings.' : 'Good day, Highlands tower. All vehicles stay off the active runway.');
  add(1.2, 'fod', 'Ground crew, sweep the apron for loose objects before the next movement.');
  add(1.2, 'visibility', 'Highlands airbase, visibility ten kilometres, few clouds at four thousand feet, the runway is dry.');
  add(1, 'wildlife', 'Attention all stations, wildlife reported near the south end of the airfield, be advised.');
  return out;
}

/** one message: { text, key } (weighted choice, never the same key twice in a row) */
export function composeMessage(snap, rng = Math.random, lastKey = null) {
  const list = candidates(snap).filter((c) => c.key !== lastKey), total = list.reduce((s, c) => s + c.w, 0);
  let r = rng() * total; for (const c of list) { r -= c.w; if (r <= 0) return { text: c.text, key: c.key }; }
  return list.length ? { text: list[list.length - 1].text, key: list[list.length - 1].key } : { text: 'Highlands tower, good day.', key: 'fallback' };
}

// ------------------------------------------------------------------------------------------------------------------------------------ scheduling
/** random 20-45 s until the next message (the first one after arriving comes sooner) */
export const nextDelay = (rng = Math.random, first = false) => (first ? ATC.firstMin + rng() * (ATC.firstMax - ATC.firstMin) : ATC.minGap + rng() * (ATC.maxGap - ATC.minGap));
export function createClock(rng = Math.random) { return { rng, wait: nextDelay(rng, true), fresh: true }; }
/** advance the clock; returns true when a message is due. While not `enabled` (the player is away) the clock resets so the first message comes soon after arriving. */
export function tickClock(c, dt, enabled) {
  if (!enabled) { if (!c.fresh) { c.fresh = true; c.wait = nextDelay(c.rng, true); } return false; }
  c.fresh = false; c.wait -= dt;
  if (c.wait <= 0) { c.wait = nextDelay(c.rng); return true; }
  return false;
}
/** is the player at the airport? (hysteresis: 600 m in, 660 m out) */
export const atAirport = (px, pz, cx, cz, was = false) => Math.hypot(px - cx, pz - cz) < (was ? ATC.leave : ATC.radius);

/** the volume of the radio at distance d from the airbase centre (full at the airfield, quieter at the edge of the zone) */
export const radioGain = (d) => clamp(1.15 - d / ATC.leave, 0.3, 1);

// ------------------------------------------------------------------------------------------------------------------------------------ the browser part
const VOICE_PREFS = [/google uk english male/i, /microsoft (david|mark|george|guy|ryan)/i, /\bmale\b/i, /daniel/i, /alex/i, /en[-_]gb/i, /en[-_]us/i, /^en/i];
export function chooseVoice(voices = []) {
  const en = voices.filter((v) => /^en/i.test(v.lang ?? '') || /english/i.test(v.name ?? ''));
  for (const re of VOICE_PREFS) { const v = en.find((q) => re.test(q.name ?? '') || re.test(q.lang ?? '')); if (v) return v; }
  return en[0] ?? null;
}

/**
 * The live ATC. `opts`: { centre: {x, z} (world), active: () => bool (the Map 2 root is visible), game: { player, store }, flights: () => [snapshot flights], time: () => game seconds,
 * rng, env: { synth, Utterance, AudioContext, hidden: () => bool } (defaults from the browser; tests pass fakes) }.
 * update(dt) is called every frame while Map 2 exists; it is cheap (a distance test) unless a message is due.
 */
export function createAtc(opts) {
  const env = opts.env ?? browserEnv(), rng = opts.rng ?? Math.random, clock = createClock(rng), st = { near: false, speaking: false, lastKey: null, ac: null, said: [], timer: 0 };
  const synth = env.synth, game = opts.game ?? {};
  const level = () => { const A = game.store?.get?.().settings?.audio; return A ? clamp((A.master ?? 0.8) * (A.effects ?? 0.8), 0, 1) : 0.6; };
  const where = () => { const p = game.player, c = p?.car ?? p?.drone, q = c && Number.isFinite(c.x) && Number.isFinite(c.z) ? c : p?.pos; return q ? { x: q.x, z: q.z, y: q.y ?? 0, car: p?.car ?? null } : null; };

  function cancel() { st.speaking = false; try { synth?.cancel?.(); } catch { /* none */ } }
  function squelch(vol, dur = 0.12) {                                              // a short radio click: a burst of band-passed noise
    if (!env.AudioContext || vol <= 0.01) return;
    try {
      st.ac ??= new env.AudioContext(); const ac = st.ac; if (ac.state === 'suspended') ac.resume?.();
      const n = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.8; g.gain.value = 0.22 * vol;
      s.connect(f); f.connect(g); g.connect(ac.destination); s.start();
    } catch { /* no audio */ }
  }
  function speak(text, vol) {
    if (!synth || !env.Utterance) return false;
    try {
      const u = new env.Utterance(text); u.rate = 1.12; u.pitch = 0.55; u.volume = clamp(vol, 0, 1); u.lang = 'en-GB';
      const v = chooseVoice(synth.getVoices?.() ?? []); if (v) { u.voice = v; u.lang = v.lang || u.lang; }
      u.onend = u.onerror = () => { if (st.speaking) { st.speaking = false; squelch(vol * 0.8, 0.09); } };
      st.speaking = true; st.since = st.timer; squelch(vol); synth.speak(u); return true;
    } catch { st.speaking = false; return false; }
  }
  const onVis = () => { if (env.hidden?.()) cancel(); };
  if (typeof document !== 'undefined' && !opts.env) document.addEventListener('visibilitychange', onVis);

  return {
    state: st,
    /** one frame; returns the text said this frame (or null) */
    update(dt) {
      st.timer += dt;
      const here = where(), vis = opts.active?.() !== false && here && !env.hidden?.(), c = opts.centre;
      if (st.speaking && st.timer - st.since > 25) cancel();                      // (a stuck utterance never blocks the radio for ever)
      const near = !!vis && atAirport(here.x, here.z, c.x, c.z, st.near); st.near = near;
      if (!near) { if (st.speaking) cancel(); tickClock(clock, dt, false); return null; }
      if (!tickClock(clock, dt, true)) return null;
      if (st.speaking) return null;                                                // (the previous one is still going: skip this slot)
      const vol = level() * radioGain(Math.hypot(here.x - c.x, here.z - c.z)); if (vol <= 0.02) return null;
      const car = here.car, flying = car && ['plane2', 'plane6', 'cargoheli'].includes(car.kind) && car.mode === 'driven';
      const snap = { time: opts.time?.() ?? st.timer, wind: windAt(opts.time?.() ?? st.timer), dep: '27', arr: '09', flights: opts.flights?.() ?? [], player: { near: true, aircraft: flying ? car.kind : null, airborne: !!flying && here.y - (opts.groundY ?? 0) > 6, onFoot: !car } };
      const m = composeMessage(snap, rng, st.lastKey); st.lastKey = m.key; st.said.push(m.text); if (st.said.length > 20) st.said.shift();
      speak(m.text, vol); return m.text;
    },
    cancel,
    dispose() { cancel(); if (typeof document !== 'undefined' && !opts.env) document.removeEventListener('visibilitychange', onVis); },
  };
}

function browserEnv() {
  const w = typeof window !== 'undefined' ? window : null;
  return { synth: w?.speechSynthesis ?? null, Utterance: w?.SpeechSynthesisUtterance ?? null, AudioContext: w?.AudioContext ?? w?.webkitAudioContext ?? null, hidden: () => typeof document !== 'undefined' && document.hidden };
}
