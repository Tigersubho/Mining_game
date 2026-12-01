// Solid-looking things seen from ABOVE that a helicopter / jumper would pass through: visual top vs physics top at many points (plus dense around the stations).
//   node tests/uat/collision_roofs.mjs   (needs: npx next build)
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const server = await startServer(3161), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 900, height: 600 }, errors });
await waitReady(page); await enter(page); await installHelpers(page);
const res = await page.evaluate(() => {
  const g = window.__game, T = g.THREE, scene = g.scene, col = g.world.physics.col;
  scene.updateMatrixWorld(true);
  const skip = new Set(); for (const q of g.npcs.people) q.puppet.root.traverse((o) => skip.add(o)); for (const v of g.fleet.vehicles) v.mesh.traverse((o) => skip.add(o));
  const targets = []; scene.traverse((o) => { if (o.isMesh && o.visible && !o.isSprite && !skip.has(o) && o.geometry?.attributes?.position?.count < 60000 && !o.isInstancedMesh) targets.push(o); });
  const rc = new T.Raycaster(); rc.far = 400; const down = new T.Vector3(0, -1, 0);
  const pts = []; let seed = 11; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let k = 0; k < 3500; k++) { const r = Math.sqrt(rnd()) * 1060, a = rnd() * 6.283; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
  for (const s of [{ x: -236, z: 194 }, { x: -695, z: -263 }, { x: 659, z: -181 }]) for (let k = 0; k < 500; k++) pts.push([s.x + (rnd() - 0.5) * 70, s.z + (rnd() - 0.5) * 70]);
  const bad = []; let tested = 0;
  for (const [x, z] of pts) {
    rc.set(new T.Vector3(x, 300, z), down); const h = rc.intersectObjects(targets, false)[0]; if (!h) continue; tested++;
    const top = h.point.y, phys = col.groundY(x, z, 300);
    if (top > 100 || top < 0.3) continue;   // (sky, clouds, the sea)
    if (phys === null || top > phys + 0.9) bad.push({ x: Math.round(x), z: Math.round(z), top: +top.toFixed(1), phys: phys === null ? null : +phys.toFixed(1), n: h.object.name || h.object.parent?.name || h.object.type, v: h.object.geometry.attributes.position.count });
  }
  const cell = {}; for (const b of bad) { const k = `${Math.round(b.x / 25)},${Math.round(b.z / 25)}`; (cell[k] ??= []).push(b); }
  const clusters = Object.values(cell).map((v) => ({ n: v.length, at: [v[0].x, v[0].z], top: v[0].top, phys: v[0].phys, obj: `${v[0].n}|${v[0].v}` })).sort((a, b) => b.n - a.n).slice(0, 60);
  return { tested, bad: bad.length, clusters };
});
console.log(JSON.stringify(res));
await browser.close(); server.stop();
