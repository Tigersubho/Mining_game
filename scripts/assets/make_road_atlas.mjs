// Builds public/textures/roads_atlas.jpg (4 x 2 cells of 512 px, 8 px wrapped bleed per cell) and src/engine/world/roadAtlas.json.
// Sources: ambientCG CC0 "1K-JPG" Color maps (see CREDITS.md). Missing files are downloaded into scripts/assets/_cache (needs `tar`, which reads zips on
// Windows 10+/macOS); if a download or extraction fails, that cell is generated procedurally (tileable noise), so the script always works offline.
// Usage: node scripts/assets/make_road_atlas.mjs [--procedural]
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CACHE = path.join(ROOT, 'scripts/assets/_cache');
const OUT_IMG = path.join(ROOT, 'public/textures/roads_atlas.jpg'), OUT_JSON = path.join(ROOT, 'src/engine/world/roadAtlas.json');
const COLS = 4, ROWS = 2, CELL = 512, PAD = 8, INNER = CELL - 2 * PAD, W = COLS * CELL, H = ROWS * CELL;
// cell order matters: transitions between neighbouring road kinds interpolate through the indices in between (asphalt -> worn -> gravel -> dirt)
const CELLS = [
  { name: 'asphalt', id: 'Asphalt031', sat: 1, proc: 'asphalt' },
  { name: 'asphaltWorn', id: 'Asphalt026C', sat: 1, proc: 'asphaltWorn' },
  { name: 'gravel', id: 'Gravel023', sat: 0.3, proc: 'gravel' },
  { name: 'dirt', id: 'Ground037', sat: 0.25, proc: 'dirt' },
  { name: 'concrete', id: 'Concrete034', sat: 0.6, proc: 'slabs' },
  { name: 'kerb', id: 'Concrete026', sat: 0.1, proc: 'slabs' },
  { name: 'paving', id: 'PavingStones132', sat: 0.2, proc: 'slabs' },
  { name: 'cobble', id: 'PavingStones070', sat: 0.6, proc: 'blocks' },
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
  const fine = noiseField(n, n / 2, seed), mid = noiseField(n, 32, seed + 1), big = noiseField(n, 6, seed + 2), r = rng(seed + 9), buf = new Uint8Array(n * n * 3);
  const base = { asphalt: [92, 94, 98], asphaltWorn: [78, 80, 80], gravel: [150, 144, 132], dirt: [128, 104, 80], slabs: [170, 168, 160], blocks: [150, 140, 128] }[kind];
  const cracks = (kind === 'asphaltWorn' || kind === 'asphalt') ? noiseField(n, 10, seed + 3) : null;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x; let v = 0.78 + (fine[i] - 0.5) * 0.35 + (mid[i] - 0.5) * 0.25 + (big[i] - 0.5) * 0.2;
    if (cracks) { const c = Math.abs(cracks[i] - 0.5); if (c < (kind === 'asphaltWorn' ? 0.014 : 0.006)) v *= 0.55; }
    if (kind === 'gravel' && fine[i] > 0.82 && r() > 0.5) v *= 1.25;
    if (kind === 'slabs') { const s = n / 2; if (x % s < 2 || y % s < 2) v *= 0.72; }
    if (kind === 'blocks') { const bw = n / 8, bh = n / 16, row = Math.floor(y / bh), xo = (x + (row % 2) * bw / 2) % bw; if (xo < 3 || y % bh < 3) v *= 0.6; else v *= 0.9 + 0.2 * ((Math.floor((x + (row % 2) * bw / 2) / bw) * 7 + row * 13) % 5) / 4; }
    for (let c = 0; c < 3; c++) buf[i * 3 + c] = Math.max(0, Math.min(255, base[c] * v));
  }
  return buf;
}

// ---------- sources
function sourceFile(id) {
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
  const c = CELLS[k], file = sourceFile(c.id);
  let tile;                                                                                  // INNER x INNER x 3
  if (file) {
    tile = await sharp(file).resize(INNER, INNER, { fit: 'fill' }).removeAlpha().modulate({ saturation: c.sat }).raw().toBuffer();
    used.push(`${c.name}: ${c.id}`);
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
await sharp(atlas, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 76, mozjpeg: true }).toFile(OUT_IMG);
fs.writeFileSync(OUT_JSON, JSON.stringify({ cols: COLS, rows: ROWS, cell: CELL, pad: PAD, width: W, height: H, names: CELLS.map((c) => c.name), means }, null, 1) + '\n');
console.log(used.join('\n')); console.log(`wrote ${OUT_IMG} (${(fs.statSync(OUT_IMG).size / 1024) | 0} KB) and ${OUT_JSON}`);
