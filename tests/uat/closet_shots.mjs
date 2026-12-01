// The AORVIS / ATS signboards, the Closet tab with each outfit worn, and City 1's working people.
//   node tests/uat/closet_shots.mjs <output dir>      (needs: npx next build)
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2];
const server = await startServer(3147), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 800 }, errors });
await waitReady(page); await enter(page); await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
const press = (code) => ev((c) => { const g = window.__game; g.input.keyDown(c); g.simulate(1 / 60); g.input.keyUp(c); g.simulate(1 / 60); }, code);
const click = (sel, text) => ev(({ sel, text }) => { const b = [...document.querySelectorAll(sel)].find((q) => q.textContent.trim().toUpperCase().includes(text) && !q.disabled); if (b) b.click(); return !!b; }, { sel, text });
const shot = async (name, x, z, dx, dz, y, pitch = 0.05, quiet = false) => { await ev(({ x, z, dx, dz, y, pitch }) => { const g = window.__game; g.player.teleport(x, z, Math.atan2(dx, dz), y); g.face(dx, dz); g.player.pitch = pitch; }, { x, z, dx, dz, y, pitch }); await sim(1.2); await pause(900); await page.screenshot({ path: `${OUT}/${name}.png` }); console.log('shot', name); };
await ev(() => { const s = document.createElement('style'); s.textContent = '.hud .col, [class*="controls"], .tl, .tr, .bl, .br { display: none !important; }'; document.head.appendChild(s); });
await shot('s1-aorvis-sign', 54, 138, 0, 1, 4, 0.22);
await shot('s2-ats-sign', 89, 138, 0, 1, 4, 0.22);
for (const [id, label] of [['army', 'CAMOUFLAGE'], ['suit', 'SUIT'], ['casual', 'CASUAL']]) {
  await press('KeyU'); await sim(0.3); await pause(500); await click('.sm-tabs button', 'CLOSET'); await pause(700); await click('.sm-item', label); await pause(900);
  if (id === 'army') await page.screenshot({ path: `${OUT}/c0-closet-tab.png` });
  await click('.sm-actions .btn', 'WEAR'); await sim(0.5); await pause(500);
  await ev(() => { const g = window.__game; g.player.camDist = 3; });
  await shot(`c1-outfit-${id}`, 0, 140, 0, 1, 4, 0.0);
}
// City 1's working people, close up
const crew = await ev(() => window.__game.npcs.people.filter((p) => p.job && /Banker|Journalist|Courier|Traffic|Lineman|Student|Barista|Window/.test(p.job)).slice(0, 6).map((p) => ({ n: p.name, j: p.job, x: p.brain.x, z: p.brain.z })));
console.log(JSON.stringify(crew));
for (const [i, p] of crew.slice(0, 4).entries()) await shot(`p${i}-${p.j.replace(/\W+/g, '')}`, p.x - 3.5, p.z - 3.5, 1, 1, 4, 0.05);
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader/i.test(e)).slice(0, 3).join(' | '));
await browser.close(); server.stop();
