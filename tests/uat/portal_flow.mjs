// Drive to the tunnel portal: fade to black, the Highlands load, you appear in its tunnel, drive out, and come back.   node tests/uat/portal_flow.mjs   (needs: npx next build)
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const t0 = Date.now(), log = (m) => console.log(((Date.now() - t0) / 1000).toFixed(0) + 's', m);
const server = await startServer(3190), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 720 }, errors });
await waitReady(page); await enter(page); await installHelpers(page); log('in the game');
const ev = (fn, ...a) => page.evaluate(fn, ...a);
let bad = 0; const ok = (name, cond, extra = '') => { log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!cond) bad++; };
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
await ev(() => { document.querySelector('.hud')?.style.setProperty('display', 'none'); });

// ---- Map 1: remember the traffic, walk into the portal end of the tunnel
const before = await ev(() => { const g = window.__game; return { cars: g.fleet.vehicles.slice(0, 8).map((v) => [v.x, v.z]), here: g.portals.active }; });
ok('starts in Map 1', before.here === 1);
await ev(() => { const g = window.__game, T = g.world.tunnel; g.player.teleport(T.x + T.ux * (T.L - 30) + T.uz * 5, T.z + T.uz * (T.L - 30) - T.ux * 5, Math.atan2(T.ux, T.uz), T.y + 2); });
await sim(1);
const shot = async (name) => page.screenshot({ path: `tests/uat/out/portal_${name}.png` });
await ev(() => { const g = window.__game, T = g.world.tunnel; g.face(T.ux, T.uz); g.player.camPitch = 0.1; }); await sim(0.2);
await ev(() => { const g = window.__game; g.input.keyDown('KeyW'); });
let went = false;
for (let i = 0; i < 60 && !went; i++) { await sim(0.25); went = await ev(() => window.__game.store.get().transition); }
await ev(() => window.__game.input.keyUp('KeyW'));
ok('walking into the portal starts the trip', went);
await sim(0.6); const mid = await ev(() => { const s = window.__game.store.get(); return { fade: s.fade, text: s.fadeText }; }); await shot('fade'); ok('the screen goes black with a message', mid.fade > 0.3 && /HIGHLANDS/.test(mid.text), JSON.stringify(mid));
// the first trip loads Map 2 (a big build): keep the clock ticking until it is done
let arrived = false;
for (let i = 0; i < 600 && !arrived; i++) { await sim(0.5); arrived = (await ev(() => window.__game.portals.active)) === 2; }
log(arrived ? 'arrived' : 'timeout');
ok('Map 2 is built and active', arrived);
await sim(1.5);
const m2 = await ev(() => { const g = window.__game, p = g.player.pos, T = g.portals.map2()?.portal; return { p: [p.x, p.y, p.z], inside: !!T?.inside(p.x, p.y, p.z), ground: g.world.physics.col.surfaceY(p.x, p.z, p.y + 2), map: g.store.get().map, region: g.store.get().region, transition: g.store.get().transition, fade: g.store.get().fade }; });
ok('you are inside the Highlands tunnel, on its floor', m2.inside && Math.abs(m2.p[1] - 61.8) < 1.5, JSON.stringify(m2));
ok('the screen is clear again', !m2.transition && m2.fade === 0);
const vis2 = await ev(() => window.__game.portals.visibleCounts()); ok('in Map 2 nothing of Map 1 is visible (never side by side)', vis2.map1 === 0 && vis2.map2 > 0, JSON.stringify(vis2));
await sim(1); await shot('arrived');
// the traffic of Map 1 stood still while you were away
const frozen = await ev(() => { const g = window.__game; return g.fleet.vehicles.slice(0, 8).map((v) => [v.x, v.z]); });
ok('Map 1 traffic is paused while you are in Map 2', frozen.every((q, i) => Math.hypot(q[0] - before.cars[i][0], q[1] - before.cars[i][1]) < 30));
// ---- walk out of the tunnel mouth onto the Highlands road
await ev(() => { const g = window.__game; g.face(0, -1); g.player.camPitch = 0.12; g.input.keyDown('KeyW'); g.input.keyDown('ShiftLeft'); });
await sim(14); await ev(() => { const g = window.__game; g.input.keyUp('KeyW'); g.input.keyUp('ShiftLeft'); });
const out = await ev(() => { const g = window.__game, p = g.player.pos, T = g.portals.map2().portal; return { z: p.z, mouth: T.z, y: p.y, still: g.portals.active }; });
ok('you can walk out of the mouth onto the road (and are still in Map 2)', out.z < out.mouth - 20 && out.still === 2 && Math.abs(out.y - 60) < 1.5, JSON.stringify(out)); await shot('mouth');
// ---- the way back
await ev(() => { const g = window.__game, T = g.portals.map2().portal; g.player.teleport(T.x + T.ux * (T.L - 30) + T.uz * 5, T.z + T.uz * (T.L - 30) - T.ux * 5, Math.atan2(T.ux, T.uz), T.y + 2); g.face(T.ux, T.uz); g.input.keyDown('KeyW'); });
let back = false; for (let i = 0; i < 80 && !back; i++) { await sim(0.25); back = (await ev(() => window.__game.portals.active)) === 1 && !(await ev(() => window.__game.store.get().transition)); }
await ev(() => window.__game.input.keyUp('KeyW'));
ok('the same tunnel brings you back to Map 1', back);
const home = await ev(() => { const g = window.__game, p = g.player.pos, T = g.world.tunnel; return { p: [p.x, p.y, p.z], inside: T.inside(p.x, p.y, p.z), map: g.store.get().map }; });
ok('you are back inside the Map 1 tunnel', home.inside && home.map === 1, JSON.stringify(home));
const vis1 = await ev(() => window.__game.portals.visibleCounts()); ok('back in Map 1 nothing of Map 2 is visible, Map 1 is all there', vis1.map2 === 0 && vis1.map1 > 20, JSON.stringify(vis1));
await sim(2); const resumed = await ev(() => window.__game.fleet.vehicles.slice(0, 8).some((v, i) => true)); await shot('home');
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader|ERR_CONNECTION_RESET/i.test(e)).slice(0, 5).join(' | '));
log(bad ? `${bad} FAILED` : 'ALL PASSED'); await browser.close(); server.stop(); process.exit(bad ? 1 : 0);
