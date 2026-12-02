import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { createCasinoNpcs, CASINO_NPC_CAP, NEAR, HIDE, MAX_DRAWN, SAME_FLOOR, SECURITY_ROUTES, WAITRESS_LOOPS, WANDER_X, WANDER_Z } from '../../src/engine/agents/casinoNpcs.js';
import * as L from '../../src/engine/world/casinoLayout.js';
import { casinoSeats } from '../../src/engine/world/casinoSeats.js';
import { Batch } from '../../src/engine/world/batch.js';
import { buildCasino } from '../../src/engine/world/casino.js';
import { buildCasinoTables } from '../../src/engine/world/casinoTables.js';
import { buildCasinoSlots } from '../../src/engine/world/casinoSlots.js';
import { buildCasinoBar } from '../../src/engine/world/casinoBar.js';
import { buildCasinoClub } from '../../src/engine/world/casinoClub.js';
import { buildCasinoEntrance } from '../../src/engine/world/casinoEntrance.js';

const { CASINO, FLOOR, ROOMS, TABLES, at, local } = L;
if (typeof document === 'undefined') { const noop = () => {}, c2d = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : noop), set: () => true }); globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => c2d, style: {} }) }; }

const mat = new THREE.MeshStandardMaterial({ vertexColors: true });
const mk = (px, pz, py = FLOOR.ground) => { const scene = new THREE.Scene(), player = { pos: { x: px, y: py, z: pz } }; return { scene, player, c: createCasinoNpcs({ scene, propMat: mat, player }) }; };
const centre = at(0, -20);
const count = (c, role) => c.npcs.filter((n) => n.role === role).length;
const inRoom = (p, level) => ROOMS.some((r) => r.level === level && p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1);

// the things a walker keeps 0.9 m from, straight from the layout (independent of casinoNav's list)
const KEEP_OFF = [];
const rect = (level, name, x, z, w, d) => KEEP_OFF.push({ level, name, x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
for (const level of ['ground', 'first']) for (const c of L.COLUMNS) rect(level, c.id, c.x, c.z, 0.9, 0.9);
for (const c of L.PILLARS) rect('park', c.id, c.x, c.z, 0.8, 0.8);
for (const t of TABLES) rect(t.level, t.id, t.x, t.z, t.w, t.d);
for (const m of L.SLOTS) rect(m.level, m.id, m.x, m.z, L.SLOT.w, L.SLOT.d);
for (const c of L.BAR.counter) rect('ground', c.id, c.x, (c.z0 + c.z1) / 2, c.w, c.z1 - c.z0);
for (const t of L.RESTAURANT.tables) rect('ground', t.id, t.x, t.z, L.RESTAURANT.size, L.RESTAURANT.size);
rect('ground', 'serving-counter', L.RESTAURANT.counter.x, L.RESTAURANT.counter.z, L.RESTAURANT.counter.w, L.RESTAURANT.counter.d);
for (const [a, b] of L.HIGHLIMIT.ropePosts) rect('first', 'rope', (a.x + b.x) / 2, a.z, b.x - a.x, 0.1);
for (const h of L.HOLES) rect(h.level, 'hole', (h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2, h.x1 - h.x0, h.z1 - h.z0);
const gap = (r, x, z) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
const tooClose = (level, x, z, min = 0.9) => KEEP_OFF.find((r) => r.level === level && gap(r, x, z) < min)?.name;

// every collider of the built casino
const solids = [];
{
  const col = { addBox: (x, z, hx, hz, rot, y0, y1) => solids.push({ x, z, hx, hz, rot, y0, y1 }), addCircle: (x, z, r, y0, y1) => solids.push({ x, z, hx: r, hz: r, rot: 0, y0, y1 }), addDeck: () => {} };
  const mk = () => new Batch(), ctx = { scene: { add: () => {} }, col, b: { casino: mk() }, glow: Object.assign(mk(), { lamps: { add: () => {} } }), shop: mk(), propMat: new THREE.MeshStandardMaterial(), interior: () => ({ B: mk(), G: mk() }) };
  for (const f of [buildCasino, buildCasinoTables, buildCasinoSlots, buildCasinoBar, buildCasinoClub, buildCasinoEntrance]) f(ctx);
}
const inSolid = (x, y, z) => solids.some((q) => { if (q.y1 < y + 0.3 || q.y0 > y + 1.6) return false; const c = Math.cos(q.rot), s = Math.sin(q.rot), dx = x - q.x, dz = z - q.z; return Math.abs(dx * c + dz * s) < q.hx && Math.abs(dz * c - dx * s) < q.hz; });

describe('casino roster', () => {
  const { c } = mk(centre.x, centre.z);
  it('counts per role', () => {
    expect(CASINO_NPC_CAP).toBe(110); expect(c.npcs.length).toBe(110);
    expect(count(c, 'dealer')).toBe(16); expect(count(c, 'croupier')).toBe(6); expect(count(c, 'bartender')).toBe(4); expect(count(c, 'cashier')).toBe(3);
    expect(count(c, 'valet')).toBe(2); expect(count(c, 'doorman')).toBe(1); expect(count(c, 'securityGuard')).toBe(4); expect(count(c, 'cocktailWaitress')).toBe(4);
    expect(count(c, 'showgirl')).toBe(4); expect(count(c, 'dj')).toBe(1); expect(count(c, 'server')).toBe(1); expect(count(c, 'highRoller')).toBe(1);
    expect(c.npcs.find((n) => n.name === 'Lounge Crooner')).toBeTruthy(); expect(c.npcs.find((n) => n.name === 'High Roller')).toBeTruthy();
  });
  it('unique ids, finite valid placement on the right floor', () => {
    expect(new Set(c.npcs.map((n) => n.id)).size).toBe(c.npcs.length);
    for (const n of c.npcs) { expect(Number.isFinite(n.home.x + n.home.z + n.home.h), n.id).toBe(true); expect(Math.abs(n.y - FLOOR[n.level]), n.id).toBeLessThan(1); expect(n.name && n.job).toBeTruthy(); }
  });
  it('every poker table, the restaurant, the dance floor and the high-limit room are populated', () => {
    const on = (a, level) => c.npcs.filter((n) => n.level === level && Math.hypot(n.lx - a.x, n.lz - a.z) < 0.05);
    for (const t of TABLES.filter((q) => q.kind === 'poker')) { expect(on(t.dealer, t.level).length, t.id).toBe(1); expect(t.seats.filter((q) => on(q, t.level).length).length, t.id).toBeGreaterThanOrEqual(2); }
    expect(L.RESTAURANT.tables.flatMap((t) => t.seats).filter((q) => on(q, 'ground').length).length).toBe(6);
    expect(on(L.RESTAURANT.server, 'ground')[0]?.job).toBe('Restaurant Server');
    const clubbers = c.npcs.filter((n) => n.job === 'Club Guest'), df = L.DANCE_FLOOR;
    expect(clubbers.length).toBe(4);
    for (const n of clubbers) { expect(Math.abs(n.lx - df.x) < df.w / 2 && Math.abs(n.lz - df.z) < df.d / 2 && n.anim.startsWith('dance')).toBe(true); expect(tooClose('first', n.lx, n.lz)).toBeUndefined(); expect(clubbers.every((m) => m === n || Math.hypot(m.lx - n.lx, m.lz - n.lz) > 2)).toBe(true); }
    expect(c.npcs.filter((n) => n.job === 'High-limit Guest').length).toBe(3);
    expect(new Set(c.npcs.map((n) => `${n.level} ${n.lx.toFixed(1)} ${n.lz.toFixed(1)}`)).size).toBeGreaterThanOrEqual(c.npcs.length - 4);   // nobody stacked (walkers may start together)
  });
  it('walk routes and every wander edge keep 0.9 m off columns, fixtures and holes', () => {
    const edges = []; for (const x of WANDER_X) for (let j = 0; j < WANDER_Z.length - 1; j++) edges.push({ level: 'ground', pts: [{ x, z: WANDER_Z[j] }, { x, z: WANDER_Z[j + 1] }] });
    for (const z of WANDER_Z) for (let i = 0; i < WANDER_X.length - 1; i++) edges.push({ level: 'ground', pts: [{ x: WANDER_X[i], z }, { x: WANDER_X[i + 1], z }] });
    for (const r of [...SECURITY_ROUTES.map((pts) => ({ level: 'ground', pts })), ...WAITRESS_LOOPS, ...edges]) for (let i = 0; i < r.pts.length; i++) {
      const a = r.pts[i], b = r.pts[(i + 1) % r.pts.length], n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.05) || 1;
      expect(inRoom(a, r.level)).toBe(true);
      for (let k = 0; k <= n; k++) { const x = a.x + (b.x - a.x) * (k / n), z = a.z + (b.z - a.z) * (k / n), hit = tooClose(r.level, x, z); if (hit) throw new Error(`${hit} at ${x},${z}`); }
    }
  });
});

describe('casino walkers', () => {
  it('120 s at 30 Hz: no sample near a column or fixture, none inside a collider', () => {
    const { c } = mk(centre.x, centre.z), walkers = c.npcs.filter((n) => n.kind !== 'static'), bad = new Set(), from = walkers.map((n) => [n.lx, n.lz]), far = walkers.map(() => 0);
    expect(walkers.length).toBe(12);
    for (let i = 0; i < 3600; i++) {
      c.update(1 / 30);
      walkers.forEach((n, k) => {
        const hit = tooClose(n.level, n.lx, n.lz) ?? (inSolid(n.x, n.y, n.z) ? 'collider' : null);
        if (hit) bad.add(`${n.role} ${hit} ${n.lx.toFixed(1)},${n.lz.toFixed(1)}`);
        far[k] = Math.max(far[k], Math.hypot(n.lx - from[k][0], n.lz - from[k][1]));
      });
    }
    expect([...bad]).toEqual([]);
    expect(Math.min(...far)).toBeGreaterThan(3);                  // everyone really walks
  }, 60000);
  it('a waitress reaches every non-bar seat in time, round the columns and tables', () => {
    const { c, player } = mk(centre.x, centre.z), bad = new Set();
    for (const seat of casinoSeats().filter((q) => q.game !== 'bar')) {
      const level = Math.abs(seat.floor - FLOOR.ground) < 1 ? 'ground' : 'first', pos = { x: seat.x, y: seat.floor, z: seat.z }, from = seat.game === 'booth' ? seat.h : seat.h + Math.PI;
      Object.assign(player.pos, pos);
      expect(c.sendWaitress(pos, from)).toBe(true);
      const w = c.npcs.find((n) => n.errand?.path), end = local(pos.x + Math.sin(from) * 0.9, pos.z + Math.cos(from) * 0.9), samples = [[w.lx, w.lz]];
      let t = 0; while (!c.waitressArrived() && t < 40) { c.update(1 / 30); t += 1 / 30; samples.push([w.lx, w.lz]); }
      expect(c.waitressArrived(), seat.ref).toBe(true);
      expect(Math.hypot(w.lx - end.x, w.lz - end.z), seat.ref).toBeLessThan(0.05);
      for (const [x, z] of samples) {
        const last = Math.hypot(x - end.x, z - end.z) < 1.5;       // the final step in beside the chair is the only exception
        const hit = last ? tooClose(level, x, z, 0.01) : tooClose(level, x, z);
        if (hit) bad.add(`${seat.ref} ${hit} ${x.toFixed(1)},${z.toFixed(1)}`);
      }
      c.releaseWaitress();
    }
    expect([...bad]).toEqual([]);
  }, 120000);
});

describe('casino brains', () => {
  it('60 s of updates: finite, walkers stay in rooms', () => {
    const { c, player } = mk(centre.x, centre.z);
    for (let i = 0; i < 1800; i++) {
      c.update(1 / 30);
      for (const n of c.npcs) { if (!Number.isFinite(n.x + n.z + n.h + n.puppet.root.position.y)) throw new Error(n.id); if (n.kind !== 'static' && !inRoom({ x: n.lx, z: n.lz }, n.level)) throw new Error(`${n.id} left the rooms`); }
    }
    expect(c.npcs.some((n) => n.puppet.root.visible)).toBe(true);
    const g = c.npcs.find((n) => n.role === 'securityGuard'); expect(Math.hypot(g.lx - g.route[0].x, g.lz - g.route[0].z) + g.ri).toBeGreaterThan(0);
    void player;
  });
  it('draws at most MAX_DRAWN, only near and on your floor', () => {
    const { c, player } = mk(centre.x, centre.z);
    for (let k = 0; k < 5; k++) c.update(1 / 30);
    const seen = c.npcs.filter((n) => n.puppet.root.visible);
    expect(seen.length).toBeGreaterThan(5); expect(seen.length).toBeLessThanOrEqual(MAX_DRAWN);
    for (const n of seen) { expect(Math.abs(n.y - player.pos.y)).toBeLessThan(SAME_FLOOR); expect(Math.hypot(n.x - player.pos.x, n.z - player.pos.z)).toBeLessThan(HIDE); }
  });
  it('far NPCs are hidden and not animated; off the pad nothing shows', () => {
    const { c, player } = mk(centre.x, centre.z);
    const spies = c.npcs.map((n) => vi.spyOn(n.puppet, 'animate'));
    c.update(1 / 30);
    c.npcs.forEach((n, i) => { const d = Math.hypot(n.x - player.pos.x, n.z - player.pos.z); if (d > NEAR) expect(spies[i]).not.toHaveBeenCalled(); else if (n.puppet.root.visible) expect(spies[i]).toHaveBeenCalled(); });
    expect(spies.some((s) => s.mock.calls.length)).toBe(true);
    player.pos.x = CASINO.x + 400; c.update(1 / 30); expect(c.npcs.every((n) => !n.puppet.root.visible)).toBe(true);
  });
});
