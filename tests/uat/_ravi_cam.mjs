import fs from 'node:fs';
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2];
const server = await startServer(3154), browser = await launch();
const page = await openGame(browser, server.url, { viewport: { width: 1100, height: 700 } });
await waitReady(page); await enter(page); await installHelpers(page);
await new Promise((r) => setTimeout(r, 3000));
let i = 0;
for (const [dx, dz, dy] of [[2.6, 2.6, 1.9], [-2.6, 2.2, 1.7], [0.5, -3.2, 1.5]]) {
  const data = await page.evaluate(({ dx, dz, dy }) => {
    const g = window.__game; for (let t = 0; t < 3; t += 0.05) g.simulate(0.05);
    const n = g.ats.people.operator, cam = g.camera, s = { p: cam.position.clone(), q: cam.quaternion.clone(), a: cam.aspect, f: cam.fov };
    g.go(n.x + 12, n.z + 12, 1, 1, n.y);
    cam.aspect = 1100 / 700; cam.fov = 50; cam.updateProjectionMatrix(); cam.position.set(n.x + dx, n.y + dy, n.z + dz); cam.lookAt(n.x, n.y + 1.0, n.z); cam.updateMatrixWorld(true);
    g.renderer.render(g.scene, cam); const url = g.renderer.domElement.toDataURL('image/png');
    cam.position.copy(s.p); cam.quaternion.copy(s.q); cam.aspect = s.a; cam.fov = s.f; cam.updateProjectionMatrix(); return url;
  }, { dx, dz, dy });
  fs.writeFileSync(`${OUT}/ravi-${++i}.png`, Buffer.from(data.split(',')[1], 'base64')); console.log('wrote', i);
}
await browser.close(); server.stop();
