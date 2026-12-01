// Top-down views of City 1 (and anywhere else): node tests/uat/aerial.mjs <out dir> [cx cz halfSize name]...
import fs from 'node:fs';
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2], args = process.argv.slice(3);
const views = []; for (let i = 0; i + 3 < args.length; i += 4) views.push({ cx: +args[i], cz: +args[i + 1], half: +args[i + 2], name: args[i + 3] });
if (!views.length) views.push({ cx: 0, cz: 140, half: 150, name: 'city1' });
const server = await startServer(3137), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 1280 }, errors });
await waitReady(page); await enter(page); await installHelpers(page);
for (const v of views) {
  const data = await page.evaluate(async ({ cx, cz, half }) => {
    const g = window.__game, THREE = g.scene.constructor && null, cam = g.camera;
    const saved = { p: cam.position.clone(), q: cam.quaternion.clone(), near: cam.near, far: cam.far, fov: cam.fov, aspect: cam.aspect, zoom: cam.zoom };
    cam.fov = 2 * Math.atan(half / 400) * 180 / Math.PI; cam.aspect = 1; cam.near = 5; cam.far = 3000; cam.updateProjectionMatrix();
    cam.position.set(cx, 400, cz); cam.up.set(0, 0, -1); cam.lookAt(cx, 0, cz); cam.updateMatrixWorld(true);
    const fog = g.scene.fog; g.scene.fog = null; g.renderer.render(g.scene, cam); g.scene.fog = fog; const url = g.renderer.domElement.toDataURL('image/png');
    cam.position.copy(saved.p); cam.quaternion.copy(saved.q); cam.near = saved.near; cam.far = saved.far; cam.fov = saved.fov; cam.aspect = saved.aspect; cam.up.set(0, 1, 0); cam.updateProjectionMatrix();
    return url;
  }, v);
  fs.writeFileSync(`${OUT}/${v.name}.png`, Buffer.from(data.split(',')[1], 'base64')); console.log('wrote', v.name);
}
await browser.close(); server.stop();
