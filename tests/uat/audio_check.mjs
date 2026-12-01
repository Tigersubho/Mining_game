// The sound system starts after a click, runs through city / office / jungle without errors, and the pause menu has its sound tab.   node tests/uat/audio_check.mjs
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const server = await startServer(3157), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1100, height: 700 }, errors });
await waitReady(page); await enter(page); await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
await page.mouse.click(300, 300); await sim(1);
console.log('ready', await ev(() => window.__game.audio.ready));
for (const [name, x, z] of [['city', 0, 140], ['ats office', 88, 170], ['jungle', -400, 300], ['sea', 600, 600]]) { await ev(({ x, z }) => window.__game.go(x, z, 0, 1, 6), { x, z }); await sim(6); console.log(name, 'ok'); }
await ev(() => window.__game.store.set({ phase: 'paused' })); await sim(0.2);
console.log('tabs', await ev(() => [...document.querySelectorAll('.pause .btn')].map((b) => b.textContent.trim()).join(' | ')));
await ev(() => [...document.querySelectorAll('.pause .btn')].find((b) => b.textContent.includes('MUSIC')).click()); await sim(0.2);
console.log('sliders', await ev(() => [...document.querySelectorAll('.pause .field span, .pause label')].map((b) => b.textContent.trim()).slice(0, 6).join(' | ')));
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader/i.test(e)).slice(0, 4).join(' | '));
await browser.close(); server.stop();
