import { boot } from './rocky_lib.mjs';
const r = await boot(3171), { ev, shot, cam, log, done } = r;
// ramp trace
log('ramptrace', await ev(() => { const g = window.__game; g.go(757, -34, 1, 0); g.settle(20); const out = []; g.input.keyDown('KeyW'); g.input.keyDown('ShiftLeft'); for (let i = 0; i < 900; i++) { g.face(1, 0); g.simulate(1 / 60); if (i % 30 === 0 || g.player.pos.y > 13) { if (out.length < 45) out.push([+g.player.pos.x.toFixed(1), +g.player.pos.y.toFixed(2)]); } if (g.player.pos.x > 822) break; } g.input.keyUp('KeyW'); g.input.keyUp('ShiftLeft'); return out; }));
await cam('12-aerial-approach', [735, 70, -90], [815, 8, 10]);
await cam('13-road-gap', [745, 22, 20], [800, 9, 10]);
await cam('14-side-hill', [835, 45, 150], [885, 14, 60]);
await cam('15-aerial-top', [885, 200, 10.1], [885, 8, 10], 70);
// front doors: walk in from forecourt (front door C at world z=10, x=857), around the limo
for (const [nm, z] of [['W', -2], ['C', 10], ['E', 22]]) {
  log('door ' + nm, await ev((z) => { const g = window.__game; g.go(852, z, 1, 0, 12.4); g.settle(20); return [g.walkTo(861, z, 12), g.walkTo(880, z, 15)]; }, z));
  await shot('16-door-' + nm + '-inside');
}
log('around limo', await ev(() => { const g = window.__game; g.go(842, 10, 1, 0, 12.4); g.settle(10); return [g.walkTo(846, 3, 10), g.walkTo(853, 3, 10), g.walkTo(855, 10, 10), g.walkTo(864, 10, 10)]; }));
await shot('17-lobby');
await cam('18-lobby-wide', [858.5, 16.5, 26], [878, 13, 4], 70);
await cam('19-lobby-back', [875, 15, 10], [855, 13.5, 10], 70);
await done();
