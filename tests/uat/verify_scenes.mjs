// RAVI (Site Manager body), the dredge-boat quay, and the live GPR radargram. node tests/uat/verify_scenes.mjs <out dir>
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2];
const server = await startServer(3151), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 760 }, errors });
await waitReady(page); await enter(page); await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
const shot = async (n) => { await pause(900); await page.screenshot({ path: `${OUT}/${n}.png` }); console.log('shot', n); };
const near = async (who) => { const p = await ev((who) => { const n = window.__game.ats.people[who]; return n ? { x: n.x, z: n.z, y: n.y } : null; }, who); console.log(who, JSON.stringify(p)); return p; };
await sim(8); await pause(2500);   // let the GLB body of RAVI arrive
let p = await near('operator');
if (p) { await ev(({ x, z, y }) => { const g = window.__game; g.go(x + 3.5, z + 3.5, -1, -1, y + 1); g.player.camDist = 4; g.player.pitch = 0.1; }, p); await sim(1.5); await shot('ravi-near-jcbs'); }
p = await near('captain');
if (p) { await ev(({ x, z, y }) => { const g = window.__game; g.go(x + 6, z + 6, -1, -1, y + 1); g.player.camDist = 7; g.player.pitch = 0.2; }, p); await sim(1.5); await shot('quay-captain-boat'); }
// GPR over a deposit
const d = await ev(() => { const g = window.__game, f = g.survey.geo.deposits.find((q) => (q.layer ?? 'surface') === 'surface'); return { x: f.x, z: f.z }; });
await ev(({ x, z }) => { const g = window.__game; g.go(x, z - 22, 0, 1); g.survey.deploy('gpr', 'hand'); }, d);
await ev(() => { const g = window.__game; g.input.keyDown('KeyW'); });
for (let i = 0; i < 6; i++) { await sim(1.2); await pause(150); }
await shot('gpr-live-walking'); 
await sim(3); await shot('gpr-live-after');
await ev(() => window.__game.input.keyUp('KeyW'));
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall/i.test(e)).slice(0, 4).join(' | '));
await browser.close(); server.stop();
