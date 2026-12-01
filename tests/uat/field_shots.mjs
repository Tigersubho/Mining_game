// The AORVIS field team: the branded pickup, the survey at the area, the J panel, navigator and skip.   node tests/uat/field_shots.mjs <outdir>
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2] ?? '.';
const server = await startServer(3159), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 800 }, errors });
await waitReady(page); await enter(page); await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
await ev(() => { const g = window.__game, A = g.aorvis, c = { id: 'AOR-TEST-0001', seq: 1, status: 'IN FIELD', accepted: true, area: { x0: 150, z0: 60, x1: 450, z1: 330, m2: 300 * 270, pct: 2.2 }, polygon: [], sensor: 'mag', mount: 'drone', submitted: true, ppe: { helmet: true, vest: true, boots: true }, flow: {}, docs: {}, survey: null, teamDeparted: false }; A.contract = c; c.etaSec = A.field.eta(c); c.teamDeparted = true; c.departAt = A.clock; A.field.start(c); window.__c = c; }).catch(() => {});
await sim(1);
console.log(JSON.stringify(await ev(() => { const g = window.__game, A = g.aorvis, c = A.contract; if (!c || c.id !== 'AOR-TEST-0001') return 'no contract'; return { eta: c.etaSec, plan: { drive: Math.round(A.field.plan.drive), survey: Math.round(A.field.plan.survey), total: Math.round(A.field.plan.total), len: Math.round(A.field.plan.len) } }; })));
const shot = async (name, x, z, dx, dz, pitch = 0.1) => { await ev(({ x, z, dx, dz, pitch }) => { const g = window.__game; g.player.teleport(x, z, Math.atan2(dx, dz), 6); g.face(dx, dz); g.player.pitch = pitch; }, { x, z, dx, dz, pitch }); await sim(1); await pause(700); await page.screenshot({ path: `${OUT}/${name}.png` }); console.log('shot', name); };
await sim(3);
console.log(JSON.stringify(await ev(() => { const s = window.__game.aorvis.field.state; return { phase: s?.phase, truck: s?.truck }; })));
await sim(30);
console.log(JSON.stringify(await ev(() => { const s = window.__game.aorvis.field.state, i = window.__game.aorvis.fieldInfo(); return { phase: s?.phase, truck: s?.truck, info: i }; })));
// to the site: wait for setup, then watch
for (let k = 0; k < 40; k++) { const ph = await ev(() => window.__game.aorvis.field.state?.phase); if (ph === 'survey') break; await sim(5); }
const st = await ev(() => { const s = window.__game.aorvis.field.state; return { phase: s.phase, truck: s.truck, n: s.people.nikhil, m: s.machine }; });
console.log(JSON.stringify(st));
await shot('f1-truck-at-site', st.truck.x + 9, st.truck.z - 9, -1, 1, 0.12);
await ev(() => { const g = window.__game; g.input.keyDown('KeyJ'); g.simulate(1 / 60); g.input.keyUp('KeyJ'); g.simulate(1 / 60); }); await sim(0.5); await pause(500); await page.screenshot({ path: `${OUT}/f2-j-panel.png` });
await ev(() => { const b = [...document.querySelectorAll('.ats-card .btn')].find((q) => q.textContent.includes('FIND SG')); b?.click(); }); await sim(0.3);
console.log('nav', await ev(() => window.__game.aorvis.fieldInfo()?.nav));
await ev(() => { const b = [...document.querySelectorAll('.ats-card .btn')].find((q) => q.textContent.includes('SKIP')); b?.click(); }); await sim(2);
console.log('after skip', JSON.stringify(await ev(() => ({ active: window.__game.aorvis.field.active, delivery: window.__game.aorvis.state().delivery?.phase, info: window.__game.aorvis.fieldInfo() }))));
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader/i.test(e)).slice(0, 3).join(' | '));
await browser.close(); server.stop();
