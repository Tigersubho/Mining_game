// The 3D-model taxi and safari jeep: loaded, lit, wheels roll and the front ones steer.   node tests/uat/cars_glb.mjs <outdir>
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2] ?? '.';
const server = await startServer(3197), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 800 }, errors });
await waitReady(page); try { await enter(page); } catch (e) { console.log('ENTER FAILED', errors.slice(0, 3).join(' | ').slice(0, 500)); process.exit(1); } await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const state = () => ev(() => { const w = window.__game.world.interiors; return { n: w.length, on: w.filter((i) => i.meshes[0]?.visible).length }; });
console.log('interiors', JSON.stringify(await state()));
await ev(() => { const g = window.__game; g.player.teleport(0, 100, 0, 10); for (let i = 0; i < 20; i++) g.simulate(0.05); });
console.log('far (city 1):', JSON.stringify(await state()));
await ev(() => { const g = window.__game; g.player.teleport(608, -36, Math.PI, 4.5); g.face(0, -1); for (let i = 0; i < 20; i++) g.simulate(0.05); });
console.log('at the library:', JSON.stringify(await state()));
await ev(() => { const g = window.__game; g.player.teleport(608, -44, Math.PI, 4.5); g.face(0, -1); g.player.pitch = 0.05; g.player.camDist = 2.4; for (let i = 0; i < 20; i++) g.simulate(0.05); });
await new Promise((r) => setTimeout(r, 800)); await page.screenshot({ path: `${OUT}/int-library.png` });
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader|AudioContext/i.test(e)).slice(0, 3).join(' | '));
await browser.close(); server.stop();
