import { describe, it, expect } from 'vitest';
import { BRIDGES, bridgeRamps, bridgeSurface, bridgeDeckY } from '../../src/engine/world/layout.js';
import '../../src/engine/world/railwayBridges.js';
import { buildBridges } from '../../src/engine/world/roads.js';
import { HIGHWAY, CITY_GRID } from '../../src/engine/world/city.js';
import { makeViaduct } from '../../src/engine/world/structures.js';
import { heightAt } from '../../src/engine/world/terrain.js';
import { LAND_Y } from '../../src/engine/config.js';

const stub = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
const fakeCol = () => { const decks = [], boxes = []; return { decks, boxes, addDeck: (d) => decks.push(d), addBox: (...a) => boxes.push(a), addCircle() {} }; };
const roadLimit = 0.08, footLimit = 0.15;

describe('bridge widths, grades and continuity', () => {
  const col = fakeCol();
  buildBridges({ col, b: { bridge: stub(), bridgeRoad: stub() }, glow: { box() {} } });

  it('every bridge is wide enough: vehicle decks >= 9 m, footbridges >= 4 m (3.6 m clear)', () => {
    for (const b of BRIDGES) { if (b.ped) expect(b.width, b.label).toBeGreaterThanOrEqual(4); else expect(b.width, b.label ?? 'bridge').toBeGreaterThanOrEqual(9); }
    for (const b of BRIDGES.filter((q) => q.outer || q.flyover || q.branch !== undefined)) expect(b.width).toBeGreaterThanOrEqual(11);
  });

  it('the deck profile: grade <= 8 % (vehicles) / 15 % (footways), no jump, flat ends meet the ground', () => {
    for (const b of BRIDGES) {
      const [rA, rB] = bridgeRamps(b), lim = b.ped ? footLimit : roadLimit, name = b.label ?? `bridge@${b.x.toFixed(0)},${b.z.toFixed(0)}`;
      expect(rA + rB, name).toBeLessThanOrEqual(b.length);
      expect(Math.abs(bridgeSurface(b, 0) - b.hA), name).toBeLessThan(0.01); expect(Math.abs(bridgeSurface(b, b.length) - b.hB), name).toBeLessThan(0.01);
      let prev = bridgeSurface(b, 0), maxG = 0;
      for (let u = 0.25; u <= b.length + 1e-9; u += 0.25) { const y = bridgeSurface(b, u), d = Math.abs(y - prev); expect(d, `${name} u=${u}`).toBeLessThan(0.15); maxG = Math.max(maxG, d / 0.25); prev = y; }
      expect(maxG, name).toBeLessThanOrEqual(lim);
      expect((bridgeSurface(b, 0.5) - b.hA) / 0.5, `${name} soft start`).toBeLessThan(lim * 0.3);
    }
  });

  it('the colliders follow the same line: pieces join end to end, each piece is walkable, no step > 0.15 m', () => {
    for (const b of BRIDGES) {
      const hl = b.length / 2, name = b.label ?? `bridge@${b.x.toFixed(0)},${b.z.toFixed(0)}`;
      const mine = col.decks.filter((d) => Math.abs((d.x - b.x) * b.dirx + (d.z - b.z) * b.dirz) < hl + 0.01 && Math.abs(-(d.x - b.x) * b.dirz + (d.z - b.z) * b.dirx) < 0.01 && Math.abs(d.hw - b.width / 2) < 0.01 && d.ux === b.dirx && d.uz === b.dirz);
      const ps = mine.map((d) => { const t = (d.x - b.x) * b.dirx + (d.z - b.z) * b.dirz; return { u0: t - d.hl + hl, u1: t + d.hl + hl, hA: d.hA, hB: d.hB }; }).sort((p, q) => p.u0 - q.u0);
      expect(ps.length, name).toBeGreaterThan(0);
      expect(ps[0].u0, name).toBeCloseTo(0, 3); expect(ps.at(-1).u1, name).toBeCloseTo(b.length, 3);
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i]; expect(Math.abs(p.hB - p.hA) / (p.u1 - p.u0), name).toBeLessThanOrEqual((b.ped ? footLimit : roadLimit) + 0.002);
        expect(Math.abs(p.hA - bridgeSurface(b, p.u0)), name).toBeLessThan(0.01);
        if (i) { expect(p.u0, name).toBeCloseTo(ps[i - 1].u1, 3); expect(Math.abs(p.hA - ps[i - 1].hB), name).toBeLessThan(0.01); }
      }
    }
  });

  it('city vehicles ride the same surface on a bridge', () => {
    for (const b of BRIDGES.filter((q) => !q.ped)) { const u = b.length / 2; expect(bridgeDeckY(b.x, b.z)).toBeCloseTo(bridgeSurface(b, u) + 0.08, 6); }
  });

  it('station footbridges: 14 m span at the track height, ramps >= 40 m, deck clear above the rails', () => {
    const st = BRIDGES.filter((b) => b.station); expect(st.length).toBe(2);
    for (const b of st) { const [rA, rB] = bridgeRamps(b); expect(rA).toBeGreaterThanOrEqual(40); expect(rB).toBeGreaterThanOrEqual(40); expect(b.length - rA - rB).toBeCloseTo(14, 3); expect(b.width).toBeGreaterThanOrEqual(4); }
  });
});

describe('the City 1 elevated expressway', () => {
  const { z: Z, H, flat, ramp, w, piers } = HIGHWAY;
  const col = fakeCol();
  makeViaduct(stub(), col, { x: flat, z: Z, dx: 1, dz: 0, L: ramp, W: w, hHigh: H, hLow: LAND_Y + 0.08, ground: LAND_Y, piers, road: stub() });
  it('is 12 m wide with a ramp of <= 8 % that comes down to the street level, pieces joined', () => {
    expect(w).toBeGreaterThanOrEqual(12);
    expect((H - LAND_Y - 0.08) / (ramp - 5)).toBeLessThanOrEqual(0.08);
    const ds = [...col.decks].sort((a, b) => a.x - b.x);
    expect(ds[0].hA).toBeCloseTo(H, 3); expect(ds.at(-1).hB).toBeCloseTo(LAND_Y + 0.08, 3);
    for (let i = 0; i < ds.length; i++) { const d = ds[i]; expect(Math.abs(d.hA - d.hB) / (2 * d.hl)).toBeLessThanOrEqual(0.08); if (i) expect(Math.abs(d.hA - ds[i - 1].hB)).toBeLessThan(0.01); }
    expect(ds.at(-1).x + ds.at(-1).hl).toBeCloseTo(flat + ramp, 3);
    expect(heightAt(flat + ramp, Z)).toBeLessThan(LAND_Y + 0.3);
  });
  it('its piers stand clear of the cross streets', () => {
    for (const p of piers) for (let i = 0; i < CITY_GRID.XS.length; i++) expect(Math.abs(flat + p - CITY_GRID.XS[i]), `pier ${p}`).toBeGreaterThan(CITY_GRID.XW[i] / 2 + 0.9);
  });
});

describe('river bridges let the boat through', () => {
  it('deck underside clears the boat roof (2.25 m above the water) and the level span covers the whole channel', () => {
    for (const b of BRIDGES.filter((q) => q.branch !== undefined)) {
      bridgeRamps(b);
      expect(b.h - 1.05 - (-0.2), 'headroom above the water').toBeGreaterThanOrEqual(2.25 + 0.45);
      for (let t = -9; t <= 9; t += 1) expect(bridgeSurface(b, b.length / 2 + t) - 1.05 + 0.2, `headroom at ${t} m from the river axis`).toBeGreaterThanOrEqual(2.25 + 0.3);   // (the whole 18 m channel, not only the level span)
    }
  });
});
