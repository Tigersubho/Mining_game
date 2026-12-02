import { boot } from './rocky_lib.mjs';
const r = await boot(3177), { ev, shot, cam, log, done } = r;
const L = await import('../../src/engine/world/casinoLayout.js');
const w = (lx, lz) => [885 - lz, 10 + lx];
await ev(() => { const g = window.__game; g.go(795, 56, 1, 0, 9); g.settle(20); });
await shot('70-portal-approach');
log('enter portal', await ev(() => { const g = window.__game; return [g.walkTo(818, 56, 10, true), g.walkTo(850, 56, 12, true)]; }));
await shot('71-carpark-inside');
log('aisle', await ev(({ p }) => { const g = window.__game; return p.map(([x, z]) => g.walkTo(x, z, 12, true)); }, { p: [w(46, -26), w(20, -26), w(-30, -26)] }));
await shot('72-carpark-aisle');
await cam('73-parked-cars', [w(-20, -26)[0] - 1.5, 11.2, w(-20, -26)[1]], [w(-60, -34)[0], 9.2, w(-60, -34)[1]], 70);
await cam('74-carpark-wide', [w(46, 55)[0], 11.2, w(46, 55)[1]], [w(-10, -30)[0], 9.4, w(-10, -30)[1]], 70);
// walk into a parked car
const car = L.world({ x: -32.75, z: -31.8 });
log('walk into car row', await ev(({ a, b }) => { const g = window.__game; g.go(a[0], a[1], 1, 0, 8.8); g.settle(10); return g.walkTo(b[0], b[1], 6); }, { a: w(-32, -26), b: w(-32, -40) }));
// stair-P up to the lobby
log('stair-P up', await ev(({ a, b }) => { const g = window.__game; g.go(a[0], a[1], -1, 0, 8.8); g.settle(10); return g.walkTo(b[0], b[1], 10); }, { a: w(-17.5, 6.5), b: w(-17.5, 17) }));
await shot('75-stairP-top');
// fall into the stair-P hole from the lobby
log('stairP hole', await ev(({ a, b }) => { const g = window.__game; g.go(a[0], a[1], 0, 1, 12.4); g.settle(10); const t = g.walkTo(b[0], b[1], 6); g.settle(30); return { t, end: g.where() }; }, { a: w(-13, 12), b: w(-17.5, 12) }));
await shot('76-stairP-side');
// leave: lobby -> out of the centre door -> ramp down
log('leave', await ev(({ p }) => { const g = window.__game; g.go(p[0][0], p[0][1], -1, 0, 12.4); g.settle(10); return p.slice(1).map(([x, z]) => g.walkTo(x, z, 20, true)); }, { p: [w(0, 20), w(0, 30), w(-5, 32), w(-6, 40), w(-30, 58), w(-44, 66), w(-44, 135)] }));
await shot('77-left-casino');
// night
log('night', await ev(() => { const g = window.__game; for (let i = 0; i < 4 && g.store.get().settings?.tod !== 'night'; i++) { g.input.keyDown('F6'); g.simulate(1 / 60); g.input.keyUp('F6'); g.simulate(1 / 60); } g.go(815, -10, 1, 0.3, 12.4); g.go(835, 18, 1, -0.2, 12.4); for (let i = 0; i < 240; i++) g.frameOnce(1 / 30); return { tod: g.store.get().settings?.tod, fog: g.scene.fog.density }; }));
await shot('78-night-forecourt');
await cam('79-night-exterior', [800, 24, -30], [865, 15, 10], 62);
await ev(() => { const g = window.__game; g.go(866, 10, 1, 0, 12.4); for (let i = 0; i < 60; i++) g.frameOnce(1 / 30); });
await shot('80-night-inside');
await done();
