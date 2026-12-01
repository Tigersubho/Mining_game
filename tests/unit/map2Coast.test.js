import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Batch } from '../../src/engine/world/batch.js';
import { MAP2, SEA, BEACH2, height2, water2, seaDist } from '../../src/engine/world/map2Terrain.js';
import { addBeachSettlement } from '../../src/engine/world/map2Beach.js';
import { addOilRig, RIG, PIER, pierHead } from '../../src/engine/world/map2Rig.js';

function mockCtx() {
  const boxes = [], circles = [], decks = [], scene = new THREE.Group();
  const col = { addBox: (x, z, hx, hz, rot, y0, y1) => boxes.push({ x, z, hx, hz, y0, y1 }), addCircle: (x, z, r, y0, y1) => circles.push({ x, z, r, y0, y1 }), addDeck: (d) => decks.push(d) };
  return { ctx: { scene, updaters: [], glow: new Batch(), propMat: new THREE.MeshStandardMaterial({ vertexColors: true }), col, game: {} }, boxes, circles, decks };
}
const inBox = (b, x, z, m = 0) => Math.abs(x - b.x) <= b.hx + m && Math.abs(z - b.z) <= b.hz + m;

/** the highest surface under (x, z) that a walker standing at height `cur` can step onto (<= cur + 0.7), or null */
function surface(M, x, z, cur) {
  let best = null;
  const take = (y) => { if (y <= cur + 0.7 && y >= cur - 2.5 && (best === null || y > best)) best = y; };
  for (const b of M.boxes) if (inBox(b, x, z) && b.y1 - b.y0 < 60) take(b.y1);
  for (const d of M.decks) { const t = ((x - d.x) * d.ux + (z - d.z) * d.uz) / d.hl; if (Math.abs(t) <= 1 && Math.abs((x - d.x) * -d.uz + (z - d.z) * d.ux) <= d.hw) take(d.hA + ((t + 1) / 2) * (d.hB - d.hA)); }
  const g = height2(x, z); take(g);
  return best;
}

describe('Map 2 coast: beach settlement, pier and oil rig', () => {
  const M = mockCtx();
  const beach = addBeachSettlement(M.ctx);
  const nBeach = M.boxes.length;
  const rig = addOilRig(M.ctx);

  it('puts a levelled platform at the pier height on the dry beach', () => {
    for (const [dx, dz] of [[0, 0], [60, 20], [-80, -30], [30, 70]]) expect(Math.abs(height2(MAP2.cx + BEACH2.x + dx, MAP2.cz + BEACH2.z + dz) - BEACH2.y)).toBeLessThan(0.5);
    expect(seaDist(BEACH2.x, BEACH2.z)).toBeLessThan(-60);
  });
  it('builds 3 offices, a worker camp (4 cabins, 4 tents) and a car park with parked cars', () => {
    expect(beach.offices).toBe(3); expect(beach.cabins).toBe(4); expect(beach.tents).toBe(4); expect(beach.cars).toBeGreaterThanOrEqual(6);
    expect(nBeach).toBeGreaterThan(20);
  });
  it('lets you walk from the beach, over the pier and up the ramp, onto the rig deck (every 0.5 m, no gap, no step above 0.7 m)', () => {
    const x = RIG.ox, head = pierHead();
    expect(head).toBeLessThan(MAP2.cz - 1000); expect(head).toBeGreaterThan(MAP2.cz - 1700);
    let cur = height2(x, head + 30);
    for (let z = head + 30; z >= RIG.oz + RIG.half - 0.5; z -= 0.5) {
      const s = surface(M, x, z, cur); expect(s, `no floor at z=${z - MAP2.cz}`).not.toBeNull();
      expect(Math.abs(s - cur), `step at z=${z - MAP2.cz}`).toBeLessThan(0.7); cur = s;
    }
    expect(cur).toBeCloseTo(RIG.deck, 1);
    expect(water2(RIG.ox, RIG.oz + 80)).toBe(SEA.y);
    // the side rails keep you on: a collider every few metres along both ramp edges
    for (const sg of [-1, 1]) expect(M.boxes.filter((b) => Math.abs(b.x - (RIG.ox + sg * (PIER.half - 0.1))) < 0.01 && b.z > RIG.oz + RIG.half && b.z < RIG.oz + RIG.half + RIG.ramp).length).toBeGreaterThan(15);
  });
  it('lets you walk all over the rig from the helipad (BFS over the deck, 1 m cells, body radius 0.45)', () => {
    const x0 = -80, x1 = 44, z0 = -44, z1 = 44, TD = RIG.deck;
    const blocked = (rx, rz) => {
      const wx = RIG.ox + rx, wz = RIG.oz + rz;
      for (const b of M.boxes) if (b.y1 > TD + 0.8 && b.y0 < TD + 1.0 && inBox(b, wx, wz, 0.45)) return true;
      for (const c of M.circles) if (c.y1 > TD + 0.8 && c.y0 < TD + 1.0 && Math.hypot(wx - c.x, wz - c.z) < c.r + 0.45) return true;
      return false;
    };
    const floor = (rx, rz) => { const wx = RIG.ox + rx, wz = RIG.oz + rz; return M.boxes.some((b) => b.y1 === TD && inBox(b, wx, wz)) || M.boxes.some((b) => Math.abs(b.y1 - TD) < 0.01 && inBox(b, wx, wz)); };
    const key = (i, j) => i + ',' + j, seen = new Set(), q = [[RIG.helideck.x, RIG.helideck.z]];
    seen.add(key(...q[0]));
    while (q.length) { const [i, j] = q.pop(); for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, c = j + dj, k = key(a, c); if (a < x0 || a > x1 || c < z0 || c > z1 || seen.has(k) || !floor(a, c) || blocked(a, c)) continue; seen.add(k); q.push([a, c]); } }
    expect(seen.has(key(0, 40)), 'the ramp landing').toBe(true);                           // the helipad and the ramp landing are one connected walkway
    for (const [name, p] of [['office 1 door', [-23, -34]], ['office 2 door', [-23, -27]], ['office 3 door', [-6, -34]], ['quarters door', [14, 18]], ['derrick', [17, -24]], ['east rail', [39, 6]], ['pipe racks', [-6, -11]], ['crane', [33, 33]]])
      expect(seen.has(key(...p)), name).toBe(true);
    for (const w of rig.workers) { const rx = Math.round(w.root.position.x - RIG.ox), rz = Math.round(w.root.position.z - RIG.oz); expect(Math.abs(w.root.position.y - RIG.deck)).toBeLessThan(0.01); expect(floor(rx, rz)).toBe(true); expect(blocked(rx, rz), `worker at ${rx},${rz}`).toBe(false); }
  });
  it('has five workers on the rig, who move and work', () => {
    expect(rig.workers.length).toBe(5);
    const w = rig.workers[0], x0 = w.root.position.x; for (let i = 0; i < 400; i++) for (const u of M.ctx.updaters) u(0.1, i * 0.1);
    expect(Number.isFinite(w.root.position.x)).toBe(true); expect(Math.abs(w.root.position.x - x0) + Math.abs(w.root.position.z - (RIG.oz + 30))).toBeGreaterThan(0);
  });
  it('the open sea continues beyond the grid: water everywhere in the south, no mountain at the south edge', () => {
    for (const x of [-2400, 0, 2400]) { expect(height2(MAP2.cx + x, MAP2.cz - MAP2.half + 5)).toBeLessThan(SEA.y - 20); expect(water2(MAP2.cx + x, MAP2.cz - MAP2.half - 3000)).toBe(SEA.y); }
    for (const x of [-2400, 0, 2400]) for (const z of [-2495, -2300, -2000]) expect(height2(MAP2.cx + x, MAP2.cz + z)).toBeLessThan(SEA.y - 10);
  });
});
