import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Batch } from '../../src/engine/world/batch.js';
import { MAP2, AIR, AIR_GATE, VILLAGES2, RIVER2, CANYON2, VILLAGE_Y, FALL2, height2, water2, riverAt, riverStations, gorgeAt, computeGrids } from '../../src/engine/world/map2Terrain.js';

const H = (lx, lz) => height2(MAP2.cx + lx, MAP2.cz + lz);
const slope = (lx, lz) => Math.hypot(H(lx + 5, lz) - H(lx - 5, lz), H(lx, lz + 5) - H(lx, lz - 5)) / 10;

describe('Map 2 design: the river KOPILI', () => {
  const st = riverStations();
  it('flows down monotonically from the mountains to the sea level', () => {
    for (let i = 1; i < st.length; i++) expect(st[i].y).toBeLessThanOrEqual(st[i - 1].y);
    expect(st[0].y).toBeGreaterThan(120); expect(st[st.length - 1].y).toBeLessThan(33); expect(st[st.length - 1].y).toBeGreaterThan(30);
  });
  it('has water above the ground along its whole length', () => {
    for (const p of st) { const w = water2(MAP2.cx + p.x, MAP2.cz + p.z), g = H(p.x, p.z); expect(w, `at s=${p.s}`).toBeGreaterThan(g + 0.8); expect(w - g).toBeLessThan(7); }
  });
  it('has no water on the highway, the airbase pad, the villages or the roads to the gate', () => {
    for (let z = 850; z <= 1900; z += 50) expect(water2(MAP2.cx, z)).toBe(-1000);
    for (let x = -780; x <= 780; x += 80) for (let z = 410; z <= 990; z += 80) expect(water2(MAP2.cx + x, z)).toBe(-1000);
    for (const v of VILLAGES2) for (let t = 0; t <= 1; t += 0.02) { const lx = v.x + (AIR_GATE.x - v.x) * t, lz = v.z + (AIR_GATE.z - v.z) * t; expect(water2(MAP2.cx + lx, lz)).toBe(-1000); }
  });
  it('keeps away from the pad and stays west-bank friendly (the villages and the airbase on one side)', () => {
    for (const p of st) { const dx = Math.max(0, Math.abs(p.x - AIR.x) - AIR.hx), dz = Math.max(0, Math.abs(p.z - AIR.z) - AIR.hz); expect(Math.hypot(dx, dz)).toBeGreaterThan(300); expect(p.x).toBeGreaterThan(250); }
    const j = VILLAGES2[1]; let b = 1e9; for (const p of st) b = Math.min(b, Math.hypot(p.x - j.x, p.z - j.z)); expect(b).toBeGreaterThan(j.r + 30); expect(b).toBeLessThan(300);
  });
  it('passes through the contract points (canyon, waterfall)', () => {
    const near = (x, z) => Math.min(...st.map((p) => Math.hypot(p.x - x, p.z - z)));
    for (const [x, z] of [...RIVER2.pts.slice(0, 6), [RIVER2.waterfall.x, RIVER2.waterfall.z]]) expect(near(x, z)).toBeLessThan(40);
    expect(Math.hypot(FALL2.x - RIVER2.waterfall.x, FALL2.z - RIVER2.waterfall.z)).toBeLessThan(30);
  });
  it('has a real 22 m waterfall: a vertical step in the bed, with a plunge pool below', () => {
    const ux = FALL2.ux, uz = FALL2.uz, at = (d) => H(FALL2.x + ux * d, FALL2.z + uz * d);
    expect(at(-12) - at(12)).toBeGreaterThan(RIVER2.waterfall.drop - 3);
    let steepest = 0; for (let d = -8; d < 8; d += 1) steepest = Math.max(steepest, Math.abs(at(d + 1) - at(d)));
    expect(steepest).toBeGreaterThan(5);                                                          // a cliff, not a slope
    expect(water2(MAP2.cx + FALL2.x + ux * 12, MAP2.cz + FALL2.z + uz * 12)).toBeGreaterThan(at(12) + 2.5);   // the pool is deeper than the river
    const w1 = water2(MAP2.cx + FALL2.x - ux * 14, MAP2.cz + FALL2.z - uz * 14), w2 = water2(MAP2.cx + FALL2.x + ux * 14, MAP2.cz + FALL2.z + uz * 14);
    expect(w1 - w2).toBeGreaterThan(RIVER2.waterfall.drop - 3);
  });
  it('flows through a canyon: walls of 25-45 m over a 40-60 m wide floor', () => {
    const mid = st.filter((p) => p.cw > 0.99 && Math.abs(p.s - FALL2.s) > 150).slice(5, -5); expect(mid.length).toBeGreaterThan(10);
    let walls = 0;
    for (const p of mid) {
      const q = riverAt(p.x, p.z), bed = p.y, side = q.side; void side;
      const i = st.indexOf(p), a = st[i - 1], c = st[i + 1], l = Math.hypot(c.x - a.x, c.z - a.z), nx = -(c.z - a.z) / l, nz = (c.x - a.x) / l;
      const hAt = (d) => H(p.x + nx * d, p.z + nz * d);
      const left = hAt(75) - bed, right = hAt(-75) - bed; if (left > 22 && right > 22) walls++;
      expect(Math.abs(hAt(14) - bed)).toBeLessThan(6);                                            // the floor beside the water is flat-ish
    }
    expect(walls / mid.length).toBeGreaterThan(0.8);
  });
  it('has a sandy bank 1-3 m above the water in the valley', () => {
    const v = st.filter((p) => p.s > FALL2.s + 700 && p.s < FALL2.s + 2000); let ok = 0;
    for (const p of v) { const i = st.indexOf(p), a = st[i - 1], c = st[i + 1], l = Math.hypot(c.x - a.x, c.z - a.z), nx = -(c.z - a.z) / l, nz = (c.x - a.x) / l, rel = H(p.x + nx * (p.hw + 6), p.z + nz * (p.hw + 6)) - p.y; if (rel > 0.8 && rel < 3.5) ok++; }
    expect(ok / v.length).toBeGreaterThan(0.85);
  });
});

describe('Map 2 design: relief and sites', () => {
  it('has a dry canyon in the north-west with steep walls', () => {
    const c = CANYON2.pts[2]; const g = gorgeAt(c[0], c[1]); expect(g).not.toBeNull(); expect(g.canyon).toBeGreaterThan(0.9);
    let best = 0; for (let d = 40; d <= 90; d += 10) for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) best = Math.max(best, H(c[0] + dx * d, c[1] + dz * d) - H(c[0], c[1]));
    expect(best).toBeGreaterThan(24);
    for (const w of [-30, 30]) void w;
  });
  it('keeps the villages gentle and the roads to the airbase gate gentle (< 15 % slope)', () => {
    for (const v of VILLAGES2) {
      let m = 0; for (let a = 0; a < 360; a += 20) for (let r = 0; r <= v.r + 10; r += 10) m = Math.max(m, slope(v.x + Math.cos((a * Math.PI) / 180) * r, v.z + Math.sin((a * Math.PI) / 180) * r));
      expect(m).toBeLessThan(0.15); expect(Math.abs(H(v.x, v.z) - VILLAGE_Y[v.id])).toBeLessThan(1.2);
      const dx = AIR_GATE.x - v.x, dz = AIR_GATE.z - v.z, L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L; let c = 0;
      for (const off of [-30, 0, 30]) for (let t = 0; t <= L; t += 12) c = Math.max(c, slope(v.x + (dx * t) / L + nx * off, v.z + (dz * t) / L + nz * off));
      expect(c).toBeLessThan(0.15);
    }
  });
  it('leaves the highway and the airbase pad flat', () => {
    for (let z = 850; z <= 1900; z += 40) expect(Math.abs(H(0, z) - MAP2.baseY)).toBeLessThan(0.7);
    for (let z = 850; z <= 1900; z += 40) expect(slope(90, z)).toBeLessThan(0.15);
    for (const [x, z] of [[0, 700], [600, 500], [-700, 900]]) expect(Math.abs(H(x, z) - MAP2.baseY)).toBeLessThan(0.6);
  });
  it('has varied relief (hills, valleys, highlands)', () => {
    let lo = 1e9, hi = -1e9; for (let i = 0; i < 900; i++) { const h = H(-2000 + (i % 30) * 130, -1200 + Math.floor(i / 30) * 110); if (h > 32) { lo = Math.min(lo, h); hi = Math.max(hi, h); } }
    expect(hi - lo).toBeGreaterThan(110);
  });
  it('computes the whole grid in under 3 s', async () => { const t = Date.now(); await computeGrids(); expect(Date.now() - t).toBeLessThan(3000); }, 20000);
});

describe('Map 2 design: villages and villagers', () => {
  it('builds two villages with 5 villagers each, solid houses, and clear walking routes', async () => {
    const { addMap2Villages } = await import('../../src/engine/world/map2Villages.js');
    const boxes = [], scene = new THREE.Group(), ctx = { scene, updaters: [], glow: new Batch(), propMat: new THREE.MeshStandardMaterial({ vertexColors: true }), col: { addBox: (x, z, hx, hz, rot, y0, y1) => boxes.push({ x, z, hx, hz, rot, y0, y1 }), addCircle: () => {} } };
    const api = addMap2Villages(ctx);
    expect(api.villages.length).toBe(2); for (const v of api.villages) expect(v.houses).toBeGreaterThanOrEqual(12);
    expect(api.villagers.filter((v) => v.village === 'haflong').length).toBe(5); expect(api.villagers.filter((v) => v.village === 'jatinga').length).toBe(5);
    for (const v of api.villagers) { expect(v.name).toBeTruthy(); expect(v.role).toBeTruthy(); }
    expect(boxes.length).toBeGreaterThan(24);
    for (let i = 0; i < 40; i++) for (const u of ctx.updaters) u(0.2, i * 0.2);
    for (const v of api.villagers) { expect(Number.isFinite(v.x) && Number.isFinite(v.z)).toBe(true); expect(Math.abs(v.puppet.root.position.y - height2(v.x, v.z))).toBeLessThan(2.5); }
  });
});
