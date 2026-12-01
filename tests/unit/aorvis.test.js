import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createAorvis } from '../../src/engine/gameplay/aorvis.js';
import { AV } from '../../src/engine/world/aorvisHall.js';
import { DESKS, MAX_PCT, TERRITORY, TERRITORY_M2, validateArea, normRect, STATUS } from '../../src/engine/gameplay/aorvis/model.js';
import { getGeology } from '../../src/engine/survey/geology.js';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
const Y = AV.Y;

const make = (keep = false) => {
  if (!keep) mem.clear();
  const state = { notices: [] };
  const store = { get: () => state, set: (p) => Object.assign(state, typeof p === 'function' ? p(state) : p) };
  const player = { pos: { x: AV.aisle, y: Y, z: 158 }, facing: 0, equipped: true, char: { held: null, setHeld(m) { this.held = m; }, setEquipped() {}, wear() {} } };
  const world = { propMat: new THREE.MeshBasicMaterial(), physics: { col: { addBox() {}, surfaceY: () => player.pos.y, cast: () => null } } };
  const scene = new THREE.Scene();
  const A = createAorvis({ scene, store, player, world });
  const run = (secs, dt = 0.1) => { for (let t = 0; t < secs; t += dt) A.update(dt); };
  const until = (cond, max = 120, dt = 0.1) => { for (let t = 0; t < max; t += dt) { if (cond()) return true; A.update(dt); } return cond(); };
  const go = (x, z, y = Y) => { player.pos.x = x; player.pos.z = z; player.pos.y = y; };
  const at = (i) => go(AV.desks[i].stand.x, AV.desks[i].stand.z);
  const press = () => A.interact();
  const notes = () => state.notices.map((n) => n.text ?? '');
  const sdist = (n, p) => Math.hypot(n.x - p.x, n.z - p.z);
  return { A, state, player, run, until, go, at, press, notes, scene, store, sdist };
};

/** RJD: territory, equipment, contract */
function takeContract(T, sensor = 'mag', mount = 'drone') {
  const { A, go } = T; go(AV.rjd.stand.x, AV.rjd.stand.z, AV.rjd.floor);
  A.openRjd(); const side = Math.sqrt(0.1 * TERRITORY_M2), d = A.drawArea({ x: -400, z: -500 }, { x: -400 + side, z: -500 + side }); expect(d.ok).toBe(true);
  A.confirmArea(); T.run(3); expect(A.contract_()).toBeNull(); A.chooseEquipment(sensor, mount); A.accept(); return A.contract_();
}

describe('AORVIS: the 10% contract area', () => {
  it('exactly 10% is accepted, anything over is rejected, and the percentage is measured on the whole territory', () => {
    const s = Math.sqrt(0.1 * TERRITORY_M2), h = s / 2, ok = validateArea(normRect({ x: -h, z: -h }, { x: h, z: h }));
    expect(MAX_PCT).toBe(10); expect(ok.ok).toBe(true); expect(ok.pct).toBeCloseTo(10, 2);
    const over = validateArea(normRect({ x: -h, z: -h }, { x: h + 5, z: h + 5 })); expect(over.ok).toBe(false); expect(over.reason).toMatch(/10%/);
    const whole = validateArea(normRect({ x: TERRITORY.x0, z: TERRITORY.z0 }, { x: TERRITORY.x1, z: TERRITORY.z1 })); expect(Math.abs(whole.pct - 100) < 0.2).toBe(true);   // the whole square counts as the circle: 100%
    expect(validateArea(normRect({ x: 0, z: 0 }, { x: 150, z: 150 })).ok).toBe(true);
  });
  it('RJD: the controller refuses a too-big rectangle, takes a valid one, lets you redraw, and allows only one active contract', () => {
    const T = make(); const { A, go } = T; go(AV.rjd.stand.x, AV.rjd.stand.z, AV.rjd.floor); A.openRjd();
    expect(A.drawArea({ x: -800, z: -800 }, { x: 800, z: 200 }).ok).toBe(false); A.confirmArea(); expect(A.step).toBe('map'); expect(T.notes().some((t) => /10%/.test(t))).toBe(true);
    expect(A.drawArea({ x: -100, z: -100 }, { x: 100, z: 100 }).ok).toBe(true); A.confirmArea(); expect(A.mapMin).toBe(true); T.run(3); expect(A.step).toBe('equip');
    A.chooseEquipment('res', 'drone'); expect(A.step).toBe('equip');             // the survey system's own rule: resistivity cannot fly
    A.chooseEquipment('res', 'rover'); expect(A.step).toBe('contract'); A.accept();
    const c = A.contract_(); expect(c.id).toMatch(/^AOR-\d{4}-0001$/); expect(c.sensor).toBe('res'); expect(c.mount).toBe('rover'); expect(c.area.pct).toBeLessThan(10); expect(c.polygon).toHaveLength(4);
    A.openRjd(); expect(A.step).toBe('active'); A.accept(); expect(A.contract_().id).toBe(c.id);
  });
});

describe('AORVIS: one SG, one Nitish, and the whole pipeline', () => {
  it('runs from the contract to the final submission with single NPC entities, seated conversations and contract-bound data', () => {
    const T = make(), { A, state, player, run, until, go, at, press, notes, scene, sdist } = T;
    const count = (k) => Object.values(A.npcs).filter((n) => n.key === k).length;
    expect(count('sg')).toBe(1); expect(count('nitish')).toBe(1); expect(A.npcs.nikhil.p).not.toBe(A.npcs.soel.p);
    expect(AV.desks).toHaveLength(7); expect(DESKS).toHaveLength(7); expect(DESKS.filter((d) => d.npc === 'sg').map((d) => d.id)).toEqual(['chief', 'dataproc', 'qaqc', 'admin', 'ai']); expect(DESKS.filter((d) => d.npc === 'nitish').map((d) => d.id)).toEqual(['sde', 'acct']);
    const sg = A.npcs.sg, nitish = A.npcs.nitish, seatOf = (i) => AV.desks[i].seat;
    const sitting = (n, i) => n.mode === 'seated' && sdist(n, seatOf(i)) < 0.3;
    // ---- the seated greeting at ANY desk, with the 3 s timeout
    go(AV.desks[6].stand.x, AV.desks[6].stand.z); run(0.2); expect(A.nearest().text).toBe('SPEAK TO ACCOUNTANT'); press();
    expect(sg.mode).not.toBe('seated'); expect(state.aorvis.dialog).toBeNull();                       // he walks first, he does not greet standing at the player
    expect(until(() => !!A.dialog, 40)).toBe(true); expect(sitting(nitish, 6)).toBe(true); expect(A.dialog.speaker).toBe('NITISH'); expect(A.dialog.lines[0]).toBe('Hey, I am Nitish.'); expect(sg.mode).not.toBe('seated');
    run(4.6); expect(A.dialog).not.toBeNull(); run(1); expect(A.dialog).toBeNull(); expect(A.conv_()).toBeNull();   // 5 s of silence ends it                              // nobody pressed I: the conversation ended
    expect(nitish.mode).toBe('seated'); run(2.6); expect(nitish.mode).toBe('seated'); expect(until(() => nitish.mode === 'wander', 20)).toBe(true);   // he waits 4 s in the chair, then stands up and wanders
    // ---- RJD
    const c = takeContract(T, 'mag', 'drone'); expect(c.status).toBe(STATUS.ACCEPTED); expect(c.mount).toBe('drone');
    // ---- Chief Surveyor: SG walks, sits, greets; the second I hands the contract over
    at(0); run(0.2); expect(A.nearest().text).toBe('SPEAK TO CHIEF SURVEYOR'); press(); expect(until(() => !!A.dialog, 40)).toBe(true);
    expect(sitting(sg, 0)).toBe(true); expect(A.dialog.lines[0]).toBe('Hey, I am SG.'); press();
    expect(A.conv_().window).toBe(true); expect(A.nearest().text).toBe('HAND OVER THE SURVEY CONTRACT'); run(1); press();
    expect(sg.mode).toBe('seated'); until(() => !!A.dialog, 15); expect(c.submitted).toBe(true); expect(c.etaSec).toBeGreaterThanOrEqual(120); expect(c.etaSec).toBeLessThanOrEqual(1200);
    const eta = c.etaSec; expect(A.dialog.lines.join(' ')).toContain(`${Math.floor(eta / 60)} minute`); expect(A.dialog.lines.join(' ')).toContain('Magnetometer');
    while (A.dialog) press();
    // ---- SG gears up, fetches the exact equipment, Nikhil and Soel walk in, all three leave
    let sawTeam = false, sawGear = false, count2 = 0;
    expect(until(() => { sawGear = sawGear || (sg.p.gear?.helmet && sg.p.gear?.vest && sg.p.gear?.boots); const n = A.npcs; sawTeam = sawTeam || (n.nikhil.p.root.visible && n.soel.p.root.visible); count2 = Math.max(count2, count('sg')); if (A.dialog) press(); return c.teamDeparted; }, 200)).toBe(true);
    expect(!!sawGear).toBe(true); expect(!!sawTeam).toBe(true); expect(count2).toBe(1); expect(c.kit).toEqual({ sensor: 'mag', mount: 'drone' }); expect(c.etaSec).toBe(eta); expect(c.status).toBe(STATUS.IN_FIELD);
    expect([sg, A.npcs.nikhil, A.npcs.soel].every((n) => (n.mode === 'hidden' || n.mode === 'field') && !n.shown)).toBe(true);   // (in the pickup, on the way out)
    expect(player.char.held).toBeNull(); expect(Object.keys(c.ppe).every((k) => c.ppe[k])).toBe(true);
    // ---- the survey really happened, inside the contract rectangle only
    const sv = c.survey; expect(sv.samples).toBeGreaterThan(100); expect(sv.contractId).toBe(c.id); expect(sv.sensor).toBe('mag'); expect(sv.mount).toBe('drone');
    expect(sv.findings.every((f) => f.x >= c.area.x0 && f.x <= c.area.x1 && f.z >= c.area.z0 && f.z <= c.area.z1 && f.contractId === c.id)).toBe(true);
    // ---- SG's desks are dead while he is away; Nitish stays available
    for (const i of [0, 1, 2, 3, 4]) { at(i); run(0.2); expect(A.nearest()).toBeNull(); expect(press()).toBe(false); }
    expect(['hidden', 'field']).toContain(sg.mode); expect(count('sg')).toBe(1); at(5); run(0.2); expect(A.nearest().text).toBe('SPEAK TO SDE'); expect(count('nitish')).toBe(1);
    // ---- delivery: after EXACTLY the stored estimate SG finds the player wherever they are
    go(-300, 40, Y); let startedAt = null; until(() => { if (startedAt === null && A.state().delivery) startedAt = A.clock; return startedAt !== null; }, 1500);
    expect(startedAt - c.departAt).toBeGreaterThanOrEqual(eta - 0.2); expect(startedAt - c.departAt).toBeLessThan(eta + 1.5);
    expect(until(() => A.state().delivery?.phase === 'ready', 60)).toBe(true); expect(sdist(sg, player.pos)).toBeLessThan(2.4); expect(count('sg')).toBe(1);
    expect(A.nearest().text).toMatch(/USB/); press(); expect(until(() => c.dataDelivered, 20)).toBe(true);
    const usb = A.items.find((q) => q.kind === 'raw-usb'); expect(usb.contractId).toBe(c.id); expect(usb.sensor).toBe('mag');
    while (A.dialog) press(); expect(until(() => c.sgBack && sg.mode === 'wander', 60)).toBe(true); expect(count('sg')).toBe(1); expect(sg.p.gear?.helmet).toBeUndefined();
    // ---- skipping is impossible
    at(2); run(0.2); expect(A.nearest().text).toBe('SPEAK TO DATA QA/QC'); at(4); run(0.2); expect(A.nearest()).toBeNull();
    // ---- Data Processing: 4 s at the computer
    at(1); run(0.2); press(); expect(until(() => !!A.dialog, 40)).toBe(true); expect(sitting(sg, 1)).toBe(true); press(); expect(A.nearest().text).toBe('SUBMIT THE RAW DATA USB'); press();
    expect(A.items.some((q) => q.kind === 'raw-usb')).toBe(false);
    expect(until(() => !!A.work_(), 10)).toBe(true); const w0 = A.clock; expect(until(() => c.flow.processed, 20)).toBe(true); expect(A.clock - w0).toBeGreaterThanOrEqual(3.8); expect(A.clock - w0).toBeLessThan(5.5);
    expect(until(() => A.items.some((q) => q.kind === 'processing-report'), 20)).toBe(true); expect(until(() => notes().some((t) => /DATA PROCESSING COMPLETED/.test(t)), 10)).toBe(true);
    const doc = A.items.find((q) => q.kind === 'processing-report'); expect(doc.contractId).toBe(c.id); expect(doc.stamped).toBe(false); expect(doc.summary.samples).toBe(sv.samples);
    until(() => sg.mode === 'wander', 20);
    // ---- QA/QC
    at(2); run(0.2); press(); expect(until(() => !!A.dialog, 40)).toBe(true); expect(sitting(sg, 2)).toBe(true); press(); expect(A.nearest().text).toBe('HAND OVER THE PROCESSING REPORT'); press();
    expect(until(() => !!A.dialog, 20)).toBe(true); expect(A.dialog.lines[0]).toMatch(/data looks good/); while (A.dialog) press();
    expect(until(() => c.flow.qaqc && A.items.find((q) => q.kind === 'processing-report')?.stamped, 20)).toBe(true); expect(A.items.find((q) => q.kind === 'processing-report').qa).toBe(true); expect(until(() => notes().some((x) => x.includes('QA/QC APPROVED')), 10)).toBe(true);
    // ---- AI Engineer: on leave first (no NPC moves), then Admin: SG is still in the QA/QC chair and is called straight to the next desk
    expect(sg.mode).toBe('seated'); expect(sdist(sg, AV.desks[2].seat)).toBeLessThan(0.3);
    at(4); run(0.2); press(); expect(A.dialog.speaker).toBe('INTERPRETATION ASSISTANT WORKSTATION'); expect(A.dialog.lines[0]).toBe('The Interpretation assistant is currently on leave. Please contact Admin.');
    expect(c.flow.aiLeaveSeen).toBe(true); expect(sdist(sg, AV.desks[4].seat)).toBeGreaterThan(0.5); expect(count('sg')).toBe(1); while (A.dialog) press();
    expect(A.objective_?.()?.text ?? A.goal_().text).toMatch(/ADMIN/);
    // ---- Admin: tie, exact line
    at(3); run(0.2); press(); expect(sg.lingerT).toBe(0); expect(until(() => !!A.dialog, 40)).toBe(true); expect(sitting(sg, 3)).toBe(true); press();
    expect(until(() => !!A.dialog, 20)).toBe(true); expect(A.dialog.lines[0]).toBe('I have asked the Interpretation assistant to come right now and deducted his salary.'); expect(sg.tieOn).toBe(true); while (A.dialog) press();
    expect(c.flow.adminDone).toBe(true); until(() => sg.mode === 'wander', 20);
    // ---- AI Engineer (SG stands in): 5-6 s, a USB from the actual findings
    at(4); run(0.2); press(); expect(until(() => !!A.dialog, 40)).toBe(true); expect(sitting(sg, 4)).toBe(true); press(); expect(A.nearest().text).toBe('HAND OVER THE QA/QC-APPROVED REPORT'); press();
    expect(until(() => !!A.work_(), 10)).toBe(true); const a0 = A.clock; expect(until(() => c.flow.aiDone, 30)).toBe(true); expect(A.clock - a0).toBeGreaterThanOrEqual(4.8); expect(A.clock - a0).toBeLessThan(7.2);
    expect(until(() => A.items.some((q) => q.kind === 'ai-usb'), 20)).toBe(true); const ai = A.items.find((q) => q.kind === 'ai-usb'); expect(ai.contractId).toBe(c.id); expect(c.ai.total).toBe(sv.findings.length); expect(c.ai.digest).toContain(String(sv.samples)); until(() => sg.mode === 'wander', 20);
    // ---- SDE: Nitish, 3 s, exact line, then the report
    at(5); run(0.2); press(); expect(until(() => !!A.dialog, 40)).toBe(true); expect(sitting(nitish, 5)).toBe(true); press(); expect(A.nearest().text).toBe('SUBMIT THE AI ANALYSIS USB'); press();
    expect(until(() => !!A.work_(), 10)).toBe(true); const s0 = A.clock; expect(until(() => c.flow.sdeIntegrated, 20)).toBe(true); expect(A.clock - s0).toBeGreaterThanOrEqual(2.8); expect(A.clock - s0).toBeLessThan(4.5);
    expect(until(() => !!A.dialog, 10)).toBe(true); expect(A.dialog.lines[0]).toBe('I have added the Interpretation assistant module in our app. You can download the findings there.'); while (A.dialog) press(); until(() => nitish.mode === 'wander', 20);
    expect(count('nitish')).toBe(1); expect(A.items.some((q) => q.kind === 'ai-usb')).toBe(false);
    at(5); run(0.2); expect(A.nearest().text).toBe('OPEN THE GEOPHYSICAL FINDINGS REPORT'); press(); expect(state.aorvis.reportOpen).toBe(true);
    const rep = A.reportData(); expect(rep.contractId).toBe(c.id); expect(rep.findings.length).toBe(sv.findings.length); expect(rep.survey.rasters.tmi ?? rep.survey.rasters[Object.keys(rep.survey.rasters)[0]]).toHaveLength(72 * 72);
    expect(rep.findings.every((f) => f.class && f.depth && 'volumeNote' in f && f.minerals.every((m) => !/confirmed/i.test(m.name)))).toBe(true);
    expect(A.nearest().text).toBe('CLOSE THE REPORT'); press(); expect(state.aorvis.reportOpen).toBe(false); expect(c.flow.reportViewed).toBe(true); expect(notes().some((t) => /FINAL GEOPHYSICAL FINDINGS REPORT GENERATED/.test(t))).toBe(true);
    expect(A.items.some((q) => q.kind === 'final-report' && q.contractId === c.id)).toBe(true);
    // ---- persistence in the middle of the chain
    const T2 = make(true), c2 = T2.A.contract_(); expect(c2.id).toBe(c.id); expect(c2.etaSec).toBe(eta); expect(c2.flow.reportViewed).toBe(true); expect(T2.A.items.some((q) => q.kind === 'final-report')).toBe(true);
    expect(Object.values(T2.A.npcs).filter((n) => n.key === 'sg').length).toBe(1); expect(c2.survey.findings.length).toBe(sv.findings.length);
    const geo = getGeology(); for (const f of c2.survey.findings.filter((q) => q.featureSnap)) expect(geo.protected.has(f.featureId)).toBe(true);
    // ---- RJD: the final submission
    go(AV.rjd.stand.x, AV.rjd.stand.z, AV.rjd.floor); run(0.2); expect(A.nearest().text).toBe('SUBMIT THE FINAL FINDINGS REPORT TO RJD'); press();
    expect(until(() => !!A.dialog, 10)).toBe(true); expect(A.dialog.speaker).toBe('RJD'); expect(A.dialog.lines[0]).toMatch(/survey findings and AI analysis/); while (A.dialog) press();
    expect(c.flow.finalSubmitted).toBe(true); expect(c.status).toBe(STATUS.COMPLETED); expect(A.items.some((q) => q.kind === 'final-report')).toBe(false); expect(c.finalReport.contractId).toBe(c.id); expect(A.objective_?.() ?? A.goal_()).toBeNull();
    // ---- the order is over: I at RJD starts a new one, the old one goes to the records, SG and Nitish are still single and fresh
    run(0.2); expect(A.nearest().text).toBe('TALK TO DIRECTOR RJD'); press(); expect(A.step).toBe('map'); expect(A.rjdLine).toMatch(/closed/);
    expect(A.drawArea({ x: 100, z: 100 }, { x: 300, z: 300 }).ok).toBe(true); A.confirmArea(); run(3); A.chooseEquipment('gamma', 'rover'); A.accept();
    const c3 = A.contract_(); expect(c3.id).toMatch(/-0002$/); expect(c3.id).not.toBe(c.id); expect(c3.status).toBe(STATUS.ACCEPTED); expect(c3.flow.processed).toBe(false); expect(c3.survey).toBeNull(); expect(c3.sensor).toBe('gamma');
    expect(A.history.map((h) => h.id)).toEqual([c.id]); expect(A.history[0].finalReport.findings.length).toBe(sv.findings.length); expect(A.items).toHaveLength(0); expect(sg.tieOn).toBe(false);
    expect(count('sg')).toBe(1); expect(count('nitish')).toBe(1);
    at(0); run(0.2); expect(A.nearest().text).toBe('SPEAK TO CHIEF SURVEYOR'); at(1); run(0.2); expect(A.nearest().text).toBe('SPEAK TO DATA PROCESSING');
    const T3 = make(true); expect(T3.A.contract_().id).toBe(c3.id); expect(T3.A.history[0].id).toBe(c.id); for (const f of T3.A.history[0].survey.findings.filter((q) => q.featureSnap)) expect(getGeology().protected.has(f.featureId)).toBe(true);
    void scene;
  });
});

describe('AORVIS: an older save whose contract was already submitted', () => {
  it('is treated as finished: RJD takes a new order', () => {
    const T = make(); const c = takeContract(T, 'mag', 'rover'); c.flow.finalSubmitted = true; c.status = 'FINAL FINDINGS SUBMITTED TO DIRECTOR'; T.A.save();
    const T2 = make(true); expect(T2.A.contract_().status).toBe(STATUS.COMPLETED);
    T2.go(AV.rjd.stand.x, AV.rjd.stand.z, AV.rjd.floor); T2.A.openRjd(); expect(T2.A.step).toBe('map'); expect(T2.A.drawArea({ x: 0, z: 0 }, { x: 200, z: 200 }).ok).toBe(true);
    T2.A.confirmArea(); T2.run(3); T2.A.chooseEquipment('mag', 'hand'); T2.A.accept(); expect(T2.A.contract_().id).toMatch(/-0002$/);
  });
});
