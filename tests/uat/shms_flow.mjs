// SHMS end to end in a real browser, through the real UI: walk into the control room, pick a bridge on the monitor,
// install six instruments, read the dashboard, assess, print, hand the report to the council and see the follow-up.
//   node tests/uat/shms_flow.mjs <output dir>      (needs: npx next build)
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2];
const server = await startServer(3119), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1400, height: 900 }, mobile: false, errors });
await waitReady(page); await enter(page); await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { await pause(500); await page.screenshot({ path: `${OUT}/${name}.png` }); };
let fail = 0; const check = (name, ok, extra = '') => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); };
const press = (code) => ev((c) => { const g = window.__game; g.input.keyDown(c); g.simulate(1 / 60); g.input.keyUp(c); g.simulate(1 / 60); }, code);
const sim = (sec, dt = 1 / 20) => ev(({ sec, dt }) => { const g = window.__game; for (let t = 0; t < sec; t += dt) g.simulate(dt); }, { sec, dt });
const click = (sel, text) => ev(({ sel, text }) => { const b = [...document.querySelectorAll(sel)].find((q) => q.textContent.trim().toUpperCase().startsWith(text) && !q.disabled); if (b) b.click(); return !!b; }, { sel, text });
const S = (fn) => ev(`(() => { const s = window.__game.shms, store = window.__game.store.get(); return (${fn})(s, store); })()`);

// ---- 1. the building: walk in through the door, and the walls are solid
const H = await ev(() => { const r = window.__game.shms.room; return { door: r.door, front: r.front, use: r.use, printer: r.printer, x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1 }; });
await ev((H) => { window.__game.go(H.door.x, 148, 0, 1); window.__game.simulate(1 / 60); }, H);
await sim(0.5);
const into = await ev(() => window.__game.run(5.5, ['KeyW']));
check('walked in through the door of the control room', into.z > H.z0 + 3 && into.x > H.x0 && into.x < H.x1, JSON.stringify({ x: +into.x.toFixed(1), z: +into.z.toFixed(1) }));
const blocked = await ev((H) => { window.__game.go(H.x1 - 8, 150, 0, 1); return window.__game.run(3.5, ['KeyW']); }, H);
check('the wall beside the door is solid', blocked.z < H.z0 - 0.3, `z ${blocked.z.toFixed(1)} (wall at ${H.z0})`);
await ev((H) => { const g = window.__game; g.go(H.door.x, H.z0 - 6, 0, 1); g.player.pitch = 0.1; }, H); await sim(0.5); await shot('01-outside');
await ev((H) => { const g = window.__game; g.go(H.use.x + 2, H.use.z - 3, -0.3, 1); }, H); await sim(1.2); await shot('02-inside');

// ---- 2. the giant monitor
await ev((H) => { const g = window.__game; g.go(H.use.x, H.use.z, 0, 1); }, H); await sim(0.3);
check('a prompt appears at the monitor', (await S((s, st) => st.shms.prompt?.id)) === 'monitor');
await press('KeyI'); await sim(0.3); await pause(600);
check('I opens the monitor interface with the city map', (await S((s, st) => st.shms.open)) && (await ev(() => !!document.querySelector('.sh-map svg'))));
check('every bridge is highlighted on the map', (await ev(() => document.querySelectorAll('.sh-br').length)) === (await S((s) => s.bridges.length)));
await shot('03-monitor-map');
// the virtual keyboard: type "CITY"
for (const c of 'CITY') await click('.sh-kb button', c);
await pause(300);
check('virtual keyboard searches bridges', (await ev(() => document.querySelector('.sh-input').value)) === 'CITY' && (await ev(() => document.querySelectorAll('.sh-li').length)) === 1);
await shot('04-search');
await click('.sh-li', 'BR-'); await pause(300);
const picked = await S((s) => s.selected); check('the bridge is selected from the list', picked === 'BR-01', picked);
await click('.btn', 'SELECT & OPEN'); await pause(400);
check('bridge details show 0/6 sensors, health monitoring locked', (await ev(() => document.body.innerText.includes('0 / 6'))) && (await ev(() => [...document.querySelectorAll('.sh-tabs button')].find((b) => b.textContent.startsWith('BRIDGE HEALTH MONITORING')).disabled)));
await shot('05-bridge-status');
await click('.btn', 'NAVIGATE TO BRIDGE'); await sim(0.4); await pause(500);
const nav = await S((s, st) => st.shms.nav);
check('panel closes and a navigation marker (name + distance) guides to the bridge', !(await S((s, st) => st.shms.open)) && nav && nav.dist > 20 && /HUB CITY BRIDGE/.test(nav.name), JSON.stringify(nav && { d: Math.round(nav.dist), n: nav.name, l: nav.label }));
check('the HUD shows the marker', await ev(() => !!document.querySelector('.shms-nav b')));

// ---- 3. at the bridge: the kit, then each instrument at its own point
const bridge = await S((s) => { const b = s.byId('BR-01').world; return { x: b.x, z: b.z }; });
await ev((b) => window.__game.go(b.x - 20, b.z - 6, 0.7, 0.7), bridge); await sim(0.5);
check('still no instruments before the kit is collected', (await S((s) => s.inventory.length)) === 0);
const cs = await S((s) => s.casePos()); await ev((c) => window.__game.go(c.x + 1.5, c.z + 1.5, -1, -1), cs); await sim(0.4); await shot('06-kit-case');
check('prompt to collect the DCU kit at the case', (await S((s, st) => st.shms.prompt?.id)) === 'kit');
await press('KeyI'); await sim(0.3); check('six instruments in the kit', (await S((s) => s.inventory.length)) === 6);
const names = ['ANEMOMETER', 'TEMPERATURE', 'HUMIDITY', 'STRAIN', 'TILT', 'CORROSION']; const spots = [];
for (let i = 0; i < 6; i++) {
  await press(`Digit${i + 1}`); await sim(0.2);
  const held = await S((s) => s.held);
  spots.push(held);
  if (i === 0) { const far = await ev(() => { const g = window.__game; g.go(g.shms.casePos().x, g.shms.casePos().z, 0, 1); window.__game.shms.install(); return window.__game.shms.held; }); check('installing away from the marked point is refused', far === 'anemometer'); }
  const ok = await ev((i) => { const g = window.__game, s = g.shms; const p = s.standOf(s.held); g.go(p.x, p.z, 0, 1, p.y + 1); g.simulate(0.1); return s.nearest()?.id; }, i);
  check(`${names[i]}: install prompt at its own spot`, ok === 'install', `held=${held}`);
  await press('KeyI'); await sim(0.2); if (i === 2) await shot('07-installing'); await sim(1.1);
}
const inst = await S((s) => { const b = s.byId('BR-01'); return Object.keys(b.installed); });
check('all six instruments are installed and saved with world coordinates', inst.length === 6 && (await S((s) => Object.values(s.byId('BR-01').installed).every((q) => Number.isFinite(q.mount.x + q.mount.y + q.mount.z)))));
check('all six are visible objects on the bridge', (await S((s) => s.mounted.size)) === 6);
check('inventory is empty', (await S((s) => s.inventory.length)) === 0);
check('navigation now points back to the control room', (await S((s, st) => st.shms.nav?.label)) === 'RETURN TO SHMS CONTROL ROOM');
// look at the bridge from the bank
await ev((b) => { const g = window.__game, s = g.shms, m = s.mountOf('strain'); g.go(m.x + 4.5, m.z + 5.5, -0.6, -0.8, m.y + 2); }, bridge); await sim(0.6); await shot('08-instruments-on-bridge');

// ---- 4. dashboard and assessment
await ev((H) => { const g = window.__game; g.go(H.use.x, H.use.z, 0, 1); }, H); await sim(90); await press('KeyI'); await sim(0.4); await pause(600);
check('BRIDGE HEALTH MONITORING tab is now available', await ev(() => ![...document.querySelectorAll('.sh-tabs button')].find((b) => b.textContent.startsWith('BRIDGE HEALTH MONITORING')).disabled));
await click('.sh-tabs button', 'BRIDGE HEALTH MONITORING'); await sim(2); await pause(700);
check('dashboard shows all six sensors with data', (await ev(() => document.querySelectorAll('.sh-cardS').length)) === 6 && (await ev(() => document.querySelectorAll('.sh-trends polyline').length)) >= 6);
await shot('09-dashboard');
const r1 = await S((s) => JSON.stringify(s.readings())); await sim(8); await pause(500);
check('live values change as time passes', r1 !== (await S((s) => JSON.stringify(s.readings()))));
await click('.sh-tabs button', 'BRIDGE HEALTH ASSESSMENT'); await pause(600); await shot('10-assessment');
const lvl = await ev(() => document.querySelector('.sh-threat b').innerText);
check('threat level is classified from the data (HUB CITY BRIDGE is built MODERATE)', lvl === 'MODERATE', lvl);
check('structural components are colour coded', (await ev(() => document.querySelectorAll('.sh-elev rect').length)) > 8);
await click('.btn', 'GENERATE SHMS REPORT'); await sim(0.5); await pause(500);
check('a report exists for the bridge', (await S((s) => s.byId('BR-01').report?.level)) === 'MODERATE');
check('the bridge is colour-coded in the world', (await S((s) => s.overlay.children.length)) === 9);
await shot('11-world-overlay-check');
await click('.sh-tabs button', 'SHMS REPORT'); await pause(600); await shot('12-report');
await click('.btn', 'PRINT REPORT'); await sim(0.4); await click('.sh-tabs button', 'SHMS REPORT');
check('printing starts', (await S((s) => s.paper.state)) === 'printing');
await click('.x', 'CLOSE'); await sim(1.6); await ev((H) => { const g = window.__game; g.go(H.printer.x + 2.6, H.printer.z - 1.5, -1, 0.5); }, H); await sim(0.3); await shot('13-printing');
await sim(3);
check('the report is physically printed into the tray', (await S((s) => s.paper.state)) === 'tray'); await shot('14-printed');
check('prompt to collect the printed report', (await S((s, st) => st.shms.prompt?.id)) === 'report');
await press('KeyI'); await sim(0.5);
check('the character holds the report in hand', (await S((s) => s.paper.state)) === 'carried' && (await ev(() => !!window.__game.player.char.held)));
await ev((H) => { const g = window.__game; g.camYaw = 0; }, H); await shot('15-holding-report');

// ---- 5. the council
await ev((H) => { const g = window.__game; g.go(H.use.x, H.use.z, 0, 1); }, H); await sim(0.3); await press('KeyI'); await sim(0.4); await pause(500);
await click('.sh-tabs button', 'SHMS REPORT'); await pause(500);
check('CONTACT CITY COUNCIL is offered after printing', await ev(() => ![...document.querySelectorAll('.btn')].find((b) => b.textContent.trim().startsWith('CONTACT CITY COUNCIL')).disabled));
await click('.btn', 'CONTACT CITY COUNCIL'); await sim(2);
check('the representative does not arrive instantly', !(await S((s) => s.rep.active)));
await sim(6);
check('the representative arrives at the control room', await S((s) => s.rep.active));
await sim(14); await shot('16-representative');
check('the representative walks up to the player', await S((s) => Math.hypot(s.rep.x - window.__game.player.pos.x, s.rep.z - window.__game.player.pos.z) < 2.6));
check('prompt to hand over the report', (await S((s, st) => st.shms.prompt?.id)) === 'handover');
await press('KeyI'); await sim(0.4); await pause(500); await shot('17-handover-dialogue');
check('the representative acknowledges receipt', (await S((s, st) => st.shms.dialog?.speaker)) === 'CITY COUNCIL' && (await S((s) => s.byId('BR-01').maintenance)) === 'REQUESTED');
check('the report is no longer in the player hand', !(await ev(() => window.__game.player.char.held)));
while (await S((s) => !!s.dialog)) await press('KeyI'); await sim(20);
check('the representative leaves', !(await S((s) => s.rep.active)));
const filedAt = await S((s) => s.clock);

// ---- 6. one minute later, wherever you are
await ev(() => window.__game.go(-250, 60, 0, 1)); await sim(45);
check('no follow-up before a minute has passed', !(await S((s) => s.rep.active)));
await sim(25); await sim(4);
check('about a minute later the representative finds the player, far from the control room', await S((s) => s.rep.active && Math.hypot(s.rep.x + 54, s.rep.z - 166) > 100));
const seen = await S((s) => { const p = window.__game.player.pos, dx = s.rep.x - p.x, dz = s.rep.z - p.z; return Math.hypot(dx, dz); }); check('and appears at a distance rather than on top of the player', seen > 4, `${seen.toFixed(1)} m`);
await sim(12); await shot('18-followup-arrives');
check('prompt to speak to the representative', (await S((s, st) => st.shms.prompt?.id)) === 'talk');
await press('KeyI'); await sim(0.4); await pause(500); await shot('19-followup-dialogue');
while (await S((s) => !!s.dialog)) await press('KeyI'); await sim(1);
check('bridge maintenance status updated to COMPLETED', (await S((s) => s.byId('BR-01').maintenance)) === 'COMPLETED');

// ---- 7. persistence
await page.reload({ waitUntil: 'load' }); await waitReady(page); await enter(page); await installHelpers(page);
const kept = await S((s) => { const b = s.byId('BR-01'); return { n: Object.keys(b.installed).length, m: b.maintenance, report: b.report?.level, sel: s.selected, mounted: s.mounted.size }; });
check('after a reload: instruments, report and maintenance status are still there', kept.n === 6 && kept.m === 'COMPLETED' && kept.report === 'MODERATE' && kept.mounted === 6, JSON.stringify(kept));
console.log('page errors:', errors.length, errors.slice(0, 4));
console.log(fail ? `${fail} FAILED` : 'ALL PASSED');
await browser.close(); server.stop();
