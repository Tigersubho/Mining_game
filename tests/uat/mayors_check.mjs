// A Mayor's offer arrives, J shows it, accept -> rate -> agreed; the SHMS list is grouped by city.   node tests/uat/mayors_check.mjs
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const server = await startServer(3167), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1100, height: 760 }, errors });
await waitReady(page); try { await enter(page); } catch (e) { console.log('ENTER FAILED', errors.slice(0, 3).join(' | ').slice(0, 600)); process.exit(1); } await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
const press = (code) => ev((c) => { const g = window.__game; g.input.keyDown(c); g.simulate(1 / 60); g.input.keyUp(c); g.simulate(1 / 60); }, code);
await ev(() => window.__game.ats.state_().clients.nextAt = 1e9);        // no businessman in this check
await sim(100);
console.log('registry', JSON.stringify(await ev(() => { const r = window.__game.mayors.registry(); return { n: r.length, c1: r.filter((b) => b.city === 'city1').length, c2: r.filter((b) => b.city === 'city2').length }; })));
const st = await ev(() => window.__game.mayors.view());
console.log('offer', st.offer && [st.offer.mayor.name, st.offer.bridgeName, st.offer.status].join(' | '));
await press('KeyJ'); await sim(0.5);
console.log('panel', await ev(() => document.querySelector('.ats-card')?.innerText?.replace(/\n+/g, ' / ').slice(0, 260)));
await ev(() => { const b = [...document.querySelectorAll('.ats-card .btn')].find((q) => q.textContent.trim() === 'ACCEPT'); b?.click(); }); await sim(0.3);
console.log('after accept', JSON.stringify(await ev(() => window.__game.mayors.view().contracts.map((c) => [c.id, c.state, c.negotiation?.line]))));
await ev(() => { const g = window.__game, c = g.mayors.view().contracts[0]; g.mayors.propose(c.id, 100); }); await sim(0.3);
console.log('rate', JSON.stringify(await ev(() => window.__game.mayors.view().contracts.map((c) => [c.id, c.state, c.rate]))));
await sim(0.3); console.log('notes', JSON.stringify(await ev(() => window.__game.mayors.view().notes.map((n) => n.text))));
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader|AudioContext/i.test(e)).slice(0, 3).join(' | '));
await browser.close(); server.stop();
