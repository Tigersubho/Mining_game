import { boot } from './rocky_lib.mjs';
const r = await boot(3175), { ev, shot, cam, log, done } = r;
const L = await import('../../src/engine/world/casinoLayout.js');
const W = (a) => L.world(a);
// local -> world
const w = (lx, lz) => [885 - lz, 10 + lx];
log('cashier height check', await ev(() => { const g = window.__game; g.go(880.5, -36, -1, 0, 12.4); for (let i = 0; i < 20; i++) g.frameOnce(1 / 30); return { pos: g.player.pos.y, vis: g.player.visY, root: g.player.char.root.position.toArray().map((v) => +v.toFixed(2)) }; }));
// stair A from the gaming side: only 0.8 m between wall (local z 8) and first step (z 7)
log('stairA head-on', await ev(({ a, b }) => { const g = window.__game; g.go(a[0], a[1], 1, 0, 12.4); g.settle(20); return [g.where(), g.walkTo(b[0], b[1], 8)]; }, { a: w(-30, 7.5), b: w(-30, -7) }));
log('stairA side entry', await ev(({ a, b, c }) => { const g = window.__game; g.go(a[0], a[1], 0, 1, 12.4); g.settle(20); return [g.walkTo(b[0], b[1], 8), g.walkTo(c[0], c[1], 12)]; }, { a: w(-35, 7.4), b: w(-30, 7.4), c: w(-30, -7) }));
await shot('50-first-floor-arrive');
log('to club', await ev(({ p }) => { const g = window.__game; return p.map(([x, z]) => g.walkTo(x, z, 12, true)); }, { p: [w(-24, -9), w(-24, -30), w(-14, -44)] }));
await shot('51-club-dancefloor');
await cam('52-stage', [...[w(-14, -42)[0]], 22.3, w(-14, -42)[1]], [w(-14, -57)[0], 21.2, w(-14, -57)[1]], 60);
await cam('53-dj', [w(-24, -52)[0], 21.8, w(-24, -52)[1]], [w(-28, -58.5)[0], 20.7, w(-28, -58.5)[1]], 45);
// walk onto the stage
log('walk to stage', await ev(({ a, b }) => { const g = window.__game; g.go(a[0], a[1], 1, 0, 19.8); g.settle(10); return g.walkTo(b[0], b[1], 6); }, { a: w(-18, -48), b: w(-18, -58) }));
// booth: sit and ask for a dance
const bs = W(L.BOOTHS[2].seats[0]);
log('booth sit', await ev(({ s, a }) => { const g = window.__game; g.go(a[0], a[1], 0, 1, 19.8); g.settle(20); const t = g.walkTo(s.x, s.z, 6); const near = g.where(); g.input.keyDown('Digit1'); g.simulate(1 / 60); g.input.keyUp('Digit1'); g.settle(20); const sat = g.where(); g.input.keyDown('KeyI'); g.simulate(1 / 60); g.input.keyUp('KeyI'); g.settle(20); return { t, near, sat, panel: g.store.get().casino?.panel, talk: !!g.store.get().talk }; }, { s: bs, a: w(-64.5, L.BOOTHS[2].seats[0].z) }));
await shot('54-booth-seated');
await cam('55-booth', [w(-61, -6)[0], 21.8, w(-61, -6)[1]], [w(-68, -3)[0], 20.2, w(-68, -3)[1]], 60);
await ev(() => { const g = window.__game; if (g.player.seat) g.sit.toggle(); g.settle(10); });
await cam('56-club-wide', [w(14, 0)[0], 24.5, w(14, 0)[1]], [w(-30, -50)[0], 20.5, w(-30, -50)[1]], 72);
// lounge through the club-lounge door, sofa, high-limit
log('lounge walk', await ev(({ p }) => { const g = window.__game; g.go(p[0][0], p[0][1], 0, 1, 19.8); g.settle(20); return p.slice(1).map(([x, z]) => g.walkTo(x, z, 10, true)); }, { p: [w(14, 8), w(26, 8), w(35, -12)] }));
const ls = W(L.LOUNGE.seats[4 + 2]);
log('lounge sit', await ev(({ s, a }) => { const g = window.__game; g.go(a[0], a[1], 1, 0, 19.8); g.settle(20); const t = g.walkTo(s.x, s.z, 6); g.input.keyDown('Digit1'); g.simulate(1 / 60); g.input.keyUp('Digit1'); g.settle(20); return { t, sat: g.where() }; }, { s: ls, a: w(L.LOUNGE.seats[6].x + 3, L.LOUNGE.seats[6].z + 0.1) }));
await shot('57-lounge-seated');
await cam('58-lounge', [w(36, 22)[0], 24, w(36, 22)[1]], [w(56, -4)[0], 20, w(56, -4)[1]], 70);
await ev(() => { const g = window.__game; if (g.player.seat) g.sit.toggle(); g.settle(10); });
log('highlimit walk', await ev(({ p }) => { const g = window.__game; g.go(p[0][0], p[0][1], 1, 0, 19.8); g.settle(20); return p.slice(1).map(([x, z]) => g.walkTo(x, z, 10, true)); }, { p: [w(32, -18), w(32, -30), w(42, -44)] }));
await shot('59-highlimit');
await cam('60-high-roller', [w(50, -42)[0], 21.8, w(50, -42)[1]], [w(42, -47)[0], 20.5, w(42, -47)[1]], 55);
await done();
