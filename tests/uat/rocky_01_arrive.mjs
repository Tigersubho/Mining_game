import { boot } from './rocky_lib.mjs';
const r = await boot(3170), { ev, shot, cam, log, done } = r;
log('spawn', await ev(() => { const g = window.__game; return { ...g.where(), tod: g.store.get().settings?.tod, map: g.store.get().mapOpen, fleetKeys: Object.keys(g.fleet), vehicles: (g.fleet.vehicles ?? []).length }; }));
// on the ring road, looking at the casino
await ev(() => { const g = window.__game; g.go(752, 56, 1, 0, 12); g.settle(); });
log('road', await ev(() => window.__game.where())); await shot('01-road-start');
await ev(() => { const g = window.__game; g.go(752, 12, 1, -0.2, 12); g.settle(); }); await shot('02-road-facing-casino');
// walk to the ramp bottom and up
await ev(() => { const g = window.__game; g.go(750, -34, 1, 0, 12); g.settle(10); });
log('ramp bottom', await ev(() => window.__game.walkTo(760, -34, 15, true))); await shot('03-ramp-bottom');
log('ramp mid', await ev(() => window.__game.walkTo(790, -34, 20, true))); await shot('04-ramp-mid');
log('ramp top', await ev(() => window.__game.walkTo(820, -34, 25, true))); await shot('05-ramp-top');
log('forecourt lane', await ev(() => window.__game.walkTo(827, -20, 20, true)));
log('dropoff', await ev(() => window.__game.walkTo(849, 10, 25, true))); await shot('06-dropoff');
await cam('07-forecourt-cars', [818, 19, -32], [836, 12.5, 8]);
await cam('08-forecourt-front', [826, 17, 10], [866, 18, 10]);
await cam('09-doorman', [851, 14.2, 17], [857, 13.2, 11], 45);
await cam('10-valet-desk', [853, 14.5, -6], [861, 12.8, -4], 50);
await cam('11-fountain', [820, 17, 40], [835, 13, 60]);
log('perf', await ev(() => { const g = window.__game; g.go(840, 10, 1, 0, 12.4); g.settle(20); g.renderer.info.autoReset = false; g.renderer.info.reset(); g.frameOnce(1 / 60); const o = { calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles }; g.renderer.info.autoReset = true; return o; }));
await done();
