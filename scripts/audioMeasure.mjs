// Renders every vehicle voice and footstep surface offline and measures them (no ears needed). Writes tests/unit/audioMeasured.json, which engineSound.test.js asserts on.
//   AUDIO_NWA=<path to an installed node-web-audio-api package> node scripts/audioMeasure.mjs
// (node-web-audio-api is NOT a project dependency: install it anywhere outside the repo and point AUDIO_NWA at it.)
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { OfflineAudioContext } = createRequire(import.meta.url)(process.env.AUDIO_NWA);
const src = (f) => import(new URL('../src/engine/' + f, import.meta.url).href);
const { createEngineSound, PROFILES, KIND_PROFILE } = await src('engineSound.js');
const { createAirSound, AIR_PROFILES } = await src('audio/vehicleSound.js');
const { createFootsteps, SURFACES } = await src('audio/footsteps.js');
const SR = 32000, Q = 128;

// ---- analysis
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) for (let k = 0, cr = 1, ci = 0; k < len / 2; k++) {
      const u = i + k, v = i + k + len / 2, tr = re[v] * cr - im[v] * ci, ti = re[v] * ci + im[v] * cr;
      re[v] = re[u] - tr; im[v] = im[u] - ti; re[u] += tr; im[u] += ti; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
    }
  }
}
function spectrum(x, from, to, N = 4096) {                                   // mean power spectrum
  const P = new Float64Array(N / 2); let frames = 0;
  for (let o = from; o + N <= to; o += N / 2) {
    const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = x[o + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    fft(re, im); for (let i = 0; i < N / 2; i++) P[i] += re[i] * re[i] + im[i] * im[i]; frames++;
  }
  return { P, hz: SR / N };
}
function stats(x, from, to, lowHz) {
  const { P, hz } = spectrum(x, from, to); let tot = 0, cs = 0, low = 0;
  for (let i = 1; i < P.length; i++) { tot += P[i]; cs += P[i] * i * hz; if (i * hz < lowHz) low += P[i]; }
  return { centroid: Math.round(cs / (tot || 1)), low: +(low / (tot || 1)).toFixed(4) };
}
function autocorrPeak(sig, minHz, maxHz) {                                    // the lag (as Hz) with the strongest self-similarity
  const n = sig.length; let mean = 0; for (const v of sig) mean += v; mean /= n; let e0 = 0; for (const v of sig) e0 += (v - mean) ** 2;
  let best = 0, bl = 0; for (let lag = Math.floor(SR / maxHz); lag <= Math.floor(SR / minHz); lag++) { let c = 0; for (let i = 0; i + lag < n; i++) c += (sig[i] - mean) * (sig[i + lag] - mean); if (c > best) { best = c; bl = lag; } }
  return { hz: bl ? +(SR / bl).toFixed(1) : 0, strength: +(best / (e0 || 1)).toFixed(2) };
}
function analyse(x, from, to, lowHz) {
  const seg = x.subarray(from, to), s = stats(x, from, to, lowHz);
  const f0 = autocorrPeak(seg.subarray(0, Math.min(seg.length, SR)), 12, 400);              // the pitch of the sound: the firing / blade-pass rate
  const env = new Float32Array(Math.floor(seg.length / 64)); for (let i = 0; i < env.length; i++) { let a = 0; for (let k = 0; k < 64; k++) a += Math.abs(seg[i * 64 + k]); env[i] = a / 64; }
  const r = autocorrEnv(env.subarray(0, Math.min(env.length, 1000)), SR / 64, 6, 60);   // the rhythm: a pulse of the loudness
  return { f0: f0.hz, f0Strength: f0.strength, centroid: s.centroid, low120: s.low, rhythmHz: r };
}
function autocorrEnv(e, rate, minHz, maxHz) {
  const n = e.length; let m = 0; for (const v of e) m += v; m /= n; let best = 0, bl = 0;
  for (let lag = Math.floor(rate / maxHz); lag <= Math.floor(rate / minHz) && lag < n / 2; lag++) { let c = 0; for (let i = 0; i + lag < n; i++) c += (e[i] - m) * (e[i + lag] - m); if (c > best) { best = c; bl = lag; } }
  return bl ? +(rate / bl).toFixed(1) : 0;
}

// ---- rendering
const noiseBuf = (ctx) => { const len = ctx.sampleRate * 2, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0); let a = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; a = (a + 0.02 * w) / 1.02; d[i] = a * 3.5 + w * 0.25; } return b; };
async function driven(make, seconds, ctlAt) {                                  // a voice updated every 1/30 s through suspend / resume
  const ctx = new OfflineAudioContext(1, SR * seconds, SR), v = make(ctx, noiseBuf(ctx)), dt = 1 / 30;
  for (let t = 0; t < seconds - 0.1; t += dt) { const tq = Math.max(Q / SR, Math.round(t * SR / Q) * Q / SR); ctx.suspend(tq).then(() => { v.update(dt, ctlAt(t)); ctx.resume(); }); }
  const buf = await ctx.startRendering(); return buf.getChannelData(0);
}
const out = { engines: {}, air: {}, steps: {} };
for (const [name, P] of Object.entries(PROFILES)) {
  const x = await driven((c, n) => createEngineSound(c, c.destination, n, P), 22, (t) => ({ on: true, kmh: 0, throttle: t > 18 ? 1 : 0 }));
  out.engines[name] = { idle: analyse(x, 15 * SR, 18 * SR, 120), rev: analyse(x, 19.5 * SR, 21.8 * SR, 120) };
}
for (const [name, P] of Object.entries(AIR_PROFILES)) {
  const x = await driven((c, n) => createAirSound(c, c.destination, n, P), 16, () => ({ on: true, load: 0.6, speed: 0.5 }));
  out.air[name] = { cruise: analyse(x, 12 * SR, 15.5 * SR, 120) };
}
for (const surf of SURFACES) {
  let c = 0, l = 0; const runs = 6;
  for (let k = 0; k < runs; k++) { const ctx = new OfflineAudioContext(1, SR, SR), f = createFootsteps(ctx, ctx.destination, noiseBuf(ctx)); f.step(surf, 1); const x = (await ctx.startRendering()).getChannelData(0), s = stats(x, 0, 8192, 200); c += s.centroid; l += s.low; }
  out.steps[surf] = { centroid: Math.round(c / runs), low200: +(l / runs).toFixed(4) };
}
out.kinds = KIND_PROFILE;
writeFileSync(new URL('../tests/unit/audioMeasured.json', import.meta.url), JSON.stringify(out, null, 1));
console.log('profile        mode  f0Hz  str  centroid  <120Hz  rhythmHz');
for (const [n, o] of Object.entries(out.engines)) for (const m of ['idle', 'rev']) console.log(n.padEnd(14), m.padEnd(5), String(o[m].f0).padStart(5), String(o[m].f0Strength).padStart(5), String(o[m].centroid).padStart(8), String(o[m].low120).padStart(8), String(o[m].rhythmHz).padStart(8));
for (const [n, o] of Object.entries(out.air)) console.log(n.padEnd(14), 'cruis', String(o.cruise.f0).padStart(5), String(o.cruise.f0Strength).padStart(5), String(o.cruise.centroid).padStart(8), String(o.cruise.low120).padStart(8), String(o.cruise.rhythmHz).padStart(8));
for (const [n, o] of Object.entries(out.steps)) console.log('step', n.padEnd(9), 'centroid', o.centroid, 'low200', o.low200);
