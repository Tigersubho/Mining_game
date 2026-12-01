import { inCity } from './world/city.js';
import { createEngineSound } from './engineSound.js';
import { regionWeights, waterLevelAt, heightAt } from './world/terrain.js';
import { AV } from './world/aorvisHall.js';
import { ATS } from './world/atsHall.js';
import { TAX } from './world/taxHall.js';
import { HALL as SHMS_HALL } from './world/shmsHall.js';

/**
 * Sound, all made in the browser (Web Audio: no sound files). Four sliders (master, music, ambience, effects) live in the pause menu.
 *   music    - a light, jolly little tune on soft plucks, always very quiet
 *   ambience - in the city a crowd murmur and traffic (more in crowded places), birdsong in the jungle and the country, water near the sea,
 *              wind, drips in a cave; inside an office the street fades away and a subtle keyboard clatter and now and then a printer take over
 *   effects  - (switched off for now: they will be added back one at a time)
 * The audio context only starts after the first click or key press (browsers insist).
 */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const DEFAULT_AUDIO = { master: 0.8, music: 0.5, ambience: 0.8, effects: 0.8 };
const HALLS = [AV, ATS, TAX, SHMS_HALL].filter(Boolean);
const midi = (n) => 440 * 2 ** ((n - 69) / 12);

export function createAudio({ store, player, npcs, fleet, rail, world = null, survey = null, ats: atsIn = null, getCave = () => 0 }) {
  let ats = atsIn, ctx = null, master = null, noise = null, dead = false, eng = null;
  const bus = {}, L = {}, st = { indoor: 0, nextBird: 1, nextVoice: 1, nextKey: 1, nextPrint: 14, nextDrip: 2, nextDig: 0, nextBreath: 3, lastHit: 0, swing: -1, grounded: true, step: 0, mus: { next: 0, i: 0 }, notice: -1, wasSwim: false };

  function init() {
    if (ctx || dead) return;
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext); if (!AC) return;
    try { ctx = new AC(); } catch { return; }
    master = ctx.createGain(); master.connect(ctx.destination);
    for (const n of ['music', 'amb', 'sfx']) { bus[n] = ctx.createGain(); bus[n].connect(master); }
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0); let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = (b + 0.02 * w) / 1.02; d[i] = b * 3.5 + w * 0.25; }   // brownish noise: soft, never harsh
    noise = buf;
    const layer = (type, freq, q, dest = bus.amb) => {
      const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.loopStart = Math.random(); const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(dest); s.start(); return { f, g };
    };
    L.crowd = layer('bandpass', 650, 0.5); L.traffic = layer('lowpass', 170, 0.7); L.wind = layer('bandpass', 380, 0.35); L.water = layer('lowpass', 900, 0.4); L.hum = layer('lowpass', 120, 0.7); L.cave = layer('lowpass', 260, 2);
    st.mus.next = ctx.currentTime + 0.3;
    eng = createEngineSound(ctx, bus.sfx, noise);                  // the GMC pickup's engine (the only effect switched on for now)
  }
  const attach = () => {};   // (sound effects are switched off for now: they come back one by one)
  const unlock = () => { init(); if (ctx?.state === 'suspended') ctx.resume(); };
  if (typeof window !== 'undefined') for (const e of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(e, unlock, { passive: true });

  // ------------------------------------------------------------ one-shots
  function blip(freq, dur, type = 'sine', vol = 0.1, dest = bus.sfx, slide = 0, t = ctx?.currentTime) {
    if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  function tick(vol, dur, type, freq, dest = bus.sfx, t = ctx?.currentTime, q = 0.8) {
    if (!ctx) return; const s = ctx.createBufferSource(); s.buffer = noise; s.playbackRate.value = 1.5; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 1.5, dur + 0.05);
  }
  const bird = () => { const t = ctx.currentTime, base = 2200 + Math.random() * 1800, n = 2 + Math.floor(Math.random() * 4), pan = Math.random(); for (let i = 0; i < n; i++) blip(base * (1 + 0.12 * (i % 2)), 0.07, 'sine', 0.035 + 0.02 * pan, bus.amb, 1.35, t + i * 0.1); };
  const voice = () => { const t = ctx.currentTime, f = 110 + Math.random() * 130; const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * (0.85 + Math.random() * 0.4), t + 0.22); const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = 500 + Math.random() * 700; b.Q.value = 3; const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24); o.connect(b); b.connect(g); g.connect(bus.amb); o.start(t); o.stop(t + 0.3); };
  const printer = () => { const t = ctx.currentTime; for (let i = 0; i < 9; i++) tick(0.05, 0.1, 'bandpass', 1400 + (i % 2) * 300, bus.amb, t + i * 0.28, 2); blip(70, 2.6, 'sawtooth', 0.015, bus.amb, 1.1, t); };

  // ------------------------------------------------------------ music: a light, jolly tune (C - Am - F - G, a plucked arpeggio, a soft bass, a tiny shaker)
  const CHORDS = [[60, 64, 67, 72], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67]], BASS = [36, 33, 29, 31], BPM = 108;
  const MEL = [0, 2, 1, 3, 2, 1, 3, 2, 1, 0, 2, 3, 2, 3, 1, 2];
  function music(now) {
    const m = st.mus, eighth = 60 / BPM / 2;
    while (m.next < now + 0.45) {
      const step = m.i % 32, bar = Math.floor(step / 8) % 4, k = step % 8, t = m.next, ch = CHORDS[bar];
      const note = ch[MEL[(m.i) % 16] % 4] + (k === 7 && bar === 3 ? 12 : 0);
      blip(midi(note), 0.28, 'triangle', 0.09, bus.music, 0, t);
      if (k % 2 === 0) blip(midi(ch[(k / 2) % 4] + 12), 0.2, 'sine', 0.035, bus.music, 0, t + eighth * 0.5);
      if (k === 0 || k === 4) blip(midi(BASS[bar]), 0.5, 'sine', 0.12, bus.music, 0, t);
      if (k % 2 === 1) tick(0.018, 0.05, 'highpass', 6000, bus.music, t, 0.5);
      m.next += eighth; m.i++;
    }
  }

  // ------------------------------------------------------------ the world
  function update(dt) {
    if (!ctx || dead) return;
    const s = store.get(), A = { ...DEFAULT_AUDIO, ...(s.settings?.audio ?? {}) }, now = ctx.currentTime, p = player.pos;
    master.gain.value = damp(master.gain.value, A.master, 6, dt);
    bus.music.gain.value = damp(bus.music.gain.value, A.music * 0.55, 6, dt); bus.amb.gain.value = damp(bus.amb.gain.value, A.ambience, 6, dt); bus.sfx.gain.value = damp(bus.sfx.gain.value, A.effects, 6, dt);
    if (A.master <= 0.001 || A.music > 0.001) music(now); else st.mus.next = now + 0.3;
    { const car = player.car, truck = car?.kind === 'ptruck' && car.mode === 'driven'; eng?.update(dt, { on: !!truck, kmh: truck ? (car.speed ?? 0) * 3.6 : 0, throttle: truck ? Math.abs(car.lastCtl?.throttle ?? 0) * (car.lastCtl?.boost ? 1 : 0.85) : 0 }); }   // the GMC's engine: cold start, revs, gears
    // where are we
    const indoorNow = HALLS.some((h) => h.inside(p.x, p.z, 0.3)) && !player.car ? 1 : 0; st.indoor = damp(st.indoor, indoorNow, 2.2, dt);
    const out = 1 - 0.9 * st.indoor, cave = getCave(), open = out * (1 - cave * 0.8);
    const w = regionWeights(p.x, p.z), city = inCity(p.x, p.z, 24) ? 1 : 0, jungle = clamp(w.jungle * 1.2 + (city ? 0 : 0.35), 0, 1);
    let crowd = 0, cars = 0;
    for (const q of npcs.people) { const b = q.brain; if (!b.visible) continue; const d = Math.hypot(b.x - p.x, b.z - p.z); if (d < 32) crowd += 1 - d / 32; }
    for (const v of fleet.vehicles) { if (!v.spec || v.mode === 'driven') continue; const d = Math.hypot(v.x - p.x, v.z - p.z); if (d < 55) cars += (1 - d / 55) * Math.min(1, Math.abs(v.speed ?? 0) / 3 + 0.3); }
    const set = (l, g, dtk = 2) => { l.g.gain.value = damp(l.g.gain.value, g, dtk, dt); };
    set(L.crowd, clamp(crowd / 9, 0, 1) * 0.16 * (0.4 + 0.6 * city) * open);
    set(L.traffic, clamp(cars / 3, 0, 1) * 0.12 * open);
    set(L.wind, (0.035 + 0.04 * (1 - city)) * open);
    // water near
    let wet = 0; for (const [dx, dz] of [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]]) if (waterLevelAt(p.x + dx, p.z + dz) > heightAt(p.x + dx, p.z + dz) + 0.2) wet += 0.2;
    set(L.water, wet * 0.13 * open); L.water.f.frequency.value = 700 + 350 * Math.sin(now * 0.4);
    set(L.hum, st.indoor * 0.05); set(L.cave, cave * 0.07);
    // one-shots on timers
    if (now > st.nextBird) { st.nextBird = now + (jungle > 0.2 ? 1.2 + Math.random() * 3.5 / jungle : 8 + Math.random() * 12); if (open > 0.5 && (jungle > 0.2 || !city)) bird(); }
    if (now > st.nextVoice) { st.nextVoice = now + 0.5 + Math.random() * 3 / Math.max(0.2, clamp(crowd / 6, 0, 1.5)); if (crowd > 0.8 && open > 0.4) voice(); }
    if (now > st.nextKey) { st.nextKey = now + 0.08 + Math.random() * 0.3; if (st.indoor > 0.5) tick(0.035 * st.indoor, 0.03, 'highpass', 2600, bus.amb); }
    if (now > st.nextPrint) { st.nextPrint = now + 16 + Math.random() * 20; if (st.indoor > 0.5) printer(); }
    if (now > st.nextDrip) { st.nextDrip = now + 1.5 + Math.random() * 3; if (cave > 0.3) blip(1300 + Math.random() * 500, 0.12, 'sine', 0.05 * cave, bus.amb, 0.6); }
  }
  const dispose = () => { dead = true; eng?.dispose(); try { ctx?.close(); } catch { /* closed */ } if (typeof window !== 'undefined') for (const e of ['pointerdown', 'keydown', 'touchstart']) window.removeEventListener(e, unlock);  };
  return { setAts: (a) => { ats = a; }, update, unlock, dispose, attach, get ready() { return !!ctx; }, preview: () => { unlock(); if (ctx) { const t = ctx.currentTime; blip(784, 0.35, 'sine', 0.09, bus.music, 0, t); blip(1175, 0.5, 'sine', 0.07, bus.music, 0, t + 0.11); } } };
}
