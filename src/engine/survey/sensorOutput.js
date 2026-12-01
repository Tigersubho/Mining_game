import { SENSORS, lut } from './sensors.js';
import { CELL } from './grid.js';
import { paintMap, paintProfile, niceStep, lerpPos } from './render.js';

/**
 * The Z-map "LAST SENSOR" tab: the product each instrument really delivers (radargram, TMI map, gamma spectrum + ternary map, conductivity map, pseudosection,
 * shot gather, Bouguer map, LiDAR point cloud / DEM / DSM / DTM / contours). Maps and sections reuse render.js; only what differs from real life is drawn here.
 */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** what the tab shows per instrument: main = square canvas, sub = wide canvas */
export const LAYOUT = {
  gpr: { main: null, sub: 'bscan' }, mag: { main: 'map', sub: 'profile' }, gamma: { main: 'map', sub: 'spectrum' }, emi: { main: 'map', sub: 'profile' },
  res: { main: null, sub: 'profile' }, ip: { main: null, sub: 'profile' }, seis: { main: null, sub: 'gather' }, grav: { main: 'map', sub: 'profile' }, lidar: { main: 'lidar', sub: null }, sbes: { main: 'map', sub: null }, mbes: { main: 'map', sub: null },
};
export const LIDAR_VIEWS = [['cloud', 'POINT CLOUD'], ['dem', 'DEM'], ['dsm', 'DSM'], ['dtm', 'DTM'], ['contour', 'CONTOURS']];

// ------------------------------------------------------------------------------------------------ pure helpers (unit-tested)
/** contour levels covering [lo, hi]: 0.5 m (bold index line every 2.5 m); a very tall relief steps to 1 m / 5 m so the map stays legible */
export function contourPlan(lo, hi) {
  const interval = hi - lo > 60 ? 1 : 0.5, every = interval * 5, levels = [];
  for (let k = Math.ceil(lo / interval); k * interval <= hi; k++) { const v = k * interval; levels.push({ v, index: Math.abs(v / every - Math.round(v / every)) < 1e-6 }); }
  return { interval, every, levels };
}
/** gamma-ray spectral lines (MeV): K-40, Bi-214 (the uranium series) and Tl-208 (thorium) */
export const PEAKS = { K: 1.46, U: 1.76, Th: 2.61 };
/** a counts-vs-energy spectrum over 0..3 MeV (n channels): falling Compton continuum + Gaussian full-energy peaks scaled by the K (%), U (ppm) and Th (ppm) readings */
export function spectrum(K, U, Th, n = 192, noise = null) {
  const out = new Float32Array(n), amp = { K: K * 38, U: U * 11, Th: Th * 4.2 };
  for (let i = 0; i < n; i++) {
    const e = ((i + 0.5) / n) * 3;
    let c = 260 * Math.exp(-e * 1.25) + (K * 26 + U * 8 + Th * 3.2) * Math.exp(-e * 0.9);
    for (const k of ['K', 'U', 'Th']) c += amp[k] * Math.exp(-0.5 * ((e - PEAKS[k]) / (0.045 + 0.012 * PEAKS[k])) ** 2);
    out[i] = Math.max(0, c + (noise ? (noise() - 0.5) * 2 * Math.sqrt(c) : 0));
  }
  return out;
}
/** refraction first-break time (s) at offset x over soil (v1, thickness h) on bedrock (v2): the direct wave, or the head wave once it arrives first */
export const firstBreak = (x, v1, v2, h) => Math.min(x / v1, x / v2 + (2 * h * Math.sqrt(v2 * v2 - v1 * v1)) / (v1 * v2));

// ------------------------------------------------------------------------------------------------ canvas cache: redraw at most ~4x/s unless the key changes
const cache = new WeakMap();
function cached(cv, S, key, draw) {
  let c = cache.get(cv); if (!c) { c = { key: '', ver: -1, at: 0, canvas: document.createElement('canvas') }; cache.set(cv, c); }
  const now = performance.now();
  if (c.key !== key || (c.ver !== S.version && now - c.at > 250) || c.canvas.width !== cv.width) { c.key = key; c.ver = S.version; c.at = now; c.canvas.width = cv.width; c.canvas.height = cv.height; draw(c.canvas.getContext('2d'), cv.width, cv.height); }
  const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height); g.drawImage(c.canvas, 0, 0);
}
const note = (cv, text) => { const g = cv.getContext('2d'); g.fillStyle = '#0b0f13'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#9aa3ab'; g.font = '13px sans-serif'; g.textAlign = 'center'; g.fillText(text, cv.width / 2, cv.height / 2); g.textAlign = 'left'; };
const MONO = '10px ui-monospace, Menlo, monospace';

// ------------------------------------------------------------------------------------------------ GPR B-scan (variable density + wiggle, two-way time)
function paintBscan(cv, S) {
  const R = S.recent, span = R.length > 2 ? R[R.length - 1].s - R[0].s : 0;
  if (S.sensor !== 'gpr' || span < 4) return note(cv, S.sensor !== 'gpr' ? 'Fit the GPR to see a live radargram' : 'Walk a line (a few metres) to build the radargram');
  cached(cv, S, 'bscan', (g, W, H) => {
    S.geo.layer = S.layer;
    const padL = 46, padR = 46, padT = 22, padB = 24, pw = W - padL - padR, ph = H - padT - padB, nc = Math.min(300, Math.round(pw / 2)), nr = 200, maxD = 5, s0 = R[0].s;
    const [cx, cz] = lerpPos(R, s0 + span / 2), scat = S.geo.scatterers(cx, cz, span / 2 + 6), tr = new Float32Array(nr), img = g.createImageData(nc, nr), traces = [];
    const gain = (j) => 1 + 6 * Math.pow(j / nr, 1.3);
    for (let i = 0; i < nc; i++) {
      const [x, z] = lerpPos(R, s0 + (i / (nc - 1)) * span); S.geo.gprTrace(x, z, nr, maxD, tr, scat); traces.push(Float32Array.from(tr));
      for (let j = 0; j < nr; j++) { const v = clamp(128 + tr[j] * gain(j) * 90 + (Math.random() - 0.5) * 12, 0, 255), o = (j * nc + i) * 4; img.data[o] = v; img.data[o + 1] = v; img.data[o + 2] = v * 0.97; img.data[o + 3] = 255; }
    }
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    const t = document.createElement('canvas'); t.width = nc; t.height = nr; t.getContext('2d').putImageData(img, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(t, padL, padT, pw, ph);
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 0.8;   // wiggle overlay on every 6th trace
    for (let i = 0; i < nc; i += 6) { const x0 = padL + (i / (nc - 1)) * pw; g.beginPath(); for (let j = 0; j < nr; j++) { const x = x0 + clamp(traces[i][j] * gain(j), -1, 1) * 9, y = padT + (j / nr) * ph; j ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
    g.fillStyle = '#c8cdd2'; g.font = MONO; g.fillText('GPR B-SCAN  (two-way time, 0.1 m/ns)', padL, 14); g.strokeStyle = 'rgba(255,255,255,0.3)'; g.strokeRect(padL, padT, pw, ph);
    for (let d = 0; d <= maxD; d++) { const y = padT + (d / maxD) * ph; g.fillText(`${d}m`, 8, y + 3); g.fillText(`${d * 20}ns`, W - padR + 6, y + 3); }
    const st = niceStep(span, 6); for (let s = 0; s <= span; s += st) g.fillText(`${Math.round(s)}m`, padL + (s / span) * pw - 8, H - 8);
    g.fillText('ground wave', padL + 4, padT + 12);
  });
}

// ------------------------------------------------------------------------------------------------ gamma spectrum
function paintSpectrum(cv, S) {
  const v = S.sensor === 'gamma' ? S.last?.values : null, bg = (c, d) => (S.chan('gamma', c).stats.n ? S.chan('gamma', c).stats.bg : d);
  const K = v?.K ?? bg('K', 1), U = v?.U ?? bg('U', 1), Th = v?.Th ?? bg('Th', 5), key = `spec${K.toFixed(2)}${U.toFixed(1)}${Th.toFixed(1)}`;
  cached(cv, S, key, (g, W, H) => {
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const sp = spectrum(K, U, Th, 192, rnd), padL = 50, padR = 14, padT = 24, padB = 30, pw = W - padL - padR, ph = H - padT - padB, mx = Math.max(...sp) * 1.1;
    g.fillStyle = '#0b0f13'; g.fillRect(0, 0, W, H); g.font = MONO; g.fillStyle = '#c8cdd2'; g.fillText(`GAMMA SPECTRUM (K ${K.toFixed(2)} %  eU ${U.toFixed(1)} ppm  eTh ${Th.toFixed(1)} ppm)`, padL, 14);
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.strokeRect(padL, padT, pw, ph);
    g.strokeStyle = '#7dd3a8'; g.lineWidth = 1.3; g.beginPath(); sp.forEach((c, i) => { const x = padL + ((i + 0.5) / sp.length) * pw, y = padT + ph - (c / mx) * ph; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
    const names = { K: ['K-40', '#ff5a4a'], U: ['Bi-214 (U)', '#5aa0ff'], Th: ['Tl-208 (Th)', '#6aff6a'] };
    for (const k of ['K', 'U', 'Th']) { const x = padL + (PEAKS[k] / 3) * pw; g.strokeStyle = names[k][1]; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x, padT); g.lineTo(x, padT + ph); g.stroke(); g.setLineDash([]); g.fillStyle = names[k][1]; g.fillText(`${names[k][0]} ${PEAKS[k]} MeV`, x - 28, padT + 12 + (k === 'U' ? 12 : 0)); }
    g.fillStyle = '#c8cdd2'; for (let e = 0; e <= 3; e += 0.5) g.fillText(`${e.toFixed(1)}`, padL + (e / 3) * pw - 8, H - 12); g.fillText('energy (MeV)', W / 2 - 30, H - 1); g.fillText('counts', 6, padT + 10);
  });
}

// ------------------------------------------------------------------------------------------------ seismic refraction shot gather
function paintGather(cv, S) {
  const p = S.pose(), x = S.last?.x ?? p.x, z = S.last?.z ?? p.z, key = `gather${Math.round(x / 6)},${Math.round(z / 6)}`;
  cached(cv, S, key, (g, W, H) => {
    const geo = S.geo, v1 = clamp(geo.property('seis', x, z, 0.4), 250, 1500), v2 = clamp(geo.measure('seis', x, z, 1), 1600, 5500), h = geo.column(x, z).soil + 1.5;
    const N = 24, off0 = 2, dx = 2, tmax = 0.14, padL = 46, padR = 14, padT = 24, padB = 30, pw = W - padL - padR, ph = H - padT - padB, xOf = (o) => padL + ((o - off0 + dx) / (N * dx)) * pw, yOf = (t) => padT + (t / tmax) * ph;
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.font = MONO; g.fillStyle = '#222'; g.fillText(`SEISMIC SHOT GATHER  (source at 0 m; soil ${Math.round(v1)} m/s over ${h.toFixed(1)} m, bedrock ${Math.round(v2)} m/s)`, padL, 14);
    g.strokeStyle = '#999'; g.strokeRect(padL, padT, pw, ph);
    const wl = (t, f) => { const a = (Math.PI * f * t) ** 2; return (1 - 2 * a) * Math.exp(-a); };   // Ricker wavelet
    g.strokeStyle = '#111'; g.lineWidth = 0.9;
    for (let k = 0; k < N; k++) {
      const off = off0 + k * dx, tb = firstBreak(off, v1, v2, h), A = 1 / Math.sqrt(1 + off / 8), x0 = xOf(off);
      g.beginPath();
      for (let j = 0; j <= 160; j++) { const t = (j / 160) * tmax, s = A * wl(t - tb, 90) + 0.56 * Math.min(1, off / 20) * wl(t - off / (v1 * 0.55), 28) + 0.03 * Math.sin(j * 12.9898 + k * 78.233), xx = x0 + clamp(s, -1.6, 1.6) * (pw / N) * 0.7; j ? g.lineTo(xx, yOf(t)) : g.moveTo(xx, yOf(t)); }
      g.stroke();
    }
    g.strokeStyle = '#d02020'; g.lineWidth = 1.4; g.beginPath(); for (let k = 0; k <= 40; k++) { const o = off0 + (k / 40) * (N - 1) * dx, t = firstBreak(o, v1, v2, h); k ? g.lineTo(xOf(o), yOf(t)) : g.moveTo(xOf(o), yOf(t)); } g.stroke();
    g.fillStyle = '#d02020'; g.fillText('first breaks', padL + 6, padT + 14);
    g.fillStyle = '#222'; for (let t = 0; t <= tmax + 1e-9; t += 0.02) g.fillText(`${Math.round(t * 1000)} ms`, 4, yOf(t) + 3); for (let o = 10; o <= off0 + (N - 1) * dx; o += 10) g.fillText(`${o} m`, xOf(o) - 10, H - 12); g.fillText('offset', W / 2 - 14, H - 1);
  });
}

// ------------------------------------------------------------------------------------------------ LiDAR
/** DSM and DTM grids (NaN = not flown), one value per 2 m cell over the view */
function lidarGrids(S, cx, cz, ext) {
  const n = Math.max(8, Math.min(160, Math.ceil(ext / CELL))), i0 = Math.floor((cx - (n * CELL) / 2) / CELL), j0 = Math.floor((cz - (n * CELL) / 2) / CELL), dsmC = S.chan('lidar', 'dsm'), dtmC = S.chan('lidar', 'dtm');
  const dsm = new Float32Array(n * n), dtm = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { dsm[j * n + i] = dsmC.cell(i0 + i, j0 + j); dtm[j * n + i] = dtmC.cell(i0 + i, j0 + j); }
  return { n, dsm, dtm };
}
const range = (a) => { let lo = Infinity, hi = -Infinity; for (const v of a) if (v === v) { if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; };
/** area, elevation range and mean canopy height of the surveyed part of the view (null before any return) */
export function lidarStats(S, cx, cz, ext) {
  const { dsm, dtm } = lidarGrids(S, cx, cz, ext); let n = 0, can = 0;
  for (let k = 0; k < dsm.length; k++) if (dsm[k] === dsm[k] && dtm[k] === dtm[k]) { n++; can += dsm[k] - dtm[k]; }
  const [lo, hi] = range(dtm), [, shi] = range(dsm);
  return n ? { area: n * CELL * CELL, lo, hi, dsmHi: shi, canopy: can / n } : null;
}
const shadeOf = (a, n, i, j) => { if (i < 1 || j < 1 || i >= n - 1 || j >= n - 1) return 1; const k = j * n + i, gx = a[k + 1] - a[k - 1], gz = a[k + n] - a[k - n]; return gx === gx && gz === gz ? clamp(0.72 + (-gx - gz) * 0.22, 0.25, 1.4) : 1; };   // sun from the north-west

function paintLidar(cv, S, view) {
  const sub = view.lidar, key = `lidar${sub}|${view.cx.toFixed(0)}|${view.cz.toFixed(0)}|${view.extent}|${view.yaw}`;
  cached(cv, S, key, (g, W, H) => {
    const { n, dsm, dtm } = lidarGrids(S, view.cx, view.cz, view.extent), cell = W / n;
    g.fillStyle = '#080a0c'; g.fillRect(0, 0, W, H); g.font = MONO;
    const src = sub === 'dsm' ? dsm : dtm, [lo, hi] = range(src);
    if (!(hi >= lo)) { g.fillStyle = '#9aa3ab'; g.font = '13px sans-serif'; g.textAlign = 'center'; g.fillText('Fly the drone with the LiDAR over this area: no returns here yet', W / 2, H / 2); return; }
    const span = Math.max(1, hi - lo);
    if (sub === 'cloud') {
      const th = (view.yaw * Math.PI) / 180, cs = Math.cos(th), sn = Math.sin(th), sc = cell * 0.95, P = [], sinP = 0.55, cosP = 0.83, zex = 1.6 * sc / CELL * cosP;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i, d = dtm[k], s = dsm[k]; if (!(d === d && s === s)) continue;
        const dx = i - n / 2, dz = j - n / 2, zr = dx * sn + dz * cs, sx = W / 2 + (dx * cs - dz * sn) * sc, sy = H * 0.62 + zr * sc * sinP, can = s - d;
        P.push([zr, sx, sy - (d - lo) * zex, 0, d - lo]);
        if (can > 1) { const m = Math.min(5, Math.ceil(can / 3)); for (let q = 1; q <= m; q++) P.push([zr + 0.01, sx + ((q * 37 + i * 13) % 5) - 2, sy - (d + (can * q) / m - lo) * zex, 1, can]); }
      }
      P.sort((a, b) => a[0] - b[0]);
      for (const [, x, y, cls, h] of P) { g.fillStyle = cls ? `hsl(${100 - Math.min(35, h * 1.6)},55%,${24 + Math.min(30, h * 1.4)}%)` : `hsl(30,32%,${28 + Math.min(32, h * 2.2)}%)`; g.fillRect(x, y, 2, 2); }
    } else {
      const img = g.createImageData(n, n), Dm = img.data, L = lut('dem');
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i, v = src[k], o = k * 4; if (!(v === v)) continue;
        const s = shadeOf(src, n, i, j);
        if (sub === 'dem') { const li = Math.round(clamp((v - lo) / span, 0, 1) * 255) * 3; Dm[o] = L[li] * s; Dm[o + 1] = L[li + 1] * s; Dm[o + 2] = L[li + 2] * s; }
        else { const c = 165 * s; Dm[o] = c; Dm[o + 1] = c * 0.98; Dm[o + 2] = c * 0.93; }
        Dm[o + 3] = sub === 'contour' ? 70 : 255;
      }
      const t = document.createElement('canvas'); t.width = t.height = n; t.getContext('2d').putImageData(img, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(t, 0, 0, W, W);
      if (sub === 'contour') {   // 0.5 m contours (bold every 2.5 m, labelled): finer than the other sensors' maps
        const plan = contourPlan(lo, hi), labels = [];
        const seg = (a, b, c, d, idx) => { g.strokeStyle = idx ? '#ffd27a' : 'rgba(150,200,255,0.75)'; g.lineWidth = idx ? 1.6 : 0.7; g.beginPath(); g.moveTo(a * cell, b * cell); g.lineTo(c * cell, d * cell); g.stroke(); };
        for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
          const k = j * n + i, z = [dtm[k], dtm[k + 1], dtm[k + n + 1], dtm[k + n]]; if (z.some((q) => !(q === q))) continue;
          const mn = Math.min(...z), mx = Math.max(...z), px = [i, i + 1, i + 1, i], pz = [j, j, j + 1, j + 1];
          for (let m = Math.ceil(mn / plan.interval); m * plan.interval <= mx; m++) {
            const v = m * plan.interval, idx = Math.abs(v / plan.every - Math.round(v / plan.every)) < 1e-6, pts = [];
            for (let e = 0; e < 4; e++) { const f = (e + 1) % 4, a = z[e], b = z[f]; if ((a - v) * (b - v) < 0) { const u = (v - a) / (b - a); pts.push([px[e] + (px[f] - px[e]) * u + 0.5, pz[e] + (pz[f] - pz[e]) * u + 0.5]); } }
            if (pts.length >= 2) { seg(pts[0][0], pts[0][1], pts[1][0], pts[1][1], idx); if (idx && labels.length < 40 && (i * 7 + j * 3) % 9 === 0) labels.push([pts[0][0] * cell, pts[0][1] * cell, v]); }
          }
        }
        g.fillStyle = '#ffe9b0'; for (const [x, y, v] of labels) g.fillText(`${v.toFixed(1)}`, x + 2, y - 2);
        g.fillStyle = '#c8cdd2'; g.fillText(`CONTOUR INTERVAL ${plan.interval} m  (index every ${plan.every} m)`, 8, 14);
      }
    }
    const title = { cloud: 'POINT CLOUD (ground = brown, vegetation = green)', dem: 'DEM (bare-earth elevation, hypsometric tint)', dsm: 'DSM (first return: canopy and structures)', dtm: 'DTM (last return: bare earth)', contour: '' }[sub];
    g.fillStyle = '#c8cdd2'; if (title) g.fillText(title, 8, 14);
    if (sub === 'dem' || sub === 'dsm' || sub === 'dtm') { const L = lut('dem'); for (let q = 0; q < 140; q++) { const li = Math.round((q / 139) * 255) * 3; g.fillStyle = `rgb(${L[li]},${L[li + 1]},${L[li + 2]})`; g.fillRect(8 + q, H - 24, 1, 8); } g.fillStyle = '#e8e6df'; g.fillText(`${lo.toFixed(1)} m`, 8, H - 28); g.fillText(`${hi.toFixed(1)} m`, 110, H - 28); }
    const bar = niceStep(view.extent, 4), bw = (bar / (n * CELL)) * W; g.fillStyle = '#000a'; g.fillRect(W - bw - 22, H - 26, bw + 14, 18); g.fillStyle = '#e8e6df'; g.fillRect(W - bw - 15, H - 14, bw, 3); g.fillText(`${bar} m`, W - bw - 15, H - 17);
    g.save(); g.translate(W - 20, 28); g.rotate(sub === 'cloud' ? (-view.yaw * Math.PI) / 180 : 0); g.beginPath(); g.moveTo(0, -12); g.lineTo(-5, 4); g.lineTo(5, 4); g.closePath(); g.fillStyle = '#e8e6df'; g.fill(); g.restore(); g.fillText('N', W - 24, 14);
  });
}

// ------------------------------------------------------------------------------------------------ entry point
/** view: { cx, cz, extent, yaw, lidar }. Paints the main canvas (if the instrument has a plan product) and the sub canvas (profile / spectrum / gather / radargram). */
export function paintOutput(main, sub, S, sensor, view, carrier) {
  const lay = LAYOUT[sensor]; if (!lay) return;
  if (lay.main === 'map' && main) paintMap(main, S, { sensor, ch: sensor === 'gamma' ? 'ternary' : SENSORS[sensor].channels[0].id, cx: view.cx, cz: view.cz, extent: view.extent, contours: true, shade: true, points: true }, carrier);
  else if (lay.main === 'lidar' && main) paintLidar(main, S, view);
  if (!sub) return;
  if (lay.sub === 'profile') paintProfile(sub, S, sensor);
  else if (lay.sub === 'bscan') paintBscan(sub, S);
  else if (lay.sub === 'spectrum') paintSpectrum(sub, S);
  else if (lay.sub === 'gather') paintGather(sub, S);
}
