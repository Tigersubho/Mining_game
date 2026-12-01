import { heightAt, waterLevelAt } from '../world/terrain.js';
import { SENSORS, footprint, lut } from './sensors.js';
import { CELL } from './grid.js';
import { clamp } from '../math.js';

/** live bathymetry views (survey boat / submersible UAV): `paintBathyScan` = the plan view under the platform, `paintEcho` = the echo-sounder screen. d = { x, z, yaw, sensor, mode } */
const depthAt = (x, z) => Math.max(0, waterLevelAt(x, z) - heightAt(x, z));
const scanCache = new WeakMap();

export function paintBathyScan(cv, S, now, d) {
  const g = cv.getContext('2d'), W = cv.width, c = W / 2, R = c - 4, sd = SENSORS[d.sensor], gr = d.sensor === 'mbes' ? 60 : 36, L = lut('bathy');
  let cache = scanCache.get(cv); if (!cache) { cache = { at: -1e9, canvas: document.createElement('canvas') }; scanCache.set(cv, cache); }
  const chan = S.chan(d.sensor, 'depth'), maxD = clamp((chan.stats.hi ?? 10) * 1.2, 8, 40);
  if (now - cache.at > 140) {
    cache.at = now;
    const N = 72, cc = cache.canvas; cc.width = cc.height = N;
    const cg = cc.getContext('2d'), img = cg.createImageData(N, N), D = img.data, dep = new Float32Array((N + 1) * (N + 1));
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) dep[j * (N + 1) + i] = depthAt(d.x + (i / N * 2 - 1) * gr, d.z + (j / N * 2 - 1) * gr);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const o = (j * N + i) * 4, u = (i + 0.5) / N * 2 - 1, v = (j + 0.5) / N * 2 - 1;
      if (u * u + v * v > 1.02) { D[o + 3] = 0; continue; }
      const k = j * (N + 1) + i, z0 = dep[k], x = d.x + u * gr, z = d.z + v * gr;
      const sh = clamp(1 + (dep[k] - dep[k + 1] + dep[k] - dep[k + N + 1]) * 0.12, 0.7, 1.3);   // hillshade of the bed, light from the north-west
      let r, gg, b;
      if (z0 < 0.05) { const hh = clamp(heightAt(x, z) * 0.06, 0, 1); r = 150 + 60 * hh; gg = 135 + 55 * hh; b = 100 + 40 * hh; }   // land: sand to dry grass
      else { const li = Math.round(clamp(z0 / maxD, 0, 1) * 255) * 3; r = L[li] * sh; gg = L[li + 1] * sh; b = L[li + 2] * sh; if (Math.abs((z0 % 2) - 1) < 0.07) { r += 40; gg += 40; b += 40; } }   // a contour every 2 m
      const mapped = !Number.isNaN(chan.cell(Math.floor(x / CELL), Math.floor(z / CELL))), m = mapped ? 1 : 0.5;   // what has been surveyed is lit, the rest is dimmed
      D[o] = clamp(r * m, 0, 255); D[o + 1] = clamp(gg * m, 0, 255); D[o + 2] = clamp(b * m + (mapped ? 0 : 8), 0, 255); D[o + 3] = 255;
    }
    cg.putImageData(img, 0, 0);
  }
  g.clearRect(0, 0, W, W); g.save(); g.beginPath(); g.arc(c, c, R, 0, 7); g.clip();
  g.fillStyle = '#04101a'; g.fillRect(0, 0, W, W); g.imageSmoothingEnabled = true; g.drawImage(cache.canvas, c - R, c - R, 2 * R, 2 * R);
  const px = (x) => c + ((x - d.x) / gr) * R, pz = (z) => c + ((z - d.z) / gr) * R;
  g.strokeStyle = sd.css; g.lineWidth = 2; g.beginPath(); let first = true;   // the track so far
  for (const r of S.recent) { if (Math.abs(r.x - d.x) > gr * 1.2 || Math.abs(r.z - d.z) > gr * 1.2) { first = true; continue; } first ? g.moveTo(px(r.x), pz(r.z)) : g.lineTo(px(r.x), pz(r.z)); first = false; }
  g.stroke();
  const sw = footprint(d.sensor, d.mode) / gr * R, fx = Math.sin(d.yaw), fz = Math.cos(d.yaw), rx = Math.cos(d.yaw), rz = -Math.sin(d.yaw);   // the swath being swept across the bed
  g.fillStyle = `${sd.css}44`; g.strokeStyle = `${sd.css}cc`; g.lineWidth = 1; g.beginPath();
  g.moveTo(c + rx * sw - fx * 4, c + rz * sw - fz * 4); g.lineTo(c + rx * sw + fx * 4, c + rz * sw + fz * 4); g.lineTo(c - rx * sw + fx * 4, c - rz * sw + fz * 4); g.lineTo(c - rx * sw - fx * 4, c - rz * sw - fz * 4); g.closePath(); g.fill(); g.stroke();
  const ping = (now / 900) % 1; g.strokeStyle = `rgba(160,235,255,${0.55 * (1 - ping)})`; g.beginPath(); g.arc(c, c, Math.max(4, sw * ping * 1.1), 0, 7); g.stroke();   // the ping ring
  g.restore();
  g.strokeStyle = 'rgba(160,240,255,0.5)'; for (const f of [0.5, 1]) { g.beginPath(); g.arc(c, c, R * f, 0, 7); g.stroke(); }
  g.save(); g.translate(c, c); g.rotate(Math.PI - d.yaw); g.fillStyle = '#ffd23a'; g.beginPath(); g.moveTo(0, -11); g.lineTo(6, 6); g.lineTo(-6, 6); g.closePath(); g.fill(); g.restore();
  g.fillStyle = '#d6f6ff'; g.font = '600 11px ui-monospace, Menlo, monospace'; g.fillText('N', c - 4, 16); g.fillText(`${sd.short}  R ${gr} m  DEPTH ${depthAt(d.x, d.z).toFixed(1)} m`, 12, W - 10);
  for (let k = 0; k < 40; k++) { const li = Math.round((k / 39) * 255) * 3; g.fillStyle = `rgb(${L[li]},${L[li + 1]},${L[li + 2]})`; g.fillRect(W - 14, 30 + k * 3, 6, 3); }   // depth bar: 0 m at the top
  g.fillStyle = '#d6f6ff'; g.font = '9px ui-monospace, Menlo, monospace'; g.fillText('0', W - 24, 36); g.fillText(`${Math.round(maxD)}`, W - 30, 152);
}

const hash = (a) => { const s = Math.sin(a * 12.9898) * 43758.5453; return s - Math.floor(s); };
/** the echo-sounder screen: a scrolling echogram (water column, the bed return and what lies under it, coloured by backscatter) and, for the MBES, the swath across the track */
export function paintEcho(cv, S, now, d) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, sd = SENSORS[d.sensor], R = S.recent, mb = d.sensor === 'mbes';
  g.fillStyle = '#03080d'; g.fillRect(0, 0, W, H);
  const gh = mb ? Math.round(H * 0.58) : H - 44, pl = 34, pw = W - pl - 8, top = 22;
  g.fillStyle = '#9fdcf0'; g.font = '600 10px ui-monospace, Menlo, monospace'; g.fillText(`${sd.name.toUpperCase()}  ${mb ? '400 kHz' : '200 kHz'}`, 8, 13);
  if (R.length < 3 || R[R.length - 1].s - R[0].s < 1) { g.fillStyle = '#7f98a6'; g.font = '12px sans-serif'; g.fillText('Sail slowly over deep water: the echogram builds here', 12, H / 2); return; }
  const last = R[R.length - 1], s1 = last.s, span = Math.min(100, Math.max(25, s1 - R[0].s)), s0 = s1 - span;
  let mx = 4; for (const r of R) if (r.s >= s0) mx = Math.max(mx, r.v.depth ?? 0);
  const maxD = Math.ceil(mx * 1.35 / 2) * 2 + 2;
  const wc = g.createLinearGradient(0, top, 0, top + gh); wc.addColorStop(0, '#1b6f95'); wc.addColorStop(1, '#06243a'); g.fillStyle = wc; g.fillRect(pl, top, pw, gh);
  const yOf = (dep) => top + (dep / maxD) * gh;
  const depthAtS = (s) => { let k = 1; while (k < R.length - 1 && R[k].s < s) k++; const a = R[k - 1], b = R[k], t = clamp((s - a.s) / Math.max(1e-6, b.s - a.s), 0, 1); return [(a.v.depth ?? 0) + ((b.v.depth ?? 0) - (a.v.depth ?? 0)) * t, (a.v.bs ?? -26) + ((b.v.bs ?? -26) - (a.v.bs ?? -26)) * t]; };
  for (let x = 0; x < pw; x++) {   // one ping per pixel column, newest on the right
    const s = s0 + (x / (pw - 1)) * span, [dep, bs] = depthAtS(s), yb = yOf(dep), loud = clamp((bs + 40) / 22, 0.15, 1);   // hard bed (rock) = strong return, mud = weak
    for (let k = 0; k < 3; k++) { g.fillStyle = `rgba(190,235,255,${0.05 + 0.07 * hash(x * 7.1 + k * 3.3 + Math.floor(now / 400))})`; g.fillRect(pl + x, top + hash(x * 3.7 + k) * Math.max(1, yb - top - 2), 1, 1); }   // scatterers in the water column
    const grad = g.createLinearGradient(0, yb - 2, 0, Math.min(top + gh, yb + 26 * loud + 6));
    grad.addColorStop(0, `rgba(255,${Math.round(220 - 120 * (1 - loud))},60,0.95)`); grad.addColorStop(0.2, `rgba(220,${Math.round(110 * loud + 40)},40,0.8)`); grad.addColorStop(1, 'rgba(40,20,20,0)');   // the bottom strike, then the sub-bottom fading
    g.fillStyle = grad; g.fillRect(pl + x, yb - 1, 1, top + gh - yb + 1);
    g.fillStyle = `rgba(255,245,200,${0.55 + 0.4 * loud})`; g.fillRect(pl + x, yb - 1, 1, 2);
  }
  g.strokeStyle = 'rgba(255,255,255,0.25)'; g.strokeRect(pl, top, pw, gh);
  g.fillStyle = '#b9dff0'; g.font = '10px ui-monospace, Menlo, monospace'; const st = maxD > 30 ? 10 : maxD > 12 ? 5 : 2;
  for (let dd = 0; dd <= maxD; dd += st) { g.fillText(`${dd}m`, 4, yOf(dd) + 3); g.fillRect(pl - 4, yOf(dd), 4, 1); }
  g.fillText(`${Math.round(span)} m of track`, pl + 4, top + gh + 12);
  const [nowD, nowBs] = depthAtS(s1); g.fillStyle = '#ffe9a8'; g.font = '700 15px ui-monospace, Menlo, monospace'; g.fillText(`${nowD.toFixed(1)} m`, W - 76, top + 18);
  if (mb) { g.font = '10px ui-monospace, Menlo, monospace'; g.fillStyle = '#b9dff0'; g.fillText(`BS ${nowBs.toFixed(0)} dB`, W - 76, top + 31); }
  const win = R.filter((r) => r.s >= s1 - 25 && r.v.depth != null), mean = win.reduce((q, r) => q + r.v.depth, 0) / Math.max(1, win.length);
  if (nowBs > -16 || (!mb && nowD < mean - 0.35)) { g.fillStyle = '#ff6a3a'; g.font = '700 11px ui-monospace, Menlo, monospace'; g.fillText(mb && nowBs > -16 ? 'HARD RETURN' : 'BED BLIP', W - 96, top + 44); }   // a hard return (loud backscatter) / a blip on the bed: a body under the water
  if (mb) {   // the swath: the bed across the track under the transducer, with the beam fan
    const sy = top + gh + 20, sh = H - sy - 6, half = footprint('mbes', d.mode), fx = Math.cos(d.yaw), fz = -Math.sin(d.yaw), cx = pl + pw / 2, N = 36, dm = Math.max(6, nowD * 1.8);
    g.fillStyle = '#071826'; g.fillRect(pl, sy, pw, sh); g.strokeStyle = 'rgba(120,220,255,0.35)'; g.lineWidth = 1;
    const pts = []; for (let k = 0; k <= N; k++) { const u = (k / N * 2 - 1) * half; pts.push([cx + (u / half) * (pw / 2 - 4), sy + 2 + clamp(depthAt(d.x + fx * u, d.z + fz * u) / dm, 0, 1) * (sh - 4)]); }
    for (let k = 0; k <= N; k += 2) { g.beginPath(); g.moveTo(cx, sy + 2); g.lineTo(...pts[k]); g.stroke(); }
    g.fillStyle = '#6b5a3c'; g.beginPath(); g.moveTo(pts[0][0], sy + sh); for (const p of pts) g.lineTo(...p); g.lineTo(pts[N][0], sy + sh); g.closePath(); g.fill();
    g.strokeStyle = '#ffe9a8'; g.lineWidth = 2; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke();
    g.fillStyle = '#9fdcf0'; g.font = '10px ui-monospace, Menlo, monospace'; g.fillText(`SWATH ${Math.round(half * 2)} m`, pl + 4, sy + sh - 4);
  } else { g.fillStyle = '#7f98a6'; g.font = '10px ui-monospace, Menlo, monospace'; g.fillText('single beam: only the line under the boat is measured', pl, H - 8); }
}
