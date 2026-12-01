// A series of screenshots: walk up the expressway, into the tunnel, through the portal (fade to black), out of the other tunnel in the Highlands; and the roadside.
//   node tests/uat/tunnel_series.mjs      (needs: npx next build)      pictures: tests/uat/out/tunnel_series/NN_name.png
import fs from 'node:fs';
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = 'tests/uat/out/tunnel_series'; fs.mkdirSync(OUT, { recursive: true }); for (const f of fs.readdirSync(OUT)) fs.unlinkSync(`${OUT}/${f}`);
const t0 = Date.now(), log = (m) => console.log(((Date.now() - t0) / 1000).toFixed(0) + 's', m);
const server = await startServer(3201), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 720 }, errors });
await waitReady(page); await enter(page); await installHelpers(page); log('in the game');
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
await ev(() => { document.querySelector('.hud')?.style.setProperty('display', 'none'); });
let n = 0; const shot = async (name) => { n++; const f = `${OUT}/${String(n).padStart(2, '0')}_${name}.png`; await page.screenshot({ path: f }); log(`saved ${f}`); };
const place = (x, z, dx, dz, y, pitch = 0.1) => ev((x, z, dx, dz, y, pitch) => { const g = window.__game; g.go(x, z, dx, dz, y); g.player.camPitch = pitch; }, x, z, dx, dz, y, pitch);
const T = await ev(() => window.__game.world.tunnel);
// ---- 1: the expressway from outside the map to the tunnel mouth
await place(T.x + 6, -1120, 0, 1, 14, 0.25); await sim(1.5); await shot('expressway_from_beyond_the_map_edge');
await place(T.x + 6, -640, 0, 1, 12, 0.2); await sim(1.5); await shot('expressway_on_the_island');
await place(T.x + 6, T.z - 120, 0, 1, 12, 0.2); await sim(1.5); await shot('expressway_approaching_the_tunnel');
await place(T.x + 6, T.z - 22, 0, 1, 8, 0.1); await sim(1.5); await shot('tunnel_mouth');
// ---- 2: walk in (sprinting), a picture every few seconds
await ev(() => { const g = window.__game; g.face(0, 1); g.player.camPitch = 0.08; g.input.keyDown('KeyW'); g.input.keyDown('ShiftLeft'); });
for (const [name, sec] of [['going_in', 2.5], ['10m_inside', 1.5], ['inside_the_tunnel', 4], ['deep_inside', 4], ['near_the_portal', 4]]) {
  await sim(sec); const p = await ev(() => { const g = window.__game, T = g.world.tunnel, p = g.player.pos; return { a: (p.x - T.x) * T.ux + (p.z - T.z) * T.uz, trip: g.store.get().transition }; });
  log(`${name}: ${p.a.toFixed(0)} m into the tunnel`); await shot(`${name}_${Math.round(p.a)}m`); if (p.trip) break;
}
// ---- 3: the fade to black, the loading, the arrival
let sawFade = false;
for (let i = 0; i < 40 && !sawFade; i++) { await sim(0.2); sawFade = await ev(() => window.__game.store.get().fade > 0.7); }
await shot('fade_to_black');
await ev(() => { const g = window.__game; g.input.keyUp('KeyW'); g.input.keyUp('ShiftLeft'); });
let arrived = false;
for (let i = 0; i < 900 && !arrived; i++) { await sim(0.4); arrived = (await ev(() => window.__game.portals.active)) === 2; if (i % 20 === 5) await shot('loading_the_highlands'); }
log(arrived ? 'in the Highlands' : 'TIMEOUT'); await sim(2.5); await shot('arrived_inside_the_highlands_tunnel');
// ---- 4: walk out of the other tunnel
await ev(() => { const g = window.__game; g.face(0, -1); g.player.camPitch = 0.08; g.input.keyDown('KeyW'); g.input.keyDown('ShiftLeft'); });
for (const [name, sec] of [['walking_out_1', 3.5], ['walking_out_2', 4], ['walking_out_3', 4], ['at_the_mouth', 3.5], ['outside_on_the_highlands_road', 5]]) { await sim(sec); await shot(name); }
await ev(() => { const g = window.__game; g.input.keyUp('KeyW'); g.input.keyUp('ShiftLeft'); });
await ev(() => { const g = window.__game, T = g.portals.map2().portal; g.player.teleport(T.x + 30, T.z - 40, Math.PI, T.y + 6); g.face(1, -0.3); g.player.camPitch = 0.3; }); await sim(1.5); await shot('the_tunnel_hill_from_outside');
const vis = await ev(() => window.__game.portals.visibleCounts()); log('visible objects: ' + JSON.stringify(vis));
// ---- 5: the way back, and the roadside of the expressway
await ev(() => { const g = window.__game, T = g.portals.map2().portal; g.player.teleport(T.x + T.ux * (T.L - 30) + T.uz * 5, T.z + T.uz * (T.L - 30) - T.ux * 5, Math.atan2(T.ux, T.uz), T.y + 2); g.face(T.ux, T.uz); g.input.keyDown('KeyW'); });
let back = false; for (let i = 0; i < 120 && !back; i++) { await sim(0.25); back = (await ev(() => window.__game.portals.active)) === 1 && !(await ev(() => window.__game.store.get().transition)); }
await ev(() => window.__game.input.keyUp('KeyW')); log(back ? 'back in Map 1' : 'NOT back'); await sim(1.5); await shot('back_in_map_1_inside_the_tunnel');
const R = await ev(() => { const g = window.__game, S = g.roads.EXPRESSWAY_ROUTE; return { sx: S.serviceX, z0: S.service.pts[0][1], z1: S.service.pts.at(-1)[1] }; });
for (const [name, z] of [['roadside_south', R.z0 + 120], ['roadside_middle', (R.z0 + R.z1) / 2], ['roadside_north', R.z1 - 90]]) { await place(R.sx + 2, z - 30, 0.15, 1, 14, 0.12); await sim(1.5); await shot(name); }
await place(R.sx - 60, (R.z0 + R.z1) / 2, 1, 0.1, 40, 0.5); await sim(1.5); await shot('roadside_from_behind_the_buildings');
const J = await ev(() => { const r = window.__game.roads.EXPRESSWAY_ROUTE.exit.pts.at(-1); return { x: r[0], z: r[1] }; });
await place(J.x + 70, J.z - 10, -1, 0.1, 40, 0.45); await sim(1.5); await shot('branch_junction_from_the_east');
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader|ERR_CONNECTION_RESET/i.test(e)).slice(0, 5).join(' | '));
await browser.close(); server.stop(); log('DONE');
