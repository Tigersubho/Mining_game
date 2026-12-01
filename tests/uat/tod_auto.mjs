// Day / midday / night: screenshots of the city and the cars in each.   node tests/uat/tod_shots.mjs <outdir>
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2] ?? '.';
const server = await startServer(3183), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 800 }, errors });
try { await waitReady(page, 60000); } catch (e) { console.log('NOT READY', errors.slice(0, 4).join(' | ').slice(0, 900)); process.exit(1); } try { await enter(page); } catch (e) { console.log('ENTER FAILED', errors.slice(0, 3).join(' | ').slice(0, 500)); process.exit(1); } await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
await ev(() => { const s = document.createElement('style'); s.textContent = '.col.tl,.col.tr,.help,[class*="controls"]{display:none!important}'; document.head.appendChild(s); });
await ev(() => { const g = window.__game; g.store.set({ settings: { ...g.store.get().settings, tod: 'auto' } }); });
const h0 = await ev(() => window.__game.tod.hour); await pause(12000); const h1 = await ev(() => window.__game.tod.hour); console.log('auto hour', h0, '->', h1);
await ev(() => { const g = window.__game; g.store.set({ settings: { ...g.store.get().settings, tod: 'night' } }); g.tod.snap('night'); });
console.log(JSON.stringify(await ev(() => { const g = window.__game; return Object.keys(g).filter((k) => /cave|water|dive|sub|player/i.test(k)); })));
await ev(() => { const g = window.__game; g.player.teleport(0, 100, 0, 10); g.face(0, 1); }); await pause(1500);
await page.screenshot({ path: `${OUT}/night-city.png` });
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader|AudioContext/i.test(e)).slice(0, 3).join(' | '));
await browser.close(); server.stop();
