import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Batch } from '../../src/engine/world/batch.js';
import { heightAt, waterLevelAt, riverS, outOfWorld } from '../../src/engine/world/terrain.js';
import { nearRoad, ROUTES } from '../../src/engine/world/layout.js';
import { nearKeepOut } from '../../src/engine/world/keepout.js';
import { PADS } from '../../src/engine/config.js';
import { GRADE, rampGrade } from '../../src/engine/world/bridgeProfile.js';
import { buildCasino } from '../../src/engine/world/casino.js';
import { createPhysics } from '../../src/engine/world/physics.js';
import { Motor } from '../../src/engine/player/motor.js';
import { regionName } from '../../src/engine/world/terrain.js';
import * as L from '../../src/engine/world/casinoLayout.js';

if (typeof document === 'undefined') { const noop = () => {}, c2d = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : noop), set: () => true }); globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => c2d, style: {} }) }; }

const { CASINO, BUILDING, PODIUM, FLOOR } = L;
const inRect = (p, r, m = 0) => p.x >= r.x0 + m && p.x <= r.x1 - m && p.z >= r.z0 + m && p.z <= r.z1 - m;

describe('casino site', () => {
  it('is dry, flat and clear of roads, with a pad and a keep-out registered', () => {
    expect(PADS.some((p) => p.x === CASINO.x && p.z === CASINO.z && p.h === CASINO.y)).toBe(true);
    expect(nearKeepOut(CASINO.x, CASINO.z)).toBe(true);
    for (let a = -80; a <= 80; a += 20) for (let b = -72; b <= 54; b += 18) {   // (the portal road touches the front edge)
      const p = L.at(a, b);
      expect(Math.abs(heightAt(p.x, p.z) - CASINO.y)).toBeLessThan(0.05);
      expect(heightAt(p.x, p.z)).toBeGreaterThan(waterLevelAt(p.x, p.z) + 1);
      expect(riverS(p.x, p.z)).toBeGreaterThan(15);
      expect(nearRoad(p.x, p.z)).toBeGreaterThan(5);
      expect(outOfWorld(p.x, p.z, -40)).toBe(false);
    }
  });
  it('has an access road that joins the City 2 ring road and ends at the portal', () => {
    const r = ROUTES.find((q) => q.id === L.ROAD.id), ring = ROUTES.find((q) => q.id === 'city2-ring');
    expect(r).toBeTruthy();
    let d = Infinity;
    for (let i = 0; i < ring.samples.length; i += 2) d = Math.min(d, Math.hypot(ring.samples[i] - r.pts[0][0], ring.samples[i + 1] - r.pts[0][1]));
    expect(d).toBeLessThan(4);
    const e = r.pts.at(-1), portal = L.at(L.PORTAL.x, L.PORTAL.z);
    expect(Math.hypot(e[0] - portal.x, e[1] - portal.z)).toBeLessThan(2);
    for (const [x, z] of r.pts) expect(Math.abs(heightAt(x, z) - CASINO.y)).toBeLessThan(0.1);
  });
  it('has a car ramp within the road grade limit, flat ground at its foot', () => {
    expect(rampGrade(L.RAMP.length, FLOOR.ground - FLOOR.park)).toBeLessThanOrEqual(GRADE.road);
    const b = L.at(L.RAMP.x, L.RAMP.zBottom), t = L.at(L.RAMP.x, L.RAMP.zTop);
    expect(Math.abs(heightAt(b.x, b.z) - CASINO.y)).toBeLessThan(0.1);
    expect(L.RAMP.zBottom - L.RAMP.zTop).toBe(L.RAMP.length);
    expect(t.x - b.x).toBe(L.RAMP.length);                    // climbs towards world +x: the deck collider direction used by casino.js
  });
  it('local <-> world frames invert', () => { const p = L.at(12.5, -33), q = L.local(p.x, p.z); expect(q.x).toBeCloseTo(12.5); expect(q.z).toBeCloseTo(-33); });
});

describe('casino anchors', () => {
  it('has the requested counts', () => {
    const n = (k) => L.TABLES.filter((t) => t.kind === k).length;
    expect([n('roulette'), n('blackjack'), n('poker')]).toEqual([6, 12, 4]);
    expect(L.SLOTS.length).toBe(120);
    expect(L.PARKING.forecourtSlots.length).toBe(12);
    expect(L.PARKING.lotSlots.length).toBe(80);
    expect(L.BAR.stools.length).toBeGreaterThanOrEqual(20);
    for (const id of ['stair-A', 'stair-B', 'stair-P']) expect(L.STAIRS.some((s) => s.id === id)).toBe(true);
  });
  it('keeps every anchor inside its room and floor', () => {
    const room = (id) => L.ROOMS.find((r) => r.id === id);
    for (const t of L.TABLES) for (const p of [t, t.dealer, ...t.seats]) expect(inRect(p, room(t.level === 'first' ? 'highlimit' : 'gaming'), 0.8), t.id).toBe(true);
    for (const s of L.SLOTS) for (const p of [s, s.stool]) expect(inRect(p, room('gaming'), 0.8), s.id).toBe(true);
    for (const p of [...L.BAR.stools, ...L.BAR.bartenders, ...L.BAR.counter.flatMap((c) => [{ x: c.x, z: c.z0 }, { x: c.x, z: c.z1 }])]) expect(inRect(p, room('bar'), 0.3)).toBe(true);
    for (const p of [...L.STAGE.dancerSpots, L.STAGE.djBooth, L.DANCE_FLOOR, ...L.BOOTHS.flatMap((b) => [...b.seats, b.dancer])]) expect(inRect(p, room('nightclub'), 0.8)).toBe(true);
    for (const p of L.PARKING.lotSlots) expect(inRect(p, PODIUM, 2)).toBe(true);
    for (const p of L.PARKING.forecourtSlots) expect(inRect(p, { x0: PODIUM.x0, x1: PODIUM.x1, z0: BUILDING.z1, z1: PODIUM.z1 }, 2)).toBe(true);
    for (const n of L.NPC_SPAWNS) expect(inRect(n, BUILDING, 1)).toBe(true);
  });
  it('has no overlaps between tables, slots, bar, stage, booths, columns and bays', () => {
    const items = [];
    const add = (id, level, x, z, hw, hd) => items.push({ id, level, x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd });
    for (const t of L.TABLES) { add(t.id, t.level, t.x, t.z, t.w / 2, t.d / 2); t.seats.forEach((s, i) => add(`${t.id}s${i}`, t.level, s.x, s.z, 0.25, 0.25)); }
    for (const s of L.SLOTS) { add(s.id, 'ground', s.x, s.z, 0.45, 0.4); add(`${s.id}st`, 'ground', s.stool.x, s.stool.z, 0.25, 0.25); }
    for (const c of L.BAR.counter) add(c.id, 'ground', c.x, (c.z0 + c.z1) / 2, c.w / 2, (c.z1 - c.z0) / 2);
    L.BAR.stools.forEach((s) => add(s.id, 'ground', s.x, s.z, 0.25, 0.25));
    L.BAR.bartenders.forEach((s) => add(s.id, 'ground', s.x, s.z, 0.3, 0.3));
    add('stage', 'first', L.STAGE.x, L.STAGE.z, L.STAGE.w / 2, L.STAGE.d / 2); add('dj', 'first', L.STAGE.djBooth.x, L.STAGE.djBooth.z, 2.5, 1.1);
    for (const b of L.BOOTHS) add(b.id, 'first', b.x, b.z, b.d / 2, b.w / 2 + 0.5);
    for (const c of L.COLUMNS) { add(c.id, 'ground', c.x, c.z, 0.45, 0.45); add(`${c.id}f`, 'first', c.x, c.z, 0.45, 0.45); }
    for (const c of L.PILLARS) add(c.id, 'park', c.x, c.z, 0.4, 0.4);
    for (const s of L.PARKING.lotSlots) add(s.id, 'park', s.x, s.z, 0.9, 2.4);
    const bad = [];
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (a.level === b.level && a.x0 < b.x1 - 1e-6 && a.x1 > b.x0 + 1e-6 && a.z0 < b.z1 - 1e-6 && a.z1 > b.z0 + 1e-6) bad.push(`${a.id}~${b.id}`);
    }
    expect(bad).toEqual([]);
  });
  it('keeps doors wide enough for the player and exits on the outer wall', () => {
    for (const d of L.DOORS) expect(d.w).toBeGreaterThanOrEqual(2.4);
    expect(L.ENTRANCES.length).toBe(3);
    for (const e of L.EXITS) expect(Math.abs(e.x) === 70 || e.z === 28).toBe(true);
  });
});

describe('casino build', () => {
  it('builds the shell with colliders, lights, signs and open doorways', () => {
    const counts = { box: 0, circle: 0, deck: 0 }, boxes = [];
    const col = { addBox: (x, z, hx, hz, rot, y0, y1) => { counts.box++; boxes.push({ x, z, hx, hz, y0, y1 }); }, addCircle: () => counts.circle++, addDeck: () => counts.deck++ };
    const lamps = [], added = [], mk = () => new Batch();
    const ctx = { scene: { add: (o) => added.push(o) }, col, b: { casino: mk() }, glow: Object.assign(mk(), { lamps: { add: (l) => lamps.push(l) } }), shop: mk(), propMat: new THREE.MeshBasicMaterial(), interior: (x, z, r) => ({ B: mk(), G: mk(), x, z, r }) };
    buildCasino(ctx);
    expect(counts.deck).toBeGreaterThanOrEqual(18);
    expect(counts.box).toBeGreaterThan(150);
    expect(lamps.length).toBeGreaterThan(30);
    expect(added.length).toBeGreaterThanOrEqual(8);                 // facade, parking, cashier, portal, ramp and car park signs
    const solidAt = (lx, lz, y) => { const p = L.at(lx, lz); return boxes.some((b) => Math.abs(b.x - p.x) < b.hx && Math.abs(b.z - p.z) < b.hz && b.y0 <= y && b.y1 >= y); };
    expect(solidAt(0, 28, FLOOR.ground + 1)).toBe(false);          // middle front door
    expect(solidAt(L.PORTAL.x, L.PORTAL.z, FLOOR.park + 1.5)).toBe(false);   // car park portal
    expect(solidAt(L.RAMP.x, L.RAMP.zTop, FLOOR.ground + 0.5)).toBe(false);  // ramp mouth
    expect(solidAt(30, 28, FLOOR.ground + 1)).toBe(true);           // wall between doors
  });
});

const mockCtx = (col) => { const mk = () => new Batch(); return { scene: { add: () => {} }, col, b: { casino: mk() }, glow: Object.assign(mk(), { lamps: { add: () => {} } }), shop: mk(), propMat: new THREE.MeshStandardMaterial(), interior: () => ({ B: mk(), G: mk() }) }; };

describe('casino shell fixes', () => {
  it('names the HUD zone on the casino site only', () => {
    for (const [x, z] of [[0, 0], [0, 50], [-44, 120], [46, 60]]) { const p = L.at(x, z); expect(regionName(p.x, p.z)).toBe('Golden River Casino'); }
    const out = L.at(0, 160); expect(regionName(out.x, out.z)).not.toBe('Golden River Casino');
  });
  it('centres the side cornice on the building', () => {
    const ctx = mockCtx({ addBox() {}, addCircle() {}, addDeck() {} });
    buildCasino(ctx);
    const sides = ctx.b.casino.geos.map((g) => { g.computeBoundingBox(); return g.boundingBox; }).filter((q) => Math.abs(q.min.y - FLOOR.parapet) < 0.01 && q.max.x - q.min.x > 80);
    expect(sides.length).toBe(2);
    for (const q of sides) expect(L.local((q.min.x + q.max.x) / 2, q.min.z).z).toBeCloseTo((BUILDING.z0 + BUILDING.z1) / 2, 1);
  });
  it('rails every stair opening while all three stairs stay walkable (real physics)', async () => {
    const P = await createPhysics();
    buildCasino(mockCtx(P.col));
    P.col.addBox(CASINO.x, CASINO.z, 200, 200, 0, FLOOR.park - 2, FLOOR.park);   // the terrain pad
    const m = new Motor(P);
    /** walk from local (x, z) at floor y with local velocity (vx, vz) for `sec` seconds */
    const walk = (x, z, y, vx, vz, sec) => {
      const p = L.at(x, z); m.teleport(p.x, y, p.z); P.world.step();
      for (let i = 0; i < sec * 60; i++) { m.step(1 / 60, { vx: -vz, vz: vx }); P.world.step(); }
      return { ...L.local(m.pos.x, m.pos.z), y: m.pos.y };
    };
    for (const st of L.STAIRS) {
      const up = walk(st.x, st.zb - st.dir * 0.4, FLOOR[st.from], 0, st.dir * 3, 7);
      expect(up.y, st.id).toBeCloseTo(FLOOR[st.to], 0);
      expect((up.z - st.zt) * st.dir, st.id).toBeGreaterThan(1);                  // walked off the top
      const down = walk(st.x, st.zt + st.dir * 1.2, FLOOR[st.to], 0, -st.dir * 3, 7);
      expect(down.y, st.id).toBeCloseTo(FLOOR[st.from], 0);
    }
    for (const h of L.HOLES) {
      const y = FLOOR[h.level], st = L.STAIRS.find((s) => s.x > h.x0 && s.x < h.x1), zm = (h.z0 + h.z1) / 2;
      for (const [x, vx] of [[h.x0 - 1, 3], [h.x1 + 1, -3]]) expect(walk(x, zm, y, vx, 0, 1.5).y, `${st.id} side`).toBeCloseTo(y, 1);
      const end = st.dir < 0 ? h.z1 : h.z0;                                        // the closed end, walked at from outside (0.55 m: short of the lobby wall)
      expect(walk(st.x, end - st.dir * 0.55, y, 0, st.dir * 3, 1.5).y, `${st.id} end`).toBeCloseTo(y, 1);
    }
  });
});
