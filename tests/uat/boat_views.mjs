// The dredge boat: docked, sailing (mast folded), drilling. node tests/uat/boat_views.mjs <out dir>
import fs from 'node:fs';
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2];
const server = await startServer(3156), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1100, height: 700 }, errors });
await waitReady(page); await enter(page); await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
await ev(() => { const g = window.__game; for (let t = 0; t < 4; t += 0.05) g.simulate(0.05); });
const snap = async (name, dx, dy, dz) => {
  const data = await ev(({ dx, dy, dz }) => {
    const g = window.__game, b = g.survey.boatExc, m = b.mesh, cam = g.camera, s = { p: cam.position.clone(), q: cam.quaternion.clone(), a: cam.aspect, f: cam.fov };
    g.go(m.position.x + 40, m.position.z + 40, 1, 1, 30);   // keep the world around the boat loaded
    cam.aspect = 1100 / 700; cam.fov = 55; cam.updateProjectionMatrix(); cam.position.set(m.position.x + dx, m.position.y + dy, m.position.z + dz); cam.lookAt(m.position.x, m.position.y + 1.2, m.position.z); cam.updateMatrixWorld(true);
    g.renderer.render(g.scene, cam); const url = g.renderer.domElement.toDataURL('image/png');
    cam.position.copy(s.p); cam.quaternion.copy(s.q); cam.aspect = s.a; cam.fov = s.f; cam.updateProjectionMatrix();
    return { url, state: b.state, t: +(b.t ?? 0).toFixed(1), prog: +b.progress.toFixed(2), roll: +(b.q?.roll ?? 0).toFixed(3) };
  }, { dx, dy, dz });
  fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(data.url.split(',')[1], 'base64')); console.log(name, data.state, data.t, data.prog);
};
const step = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
await snap('1-docked-bow', 9, 4, 12); await snap('2-docked-side', -12, 3, 2);
const ok = await ev(() => { const g = window.__game, d = g.survey.geo.deposits.find((q) => q.layer === 'water' && q.waterDepth >= 3); const eta = g.survey.boatExc.call({ x: d.x, z: d.z, y: 0, depth: d.depth ?? 2, layer: 'water', machine: true, done: false }); return { d: d && [Math.round(d.x), Math.round(d.z), d.waterDepth], eta }; });
console.log(JSON.stringify(ok));
await step(4); await snap('3-sailing-early', 10, 4, 10);
await step(10); await snap('4-sailing', 12, 5, 12);
for (let i = 0; i < 12; i++) { await step(4); const st = await ev(() => window.__game.survey.boatExc.state); if (st === 'digging') break; }
await snap('5-arrived-arm-out', 9, 4, 9); await step(5); await snap('6-drilling', 9, 3, 7); await step(6); await snap('7-drilling-deep', -8, 3, 8);
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall/i.test(e)).slice(0, 4).join(' | '));
await browser.close(); server.stop();
