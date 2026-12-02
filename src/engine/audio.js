import { inCity } from './world/city.js';
import { createEngineSound, PROFILES, KIND_PROFILE } from './engineSound.js';
import { createAirSound, AIR_PROFILES, KIND_AIR } from './audio/vehicleSound.js';
import { createFootsteps } from './audio/footsteps.js';
import { surfaceAt } from './audio/surface.js';
import { createCasinoSound } from './audio/casinoSound.js';
import { regionWeights, waterLevelAt, heightAt } from './world/terrain.js';
import { AV } from './world/aorvisHall.js';
import { ATS } from './world/atsHall.js';
import { TAX } from './world/taxHall.js';
import { HALL as SHMS_HALL } from './world/shmsHall.js';

/**
 * Sound, all made in the browser (Web Audio: no sound files). Four sliders (master, music, ambience, effects) live in the pause menu.
 *   music    - a slow, quiet pad (Am - F - C - G) with a few soft notes; it and the ambience duck while you drive or fly
 *   ambience - in the city a crowd murmur and traffic (more in crowded places), birdsong in the jungle and the country, water near the sea,
 *              wind, drips in a cave; inside an office the street fades away and a subtle keyboard clatter and now and then a printer take over
 *   effects  - vehicle engines per kind (engineSound.js, audio/vehicleSound.js), footsteps per surface and splashes (audio/footsteps.js)
 * The audio context only starts after the first click or key press (browsers insist).
 */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const DEFAULT_AUDIO = { master: 0.8, music: 0.5, ambience: 0.8, effects: 0.8 };
const HALLS = [AV, ATS, TAX, SHMS_HALL].filter(Boolean);
const midi = (n) => 440 * 2 ** ((n - 69) / 12);

export function createAudio({ store, player, npcs, fleet, rail, world = null, survey = null, ats: atsIn = null, getCave = () => 0 }) {
  let ats = atsIn, ctx = null, master = null, noise = null, dead = false, fs = null, cas = null;
  const voices = new Map();   // 'e:<engine profile>' / 'a:<air voice>' -> voice, built the first time it is needed
  const bus = {}, L = {}, st = { indoor: 0, nextBird: 1, nextVoice: 1, nextKey: 1, nextPrint: 14, nextDrip: 2, nextDig: 0, nextBreath: 3, lastHit: 0, swing: -1, grounded: true, step: 0, stroke: 0, duck: 0, mus: { next: 0, i: 0 }, notice: -1, wasSwim: false };

  function init() {
    if (ctx || dead) return;
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext); if (!AC) return;
    try { ctx = new AC(); } catch { return; }
    master = ctx.createGain(); const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.knee.value = 24; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.3; master.connect(comp); comp.connect(ctx.destination);   // a gentle compressor so loud engines never clip
    for (const n of ['music', 'amb', 'sfx']) { bus[n] = ctx.createGain(); bus[n].connect(master); }
    { const soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 1800; bus.music.disconnect(); bus.music.connect(soft); soft.connect(master); }   // (the music is kept soft and dark)
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0); let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = (b + 0.02 * w) / 1.02; d[i] = b * 3.5 + w * 0.25; }   // brownish noise: soft, never harsh
    noise = buf;
    const layer = (type, freq, q, dest = bus.amb) => {
      const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.loopStart = Math.random(); const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(dest); s.start(); return { f, g };
    };
    L.crowd = layer('bandpass', 650, 0.5); L.traffic = layer('lowpass', 170, 0.7); L.wind = layer('bandpass', 380, 0.35); L.water = layer('lowpass', 900, 0.4); L.hum = layer('lowpass', 120, 0.7); L.cave = layer('lowpass', 260, 2);
    st.mus.next = ctx.currentTime + 0.3;
    fs = createFootsteps(ctx, bus.sfx, noise);
    cas = createCasinoSound(ctx, bus.amb, bus.sfx, noise);
  }
  const attach = () => {};
  const unlock = () => { init(); if (ctx?.state === 'suspended') ctx.resume(); };
  if (typeof window !== 'undefined') for (const e of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(e, unlock, { passive: true });

  // ------------------------------------------------------------ one-shots
  function blip(freq, dur, type = 'sine', vol = 0.1, dest = bus.sfx, slide = 0, t = ctx?.currentTime, atk = 0) {
    if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (atk || Math.min(0.02, dur / 3))); if (atk) g.gain.setValueAtTime(vol, t + dur * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  function tick(vol, dur, type, freq, dest = bus.sfx, t = ctx?.currentTime, q = 0.8) {
    if (!ctx) return; const s = ctx.createBufferSource(); s.buffer = noise; s.playbackRate.value = 1.5; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 1.5, dur + 0.05);
  }
  const bird = () => { const t = ctx.currentTime, base = 2200 + Math.random() * 1800, n = 2 + Math.floor(Math.random() * 4), pan = Math.random(); for (let i = 0; i < n; i++) blip(base * (1 + 0.12 * (i % 2)), 0.07, 'sine', 0.035 + 0.02 * pan, bus.amb, 1.35, t + i * 0.1); };
  const voice = () => { const t = ctx.currentTime, f = 110 + Math.random() * 130; const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * (0.85 + Math.random() * 0.4), t + 0.22); const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = 500 + Math.random() * 700; b.Q.value = 3; const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24); o.connect(b); b.connect(g); g.connect(bus.amb); o.start(t); o.stop(t + 0.3); };
  const printer = () => { const t = ctx.currentTime; for (let i = 0; i < 9; i++) tick(0.05, 0.1, 'bandpass', 1400 + (i % 2) * 300, bus.amb, t + i * 0.28, 2); blip(70, 2.6, 'sawtooth', 0.015, bus.amb, 1.1, t); };

  // ------------------------------------------------------------ music: a slow pad, one chord every 8 s (Am - F - C - G), a soft bass and two quiet notes a bar
  const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], BAR = 8;
  function music(now) {
    const m = st.mus;
    while (m.next < now + 0.5) {
      const ch = CHORDS[m.i % 4], t = m.next;
      for (const n of ch) blip(midi(n), BAR + 1, 'sine', 0.045, bus.music, 0, t, 2.2);
      blip(midi(ch[0] - 12), BAR, 'sine', 0.07, bus.music, 0, t, 1.2);
      for (const at of [2, 5]) if (Math.random() < 0.7) blip(midi(ch[Math.floor(Math.random() * 3)] + 12), 3, 'sine', 0.03, bus.music, 0, t + at + Math.random() * 0.6, 0.08);
      m.next += BAR; m.i++;
    }
  }

  // ------------------------------------------------------------ vehicles: which engine / air voice the player's vehicle uses; every built voice is updated (idle ones fade out)
  function vehicleVoice(key) {
    let v = voices.get(key); if (v) return v;
    const [k, name] = key.split(':');
    v = k === 'e' ? createEngineSound(ctx, bus.sfx, noise, PROFILES[name]) : createAirSound(ctx, bus.sfx, noise, AIR_PROFILES[name]); voices.set(key, v); return v;
  }
  function vehicles(dt) {
    const car = player.car?.mode === 'driven' ? player.car : null, dr = !car && player.drone ? player.drone : null, want = new Map();
    if (car) {
      const k = car.kind, ctl = car.lastCtl ?? {}, thr = Math.abs(ctl.throttle ?? 0), spd = clamp(Math.abs(car.speed ?? 0) / (car.spec?.top || 1), 0, 1);
      if (KIND_PROFILE[k]) want.set('e:' + KIND_PROFILE[k], { on: true, kmh: (car.speed ?? 0) * 3.6, throttle: thr * (ctl.boost ? 1 : 0.85) });
      if (KIND_AIR[k]) want.set('a:' + KIND_AIR[k], { on: true, load: car.spec?.plane ? (car.thr ?? 0) : Math.max(thr, Math.abs(ctl.lift ?? 0) * 0.8, spd * 0.6), speed: spd });
    } else if (dr) want.set('a:drone', { on: true, load: 0, speed: clamp(Math.hypot(dr.vx ?? 0, dr.vz ?? 0) / 8, 0, 1) });
    for (const key of want.keys()) vehicleVoice(key);
    for (const [key, v] of voices) v.update(dt, want.get(key));
    return want.size ? 1 : 0;
  }

  // ------------------------------------------------------------ feet: a step every ~1.7 m of walking, per surface; splashes when wading and swimming
  function feet(dt) {
    const pl = player; if (pl.car || pl.drone || !fs) { st.wasSwim = false; return; }
    const hs = Math.hypot(pl.vx ?? 0, pl.vz ?? 0), wading = pl.water === 'wading', swim = !!pl.swimming, grounded = !!pl.motor?.grounded, sprint = hs > 6;
    const surf = () => surfaceAt(pl.pos.x, pl.pos.z, pl.pos.y, st.indoor > 0.5, wading);
    if (swim) {
      if (!st.wasSwim) fs.splash(0.95);
      if (hs > 0.6 && (st.stroke -= dt) <= 0) { st.stroke = 0.8; fs.splash(0.3 + 0.15 * Math.random()); }
    } else if (grounded || wading) {
      if (!st.grounded && !wading) fs.step(surf(), 1.3);                           // landing
      if (hs > 1.2) { st.step += hs * dt; if (st.step > (wading ? 1.3 : 1.7)) { st.step = 0; fs.step(surf(), sprint ? 1.15 : 0.9); } } else st.step = 0.8;   // (the first step comes soon after setting off)
    }
    st.wasSwim = swim; st.grounded = grounded || wading || swim;
  }

  // ------------------------------------------------------------ the world
  function update(dt) {
    if (!ctx || dead) return;
    const s = store.get(), A = { ...DEFAULT_AUDIO, ...(s.settings?.audio ?? {}) }, now = ctx.currentTime, p = player.pos;
    master.gain.value = damp(master.gain.value, A.master, 6, dt);
    const drive = vehicles(dt);   // 1 while a vehicle sound plays: the music and ambience step back
    st.duck = damp(st.duck, drive, 1.5, dt);
    bus.music.gain.value = damp(bus.music.gain.value, A.music * 0.45 * (1 - 0.7 * st.duck) * (1 - 0.85 * Math.max(cas.levels.floor, cas.levels.club)), 6, dt); bus.amb.gain.value = damp(bus.amb.gain.value, A.ambience * (1 - 0.45 * st.duck), 6, dt); bus.sfx.gain.value = damp(bus.sfx.gain.value, A.effects, 6, dt);
    if (A.master <= 0.001 || A.music > 0.001) music(now); else st.mus.next = now + 0.3;
    feet(dt);
    const casinoIn = cas.update(dt, p, s);
    // where are we
    const indoorNow = HALLS.some((h) => h.inside(p.x, p.z, 0.3)) && !player.car ? 1 : 0; st.indoor = damp(st.indoor, indoorNow, 2.2, dt);
    const out = 1 - 0.9 * st.indoor, cave = getCave(), open = out * (1 - cave * 0.8) * (1 - casinoIn);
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
  const dispose = () => { dead = true; for (const v of voices.values()) v.dispose(); try { ctx?.close(); } catch { /* closed */ } if (typeof window !== 'undefined') for (const e of ['pointerdown', 'keydown', 'touchstart']) window.removeEventListener(e, unlock);  };
  return { setAts: (a) => { ats = a; }, update, get casinoSfx() { return cas?.sfx ?? null; }, unlock, dispose, attach, get ready() { return !!ctx; }, preview: () => { unlock(); if (ctx) { const t = ctx.currentTime; blip(523, 0.9, 'sine', 0.1, bus.music, 0, t, 0.06); blip(659, 1.1, 'sine', 0.08, bus.music, 0, t + 0.25, 0.06); } } };
}
