import { boot } from './rocky_lib.mjs';
const r = await boot(3179), { ev, shot, cam, log, done } = r;
const w = (lx, lz) => [885 - lz, 10 + lx];
// walk (not teleport) to the front side door and look: chase-camera under the canopy
await ev(() => { const g = window.__game; g.go(835, -2, 1, 0, 12.4); g.settle(60); });
log('kerb->door', await ev(() => window.__game.walkTo(855.5, -2, 15)));
await shot('95-walk-to-door-camera');
// restaurant through the lobby-restaurant door
await ev(({ a }) => { const g = window.__game; g.go(a[0], a[1], 0, 1, 12.4); g.settle(30); }, { a: w(14, 18) });
log('restaurant walk', await ev(({ p }) => { const g = window.__game; return p.map(([x, z]) => g.walkTo(x, z, 10, true)); }, { p: [w(26, 18), w(46, 18)] }));
await shot('96-restaurant');
await cam('97-restaurant-wide', [w(24, 25)[0], 16.5, w(24, 25)[1]], [w(60, 12)[0], 13, w(60, 12)[1]], 72);
log('restaurant door out', await ev(({ a, b }) => { const g = window.__game; g.go(a[0], a[1], -1, 0, 12.4); g.settle(10); return g.walkTo(b[0], b[1], 8); }, { a: w(47, 24), b: w(47, 32) }));
// west side exit
log('side exit', await ev(({ a, b }) => { const g = window.__game; g.go(a[0], a[1], 0, -1, 12.4); g.settle(10); return g.walkTo(b[0], b[1], 8); }, { a: w(-66, -30), b: w(-75, -30) }));
await cam('98-side-exit', [w(-79, -22)[0], 16, w(-79, -22)[1]], [w(-70, -31)[0], 13, w(-70, -31)[1]], 60);
// slot floor from player height, lift anchor
await ev(({ a }) => { const g = window.__game; g.go(a[0], a[1], 1, 0, 12.4); g.settle(60); }, { a: w(-33, -18) });
await cam('99-slot-hall', [w(-33, -16)[0], 14.4, w(-33, -16)[1]], [w(-55, -42)[0], 12.8, w(-55, -42)[1]], 72);
await cam('100-lift-lobby', [w(-4, 15)[0], 15, w(-4, 15)[1]], [w(-12, 25)[0], 13, w(-12, 25)[1]], 65);
await done();
