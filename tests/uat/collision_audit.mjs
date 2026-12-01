// Finds solid-looking things the player can walk through: horizontal visual rays vs the physics world, from many ground points.   node tests/uat/collision_audit.mjs  (needs: npx next build)
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const server = await startServer(3153), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1000, height: 700 }, errors });
await waitReady(page); await enter(page); await installHelpers(page);
console.log(await page.evaluate(() => Object.keys(window.__game).join(',')));
const res = await page.evaluate(() => {
  const g = window.__game, T = g.THREE, scene = g.scene, col = g.world.physics.col, R = g.fleet && g.player ? null : null;
  scene.updateMatrixWorld(true);
  const solid = [];
  scene.traverse((o) => {
    if (!o.isMesh || !o.visible || o.isSprite) return;
    let p = o, skip = false; while (p) { if (p.userData?.fleetId || p.userData?.rider || p.isSprite) skip = true; p = p.parent; }
    if (skip) return; solid.push(o);
  });
  const people = new Set(); for (const q of g.npcs.people) q.puppet.root.traverse((o) => people.add(o)); for (const v of g.fleet.vehicles) v.mesh.traverse((o) => people.add(o));
  const targets = solid.filter((o) => !people.has(o));
  const rc = new T.Raycaster(); rc.far = 7;
  let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const bad = [], rings = [[0, 260], [260, 600], [600, 1050]]; let tested = 0;
  const hv = (x, y, z, dx, dz) => { rc.set(new T.Vector3(x, y, z), new T.Vector3(dx, 0, dz)); const h = rc.intersectObjects(targets, false)[0]; return h ?? null; };
  for (let k = 0; k < 2200; k++) {
    const [r0, r1] = rings[k % 3], r = r0 + rnd() * (r1 - r0), a = rnd() * 6.283, x = Math.cos(a) * r, z = Math.sin(a) * r;
    const gy = col.groundY(x, z, 200); if (gy === null) continue;
    tested++;
    for (let d = 0; d < 6; d++) {
      const ang = d * 1.047 + rnd(), dx = Math.sin(ang), dz = Math.cos(ang), y = gy + 1.0;
      const h = hv(x, y, z, dx, dz); if (!h || h.distance < 0.05) continue;
      if (h.object.geometry?.attributes?.position?.count > 60000 && Math.abs(h.point.y - gy) < 1.2 && h.face?.normal && Math.abs(h.face.normal.y) > 0.5) continue;
      const hi = hv(x, gy + 2.6, z, dx, dz); if (!hi || Math.abs(hi.distance - h.distance) > 0.8) continue;   // (a low shrub or a curb: no obstacle at head height)
      const hit = col.cast(x, y, z, dx, 0, dz, h.distance + 1.2);
      if (hit === null || hit > h.distance + 0.9) bad.push({ x: Math.round(x + dx * h.distance), z: Math.round(z + dz * h.distance), d: +h.distance.toFixed(1), n: h.object.name || h.object.parent?.name || h.object.type, v: h.object.geometry?.attributes?.position?.count, y: +(h.point.y - gy).toFixed(1), c: (h.object.material?.color?.getHexString?.() ?? '') + '|' + (h.object.userData?.kind ?? ''), sz: (() => { const bb = new T.Box3().setFromObject(h.object).getSize(new T.Vector3()); return [bb.x, bb.y, bb.z].map((q) => Math.round(q)).join('x'); })() });
    }
  }
  const cell = {}; for (const b of bad) { const k = `${Math.round(b.x / 25)},${Math.round(b.z / 25)}`; (cell[k] ??= []).push(b); }
  const clusters = Object.values(cell).map((v) => ({ n: v.length, at: [v[0].x, v[0].z], y: v[0].y, obj: `${v[0].n}|${v[0].v}|${v[0].sz}|${v[0].c}` })).sort((a, b) => b.n - a.n).slice(0, 70);
  return { tested, bad: bad.length, clusters };
});
console.log(JSON.stringify(res));
await browser.close(); server.stop();
