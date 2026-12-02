import { boot } from './rocky_lib.mjs';
const r = await boot(3176), { ev, shot, cam, log, done } = r;
const L = await import('../../src/engine/world/casinoLayout.js');
const w = (lx, lz) => [885 - lz, 10 + lx];
// walkers vs columns / tables over 90 s of game time
const cols = L.COLUMNS.map((c) => w(c.x, c.z));
const tabs = L.TABLES.map((t) => ({ p: w(t.x, t.z), hx: t.d / 2, hz: t.w / 2, y: L.floorY(t.level), id: t.id }));
await ev(() => { const g = window.__game; g.go(880, 3, 1, 0, 12.4); g.settle(10); });
const res = await ev(({ cols, tabs }) => {
  const g = window.__game, hit = {}, th = {}; let sample = null;
  const walkers = () => g.casinoList ?? null;
  const ppl = []; g.scene.children.forEach(() => {});
  return { has: Object.keys(g).filter((k) => /casino|npc/i.test(k)) };
}, { cols, tabs });
log('handles', res);
// find puppets in the casino by scanning scene roots, track movers
log('movers', await ev(({ cols, tabs }) => {
  const g = window.__game, inC = (o) => o.type === 'Group' && o.visible && Math.hypot(o.position.x - 885, o.position.z - 10) < 80 && o.position.y > 12 && o.position.y < 21;
  const roots = g.scene.children.filter(inC), start = roots.map((o) => o.position.clone()), colHit = new Map(), tabHit = new Map(); let first = null;
  for (let i = 0; i < 1800; i++) {
    g.simulate(0.05);
    roots.forEach((o, k) => {
      if (o.position.distanceTo(start[k]) < 0.5) return;
      for (const [x, z] of cols) if (Math.abs(o.position.x - x) < 0.45 && Math.abs(o.position.z - z) < 0.45) { colHit.set(k, (colHit.get(k) ?? 0) + 1); if (!first && o.position.y < 13) first = [x, o.position.y, z, k]; }
      for (const t of tabs) if (Math.abs(o.position.y - t.y) < 1 && Math.abs(o.position.x - t.p[0]) < t.hx && Math.abs(o.position.z - t.p[1]) < t.hz) tabHit.set(t.id, (tabHit.get(t.id) ?? 0) + 1);
    });
    if (first) break;
  }
  window.__first = first; window.__roots = roots;
  if (!first) return { roots: roots.length, none: true, tab: [...tabHit] };
  return { roots: roots.length, first, tab: [...tabHit] };
}, { cols, tabs }));
const f = await ev(() => window.__first);
if (f) { await cam('61-npc-in-column', [f[0] - 3.2, 14.4, f[2] + 3.2], [f[0], 13.1, f[2]], 50); }
log('count over 60s', await ev(({ cols }) => {
  const g = window.__game, roots = window.__roots, start = roots.map((o) => o.position.clone()), who = new Set(), events = []; let samples = 0, inside = 0;
  for (let i = 0; i < 1200; i++) { g.simulate(0.05); roots.forEach((o, k) => { if (o.position.distanceTo(start[k]) < 0.5) return; samples++; const c = cols.find(([x, z]) => Math.abs(o.position.x - x) < 0.45 && Math.abs(o.position.z - z) < 0.45); if (c) { inside++; who.add(k); } }); }
  return { moversInsideColumns: who.size, share: +(inside / samples).toFixed(3) };
}, { cols }));
// NPC collision: walk through a standing cashier / dealer
log('walk through guard', await ev(() => { const g = window.__game; const t = [885 + 51 - 1.5, 10 - 14]; g.go(t[0] + 3, t[1], -1, 0, 12.4); g.settle(5); const a = g.walkTo(t[0] - 2, t[1], 6); return a; }));
// stair B and sofa over the hole
log('stair B up', await ev(({ p }) => { const g = window.__game; g.go(p[0][0], p[0][1], 1, 0, 12.4); g.settle(10); return [g.walkTo(p[1][0], p[1][1], 8), g.walkTo(p[2][0], p[2][1], 6), g.walkTo(p[3][0], p[3][1], 6)]; }, { p: [w(40, 7.5), w(40, -3), w(40, -7), w(36, -7)] }));
await shot('62-stairB-top');
await cam('63-sofa-over-stairs', [w(33, 6)[0], 23.5, w(33, 6)[1]], [w(42, -3)[0], 19.8, w(42, -3)[1]], 55);
// lounge sit from the front
const s = L.world(L.LOUNGE.seats[6]);
log('lounge sit front', await ev(({ s, a }) => { const g = window.__game; g.go(a[0], a[1], 1, 0, 19.8); g.settle(10); const t = g.walkTo(s.x - 0.85, s.z, 5); const near = g.where(); if (g.sit.wants()) g.sit.toggle(); g.settle(10); return { t, near, sat: g.where() }; }, { s, a: w(L.LOUNGE.seats[6].x + 3, L.LOUNGE.seats[6].z + 0.85) }));
await shot('64-lounge-sofa');
await cam('65-lounge-sofa-side', [s.x - 2.5, 21.3, s.z + 2.4], [s.x, 20.2, s.z], 50);
// crooner at poker t-3
const t3 = L.world(L.TABLES[3]);
await ev(({ t }) => { const g = window.__game; if (g.player.seat) g.sit.toggle(); g.go(t.x - 6, t.z + 3, 1, -0.4, 12.4); g.settle(30); }, { t: t3 });
log('crooner', await ev(() => window.__game.where()));
await cam('66-crooner-poker', [t3.x - 4, 15, t3.z + 3], [t3.x, 13, t3.z], 50);
// night look
await ev(() => { const g = window.__game; g.store.set({ settings: { ...g.store.get().settings, tod: 'night' } }); g.go(835, 10, 1, 0, 12.4); for (let i = 0; i < 30; i++) g.frameOnce(0.5); });
await shot('67-night-forecourt');
await cam('68-night-exterior', [790, 24, -40], [870, 15, 10], 62);
await done();
