import { SENSORS } from './sensors.js';

/** live GPR radargram: a distance-triggered, scrolling B-scan (newest trace on the right). Pure data part (Radargram, pointTrace) + canvas painter. */
export const GPR_ROWS = 128, GPR_COLS = 200, GPR_GAIN = 0.5, GPR_V = 0.1;   // GPR_V = assumed wave speed in m/ns, for the time label only
const LAM = 0.22;   // Ricker wavelength in metres, same as geology.gprTrace

/** add a Ricker wavelet centred at depth d0 (metres) into out[], n samples over maxD metres */
export function ricker(out, d0, amp, maxD) {
  const n = out.length;
  for (let i = Math.max(0, Math.floor(((d0 - 3 * LAM) / maxD) * n)); i < Math.min(n, Math.ceil(((d0 + 3 * LAM) / maxD) * n)); i++) {
    const a = (Math.PI * ((i / n) * maxD - d0)) / LAM, a2 = a * a;
    out[i] += amp * (1 - a2) * Math.exp(-a2 * 0.5);
  }
}

/** pure trace function for point reflectors [{x,z,d,a}]: each gives a diffraction hyperbola (slant range, 1/geometry, attenuation alpha per metre) */
export function pointTrace(refl, maxD, alpha = 0.3) {
  return (x, z, out) => {
    out.fill(0);
    for (const s of refl) {
      const sl = Math.hypot(s.d, Math.hypot(s.x - x, (s.z ?? 0) - z));
      ricker(out, sl, s.a * (s.d / sl) * Math.exp(-alpha * sl), maxD);
    }
  };
}

let seed = 1;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296 - 0.5);

export class Radargram {
  constructor(n = GPR_ROWS, cols = GPR_COLS, maxD = 5) {
    this.n = n; this.cols = cols; this.maxD = maxD;
    this.buf = Array.from({ length: cols }, () => new Float32Array(n)); this.tmp = new Float32Array(n);
    this.gain = Float32Array.from({ length: n }, (_, i) => Math.exp((GPR_GAIN * i * maxD) / n));
    this.reset();
  }
  reset() { this.count = 0; this.painted = 0; this.lastS = -1; this.rate = 0; this.clear = true; }
  /** take the track entries {x,z,s} newer than the last one seen (the track only grows while the carrier moves) and make a gained, clipped trace of each */
  feed(track, traceFn, max = 8) {
    const L = track.length; if (!L) return 0;
    if (track[L - 1].s < this.lastS) this.reset();   // the track was cleared
    let i = L; while (i > 0 && track[i - 1].s > this.lastS && L - i < max) i--;
    if (i === L) return 0;
    for (let k = i; k < L; k++) {
      const e = track[k], col = this.buf[this.count++ % this.cols], t = this.tmp;
      traceFn(e.x, e.z, t);
      for (let r = 0; r < this.n; r++) col[r] = Math.tanh((t[r] + 0.04 * rnd()) * this.gain[r] * 2.5);   // noise is added before the depth gain, so it grows with depth like the real thing
    }
    this.lastS = track[L - 1].s;
    return L - i;
  }
}

/** incremental painter: the image lives in a small offscreen canvas (cols x n), shifted left by the new traces; the visible canvas only scales it and adds the axes */
export function paintGpr(cv, rg, now) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, n = rg.n, C = rg.cols;
  const o = (rg.off ??= Object.assign(document.createElement('canvas'), { width: C, height: n })), og = o.getContext('2d');
  rg.col ??= og.createImageData(1, n);
  if (rg.clear) { og.fillStyle = '#000'; og.fillRect(0, 0, C, n); rg.clear = false; }
  const add = Math.min(rg.count - rg.painted, C);
  if (add > 0) {
    og.drawImage(o, -add, 0);
    const D = rg.col.data;
    for (let j = 0; j < add; j++) {
      const c = rg.buf[(rg.count - add + j) % C];
      for (let r = 0; r < n; r++) { const v = Math.round(127.5 + 127.5 * c[r]); D[r * 4] = D[r * 4 + 1] = D[r * 4 + 2] = v; D[r * 4 + 3] = 255; }
      og.putImageData(rg.col, C - add + j, 0);
    }
    const dt = (now - (rg.t0 ?? now - 1000)) / 1000; rg.rate = rg.rate * 0.7 + 0.3 * (add / Math.max(dt, 0.016)); rg.t0 = now;
  } else if (now - (rg.t0 ?? 0) > 700) rg.rate = 0;
  rg.painted = rg.count;
  const pl = 36, pr = 40, pt = 22, pb = 30, pw = W - pl - pr, ph = H - pt - pb;
  g.fillStyle = '#05080b'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#e8c070'; g.font = '600 10px ui-monospace, Menlo, monospace';
  g.fillText('LIVE GPR RADARGRAM', 6, 13); g.textAlign = 'right'; g.fillStyle = '#9fb0bc';
  g.fillText(`0-${rg.maxD.toFixed(0)} m  ${rg.rate.toFixed(1)} tr/s`, W - 6, 13);
  g.imageSmoothingEnabled = false; g.drawImage(o, pl, pt, pw, ph);
  g.strokeStyle = '#6a7882'; g.strokeRect(pl - 0.5, pt - 0.5, pw + 1, ph + 1);
  g.font = '9px ui-monospace, Menlo, monospace'; g.fillStyle = '#b8c4cc';
  for (let k = 0; k <= 4; k++) {   // depth: sample index on the left, metres (and two-way ns) on the right
    const y = pt + (ph * k) / 4, d = (rg.maxD * k) / 4;
    g.beginPath(); g.moveTo(pl - 3, y); g.lineTo(pl, y); g.moveTo(pl + pw, y); g.lineTo(pl + pw + 3, y); g.stroke();
    g.textAlign = 'right'; g.fillText(`${Math.round((n * k) / 4)}`, pl - 5, y + 3);
    g.textAlign = 'left'; g.fillText(`${d.toFixed(1)} m`, pl + pw + 5, y + 3);
  }
  for (let k = 0; k <= 4; k++) {   // position: trace index (the newest is at the right edge)
    const x = pl + (pw * k) / 4, idx = Math.max(0, rg.count - C) + Math.round((Math.min(rg.count, C) * k) / 4);
    g.beginPath(); g.moveTo(x, pt + ph); g.lineTo(x, pt + ph + 3); g.stroke(); g.textAlign = 'center'; g.fillText(`${idx}`, x, pt + ph + 13);
  }
  g.fillText('Trace Index (Position)', pl + pw / 2, H - 4);
  g.save(); g.translate(9, pt + ph / 2); g.rotate(-Math.PI / 2); g.fillText('Sample Index (Depth)', 0, 0); g.restore();
  g.save(); g.translate(W - 5, pt + ph / 2); g.rotate(Math.PI / 2); g.fillText(`Depth (m), 2-way ~${Math.round((2 * rg.maxD) / GPR_V)} ns`, 0, 0); g.restore();
  g.textAlign = 'left';
}

/** the game's own ground under (x,z): geology.gprTrace, with the scatterers re-queried every few metres */
export function gameTrace(S, maxD = SENSORS.gpr.depth) {
  let sx = 1e9, sz = 1e9, scat = [];
  return (x, z, out) => {
    if (Math.hypot(x - sx, z - sz) > 3) { sx = x; sz = z; scat = S.geo.scatterers(x, z, 10); }
    S.geo.gprTrace(x, z, out.length, maxD, out, scat);
  };
}
