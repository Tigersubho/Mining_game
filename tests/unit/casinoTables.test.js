import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Batch } from '../../src/engine/world/batch.js';
import { buildCasinoTables } from '../../src/engine/world/casinoTables.js';
import * as L from '../../src/engine/world/casinoLayout.js';

const tris = (b) => b.geos.reduce((n, g) => n + g.attributes.position.count / 3, 0);

describe('casino table fixtures', () => {
  const boxes = [], added = [], B = new Batch(), G = new Batch();
  const ctx = { scene: { add: (o) => added.push(o) }, col: { addBox: (...a) => boxes.push(a) }, b: { casino: B }, glow: G, propMat: new THREE.MeshBasicMaterial() };
  const out = buildCasinoTables(ctx);

  it('returns seats, dealers and wheels in world coordinates', () => {
    expect(out.dealerSpots.length).toBe(L.TABLES.length);
    expect(out.seats.length).toBe(L.TABLES.reduce((n, t) => n + t.seats.length, 0));
    expect(out.wheels.length).toBe(L.TABLES.filter((t) => t.kind === 'roulette').length);
    expect(boxes.length).toBe(L.TABLES.length);
    for (const p of [...out.seats, ...out.dealerSpots]) {
      const q = L.local(p.x, p.z);
      expect(q.x).toBeGreaterThan(L.PODIUM.x0); expect(q.x).toBeLessThan(L.PODIUM.x1);
      expect(q.z).toBeGreaterThan(L.PODIUM.z0); expect(q.z).toBeLessThan(L.PODIUM.z1);
    }
    for (const s of out.seats) expect(s.y).toBeCloseTo(L.floorY(L.TABLES.find((t) => t.id === s.tableId).level) + L.SEAT.top);
  });
  it('keeps seats 0.45 m apart', () => {
    for (let i = 0; i < out.seats.length; i++) for (let j = i + 1; j < out.seats.length; j++) {
      const a = out.seats[i], b = out.seats[j];
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.45);
    }
  });
  it('stays under 1500 triangles per table and spins the wheels', () => {
    const rotorTris = out.wheels.reduce((n, w) => n + w.rotor.children[0].geometry.attributes.position.count / 3, 0);
    expect((tris(B) + tris(G) + rotorTris) / L.TABLES.length).toBeLessThan(1500);
    const w = out.wheels[0]; w.spinning = true; out.update(1); expect(w.rotor.rotation.y).toBeGreaterThan(0);
  });
});
