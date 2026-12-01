// The 3D-model taxi and safari jeep: loaded, lit, wheels roll and the front ones steer.   node tests/uat/cars_glb.mjs <outdir>
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2] ?? '.';
const server = await startServer(3177), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 800 }, errors });
await waitReady(page); try { await enter(page); } catch (e) { console.log('ENTER FAILED', errors.slice(0, 3).join(' | ').slice(0, 500)); process.exit(1); } await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { const ok = await ev(() => { const f = window.__game.fleet; return f.vehicles.some((v) => v.kind === 'taxi' && v.rig) && f.vehicles.some((v) => v.kind === 'jeep' && v.rig); }); if (ok) break; await pause(1000); }
console.log('rigs', JSON.stringify(await ev(() => window.__game.fleet.vehicles.filter((v) => v.rig).map((v) => [v.id, v.rig.spin.length, v.rig.steer.length]))));
for (const kind of ['taxi', 'jeep']) {
  await ev((kind) => { const g = window.__game, v = g.fleet.vehicles.find((q) => q.kind === kind && q.rig), p = g.player.pos; g.fleet.vehicles.forEach((q) => { if (q !== v && q.spec) { q.x = 1e5; q.z = 1e5; } }); v.mode = 'parked'; v.personal = true; v.x = p.x + 4; v.z = p.z + 0; v.h = Math.PI / 2 + 0.5; v.y = p.y; v.speed = 0; window.__v = v; }, kind);
  await ev(() => { const g = window.__game; g.player.teleport(0, 100, 0, 10); g.face(0, 1); }); await sim(0.3);
  await ev((kind) => { const g = window.__game, v = window.__v, p = g.player.pos; v.x = p.x + 5; v.z = p.z + 1; v.y = p.y; v.h = Math.PI / 2 + 0.6; g.face(1, 0); g.player.camDist = 9; g.player.pitch = 0.2; }, kind); await sim(1);
  await page.screenshot({ path: `${OUT}/${kind}-static.png` });
  // drive it: board, W for a while, then steer
  await ev(() => { const g = window.__game, v = window.__v; v.x = g.player.pos.x + 2; v.z = g.player.pos.z; g.input.keyDown('KeyK'); g.simulate(1 / 60); g.input.keyUp('KeyK'); g.simulate(1 / 60); }); await sim(0.3);
  console.log(kind, 'driving?', await ev(() => !!window.__game.player.car));
  const sample = () => ev(() => { const v = window.__v; return { spin: v.rig.spin.map((n) => +(n.rotation.x + n.rotation.z).toFixed(2)), steer: +v.steerA.toFixed(2), speed: +v.speed.toFixed(1) }; });
  await ev(() => { const g = window.__game; g.input.keyDown('KeyW'); }); await sim(2); const a = await sample();
  await ev(() => { const g = window.__game; g.input.keyDown('KeyA'); }); await sim(1); const b = await sample();
  await ev(() => { const g = window.__game; g.input.keyUp('KeyA'); g.input.keyUp('KeyW'); }); await sim(0.2);
  await page.screenshot({ path: `${OUT}/${kind}-driving.png` });
  console.log(kind, 'straight', JSON.stringify(a), 'turning', JSON.stringify(b));
  await ev(() => { const g = window.__game; g.input.keyDown('KeyK'); g.simulate(1 / 60); g.input.keyUp('KeyK'); g.simulate(1 / 60); }); await sim(0.3);
}
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader|AudioContext/i.test(e)).slice(0, 3).join(' | '));
await browser.close(); server.stop();
