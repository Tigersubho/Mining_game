import { boot } from './rocky_lib.mjs';
const r = await boot(3178), { ev, shot, cam, log, done } = r;
const drive = (x, z, y, kind, sec, steer) => ev(({ x, z, y, kind, sec, steer }) => {
  const g = window.__game; if (g.player.car) g.player.exitCar(true);
  g.go(x, z, 1, 0, y); g.settle(10); const ok = g.player.spawnVehicle(kind); g.settle(20); g.player.toggleCar(); g.settle(5);
  const v = g.player.car; if (!v) return { ok, car: null };
  const trace = []; g.input.keyDown('KeyW');
  for (let i = 0; i < sec * 60; i++) { g.simulate(1 / 60); if (i % 45 === 0) trace.push([+v.x.toFixed(1), +v.y.toFixed(2), +v.z.toFixed(1), +v.speed.toFixed(1)]); if (v.x > steer) break; }
  g.input.keyUp('KeyW'); g.settle(30);
  return { ok, name: v.spec.name, end: [+v.x.toFixed(1), +v.y.toFixed(2), +v.z.toFixed(1)], trace };
}, { x, z, y, kind, sec, steer });
log('drive ramp pickup', await drive(742, -34, 12, 'pickup', 14, 825));
await shot('90-drive-ramp-top');
log('drive portal pickup', await drive(780, 56, 10, 'pickup', 10, 845));
await shot('91-drive-carpark');
await ev(() => { const g = window.__game; if (g.player.car) g.player.exitCar(true); });
const pressI = () => ev(() => { const g = window.__game; g.input.keyDown('KeyI'); g.simulate(1 / 60); g.input.keyUp('KeyI'); g.settle(10); const s = g.store.get(); return { ...g.where(), talk: !!s.talk, shms: !!s.shms?.open, ats: s.ats?.panel, aorvis: !!s.aorvis?.open }; });
// valet and doorman
await ev(() => { const g = window.__game; g.go(856.5, -4, 1, 0, 12.4); g.settle(30); });
log('valet walk', await ev(() => window.__game.walkTo(858.7, -4, 6)));
log('valet I', await pressI()); await shot('92-valet-I');
await ev(() => { const g = window.__game; g.go(853, 13.6, 1, -0.4, 12.4); g.settle(30); });
log('doorman I', await pressI()); await shot('93-doorman-I');
await cam('94-valet-closeup', [856.8, 14.2, -1], [861, 12.9, -4.5], 50);
log('walk into limo', await ev(() => { const g = window.__game; g.go(845, 10, 1, 0, 12.4); g.settle(10); return g.walkTo(853, 10, 5); }));
log('walk into outer wall', await ev(() => { const g = window.__game; g.go(852, 40, 1, 0, 12.4); g.settle(10); return g.walkTo(864, 40, 5); }));
// perf proxy
for (const [nm, x, z, y, dx, dz] of [['forecourt->casino', 835, 10, 12.4, 1, 0], ['forecourt->city', 850, 10, 12.4, -1, 0], ['floor->back', 880, 10, 12.4, 1, 0], ['floor->city', 915, 10, 12.4, -1, 0], ['club', 915, -4, 19.8, 1, 0]]) {
  log('perf ' + nm, await ev(({ x, z, y, dx, dz }) => { const g = window.__game; g.go(x, z, dx, dz, y); for (let i = 0; i < 90; i++) g.simulate(1 / 30); g.frameOnce(1 / 60); const t0 = performance.now(); for (let i = 0; i < 20; i++) g.frameOnce(1 / 60); const gl = g.renderer.getContext(); gl.finish(); const ms = (performance.now() - t0) / 20; g.renderer.info.autoReset = false; g.renderer.info.reset(); g.frameOnce(1 / 60); const o = { calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles, msPerFrame: +ms.toFixed(1) }; g.renderer.info.autoReset = true; return o; }, { x, z, y, dx, dz }));
}
await done();
