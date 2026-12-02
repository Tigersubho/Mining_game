import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Batch } from '../../src/engine/world/batch.js';
import { Puppet } from '../../src/engine/agents/puppet.js';
import { buildCasinoTables } from '../../src/engine/world/casinoTables.js';
import { buildCasinoSlots } from '../../src/engine/world/casinoSlots.js';
import { buildCasinoBar } from '../../src/engine/world/casinoBar.js';
import { buildCasinoClub } from '../../src/engine/world/casinoClub.js';
import { casinoSeats } from '../../src/engine/world/casinoSeats.js';
import * as L from '../../src/engine/world/casinoLayout.js';

if (typeof document === 'undefined') { const noop = () => {}, c2d = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : noop), set: () => true }); globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => c2d, style: {} }) }; }

// every seating fixture, built for real
const boxes = [], B = new Batch(), G = new Batch();
const col = { addBox: (x, z, hx, hz, rot, y0, y1) => boxes.push({ x, z, hx, hz, rot, y0, y1 }), addCircle: (x, z, r, y0, y1) => boxes.push({ x, z, hx: r, hz: r, rot: 0, y0, y1 }), addDeck: () => {} };
const ctx = { scene: { add: () => {} }, col, b: { casino: B }, glow: G, propMat: new THREE.MeshBasicMaterial() };
buildCasinoTables(ctx); const slots = buildCasinoSlots(ctx); buildCasinoBar(ctx); buildCasinoClub(ctx);
const bounds = [...B.geos, ...G.geos].map((g) => { g.computeBoundingBox(); return g.boundingBox.clone(); });
const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const merged = [B, G].map((b) => { const c = new Batch(); c.geos = b.geos.map((g) => g.clone()); return c.build(mat); });
for (const m of slots.meshes) { m.material.side = THREE.DoubleSide; m.updateMatrixWorld(true); }
const solids = [...merged, ...slots.meshes];
const seats = casinoSeats();

describe('casino seating', () => {
  it('puts every seat SEAT.gap from its table or counter edge', () => {
    for (const t of L.TABLES) for (const s of t.seats) expect(s.z - (t.z + t.d / 2)).toBeCloseTo(L.SEAT.gap, 2);
    const lip = L.BAR.counter[0].x - (L.BAR.counter[0].w + 0.25) / 2;
    for (const s of L.BAR.stools) expect(Math.abs(lip - s.x - L.SEAT.gap)).toBeLessThan(0.05);
    for (const t of L.RESTAURANT.tables) for (const s of t.seats) expect(Math.abs(s.x - t.x) - L.RESTAURANT.size / 2).toBeCloseTo(L.SEAT.gap, 2);
  });
  it('registers one seatH and has a pad of height SEAT.top under every seat', () => {
    expect(seats.every((s) => s.seatH === L.SEAT.h)).toBe(true);
    const stool = slots.meshes[3].geometry; stool.computeBoundingBox();
    expect(stool.boundingBox.max.y).toBeCloseTo(L.SEAT.top, 3);
    for (const s of seats.filter((q) => q.game !== 'slot')) {
      const top = Math.max(...bounds.filter((b) => b.min.x <= s.x && b.max.x >= s.x && b.min.z <= s.z && b.max.z >= s.z && b.max.y > s.floor + 0.1 && b.max.y < s.floor + 0.65).map((b) => b.max.y - s.floor));
      expect(top, `${s.game} ${s.ref}`).toBeCloseTo(L.SEAT.top, 3);
    }
  });
  it('matches the seated puppet: it rests on the pad and its legs reach under 0.95 m', () => {
    const p = new Puppet('miner', mat, 0); p.animate(10, 'sit', 0, true); p.root.updateMatrixWorld(true); p.body.skeleton.update();
    const v = new THREE.Vector3(), pos = p.body.geometry.attributes.position; let low = 9, reach = 0;
    for (let i = 0; i < pos.count; i++) { p.body.getVertexPosition(i, v).applyMatrix4(p.body.matrixWorld); if (Math.abs(v.z) < 0.18) low = Math.min(low, v.y); reach = Math.max(reach, v.z); }
    expect(Math.abs(low + (L.SEAT.h - 0.5) - L.SEAT.top)).toBeLessThan(0.06);
    expect(reach).toBeGreaterThan(0.8); expect(reach).toBeLessThan(0.95);
  });
  it('leaves the outstretched legs free of pedestals, cabinets, counters and tables', () => {
    const ray = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3(), bad = new Set();
    for (const s of seats) {
      d.set(Math.sin(s.h), 0, Math.cos(s.h));
      for (const side of [-0.11, 0.11]) for (const y of [0.43, 0.54]) {
        o.set(s.x + Math.cos(s.h) * side + d.x * 0.22, s.floor + y, s.z - Math.sin(s.h) * side + d.z * 0.22);
        ray.set(o, d); ray.far = 0.89 - 0.22;
        if (ray.intersectObjects(solids, false).length) bad.add(`${s.game} ${s.ref}`);
      }
    }
    expect([...bad]).toEqual([]);
  }, 60000);
});

describe('stair openings', () => {
  const rects = L.HOLES.map((h) => { const a = L.at(h.x0, h.z0), b = L.at(h.x1, h.z1); return { y: L.floorY(h.level), x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z) }; });
  const over = (r, x0, x1, z0, z1) => x0 < r.x1 && x1 > r.x0 && z0 < r.z1 && z1 > r.z0;
  it('no fixture or collider hangs over a hole', () => {
    for (const r of rects) {
      expect(bounds.filter((b) => b.max.y > r.y && b.min.y < r.y + 2.5 && over(r, b.min.x, b.max.x, b.min.z, b.max.z))).toEqual([]);
      expect(boxes.filter((b) => { const c = Math.abs(Math.cos(b.rot)), s = Math.abs(Math.sin(b.rot)), ex = b.hx * c + b.hz * s, ez = b.hx * s + b.hz * c; return b.y1 > r.y && b.y0 < r.y + 2.5 && over(r, b.x - ex, b.x + ex, b.z - ez, b.z + ez); })).toEqual([]);
    }
  });
  it('no seat or people anchor is over a hole', () => {
    const people = [...L.NPC_SPAWNS, ...L.WAITRESS_ROUTES.flatMap((w) => w.pts.map((p) => ({ ...p, level: w.level }))), ...L.TABLES.map((t) => ({ ...t.dealer, level: t.level }))];
    const anchors = [...seats.map((s) => ({ ...L.local(s.x, s.z), y: s.floor })), ...people.map((a) => ({ ...a, y: L.anchorY(a) }))];
    for (const a of anchors) for (const h of L.HOLES) if (Math.abs(L.floorY(h.level) - a.y) < 0.1) expect(a.x > h.x0 - 0.5 && a.x < h.x1 + 0.5 && a.z > h.z0 - 0.5 && a.z < h.z1 + 0.5, `${a.x},${a.z}`).toBe(false);
  });
});
