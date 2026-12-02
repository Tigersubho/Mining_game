import { boot } from './rocky_lib.mjs';
const r = await boot(3174), { ev, shot, cam, log, done } = r;
const L = await import('../../src/engine/world/casinoLayout.js');
const W = (a) => L.world(a);
// slot sit retest, approaching from the front of the stool
const s = W(L.SLOTS[19].stool);
log('slot retest', await ev(({ s }) => { const g = window.__game; g.go(s.x + 0.9, s.z, -1, 0, 12.4); g.settle(30); const before = g.where(), near = g.sit.wants(); g.input.keyDown('Digit1'); g.simulate(1 / 60); g.input.keyUp('Digit1'); g.settle(20); const after = g.where(); return { s: [s.x, s.z], before, near, after }; }, { s }));
await shot('40-slot-seated');
log('slot toggle direct', await ev(() => { const g = window.__game; if (!g.player.seat) { const r = g.sit.toggle(); g.settle(10); return { r, ...g.where() }; } return 'already seated'; }));
await cam('41-slot-seated-side', [s.x - 0.2, 14.0, s.z + 2.2], [s.x + 0.4, 13.0, s.z], 50);
await ev(() => { const g = window.__game; if (g.player.seat) g.sit.toggle(); g.settle(10); });
// cashier: walk from lobby through the west lobby door to the middle window
const c = W(L.CASHIER.customers[1]);
log('cashier walk', await ev(({ c }) => { const g = window.__game, W = (x, z) => [885 - z, 10 + x]; g.go(...W(-14, 19), 0, -1, 12.4); g.settle(20); return [g.walkTo(...W(-26, 19), 8), g.walkTo(...W(-46, 20), 12)]; }, { c }));
await shot('42-cashier-room');
log('cashier from room side', await ev(() => { const g = window.__game; const t = g.walkTo(885 - 13.4, 10 - 46, 8); g.face(1 * 1, 0); g.input.keyDown('KeyI'); g.simulate(1 / 60); g.input.keyUp('KeyI'); g.settle(5); return { t, panel: g.store.get().casino?.panel }; }));
await shot('43-cashier-clerk-side');
log('cashier gaming side', await ev(({ c }) => { const g = window.__game; g.go(c.x + 3, c.z, -1, 0, 12.4); g.settle(30); const a = g.walkTo(c.x, c.z, 6); g.face(-1, 0); g.input.keyDown('KeyI'); g.simulate(1 / 60); g.input.keyUp('KeyI'); g.settle(10); const into = g.walkTo(c.x - 4, c.z, 5); return { a, into, panel: g.store.get().casino?.panel, shms: !!g.store.get().shms?.open }; }, { c }));
await ev(({ c }) => { const g = window.__game; g.go(c.x + 1, c.z, -1, 0, 12.4); g.settle(20); }, { c });
await shot('44-cashier-window');
await cam('45-cashier-front', [c.x + 7, 14.8, c.z + 5], [c.x - 3, 13, c.z - 1], 55);
// stairs A with KeyW, from the bottom (world x 878 -> 889.6, z -20)
log('stair A up', await ev(() => { const g = window.__game; g.go(874, -20, 1, 0, 12.4); g.settle(20); return [g.walkTo(891, -20, 15)]; }));
await shot('46-stair-A-top');
log('stair A down', await ev(() => { const g = window.__game; return [g.walkTo(874, -20, 15)]; }));
log('stair A up again', await ev(() => { const g = window.__game; return [g.walkTo(891, -20, 15)]; }));
// first floor hole railing: walk sideways into the stairwell
log('stairwell side', await ev(() => { const g = window.__game; g.go(884, -25, 0, 1, 19.8); g.settle(20); const a = g.where(); const t = g.walkTo(884, -20, 6); g.settle(40); return { a, t, end: g.where() }; }));
await shot('47-stairwell-fall');
await cam('48-stair-A-from-ground', [871, 16, -27], [886, 15, -20], 65);
await done();
