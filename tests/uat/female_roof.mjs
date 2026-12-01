// Women are drawn as women; the SHMS / AORVIS / ATS / Tax roofs are solid.   node tests/uat/female_roof.mjs <outdir>
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2] ?? '.';
const server = await startServer(3175), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1100, height: 700 }, errors });
await waitReady(page); try { await enter(page); } catch (e) { console.log('ENTER FAILED'); process.exit(1); } await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
console.log('roofs', JSON.stringify(await ev(() => { const c = window.__game.world.physics.col; return { shms: c.groundY(-54, 166, 60), aorvis: c.groundY(54, 168, 60), ats: c.groundY(90, 168, 60), tax: c.groundY(-19.5, 168, 60) }; })));
const p = await ev(() => { const g = window.__game, q = g.npcs.people.find((n) => n.name === 'Priya' || n.name === 'Anika' || n.name === 'Maya' || n.name === 'Tara'); return q ? { n: q.name, x: q.brain.x, z: q.brain.z, female: q.puppet.female } : null; });
console.log('npc', JSON.stringify(p));
if (p) { await ev(({ x, z }) => { const g = window.__game; g.player.teleport(x - 2.2, z - 2.2, Math.atan2(1, 1), 11); g.face(1, 1); g.player.pitch = 0.1; g.player.camDist = 2; }, p); await sim(1); await page.screenshot({ path: `${OUT}/fem.png` }); }
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader|AudioContext/i.test(e)).slice(0, 3).join(' | '));
await browser.close(); server.stop();
