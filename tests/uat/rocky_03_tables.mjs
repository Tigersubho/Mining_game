import { boot } from './rocky_lib.mjs';
const r = await boot(3172), { ev, shot, cam, log, done, page } = r;
const key = (code, n = 3) => ev(({ code, n }) => { const g = window.__game; g.input.keyDown(code); g.simulate(1 / 60); g.input.keyUp(code); for (let i = 0; i < n; i++) g.simulate(1 / 60); g.settle(20); return { ...g.where(), talk: !!g.store.get().talk, shms: !!g.store.get().shms?.open, casino: g.store.get().casino?.panel, toast: g.store.get().toast, held: g.store.get().tool }; }, { code, n });
// seat world coords from layout
const L = await import('../../src/engine/world/casinoLayout.js');
const W = (a) => L.world(a);
const pick = { roulette: 't-19', blackjack: 't-17', poker: 't-18' };
for (const [kind, id] of Object.entries(pick)) {
  const t = L.TABLES.find((q) => q.id === id), s = W(t.seats[0]), c = W(t);
  log(kind + ' approach', await ev(({ s }) => { const g = window.__game; g.go(s.x - 5, s.z - 1.5, 1, 0.3, 12.4); g.settle(20); return g.walkTo(s.x - 0.9, s.z, 10); }, { s }));
  await shot(`20-${kind}-prompt`);
  log(kind + ' sit', await key('Digit1')); await shot(`21-${kind}-seated`);
  log(kind + ' I', await key('KeyI')); await shot(`22-${kind}-seated-I`);
  await cam(`23-${kind}-table`, [s.x - 2.8, 14.9, s.z - 2.8], [c.x + 0.3, 12.9, c.z], 55);
  log(kind + ' stand', await key('Digit1'));
  // walk straight through the table from the player side
  log(kind + ' walk-into-table', await ev(({ c }) => { const g = window.__game; g.go(c.x - 5, c.z, 1, 0, 12.4); g.settle(10); return g.walkTo(c.x + 4, c.z, 8); }, { c }));
}
// taken seat
const t17 = L.TABLES.find((q) => q.id === 't-1'), ts = W(t17.seats[1]);
log('taken seat t-1[1]', await ev(({ ts }) => { const g = window.__game; g.go(ts.x - 0.8, ts.z, 1, 0, 12.4); g.settle(60); return g.where(); }, { ts }));
await shot('24-taken-seat');
// dealer side / people clipping
const d = W(t17.dealer), c1 = W(t17);
await cam('25-dealer-closeup', [c1.x - 3.4, 14.6, c1.z + 3], [d.x, 13.3, d.z], 50);
await cam('26-players-side', [c1.x + 0.1, 13.6, c1.z + 4.5], [c1.x, 12.9, c1.z], 50);
// floor overview + perf
await cam('27-floor-overview', [860, 18, -30], [915, 11, 20], 70);
await done();
