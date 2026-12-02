import * as THREE from 'three';
import { heightAt, waterLevelAt, outOfWorld } from '../world/terrain.js';
import { MAP2 } from '../world/map2Terrain.js';
import { bridgeDeckY } from '../world/layout.js';
import { ATS } from '../world/atsHall.js';
import { TAX, setTaxGate, stepTaxGate } from '../world/taxHall.js';
import { bizOf } from '../world/bizHall.js';
import { AV } from '../world/aorvisHall.js';
import { COSTUMES, Puppet } from '../agents/puppet.js';
import { swapToGlb } from '../agents/glbPuppet.js';
import { isFemale } from '../agents/gender.js';
import { notify } from '../../ui/store.js';
import { getGeology } from '../survey/geology.js';
import { armPose, armIK, HEAL_SECONDS } from '../survey/excavator.js';
import { applyArm } from '../survey/jcbArm.js';
import { BOAT_DOCK } from '../survey/boatExcavator.js';
import { damp } from '../math.js';
import { TERRAIN_SIZE } from '../config.js';
const STAGE2 = { x: MAP2.cx + 30, z: MAP2.cz + 930 };   // where the excavator is unloaded in the Highlands: the airbase apron
import { paperModel } from './shms/props.js';
import { findSpot } from './spawnSpot.js';
import * as M from './ats/model.js';
import * as CL from './ats/clients.js';
import { buildPlan, findRoute, stateAt, legTime, legDist, pointAt, STAND } from './ats/plan.js';
import { ATS_COSTUMES, CREW, GOV_CREW, harshitRoute } from './ats/crew.js';

const KEY = 'mining-haven-ats-v1';
const REACH = 2.4, WALK = 1.25, IDLE = 5;
const mmss = (s) => { const t = Math.max(0, Math.ceil(s)); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
const CARRY = { swing: 0, ...armIK(3.7, 0.5, 0.6), loaded: false };
const angDamp = (a, b, k, dt) => { let e = b - a; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI; return a + e * (1 - Math.exp(-k * dt)); };

/**
 * ATS MINING at runtime: the people of the three-storey office, CAT's approval of an excavation, Harshit preparing and handing over the work
 * order, the excavator operator and the machine at the construction site, the deposits that are really taken out of the ground, the countdown
 * (and Skip), and the two invoices that follow (AORVIS's, handed over by the same SG; ATS Mining's, by the same Harshit).
 * It works on the SAME entities as the rest of the game: AORVIS's contracts and reports, the geology's protected deposits, the site's own excavator.
 */
export function createAts({ scene, store, player, world, aorvis, survey = null }) {
  const geo = getGeology(), col = world.physics?.col, propMat = world.propMat ?? new THREE.MeshStandardMaterial({ vertexColors: true });
  Object.assign(COSTUMES, ATS_COSTUMES, CL.BIZ_COSTUMES);
  const root = new THREE.Group(); root.name = 'ATS MINING'; scene.add(root);
  const A = { clock: 0, panel: null, dialog: null, prompt: null, sel: null, result: null, doc: null, catLine: '', objective: null };
  const exc = world.siteExc ?? null, extras = world.siteExcs ?? [];

  // ---------------------------------------------------------------- persistence
  let S = (() => { try { const t = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY); return (t && M.restore(t)) || M.newState(); } catch { return M.newState(); } })();
  const save = () => { try { if (typeof localStorage !== 'undefined') { if (S.op && op) S.op.t = op.t; localStorage.setItem(KEY, M.serialize(S)); } } catch { /* quota */ } };
  /** the live remaining quantity of a deposit's body in the world (the saved copy until the body is back in the registry) */
  const rem = (d) => { const b = geo.protectedBody(d.snap ?? { type: d.type, x: d.x, z: d.z }); return b ? Math.max(0, b.remaining ?? 0) : (d.snap?.remaining ?? 0); };

  // ---------------------------------------------------------------- the world: deposits come back after a reload, excavated ones stay worked out
  const scars = new Map();
  function addScar(x, z, id) {
    if (scars.has(id)) return;
    const g = new THREE.Group(), y = heightAt(x, z), m = new THREE.MeshStandardMaterial({ color: 0x2a1f16, roughness: 1, flatShading: true });
    const pit = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 2.6, 0.5, 14), m); pit.position.y = 0.0; g.add(pit);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.45, 5, 16), new THREE.MeshStandardMaterial({ color: 0x6b5236, roughness: 1, flatShading: true })); rim.rotation.x = Math.PI / 2; rim.position.y = 0.25; g.add(rim);
    const heap = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.2, 8), new THREE.MeshStandardMaterial({ color: 0x6b5236, roughness: 1, flatShading: true })); heap.position.set(3.4, 0.4, 1.2); g.add(heap);
    g.position.set(x, y - 0.15, z); g.traverse((o) => { o.castShadow = o.receiveShadow = true; }); if (x > 10000 && A.portals) { scene.add(g); A.portals.setHome(g, 2); } else root.add(g); scars.set(id, { g, left: HEAL_SECONDS, base: 1 });   // the ground heals: gone 20 s after it was opened
  }
  function healScars(dt) {
    for (const [id, s] of scars) { s.left -= dt; if (s.left > 3) continue; if (s.left <= 0) { s.g.removeFromParent(); s.g.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); scars.delete(id); } else s.g.scale.setScalar(Math.max(0.01, s.left / 3)); }
  }
  const applyWorld = (dep, units, quiet = false) => { const layer = dep.layer ?? dep.snap?.layer ?? 'surface'; geo.excavate(geo.protectedBody({ type: dep.type, x: dep.x, z: dep.z, layer })); if (!quiet && layer !== 'water') addScar(dep.x, dep.z, dep.id); void units; };
  function restoreWorld() {
    for (const r of S.reports) geo.importProtected(r.deposits.map((d) => d.snap));
    for (const w of S.workOrders) for (const d of w.deposits) if (d.extracted) applyWorld(d, d.units, true);   // (old pits have healed: only the deposit stays worked out)
  }
  restoreWorld();
  { const late = M.migrateFinance(S, 0); if (late > 0) { try { if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, M.serialize(S)); } catch { /* quota */ } } }
  CL.ensure(S);   // (an older save, with the businessmen who walked up to you, is brought across)
  // contracts from before ATS Mining existed (an older save): their reports are archived, nothing is invoiced
  function migrate() {
    const list = [...(aorvis.history_?.() ?? [])]; const cur = aorvis.contract_?.(); if (cur?.flow?.finalSubmitted) list.push(cur);
    for (const c of list) { if (!c.survey || M.reportById(S, `${c.id}-FINAL`)) continue; const r = M.reportFromContract(c, 0); if (r) { M.addReport(S, r, M.REPORT.ARCHIVED); geo.importProtected(r.deposits.map((d) => d.snap)); } }
  }
  migrate();

  // ---------------------------------------------------------------- small builders
  const std = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, flatShading: true });
  const tag = (text, sub) => { if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = 256; c.height = 80; const g = c.getContext('2d'); g.fillStyle = '#14181d'; g.globalAlpha = 0.85; g.fillRect(0, 6, 256, sub ? 66 : 46); g.globalAlpha = 1; g.fillStyle = '#ff9a3c'; g.font = 'bold 32px sans-serif'; g.textAlign = 'center'; g.fillText(text, 128, 38); if (sub) { g.fillStyle = '#cfd6dc'; g.font = '18px sans-serif'; g.fillText(sub, 128, 62); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.scale.set(1.0, 0.31, 1); s.position.y = 2.2; return s; };
  const docModel = (color = '#ff7a1a') => { const g = paperModel(null, color); g.scale.setScalar(1.15); return g; };
  const holdNow = (model) => { if (!player.char?.held) player.char?.setHeld?.(model); return model; };
  const dropHeld = (model) => { if (player.char?.held === model) player.char.setHeld(null); };

  // ---------------------------------------------------------------- the people
  const people = {}, seedOf = (k) => M.hash(k) % 9;
  const deskOf = (id) => ATS.desks.find((d) => d.id === id);
  function person(c) {
    const p = new Puppet(c.costume, propMat, seedOf(c.key), { female: isFemale(c.name), fat: c.key === 'cat' ? 1.5 : 0 }); scene.add(p.root); const t = tag(c.name); if (t) p.root.add(t);
    const n = { key: c.key, c, p, tag: t, x: 0, y: ATS.floors[c.level] ?? 0, z: 0, h: 0, mode: 'stand', sitting: false, path: [], pose: null, wait: 1 + seedOf(c.key), cycle: 6 + (seedOf(c.key) * 5) % 17, look: 0, fade: 1, shown: true, script: null, cur: null, gaze: 0, spk: 0 };
    people[c.key] = n; return n;
  }
  const place = (n, x, z, h, sit = false) => { n.x = x; n.z = z; n.h = h; n.sitting = sit; };
  for (const c of [...CREW, ...GOV_CREW]) {
    const n = person(c);
    if (c.role === 'officer') { n.y = TAX.Y; place(n, TAX.officer.x, TAX.officer.z, TAX.officer.h); continue; }
    if (c.role === 'police') { n.y = TAX.Y; place(n, TAX.front.x, TAX.front.z, 0); n.shown = false; n.fade = 0; n.p.root.visible = false; n.mode = 'away'; continue; }
    if (c.role === 'captain') { const d = BOAT_DOCK.driver; n.y = d.y; place(n, d.x, d.z, d.h); continue; }
    if (c.role === 'operator') { const o = exc?.operator ?? { x: 0, z: 0 }; n.y = bridgeDeckY(o.x, o.z) ?? heightAt(o.x, o.z); place(n, o.x, o.z, exc ?   // (the yard touches a bridge ramp: stand on the deck, not in it)
       Math.atan2(exc.x - o.x, exc.z - o.z) : 0); if (typeof window !== 'undefined') swapToGlb(n, scene, propMat, '/models/site_manager.glb', 'sitemanager'); continue; }
    if (c.desk) { const d = deskOf(c.desk); place(n, d.seat.x, d.seat.z, d.face, true); n.mode = 'seat'; continue; }
    if (c.role === 'boss') { place(n, ATS.cat.seat.x, ATS.cat.seat.z, Math.PI, true); n.mode = 'seat'; continue; }
    place(n, c.at.x, c.at.z, c.at.h);
  }
  const captain = people.captain, boat = () => survey?.boatExc ?? null, cat = people.cat, harshit = people.harshit, operator = people.operator, hDesk = deskOf('harshit');
  if (people.kabir) { people.kabir.pCycle = 8; people.kabir.chat = true; } if (people.vikram) people.vikram.chat = true;
  const rngW = (n) => { n.rs = ((n.rs ?? seedOf(n.key) * 977 + 31) * 9301 + 49297) % 233280; return n.rs / 233280; };

  function walkTo(n, dt, tx, tz, speed = WALK) {
    const dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz); if (d < 0.06) return 0;
    const st = Math.min(d, speed * dt); n.x += (dx / d) * st; n.z += (dz / d) * st; n.h = angDamp(n.h, Math.atan2(dx, dz), 9, dt); return d - st;
  }
  const faceTo = (n, x, z, dt, k = 7) => { n.h = angDamp(n.h, Math.atan2(x - n.x, z - n.z), k, dt); };
  /** a short script: { goto: [[x,z]...] } walk | { wait: s, pose, face: [x,z] } stand there | { sit: true } | { stand: true } | { do: fn } | { say: [lines] } (waits for it to be read) */
  function run(n, steps, then = null) { n.script = steps.slice(); n.then = then; n.cur = null; n.mode = 'script'; }
  const seatOf = (n) => (n.key === 'cat' ? ATS.cat.seat : deskOf(n.c.desk)?.seat);

  function stepPerson(n, dt) {
    if (n.fade < 1 || !n.shown) { n.fade = Math.max(0, Math.min(1, n.fade + (n.shown ? 1 : -1) * dt * 2)); n.p.root.visible = n.fade > 0.02; n.p.root.scale.setScalar(Math.max(0.01, n.fade)); }
    if (!n.shown && n.fade <= 0.02) return;
    let anim = n.pose ?? 'idle', speed = 0; const px = player.pos.x, pz = player.pos.z, dPlayer = Math.hypot(px - n.x, pz - n.z);
    if (n.mode === 'script') {
      if (!n.cur) {
        n.cur = n.script.shift();
        if (!n.cur) { n.mode = n.endMode ?? 'stand'; n.cur = null; const f = n.then; n.then = null; f?.(); }
        else if (n.cur.goto) n.path = n.cur.goto.map((q) => q.slice());
        else if (n.cur.sit) { const s = seatOf(n); n.x = s.x; n.z = s.z; n.h = n.key === 'cat' ? Math.PI : deskOf(n.c.desk).face; n.sitting = true; n.cur = null; }
        else if (n.cur.stand) { n.sitting = false; n.cur = null; }
        else if (n.cur.do) { const f = n.cur.do; n.cur = null; f(); }
        else if (n.cur.say) { n.cur.started = false; }
      }
      const c = n.cur;
      if (c?.goto) { if (n.path.length) { if (walkTo(n, dt, n.path[0][0], n.path[0][1]) < 0.22) n.path.shift(); anim = 'walk'; speed = 1.1; } else n.cur = null; }
      else if (c?.wait != null) { c.wait -= dt; anim = c.pose ?? 'idle'; if (c.face) faceTo(n, c.face[0], c.face[1], dt); if (c.wait <= 0) n.cur = null; }
      else if (c?.say) { if (!c.started) { c.started = true; faceTo(n, px, pz, 1); say(n.c.name, c.say, () => { c.done = true; }, true); } if (c.done) n.cur = null; anim = 'idle'; }
    } else if (n.mode === 'seat') {
      n.cycle -= dt;
      if (n.cycle <= 0) {
        if (n.key === 'divya' && !n.busy) {          // the operations manager gets up, walks to the pit model and back
          n.busy = true; const d = deskOf('ops'), v = n.c.visit, look = [ATS.model.x, ATS.model.z];
          run(n, [{ stand: true }, { goto: [[ATS.aisle, d.seat.z], v[0]] }, { wait: 6, pose: 'read', face: look }, { goto: [v[1]] }, { wait: 5, pose: 'read', face: look }, { goto: [v[0], [ATS.aisle, d.seat.z], [d.seat.x, d.seat.z]] }, { sit: true }], () => { n.busy = false; n.mode = 'seat'; n.cycle = 20 + rngW(n) * 20; });
          n.endMode = 'seat';
        } else { n.look = 2.4 + rngW(n) * 2; n.cycle = 16 + rngW(n) * 24; }
      }
      if (n.look > 0) n.look -= dt;
      anim = n.pose ?? (n.key === 'cat' ? (n.look > 0 ? 'type' : 'sit') : n.look > 0 ? 'sit' : 'type');
    } else if (n.mode === 'stand') {
      const c = n.c;
      if (c.role === 'reception') { n.wait -= dt; anim = dPlayer < 6 && n.wait < 2 ? 'wave' : 'idle'; if (n.wait < -2.5) n.wait = 14 + rngW(n) * 14; if (dPlayer < 7) faceTo(n, px, pz, dt, 3); else n.h = angDamp(n.h, Math.PI, 3, dt); }
      else if (n.chat) {
        const mate = people[c.partner]; n.spk -= dt; if (n.spk <= 0) n.spk = 2.5 + rngW(n) * 3; anim = (n.key === 'kabir' ? n.spk > 1.2 : n.spk < 1.2) ? 'hand' : 'idle';
        faceTo(n, mate.x, mate.z, dt, 5);
        if (n.key === 'kabir') { n.pCycle -= dt; if (n.pCycle <= 0 && !n.busy) { n.busy = true; n.pCycle = 22 + rngW(n) * 16; n.chat = false; run(n, [{ goto: c.lane }, { wait: 4, face: [c.at.x - 1, c.at.z], pose: 'read' }], () => { n.busy = false; n.chat = true; n.mode = 'stand'; }); } }
      } else if (n.key === 'captain') { const b = boat(); if (dPlayer < 9) faceTo(n, px, pz, dt, 3); else if (b) faceTo(n, b.x, b.z, dt, 2); }
      else if (n.key === 'operator') { faceTo(n, exc.x, exc.z, dt, 2); if (dPlayer < 9) faceTo(n, px, pz, dt, 3); anim = dPlayer < 9 ? 'idle' : 'idle'; }
      else if (n.key === 'harshit') { anim = n.pose ?? 'idle'; }
      else if (n.key === 'taxofficer') { if (dPlayer < 8) faceTo(n, px, pz, dt, 3); else n.h = angDamp(n.h, Math.PI, 3, dt); anim = dPlayer < 6 && Math.sin(A.clock * 0.7) > 0.8 ? 'hand' : 'idle'; }
    }
    // a seated person now and then glances at a visitor
    const gazeAt = n.sitting && dPlayer < 7 && n.look > 0;
    if (gazeAt) { let e = Math.atan2(px - n.x, pz - n.z) - n.h; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI; n.gaze = Math.max(-0.9, Math.min(0.9, e)); } else n.gaze *= 0.9;
    n.p.head.rotation.y = damp(n.p.head.rotation.y, n.gaze, 6, dt);
    n.p.animate(dt, anim, speed, n.sitting); n.p.place(n.x, n.y, n.z, n.h);
  }
  // the working people go through their day
  for (const n of Object.values(people)) if (n.mode === 'stand' && n.c.role === 'chat') n.chat = true;

  // ---------------------------------------------------------------- dialogue (same look as the rest of the game)
  const say = (speaker, lines, onClose, timeout = false) => { A.dialog = { speaker, lines, i: 0, onClose, timeout, idle: IDLE }; publish(true); };
  A.advance = () => { const d = A.dialog; if (!d) return false; if (d.i < d.lines.length - 1) { d.i++; d.idle = IDLE; publish(true); return true; } A.dialog = null; d.onClose?.(); publish(true); return true; };

  // ---------------------------------------------------------------- the reports (what CAT and the archive screens show)
  const view = (r) => M.reportView(S, r, rem);
  function detail(r) {
    const v = view(r), live = M.availableDeposits(S, r, rem), sec = live.length ? M.estimateFor(r, live.length) : null;
    return { report: v, estimateSec: sec, estimateText: sec ? `${Math.floor(sec / 60)} min ${String(sec % 60).padStart(2, '0')} s` : null, findings: r.findings, deposits: r.deposits.map((d) => ({ id: d.id, name: d.name, class: d.class, x: Math.round(d.x), n: Math.round(-d.z), depth: d.depth, state: M.depositState(S, d, rem) })) };
  }
  function catData() {
    const open = M.openOrder(S), auth = !!S.referredId, list = S.reports.map(view), sel = M.reportById(S, A.sel) ?? M.reportById(S, S.referredId) ?? S.reports.find((r) => view(r).eligible) ?? S.reports.at(-1) ?? null;
    if (sel && A.sel !== sel.id) A.sel = sel.id;
    const d = sel ? detail(sel) : null, can = !!(auth && d && d.report.eligible && !open && !S.prep && M.canExcavate(S));
    let line;
    if (!M.canExcavate(S)) line = 'Your ATS Mining account is overdue. I will not take another order until the excavation invoice is paid: settle it at the Accounts desk on the ground floor, then come back.';
    else if (open) line = `Work order ${open.id} is already open (${open.status.toLowerCase()}). Finish it at the site, or cancel it here and we start over.`;
    else if (!S.reports.length) line = 'You have no reports on file. Complete an AORVIS survey first: the Director RJD will send you here when you have findings.';
    else if (!auth) line = 'I can show you what is on file, but I cannot start an excavation without a referral from RJD. Archived reports are for review only: go to AORVIS, submit a report and choose "Excavate Minerals".';
    else if (!d) line = 'Which report do you want to excavate?';
    else if (!d.report.deposits) line = `Report ${d.report.id} found no mineral deposits under its findings: there is nothing to excavate. Choose another report.`;
    else if (!d.report.available) line = `Nothing is left to take in report ${d.report.id}: ${d.report.note.toLowerCase() || 'its deposits are gone'}. Choose another report.`;
    else if (!d.report.eligible) line = `${d.report.note}. Choose another report.`;
    else line = `RJD sent word. Report ${d.report.id}${S.referredId === d.report.id ? '' : ' (not the one RJD named, but it is yours to choose)'}: ${d.report.available} mineral deposit${d.report.available === 1 ? '' : 's'}${d.report.minerals.length ? ` (${d.report.minerals.join(', ')})` : ''}. I estimate ${d.estimateText} to excavate. Shall we proceed?`;
    return { line, mode: !M.canExcavate(S) ? 'overdue' : open ? 'open' : auth ? 'authorised' : 'review', reports: list, selectedId: sel?.id ?? null, detail: d, canConfirm: can, order: open ? { id: open.id, status: open.status } : null, canCancel: !!open && open.status !== M.ORDER.ACTIVE, referredId: S.referredId };
  }
  A.openCat = () => { A.panel = 'cat'; A.sel = S.referredId ?? A.sel; publish(true); };
  A.closePanel = () => { if (!A.panel) return; const was = A.panel; A.panel = null; A.doc = null; if (was === 'result') A.result = null; publish(true); };
  A.selectReport = (id) => { if (M.reportById(S, id)) { A.sel = id; publish(true); } };
  /** the player agrees at CAT's desk: the report is selected, the estimate stands, CAT instructs Harshit */
  A.confirm = () => {
    const r = M.confirmExcavation(S, A.sel, rem, A.clock); if (!r.ok) { notify(store, r.reason, 'warn'); return false; }
    A.panel = null; save(); publish(true);
    const sec = r.estimateSec;
    say('CAT', [`Good. Report ${r.report.id}: ${r.deposits} deposit${r.deposits === 1 ? '' : 's'}, about ${Math.floor(sec / 60)} min ${String(sec % 60).padStart(2, '0')} s of machine time.`, 'Harshit, prepare the excavation work order for this report, please.'], () => { startPrep(); });
    return true;
  };
  /** the player walks away from CAT without agreeing: nothing was reserved or changed */
  A.decline = () => { A.panel = null; publish(true); say('CAT', ['Of course. Come back when you are ready.'], null, true); };
  A.cancelOrder = () => { const o = M.openOrder(S); if (!o) return; const r = M.cancelOrder(S, o.id); if (!r.ok) return notify(store, r.reason, 'warn'); h.hasDoc = false; harshitReset(); notify(store, `Work order ${o.id} cancelled`, 'info'); save(); publish(true); };

  // ---------------------------------------------------------------- Harshit prepares the work order, physically
  const h = { hasDoc: false, doc: null };
  const harshitWait = ATS.harshitWait;
  function harshitReset() {
    h.doc?.removeFromParent(); h.doc = null; h.hasDoc = false; harshit.p.armR.clear?.(); harshit.pose = null; harshit.cur = null; harshit.script = null;
    place(harshit, hDesk.seat.x, hDesk.seat.z, hDesk.face, true); harshit.mode = 'seat'; harshit.y = ATS.floors[2]; harshit.shown = true;
  }
  function startPrep(resume = false) {
    const p = S.prep; if (!p) return;
    const n = harshit, { there, back } = harshitRoute(hDesk.seat, harshitWait);
    const toCat = [{ stand: true }, { goto: there }, { wait: 0.6, face: [ATS.cat.seat.x, ATS.cat.seat.z] }, { say: ['Understood, sir. I am preparing the work order now.'] }, { do: () => { p.stage = 'typing'; save(); } }, { goto: back }, { sit: true }];
    const type = [{ wait: 7, pose: 'type' }];
    const finish = [{ do: () => { const r = M.issueWorkOrder(S, rem, A.clock); if (!r.ok) { notify(store, r.reason, 'warn'); harshitReset(); save(); publish(true); return; } makeDoc(r.order); } }];
    run(n, [...(resume && p.stage === 'typing' ? [] : toCat), ...type, ...finish]); n.endMode = 'stand';
  }
  /** the document is printed: he stands, holds it, and tells the player it is ready */
  function makeDoc(order) {
    const n = harshit; n.sitting = false; n.x = hDesk.seat.x; n.z = hDesk.seat.z + 0.5; n.h = Math.PI; n.mode = 'stand'; n.pose = null;
    const m = docModel('#ff7a1a'); m.position.set(0.02, -0.55, 0.12); m.rotation.set(0.25, 0, 0); n.p.armR.add(m); h.doc = m; h.hasDoc = true;
    notify(store, `WORK ORDER ${order.id} IS READY: COLLECT IT FROM HARSHIT`, 'ok'); save(); publish(true);
    if (ATS.inside(player.pos.x, player.pos.z) && ATS.levelAt(player.pos.y) === 2) say('HARSHIT', [`The work order ${order.id} is ready. You will need to collect it from my desk.`, `Take it to the excavator operator at the construction site: it covers ${order.depositCount} deposit${order.depositCount === 1 ? '' : 's'}.`], null, true);
  }
  function collect() {
    const o = M.openOrder(S); if (!o || o.status !== M.ORDER.ISSUED) return;
    const n = harshit, m = h.doc, model = docModel('#ff7a1a'); h.doc = null; m?.removeFromParent();
    const held = holdNow(model); n.pose = 'hand';
    later(1.0, () => { dropHeld(held); n.pose = null; M.collectOrder(S, o.id); h.hasDoc = false; notify(store, `WORK ORDER ${o.id} ADDED TO YOUR INVENTORY`, 'ok'); place(n, hDesk.seat.x, hDesk.seat.z, hDesk.face, true); n.mode = 'seat'; save(); publish(true); say('HARSHIT', ['Here you are. The operator at the construction site will want to see it, and nobody else can use it.'], null, true); });
  }
  const timers = []; const later = (s, f) => timers.push({ t: s, f });

  // ---------------------------------------------------------------- the construction site: the operator takes the work order, the machine runs
  let op = null, bop = null, ret = null, blockedMemo = new Map();
  /** the order's deposits still to take: the excavator operator digs the ground ones, the dredge boat captain the ones under water */
  const left = (o, wet) => o.deposits.filter((d) => !d.unavailable && !d.extracted && M.isWater(d) === wet), landLeft = (o) => left(o, false), wetLeft = (o) => left(o, true);
  const pending = () => S.workOrders.find((w) => w.status === M.ORDER.COLLECTED || (w.status === M.ORDER.ACTIVE && !op && !bop));
  const R = world.physics?.R, rapier = world.physics?.world, ball = R ? new R.Ball(2.1) : null, rot0 = { x: 0, y: 0, z: 0, w: 1 };
  const solidAt = (x, z) => !!(rapier && ball && rapier.intersectionWithShape({ x, y: heightAt(x, z) + 3.4, z }, rot0, ball, R.QueryFilterFlags.EXCLUDE_DYNAMIC));
  /** ground an excavator cannot cross: water and its banks, bridges, steep slopes, anything solid standing in the way */
  function blocked(x, z) {
    if (outOfWorld(x, z, -20)) return true;
    const k = `${Math.round(x / 2)},${Math.round(z / 2)}`, hit = blockedMemo.get(k); if (hit !== undefined) return hit;
    const y = heightAt(x, z), slope = Math.max(Math.abs(heightAt(x + 3, z) - y), Math.abs(heightAt(x, z + 3) - y)) / 3;
    const b = y < waterLevelAt(x, z) + 0.5 || bridgeDeckY(x, z) !== null || slope > 0.62 || solidAt(x, z);
    blockedMemo.set(k, b); return b;
  }
  /** the dig list of an order split among the machines: a Highlands deposit goes with a Highlands crew, and an order of more than 3 deposits (or one that spans both maps) is shared out among all four machines */
  function splitStops(order) {
    const all = order.deposits.filter((d) => !d.unavailable && !d.extracted && !M.isWater(d)).map((d) => ({ id: d.id, x: d.x, z: d.z })), n = all.length, K = 1 + extras.length;
    const m2 = all.filter((d) => d.x > 10000), m1 = all.filter((d) => d.x <= 10000);
    if (K < 2 || (n <= 3 && (!m1.length || !m2.length))) return [all];
    let k2 = m2.length ? Math.max(1, Math.min(m2.length, Math.round((K * m2.length) / n))) : 0, k1 = K - k2;
    if (m1.length && k1 < 1) { k1 = 1; k2 = K - 1; } if (k1 > m1.length) { k2 += k1 - Math.max(1, m1.length) ; k1 = Math.max(m1.length ? 1 : 0, Math.min(k1, m1.length)); } k2 = Math.min(k2, m2.length);
    const chunk = (list, k) => { const s = list.slice().sort((a, b) => a.x + a.z - (b.x + b.z)), out = []; for (let i = 0; i < k; i++) out.push(s.slice(Math.floor((i * s.length) / k), Math.floor(((i + 1) * s.length) / k))); return out.filter((g) => g.length); };
    return [...chunk(m1, k1), ...chunk(m2, k2)].filter((g) => g.length);
  }
  function planFor(order, only = null, ex = exc, slot = 0) {
    blockedMemo = new Map(); const stops0 = only ?? landLeft(order), far = stops0.length > 0 && stops0[0].x > 10000;   // a Highlands order: the machine is taken there on the low-loader and starts at the airbase
    const home = far ? { x: STAGE2.x + slot * 11, z: STAGE2.z } : { x: ex.x, z: ex.z };
    const stops = (only ?? landLeft(order)).map((d) => ({ id: d.id, x: d.x, z: d.z }));
    const standFn = (prev, s) => { const base = Math.atan2(prev.z - s.z, prev.x - s.x); for (const r of [STAND, 8.5, 11]) for (let k = 0; k < 16; k++) { const a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8), x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r; if (!blocked(x, z) && !blocked((x + s.x) / 2, (z + s.z) / 2)) return { x, z }; } return null; };
    return buildPlan({ start: home, home, stops, estimateSec: order.estimateSec, route: (a, b) => (far ? findRoute(a, b, blocked, { cell: 12, pad: 260, limit: 4000, cx: MAP2.cx }) : findRoute(a, b, blocked)), standFn });
  }
  const isFar = (plan) => plan?.start?.x > 10000;
  /** while a Highlands run is on, the machine belongs to Map 2 (drawn only there); it goes back to the yard in Map 1 when the run ends */
  function homeMachine() {
    if (!op || !A.portals || !exc) return;
    if (isFar(op.plan) && !op.homed) { op.homed = true; scene.add(exc.mesh); A.portals.setHome(exc.mesh, 2); A.portals.preload(); }
    for (const sb of op.subs ?? []) if (isFar(sb.plan) && !sb.homed) { sb.homed = true; scene.add(sb.ex.mesh); A.portals.setHome(sb.ex.mesh, 2); A.portals.preload(); }
  }
  function takeOverExtra(ex) { ex.idle = false; if (ex.collider) { try { col.world.removeCollider(ex.collider, true); } catch { /* gone */ } ex.collider = null; } }
  function parkExtra(ex) { const y = heightAt(ex.x, ex.z); ex.mesh.position.set(ex.x, y, ex.z); ex.mesh.rotation.set(0, ex.ry, 0, 'YXZ'); if (!ex.collider && col) ex.collider = col.addBox(ex.x, ex.z, 2.5, 3.4, -ex.ry, y - 0.5, y + 4.2); ex.idle = true; }
  function takeOverMachine() {
    exc.idle = false; if (exc.collider) { try { col.world.removeCollider(exc.collider, true); } catch { /* gone */ } exc.collider = null; }
    operator.shown = false; operator.p.root.visible = false;
  }
  function parkMachine() {
    if (!exc) return; const m = exc.mesh, y = heightAt(exc.x, exc.z);
    m.position.set(exc.x, y, exc.z); m.rotation.set(0, exc.ry, 0, 'YXZ');
    if (!exc.collider && col) exc.collider = col.addBox(exc.x, exc.z, 2.5, 3.4, -exc.ry, y - 0.5, y + 4.2);
    exc.idle = true; operator.shown = true; operator.fade = 0.01; operator.p.root.visible = true;
  }
  function poseMachine(st, dt, armState, ex = exc, ost = null) {
    const m = ex.mesh, u = m.userData, o = ost ?? ret ?? op; if (!o) return;
    o.h = o.h == null ? st.h : angDamp(o.h, st.h, 8, dt);
    const gy = (a) => heightAt(st.x + Math.sin(o.h) * a, st.z + Math.cos(o.h) * a), ty = (gy(1.8) + gy(-1.8)) / 2, tp = -Math.atan2(gy(1.8) - gy(-1.8), 3.6);
    o.y = o.y == null ? ty : damp(o.y, ty, 10, dt); o.pitch = o.pitch == null ? tp : damp(o.pitch, tp, 8, dt);
    m.position.set(st.x, o.y, st.z); m.rotation.set(o.pitch, o.h, 0, 'YXZ');
    const a = armState ?? CARRY; u.house.rotation.y = a.swing; u.boom.rotation.x = a.boom; u.stick.rotation.x = a.stick; u.bucket.rotation.x = a.bucket; if (u.load) u.load.visible = !!a.loaded;
    applyArm(m, a, { digging: !!armState, dt });
  }
  /** the operator takes the work order from the player's hand, reads it, and takes the machine out */
  function handOver() {
    const o = pending(); if (!o || op) return;
    if (!landLeft(o).length) { say('RAVI', ['That order is all under water: I cannot take a machine there.', 'Take it to Captain Marco at the boat quay by the spawn: he runs the dredge boat.'], null, true); return; }
    const model = docModel('#ff7a1a'), held = holdNow(model); operator.pose = 'hand';
    later(0.9, () => {
      dropHeld(held); const m = docModel('#ff7a1a'); m.position.set(0.02, -0.55, 0.12); m.rotation.set(0.25, 0, 0); operator.p.armR.add(m); operator.pose = 'read';
      later(2.0, () => {
        m.removeFromParent(); operator.pose = null;
        const b = M.beginExcavation(S, o.id, rem, A.clock);
        if (!b.ok) { say('RAVI', [b.reason], null, true); return; }
        say('RAVI', [`Work order ${o.id}, ${landLeft(o).length} deposit${landLeft(o).length === 1 ? '' : 's'} on the ground. Checked against the report: it matches. I am taking the machine out now.`, ...(wetLeft(o).length ? ['The deposits under water are not mine: take the order to Captain Marco at the boat quay.'] : []), 'You can watch, or skip ahead: the result is the same either way.'], () => startOp(o));
      });
    });
  }
  function startOp(order) {
    if (!exc) return notify(store, 'There is no excavator at the site', 'warn');
    const groups = splitStops(order), plan = planFor(order, groups[0], exc, 0), subs = groups.slice(1).map((g, k) => ({ i: k, ex: extras[k], plan: planFor(order, g, extras[k], k + 1) }));
    S.op = { woId: order.id, t: 0, plan, subs: subs.map((q) => ({ i: q.i, plan: q.plan })) }; op = { woId: order.id, t: 0, plan, done: new Set(), prevC: 0, last: 0, subs: subs.map((q) => ({ ...q, done: new Set(), prevC: 0 })) };
    takeOverMachine(); poseMachine(stateAt(plan, 0), 1, null); for (const sb of op.subs) { takeOverExtra(sb.ex); poseMachine(stateAt(sb.plan, 0), 1, null, sb.ex, sb); } homeMachine();
    if (subs.length) notify(store, `The work is shared out among ${subs.length + 1} excavators${groups.some((g) => g[0].x > 10000) && groups.some((g) => g[0].x <= 10000) ? ' (some go to the Highlands)' : ''}`, 'info');
    notify(store, `EXCAVATION STARTED: ${mmss(order.estimateSec)} (${order.depositCount} deposit${order.depositCount === 1 ? '' : 's'})`, 'ok');
    if (isFar(plan) || subs.some((q) => isFar(q.plan))) notify(store, 'The excavator goes out to the Highlands on the low-loader', 'info');
    else if (plan.transported > 0) notify(store, 'The excavator goes out on the low-loader for the first stretch: the survey area is too far to drive in the time', 'info');
    save(); publish(true);
  }
  function resumeOp() {
    const o = S.op && M.orderById(S, S.op.woId); if (!o || o.status !== M.ORDER.ACTIVE || !exc) { S.op = null; return; }
    const plan = S.op.plan ?? planFor(o); op = { woId: o.id, t: S.op.t ?? 0, plan, done: new Set(), prevC: 0, last: 0, subs: (S.op.subs ?? []).filter((q) => extras[q.i]).map((q) => ({ i: q.i, ex: extras[q.i], plan: q.plan, done: new Set(), prevC: 0 })) }; takeOverMachine();
    for (const e of plan.events) if (e.type === 'dig' && op.t >= e.t1) { op.done.add(e.id); finishDeposit(e.id, true); }
    poseMachine(stateAt(plan, op.t), 1, null);
    for (const sb of op.subs) { takeOverExtra(sb.ex); for (const e of sb.plan.events) if (e.type === 'dig' && op.t >= e.t1) { sb.done.add(e.id); finishDeposit(e.id, true); } poseMachine(stateAt(sb.plan, op.t), 1, null, sb.ex, sb); }
    homeMachine();
  }
  function finishDeposit(id, quiet = false) {
    const o = M.orderById(S, op?.woId ?? bop?.woId ?? S.op?.woId ?? ''); if (!o) return;
    const r = M.extractDeposit(S, o.id, id, rem, A.clock, applyWorld);
    if (r.ok && !r.already && !quiet) { const d = o.deposits.find((q) => q.id === id); notify(store, `${d.name.toUpperCase()} EXCAVATED (${r.units} units): ${o.deposits.filter((q) => q.extracted).length}/${o.deposits.filter((q) => !q.unavailable).length}`, 'ok'); save(); }
  }
  /** THE end of an excavation: the countdown reaching zero and the Skip button both come here */
  function finishOp(skipped) {
    if (!op || op.finishing) return false; op.finishing = true;
    const o = M.orderById(S, S.op?.woId ?? ''); if (!o) { op = null; return false; }
    const partial = wetLeft(o).length > 0;                                                       // ground part of a mixed order: the boat captain still has his deposits
    if (partial) { for (const d of landLeft(o)) M.extractDeposit(S, o.id, d.id, rem, A.clock, applyWorld); S.op = null; }
    const r = partial ? { ok: true } : M.completeOrder(S, o.id, rem, A.clock, applyWorld);
    if (!r.ok) { notify(store, r.reason, 'warn'); op.finishing = false; return false; }
    const cur = stateAt(op.plan, Math.min(op.t, op.plan.total)), home = op.plan.events.find((e) => e.type === 'home'), away = Math.hypot(cur.x - exc.x, cur.z - exc.z);
    for (const sb of op.subs ?? []) { if (isFar(sb.plan)) A.portals?.setHome(sb.ex.mesh, 1); parkExtra(sb.ex); }
    const far = isFar(op.plan); if (far) A.portals?.setHome(exc.mesh, 1);                // (back to Map 1's yard at once: the low-loader brings it home)
    if (!skipped && away > 1.5 && !far) {                                                       // watched to the end: the machine drives itself home (skipping puts it straight back)
      const homeRoute = home && op.t < home.t1 && cur.mode === 'home' ? { pts: home.pts, len: home.len, t: Math.max(0, op.t - home.t0) } : (() => { const q = findRoute({ x: cur.x, z: cur.z }, { x: exc.x, z: exc.z }, blocked); return { pts: q.pts, len: q.len, t: 0 }; })();
      ret = { ...homeRoute, h: op.h, y: op.y, pitch: op.pitch };
    } else parkMachine();
    if (partial) { op = null; notify(store, 'GROUND DEPOSITS EXCAVATED: TAKE THE WORK ORDER TO CAPTAIN MARCO AT THE BOAT QUAY FOR THE ONES UNDER WATER', 'ok'); save(); publish(true); return true; }
    for (const j of CL.excavated(S, o)) notify(store, `${j.mineral.toUpperCase()} OF WORK ORDER ${j.id} EXCAVATED: TAKE THE FINAL REPORT TO ${j.name} AT ${j.company.toUpperCase()}`, 'ok');
    op = null; S.op = null; A.result = r.result; A.panel = 'result';
    notify(store, skipped ? 'EXCAVATION SKIPPED TO THE END: SAME RESULT' : 'EXCAVATION COMPLETE', 'ok'); save(); publish(true); return true;
  }
  A.skip = () => (op && !op.finishing ? finishOp(true) : bop ? skipBoat() : false);

  // ---------------------------------------------------------------- the boat quay: the captain takes the work order, the dredge boat digs the deposits under water
  /** the captain reads the order and sends the boat out (the same checks as RAVI; he only takes the deposits under water) */
  function handBoat() {
    const o = pending(), b = boat();
    if (!b) { say('MARCO', ['The dredge boat is laid up for repairs. Come back later.'], null, true); return; }
    if (bop || b.busy) { say('MARCO', ['The boat is already out. Watch her work, or skip ahead.'], null, true); return; }
    if (!o) { say('MARCO', ['I only sail on an ATS Mining work order, for ore under water. Get one from Harshit, on the top floor of the office in the city.'], null, true); return; }
    if (!wetLeft(o).length) { say('MARCO', ['Nothing on this order is under water: that is ground work.', 'Take it to Ravi, the excavator operator at the construction site.'], null, true); return; }
    const model = docModel('#ff7a1a'), held = holdNow(model); captain.pose = 'hand';
    later(0.9, () => {
      dropHeld(held); const m = docModel('#ff7a1a'); m.position.set(0.02, -0.55, 0.12); m.rotation.set(0.25, 0, 0); captain.p.armR.add(m); captain.pose = 'read';
      later(2.0, () => {
        m.removeFromParent(); captain.pose = null;
        const r = M.beginExcavation(S, o.id, rem, A.clock);
        if (!r.ok) { say('MARCO', [r.reason], null, true); return; }
        S.op = null;                                                                         // (the boat run is not saved: after a reload the order is simply handed over again)
        const n = wetLeft(o).length;
        if (!n) { say('MARCO', ['Every deposit on this order has already been taken.'], null, true); return; }
        say('MARCO', [`Work order ${o.id}, ${n} deposit${n === 1 ? '' : 's'} under water. Checked against the report: it matches. Casting off.`, ...(landLeft(o).length ? ['The ground deposits are Ravi’s, at the construction site.'] : []), 'You can watch, or skip ahead: the result is the same either way.'], () => startBoatOp(o));
      });
    });
  }
  function startBoatOp(o) {
    bop = { woId: o.id, queue: wetLeft(o).map((d) => ({ id: d.id, x: d.x, z: d.z, depth: d.depth, name: d.name })), done: 0, total: 0, finishing: false }; bop.total = bop.queue.length;
    notify(store, `DREDGE BOAT LEAVING THE QUAY (${bop.total} deposit${bop.total === 1 ? '' : 's'} under water)`, 'ok'); sendBoat(o); publish(true);
  }
  /** the boat goes to the first deposit in the queue; one the boat cannot reach over water is struck off the order */
  function sendBoat(o) {
    const b = boat();
    while (bop.queue.length) {
      const q = bop.queue[0], site = { x: q.x, z: q.z, y: heightAt(q.x, q.z), layer: 'water', depth: q.depth ?? 4, machine: true, done: false, job: (ev) => onBoat(ev, o) };
      if (b.call(site) != null) return;
      const d = o.deposits.find((e) => e.id === q.id); if (d) d.unavailable = true; bop.queue.shift(); bop.total--;
      notify(store, `${(q.name ?? 'DEPOSIT').toUpperCase()} CANNOT BE REACHED OVER WATER: STRUCK OFF THE ORDER`, 'warn');
    }
    if (!b.busy) finishBoatOp(false);                                                       // nothing left to dig: the boat never left
  }
  function onBoat(ev, o) {
    if (!bop) return;
    if (ev === 'dug') {
      const q = bop.queue.shift(); finishDeposit(q.id); bop.done++; save();
      if (bop.queue.length) sendBoat(o); else notify(store, 'DREDGING DONE: THE BOAT IS COMING HOME', 'info');
    } else if (ev === 'gone') finishBoatOp(false);
  }
  function skipBoat() {
    if (!bop || bop.finishing) return false;
    for (const q of bop.queue) finishDeposit(q.id, true);
    bop.queue = []; boat()?.reset(); return finishBoatOp(true);
  }
  /** the boat is back at the quay: the order is complete unless the ground deposits of a mixed order are still waiting for Ravi */
  function finishBoatOp(skipped) {
    if (!bop || bop.finishing) return false; bop.finishing = true;
    const o = M.orderById(S, bop.woId); bop = null; if (!o) return false;
    if (landLeft(o).length) { notify(store, 'UNDERWATER DEPOSITS EXCAVATED: TAKE THE WORK ORDER TO RAVI AT THE CONSTRUCTION SITE FOR THE GROUND ONES', 'ok'); save(); publish(true); return true; }
    const r = M.completeOrder(S, o.id, rem, A.clock, applyWorld);
    if (!r.ok) { notify(store, r.reason, 'warn'); publish(true); return false; }
    for (const j of CL.excavated(S, o)) notify(store, `${j.mineral.toUpperCase()} OF WORK ORDER ${j.id} EXCAVATED: TAKE THE FINAL REPORT TO ${j.name} AT ${j.company.toUpperCase()}`, 'ok');
    A.result = r.result; A.panel = 'result'; notify(store, skipped ? 'EXCAVATION SKIPPED TO THE END: SAME RESULT' : 'EXCAVATION COMPLETE', 'ok'); save(); publish(true); return true;
  }
  function stepOp(dt) {
    if (op) {
      op.t += dt; const st = stateAt(op.plan, Math.min(op.t, op.plan.total));
      for (const e of op.plan.events) if (e.type === 'dig' && op.t >= e.t1 && !op.done.has(e.id)) { op.done.add(e.id); finishDeposit(e.id); }
      for (const sb of op.subs ?? []) {
        const ss = stateAt(sb.plan, Math.min(op.t, sb.plan.total));
        for (const e of sb.plan.events) if (e.type === 'dig' && op.t >= e.t1 && !sb.done.has(e.id)) { sb.done.add(e.id); finishDeposit(e.id); }
        let sa = null;
        if (ss.mode === 'dig') {
          sa = armPose(ss.dig.t, ss.dig.dur); const ev = sb.plan.events.find((e) => e.type === 'dig' && e.id === ss.dig.id);
          if (ev && sb.prevC < 0.24 && sa.c >= 0.24) world.particles?.burst(ev.sx, heightAt(ev.sx, ev.sz) + 0.2, ev.sz, 0x5a4330, 10, 3.2, 3.6);
          sb.prevC = sa.c;
        } else sb.prevC = 0;
        sb.doneN = ss.done; sb.mode = ss.mode; poseMachine(ss, dt, sa, sb.ex, sb);
      }
      let arm = null;
      if (st.mode === 'dig') {
        arm = armPose(st.dig.t, st.dig.dur); const c = arm.c, pc = op.prevC;
        const ev = op.plan.events.find((e) => e.type === 'dig' && e.id === st.dig.id);
        if (ev && pc < 0.24 && c >= 0.24) world.particles?.burst(ev.sx, heightAt(ev.sx, ev.sz) + 0.2, ev.sz, 0x5a4330, 10, 3.2, 3.6);
        if (ev && pc < 0.76 && c >= 0.76) world.particles?.burst(ev.x + Math.sin(st.h) * 5, heightAt(ev.x, ev.z) + 1.2, ev.z + Math.cos(st.h) * 5, 0x6b5236, 12, 1.6, 0.6);
        op.prevC = c;
      } else op.prevC = 0;
      op.speed = st.speed; op.mode = st.mode; op.doneN = st.done;
      poseMachine(st, dt, arm);
      if (op.t >= op.plan.total) finishOp(false);
    } else if (ret) {
      ret.t += dt; const q = pointAt(ret.pts, legDist(ret.len, ret.t));
      poseMachine({ x: q.x, z: q.z, h: q.h }, dt, null);
      if (ret.t >= legTime(ret.len) + 0.2) { ret = null; parkMachine(); }
    }
  }
  if (S.op) resumeOp();

  // ---------------------------------------------------------------- the two invoices: SG (AORVIS) and Harshit (ATS Mining) bring them to the player
  let bill = null, sgBusy = false;
  const invoiceDoc = (inv) => docModel(inv.kind === 'AORVIS' ? '#62d9ff' : '#ff7a1a');
  function received(inv) { M.markDelivered(S, inv.id); notify(store, `INVOICE ${inv.id} RECEIVED: ${inv.status}`, 'ok'); save(); publish(true); }
  function billingTick() {
    if (!S.billing || A.away || bill || sgBusy || A.panel || A.dialog || op || bop) return;
    const inv = M.nextInvoice(S); if (!inv) { S.billing = null; save(); return; }
    if (inv.kind === 'AORVIS') { if (!aorvis.billReady?.()) return; sgBusy = true; aorvis.deliverBill(inv, invoiceDoc(inv), () => { sgBusy = false; received(inv); }); }
    else startHarshitBill(inv);
  }
  function startHarshitBill(inv) {
    const n = harshit; harshitReset(); n.mode = 'away'; n.sitting = false; n.shown = false; n.fade = 0; bill = { inv, phase: 'find', t: 0 }; notify(store, 'HARSHIT IS BRINGING YOU THE ATS MINING INVOICE', 'info');
  }
  function stepBill(dt) {
    const n = harshit; bill.t += dt;
    if (bill.phase === 'find') {
      if (bill.t < 0.5) return; bill.t = 0; const s = findSpot(player, col, { inside: ATS.inside }); if (!s) return;
      n.x = s.x; n.z = s.z; n.y = s.y; n.shown = true; n.fade = 0.02; n.mode = 'away'; bill.phase = 'approach';
    }
    n.y += (player.pos.y - n.y) * Math.min(1, dt * 5);
    if (bill.phase === 'approach') {
      const d = Math.hypot(n.x - player.pos.x, n.z - player.pos.z);
      if (d > REACH - 0.3) { walkTo(n, dt, player.pos.x, player.pos.z, 2.1); n.pose = null; n.p.animate(dt, 'walk', 1.6, false); n.p.place(n.x, n.y, n.z, n.h); }
      else { bill.phase = 'ready'; n.pose = 'hand'; bill.model = invoiceDoc(bill.inv); bill.model.position.set(0.02, -0.55, 0.12); n.p.armR.add(bill.model); notify(store, 'HARSHIT HAS YOUR INVOICE: PRESS I', 'ok'); }
    }
    if (bill.phase === 'ready') { faceTo(n, player.pos.x, player.pos.z, dt); n.p.animate(dt, 'hand', 0, false); n.p.place(n.x, n.y, n.z, n.h); }
    if (bill.phase === 'hand') {
      faceTo(n, player.pos.x, player.pos.z, dt); n.p.animate(dt, 'hand', 0, false); n.p.place(n.x, n.y, n.z, n.h);
      if (bill.t > 1.3) { bill.model?.removeFromParent(); player.char?.setHeld?.(null); n.pose = null; const inv = bill.inv; received(inv); bill.phase = 'talk'; say('HARSHIT', [`ATS Mining invoice ${inv.id}, for work order ${inv.woId}: ${fmt(inv.amount)}.`, 'It is recorded as pending payment. Nothing is due yet: payment is handled later. CAT thanks you.'], () => { bill.phase = 'leave'; bill.t = 0; }); }
    }
    if (bill.phase === 'leave') {
      const ax = n.x + (n.x - player.pos.x) * 3, az = n.z + (n.z - player.pos.z) * 3; walkTo(n, dt, ax, az, 2.0); n.p.animate(dt, 'walk', 1.5, false); n.p.place(n.x, n.y, n.z, n.h);
      if (bill.t > 2.5) { n.shown = false; if (bill.t > 3.4) { bill = null; n.mode = 'seat'; harshitReset(); n.fade = 0; save(); publish(true); } }
    }
    if (n.fade < 1 && n.shown) { n.fade = Math.min(1, n.fade + dt * 2); n.p.root.visible = n.fade > 0.02; n.p.root.scale.setScalar(Math.max(0.01, n.fade)); }
    if (!n.shown) { n.fade = Math.max(0, n.fade - dt * 2); n.p.root.visible = n.fade > 0.02; n.p.root.scale.setScalar(Math.max(0.01, n.fade)); }
  }
  const fmt = (v) => `$${Math.round(v).toLocaleString('en-US')}`;

  // ---------------------------------------------------------------- RJD's three choices (called from the AORVIS desk)
  A.register = (contract) => { const r = M.reportFromContract(contract, A.clock); if (!r) return null; const have = M.addReport(S, r); geo.importProtected(have.deposits.map((d) => d.snap)); save(); publish(true); return have; };
  A.pendingChoice = () => M.hasPendingChoice(S);
  A.choose = (kind, id) => {
    if (kind === 'archive' || kind === 'new') { const r = M.archiveReport(S, id); save(); publish(true); return { ok: r.ok, lines: kind === 'archive' ? ['Report archived. It stays on file at ATS Mining, deposits protected: you can come back to it whenever you like.'] : ['Archived. The report stays on file at ATS Mining.', 'Now, the next survey: mark the ground on the map.'] }; }
    if (kind === 'excavate') {
      const r = M.referReport(S, id, rem); save(); publish(true);
      if (!r.ok) return { ok: false, lines: [r.reason] };
      return { ok: true, lines: r.available ? ['Good. I will let CAT know. The excavation itself is run by ATS Mining.', 'Go to their office: the building east of this one, on the top floor. CAT has your report. The report is yours to excavate: you can also pick an older one there.'] : ['Understood, though I have to warn you: this report has no deposit left to dig. CAT can show you what else is on file.'] };
    }
    return { ok: false, lines: [] };
  };
  A.reports = () => S.reports.map(view);
  A.canSurvey = () => M.canSurvey(S);
  A.hasArchived = () => S.reports.some((r) => view(r).eligible);
  /** RJD: refer the player to CAT for an archived report (any of them can then be picked at CAT) */
  /** the survey PROJECT screen: the player gives saved locations straight to ATS Mining (no AORVIS contract); CAT takes it from here, RJD's referral is implied */
  A.registerProject = (prj) => {
    const seq = S.reports.filter((q) => q.contractId === prj.id).length + 1;
    const open = S.reports.find((q) => q.contractId === prj.id && q.status !== M.REPORT.DONE && q.status !== M.REPORT.ARCHIVED && q.status !== M.REPORT.SUBMITTED); if (open) { notify(store, `${prj.name} already has an open excavation (${open.id})`, 'warn'); return null; }
    for (const old of S.reports.filter((q) => q.contractId === prj.id && q.status === M.REPORT.ARCHIVED && q.project)) S.reports.splice(S.reports.indexOf(old), 1);   // (an unsent older version is replaced by the edited project)
    const r = M.reportFromProject(prj, seq, A.clock); if (!r) return null;
    const have = M.addReport(S, r, M.REPORT.ARCHIVED); geo.importProtected(have.deposits.map((d) => d.snap));
    M.referReport(S, have.id, rem); save(); publish(true); return have;
  };
  A.referAny = () => { const r = S.reports.find((q) => view(q).eligible); if (!r) return { ok: false, lines: ['There is no archived report with minerals left to excavate.'] }; M.referReport(S, r.id, rem); save(); publish(true); return { ok: true, lines: ['Understood. Go to CAT at ATS Mining, top floor: he has your archived reports and you can pick the one you want.'] }; };

  // ---------------------------------------------------------------- cash, the accounts desks, income tax
  const fmt0 = (v) => `$${Math.round(v).toLocaleString('en-US')}`;
  A.openAccounts = (office) => { A.office = office; A.panel = 'accounts'; publish(true); };
  A.openTax = () => { A.panel = 'tax'; publish(true); };
  A.payInvoice = (id) => { const r = M.payInvoice(S, id, A.clock); if (!r.ok) return notify(store, r.reason, 'warn'); notify(store, `PAID ${fmt0(r.invoice.amount)}: ${r.invoice.kind === 'AORVIS' ? 'AORVIS' : 'ATS MINING'} INVOICE ${r.invoice.id}`, 'ok'); save(); publish(true); };
  A.fileTax = () => { const r = M.fileTax(S, A.clock); if (!r.ok) return notify(store, r.reason, 'warn'); notify(store, `TAX REPORT SUBMITTED FOR ${r.filed} PROJECT${r.filed === 1 ? '' : 'S'}`, 'ok'); save(); publish(true); };
  A.payTax = () => { const r = M.payTax(S, A.clock); if (!r.ok) return notify(store, r.reason, 'warn'); notify(store, `INCOME TAX PAID: ${fmt0(r.paid)}`, 'ok'); save(); publish(true); };
  function accountsData() {
    const office = A.office ?? 'ATS', mine = S.invoices.filter((i) => i.kind === office), due = mine.filter((i) => i.status === 'PENDING PAYMENT');
    const line = !mine.length ? 'Nothing on your account yet. Bills arrive once an excavation of your report is complete.' : due.length ? `You owe ${fmt0(due.reduce((t, i) => t + i.amount, 0))} on ${due.length} invoice${due.length === 1 ? '' : 's'}. ${office === 'AORVIS' ? 'Until it is paid AORVIS will not take another survey.' : 'Until it is paid CAT will not take another excavation.'}` : 'Your account is settled. Thank you.';
    return { office, wallet: S.wallet, line, invoices: mine, due: due.length, blocked: office === 'AORVIS' ? !M.canSurvey(S) : !M.canExcavate(S), ledger: S.ledger.slice(-6).reverse() };
  }
  function taxData() {
    const open = M.taxOpen(S), unfiled = open.filter((r) => !r.filed).length, due = M.taxDue(S), w = S.tax.warning;
    const line = !S.tax.records.length ? 'No projects on record: there is no tax to pay yet.' : !open.length ? 'Your tax is fully paid. Keep your records.' : unfiled ? `You owe ${fmt0(due)} income tax on ${open.length} project${open.length === 1 ? '' : 's'}. Submit your tax report first, then pay.` : `Report received. ${fmt0(due)} is due: pay it now.${w ? ' The police are waiting on this.' : ''}`;
    return { wallet: S.wallet, line, records: S.tax.records, due, open: open.length, canFile: unfiled > 0, canPay: open.length > 0 && !unfiled && S.wallet >= due, warning: w, rate: M.TAX_PCT };
  }

  // the police bring the warning, in person; the deadline runs; at zero the player is jailed and the court takes the tax
  let visit = null; const cop = people.police;
  function startPoliceVisit() { visit = { phase: 'find', t: 0 }; cop.mode = 'away'; cop.shown = false; cop.fade = 0; cop.p.root.visible = false; }
  function stepVisit(dt) {
    const n = cop; visit.t += dt;
    if (visit.phase === 'find') { if (visit.t < 0.5) return; visit.t = 0; const sp = findSpot(player, col, {}); if (!sp) return; n.x = sp.x; n.z = sp.z; n.y = sp.y; n.shown = true; n.fade = 0.02; visit.phase = 'approach'; }
    n.y += (player.pos.y - n.y) * Math.min(1, dt * 5); let anim = 'idle', sp = 0;
    if (visit.phase === 'approach') { const d = Math.hypot(n.x - player.pos.x, n.z - player.pos.z); if (d > REACH - 0.2) { walkTo(n, dt, player.pos.x, player.pos.z, 2.3); anim = 'walk'; sp = 1.6; } else { visit.phase = 'talk'; const due = M.taxDue(S), cnt = M.taxOpen(S).length; say('POLICE', [`Stop there. Income Tax enforcement. Your income tax bill is ${fmt0(due)} (${cnt} item${cnt === 1 ? '' : 's'}) and it is overdue.`, `You have FIVE MINUTES to submit your tax report and pay at the Income Tax Department in City 1. If it is not paid by then you will be held in the cell there: the whole bill is taken at once and you are released ${M.JAIL_SECONDS} seconds later.`], () => { M.startTaxWarning(S); notify(store, 'TAX DEADLINE: 5 MINUTES. INCOME TAX DEPARTMENT, CITY 1', 'warn'); visit.phase = 'leave'; visit.t = 0; save(); publish(true); }); } }
    if (visit.phase === 'talk') { faceTo(n, player.pos.x, player.pos.z, dt); anim = 'hand'; }
    if (visit.phase === 'leave') { walkTo(n, dt, n.x + (n.x - player.pos.x) * 3, n.z + (n.z - player.pos.z) * 3, 2.0); anim = 'walk'; sp = 1.4; if (visit.t > 2.5) n.shown = false; if (visit.t > 3.4) { visit = null; cop.mode = 'away'; return; } }
    n.fade = Math.max(0, Math.min(1, n.fade + (n.shown ? 1 : -1) * dt * 2)); n.p.root.visible = n.fade > 0.02; n.p.root.scale.setScalar(Math.max(0.01, n.fade)); n.p.animate(dt, anim, sp, false); n.p.place(n.x, n.y, n.z, n.h);
  }
  /** cash in from another source (a Mayor's monitoring payment) */
  A.credit = (amount, text, ref) => {
    S.wallet = Math.round(S.wallet + amount); S.ledger.push({ kind: 'MAYOR', amount, ref, text, at: A.clock });
    const t = M.addIncomeTax(S, 'SHMS', amount, ref ?? text, A.clock); if (t) notify(store, `INCOME TAX ON THIS PAYMENT: ${fmt0(t.tax)}`, 'info');   // (every ten-minute monitoring payment is taxed)
    save(); publish(true);
  };
  A.refresh = () => publish(true);
  A.cash = () => S.wallet;
  /** money in that is not income (casino chips cashed out): untaxed */
  A.receive = (amount, text, kind) => { S.wallet = Math.round(S.wallet + amount); S.ledger.push({ kind, amount, ref: kind, text, at: A.clock }); save(); publish(true); };
  /** pay for something (SHMS sensors): false, and nothing happens, if the cash is not there */
  A.spend = (amount, text, kind = 'SHMS') => { if (S.wallet < amount) return false; S.wallet = Math.round(S.wallet - amount); S.ledger.push({ kind, amount: -amount, ref: kind, text, at: A.clock }); save(); publish(true); return true; };
  A.say = say; A.providers = A.providers ?? [];
  A.navToSg = (on) => aorvis.setNav?.(on); A.skipSurvey = () => aorvis.skipSurvey?.();
  A.say = say; A.providers = A.providers ?? [];
  A.navToSg = (on) => aorvis.setNav?.(on); A.skipSurvey = () => aorvis.skipSurvey?.();
  A.openClient = () => { if (A.panel) return; A.clientKey = null; A.panel = 'client'; publish(true); };

  // ---------------------------------------------------------------- the businessmen's work orders: you go to their offices (gameplay/companies.js calls these)
  const realDeposits = () => geo.deposits.filter((d) => (d.layer ?? 'surface') === 'surface' || (d.layer === 'water' && d.waterDepth >= 1)).map((d) => ({ type: d.type, x: d.x, z: d.z, quantity: d.quantity, remaining: d.remaining, layer: d.layer }));
  const jobView = (j) => ({ id: j.id, key: j.client, name: j.name, company: j.company, city: j.city, mineral: j.mineral, area: j.area, reward: j.reward, status: j.status, next: CL.nextStep(j) });
  A.clientJobs = () => CL.activeJobs(S);
  A.clientWaiting = () => CL.waiting(S);
  /** the player speaks to a businessman (in his office): deliver the report, show his open order, or offer a new one */
  A.talkBoss = (key) => {
    const co = CL.companyOf(key); if (!co) return; const j = CL.jobOf(S, key);
    if (j?.status === CL.JOB.EXCAVATED) {
      say(co.name, [`Ah, ${j.mineral.toLowerCase()} from the ground in my area. Good.`, 'Is that the final report?'], () => {
        CL.deliver(S, key); notify(store, `FINAL REPORT DELIVERED TO ${co.name}: COLLECT YOUR PAYMENT AT THE ${co.company.toUpperCase()} ACCOUNTS DESK`, 'ok'); save(); publish(true);
        say(co.name, [`Everything matches. Thank you. My accountant will pay you ${fmt0(j.reward)}.`, 'Her desk is in the accounts department, at the back of the office.'], null, true);
      });
    } else if (j?.status === CL.JOB.REPORTED) say(co.name, [`I have your report on work order ${j.id}. Go to my accounts department: payment is waiting.`], null, true);
    else if (j && j.status !== CL.JOB.OFFER) say(co.name, [`Work order ${j.id}, ${j.mineral.toLowerCase()}, is still open.`, CL.nextStep(j)], null, true);
    else {
      const o = CL.offerFor(S, key, realDeposits(), (M.hash(key) + Math.floor(A.clock)) | 0);
      if (!o) { say(co.name, ['I have no survey work for you today. Come back later.'], null, true); return; }
      save(); A.clientKey = key;
      say(co.name, [`Good day. ${co.company}. I have a survey work order: ${o.mineral.toLowerCase()}, ${(o.area.m2 / 1e6).toFixed(2)} km2 (${o.area.pct.toFixed(1)}% of the island).`, `Do it through AORVIS, bring me the final report after the excavation, and my accountant pays ${CL.PREMIUM} times the going value of the ore.`], () => { A.panel = 'client'; publish(true); });
    }
  };
  A.clientChoose = (how) => {
    const key = A.clientKey; if (A.panel !== 'client' || !key) return; const co = CL.companyOf(key);
    if (how === 'decline') { CL.decline(S, key); notify(store, 'WORK ORDER DECLINED', 'info'); }
    else { const j = CL.accept(S, key, A.clock); if (j) notify(store, `WORK ORDER ${j.id} ACCEPTED: GO TO THE AORVIS OFFICE AND ASK RJD TO SURVEY ${j.mineral.toUpperCase()} IN THE AREA`, 'ok'); }
    A.panel = null; A.clientKey = null; save(); publish(true); void co;
  };
  /** the accountant pays a work order whose final report the businessman has taken */
  A.collectPay = (key) => {
    const co = CL.companyOf(key), j = CL.jobOf(S, key);
    if (j?.status !== CL.JOB.REPORTED) { say(co.accountant.name, [j ? 'I have no payment for you yet: the Director must have your final report first.' : 'I have nothing to pay you today.'], null, true); return; }
    say(co.accountant.name, [`Work order ${j.id}, ${j.mineral.toLowerCase()}. The Director has your report.`, `That is ${fmt0(j.reward)}, ${CL.PREMIUM} times the value of the ore.`], () => {
      const p = CL.pay(S, key, A.clock); if (p) { notify(store, `${p.company.toUpperCase()} PAID ${fmt0(p.reward)} FOR WORK ORDER ${p.id}`, 'ok'); } save(); publish(true);
    });
  };
  /** AORVIS handed in a report for a work order: it counts when the mineral is really inside the businessman's area */
  A.clientReport = (report, jobId) => {
    if (!jobId) return null; const j = CL.jobById(S, jobId); if (!j) return null;
    const r = CL.surveyed(S, jobId, report);
    if (r) { notify(store, `${j.name}'S ${j.mineral.toUpperCase()} IS IN THE REPORT: HAVE IT EXCAVATED (RJD, THEN CAT AT ATS MINING)`, 'ok'); save(); publish(true); return r; }
    if (r === false) notify(store, `THE REPORT HAS NO ${j.mineral.toUpperCase()} INSIDE ${j.name}'S AREA: THE WORK ORDER STAYS OPEN`, 'warn');
    return null;
  };
  A.clientBuilding = (j) => bizOf(j.client);
  /** the police put the player in the holding cell: the whole bill is taken at once, the gate shuts, and it opens again exactly JAIL_SECONDS later */
  function jailNow() {
    const r = M.jailPlayer(S, A.clock); A.panel = null; A.dialog = null; A.doc = null; visit = null; A.jailPlaced = true;
    setTaxGate(col, false); player.teleport?.(TAX.cell.x, TAX.cell.z, Math.PI / 2, TAX.Y + 1.5);
    notify(store, `HELD IN THE CELL: THE COURT TOOK ${fmt0(r.seized)} FOR THE TAX. THE GATE OPENS IN ${M.JAIL_SECONDS} SECONDS`, 'warn'); save(); publish(true);
  }
  function releaseNow() {
    S.tax.jail = null; setTaxGate(col, true); notify(store, 'THE GATE IS OPEN: YOU ARE FREE TO GO', 'ok'); save(); publish(true);
    say('POLICE', [S.wallet < 0 ? `Your tax is settled, but your account is ${fmt0(-S.wallet)} overdrawn. You are free to go. Do not let it happen again.` : 'Your tax is settled. You are free to go. Do not let it happen again.'], null, true);
  }
  A.state_ = () => S; A.people = people; A.op_ = () => op; A.rem = rem; A.save = save;

  // ---------------------------------------------------------------- documents the player holds
  function items() {
    const out = [], o = S.workOrders.find((w) => w.status === M.ORDER.COLLECTED);
    if (o) out.push({ id: o.id, kind: 'workorder', label: `WORK ORDER ${o.id}`, sub: o.status });
    return out;                                                             // (invoices are not shown on the screen: the unpaid ones are listed in the J tab)
  }
  A.openDoc = (id) => {
    const w = M.orderById(S, id); if (w) { A.doc = { kind: 'workorder', data: { ...w, reportEstimate: mmss(w.estimateSec) } }; A.panel = 'doc'; return publish(true); }
    const i = S.invoices.find((q) => q.id === id); if (i) { A.doc = { kind: 'invoice', data: i }; A.panel = 'doc'; publish(true); }
  };
  A.viewReport = (reportId) => { const r = M.reportById(S, reportId); if (r && aorvis.viewArchived) aorvis.viewArchived(r.contractId); };

  // ---------------------------------------------------------------- what the I key does here and now
  const dist = (n) => Math.hypot(player.pos.x - n.x, player.pos.z - n.z);
  function nearest() {
    if (A.dialog) return { id: 'dialog', text: A.dialog.i < A.dialog.lines.length - 1 ? 'CONTINUE' : 'OK' };
    if (A.panel || S.tax.jail) return null;
    if (bill?.phase === 'ready' && dist(harshit) < 3.2) return { id: 'bill', text: 'RECEIVE THE INVOICE FROM HARSHIT' };
    if (player.car || player.drone) return null;
    const out = [], py = player.pos.y;
    if (ATS.inside(player.pos.x, player.pos.z) && ATS.levelAt(py) === 2) {
      if (Math.hypot(player.pos.x - ATS.cat.stand.x, player.pos.z - ATS.cat.stand.z) < REACH + 0.4) out.push({ d: 1, id: 'cat', text: 'TALK TO CAT' });
      if (!bill && harshit.mode !== 'away' && Math.hypot(player.pos.x - hDesk.stand.x, player.pos.z - hDesk.stand.z) < REACH) out.push({ d: 1, id: 'harshit', text: h.hasDoc ? 'COLLECT THE WORK ORDER FROM HARSHIT' : 'TALK TO HARSHIT' });
    }
    { const ad = ATS.desks.find((d) => d.id === 'acct'); if (ATS.inside(player.pos.x, player.pos.z) && ATS.levelAt(py) === 0 && Math.hypot(player.pos.x - ad.stand.x, player.pos.z - ad.stand.z) < REACH) out.push({ d: 1, id: 'acct', text: 'PAY ATS MINING BILLS AT ACCOUNTS' }); }
    if (TAX.inside(player.pos.x, player.pos.z) && Math.hypot(player.pos.x - TAX.stand.x, player.pos.z - TAX.stand.z) < REACH + 0.6) out.push({ d: 1, id: 'tax', text: 'FILE AND PAY INCOME TAX' });
    if (captain.shown && !bop && Math.hypot(player.pos.x - captain.x, player.pos.z - captain.z) < 3.4) { const o = pending(); out.push({ d: 1, id: 'captain', text: o ? 'HAND THE WORK ORDER TO THE DREDGE BOAT CAPTAIN' : 'TALK TO THE DREDGE BOAT CAPTAIN' }); }
    if (exc && !op && !ret && Math.hypot(player.pos.x - operator.x, player.pos.z - operator.z) < 3.4 && operator.shown) {
      const o = pending();
      out.push({ d: 1, id: 'operator', text: o ? 'HAND THE WORK ORDER TO THE EXCAVATOR OPERATOR' : 'TALK TO THE EXCAVATOR OPERATOR' });
    }
    for (const p of A.providers ?? []) { const q = p(); if (q) out.push({ d: 1, ...q }); }
    return out.sort((a, b) => a.d - b.d)[0] ?? null;
  }
  A.interact = () => {
    const n = nearest(); if (!n) return false;
    if (n.act) { n.act(); return true; }
    if (n.id === 'dialog') A.advance();
    else if (n.id === 'bill') { bill.phase = 'hand'; bill.t = 0; const m = invoiceDoc(bill.inv); player.char?.setHeld?.(m); }
    else if (n.id === 'acct') A.openAccounts('ATS');
    else if (n.id === 'tax') A.openTax();
    else if (n.id === 'cat') { face(cat); if (S.prep) say('CAT', ['Harshit is on it: the work order will be on his desk in a moment.'], null, true); else if (op || bop) say('CAT', ['The machine is already out. Watch the countdown, or skip it: the result is the same.'], null, true); else A.openCat(); }
    else if (n.id === 'harshit') {
      face(harshit);
      if (h.hasDoc) collect();
      else if (S.prep) say('HARSHIT', ['One moment, I am still preparing the work order.'], null, true);
      else say('HARSHIT', ['I am CAT’s executive assistant. Excavation work orders come through CAT, once RJD has referred a report.', 'Come back to me when CAT has given the word.'], null, true);
    } else if (n.id === 'captain') { face(captain); handBoat(); }
    else if (n.id === 'operator') {
      const o = pending();
      if (o) handOver(); else say('RAVI', ['I only dig from an ATS Mining work order. Get one from Harshit, on the top floor of the office in the city.', 'No order, no machine.'], null, true);
    }
    return true;
  };
  const face = (n) => { n.cur = null; };

  // ---------------------------------------------------------------- the wall screens
  const screens = ATS.screens.map(([x, y, z, w, hh, yaw, kind]) => {
    if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * hh / w); const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ map: tex })); m.position.set(x, y, z); m.rotation.y = yaw; root.add(m); return { c, tex, kind };
  }).filter(Boolean);
  function paint({ c, tex, kind }, t) {
    const g = c.getContext('2d'), W = c.width, H = c.height; g.fillStyle = '#0b1117'; g.fillRect(0, 0, W, H); g.font = 'bold 22px sans-serif';
    const title = (s, col = '#ff9a3c') => { g.fillStyle = col; g.fillText(s, 12, 28); };
    if (kind === 'prod') { title('PRODUCTION  t / shift'); for (let i = 0; i < 6; i++) { const w = 60 + 300 * (0.5 + 0.5 * Math.sin(t * 0.3 + i * 1.3)); g.fillStyle = ['#ff7a1a', '#e7c84b', '#5bcfba', '#48b9e8', '#8fd36b', '#b385ea'][i]; g.fillRect(12, 46 + i * 30, w, 20); g.fillStyle = '#9fb3c4'; g.font = '13px monospace'; g.fillText(`PIT ${i + 1}  ${Math.round(w * 4.1)} t`, 20 + w, 62 + i * 30); } }
    else if (kind === 'fleet') { title('FLEET STATUS'); const live = op ? `EXCAVATOR 01  ${op.mode === 'dig' ? 'DIGGING' : 'TRAVELLING'}  ${mmss(Math.max(0, op.plan.total - op.t))}` : ret ? 'EXCAVATOR 01  RETURNING TO YARD' : 'EXCAVATOR 01  AT YARD'; g.font = '14px monospace'; ['HAUL TRUCK 01  LOADED', 'HAUL TRUCK 02  EMPTY', 'HAUL TRUCK 03  QUEUING', 'WATER BOWSER  ACTIVE', live].forEach((s, i) => { g.fillStyle = i === 4 ? '#ff9a3c' : '#9fd3c7'; g.fillText(s, 12, 58 + i * 26); }); }
    else if (kind === 'safe') { title('SAFETY', '#8fd36b'); g.fillStyle = '#8fd36b'; g.font = 'bold 56px sans-serif'; g.fillText(String(212 + Math.floor(t / 600)), 14, 96); g.font = '14px monospace'; g.fillStyle = '#9fb3c4'; g.fillText('DAYS WITHOUT A LOST-TIME INJURY', 14, 124); }
    else if (kind === 'pit') { title('PIT SURVEY - BENCH 3'); for (let k = 0; k < 7; k++) { g.strokeStyle = `hsl(${30 + k * 4} 50% ${28 + k * 5}%)`; g.lineWidth = 3; g.beginPath(); g.ellipse(W * 0.5, H * 0.58, 60 + k * 30, 22 + k * 12, 0, 0, 7); g.stroke(); } }
    else if (kind === 'geo') { title('GEOLOGICAL SECTION'); for (let k = 0; k < 7; k++) { g.strokeStyle = ['#8a6a45', '#a98a5e', '#6b7d8a', '#5a6b4a', '#7a5a4a', '#4a5a6a', '#c7783a'][k]; g.lineWidth = 9; g.beginPath(); for (let x = 0; x <= W; x += 8) { const y = H * 0.25 + k * (H * 0.1) + 10 * Math.sin(x * 0.02 + k + t * 0.05); x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); } }
    else if (kind === 'minemap') {
      title('SURVEY BLOCKS ON FILE'); const X = (x) => 20 + ((x + TERRAIN_SIZE / 2) / TERRAIN_SIZE) * (H - 40) * 1.0, Z = (z) => 36 + ((z + TERRAIN_SIZE / 2) / TERRAIN_SIZE) * (H - 48), ox = (W - (H - 40)) / 2 - 20;
      g.strokeStyle = '#27414f'; g.strokeRect(ox + 20, 36, H - 40, H - 48);
      for (const r of S.reports) { const a = r.area, done = r.status === M.REPORT.DONE; g.strokeStyle = done ? '#4fd36b' : '#62d9ff'; g.strokeRect(ox + X(a.x0), Z(a.z0), X(a.x1) - X(a.x0), Z(a.z1) - Z(a.z0)); for (const d of r.deposits) { g.fillStyle = M.depositState(S, d, rem) === 'available' ? '#ff7a1a' : '#6b7580'; g.fillRect(ox + X(d.x) - 2, Z(d.z) - 2, 5, 5); } }
      g.font = '13px monospace'; g.fillStyle = '#9fb3c4'; g.fillText(`${S.reports.length} REPORTS  ·  ${Object.keys(S.extracted).length} DEPOSITS EXCAVATED`, 12, H - 8);
    }
    tex.needsUpdate = true;
  }

  // ---------------------------------------------------------------- publish + per frame
  function clientData() {
    const C = CL.ensure(S), o = A.clientKey ? CL.jobOf(S, A.clientKey) : null, offer = o?.status === CL.JOB.OFFER ? o : null;
    return { offer: offer ? jobView(offer) : null, jobs: CL.activeJobs(S).filter((j) => j.status !== CL.JOB.OFFER).map(jobView), history: C.history.slice(-5).reverse(), done: C.done, earned: C.earned, maxPct: CL.CLIENT_MAX_PCT, premium: CL.PREMIUM, line: offer ? `${offer.name}, ${offer.company}: I need ground surveyed for ${offer.mineral.toLowerCase()}. Take the work order, survey it through AORVIS, have the ore excavated, bring me the final report: my accountant pays ${CL.PREMIUM} times the going value of the ore.` : '' };
  }
  let lastPub = -1;
  function objective() {
    const o = M.openOrder(S), cx = ATS.cat.stand.x, cz = ATS.cat.stand.z;
    if (A.result || S.billing) return S.billing ? { text: 'THE INVOICES ARE ON THEIR WAY TO YOU.', x: null } : null;
    if (op) return { text: 'EXCAVATION IN PROGRESS: WATCH THE MACHINE, OR SKIP AHEAD.', x: exc.x, z: exc.z, label: 'EXCAVATION YARD' };
    if (bop) return { text: 'DREDGING IN PROGRESS: WATCH THE BOAT, OR SKIP AHEAD.', x: BOAT_DOCK.x, z: BOAT_DOCK.z, label: 'BOAT QUAY' };
    if ((o?.status === M.ORDER.COLLECTED || o?.status === M.ORDER.ACTIVE) && wetLeft(o).length && !landLeft(o).length) return { text: 'TAKE THE WORK ORDER TO THE DREDGE BOAT CAPTAIN AT THE BOAT QUAY, NEXT TO THE SPAWN: THE ORE IS UNDER WATER.', x: BOAT_DOCK.x, z: BOAT_DOCK.z, label: 'DREDGE BOAT CAPTAIN' };
    if (o?.status === M.ORDER.COLLECTED || o?.status === M.ORDER.ACTIVE) return { text: 'TAKE THE WORK ORDER TO THE EXCAVATOR OPERATOR AT THE CONSTRUCTION SITE.', x: exc?.operator.x ?? 0, z: exc?.operator.z ?? 0, label: 'EXCAVATOR OPERATOR' };
    if (o?.status === M.ORDER.ISSUED) return { text: 'COLLECT THE WORK ORDER FROM HARSHIT (TOP FLOOR, ATS MINING).', x: ATS.entry.x, z: ATS.entry.z, label: 'ATS MINING' };
    if (S.prep) return { text: 'HARSHIT IS PREPARING THE WORK ORDER.', x: null };
    if (S.referredId) return { text: 'RJD HAS REFERRED YOU: VISIT CAT ON THE TOP FLOOR OF ATS MINING (CITY 1, EAST OF AORVIS).', x: ATS.entry.x, z: ATS.entry.z, label: 'ATS MINING' };
    const cj = CL.activeJobs(S).filter((j) => j.status !== CL.JOB.OFFER).sort((a, b) => (b.status === CL.JOB.REPORTED) - (a.status === CL.JOB.REPORTED) || (b.status === CL.JOB.EXCAVATED) - (a.status === CL.JOB.EXCAVATED))[0];
    if (cj) { const bz = bizOf(cj.client), atBiz = cj.status === CL.JOB.EXCAVATED || cj.status === CL.JOB.REPORTED; return { text: `${cj.company.toUpperCase()}: ${CL.nextStep(cj).toUpperCase()}`, x: atBiz ? bz?.front.x ?? null : AV.entry.x, z: atBiz ? bz?.front.z ?? null : AV.entry.z, label: atBiz ? cj.company.toUpperCase() : 'AORVIS' }; }
    return A.extObjective?.() ?? null;   // (other offices, e.g. NHIDCL, add their own line)
  }
  function publish(force = false) {
    if (!force && A.clock - lastPub < 0.25) return; lastPub = A.clock;
    const ob = objective();
    store.set({
      ats: {
        panel: A.panel, cat: A.panel === 'cat' ? catData() : null, doc: A.doc, result: A.result, reports: A.panel === 'cat' || A.panel === 'archive' ? S.reports.map(detail) : null,
        op: !op && bop ? { woId: bop.woId, remaining: Math.max(0, (boat()?.eta ?? 0) * (1 - (boat()?.progress ?? 0))), total: bop.total, done: bop.done, count: bop.total, machines: 1, speedKmh: 0, mode: 'dredge', left: mmss(Math.max(0, (boat()?.eta ?? 0) * (1 - (boat()?.progress ?? 0)))) } : op ? { woId: op.woId, remaining: Math.max(0, op.plan.total - op.t), total: op.plan.total, done: (op.doneN ?? 0) + (op.subs ?? []).reduce((n, q) => n + (q.doneN ?? 0), 0), count: [op.plan, ...(op.subs ?? []).map((q) => q.plan)].reduce((n, p) => n + p.events.filter((e) => e.type === 'dig').length, 0), machines: 1 + (op.subs ?? []).length, speedKmh: Math.round((op.speed ?? 0) * 3.6), mode: op.mode ?? 'drive', left: mmss(Math.max(0, op.plan.total - op.t)) } : null,
        items: items(), bills: S.invoices.filter((i) => i.delivered && i.status === 'PENDING PAYMENT').map((i) => ({ id: i.id, company: i.kind === 'AORVIS' ? 'AORVIS' : 'ATS MINING', amount: i.amount, ref: i.woId ?? i.reportId ?? '' })), prompt: A.prompt, dialog: A.dialog ? { speaker: A.dialog.speaker, text: A.dialog.lines[A.dialog.i], more: A.dialog.i < A.dialog.lines.length - 1 } : null,
        objective: ob && { text: ob.text, label: ob.label, x: ob.x ?? null, z: ob.z ?? null, dist: ob.x != null ? Math.hypot(player.pos.x - ob.x, player.pos.z - ob.z) : null },
        mayors: A.mayors?.view?.() ?? null, field: aorvis.fieldInfo?.() ?? null, client: A.panel === 'client' ? clientData() : null, clientJobs: CL.activeJobs(S).filter((j) => j.status !== CL.JOB.OFFER).map(jobView),
        stock: S.stock, referred: S.referredId, wallet: S.wallet, accounts: A.panel === 'accounts' ? accountsData() : null, taxp: A.panel === 'tax' ? taxData() : null,
        tax: { due: M.taxDue(S), open: M.taxOpen(S).length, warning: S.tax.warning ? { left: Math.max(0, S.tax.warning.left) } : null }, jail: S.tax.jail ? { left: Math.max(0, S.tax.jail.left) } : null, overdue: { aorvis: !M.canSurvey(S), ats: !M.canExcavate(S) },
      },
    });
  }
  let screenT = 0, saveT = 0;
  A.update = (dt) => {
    A.clock += dt; const px = player.pos.x, pz = player.pos.z, near = ATS.inside(px, pz, -40) || TAX.inside(px, pz, -40) || (exc && Math.hypot(px - exc.x, pz - exc.z) < 90) || Math.hypot(px - BOAT_DOCK.x, pz - BOAT_DOCK.z) < 90;
    for (let k = timers.length - 1; k >= 0; k--) { timers[k].t -= dt; if (timers[k].t <= 0) timers.splice(k, 1)[0].f(); }
    if (A.dialog?.timeout) { A.dialog.idle -= dt; if (A.dialog.idle <= 0) { const d = A.dialog; A.dialog = null; d.onClose?.(); publish(true); } }
    captain.shown = !bop;                                                                   // aboard (in the cab) while the boat is out, back on the planks when it is moored
    const busyHarshit = bill && harshit.mode === 'away';
    if (!A.away) for (const n of Object.values(people)) { if (n === cop || (n === harshit && busyHarshit)) continue; if (n === operator ? !exc : !near && n.mode !== 'script') continue; stepPerson(n, dt); }
    if (bill && !A.away) stepBill(dt); if (visit && !A.away) stepVisit(dt);               // (the walkers wait where they are; the timers above keep running)
    if (S.tax.jail) { if (A.clock > 0.5 && !A.jailPlaced) { A.jailPlaced = true; setTaxGate(col, false); player.teleport?.(TAX.cell.x, TAX.cell.z, Math.PI / 2, TAX.Y + 1.5); } S.tax.jail.left -= dt; if (S.tax.jail.left <= 0) releaseNow(); }
    else {
      const tk = M.tickTax(S, dt); if (tk === 'jail') jailNow();
      if (M.shouldNotify(S)) notify(store, `YOUR INCOME TAX BILL IS ${fmt0(M.taxDue(S))}: PAY IT AT THE INCOME TAX DEPARTMENT BEFORE IT PASSES ${fmt0(M.TAX_POLICE)}`, 'warn');
      if (M.shouldWarn(S) && !A.away && !visit && !bill && !sgBusy && !op && !bop && !A.panel && !A.dialog) startPoliceVisit();
    }
    homeMachine(); stepOp(dt); healScars(dt); stepTaxGate(dt);
    if (S.prep && harshit.mode === 'seat' && !harshit.script && !h.hasDoc && !bill && !A.dialog && A.clock > 1) startPrep(S.prep.stage === 'typing');   // (a saved game: carry on where Harshit was)
    billingTick();
    screenT -= dt; if (screenT <= 0 && ATS.inside(px, pz, -25)) { screenT = 1.2; for (const s of screens) paint(s, A.clock); }
    const n = nearest(); if ((n?.text ?? null) !== (A.prompt?.text ?? null)) { A.prompt = n ? { key: 'I', id: n.id, text: n.text } : null; publish(true); }
    if ((saveT -= dt) <= 0) { saveT = op ? 4 : 10; save(); }
    publish();
  };
  A.updateOp_ = stepOp; A.taxData_ = taxData; A.accountsData_ = accountsData;
  if (typeof window !== 'undefined') window.addEventListener('pagehide', save);
  // a saved game with an unfinished preparation, or billing still due, simply carries on
  publish(true); return A;
}
