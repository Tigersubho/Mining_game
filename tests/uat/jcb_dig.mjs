// The 3D-model taxi and safari jeep: loaded, lit, wheels roll and the front ones steer.   node tests/uat/cars_glb.mjs <outdir>
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2] ?? '.';
const server = await startServer(3195), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 800 }, errors });
await waitReady(page); try { await enter(page); } catch (e) { console.log('ENTER FAILED', errors.slice(0, 3).join(' | ').slice(0, 500)); process.exit(1); } await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
await ev(() => { const s = document.createElement('style'); s.textContent = '.col.tl,.col.tr,.help,[class*="controls"]{display:none!important}'; document.head.appendChild(s); });
const info = await ev(() => { const e = window.__game.survey.exc; return { jcb: !!e.mesh.userData.jcb }; });
for (let i = 0; i < 30 && !info.jcb; i++) { await pause(1000); if (await ev(() => !!window.__game.survey.exc.mesh.userData.jcb)) break; }
console.log('jcb installed on called excavator:', await ev(() => !!window.__game.survey.exc.mesh.userData.jcb), '| site machine:', await ev(() => !!window.__game.world.siteExc?.mesh.userData.jcb));
// send it to dig somewhere near the player
const r = await ev(() => { const g = window.__game, S = g.survey; g.player.teleport(0, 100, 0, 10); const site = { x: 20, z: 120, y: 2, depth: 2, mesh: null }; const eta = S.exc.call(site); return eta; });
console.log('eta', r);
const snap = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const log = [];
for (let i = 0; i < 400; i++) {
  await ev(() => { const g = window.__game; for (let k = 0; k < 10; k++) g.simulate(0.1); });
  const s = await ev(() => { const e = window.__game.survey.exc, J = e.mesh.userData.jcb; return { st: e.state, t: +e.t.toFixed(1), x: +e.x.toFixed(1), z: +e.z.toFixed(1), h: +e.h.toFixed(2), flip: J ? +J.flip.toFixed(2) : null, arm: J ? +J.arm.toFixed(2) : null, bucket: J ? +J.bucket.toFixed(2) : null, swing: J ? +J.swing.toFixed(2) : null, roll: J ? +J.roll.toFixed(1) : null, steer: J ? +J.steer.toFixed(2) : null }; });
  if (i % 10 === 0) log.push(JSON.stringify(s));
  if (s.st === 'driving' && !log.shotDrive && s.roll > 3) { log.shotDrive = 1; await ev(() => { const g = window.__game, e = g.survey.exc; g.player.teleport(e.x + 9, e.z, Math.atan2(-9, 0), e.y + 4); g.face(-1, 0); g.player.camDist = 7; g.player.pitch = 0.2; }); await ev(() => window.__game.simulate(0.05)); await pause(500); await snap('jcb-driving'); }
  if (s.st === 'digging' && s.t > 6 && !log.shotDig1) { log.shotDig1 = 1; await ev(() => { const g = window.__game, e = g.survey.exc; g.player.teleport(e.x + 10, e.z + 2, 0, e.y + 4); g.face(-1, 0); g.player.camDist = 8; g.player.pitch = 0.18; }); await ev(() => window.__game.simulate(0.05)); await pause(500); await snap('jcb-dig-a'); }
  if (s.st === 'digging' && s.t > 9.5 && !log.shotDig2) { log.shotDig2 = 1; await ev(() => window.__game.simulate(0.05)); await pause(500); await snap('jcb-dig-b'); }
  if (s.st === 'digging' && s.t > 12 && !log.shotDig3) { log.shotDig3 = 1; await ev(() => window.__game.simulate(0.05)); await pause(500); await snap('jcb-dig-c'); }
  if (s.st === 'done' || s.st === 'off' && i > 20) { if (!log.done) { log.done = 1; await snap('jcb-done'); } if (s.st === 'off') break; }
}
console.log(log.filter((q) => typeof q === 'string').join('\n'));
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader|AudioContext/i.test(e)).slice(0, 3).join(' | '));
await browser.close(); server.stop();
