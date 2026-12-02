// The Golden River Casino: exterior, floor, bar, nightclub, car park. node tests/uat/casino_views.mjs <out dir>
import fs from 'node:fs';
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2];
const server = await startServer(3158), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1200, height: 750 }, errors });
page.on('error', (e) => console.log('PAGE CRASH', e.message));
await waitReady(page); await enter(page); await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
// [name, player stand (x,z,y), camera pos, look at]
const views = [
  ['1-exterior-from-road', [800, 10, 13], [758, 24, -45], [880, 15, 10]],
  ['2-forecourt-facade', [815, 10, 12.4], [800, 17, 18], [870, 15, 8]],
  ['3-aerial', [815, 10, 12.4], [720, 120, -110], [885, 12, 10]],
  ['4-gaming-floor', [868, 10, 12.4], [862, 16.5, 4], [905, 13, 14]],
  ['5-bar', [900, 45, 12.4], [897, 15.5, 38], [915, 13.5, 62]],
  ['6-nightclub', [915, -4, 19.8], [914, 23.5, 12], [942, 20.5, -6]],
  ['7-car-park', [835, 20, 8.8], [828, 11, 30], [875, 9.6, 0]],
];
for (const [name, p, c, l] of views) {
  try {
    const r = await ev(({ p, c, l }) => {
      const g = window.__game; g.go(p[0], p[1], 1, 0, p[2]); for (let i = 0; i < 40; i++) g.simulate(0.05);
      const cam = g.camera, s = { p: cam.position.clone(), q: cam.quaternion.clone(), a: cam.aspect, f: cam.fov };
      cam.aspect = 1.6; cam.fov = 62; cam.updateProjectionMatrix(); cam.position.set(...c); cam.lookAt(...l); cam.updateMatrixWorld(true);
      g.renderer.info.autoReset = false; g.renderer.info.reset(); g.renderer.render(g.scene, cam); const url = g.renderer.domElement.toDataURL('image/png');
      const info = { calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles }; g.renderer.info.autoReset = true;
      cam.position.copy(s.p); cam.quaternion.copy(s.q); cam.aspect = s.a; cam.fov = s.f; cam.updateProjectionMatrix();
      return { url, info };
    }, { p, c, l });
    fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.url.split(',')[1], 'base64')); console.log(name, JSON.stringify(r.info));
  } catch (e) { console.log(name, 'FAIL', e.message.slice(0, 200)); break; }
}
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall/i.test(e)).slice(0, 5).join(' | '));
await browser.close().catch(() => {}); server.stop();
