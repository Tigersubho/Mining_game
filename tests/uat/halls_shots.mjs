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
await shot('h1-outside', -90, 128, 0, 1, 6, 0.22);
await shot('h1-lobby', -90, 154.5, 0, 1, 6, 0.05);
await shot('h1-mayor', -80.4, 167.6, 0, 1, 6, 0.05);
await ev(() => window.__game.go(-80.424, 168.2, 0, 1, 6)); await sim(1);
console.log('prompt', JSON.stringify(await ev(() => window.__game.store.get().ats?.prompt)));
await press('KeyI'); await sim(0.3); console.log('dialog', JSON.stringify(await ev(() => window.__game.store.get().ats?.dialog)));
for (let k = 0; k < 4; k++) { await press('KeyI'); await sim(0.2); }
console.log('contracts', JSON.stringify(await ev(() => window.__game.mayors.view().contracts.map((c) => [c.id, c.mayor.name, c.bridge, c.state]))), 'panel', await ev(() => window.__game.store.get().ats?.panel));
await ev(() => window.__game.ats.closePanel());
await shot('h2-outside', 630, 10, 1, 0, 14, 0.2);
await shot('h2-lobby', 660.5, 10, 1, 0, 11, 0.05);
await shot('h2-mayor', 669, -0.3, 1, 0, 11, 0.05);
await ev(() => window.__game.go(670.4, -0.34, 1, 0, 11)); await sim(1);
console.log('prompt2', JSON.stringify(await ev(() => window.__game.store.get().ats?.prompt)));
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader|AudioContext/i.test(e)).slice(0, 3).join(' | '));
await browser.close(); server.stop();
