// Day / midday / night: screenshots of the city and the cars in each.   node tests/uat/tod_shots.mjs <outdir>
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2] ?? '.';
const server = await startServer(3181), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 800 }, errors });
try { await waitReady(page, 60000); } catch (e) { console.log('NOT READY', errors.slice(0, 4).join(' | ').slice(0, 900)); process.exit(1); } try { await enter(page); } catch (e) { console.log('ENTER FAILED', errors.slice(0, 3).join(' | ').slice(0, 500)); process.exit(1); } await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
await ev(() => { const s = document.createElement('style'); s.textContent = '.col.tl,.col.tr,.help,[class*="controls"]{display:none!important}'; document.head.appendChild(s); });
const setTod = (m) => ev((m) => { const g = window.__game; g.store.set({ settings: { ...g.store.get().settings, tod: m } }); g.tod.snap(m); }, m);
const shot = async (name, x, z, dx, dz, y, pitch = 0.1, cd = 8) => { await ev(({ x, z, dx, dz, y, pitch, cd }) => { const g = window.__game; g.player.teleport(x, z, Math.atan2(dx, dz), y); g.face(dx, dz); g.player.pitch = pitch; g.player.camDist = cd; }, { x, z, dx, dz, y, pitch, cd }); await sim(1.2); await pause(900); await page.screenshot({ path: `${OUT}/${name}.png` }); console.log('shot', name); };
const info = await ev(() => window.__game.BRIDGES.filter((b) => b.flyover || b.station).map((b) => [b.label, b.x, b.z, b.h, b.dirx, b.dirz]));
console.log(JSON.stringify(info));
await setTod('night');
for (const [label, x, z, h, dx, dz] of info) {
  const n = label.split(' ')[0].toLowerCase() + '-' + label.split(' ')[1].toLowerCase();
  await shot(`n-${n}-deck`, x, z, dx, dz, h + 3, 0.12, 6);
  await shot(`n-${n}-side`, x + dz * 22, z - dx * 22, -dz, dx, h - 4, 0.15, 10);
}
await setTod('auto'); const h0 = await ev(() => window.__game.tod.hour); await sim(120); const h1 = await ev(() => window.__game.tod.hour); console.log('auto hour', h0, '->', h1);
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader|AudioContext/i.test(e)).slice(0, 3).join(' | '));
await browser.close(); server.stop();
