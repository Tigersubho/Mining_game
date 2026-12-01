// The railway in the real game: the doubled island from above, each station with the train and its passengers, a bridge, the village, both tunnel portals.
//   node tests/uat/rail_shots.mjs <output dir>      (needs: npx next build)
import fs from 'node:fs';
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
import { RAIL } from '../../src/engine/world/railway.js';
import { onStation, VILLAGE } from '../../src/engine/world/railwayBuild.js';
const OUT = process.argv[2];
const server = await startServer(3141), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 800 }, errors });
await waitReady(page); await enter(page); await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
await ev(() => { const s = document.createElement('style'); s.textContent = '.hud .col, [class*="controls"], .tl, .tr, .bl, .br, .compass { display: none !important; }'; document.head.appendChild(s); });
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.1) g.simulate(0.1); }, sec);
const simUntil = (cond, max = 400) => ev(({ cond, max }) => { const g = window.__game, f = new Function('r', `return ${cond}`); for (let t = 0; t < max; t += 0.1) { if (f(g.rail)) return t; g.simulate(0.1); } return -1; }, { cond, max });
const shot = async (name, x, z, y, dx, dz, pitch = 0.05) => { await ev(({ x, z, y, dx, dz, pitch }) => { const g = window.__game; g.player.teleport(x, z, Math.atan2(dx, dz), y + 3); g.face(dx, dz); g.player.pitch = pitch; }, { x, z, y, dx, dz, pitch }); await sim(1.5); await pause(900); await page.screenshot({ path: `${OUT}/${name}.png` }); console.log('shot', name); };
const aerial = async (name, cx, cz, half) => {
  const url = await ev(({ cx, cz, half }) => { const g = window.__game, cam = g.camera, sv = { p: cam.position.clone(), q: cam.quaternion.clone(), near: cam.near, far: cam.far, fov: cam.fov, aspect: cam.aspect }, H = Math.max(400, half * 1.5);
    cam.fov = 2 * Math.atan(half / H) * 180 / Math.PI; cam.aspect = 1; cam.near = 5; cam.far = 8000; cam.updateProjectionMatrix(); cam.position.set(cx, H, cz); cam.up.set(0, 0, -1); cam.lookAt(cx, 0, cz); cam.updateMatrixWorld(true);
    const fog = g.scene.fog; g.scene.fog = null; g.renderer.render(g.scene, cam); g.scene.fog = fog; const d = g.renderer.domElement.toDataURL('image/png');
    cam.position.copy(sv.p); cam.quaternion.copy(sv.q); cam.near = sv.near; cam.far = sv.far; cam.fov = sv.fov; cam.aspect = sv.aspect; cam.up.set(0, 1, 0); cam.updateProjectionMatrix(); return d; }, { cx, cz, half });
  fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(',')[1], 'base64')); console.log('aerial', name);
};
const [city, village, gw] = RAIL.stations;
await aerial('00-island', 0, 0, 1190);
await aerial('01-rail-east', 380, -330, 420);
await aerial('02-rail-west', -430, -150, 420);
// the train at the City 1 platform, with the people boarding
let p = onStation(city, -16, 4.2); await sim(3);
await shot('10-city-station-train', p.x, p.z, city.y + 0.5, city.ux, city.uz, 0.08);
p = onStation(city, 14, 4.2); await shot('11-city-station-passengers', p.x, p.z, city.y + 0.5, -city.nx * city.side + city.ux * 0.4, -city.nz * city.side + city.uz * 0.4, 0.05);
const b1 = RAIL.bridges[0], bm = RAIL.sample((b1.s0 + b1.s1) / 2);
await shot('12-bridge-1', bm.x + bm.ux * 38 - bm.uz * 14, bm.z + bm.uz * 38 + bm.ux * 14, bm.y + 1, -bm.ux + bm.uz * 0.45, -bm.uz - bm.ux * 0.45, 0.12);
// the train arrives at the village halt
const t1 = await simUntil('r.state === "dwell" && r.idx === 1', 600); console.log('train at village after', t1);
p = onStation(village, -20, 5); await shot('20-village-halt-train', p.x, p.z, village.y + 0.5, village.ux, village.uz, 0.08);
await shot('21-village', VILLAGE.x - 20, VILLAGE.z - 6, VILLAGE.y + 1, 1, 0.3, 0.12);
await shot('22-village-from-halt', onStation(village, 8, 12).x, onStation(village, 8, 12).z, village.y + 1, VILLAGE.x - onStation(village, 8, 12).x, VILLAGE.z - onStation(village, 8, 12).z, 0.08);
// the two tunnels
for (const [i, t] of RAIL.tunnels.entries()) { const q = RAIL.sample(t.portalA), r = RAIL.sample(t.portalA - 30); await shot(`3${i}-tunnel-${i + 1}-portal`, r.x - r.uz * 5, r.z + r.ux * 5, r.y + 1.5, q.x - r.x + q.uz * 0.15, q.z - r.z - q.ux * 0.15, 0.1); }
const t2 = await simUntil('r.state === "dwell" && r.idx === 2', 900); console.log('train at Guwahati after', t2);
p = onStation(gw, -16, 4.2); await shot('40-guwahati-terminus', p.x, p.z, gw.y + 0.5, gw.ux, gw.uz, 0.08);
await shot('41-guwahati-platform', onStation(gw, 12, 4.4).x, onStation(gw, 12, 4.4).z, gw.y + 0.5, -gw.nx * gw.side, -gw.nz * gw.side, 0.05);
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader/i.test(e)).slice(0, 3).join(' | '));
await browser.close(); server.stop();
