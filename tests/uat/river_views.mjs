// Views of the river / expressway crossing beyond the lake: node tests/uat/river_views.mjs <out dir> [cx cz]
import fs from 'node:fs';
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2], CX = +(process.argv[3] ?? -820), CZ = +(process.argv[4] ?? 455);
const server = await startServer(3150), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 800 }, errors });
await waitReady(page); await enter(page); await installHelpers(page);
await page.evaluate(({ x, z }) => { const g = window.__game; g.go(x + 40, z - 30, 1, 1, 30); for (let i = 0; i < 60; i++) g.simulate(1 / 20); }, { x: CX, z: CZ });
const views = [
  { name: '1-top-down', top: true },
  { name: '2-oblique-from-lake', az: 330, dist: 230, alt: 110 },
  { name: '3-oblique-from-far-end', az: 150, dist: 230, alt: 110 },
  { name: '4-side-low-along-road', az: 60, dist: 150, alt: 22 },
  { name: '5-side-low-across-river', az: 240, dist: 150, alt: 22 },
];
for (const v of views) {
  const data = await page.evaluate(({ cx, cz, v }) => {
    const g = window.__game, cam = g.camera, saved = { p: cam.position.clone(), q: cam.quaternion.clone(), near: cam.near, far: cam.far, fov: cam.fov, aspect: cam.aspect };
    cam.aspect = 1.6; cam.near = 2; cam.far = 3000; cam.fov = v.top ? 50 : 62; cam.updateProjectionMatrix(); cam.up.set(0, v.top ? 0 : 1, v.top ? -1 : 0);
    if (v.top) cam.position.set(cx, 330, cz); else { const a = (v.az * Math.PI) / 180; cam.position.set(cx + Math.sin(a) * v.dist, v.alt + 5, cz + Math.cos(a) * v.dist); }
    cam.lookAt(cx, 0, cz); cam.updateMatrixWorld(true);
    g.renderer.render(g.scene, cam); const url = g.renderer.domElement.toDataURL('image/png');
    cam.position.copy(saved.p); cam.quaternion.copy(saved.q); cam.near = saved.near; cam.far = saved.far; cam.fov = saved.fov; cam.aspect = saved.aspect; cam.up.set(0, 1, 0); cam.updateProjectionMatrix();
    return url;
  }, { cx: CX, cz: CZ, v });
  fs.writeFileSync(`${OUT}/${v.name}.png`, Buffer.from(data.split(',')[1], 'base64')); console.log('wrote', v.name);
}
console.log('errors', errors.slice(0, 3).join(' | ')); await browser.close(); server.stop();
