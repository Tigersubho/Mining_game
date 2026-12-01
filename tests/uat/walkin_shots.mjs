// Both Town Halls: outside, inside, the Mayor's office, and talking to the Mayor.   node tests/uat/halls_shots.mjs <outdir>
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2] ?? '.';
const server = await startServer(3169), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 800 }, errors });
await waitReady(page); try { await enter(page); } catch (e) { console.log('ENTER FAILED', errors.slice(0, 3).join(' | ').slice(0, 600)); process.exit(1); } await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const press = (code) => ev((c) => { const g = window.__game; g.input.keyDown(c); g.simulate(1 / 60); g.input.keyUp(c); g.simulate(1 / 60); }, code);
await ev(() => { window.__game.ats.state_().clients.nextAt = 1e9; const s = document.createElement('style'); s.textContent = '.col.tl,.col.tr,.help,[class*="controls"]{display:none!important}'; document.head.appendChild(s); });
const shot = async (name, x, z, dx, dz, y, pitch = 0.08) => { await ev(({ x, z, dx, dz, y, pitch }) => { const g = window.__game; g.player.teleport(x, z, Math.atan2(dx, dz), y); g.face(dx, dz); g.player.pitch = pitch; g.player.camDist = 2.4; }, { x, z, dx, dz, y, pitch }); await sim(1.2); await pause(700); await page.screenshot({ path: `${OUT}/${name}.png` }); console.log('shot', name); };

await shot('w-lib-in2', 608, -44, 0, -1, 4.5, 0.05);
await shot('w-lib-in', 608, -43, 0, -1, 4.5, 0.05);
await shot('w-school-in', 564, -57.5, 0, 1, 4.5, 0.05);
await shot('w-cinema-in', 570, 77, 0, -1, 4.5, 0.05);
await shot('w-cafe-in', 614.6, 0, 0, -1, 4.5, 0.05);
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader|AudioContext/i.test(e)).slice(0, 3).join(' | '));
await browser.close(); server.stop();
