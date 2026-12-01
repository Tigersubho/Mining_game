// Day / midday / night: screenshots of the city and the cars in each.   node tests/uat/tod_shots.mjs <outdir>
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2] ?? '.';
const server = await startServer(3179), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 800 }, errors });
try { await waitReady(page, 60000); } catch (e) { console.log('NOT READY', errors.slice(0, 4).join(' | ').slice(0, 900)); process.exit(1); } try { await enter(page); } catch (e) { console.log('ENTER FAILED', errors.slice(0, 3).join(' | ').slice(0, 500)); process.exit(1); } await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
await ev(() => { const s = document.createElement('style'); s.textContent = '.col.tl,.col.tr,.help,[class*="controls"]{display:none!important}'; document.head.appendChild(s); });
for (let i = 0; i < 40; i++) { if (await ev(() => window.__game.fleet.vehicles.some((v) => v.kind === 'taxi' && v.rig))) break; await pause(1000); }
await ev(() => { const g = window.__game, v = g.fleet.vehicles.find((q) => q.kind === 'taxi' && q.rig); v.mode = 'parked'; v.personal = true; window.__v = v; });
for (const mode of ['day', 'evening', 'night']) {
  await ev((mode) => { const g = window.__game, s = { ...g.store.get().settings, tod: mode }; g.store.set({ settings: s }); g.tod.snap(mode); }, mode); await sim(0.5); await pause(2500);
  await ev(() => { const g = window.__game, v = window.__v; g.player.teleport(0, 100, 0, 10); g.face(0, 1); g.player.camDist = 7; g.player.pitch = 0.12; v.x = 3; v.z = 106; v.y = g.player.pos.y; v.h = 0.6; }); await sim(1); await pause(600);
  await page.screenshot({ path: `${OUT}/tod-${mode}-street.png` });
  await ev(() => { const g = window.__game; g.player.teleport(-30, 150, Math.PI, 10); g.face(0, -1); g.player.pitch = 0.45; g.player.camDist = 3; }); await sim(1); await pause(500);
  await page.screenshot({ path: `${OUT}/tod-${mode}-sky.png` });
  console.log(mode, 'ok');
}
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader|AudioContext/i.test(e)).slice(0, 3).join(' | '));
await browser.close(); server.stop();
