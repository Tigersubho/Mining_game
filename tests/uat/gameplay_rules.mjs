// The whole exploration loop in a real browser: pickaxe / sensor swap, deposits that survive the 15-minute shift,
// automatic resolve after a find, the X on an empty marker, dismissed ground staying dismissed, an underwater dig, the M map.
//   node tests/uat/gameplay_rules.mjs <output dir>      (needs: npx next build)
import { startServer, launch, openGame, waitReady } from './lib.mjs';
const OUT = process.argv[2];
const server = await startServer(3118), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1400, height: 900 }, mobile: false, errors });
await waitReady(page); await page.click('.start .btn.primary'); await page.waitForSelector('.hud');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const say = (...a) => console.log(...a);
let fail = 0; const check = (name, ok, extra = '') => { if (!ok) fail++; say(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); };

// ---- 3. nothing lying about
check('no mineral nodes above ground at the start', await ev(() => window.__game.world.ore.nodes.length === 0));

// ---- 1. pickaxe and sensor
const eq = await ev(() => {
  const g = window.__game, P = g.player, S = g.survey, out = {};
  S.deploy('mag', 'hand'); out.handSensor = [S.tool, P.char.tool];
  for (let k = 0; k < 60; k++) { P.teleport(30 + k * 0.5, 40, 0); g.simulate(0.12); }
  out.n1 = S.primary('mag').count; const anom1 = S.anomalies.length;
  P.swapTool(); out.pick = [S.tool, P.char.tool, P.equipped]; out.n2 = S.primary('mag').count; out.anom2 = S.anomalies.length === anom1;
  P.swapTool(); out.back = [S.tool, P.char.tool]; out.n3 = S.primary('mag').count;
  S.deploy('gamma', 'hand'); P.swapTool(); out.otherSensorStillSwaps = S.tool === 'pick'; out.magKept = S.primary('mag').count === out.n1;
  P.swapTool(); S.deploy('mag', 'hand');
  return out;
});
check('sensor in hand, Q gives the pickaxe, Q again gives the sensor back', eq.handSensor.join() === 'sensor,sensor' && eq.pick.join() === 'pick,pick,true' && eq.back.join() === 'sensor,sensor', JSON.stringify(eq));
check('swapping never erases survey data', eq.n1 > 20 && eq.n2 === eq.n1 && eq.n3 === eq.n1 && eq.magKept && eq.anom2);

// ---- 2 + 4. a find that survives two shifts, then gets excavated
const found = await ev(() => {
  const g = window.__game, P = g.player, S = g.survey, geo = S.geo;
  const D = geo.deposits.filter((d) => d.layer === 'surface' && d.depth <= 1.5 && d.props.mag >= 90 && Math.hypot(d.x, d.z) < 420 && !d.protected)
    .sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
  S.deploy('mag', 'hand');
  let dir = 1;
  for (let lx = -22; lx <= 22; lx += 5, dir = -dir) for (let k = 0; k <= 90; k++) { P.teleport(D.x + lx, D.z + (dir > 0 ? -22 + k * 0.5 : 22 - k * 0.5), 0); g.simulate(0.12); }
  const near = S.anomalies.filter((a) => a.layer === 'surface' && Math.hypot(a.x - D.x, a.z - D.z) < 25).sort((a, b) => Math.hypot(a.x - D.x, a.z - D.z) - Math.hypot(b.x - D.x, b.z - D.z));
  return { id: D.id, type: D.type, x: D.x, z: D.z, qty: D.quantity, anomalies: near.length, hasFeature: near.length ? near[0].featureId : null, firstId: near[0]?.id ?? null };
});
say('deposit', JSON.stringify(found));
check('the sensor found an anomaly over the deposit and registered the real deposit behind it', found.anomalies > 0 && found.hasFeature !== null);
const saved = await ev(({ firstId }) => { const S = window.__game.survey, w = S.saveAnomaly(firstId); return w ? { id: w.id, x: w.x, z: w.z, depositId: w.depositId } : null; }, found);
check('saved the location (waypoint carries the deposit id)', !!saved && saved.depositId === found.id, JSON.stringify(saved));
const afterShift = await ev(({ id, x, z, qty, type }, w) => {
  const g = window.__game, S = g.survey, geo = S.geo, out = {};
  for (let i = 0; i < 2; i++) { g.spread.skip(); g.simulate(0.2); }
  out.epoch = g.spread.epoch; const D = geo.features.find((f) => f.id === id);
  out.same = !!D && D.x === x && D.z === z && D.quantity === qty && D.type === type;
  const wp = S.waypoints.find((q) => q.id === w.id); out.waypoint = !!wp && wp.x === w.x && wp.z === w.z && wp.status === 'active';
  out.anomalyKept = S.anomalies.some((a) => a.featureId === id);
  return out;
}, found, saved);
check('two shifts later the deposit and the saved location are unchanged', afterShift.same && afterShift.waypoint && afterShift.epoch >= 2, JSON.stringify(afterShift));
check('the detected anomaly itself survived the shift', afterShift.anomalyKept);

const dug = await ev(({ id, x, z }, w) => {
  const g = window.__game, P = g.player, S = g.survey, n0 = S.finds.length;
  P.teleport(x, z - 1, 0); S.deploy('mag', 'hand');
  for (let i = 0; i < 30 && S.finds.length === n0; i++) S.dig(x, z, P.pos.y);
  const wp = S.waypoints.find((q) => q.id === w.id);
  return { finds: S.finds.length - n0, status: wp.status, state: S.stateOf(wp), anomalyStatus: S.anomalies.filter((a) => a.featureId === id).map((a) => a.status), listed: g.store.get().survey.waypoints.some((q) => q.id === w.id), activeAnomalies: g.store.get().survey.list.filter((a) => Math.hypot(a.x - x, a.z - z) < 22).length, ore: g.world.ore.nodes.length };
}, found, saved);
check('excavating the deposit exposes ore and auto-resolves the marker', dug.finds === 1 && dug.status === 'resolved' && dug.state === 'EXCAVATED - DEPOSIT FOUND' && dug.ore === 1, JSON.stringify(dug));
check('...its anomaly is resolved, off the active list and the map', dug.anomalyStatus.every((s) => s === 'resolved') && !dug.listed && dug.activeAnomalies === 0);

// ---- 5 + 8. an empty pit: X removes only that marker, and it never comes back
const empty = await ev(() => {
  const g = window.__game, P = g.player, S = g.survey, geo = S.geo, out = {};
  const free = (x, z) => geo.features.every((f) => f.layer !== 'surface' || Math.hypot(f.x - x, f.z - z) > 40) && Math.hypot(x, z) > 80;
  let x = 120, z = -150; while (!free(x, z) || !geo.land(x, z)) { x += 17; z += 9; }
  const other = S.addMarker(x + 70, z + 20); // an unrelated saved location nearby
  P.teleport(x, z, 0); S.deploy('mag', 'hand');
  const w = S.addMarker(x, z); const wasX = S.waypoints.filter((q) => q.id === w.id).length;
  for (let k = 0; k < 20; k++) { P.teleport(x, z, 0); g.simulate(0.2); }
  out.visited = S.stateOf(S.waypoints.find((q) => q.id === w.id));
  const n0 = S.finds.length; for (let i = 0; i < 30 && S.excavations.filter((e) => e.done && Math.hypot(e.x - x, e.z - z) < 3).length === 0; i++) S.dig(x, z, P.pos.y);
  const wp = S.waypoints.find((q) => q.id === w.id);
  out.afterDig = [wp.status, S.stateOf(wp)]; out.finds = S.finds.length - n0;
  out.xShown = g.store.get().survey.waypoints.find((q) => q.id === w.id)?.status;
  out.otherStatus = S.waypoints.find((q) => q.id === other.id).status;
  S.dismissWaypoint(w.id);
  out.dismissed = S.waypoints.find((q) => q.id === w.id).status; out.otherAfter = S.waypoints.find((q) => q.id === other.id).status;
  out.listedAfter = g.store.get().survey.waypoints.some((q) => q.id === w.id);
  for (let i = 0; i < 3; i++) { g.spread.skip(); g.simulate(0.2); }
  out.noRoll = geo.features.filter((f) => !f.protected && f.layer === 'surface' && Math.hypot(f.x - x, f.z - z) < 22).length;
  out.stillDismissed = S.waypoints.find((q) => q.id === w.id).status; out.anomaliesHere = S.anomalies.filter((a) => Math.hypot(a.x - x, a.z - z) < 22).length;
  out.otherKept = S.waypoints.some((q) => q.id === other.id); out.resolvedKept = S.waypoints.some((q) => q.id === window.__saved);
  return out;
});
check('a visit is recorded (VISITED)', empty.visited === 'VISITED', empty.visited);
check('an empty pit makes the marker EXCAVATED - NOTHING FOUND (the X appears)', empty.afterDig[0] === 'empty' && empty.afterDig[1] === 'EXCAVATED - NOTHING FOUND' && empty.xShown === 'empty' && empty.finds === 0, JSON.stringify(empty.afterDig));
check('X dismisses only that marker', empty.dismissed === 'dismissed' && empty.otherAfter === 'active' && empty.otherKept && !empty.listedAfter, JSON.stringify({ d: empty.dismissed, other: empty.otherAfter }));
check('after three more shifts nothing is rolled on dismissed ground and it stays dismissed', empty.noRoll === 0 && empty.stillDismissed === 'dismissed' && empty.anomaliesHere === 0, JSON.stringify({ noRoll: empty.noRoll, anomalies: empty.anomaliesHere }));

// ---- 6 + 10. underwater: shallow, reachable, hand-dug
const wet = await ev(() => {
  const g = window.__game, S = g.survey, P = g.player, out = {};
  const bad = S.geo.deposits.filter((d) => d.layer === 'water' && (g.world.waterLevelAt?.(d.x, d.z) ?? 0) !== undefined);
  const f = S.geo.features.filter((q) => q.layer === 'water' && q.kind === 'deposit').sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
  const bed = (x, z) => g.world.physics.col.groundY(x, z, 5, P.motor.body) ?? -20;
  S.geo.protect(f); const n0 = S.finds.length;
  P.teleport(f.x - 6, f.z, Math.PI / 2, 5); for (let i = 0; i < 40; i++) g.simulate(1 / 20);
  out.type = f.type; out.layer = S.layerNow(); out.depthBelowBed = +f.depth.toFixed(2); out.n = bad.length;
  P.motor.teleport(f.x - 1.4, bed(f.x - 1.4, f.z) + 0.05, f.z); P.facing = Math.PI / 2; P.setTool('pick', true); for (let i = 0; i < 6; i++) g.simulate(1 / 20);
  out.layerAtBed = S.layerNow();
  for (let s = 0; s < 14 && S.finds.length === n0; s++) { P.char.swingT = -1; P.swing(); for (let i = 0; i < 16; i++) g.simulate(1 / 20); }
  out.opened = S.finds.length > n0; out.find = S.finds.at(-1)?.type;
  return out;
});
say('underwater', JSON.stringify(wet));
check('an underwater deposit can be dug out with the hand pickaxe', wet.opened === true, JSON.stringify(wet));

// ---- 7. the site map: M enlarges, M shrinks, with every landmark named
await ev(() => { window.__game.player.respawn(); window.__game.store.set({ mapOpen: false }); });
await pause(300);
const size = () => ev(() => { const m = document.querySelector('.hud .map'); const r = m?.querySelector('.map-body')?.getBoundingClientRect(); return m?.classList.contains('big') ? 1000 + Math.round(r.width) : Math.round(r.width); });
const small = await size();
await page.screenshot({ path: `${OUT}/map-small.png` });
const press = async (want) => { await page.keyboard.down('KeyM'); await pause(250); await page.keyboard.up('KeyM'); await page.waitForFunction((w) => window.__game.store.get().mapOpen === w, { timeout: 60000 }, want); await pause(1200); };
await press(true);
const big = await size(); await page.screenshot({ path: `${OUT}/map-big.png` });
await press(false);
const back = await size();
check('M makes the site map full screen and M shrinks it back', big > 1500 && back === small, `small ${small}px, big ${big}px, back ${back}px`);

say('page errors:', errors.length, errors.slice(0, 4));
say(fail ? `${fail} FAILED` : 'ALL PASSED');
await browser.close(); server.stop();
