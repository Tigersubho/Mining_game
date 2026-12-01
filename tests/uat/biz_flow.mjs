// The four businessmen's companies, the work-order flow, solid roofs, income tax (200 / 250 / police / holding cell).   node tests/uat/biz_flow.mjs   (needs: npx next build)
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const server = await startServer(3162), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 800 }, errors });
await waitReady(page); await enter(page); await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
let bad = 0; const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!cond) bad++; };

// ---- the four buildings: walk in through the door, the roof is solid
for (const key of ['mehta', 'dsouza', 'iyer', 'khan']) {
  const r = await ev((key) => {
    const g = window.__game, H = g.companies.byKey[key], b = H.b, col = g.world.physics.col;
    g.go(b.front.x, b.front.z, b.F.vx, b.F.vz, b.Y + 3); g.run(1.5, []);
    const w = g.run(4, ['KeyW']);
    const roofs = [[0, b.D / 2], [-b.W / 2 + 2, b.D / 2], [b.W / 2 - 2, 2], [0, 1]].map(([u, v]) => { const p = b.F.P(u, v), d = col.cast(p.x, b.Y + 40, p.z, 0, -1, 0, 60); return d == null ? null : b.Y + 40 - d - b.Y; });
    return { inside: b.inside(w.x, w.z, 0), y: +(w.y - b.Y).toFixed(2), roofs, people: H.st.length + 3, city: b.city };
  }, key);
  ok(`${key}: walks in through the door`, r.inside && Math.abs(r.y) < 1.5, JSON.stringify({ y: r.y }));
  ok(`${key}: roof is solid (top about 5.5 m above the floor, everywhere)`, r.roofs.every((h) => h != null && h > 5.2 && h < 7.0), JSON.stringify(r.roofs));
}
for (const [name, x, z] of [['AORVIS', 54, 168], ['ATS', 90, 168], ['TAX', -19.5, 168]]) {
  const h = await ev((x, z) => { const g = window.__game, d = g.world.physics.col.cast(x, 80, z, 0, -1, 0, 100); return d == null ? null : 80 - d; }, x, z);
  ok(`${name}: roof is solid`, h != null && h > 5, `top at y=${h?.toFixed(2)}`);
}

// ---- the I key at the Director's desk, at the accountant, and a look at the building
for (const key of ['mehta', 'khan']) {
  const r = await ev((key) => { const g = window.__game, H = g.companies.byKey[key], b = H.b; const out = {};
    g.go(b.boss.stand.x, b.boss.stand.z, b.F.vx, b.F.vz, b.Y + 2); g.run(0.5, []); out.boss = g.store.get().ats.prompt?.text;
    g.go(b.acct.stand.x, b.acct.stand.z, b.F.vx, b.F.vz, b.Y + 2); g.run(0.5, []); out.acct = g.store.get().ats.prompt?.text;
    g.go(b.recept.x, b.recept.z - 1.2 * b.F.vz, b.F.vx, b.F.vz, b.Y + 2); g.run(0.5, []); out.rec = g.store.get().ats.prompt?.text; return out; }, key);
  ok(`${key}: prompts at the Director, the accountant and reception`, /TALK TO/.test(r.boss ?? '') && /ACCOUNTS|COLLECT/.test(r.acct ?? '') && /RECEPTION|TALK/.test(r.rec ?? ''), JSON.stringify(r));
}
await ev(() => { const g = window.__game, b = g.companies.byKey.mehta.b; g.go(b.front.x - 4, b.front.z - 9, 0.2, 1, b.Y + 4); g.player.pitch = 0.1; }); await sim(1); await page.screenshot({ path: 'tests/uat/out/biz_front.png' });
await ev(() => { const g = window.__game, b = g.companies.byKey.mehta.b; g.go(b.entry.x, b.entry.z + 0.5, 0, 1, b.Y + 2); g.player.pitch = 0.05; }); await sim(1); await page.screenshot({ path: 'tests/uat/out/biz_lobby.png' });
await ev(() => { const g = window.__game, b = g.companies.byKey.mehta.b; g.go(b.boss.stand.x, b.boss.stand.z - 1.5, 0, 1, b.Y + 2); g.player.pitch = 0.0; }); await sim(1); await page.screenshot({ path: 'tests/uat/out/biz_office.png' });

// ---- work orders: you go to the businessman
const flow = await ev(() => {
  const g = window.__game, A = g.ats, S = A.state_(), out = {};
  out.noWalkUp = !('bizPeople_' in A);
  A.talkBoss('mehta'); out.dialog = !!A.dialog; while (A.dialog) A.advance(); out.panel = A.panel; out.offer = { ...A.state_().clients.jobs.mehta };
  const o = out.offer; out.pct = o.area.pct; A.clientChoose('accept'); out.status1 = A.state_().clients.jobs.mehta.status;
  return out;
});
ok('no businessman walks up', flow.noWalkUp); ok('talking to him offers a work order panel', flow.panel === 'client' && flow.offer?.status === 'OFFER');
ok('area is at most 5% of the island', flow.pct <= 5 && flow.pct > 0, `${flow.pct?.toFixed(2)}%`); ok('accepted', flow.status1 === 'ACCEPTED');
const step2 = await ev(() => {
  const g = window.__game, A = g.ats, S = A.state_(), j = S.clients.jobs.mehta, av = g.aorvis, out = {};
  av.openRjd(); out.step = av.A?.step ?? g.store.get().aorvis.step; out.picks = g.store.get().aorvis.pickJobs?.length;
  av.pickJob(j.id); out.draft = !!g.store.get().aorvis.draft?.ok; av.closePanel();
  const dep = { type: j.type, x: (j.area.x0 + j.area.x1) / 2, z: (j.area.z0 + j.area.z1) / 2 };
  out.noOre = A.clientReport({ id: 'R-X', deposits: [] }, j.id) === null && S.clients.jobs.mehta.status === 'ACCEPTED';
  A.clientReport({ id: 'R-1', deposits: [dep] }, j.id); out.status = S.clients.jobs.mehta.status;
  S.clients.jobs.mehta.status = 'EXCAVATED';
  return out;
});
ok('AORVIS desk offers the work order (and pre-draws its area)', step2.picks === 1 && step2.draft, JSON.stringify(step2)); ok('a report without the ore does not count', step2.noOre); ok('a report with the ore inside counts', step2.status === 'SURVEYED');
const pay = await ev(() => {
  const g = window.__game, A = g.ats, S = A.state_(), w0 = S.wallet, j = S.clients.jobs.mehta; const reward = j.reward;
  A.collectPay('mehta'); while (A.dialog) A.advance(); const early = S.wallet === w0;
  A.talkBoss('mehta'); while (A.dialog) A.advance(); const delivered = S.clients.jobs.mehta.status === 'REPORTED';
  A.collectPay('mehta'); while (A.dialog) A.advance();
  return { early, delivered, paid: S.wallet - w0, reward, gone: S.clients.jobs.mehta == null, tax: S.tax.records.length };
});
ok('no payment before the report is delivered', pay.early); ok('the report goes to the businessman', pay.delivered); ok('the accountant pays the reward', pay.paid === pay.reward && pay.gone, JSON.stringify(pay));

// ---- income tax: SHMS payouts are taxed; 200 notice, 250 police, 5 minutes, the cell, 25 seconds
const tax = await ev(() => {
  const g = window.__game, A = g.ats, S = A.state_(), M = null, out = {}; S.tax.records.length = 0; S.wallet = 100; S.tax.notified = false;
  for (let i = 0; i < 4; i++) A.credit(150, 'bridge', 'MC-001');
  out.recs = S.tax.records.length; out.kind = S.tax.records[0]?.kind; out.tax1 = S.tax.records[0]?.tax;
  S.tax.records.push({ id: 'T-A', woId: 'X', reportId: 'Y', kind: 'WORK', earning: 9000, tax: 215, due: 215, filed: false, paid: false });
  g.simulate(0.1); out.noPolice = !S.tax.warning; out.notified = S.tax.notified;
  S.tax.records.push({ id: 'T-B', woId: 'X', reportId: 'Z', kind: 'WORK', earning: 9000, tax: 100, due: 100, filed: false, paid: false });
  return out;
});
ok('SHMS payouts are taxed (a record each)', tax.recs === 4 && tax.kind === 'SHMS' && tax.tax1 > 0, JSON.stringify(tax)); ok('over 200: a notice only', tax.notified && tax.noPolice);
await ev(() => { const g = window.__game; g.player.teleport(0, 170, 0, 4); }); await sim(2);
const pol = await ev(() => { const S = window.__game.ats.state_(); return { warn: !!S.tax.warning, left: S.tax.warning?.left }; });
for (let i = 0; i < 60 && !(await ev(() => !!window.__game.ats.state_().tax.warning)); i++) { await ev(() => { const A = window.__game.ats; while (A.dialog) A.advance(); }); await sim(1); }
const w = await ev(() => { const S = window.__game.ats.state_(); return { warn: !!S.tax.warning, left: S.tax.warning?.left }; });
ok('over 250: the police come and a 5-minute deadline starts', w.warn && w.left > 290 && w.left <= 300, JSON.stringify(w));
const jail = await ev(() => {
  const g = window.__game, A = g.ats, S = A.state_(); while (A.dialog) A.advance(); S.wallet = 50; const due = S.tax.records.filter((r) => !r.paid).reduce((t, r) => t + r.due, 0);
  S.tax.warning.left = 0.05; for (let i = 0; i < 4; i++) g.simulate(0.05);
  const p = g.player.pos; return { jailed: !!S.tax.jail, left: S.tax.jail?.left, wallet: S.wallet, expect: 50 - due, p: { x: p.x, z: p.z } };
});
ok('deadline passed: held in the existing cell, the whole bill taken (balance goes negative)', jail.jailed && jail.wallet === jail.expect && jail.wallet < 0, JSON.stringify(jail));
const hold = await ev(() => { const g = window.__game, b = g.world; g.go(-11, 161.6, -1, 0, 4); const w1 = g.run(4, ['KeyW']); return { x: w1.x, z: w1.z }; });
ok('inside the cell the player can move, but only inside it (the gate is shut)', hold.x > -14.2 && hold.x < -12.5, JSON.stringify(hold));
await sim(20);
const stillShut = await ev(() => !!window.__game.ats.state_().tax.jail);
ok('still held before 25 s', stillShut);
await sim(3);
const freed = await ev(() => { const g = window.__game, S = g.ats.state_(); while (g.ats.dialog) g.ats.advance(); g.go(-11, 161.6, -1, 0, 4); const w1 = g.run(6, ['KeyW']); return { jail: !!S.tax.jail, x: w1.x }; });
ok('gate opens after 25 s and the player walks out', !freed.jail && freed.x < -15, JSON.stringify(freed));
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader/i.test(e)).slice(0, 5).join(' | '));
console.log(bad ? `${bad} FAILED` : 'ALL PASSED');
await browser.close(); server.stop(); process.exit(bad ? 1 : 0);
