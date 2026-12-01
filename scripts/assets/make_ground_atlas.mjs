// Builds public/textures/ground_atlas.jpg (2 x 2 cells of 512 px, 8 px wrapped bleed per cell) and src/engine/world/groundAtlas.json: the terrain splat textures
// (cell 0 grass, 1 dirt / soil, 2 rock / cliff, 3 sand). Sources: ambientCG CC0 "1K-JPG" Color maps (see CREDITS.md). Missing files are downloaded into
// scripts/assets/_cache (needs `tar`, which reads zips on Windows 10+/macOS); the first id that works is used; if all fail (or with --procedural) the cell is
// generated procedurally (tileable noise), so the script always works offline. The shader divides by each cell's mean colour, so only the DETAIL matters, not the hue.
// Usage: node scripts/assets/make_ground_atlas.mjs [--procedural]
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CACHE = path.join(ROOT, 'scripts/assets/_cache');
const OUT_IMG = path.join(ROOT, 'public/textures/ground_atlas.jpg'), OUT_JSON = path.join(ROOT, 'src/engine/world/groundAtlas.json');
const COLS = 2, ROWS = 2, CELL = 512, PAD = 8, INNER = CELL - 2 * PAD, W = COLS * CELL, H = ROWS * CELL;
const CELLS = [
  { name: 'grass', ids: ['Grass004', 'Grass001'], sat: 0.8, proc: 'grass' },
  { name: 'dirt', ids: ['Ground048', 'Ground054'], sat: 0.5, proc: 'dirt' },
  { name: 'rock', ids: ['Rock030', 'Rock022'], sat: 0.6, proc: 'rock' },
  { name: 'sand', ids: ['Ground080', 'Ground055S'], sat: 0.6, proc: 'sand' },
];

// ---------- procedural fallback: all noise is periodic over `n` pixels so the tile repeats seamlessly
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function noiseField(n, cells, seed) {            // periodic value noise, bilinear (smoothstep), values 0..1
  const r = rng(seed), g = Float32Array.from({ length: cells * cells }, r), out = new Float32Array(n * n), sm = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const fx = (x / n) * cells, fy = (y / n) * cells, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = sm(fx - x0), ty = sm(fy - y0), X0 = x0 % cells, Y0 = y0 % cells, X1 = (x0 + 1) % cells, Y1 = (y0 + 1) % cells;
    out[y * n + x] = (g[Y0 * cells + X0] * (1 - tx) + g[Y0 * cells + X1] * tx) * (1 - ty) + (g[Y1 * cells + X0] * (1 - tx) + g[Y1 * cells + X1] * tx) * ty;
  }
  return out;
}
function procedural(kind, n, seed) {             // returns RGB Uint8 (n*n*3)
  const fine = noiseField(n, n / 2, seed), mid = noiseField(n, 32, seed + 1), big = noiseField(n, 6, seed + 2), ridge = noiseField(n, 12, seed + 3), buf = new Uint8Array(n * n * 3);
  const base = { grass: [90, 128, 60], dirt: [124, 96, 70], rock: [120, 118, 112], sand: [196, 178, 130] }[kind];
  const amp = { grass: [0.5, 0.3, 0.2], dirt: [0.4, 0.3, 0.3], rock: [0.25, 0.3, 0.3], sand: [0.15, 0.1, 0.15] }[kind];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x; let v = 0.8 + (fine[i] - 0.5) * amp[0] + (mid[i] - 0.5) * amp[1] + (big[i] - 0.5) * amp[2];
    if (kind === 'rock') { const c = Math.abs(ridge[i] - 0.5); if (c < 0.02) v *= 0.5; }
    if (kind === 'sand') v += Math.sin((ridge[i] + big[i]) * 40) * 0.03;
    for (let c = 0; c < 3; c++) buf[i * 3 + c] = Math.max(0, Math.min(255, base[c] * v));
  }
  return buf;
}

// ---------- sources
function sourceFile(ids) {
  for (const id of ids) { const f = sourceOne(id); if (f) return f; }
  return null;
}
function sourceOne(id) {
  if (process.argv.includes('--procedural')) return null;
  const f = path.join(CACHE, `${id}_1K-JPG_Color.jpg`);
  if (fs.existsSync(f)) return f;
  if (process.argv.includes('--procedural')) return null;
  try {
    fs.mkdirSync(CACHE, { recursive: true });
    const zip = path.join(CACHE, `${id}.zip`), url = `https://ambientcg.com/get?file=${id}_1K-JPG.zip`;
    execFileSync('curl', ['-sSL', '--fail', '-m', '120', '-o', zip, url]);
    execFileSync(process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'tar.exe') : 'tar', ['-xf', zip, '-C', CACHE, `${id}_1K-JPG_Color.jpg`]); fs.rmSync(zip, { force: true });
    return fs.existsSync(f) ? f : null;
  } catch (e) { console.warn(`  ${id}: download failed (${e.message.split('\n')[0]}), using procedural`); return null; }
}
const srgb2lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };

const atlas = Buffer.alloc(W * H * 3), means = [], used = [];
for (let k = 0; k < CELLS.length; k++) {
  const c = CELLS[k], file = sourceFile(c.ids);
  let tile;                                                                                  // INNER x INNER x 3
  if (file) {
    tile = await sharp(file).resize(INNER, INNER, { fit: 'fill' }).removeAlpha().modulate({ saturation: c.sat }).raw().toBuffer();
    used.push(`${c.name}: ${path.basename(file).split('_')[0]}`);
  } else { tile = Buffer.from(procedural(c.proc, INNER, 100 + k)); used.push(`${c.name}: procedural`); }
  let m = [0, 0, 0];
  for (let i = 0; i < INNER * INNER; i++) for (let ch = 0; ch < 3; ch++) m[ch] += srgb2lin(tile[i * 3 + ch]);
  means.push(m.map((v) => +(v / (INNER * INNER)).toFixed(5)));
  const ox = (k % COLS) * CELL, oy = Math.floor(k / COLS) * CELL;
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {                            // the bleed is the tile wrapped round (periodic), so filtering never leaves the tile's own content
    const sx = (((x - PAD) % INNER) + INNER) % INNER, sy = (((y - PAD) % INNER) + INNER) % INNER, d = ((oy + y) * W + ox + x) * 3, s = (sy * INNER + sx) * 3;
    atlas[d] = tile[s]; atlas[d + 1] = tile[s + 1]; atlas[d + 2] = tile[s + 2];
  }
}
fs.mkdirSync(path.dirname(OUT_IMG), { recursive: true });
await sharp(atlas, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 84, mozjpeg: true }).toFile(OUT_IMG);
fs.writeFileSync(OUT_JSON, JSON.stringify({ cols: COLS, rows: ROWS, cell: CELL, pad: PAD, width: W, height: H, names: CELLS.map((c) => c.name), means }, null, 1) + '\n');
console.log(used.join('\n')); console.log(`wrote ${OUT_IMG} (${(fs.statSync(OUT_IMG).size / 1024) | 0} KB) and ${OUT_JSON}`);
