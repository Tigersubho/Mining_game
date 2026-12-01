import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const server = await startServer(3163), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 900, height: 600 }, errors });
await waitReady(page); await enter(page); await installHelpers(page);
console.log(JSON.stringify(await page.evaluate(() => {
  const g = window.__game, scene = g.scene, T = g.THREE; scene.updateMatrixWorld(true); const want = new Set([60, 34788, 10872, 56544, 561, 240, 104016, 6730, 154416]); const rows = [];
  scene.traverse((o) => { const n = o.geometry?.attributes?.position?.count; if (!o.isMesh || !want.has(n)) return; const b = new T.Box3().setFromObject(o), sz = b.getSize(new T.Vector3()), c = b.getCenter(new T.Vector3()); const chain = []; let p = o; while (p) { chain.push(p.name || p.type); p = p.parent; }
    rows.push({ n, name: o.name, chain: chain.slice(0, 4).join('<'), sz: [sz.x, sz.y, sz.z].map((v) => Math.round(v)), c: [c.x, c.y, c.z].map((v) => Math.round(v)), inst: !!o.isInstancedMesh, count: o.count, mat: o.material?.type, col: o.material?.color?.getHexString?.() }); });
  return rows;
})));
await browser.close(); server.stop();
