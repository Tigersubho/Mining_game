// The SENSOR STORE: buy at the SHMS monitor, cash goes down, stock is kept, the cap holds.   node tests/uat/shop_check.mjs <outdir>
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2] ?? '.';
const server = await startServer(3171), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 800 }, errors });
await waitReady(page); try { await enter(page); } catch (e) { console.log('ENTER FAILED', errors.slice(0, 3).join(' | ').slice(0, 600)); process.exit(1); } await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
await ev(() => { const g = window.__game; g.ats.state_().clients.nextAt = 1e9; g.ats.state_().wallet = 20000; g.ats.refresh(); g.shms.openPanel(); }); await sim(0.5);
await ev(() => { [...document.querySelectorAll('.sh-tabs button')].find((b) => b.textContent.includes('SENSOR STORE')).click(); }); await sim(0.4);
console.log('store', await ev(() => document.querySelector('.sh-store')?.innerText?.replace(/\n+/g, ' / ').slice(0, 300)));
await ev(() => { const b = [...document.querySelectorAll('.sh-store .btn')].find((q) => q.textContent.includes('BUY 1')); b.click(); }); await sim(0.4);
console.log('after buy', JSON.stringify(await ev(() => { const g = window.__game; return { cash: g.ats.cash(), inv: g.shms.inventory, units: g.shms.shop.units.length }; })));
await page.screenshot({ path: `${OUT}/store.png` });
console.log('cap', JSON.stringify(await ev(() => { const g = window.__game, r = g.shms.buy('tilt', 99); return [r.ok, r.reason]; })), 'cash still', await ev(() => window.__game.ats.cash()));
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader|AudioContext/i.test(e)).slice(0, 3).join(' | '));
await browser.close(); server.stop();
