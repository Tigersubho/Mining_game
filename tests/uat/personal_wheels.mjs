// The 3D-model taxi and safari jeep: loaded, lit, wheels roll and the front ones steer.   node tests/uat/cars_glb.mjs <outdir>
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2] ?? '.';
const server = await startServer(3193), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 800 }, errors });
await waitReady(page); try { await enter(page); } catch (e) { console.log('ENTER FAILED', errors.slice(0, 3).join(' | ').slice(0, 500)); process.exit(1); } await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { const ok = await ev(() => { const f = window.__game.fleet; return f.vehicles.some((v) => v.kind === 'taxi' && v.rig) && f.vehicles.some((v) => v.kind === 'jeep' && v.rig); }); if (ok) break; await pause(1000); if (i % 15 === 14) console.log('still waiting', i, errors.slice(-2).join(' | ').slice(0, 300)); }
console.log('waiting for the model'); for (let i = 0; i < 150; i++) { const ok = await ev(() => { const g = window.__game, p = g.player.pos, v = g.fleet.spawnPersonal('ptruck', p.x, p.z, 0); return !!v?.rig; }); if (ok) break; await pause(1000); if (i % 15 === 14) console.log('still waiting', i, errors.slice(-2).join(' | ').slice(0, 300)); }
for (const kind of ['ptruck']) {
  await ev(() => { const g = window.__game; g.player.teleport(0, 100, 0, 10); g.face(0, 1); }); await sim(0.3);
  const spawned = await ev((kind) => { const g = window.__game, p = g.player.pos, v = g.fleet.spawnPersonal(kind, p.x, p.z, 0); window.__v = v; return !!v && !!v.rig && v.rig.spin.length; }, kind);
  console.log(kind, 'spawned with rig, wheels:', spawned);
  await ev(() => { const g = window.__game; g.input.keyDown('KeyK'); g.simulate(1 / 60); g.input.keyUp('KeyK'); g.simulate(1 / 60); }); await sim(0.3);
  console.log(kind, 'driving?', await ev(() => !!window.__game.player.car));
  const sample = () => ev(() => { const v = window.__v; return { spin: v.rig.spin.map((n) => +(n.rotation.x + n.rotation.z).toFixed(2)), steer: +v.steerA.toFixed(2), speed: +v.speed.toFixed(1) }; });
  await ev(() => window.__game.input.keyDown('KeyW')); await sim(2); const a = await sample();
  await ev(() => window.__game.input.keyDown('KeyA')); await sim(1); const b = await sample();
  await page.screenshot({ path: `${OUT}/personal-${kind}.png` });
  await ev(() => { const g = window.__game; g.input.keyUp('KeyA'); g.input.keyUp('KeyW'); g.input.keyDown('KeyK'); g.simulate(1 / 60); g.input.keyUp('KeyK'); g.simulate(1 / 60); }); await sim(0.3);
  console.log(kind, 'straight', JSON.stringify(a), 'turning', JSON.stringify(b));
}
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader|AudioContext/i.test(e)).slice(0, 3).join(' | '));
await browser.close(); server.stop();
