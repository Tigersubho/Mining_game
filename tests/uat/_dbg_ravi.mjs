import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const server = await startServer(3153), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, {}); 
page.on('console', (m) => console.log('console', m.type(), m.text().slice(0, 200)));
await waitReady(page); await enter(page); await installHelpers(page);
await new Promise((r) => setTimeout(r, 4000));
console.log(JSON.stringify(await page.evaluate(async () => {
  const g = window.__game; for (let t = 0; t < 6; t += 0.05) g.simulate(0.05);
  const n = g.ats.people.operator, r = n.p.root; let meshes = 0, vis = 0; r.traverse((o) => { if (o.isMesh) { meshes++; if (o.visible) vis++; } });
  const r2 = await fetch('/models/site_manager.glb'); 
  return { ctor: n.p.constructor.name, rootVisible: r.visible, parent: r.parent?.type, pos: r.position.toArray().map((v) => +v.toFixed(2)), scale: r.scale.toArray(), meshes, vis, shown: n.shown, mode: n.mode, fetch: r2.status, y: n.y, x: n.x, z: n.z };
})));
await browser.close(); server.stop();
