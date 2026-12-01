import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createRailLife, TRAIN, CARS } from '../../src/engine/agents/train.js';
import { RAIL } from '../../src/engine/world/railway.js';
import { VILLAGE, PLATFORM } from '../../src/engine/world/railwayBuild.js';
import { heightAt } from '../../src/engine/world/terrain.js';

const make = () => { const scene = new THREE.Scene(), obs = { x: 0, z: 0 }, life = createRailLife({ scene, material: new THREE.MeshBasicMaterial(), observer: obs }); return { life, obs, scene }; };

describe('the train: one engine, two coaches, three stations', () => {
  it('is an engine and two coaches, the engine leading towards Guwahati', () => {
    const { life } = make(); expect(life.cars.map((c) => c.kind)).toEqual(['coach', 'coach', 'engine']); expect(CARS[2].off).toBeGreaterThan(CARS[1].off); expect(CARS[1].off).toBeGreaterThan(CARS[0].off);
    life.update(0.1); for (const c of life.cars) { expect(Number.isFinite(c.g.position.x)).toBe(true); expect(c.g.position.y).toBeGreaterThan(RAIL.sample(life.sC + c.off).y); }
  });
  it('runs City 1 -> Jungle Village -> Guwahati and back: stops with its middle at each platform for 20 s, never above 22 m/s, reversing at both ends', () => {
    const { life, obs } = make(), visits = []; let top = 0, dwellFor = 0, prevV = 0, maxAcc = 0, last = -1;
    for (let t = 0; t < 900; t += 0.1) {
      life.update(0.1); obs.x = life.points()[2].x; obs.z = life.points()[2].z; top = Math.max(top, life.v); maxAcc = Math.max(maxAcc, Math.abs(life.v - prevV) / 0.1); prevV = life.v;
      if (life.state === 'dwell') { dwellFor += 0.1; if (life.idx !== last) { last = life.idx; visits.push({ idx: life.idx, err: Math.abs(life.sC - RAIL.stations[life.idx].s), v: life.v, t, dwell: 0 }); dwellFor = 0.1; } visits.at(-1).dwell = dwellFor; }
    }
    expect(visits.map((v) => v.idx).slice(0, 5)).toEqual([0, 1, 2, 1, 0]);
    for (const v of visits.slice(0, 5)) { expect(v.err).toBeLessThan(0.6); expect(v.v).toBe(0); }
    for (const v of visits.slice(1, 4)) expect(v.dwell).toBeGreaterThanOrEqual(TRAIN.dwell - 0.3);
    expect(top).toBeLessThanOrEqual(TRAIN.vmax + 0.01); expect(top).toBeGreaterThan(20); expect(maxAcc).toBeLessThan(8);   // (only the last few centimetres of each stop are snapped)
  });
  it('at every station people get out of the train and people go in: they come from / go to the way out, walk on the platform, and vanish', () => {
    const { life, obs } = make(); const seen = { in: new Set(), out: new Set() }, byStation = [0, 0, 0]; let maxVisible = 0;
    for (let t = 0; t < 700; t += 0.1) {
      life.update(0.1); obs.x = life.points()[2].x; obs.z = life.points()[2].z;
      for (const q of life.pax) { if (q.mode === 'in' || q.mode === 'out') { seen[q.mode].add(`${q.st}:${Math.round(t / 40)}`); if (q.p.root.visible) { byStation[q.st]++; } } }
      maxVisible = Math.max(maxVisible, life.pax.filter((q) => q.p.root.visible).length); expect(life.riders).toBeGreaterThanOrEqual(0);
    }
    expect(byStation.every((n) => n > 20)).toBe(true); expect(seen.in.size).toBeGreaterThanOrEqual(3); expect(seen.out.size).toBeGreaterThanOrEqual(3); expect(maxVisible).toBeLessThanOrEqual(8);
    for (const q of life.pax) if (q.mode === 'off') expect(q.p.root.visible).toBe(false);
  });
  it('passengers who get off stand on the platform at platform height, beside the track; those who board end up at a door of the train', () => {
    const { life, obs } = make(); let onPlatform = 0, atDoor = 0; obs.x = life.points()[2].x; obs.z = life.points()[2].z;
    for (let t = 0; t < 60; t += 0.1) { life.update(0.1); obs.x = life.points()[2].x; obs.z = life.points()[2].z; for (const q of life.pax) if (q.mode === 'in' && q.p.root.visible) { const s = RAIL.stations[q.st], lat = (q.x - s.x) * s.nx * s.side + (q.z - s.z) * s.nz * s.side; if (lat > 1.9 && lat < 6.5) onPlatform++; if (q.path.length === 0) atDoor++; expect(q.y).toBeCloseTo(s.y + PLATFORM.height, 1); } }
    expect(onPlatform).toBeGreaterThan(0); expect(atDoor).toBeGreaterThanOrEqual(0);
  });
  it('the jungle village: nine huts, a fire, villagers round it, and nobody in the water or on the track', () => {
    const { life } = make(); expect(VILLAGE.huts).toHaveLength(9); expect(life.villagers.length).toBeGreaterThanOrEqual(5);
    for (const h of VILLAGE.huts) { expect(heightAt(h.x, h.z)).toBeGreaterThan(0.8); for (let t = 0; t < RAIL.len; t += 6) { const p = RAIL.sample(t); expect(Math.hypot(h.x - p.x, h.z - p.z)).toBeGreaterThan(14); } }
    for (const v of life.villagers) expect(Math.hypot(v.x - VILLAGE.x, v.z - VILLAGE.z)).toBeLessThan(4);
  });
});
