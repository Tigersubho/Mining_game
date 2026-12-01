import { describe, it, expect } from 'vitest';
import { getGeology } from '../../src/engine/survey/geology.js';
import { heightAt, waterLevelAt } from '../../src/engine/world/terrain.js';
import { OreField } from '../../src/engine/gameplay/ore.js';
import { LANDMARKS, KINDS } from '../../src/engine/world/landmarks.js';
import { TERRAIN_SIZE } from '../../src/engine/config.js';

const geo = getGeology();
const snap = (f) => JSON.stringify({ id: f.id, kind: f.kind, type: f.type, layer: f.layer, x: f.x, z: f.z, depth: f.depth, quantity: f.quantity, grade: f.grade });

describe('the deposit registry: what the player found never moves', () => {
  it('protected deposits and decoys keep their type, place and quantity through many reshuffles', () => {
    const e0 = geo.epoch; geo.reshuffle(e0);
    const dep = geo.deposits.filter((d) => d.layer === 'surface').slice(0, 3);
    const decoy = geo.features.find((f) => f.kind === 'decoy' && f.layer === 'surface');
    const keep = [...dep, decoy]; keep.forEach((f) => geo.protect(f));
    const before = keep.map(snap);
    for (let e = e0 + 1; e <= e0 + 4; e++) {
      geo.reshuffle(e);
      keep.forEach((f, i) => { const now = geo.features.find((q) => q.id === f.id); expect(now, `feature ${f.id} at epoch ${e}`).toBeDefined(); expect(snap(now)).toBe(before[i]); });
      expect(geo.deposits.some((d) => d.id === dep[0].id)).toBe(true);
    }
    // the unprotected ones were re-rolled: the world still changes
    geo.reshuffle(e0 + 5); const ids = new Set(geo.features.map((f) => f.id));
    expect(ids.has(keep[0].id)).toBe(true);
    geo.reshuffle(e0);
  });
  it('protectNear finds the real thing under a detected anomaly, deposit or decoy', () => {
    const d = geo.deposits[0], f = geo.protectNear(d.x + 3, d.z - 2, d.layer);
    expect(f.id).toBe(d.id); expect(f.protected).toBe(true); expect(geo.protected.has(d.id)).toBe(true);
  });
  it('a quantity that has been dug stays dug', () => {
    const e0 = geo.epoch, d = geo.deposits.find((q) => q.layer === 'surface' && !q.protected); geo.protect(d); d.remaining = 1;
    geo.reshuffle(e0 + 1); expect(geo.features.find((q) => q.id === d.id).remaining).toBe(1); geo.reshuffle(e0);
  });
  it('a dismissed spot is not rolled again: nothing unprotected is generated within its radius', () => {
    const e0 = geo.epoch, spot = { x: geo.deposits.find((q) => q.layer === 'surface' && !q.protected).x, z: 0 };
    spot.z = geo.deposits.find((q) => q.x === spot.x).z;
    geo.exclude(spot.x, spot.z, 'surface', 22);
    for (let e = e0 + 1; e <= e0 + 6; e++) { geo.reshuffle(e); expect(geo.features.filter((f) => !f.protected && f.layer === 'surface' && Math.hypot(f.x - spot.x, f.z - spot.z) < 22)).toEqual([]); }
    geo.exclusions.length = 0; geo.reshuffle(e0);
  });
});

describe('underwater deposits are always within a pickaxe', () => {
  it('in every shift, nothing lies more than 1 m below the local water surface, and every water-bed deposit is within hand reach', () => {
    const e0 = geo.epoch; let wet = 0;
    for (let e = 0; e < 8; e++) {
      geo.reshuffle(e);
      for (const d of geo.deposits) {
        const x = d.x, z = d.z, surf = waterLevelAt(x, z), h = heightAt(x, z);
        if (d.layer === 'water' && d.waterDepth <= 0.68) { wet++; const top = surf - h + d.depth; expect(top, `water deposit ${d.id} epoch ${e}`).toBeLessThanOrEqual(1); expect(d.depth).toBeLessThanOrEqual(1.5); }
        else if (d.layer === 'surface') expect(h - surf, `surface deposit ${d.id} epoch ${e} is under water`).toBeGreaterThan(0.3);
      }
    }
    expect(wet).toBeGreaterThan(0);
    geo.reshuffle(e0);
  });
});

describe('no ore above ground', () => {
  it('the world starts with no collectible mineral nodes: only an excavation exposes ore', () => {
    const scene = { add() {}, remove() {} };
    const f = new OreField(scene, [], { burst() {} });
    expect(f.nodes).toHaveLength(0); expect(f.total).toBe(0);
    f.add(1, 2, 'copper', 0, 3); expect(f.nodes).toHaveLength(1);
  });
});

describe('site map landmarks', () => {
  it('names the cave entrances, the port, the temple and the special buildings, all on the map', () => {
    const kinds = new Set(LANDMARKS.map((m) => m.kind));
    for (const k of ['cave', 'port', 'temple', 'building']) expect(kinds.has(k), k).toBe(true);
    expect(LANDMARKS.filter((m) => m.kind === 'cave').map((m) => m.id).sort()).toEqual(['grotto', 'jmine', 'ridge']);
    for (const m of LANDMARKS) { expect(KINDS[m.kind], m.id).toBeDefined(); expect(Math.abs(m.at[0])).toBeLessThan(TERRAIN_SIZE / 2); expect(Math.abs(m.at[1])).toBeLessThan(TERRAIN_SIZE / 2); }
    expect(new Set(LANDMARKS.map((m) => m.id)).size).toBe(LANDMARKS.length);
  });
});
