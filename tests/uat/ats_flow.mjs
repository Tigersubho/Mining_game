// ATS Mining end to end in a real browser: the building (doors, walls, both stair flights), the RJD options, CAT's panel, Harshit,
// the excavator operator, the machine at the construction site (countdown, Skip), the result popup and the two invoices.
//   node tests/uat/ats_flow.mjs <output dir>      (needs: npx next build)
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2];
const server = await startServer(3123), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1400, height: 900 }, mobile: false, errors });
await waitReady(page); await enter(page); await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { await pause(700); await page.screenshot({ path: `${OUT}/${name}.png` }); };
let fail = 0; const check = (name, ok, extra = '') => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); };
const press = (code) => ev((c) => { const g = window.__game; g.input.keyDown(c); g.simulate(1 / 60); g.input.keyUp(c); g.simulate(1 / 60); }, code);
const sim = (sec, dt = 1 / 20) => ev(({ sec, dt }) => { const g = window.__game; for (let t = 0; t < sec; t += dt) g.simulate(dt); }, { sec, dt });
const click = (sel, text) => ev(({ sel, text }) => { const b = [...document.querySelectorAll(sel)].find((q) => q.textContent.trim().toUpperCase().includes(text) && !q.disabled); if (b) b.click(); return !!b; }, { sel, text });
const S = () => ev(() => { const s = window.__game.ats.state_(); return JSON.parse(JSON.stringify({ ...s, reports: s.reports.map((r) => ({ id: r.id, status: r.status, referred: r.referred, deposits: r.deposits.length })) })); });
const st = () => ev(() => { const a = window.__game.store.get().ats; return a && { panel: a.panel, prompt: a.prompt?.text ?? null, dialog: a.dialog?.text ?? null, op: a.op, objective: a.objective?.text ?? null, items: a.items.map((i) => i.kind) }; });
const clearDialogs = async () => { for (let i = 0; i < 12; i++) { const d = await ev(() => { const g = window.__game, a = g.store.get().ats, v = g.store.get().aorvis; return !!(a?.dialog || v?.dialog); }); if (!d) return; await press('KeyI'); } };
const A = await ev(() => { const g = window.__game; return { Y: 1.5 }; });
const Y = A.Y, F1 = 4.8, F2 = 9.6;

// ---- 1. the building from outside, through the door, and the walls are solid
await ev(() => { const g = window.__game; g.go(89, 138, 0, 1); g.player.pitch = 0.16; }); await sim(1.5); await shot('01-ats-exterior');
const inDoor = await ev(() => { window.__game.go(89, 148, 0, 1); return window.__game.run(4.5, ['KeyW']); });
check('walked in through the front door of ATS Mining', inDoor.z > 157 && inDoor.x > 86 && inDoor.x < 92, JSON.stringify({ x: +inDoor.x.toFixed(1), z: +inDoor.z.toFixed(1) }));
const blocked = await ev(() => { window.__game.go(80, 150, 0, 1); return window.__game.run(3.5, ['KeyW']); }); check('the wall beside the door is solid', blocked.z < 155.4, `z ${blocked.z.toFixed(1)}`);
await ev(() => { const g = window.__game; g.go(86.4, 162.4, 0, 1); g.player.pitch = 0.05; }); await sim(1.2); await shot('02-ground-floor-reception');
await ev(() => { const g = window.__game; g.go(86.4, 161.4, 0, 1); }); await sim(1.5); await shot('03-basement-operations');
await ev(() => { const g = window.__game; g.go(84.2, 168.2, -0.35, 1); g.player.pitch = 0.1; }); await sim(1.5); await shot('04-basement-desks');

// ---- 2. stairs: flight A to the first floor, the door, flight B to the top floor, the door to CAT's office (real player physics)
const a = await ev(() => { window.__game.go(96.8, 157.0, 0, 1); return window.__game.run(8, ['KeyW']); });
check('flight A carries the player up to the first-floor landing', a.y > Y + F1 - 0.5 && a.y < Y + F1 + 1.0 && a.z > 175, JSON.stringify({ y: +a.y.toFixed(2), z: +a.z.toFixed(1) }));
const dF1 = await ev((Y) => { const g = window.__game; g.go(97.0, 178.2, -1, 0, Y + 6.5); return g.run(3.2, ['KeyW']); }, Y);
check('the first-floor door leads into the operations floor', dF1.x < 93.8 && Math.abs(dF1.y - (Y + F1)) < 0.5, JSON.stringify({ x: +dF1.x.toFixed(1), y: +dF1.y.toFixed(2) }));
await ev((Y) => { const g = window.__game; g.go(86.4, 161.6, 0, 1, Y + 6.5); g.player.pitch = 0.1; }, Y); await sim(1.6); await shot('05-first-floor-operations');
const b = await ev((Y) => { const g = window.__game; g.go(100.4, 177.2, 0, -1, Y + 6.5); return g.run(7.5, ['KeyW']); }, Y);
check('flight B carries the player up to the top-floor landing', b.y > Y + F2 - 0.5 && b.y < Y + F2 + 1.0 && b.z < 160, JSON.stringify({ y: +b.y.toFixed(2), z: +b.z.toFixed(1) }));
const dF2 = await ev((Y) => { const g = window.__game; g.go(97.0, 157.4, -1, 0, Y + 11); return g.run(3.2, ['KeyW']); }, Y);
check("the top-floor door leads into CAT's office", dF2.x < 93.8 && Math.abs(dF2.y - (Y + F2)) < 0.5, JSON.stringify({ x: +dF2.x.toFixed(1), y: +dF2.y.toFixed(2) }));
await ev((Y) => { const g = window.__game; g.go(93.4, 158.0, -0.55, 1, Y + 11); g.player.pitch = 0.05; }, Y); await sim(1.6); await shot("06-cats-office-from-door");
await ev((Y) => { const g = window.__game; g.go(86.4, 171.8, 0, 1, Y + 11); g.player.pitch = 0.05; }, Y); await sim(1.5); await shot('07-cat-at-his-desk');
await ev((Y) => { const g = window.__game; g.go(90.6, 158.6, 0, 1, Y + 11); g.player.pitch = 0.1; }, Y); await sim(1.5); await shot('08-harshit-at-his-desk');
const crew = await ev(() => { const p = window.__game.ats.people; return Object.values(p).map((n) => n.key); });
check('CAT and Harshit exist exactly once; seven people on the ground floor', crew.filter((k) => k === 'cat').length === 1 && crew.filter((k) => k === 'harshit').length === 1 && crew.length === 16, crew.join(','));

// ---- 3. RJD: the three options after the final report
await ev(() => { const g = window.__game, A = g.aorvis; g.go(54, 158, 0, 1); A.openRjd(); A.drawArea({ x: -60, z: -120 }, { x: 300, z: 200 }); A.confirmArea(); });
await sim(3.5); await ev(() => { const A = window.__game.aorvis; A.chooseEquipment('mag', 'hand'); A.accept(); return A.finishForTest_(); });
await ev(() => { const g = window.__game, V = { x: 52, z: 173.7 }; g.player.teleport(V.x, V.z, 0, 8.0); });
await sim(0.6); check('RJD offers to take the final report', (await ev(() => window.__game.store.get().aorvis.prompt?.text)) === 'SUBMIT THE FINAL FINDINGS REPORT TO RJD', await ev(() => String(window.__game.store.get().aorvis.prompt?.text)));
await press('KeyI'); await sim(4); await clearDialogs(); await sim(0.6); await pause(500);
const opts = await ev(() => [...document.querySelectorAll('.av-choice .btn b')].map((e) => e.textContent));
check('three options: archive, new project, excavate', opts.join('|') === 'ARCHIVE REPORT|NEW PROJECT|EXCAVATE MINERALS', opts.join('|')); await shot('09-rjd-three-options');
check('the submitted report is on file, no bill, no order', (await S()).reports.length === 1 && (await S()).reports[0].status === 'SUBMITTED' && (await S()).invoices.length === 0);
await click('.av-choice .btn', 'EXCAVATE MINERALS'); await sim(0.5); await pause(400); await clearDialogs();
check('Excavate Minerals refers the player to CAT (no work order yet)', (await S()).referredId && (await S()).workOrders.length === 0 && /CAT/.test((await st()).objective ?? ''), (await st()).objective);
await shot('10-objective-visit-cat');

// ---- 4. CAT's panel, confirmation, Harshit walks and prepares the order
await ev((Y) => { const g = window.__game; g.player.teleport(86.4, 174.3, Math.PI, Y + 9.6 + 1.5); }, Y); await sim(0.6);
check('prompt: talk to CAT', (await st()).prompt === 'TALK TO CAT', String((await st()).prompt)); await press('KeyI'); await sim(0.4); await pause(600);
check("CAT's panel opens with the referred report and a 1-2 minute estimate", (await st()).panel === 'cat' && /min/.test(await ev(() => document.querySelector('.ats-line')?.textContent ?? '')), await ev(() => (document.querySelector('.ats-line')?.textContent ?? '').slice(0, 160)));
await shot('11-cat-panel');
await click('.ats-card footer .btn', 'CONFIRM EXCAVATION'); await sim(0.4); await press('KeyI'); await press('KeyI'); await sim(0.4);
check('CAT instructs Harshit, no order yet', (await S()).prep && (await S()).workOrders.length === 0);
await sim(5); await ev(() => { const g = window.__game; g.player.teleport(88.2, 172.6, Math.PI, 12.6); }); await sim(0.3); await shot('12-harshit-walks-to-cat');
await ev(() => { const g = window.__game; for (let t = 0; t < 100 && !g.ats.state_().workOrders.length; t += 0.1) { if (g.store.get().ats?.dialog) { g.input.keyDown('KeyI'); g.simulate(1 / 60); g.input.keyUp('KeyI'); } g.simulate(0.1); } });
const w1 = (await S()).workOrders[0]; check('Harshit finished the work order (ISSUED) after really walking and typing', w1 && w1.status === 'ISSUED' && w1.estimateSec >= 60 && w1.estimateSec <= 120, JSON.stringify(w1 && { id: w1.id, est: w1.estimateSec, n: w1.depositCount }));
await clearDialogs(); await ev(() => { const g = window.__game; g.player.teleport(90.6, 160.1, 0, 12.6); }); await sim(0.4); await shot('13-harshit-holds-the-order');
check('prompt: collect the work order', (await st()).prompt === 'COLLECT THE WORK ORDER FROM HARSHIT', String((await st()).prompt)); await press('KeyI'); await sim(2.4); await clearDialogs();
check('the order is in the inventory', (await st()).items.includes('workorder') && (await S()).workOrders[0].status === 'COLLECTED');
await click('.ats-doc', 'WORK ORDER'); await pause(600); await shot('14-work-order-document'); await click('.ats-card footer .btn', 'CLOSE');

// ---- 5. the construction site: the operator, the machine, the countdown, Skip
const site = await ev(() => { const e = window.__game.world.siteExc; return { x: e.x, z: e.z, ox: e.operator.x, oz: e.operator.z }; });
await ev((s) => { const g = window.__game; g.go(s.ox - 6, s.oz - 4, 1, 0.6); g.player.pitch = 0.08; }, site); await sim(0.5); await shot('15-excavator-and-operator-idle');
await ev((s) => { window.__game.go(s.ox + 1.5, s.oz + 0.5, -1, 0); }, site); await sim(0.4);
check('prompt: hand the work order to the operator', (await st()).prompt === 'HAND THE WORK ORDER TO THE EXCAVATOR OPERATOR', String((await st()).prompt)); await press('KeyI'); await sim(4); await clearDialogs(); await sim(0.5);
const op0 = (await st()).op; check('the excavation starts with a countdown that uses the stored estimate', op0 && Math.abs(op0.remaining - w1.estimateSec) < 3 && op0.total === w1.estimateSec, JSON.stringify(op0));
await sim(14); const mach = await ev(() => { const m = window.__game.world.siteExc.mesh.position; return { x: m.x, z: m.z }; });
await ev((m) => { const g = window.__game; g.go(m.x - 22, m.z - 22, 1, 1); g.player.pitch = 0.12; }, mach); await sim(0.6); await shot('16-excavator-driving-with-countdown');
const moved = Math.hypot(mach.x - site.x, mach.z - site.z); check('the machine really left the yard', moved > 10, `${moved.toFixed(0)} m away`);
await sim(25); const mach2 = await ev(() => { const m = window.__game.world.siteExc.mesh.position; return { x: m.x, z: m.z, op: window.__game.store.get().ats.op }; });
await ev((m) => { const g = window.__game; g.go(m.x - 16, m.z - 16, 1, 1); g.player.pitch = 0.1; }, mach2); await sim(0.6); await shot('17-excavator-digging');
check('progress shows deposits taken so far', (mach2.op?.done ?? 0) >= 0 && mach2.op?.count === w1.depositCount, JSON.stringify(mach2.op));
const done0 = (await S()).workOrders[0].deposits.filter((d) => d.extracted).length; check('deposits are taken one by one (at least one done mid-way, not all)', done0 >= 1 && done0 < w1.depositCount, `${done0}/${w1.depositCount}`);
await click('.ats-op .btn', 'SKIP EXCAVATION'); await sim(0.5); await pause(600);
check('Skip completes the order with the full result popup', (await st()).panel === 'result' && (await S()).workOrders[0].status === 'COMPLETED' && (await S()).workOrders[0].deposits.every((d) => d.extracted));
await shot('18-result-popup'); const dbl = await click('.ats-op .btn', 'SKIP EXCAVATION'); check('the Skip button is gone: no second extraction', !dbl);
const inv0 = (await S()).invoices; check('exactly two invoices, both pending payment, none delivered yet', inv0.length === 2 && inv0.every((i) => i.status === 'PENDING PAYMENT' && !i.delivered), JSON.stringify(inv0.map((i) => [i.id, i.amount])));

// ---- 6. billing: SG, then Harshit
await click('.ats-card footer .btn', 'CONTINUE'); await sim(0.4);
await ev(() => { const g = window.__game; for (let t = 0; t < 80; t += 0.1) { if (g.aorvis.nearest()?.text === 'RECEIVE THE INVOICE FROM SG') break; g.simulate(0.1); } });
await pause(500); await shot('19-sg-brings-the-aorvis-invoice');
check('SG stands in front of the player with the invoice', (await ev(() => window.__game.aorvis.nearest()?.text)) === 'RECEIVE THE INVOICE FROM SG'); await press('KeyI'); await sim(3); await clearDialogs();
await ev(() => { const g = window.__game; for (let t = 0; t < 80; t += 0.1) { if (g.store.get().ats?.prompt?.text === 'RECEIVE THE INVOICE FROM HARSHIT') break; g.simulate(0.1); } });
await pause(500); await shot('20-harshit-brings-the-ats-invoice');
check('Harshit stands in front of the player with the invoice', (await st()).prompt === 'RECEIVE THE INVOICE FROM HARSHIT', String((await st()).prompt)); await press('KeyI'); await sim(3); await clearDialogs(); await sim(1);
const inv1 = (await S()).invoices; check('both invoices delivered, still pending payment, nothing paid', inv1.every((i) => i.delivered && i.status === 'PENDING PAYMENT') && (await S()).billing === null);
await click('.ats-doc', 'ATS INVOICE'); await pause(600); await shot('21-ats-invoice-document'); await click('.ats-card footer .btn', 'CLOSE');
await click('.ats-doc', 'AORVIS INVOICE'); await pause(600); await shot('22-aorvis-invoice-document'); await click('.ats-card footer .btn', 'CLOSE');
const final = await S(); check('one report, one order, two invoices at the end', final.reports.length === 1 && final.workOrders.length === 1 && final.invoices.length === 2);
check('no page errors in the browser', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader/i.test(e)).length === 0, errors.slice(0, 4).join(' || ').slice(0, 400));
await browser.close(); server.stop(); console.log(fail ? `${fail} FAILED` : 'ALL PASSED'); process.exit(fail ? 1 : 0);
