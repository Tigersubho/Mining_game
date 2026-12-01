import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { AV } from '../world/aorvisHall.js';
import { Puppet } from '../agents/puppet.js';
import { notify } from '../../ui/store.js';
import { createHandSensor, createRover, createDrone } from '../survey/models.js';
import { findSpot } from './spawnSpot.js';
import { getGeology } from '../survey/geology.js';
import { runContractSurvey, aiAnalyse, buildFinalReport } from './aorvis/survey.js';
import { paperModel } from './shms/props.js';
import { createField } from './aorvisField.js';
import {
  SENSORS, MODES, DESKS, NPC_NAMES, GREETING, PPE, PPE_NAME, STATUS, TERRITORY, MAX_PCT,
  normRect, validateArea, MAPS, mapOf, canMount, canRequest, isActive, newContract, drawEta, fmtEta, ppeComplete, nextPpe, makeUsb, objectiveFor, ITEM, itemId, makeItem, equipmentName, serialize, restore,
} from './aorvis/model.js';

const KEY = 'mining-haven-aorvis-v1';
const SPEED = 2.2, REACH = 1.9;
const IDLE = 5;     // seconds without a press before a conversation ends
const LINGER = 4;   // seconds the colleague then stays in the chair, in case the player calls him to the next desk
const Y = AV.Y;

/**
 * AORVIS: the survey company. One persistent contract drives everything:
 * RJD (area + sensor + mount) -> Chief Surveyor (SG reads it, quotes 2-3 min) -> almirah (helmet, vest, gumboots) -> SG fetches that exact
 * sensor from the steel box, Nikhil and Soel arrive and the team leaves -> after the quoted time SG finds you and hands over a USB drive
 * of that contract's raw data -> Data Processing (greeting only: the processing workflow comes later).
 */
export function createAorvis({ scene, store, player, world }) {
  const geo = getGeology(), col = world.physics?.col, propMat = world.propMat ?? new THREE.MeshStandardMaterial({ vertexColors: true });
  const root = new THREE.Group(); root.name = 'AORVIS'; scene.add(root);
  const A = { choice: null, ats: null, clock: 0, contract: null, seq: 0, panel: false, step: null, draft: null, pickSensor: null, pickMount: null, rjdLine: '', dialog: null, prompt: null, items: [], records: [], history: [], objective: null, mapMin: false, studyT: 0, goal: null };
  let fetch = null, delivery = null, csStage = 'none', engaged = null, conv = null;

  // ---------------------------------------------------------------- persistence
  const save = () => { if (inFlight > 0) return; try { if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, serialize({ contract: A.contract, seq: A.seq, clock: A.clock, items: A.items, records: A.records, history: A.history })); } catch { /* quota */ } };
  try { const d = typeof localStorage === 'undefined' ? null : restore(localStorage.getItem(KEY) ?? ''); if (d) { A.contract = d.contract ?? null; A.seq = d.seq ?? 0; A.clock = d.clock ?? 0; A.items = d.items ?? []; A.records = d.records ?? []; A.history = d.history ?? []; } } catch { /* none */ }
  const C = () => A.contract;
  for (const h of A.history) if (h.survey) { const map = geo.importProtected(h.survey.findings.filter((f) => f.featureSnap).map((f) => f.featureSnap)); for (const f of h.survey.findings) { if (f.featureSnap) f.featureId = map[f.featureSnap.id] ?? f.featureId; else geo.exclude(f.x, f.z, 'surface', 20); } }
  // contracts saved by an earlier version get the new fields; the saved findings put their bodies back into the protected registry
  { const c = A.contract; if (c) {
      c.flow ??= { rawSubmitted: false, processed: false, qaqc: false, aiLeaveSeen: false, adminDone: false, aiDone: false, sdeIntegrated: false, reportViewed: false, finalSubmitted: false }; c.docs ??= {}; c.sgBack ??= !!c.dataDelivered;
      if (c.flow.finalSubmitted && c.status !== STATUS.COMPLETED && c.status !== STATUS.CANCELLED) c.status = STATUS.COMPLETED;   // a save from before final submission closed the order
      A.items = A.items.filter((q) => q.contractId && q.id.startsWith(`${c.id}:`));
      if (c.dataDelivered && !c.flow.processed && !A.items.some((q) => q.id === itemId(c, ITEM.RAW_USB))) A.items.push(makeItem(c, ITEM.RAW_USB, { usb: c.usb }));
      if (c.survey) { const map = geo.importProtected(c.survey.findings.filter((f) => f.featureSnap).map((f) => f.featureSnap)); for (const f of c.survey.findings) { if (f.featureSnap) f.featureId = map[f.featureSnap.id] ?? f.featureId; else geo.exclude(f.x, f.z, 'surface', 20); } }
  } }

  // ---------------------------------------------------------------- small builders
  const std = (c, e = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, flatShading: true, emissive: e, emissiveIntensity: e ? 0.4 : 0 });
  const mesh = (g, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  const tag = (text) => { if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#0b141c'; g.globalAlpha = 0.85; g.fillRect(0, 8, 256, 48); g.globalAlpha = 1; g.fillStyle = '#62d9ff'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.fillText(text, 128, 45); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.scale.set(0.9, 0.225, 1); s.position.y = 2.15; return s; };
  const cup = () => { const g = new THREE.Group(); mesh(g, new THREE.CylinderGeometry(0.045, 0.035, 0.09, 8), std(0xf4f4f4)); mesh(g, new THREE.CylinderGeometry(0.04, 0.04, 0.01, 8), std(0x4a2c18), 0, 0.04); g.position.set(0, -0.6, 0.08); return g; };
  const cigarette = () => { const g = new THREE.Group(); mesh(g, new THREE.BoxGeometry(0.012, 0.012, 0.1), std(0xf4efe0), 0, 0, 0); mesh(g, new THREE.BoxGeometry(0.014, 0.014, 0.014), new THREE.MeshBasicMaterial({ color: 0xff5a1a }), 0, 0, 0.055); g.position.set(0, -0.6, 0.1); return g; };
  const usbModel = () => { const g = new THREE.Group(); mesh(g, new THREE.BoxGeometry(0.05, 0.02, 0.09), std(0x1b1b22)); mesh(g, new THREE.BoxGeometry(0.035, 0.012, 0.04), std(0xc9ced4), 0, 0, 0.065); mesh(g, new THREE.BoxGeometry(0.052, 0.012, 0.03), std(0x2f9fd6), 0, 0.012, -0.01); g.scale.setScalar(2.2); return g; };

  // ---------------------------------------------------------------- people
  const npcs = {};
  function makeNpc(key, costume, seed, { x, z, y = Y, h = 0, mode = 'wander', prop = null, visible = true } = {}) {
    const p = new Puppet(costume, propMat, seed); scene.add(p.root); const t = tag(NPC_NAMES[key]); if (t) p.root.add(t);
    if (prop === 'cup') p.armR.add(cup()); if (prop === 'cig') p.armR.add(cigarette());
    const n = { key, p, x, z, y, h, mode, path: [], t: 0, wait: 1 + seed, anim: 'idle', prop, tag: t, shown: visible, fade: visible ? 1 : 0, speed: SPEED, held: null, onArrive: null };
    p.place(x, y, z, h); p.root.visible = visible; npcs[key] = n; return n;
  }
  let field = null;   // (made once the people exist)
  const sg = makeNpc('sg', 'sg', 1, { x: AV.aisle, z: 170.8, h: 0.6, prop: 'cig' });
  const nitish = makeNpc('nitish', 'nitish', 2, { x: AV.aisle, z: 166.8, h: 2.6, prop: 'cup' });
  const rjd = makeNpc('rjd', 'rjd', 3, { x: AV.rjd.seat.x, z: AV.rjd.seat.z, y: AV.rjd.floor, h: Math.PI, mode: 'seat' });
  const nikhil = makeNpc('nikhil', 'nikhil', 4, { x: AV.street.x, z: AV.street.z, mode: 'hidden', visible: false });
  const soel = makeNpc('soel', 'soel', 5, { x: AV.street.x, z: AV.street.z, mode: 'hidden', visible: false });
  field = createField({ scene, propMat, world, npcs: { sg, nikhil, soel } }); A.field = field;
  const staff = AV.monitorSeats.map(([x, z], i) => makeNpc(`staff${i}`, 'staff', 6 + i, { x, z, y: Y, h: 0, mode: 'seat' }));
  const patrol = makeNpc('staff4', 'staff', 11, { x: AV.patrol.x0, z: AV.patrol.z, h: 0, mode: 'patrol' });
  for (const s of [...staff, patrol]) { if (s.tag) s.p.root.remove(s.tag); } // (the colleagues in the monitoring room are not named)
  const WANDER = [[56, 161.8], [56, 166.4], [56, 170.8], [56, 175], [61.2, 162], [61.2, 166.8], [61.2, 171.2], [61.2, 175.6]];
  const GAPS = [162, 166.8, 171.2, 175.4]; // the gaps between the rows of desks
  /** a route round the furniture: out to the central aisle by the nearest gap between desk rows, along it, then to the target */
  const lanePath = (x, z, tx, tz) => { const out = []; if (Math.abs(x - AV.aisle) > 1) { const gz = GAPS.reduce((b, g) => (Math.abs(g - z) < Math.abs(b - z) ? g : b)); out.push([x, gz], [AV.aisle, gz]); } out.push([AV.aisle, tz], [tx, tz]); return out; };
  const rngW = (n) => { n.t = (n.t * 9301 + 49297) % 233280; return n.t / 233280; };
  sg.t = 17; nitish.t = 91;

  const fadeTo = (n, on, dt) => { n.fade = Math.max(0, Math.min(1, n.fade + (on ? 1 : -1) * dt * 2)); n.p.root.visible = n.fade > 0.02; n.p.root.scale.setScalar(Math.max(0.01, n.fade)); };
  function walk(n, dt, tx, tz, speed = n.speed) {
    const dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz); if (d < 0.06) return 0;
    const st = Math.min(d, speed * dt); n.x += (dx / d) * st; n.z += (dz / d) * st;
    let e = Math.atan2(dx, dz) - n.h; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI; n.h += e * Math.min(1, dt * 8); return d - st;
  }
  const face = (n, x, z, dt) => { let e = Math.atan2(x - n.x, z - n.z) - n.h; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI; n.h += e * Math.min(1, dt * 6); };
  const goto = (n, path, then = null) => { n.path = path.map((q) => (Array.isArray(q) ? q : [q.x, q.z])); n.onArrive = then; n.mode = 'goto'; };
  function stepNpc(n, dt) {
    if (n.mode === 'hidden') { fadeTo(n, false, dt); return; }
    fadeTo(n, n.shown, dt);
    let anim = n.pose ?? 'idle';
    if (n.mode === 'goto') {
      if (n.path.length) { if (walk(n, dt, n.path[0][0], n.path[0][1]) < 0.25) n.path.shift(); anim = 'walk'; }
      else { n.mode = 'stand'; const f = n.onArrive; n.onArrive = null; f?.(); }
    } else if (n.mode === 'field') anim = n.anim ?? 'idle';
    else if (n.mode === 'wander') {
      if (n.path.length) { if (walk(n, dt, n.path[0][0], n.path[0][1], 1.2) < 0.2) n.path.shift(); anim = 'walk'; if (!n.path.length) n.wait = 3 + rngW(n) * 6; }
      else { anim = n.prop === 'cup' ? 'coffee' : n.prop === 'cig' ? 'smoke' : 'idle'; n.wait -= dt; if (n.wait <= 0) { const q = WANDER[Math.floor(rngW(n) * WANDER.length)]; n.path = lanePath(n.x, n.z, q[0], q[1]); } }
    } else if (n.mode === 'seat') anim = n.pose ?? (n.key === 'rjd' ? 'sit' : 'type');
    else if (n.mode === 'seated') anim = n.pose ?? 'sit';
    else if (n.mode === 'patrol') { if (!n.path.length) { n.wait -= dt; anim = 'idle'; if (n.wait <= 0) { n.path = [[n.x < (AV.patrol.x0 + AV.patrol.x1) / 2 ? AV.patrol.x1 : AV.patrol.x0, AV.patrol.z]]; n.wait = 4; } } else { if (walk(n, dt, n.path[0][0], n.path[0][1], 0.8) < 0.1) { n.path.shift(); n.h = 0; } anim = 'walk'; } }
    else if (n.mode === 'stand') anim = n.pose ?? 'idle';
    n.p.animate(dt, anim, anim === 'walk' ? 1.1 : 0, n.mode === 'seated' || (n.mode === 'seat' && n.key === 'rjd')); n.p.place(n.x, n.y, n.z, n.h);
  }
  const setPose = (n, pose) => { n.pose = pose; };

  // ---------------------------------------------------------------- dialogue and the objective
  const say = (speaker, lines, onClose, timeout = false) => { A.dialog = { speaker, lines, i: 0, onClose, timeout, idle: IDLE }; publish(true); };
  A.advance = () => { const d = A.dialog; if (!d) return false; if (conv) conv.idle = IDLE; if (d.i < d.lines.length - 1) { d.i++; d.idle = IDLE; publish(true); return true; } A.dialog = null; d.onClose?.(); publish(true); return true; };
  const deskPos = (id) => { const i = DESKS.findIndex((d) => d.id === id); return i < 0 ? null : AV.desks[i]; };
  function goalOf() {
    const fc = C(); if (fc?.teamDeparted && !fc.dataDelivered && !delivery && field.active) {      // the team is out: follow SG if the navigator is on
      const left = Math.max(0, fc.etaSec - (A.clock - fc.departAt)), at = A.nav ? field.sgAt() : null;
      if (!at) return null;                                                                           // (the HUD's own survey banner tells the rest)
      return { id: 'field', text: `FOLLOW SG AND THE FIELD TEAM (${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} LEFT)`, target: null, x: at?.x ?? null, z: at?.z ?? null, y: 0, label: at ? 'SG - FIELD TEAM' : null };
    }
    const o = objectiveFor(C(), delivery ? 0 : C()?.teamDeparted && !C().dataDelivered ? C().departAt + C().etaSec - A.clock : null); if (!o) return null;
    const pos = o.target === 'almirah' ? AV.almirah.stand : o.target === 'box' ? AV.box.stand : o.target === 'rjd' ? AV.rjd.stand : o.target ? deskPos(o.target)?.stand : null;
    const inBuilding = AV.inside(player.pos.x, player.pos.z);
    // far away: point at the building's front door first; inside: at the desk / cupboard itself
    const t = pos ? (inBuilding ? pos : AV.front) : null;
    return { ...o, x: t?.x ?? null, z: t?.z ?? null, y: Y, label: pos && !inBuilding ? 'AORVIS' : o.target === 'almirah' ? 'ALMIRAH' : o.target === 'rjd' ? 'DIRECTOR RJD (FIRST FLOOR)' : o.target ? DESKS.find((d) => d.id === o.target)?.label : null };
  }

  // ---------------------------------------------------------------- RJD: the contract desk (panel in the UI)
  const rjdLine = (s) => { A.rjdLine = s; };
  A.openRjd = () => {
    A.panel = true; A.mapMin = false; A.draft = null; A.pickSensor = null; A.pickMount = null; face(rjd, player.pos.x, player.pos.z, 1);
    const pend = A.ats?.pendingChoice?.();
    if (pend) { A.choice = { reportId: pend.id }; A.step = 'choice'; rjdLine(`Your report ${pend.id} is on my desk. What shall I do with it?`); publish(true); return; }
    if (canRequest(C()) && A.ats && !A.ats.canSurvey()) { A.step = 'unpaid'; rjdLine('Accounts tells me an AORVIS invoice of yours is still unpaid. I cannot take another survey order until it is settled: pay at the Accountant desk in the office room, then come back. If you want minerals excavated from an archived report, I can send you to CAT.'); publish(true); return; }
    if (!canRequest(C())) { A.step = 'active'; rjdLine(`You already have an active assignment (${C().id}). I can only hand out one contract at a time: finish it, or cancel it and we start over.`); }
    else if (A.ats?.clientWaiting?.().length) { A.step = 'pickjob'; A.pendingJob = null; rjdLine(`You have ${A.ats.clientWaiting().length === 1 ? 'a work order' : 'work orders'} from the businessmen. Which survey shall we run: a businessman's, or a direct job of your own?`); }
    else { A.step = 'map'; rjdLine(`${C()?.status === STATUS.COMPLETED ? `Order ${C().id} is closed: well done. Ready for the next one? ` : ''}Good to see you. Mark the ground you want surveyed on the map: drag a rectangle. One contract can cover at most ${MAX_PCT}% of the territory.`); }
    publish(true);
  };
  /** RJD: survey a businessman's work order (his area is pre-drawn) or a direct job */
  A.drawMap = 1;                                                                    // which map the area is drawn on (RJD gives two: 1 Mining Haven, 2 The Highlands)
  const m2 = (c) => mapOf(c?.area) === 2, M2_ETA = 150;                                // (a Highlands survey: the team flies out in the AORVIS helicopter, not shown in Map 1)
  A.setMap = (n) => { if (A.mapMin || A.pendingJob) return; A.drawMap = n === 2 ? 2 : 1; A.draft = null; rjdLine(A.drawMap === 2 ? 'The Highlands: jungle hills, the airbase and the coast. Drag a rectangle on it.' : 'Mining Haven: drag a rectangle on the island.'); publish(true); };
  A.pickJob = (id) => {
    if (id == null) { A.pendingJob = null; A.drawMap = 1; A.step = 'map'; A.draft = null; rjdLine(`Good to see you. Mark the ground you want surveyed on the map: drag a rectangle. One contract can cover at most ${MAX_PCT}% of the territory.`); publish(true); return; }
    const j = A.ats?.clientWaiting?.().find((q) => q.id === id); if (!j) return;
    A.pendingJob = j.id; A.drawMap = 1; A.step = 'map'; A.draft = validateArea(normRect({ x: j.area.x0, z: j.area.z0 }, { x: j.area.x1, z: j.area.z1 }));
    rjdLine(`${j.name} (${j.company}) wants ${j.mineral.toLowerCase()} surveyed: I have drawn his area for you (${A.draft.pct.toFixed(1)}% of the island). Confirm it, or redraw.`); publish(true);
  };
  A.closePanel = () => { A.panel = false; publish(true); };
  /** an archived report with minerals left: RJD refers the player to CAT (allowed even while the survey account is unpaid) */
  A.referArchived = () => { if (!A.ats) return; const r = A.ats.referAny(); A.panel = false; A.step = null; publish(true); if (r.ok) notify(store, 'VISIT CAT AT ATS MINING: TOP FLOOR, EAST OF AORVIS', 'info'); say('RJD', r.lines, null, true); };
  /** RJD's three options for a submitted report: 'archive' | 'new' | 'excavate' (the archive and the referral live in ATS Mining) */
  A.chooseOption = (kind) => {
    const id = A.choice?.reportId; if (!id || !A.ats) return;
    const r = A.ats.choose(kind, id); if (!r.ok && kind !== 'excavate') return notify(store, r.lines[0] ?? 'Not possible', 'warn');
    A.choice = null;
    if (kind === 'new' && A.ats && !A.ats.canSurvey()) { A.step = 'unpaid'; rjdLine('The report is archived. But an AORVIS invoice of yours is unpaid, so there will be no new survey until it is settled at the Accountant desk.'); publish(true); return; }
    if (kind === 'new') { A.draft = null; A.step = 'map'; A.mapMin = false; rjdLine(`${r.lines.join(' ')} One contract can cover at most ${MAX_PCT}% of the territory.`); notify(store, 'REPORT ARCHIVED', 'ok'); publish(true); return; }
    A.panel = false; A.step = null; publish(true);
    if (kind === 'archive') notify(store, 'REPORT ARCHIVED: ON FILE AT ATS MINING', 'ok'); else notify(store, 'VISIT CAT AT ATS MINING: TOP FLOOR, EAST OF AORVIS', 'info');
    say('RJD', r.lines, null, true);
  };
  /** the player dragged a rectangle (world coordinates): it IS the survey area, measured in square metres */
  A.drawArea = (a, b) => {
    const d = validateArea(normRect(a, b, A.drawMap)); A.draft = d;
    if (!d.ok) notify(store, d.reason, 'warn'); else rjdLine(`${d.pct.toFixed(1)}% of ${MAPS[mapOf(d)].what} (${(d.m2 / 1e6).toFixed(3)} km2). That is within the limit: confirm it, or redraw.`);
    publish(true); return d;
  };
  A.confirmArea = () => {
    if (!A.draft?.ok) return notify(store, A.draft?.reason ?? 'Draw a survey area first', 'warn');
    A.mapMin = true; A.step = 'study'; A.studyT = 2.2; rjdLine('Let me look at that region...'); publish(true);
  };
  A.chooseEquipment = (sensor, mount) => {
    if (!canMount(sensor, mount)) return notify(store, `${SENSORS[sensor]?.short ?? 'That sensor'} cannot be fitted that way`, 'warn');
    A.pickSensor = sensor; A.pickMount = mount; A.step = 'contract';
    rjdLine(`${SENSORS[sensor].name}, ${MODES[mount].label.toLowerCase()}. Here is your contract: read it and accept.`); publish(true);
  };
  A.backToEquipment = () => { A.step = 'equip'; A.pickSensor = A.pickMount = null; rjdLine('Which instrument, and how do you want it carried?'); publish(true); };
  A.accept = () => {
    if (!A.draft?.ok || !A.pickSensor || !canRequest(C())) return;
    if (A.ats && !A.ats.canSurvey()) return notify(store, 'Pay the AORVIS invoice at the Accountant desk before a new survey', 'warn');
    const old = A.contract; if (old && !isActive(old) && old.status === STATUS.COMPLETED) A.history = [...A.history, old].slice(-12);   // the finished contract goes to the company records
    A.seq++; A.contract = newContract(A.seq, A.draft, A.pickSensor, A.pickMount); if (mapOf(A.draft) === 2) A.portals?.preload?.(); A.contract.clientJob = A.pendingJob ?? null; A.pendingJob = null; csStage = 'none'; deskStage.fill('none'); fetch = null; delivery = null; work = null; conv = null; engaged = null; timers.length = 0; inFlight = 0; A.items = []; resetTie();
    for (const n of [sg, nitish]) { n.mode = 'wander'; n.shown = true; n.wait = 1; n.path = []; setPose(n, null); }
    notify(store, `CONTRACT ${A.contract.id} ASSIGNED`, 'ok'); notify(store, 'PROCEED TO THE AORVIS OFFICE ROOM AND REPORT TO THE CHIEF SURVEYOR.', 'info');
    A.panel = false; A.step = null; save(); publish(true);
  };
  A.cancelContract = () => {
    const c = C(); if (!c || !isActive(c) || c.flow.finalSubmitted) return; c.status = STATUS.CANCELLED; A.items = []; fetch = null; delivery = null; A.dialog = null; inFlight = 0; work = null; timers.length = 0; engaged = null;
    for (const n of [nikhil, soel]) { n.mode = 'hidden'; n.shown = false; } clearHeld(); sg.mode = 'wander'; sg.shown = true; sg.fade = 1;
    notify(store, `Contract ${c.id} cancelled`, 'info'); A.step = 'map'; A.draft = null; rjdLine('Cancelled. When you are ready, mark a new survey area.'); save(); publish(true);
  };

  // ---------------------------------------------------------------- the desks: every department, in order
  const timers = []; const after = (secs, f) => timers.push({ t: secs, f });
  let inFlight = 0, work = null; const deskStage = DESKS.map(() => 'none');
  const sgAway = () => !!C()?.teamDeparted && !C().sgBack;                   // SG is out with the field team: his desks are dead
  const itemOf = (kind) => A.items.find((q) => q.id === itemId(C(), kind));
  const docModel = (stamped = false, color = '#62d9ff') => { const g = paperModel('LOW', color); g.scale.setScalar(1.15); if (stamped) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.012, 16), new THREE.MeshBasicMaterial({ color: 0xd0302a })); st.rotation.x = Math.PI / 2; st.position.set(0.04, -0.08, 0.014); g.add(st); } return g; };
  const usbOf = (color) => { const u = usbModel(); if (color) u.children[2].material = std(color); return u; };
  const sidePoint = () => { const side = Math.sign(57.1 - player.pos.x) || 1; return [Math.max(52.6, Math.min(61.4, player.pos.x + side * 1.3)), Math.max(160.8, Math.min(177, player.pos.z))]; };
  const here = (n, cb) => { face(n, player.pos.x, player.pos.z, 1); cb(); };            // (the colleague stays in his chair: the hand-over happens across the desk)
  const release = (n) => { engaged = null; setPose(n, null); n.mode = 'wander'; n.wait = 2; n.path = []; };
  /** after a conversation he stays in the chair for LINGER seconds (the player may call him to the next desk), then leaves it */
  function standUp(n) {
    if (n.mode !== 'seated') { if (engaged === n) engaged = null; return; }
    if (engaged === n) engaged = null; n.lingerT = LINGER;
  }
  function leaveChair(n) {
    n.lingerT = 0; if (n.mode !== 'seated') return;
    n.mode = 'goto'; n.pose = null; goto(n, [[AV.aisle, n.z]], () => { if (engaged === n) engaged = null; n.mode = 'wander'; n.wait = 2; n.path = []; });
  }
  /** the SAME entity walks to the chair of that desk (never teleports), turns and sits */
  function sitAt(n, i, cb) {
    engaged = n; n.shown = true; n.y = Y; n.seatIdx = i; n.lingerT = 0; if (n.mode === 'seated') n.mode = 'stand';       // out of the last chair, on to this one
    if (n.mode === 'stand') n.path = [];
    if (!AV.inside(n.x, n.z)) { n.x = AV.officeIn.x; n.z = AV.officeIn.z; n.fade = 0.3; }
    const d = AV.desks[i];
    goto(n, [[AV.aisle, n.z], ...lanePath(AV.aisle, n.z, d.seat.x, d.seat.z)], () => { n.h = Math.PI; n.mode = 'seated'; setPose(n, null); cb(); });
  }
  const endConv = () => { const k = conv; conv = null; if (k) { deskStage[k.i] = 'none'; standUp(k.n); } };
  const holdNow = (model) => { if (!player.char?.held) player.char?.setHeld?.(model); return model; };
  const dropHeld = (model) => { if (player.char?.held === model) player.char.setHeld(null); };
  /** the player hands something to an NPC: it appears in the player's hand, then in his */
  function playerGive(n, model, cb) { const m = holdNow(model); setPose(n, 'hand'); after(0.9, () => { dropHeld(m); model.position.set(0.02, -0.55, 0.12); model.rotation.set(0.25, 0, 0); n.p.armR.add(model); n.heldDoc = model; setPose(n, null); after(0.4, cb); }); }
  /** an NPC hands something to the player: out of his hand into theirs, then into the inventory */
  function npcGive(n, item, model, cb) { n.heldDoc?.removeFromParent(); n.heldDoc = null; model.position.set(0.02, -0.55, 0.14); model.rotation.set(0.2, 0, 0); n.p.armR.add(model); setPose(n, 'hand'); after(1.1, () => { model.removeFromParent(); const m = holdNow(model.clone()); A.items = [...A.items.filter((q) => q.id !== item.id), item]; setPose(n, null); publish(true); after(1.3, () => { dropHeld(m); cb(); }); }); }
  /** the workstation computer: the NPC sits at it and types; the desk screen shows the status */
  function workAt(n, i, secs, lines, done) { setPose(n, 'type'); work = { i, t: 0, secs, lines, done, n }; }
  // desk status screens (the computer on every desk)
  const deskScr = AV.desks.map((d, i) => { if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = 256; c.height = 136; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.44), new THREE.MeshBasicMaterial({ map: tex })); m.position.set(d.x, Y + 1.15, d.z + 0.205); m.rotation.y = Math.PI; root.add(m); return { c, tex, i }; });
  const paintDesk = (i, lines, progress = null, ok = false) => { const s2 = deskScr[i]; if (!s2) return; const g = s2.c.getContext('2d'); g.fillStyle = ok ? '#0c3a22' : '#07202e'; g.fillRect(0, 0, 256, 136); g.fillStyle = ok ? '#4fd36b' : '#62d9ff'; g.font = 'bold 15px monospace'; lines.slice(0, 4).forEach((t, k) => g.fillText(String(t).slice(0, 26), 8, 22 + k * 20)); if (progress != null) { g.fillStyle = '#16384a'; g.fillRect(8, 108, 240, 12); g.fillStyle = '#62d9ff'; g.fillRect(8, 108, 240 * progress, 12); } s2.tex.needsUpdate = true; };
  const idleDesks = () => AV.desks.forEach((_, i) => { if (!work || work.i !== i) paintDesk(i, ['AORVIS', DESKS[i].label, C()?.id ?? '']); });
  // the admin tie
  const tieMesh = () => { const t = new THREE.Group(); mesh(t, new THREE.BoxGeometry(0.06, 0.3, 0.012), std(0x9c2f2f)); mesh(t, new THREE.BoxGeometry(0.075, 0.07, 0.016), std(0x7a2020), 0, 0.14); return t; };
  const tie = tieMesh(); tie.position.set(AV.desks[3].x + 0.6, Y + 0.8, AV.desks[3].z - 0.18); tie.rotation.set(-Math.PI / 2, 0, 0.4); root.add(tie);
  const wearTie = () => { tie.visible = false; if (sg.tieOn) return; const t = tieMesh(); t.position.set(0, 0.3, 0.145); sg.p.torso.add(t); sg.tieMesh = t; sg.tieOn = true; };
  const resetTie = () => { sg.tieMesh?.removeFromParent(); sg.tieMesh = null; sg.tieOn = false; tie.visible = true; };

  const sayLines = (n, lines, then) => say(NPC_NAMES[n.key], lines, then, true);
  function deskPrompt(i, st = deskStage[i]) {
    const d = DESKS[i], c = C(), f = c?.flow;
    if (d.npc === 'sg' && sgAway()) return null;
    if (!c || !isActive(c)) return `SPEAK TO ${d.label}`;
    switch (d.id) {
      case 'chief': return st === 'greeted' && c.status === STATUS.ACCEPTED && !c.submitted ? 'HAND OVER THE SURVEY CONTRACT' : `SPEAK TO ${d.label}`;
      case 'dataproc': return st === 'greeted' && !f.processed && c.dataDelivered && itemOf(ITEM.RAW_USB) ? 'SUBMIT THE RAW DATA USB' : `SPEAK TO ${d.label}`;
      case 'qaqc': return st === 'greeted' && f.processed && !f.qaqc && itemOf(ITEM.PROCESSING) ? 'HAND OVER THE PROCESSING REPORT' : `SPEAK TO ${d.label}`;
      case 'ai': if (!f.qaqc) return null; if (!f.aiLeaveSeen) return 'CHECK THE INTERPRETATION ASSISTANT WORKSTATION'; if (!f.adminDone) return 'THE INTERPRETATION ASSISTANT IS ON LEAVE: CONTACT ADMIN'; return st === 'greeted' && !f.aiDone && itemOf(ITEM.PROCESSING)?.qa ? 'HAND OVER THE QA/QC-APPROVED REPORT' : `SPEAK TO ${d.label}`;
      case 'admin': return f.aiLeaveSeen && !f.adminDone ? 'REPORT TO ADMIN' : `SPEAK TO ${d.label}`;
      case 'sde': if (f.sdeIntegrated && !f.reportViewed) return 'OPEN THE GEOPHYSICAL FINDINGS REPORT'; return st === 'greeted' && f.aiDone && !f.sdeIntegrated && itemOf(ITEM.AI_USB) ? 'SUBMIT THE AI ANALYSIS USB' : `SPEAK TO ${d.label}`;
      default: return `SPEAK TO ${d.label}`;
    }
  }
  A.deskPrompt = deskPrompt;
  /** the colleague walks to the chair, sits, THEN greets; if a hand-in is possible the player has 3 s to press I again, otherwise he stands up */
  function greet(i, n, then) {
    conv = { n, i, idle: IDLE, window: false }; engaged = n;
    sitAt(n, i, () => sayLines(n, [GREETING[n.key]], () => {
      deskStage[i] = 'greeted';
      if (then) { then(); return; }
      if (!deskPrompt(i)?.startsWith('SPEAK TO') && deskPrompt(i)) { if (conv) { conv.window = true; conv.idle = IDLE; } } else endConv();
    }));
  }
  function secondStep(i, n) {
    const d = DESKS[i], c = C(); if (conv) { conv.window = false; conv.paused = true; }
    switch (d.id) {
      case 'chief': return submitContract(n);
      case 'dataproc': return dpSubmit(n);
      case 'qaqc': return qaSubmit(n);
      case 'ai': return aiSubmit(n);
      case 'sde': return sdeSubmit(n);
      default: return endConv();
    }
  }
  function deskUse(i) {
    const d = DESKS[i], n = d.npc === 'sg' ? sg : nitish, c = C(), f = c?.flow;
    if (conv && conv.i === i && conv.window && !A.dialog) return secondStep(i, n);          // the second I within the 3 s window
    if (engaged || !deskPrompt(i)) return;
    if (d.id === 'ai' && c && isActive(c) && f.qaqc && !f.aiLeaveSeen) { f.aiLeaveSeen = true; say('INTERPRETATION ASSISTANT WORKSTATION', ['The Interpretation assistant is currently on leave. Please contact Admin.'], () => { notify(store, 'REPORT TO ADMIN DEPARTMENT', 'info'); save(); publish(true); }); return; }
    if (d.id === 'ai' && c && isActive(c) && f.aiLeaveSeen && !f.adminDone) return notify(store, 'The Interpretation assistant is currently on leave. Please contact Admin.', 'info');
    if (d.id === 'sde' && c && isActive(c) && f.sdeIntegrated && !f.reportViewed) return A.openReport();
    if (d.id === 'admin' && c && isActive(c) && f.aiLeaveSeen && !f.adminDone) return greet(i, n, () => adminTie(n));
    if (d.id === 'acct' && A.ats) return greet(i, n, () => { A.ats.openAccounts('AORVIS'); endConv(); });
    return greet(i, n);
  }
  const finish = (n) => { inFlight = Math.max(0, inFlight - 1); const k = conv; conv = null; if (k) deskStage[k.i] = 'none'; standUp(n); save(); publish(true); };

  function submitContract(n) {
    const c = C(); inFlight++; csStage = 'reading'; face(n, player.pos.x, player.pos.z, 1);
    const paper = paperModel('LOW', '#62d9ff'); paper.scale.setScalar(1.1); paper.position.set(0.02, -0.55, 0.1); paper.rotation.set(0.25, 0, 0); n.p.armR.add(paper); n.paper = paper;
    setPose(n, 'read'); notify(store, `Handing the contract ${c.id} to SG`, 'info');
    n.readT = 3.2; n.onRead = () => {
      n.paper?.removeFromParent(); n.paper = null; setPose(n, null);
      c.etaSec = m2(c) ? M2_ETA : field.eta(c); c.submitted = true; c.status = STATUS.SUBMITTED; csStage = 'done';
      say('SG', [`I have read it: ${(c.area.m2 / 1e6).toFixed(3)} km2 with the ${SENSORS[c.sensor].name}, ${MODES[c.mount].label.toLowerCase()}.`, `Estimated completion time: ${fmtEta(c.etaSec)}.`, 'I will gear up and take the team out. Wait for me here.'], () => { notify(store, `Estimated survey time: ${fmtEta(c.etaSec)}`, 'info'); finish(n); });
      save(); publish(true);
    };
  }
  /** DATA PROCESSING: SG takes the raw USB, plugs it into the computer, works 4 s, prints the processing report */
  function dpSubmit(n) {
    const c = C(); inFlight++; A.items = A.items.filter((q) => q.id !== itemId(c, ITEM.RAW_USB)); publish(true);
    playerGive(n, usbOf(), () => workAt(n, 1, 4, ['DATA PROCESSING', c.id, `${SENSORS[c.sensor].short} RAW DATA`, `${c.survey?.samples ?? 0} READINGS`], () => {
      n.heldDoc?.removeFromParent(); n.heldDoc = null;
      const sv = c.survey; c.flow.rawSubmitted = true; c.flow.processed = true; c.status = STATUS.PROCESSED;
      const item = makeItem(c, ITEM.PROCESSING, { stamped: false, qa: false, summary: { samples: sv?.samples, coverage: sv?.coverage, channels: sv?.channels?.length, findings: sv?.findings?.length } });
      here(n, () => npcGive(n, item, docModel(false), () => { notify(store, 'SURVEY DATA PROCESSING COMPLETED', 'ok'); finish(n); }));
    }));
  }
  /** DATA QA/QC: SG reads the report, approves it and stamps it */
  function qaSubmit(n) {
    const c = C(); inFlight++; const old = itemOf(ITEM.PROCESSING); A.items = A.items.filter((q) => q.id !== old.id); publish(true);
    playerGive(n, docModel(false), () => {
      setPose(n, 'read'); n.readT = 3.6;
      n.onRead = () => sayLines(n, ['The data looks good. The processing quality is satisfactory. You can proceed with the next stage.'], () => {
        c.flow.qaqc = true; c.status = STATUS.QAQC; n.heldDoc?.removeFromParent(); n.heldDoc = null;
        npcGive(n, { ...old, qa: true, stamped: true, label: `PROCESSING REPORT ${c.id} - QA/QC APPROVED` }, docModel(true, '#4fd36b'), () => { notify(store, 'DATA QA/QC APPROVED', 'ok'); finish(n); });
      });
    });
  }
  /** ADMIN: SG picks up the tie, puts it on, and sends for the Interpretation assistant */
  function adminTie(n) {
    const c = C(); inFlight++; if (conv) { conv.window = false; conv.paused = true; }
    setPose(n, 'hand');
    after(1.2, () => { wearTie(); setPose(n, 'wave'); after(1.4, () => { setPose(n, null); face(n, player.pos.x, player.pos.z, 1);
      sayLines(n, ['I have asked the Interpretation assistant to come right now and deducted his salary.'], () => { c.flow.adminDone = true; notify(store, 'RETURN TO INTERPRETATION ASSISTANT DEPARTMENT', 'info'); finish(n); }); }); });
  }
  /** INTERPRETATION ASSISTANT: SG analyses the persistent survey findings on the laptop (5-6 s) and hands over the AI data USB */
  function aiSubmit(n) {
    const c = C(); inFlight++; const old = itemOf(ITEM.PROCESSING); A.items = A.items.filter((q) => q.id !== old.id); publish(true);
    playerGive(n, docModel(true, '#4fd36b'), () => {
      n.heldDoc?.removeFromParent(); n.heldDoc = null;
      workAt(n, 4, 5 + Math.random(), ['AI ANALYSIS', c.id, `${c.survey?.findings?.length ?? 0} FINDINGS`, 'GRADING TARGETS'], () => {
        if (!c.survey) c.survey = runContractSurvey(c, geo, A.clock);
        c.ai = aiAnalyse(c.survey, A.clock); c.flow.aiDone = true; c.status = STATUS.AI_DONE;
        const item = makeItem(c, ITEM.AI_USB, { digest: c.ai.digest, findings: c.ai.total, potentialTargets: c.ai.potentialTargets });
        here(n, () => npcGive(n, item, usbOf(0x3fcf6a), () => { notify(store, 'AI ANALYSIS COMPLETED - DATA READY', 'ok'); finish(n); }));
      });
    });
  }
  /** SDE: Nitish plugs the AI USB in and installs the module (3 s) */
  function sdeSubmit(n) {
    const c = C(); inFlight++; A.items = A.items.filter((q) => q.id !== itemId(c, ITEM.AI_USB)); publish(true);
    playerGive(n, usbOf(0x3fcf6a), () => workAt(n, 5, 3, ['ASSISTANT MODULE INSTALL', c.id, `${c.ai?.total ?? 0} FINDINGS`, 'INTEGRATING'], () => {
      n.heldDoc?.removeFromParent(); n.heldDoc = null; c.flow.sdeIntegrated = true; c.status = STATUS.INTEGRATED;
      here(n, () => sayLines(n, ['I have added the Interpretation assistant module in our app. You can download the findings there.'], () => { notify(store, 'AI MODULE SUCCESSFULLY INTEGRATED', 'ok'); finish(n); }));
    }));
  }

  // ---------------------------------------------------------------- the final report (full screen) and the submission to RJD
  A.reportOpen = false; A.viewing = null;
  A.reportData = () => buildFinalReport(A.viewing ?? C());
  /** an archived report (any finished contract still on the company's files) in the findings report screen */
  A.hasContract = (id) => !!(id === C()?.id ? C()?.ai : A.history.find((q) => q.id === id)?.ai);
  A.viewArchived = (id) => { const c = id === C()?.id ? C() : A.history.find((q) => q.id === id); if (!c?.survey || !c.ai) return false; A.viewing = c; A.reportOpen = true; publish(true); return true; };
  A.openReport = () => { const c = C(); if (!c?.flow.sdeIntegrated || !buildFinalReport(c)) return; A.reportOpen = true; publish(true); };
  A.closeReport = () => {
    const c = C(); if (!A.reportOpen) return; A.reportOpen = false;
    if (A.viewing) { A.viewing = null; publish(true); return; }
    if (c && !c.flow.reportViewed) {
      const rp = buildFinalReport(c); c.flow.reportViewed = true; c.status = STATUS.FINAL_READY;
      A.items = [...A.items, makeItem(c, ITEM.FINAL, { findings: rp.anomalies, potentialTargets: rp.potentialTargets })];
      notify(store, 'FINAL GEOPHYSICAL FINDINGS REPORT GENERATED', 'ok'); save();
    }
    publish(true);
  };
  function submitFinal() {
    if (A.finalBusy) return; A.finalBusy = true; const c = C(); face(rjd, player.pos.x, player.pos.z, 1); const doc = docModel(true, '#4fd36b'), m = holdNow(doc); setPose(rjd, 'hand');
    after(1, () => {
      dropHeld(m); A.items = A.items.filter((q) => q.id !== itemId(c, ITEM.FINAL)); setPose(rjd, 'read'); rjd.heldDoc = doc; rjd.p.armR.add(doc); doc.position.set(0.02, -0.55, 0.1);
      after(2.2, () => {
        setPose(rjd, null); rjd.heldDoc?.removeFromParent(); rjd.heldDoc = null;
        say('RJD', ['Excellent. The survey findings and AI analysis are now ready for review. Good work completing the assignment.'], () => {
          c.flow.finalSubmitted = true; c.status = STATUS.COMPLETED; c.finalReport = buildFinalReport(c);   // the survey order is finished
          A.records = [...A.records.filter((q) => q.contractId !== c.id), { contractId: c.id, submittedAt: A.clock, findings: c.finalReport.anomalies, potentialTargets: c.finalReport.potentialTargets, sensor: c.sensor, mount: c.mount }];
          notify(store, 'FINAL FINDINGS SUBMITTED TO DIRECTOR - SURVEY ORDER COMPLETE', 'ok'); A.finalBusy = false; save();
          const rep = A.ats?.register(c); if (rep) A.ats?.clientReport?.(rep, c.clientJob);
          if (rep) { A.choice = { reportId: rep.id }; A.panel = true; A.mapMin = false; A.step = 'choice'; rjdLine('What shall I do with the report? Archive it, start a new project, or have the minerals excavated.'); }
          else notify(store, 'Speak to RJD again for a new survey order', 'info');
          publish(true);
        });
      });
    });
  }

  // ---------------------------------------------------------------- the almirah: three items, worn on the player
  const alm = new THREE.Group(); alm.position.set(AV.almirah.x + 0.3, Y, AV.almirah.z); root.add(alm);
  const doors = [-1, 1].map((s) => { const piv = new THREE.Group(); piv.position.set(0.14, 1.1, s * 0.96); alm.add(piv); mesh(piv, new THREE.BoxGeometry(0.05, 2.15, 0.94), std(0x6f7c85), 0, 0, -s * 0.47); mesh(piv, new THREE.BoxGeometry(0.06, 0.2, 0.04), std(0xd0d4d8), 0.01, 0, -s * 0.9); return { piv, s }; });
  mesh(alm, new THREE.BoxGeometry(0.04, 2.1, 1.84), std(0x161c21), 0.13, 1.1, 0);
  const item = { helmet: new THREE.Group(), vest: new THREE.Group(), boots: new THREE.Group() };
  mesh(item.helmet, new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), std(0xfafafa)); mesh(item.helmet, new THREE.BoxGeometry(0.4, 0.02, 0.38), std(0xfafafa), 0, 0.01, 0.02); item.helmet.position.set(0.3, 1.78, -0.45);
  mesh(item.vest, new THREE.BoxGeometry(0.1, 0.62, 0.5), std(0xc6f03a, 0x6a8a10)); mesh(item.vest, new THREE.BoxGeometry(0.11, 0.05, 0.51), std(0xe8eef2), 0, -0.05); item.vest.position.set(0.3, 1.1, 0.25);
  for (const z of [-0.2, 0.2]) { mesh(item.boots, new THREE.BoxGeometry(0.34, 0.1, 0.16), std(0x2f7a3a), 0, 0, z); mesh(item.boots, new THREE.BoxGeometry(0.18, 0.32, 0.14), std(0x2f7a3a), -0.1, 0.17, z); } item.boots.position.set(0.3, 0.1, 0);
  for (const k of PPE) alm.add(item[k]);
  for (const y of [0.04, 1.72]) mesh(alm, new THREE.BoxGeometry(0.4, 0.03, 1.7), std(0x8a7a60), 0.28, y, 0);
  let almOpen = 0; const almTarget = () => (fetch?.phase === 'dress' ? 1 : 0);

  // ---------------------------------------------------------------- the steel box, the field team, the departure
  const boxG = new THREE.Group(); boxG.position.set(AV.box.x + 0.05, Y + 0.9, AV.box.z + 0.55); root.add(boxG);
  const lid = new THREE.Group(); boxG.add(lid); mesh(lid, new THREE.BoxGeometry(1.5, 0.08, 1.1), std(0x6a7782), 0, 0.04, -0.55); mesh(lid, new THREE.BoxGeometry(0.3, 0.06, 0.05), std(0xc9ced4), 0, 0.1, -1.08);
  const kitG = new THREE.Group(); kitG.position.set(0, 0.05, -0.55); kitG.visible = false; boxG.add(kitG);
  let lidOpen = 0, lidTarget = 0;
  const buildKit = (c) => { // the exact equipment of this contract: the sensor and what it mounts on
    kitG.clear(); const s = createHandSensor(c.sensor); s.position.set(-0.3, 0, 0); s.scale.setScalar(1.3); kitG.add(s);
    const m = c.mount === 'rover' ? createRover() : c.mount === 'drone' || MODES[c.mount]?.plane ? createDrone() : new THREE.Group();
    if (c.mount === 'hand') { mesh(m, new THREE.BoxGeometry(0.4, 0.14, 0.3), std(0xff7a1a)); } else m.scale.setScalar(0.4);
    m.position.set(0.3, 0.05, 0); m.name = 'mount'; kitG.add(m);
  };
  const clearHeld = () => { for (const n of [sg, nikhil, soel]) { n.held?.removeFromParent(); n.held = null; } };
  const give = (n, model, scale = 1) => { n.held?.removeFromParent(); model.scale.multiplyScalar(scale); model.position.set(0, -0.62, 0.12); n.p.armR.add(model); n.held = model; };
  const route = { in: [[AV.front.x, AV.front.z], [AV.entry.x, AV.entry.z], [AV.officeDoor.x, AV.officeDoor.z + 0.6], [AV.officeIn.x, AV.officeIn.z]], out: [[AV.officeDoor.x, AV.officeDoor.z + 0.8], [AV.entry.x, AV.entry.z], [AV.front.x, AV.front.z], [AV.street.x, AV.street.z]] };
  const hideAt = (n) => () => { n.mode = 'hidden'; n.shown = false; };
  /** SG gears up himself (helmet, vest, gumboots from the almirah), fetches THIS contract's sensor and mount from the steel box; Nikhil and Soel come in and the three walk out */
  function startFetch() {
    const c = C(); fetch = { phase: 'toAlmirah', t: 0, step: 0 }; engaged = sg; sg.shown = true; sg.y = Y; buildKit(c); c.ppe = { helmet: false, vest: false, boots: false };
    for (const k of PPE) item[k].visible = true;
    goto(sg, [...lanePath(sg.x, sg.z, AV.aisle, 166), [AV.almirah.stand.x, 166], [AV.almirah.stand.x, AV.almirah.stand.z]], () => { fetch.phase = 'dress'; fetch.t = 0; face(sg, AV.almirah.x, AV.almirah.z, 1); setPose(sg, 'hand'); });
  }
  const doorOut = (n, ox = 0) => [...lanePath(n.x, n.z, AV.aisle, 162), [AV.officeDoor.x + ox, AV.officeDoor.z + 0.6], ...route.out];
  function updateFetch(dt) {
    const c = C(); fetch.t += dt;
    if (fetch.phase === 'dress' && fetch.t > 1.3) {                                   // one piece at a time, worn by SG
      const k = nextPpe(c); fetch.t = 0;
      if (k) { c.ppe[k] = true; item[k].visible = false; sg.p.wear(k, true); }
      else { setPose(sg, null); fetch.phase = 'toBox'; goto(sg, [[AV.aisle, 166], [AV.aisle, 171.2], [61.2, 171.2], [61.2, AV.box.stand.z], [AV.box.stand.x, AV.box.stand.z]], () => { fetch.phase = 'open'; fetch.t = 0; face(sg, AV.box.x, AV.box.z, 1); setPose(sg, 'hand'); lidTarget = 1; }); }
    }
    if (fetch.phase === 'open' && fetch.t > 1.6) {
      kitG.visible = true; c.sensorRetrieved = true; c.kit = { sensor: c.sensor, mount: c.mount }; fetch.phase = 'arrive'; fetch.t = 0; setPose(sg, null);
      give(sg, createHandSensor(c.sensor), 1.2); kitG.children.find((q) => q.userData.sensor)?.removeFromParent();
      notify(store, `SG retrieved ${SENSORS[c.sensor].name} with ${MODES[c.mount].label.toLowerCase()} equipment`, 'ok');
      const target = AV.inside(player.pos.x, player.pos.z) ? [player.pos.x, player.pos.z] : [sg.x, sg.z];
      for (const [n, k] of [[nikhil, 0], [soel, 1]]) { n.mode = 'goto'; n.shown = true; n.fade = 0.01; n.y = Y; n.x = AV.street.x + (k ? 1.1 : -1.1); n.z = AV.street.z; goto(n, [...route.in, ...lanePath(AV.officeIn.x, AV.officeIn.z, Math.max(52, Math.min(61.4, target[0] + (k ? 1.4 : -1.4))), Math.max(161, Math.min(177.5, target[1] + 0.6)))]); }
    }
    if (fetch.phase === 'arrive') {
      const near = (n) => !n.path.length && n.mode !== 'goto';
      if ((near(nikhil) && near(soel)) || fetch.t > 45) {
        fetch.phase = 'greet'; fetch.t = 0; const tx = AV.inside(player.pos.x, player.pos.z) ? player.pos : sg;
        for (const n of [nikhil, soel]) { n.mode = 'stand'; face(n, tx.x, tx.z, 1); setPose(n, 'wave'); } face(sg, tx.x, tx.z, 1);
        say('NIKHIL', ['Hi, I am Nikhil.', 'And I am Soel. We have the kit: we will take it from here.'], () => { fetch.phase = 'leave'; fetch.t = 0; });
      }
    }
    if (fetch.phase === 'leave') {
      for (const n of [nikhil, soel]) setPose(n, null);
      const mount = kitG.getObjectByName('mount'); if (mount) { mount.removeFromParent(); mount.scale.multiplyScalar(0.6); give(nikhil, mount); }
      const tb = new THREE.Group(); mesh(tb, new THREE.BoxGeometry(0.34, 0.18, 0.2), std(0xff7a1a)); give(soel, tb); lidTarget = 0;
      [[sg, 0], [nikhil, -0.8], [soel, 0.8]].forEach(([n, ox]) => { n.mode = 'goto'; n.shown = true; goto(n, doorOut(n, ox), hideAt(n)); });
      fetch.phase = 'leaving';
    }
    if (fetch.phase === 'leaving' && [nikhil, soel, sg].every((n) => n.mode === 'hidden')) {
      c.teamDeparted = true; c.departAt = A.clock; c.status = STATUS.IN_FIELD; engaged = null; clearHeld(); fetch = null;
      if (!m2(c)) field.start(c);   // (a Highlands survey has no drive to watch) SG, Nikhil and Soel drive out in the AORVIS pickup and survey the area where the player can watch
      c.survey = runContractSurvey(c, geo, A.clock); // the field team surveys the contract area with the contract's sensor and mount: findings come from these readings
      notify(store, 'The field team has left for the survey', 'ok');
      notify(store, `Survey data recorded: ${c.survey.findings.length} findings in ${(c.survey.coverage.surveyedM2 / 1e6).toFixed(3)} km2`, 'info'); save(); publish(true);
    }
  }

  // ---------------------------------------------------------------- the raw data: SG finds the player at exactly the quoted time
  const usbHand = usbModel();
  function startDelivery() {
    delivery = { phase: 'find', t: 0, handT: 0 }; notify(store, 'SG is on his way with your survey data', 'info');
  }
  function updateDelivery(dt) {
    const c = C(); delivery.t += dt;
    if (delivery.phase === 'find') {
      if (delivery.t < 0.5) return; delivery.t = 0;
      const s = findSpot(player, col, { inside: AV.inside }); if (!s) return;
      sg.x = s.x; sg.z = s.z; sg.y = s.y; sg.fade = 0.01; sg.shown = true; sg.mode = 'goto'; engaged = sg; sg.p.place(sg.x, sg.y, sg.z, sg.h); delivery.phase = 'approach';
    }
    if (delivery.phase === 'approach') {
      const d = Math.hypot(sg.x - player.pos.x, sg.z - player.pos.z);
      sg.y += (player.pos.y - sg.y) * Math.min(1, dt * 5);
      if (d > REACH - 0.3) { sg.path = [[player.pos.x, player.pos.z]]; sg.mode = 'goto'; }
      else { sg.path = []; sg.mode = 'stand'; face(sg, player.pos.x, player.pos.z, 1); delivery.phase = 'ready'; setPose(sg, 'hand'); sg.usb = usbModel(); sg.usb.position.set(0, -0.62, 0.15); sg.p.armR.add(sg.usb); notify(store, 'SG has your raw survey data: press I', 'ok'); }
    }
    if (delivery.phase === 'hand') {
      delivery.handT += dt; if (delivery.handT > 1.4) {
        sg.usb?.removeFromParent(); sg.usb = null; player.char?.setHeld?.(null); setPose(sg, null);
        c.dataDelivered = true; c.status = STATUS.DATA_DELIVERED; c.usb = makeUsb(c, A.clock); A.items = [...A.items.filter((q) => q.id !== itemId(c, ITEM.RAW_USB)), makeItem(c, ITEM.RAW_USB, { usb: c.usb })];
        notify(store, 'RAW SURVEY DATA RECEIVED', 'ok');
        say('SG', [`Raw data from the survey, contract ${c.id}.`, 'Take the drive to Data Processing at AORVIS.'], () => { delivery.phase = 'leave'; sg.mode = 'goto'; engaged = null; goto(sg, [[sg.x + (sg.x - player.pos.x) * 4, sg.z + (sg.z - player.pos.z) * 4]], () => { sg.mode = 'hidden'; sg.shown = false; sg.y = Y; delivery = null; c.sgBack = true; for (const k of PPE) sg.p.wear(k, false); sg.x = AV.officeIn.x; sg.z = AV.officeIn.z; sg.fade = 0; sg.mode = 'wander'; sg.shown = true; sg.wait = 1; save(); }); });
        save(); publish(true); delivery.phase = 'talk';
      }
    }
  }

  // ---------------------------------------------------------------- the AORVIS invoice: the same SG finds the player and hands it over (ATS Mining sends him once an excavation is completed)
  let bill = null;
  A.billReady = () => !bill && !delivery && !fetch && !engaged && !A.dialog && !sgAway() && !conv;
  A.deliverBill = (inv, model, done) => { bill = { inv, model, done, phase: 'find', t: 0 }; notify(store, 'SG IS BRINGING YOU THE AORVIS INVOICE', 'info'); };
  function updateBill(dt) {
    bill.t += dt;
    if (bill.phase === 'find') {
      if (bill.t < 0.5) return; bill.t = 0; const sp = findSpot(player, col, { inside: AV.inside }); if (!sp) return;
      sg.x = sp.x; sg.z = sp.z; sg.y = sp.y; sg.fade = 0.01; sg.shown = true; sg.mode = 'goto'; engaged = sg; sg.p.place(sg.x, sg.y, sg.z, sg.h); bill.phase = 'approach';
    }
    if (bill.phase === 'approach') {
      const d = Math.hypot(sg.x - player.pos.x, sg.z - player.pos.z); sg.y += (player.pos.y - sg.y) * Math.min(1, dt * 5);
      if (d > REACH - 0.3) { sg.path = [[player.pos.x, player.pos.z]]; sg.mode = 'goto'; }
      else { sg.path = []; sg.mode = 'stand'; face(sg, player.pos.x, player.pos.z, 1); bill.phase = 'ready'; setPose(sg, 'hand'); bill.model.position.set(0.02, -0.55, 0.12); sg.p.armR.add(bill.model); notify(store, 'SG HAS YOUR INVOICE: PRESS I', 'ok'); }
    }
    if (bill.phase === 'hand' && bill.t > 1.4) {
      bill.model.removeFromParent(); player.char?.setHeld?.(null); setPose(sg, null); const { inv, done } = bill; bill.phase = 'talk'; done();
      say('SG', [`AORVIS invoice ${inv.id}: geophysical survey, contract ${inv.contractId}, report ${inv.reportId}.`, `Amount due: $${Math.round(inv.amount).toLocaleString('en-US')}. It is marked pending payment: nothing to pay yet, accounts will settle it later.`], () => { bill.phase = 'leave'; sg.mode = 'goto'; engaged = null; goto(sg, [[sg.x + (sg.x - player.pos.x) * 4, sg.z + (sg.z - player.pos.z) * 4]], () => { sg.mode = 'hidden'; sg.shown = false; sg.y = Y; sg.x = AV.officeIn.x; sg.z = AV.officeIn.z; sg.fade = 0; sg.mode = 'wander'; sg.shown = true; sg.wait = 1; for (const k of PPE) sg.p.wear(k, false); bill = null; save(); }); });
    }
  }

  // ---------------------------------------------------------------- what the I key does here and now
  const nearest = () => {
    const px = player.pos.x, pz = player.pos.z, c = C(), out = [];
    if (A.reportOpen) return { id: 'closeReport', text: 'CLOSE THE REPORT' };
    if (A.dialog) return { id: 'dialog', text: A.dialog.i < A.dialog.lines.length - 1 ? 'CONTINUE' : 'OK' };
    const sgNear = Math.hypot(sg.x - px, sg.z - pz) < 3.2, billReady = bill?.phase === 'ready' && sgNear;
    if (!AV.inside(px, pz) || player.car || player.drone) return billReady && !player.car ? { id: 'bill', text: 'RECEIVE THE INVOICE FROM SG' } : delivery?.phase === 'ready' && sgNear && !player.car ? { id: 'usb', text: 'RECEIVE THE USB DRIVE FROM SG' } : null;
    if (billReady) out.push({ d: 0, id: 'bill', text: 'RECEIVE THE INVOICE FROM SG' });
    if (delivery?.phase === 'ready' && sgNear) out.push({ d: 0, id: 'usb', text: 'RECEIVE THE USB DRIVE FROM SG' });
    if (conv?.window && !A.dialog) { const t = deskPrompt(conv.i); if (t && !t.startsWith('SPEAK TO')) return { id: `desk${conv.i}`, text: t }; }
    if (engaged || fetch) return out[0] ?? null;
    if (player.pos.y > Y + 3 && Math.hypot(px - AV.rjd.stand.x, pz - AV.rjd.stand.z) < 2.4) out.push({ d: 1, id: 'rjd', text: C() && C().flow.reportViewed && !C().flow.finalSubmitted && itemOf(ITEM.FINAL) ? 'SUBMIT THE FINAL FINDINGS REPORT TO RJD' : 'TALK TO DIRECTOR RJD' });
    AV.desks.forEach((d, i) => { if (player.pos.y < Y + 3 && Math.hypot(px - d.stand.x, pz - d.stand.z) < REACH) { const t = deskPrompt(i); if (t) out.push({ d: 1, id: `desk${i}`, text: t }); } });
    return out.sort((a, b) => a.d - b.d)[0] ?? null;
  };
  A.interact = () => {
    const n = nearest(); if (!n) return false;
    if (n.id === 'dialog') A.advance();
    else if (n.id === 'usb') { delivery.phase = 'hand'; delivery.handT = 0; setPose(sg, 'hand'); const u = usbModel(); player.char?.setHeld?.(u); }
    else if (n.id === 'bill') { bill.phase = 'hand'; bill.t = 0; player.char?.setHeld?.(bill.model.clone()); }
    else if (n.id === 'closeReport') A.closeReport();
    else if (n.id === 'rjd') { const c = C(); if (c?.flow.reportViewed && !c.flow.finalSubmitted && itemOf(ITEM.FINAL)) submitFinal(); else A.openRjd(); }
    else if (n.id.startsWith('desk')) deskUse(+n.id.slice(4));
    return true;
  };

  // ---------------------------------------------------------------- lights, wall screens
  const lamp = new THREE.PointLight(0xf2f7ff, 140, 16, 1.5); root.add(lamp);
  const ROOMS = { lobby: [53, 4.4, 158], meeting: [45.6, 4.4, 164.5], monitoring: [45.6, 4.4, 174.8], office: [56, 4.4, 170.5], stairs: [64.4, 4.6, 168], director: [52, Y + AV.F + 4.4, 169] };
  const screens = AV.screens.map(([x, y, z, w, h, yaw, kind]) => {
    if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w); const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex })); m.position.set(x + (kind === 'map2' ? 0.02 : 0), y, z + (kind === 'map2' ? 0 : -0.02)); m.rotation.y = yaw; root.add(m); return { c, tex, kind };
  }).filter(Boolean);
  const paintScreen = ({ c, tex, kind }, t) => {
    const g = c.getContext('2d'), W = c.width, H = c.height; g.fillStyle = '#06121b'; g.fillRect(0, 0, W, H);
    if (kind === 'map' || kind === 'map2') { for (let y = 0; y < H; y += 6) for (let x = 0; x < W; x += 6) { const v = Math.sin(x * 0.021 + t * 0.2) + Math.sin(y * 0.033 - t * 0.1) + Math.sin((x + y) * 0.012) * 1.3; g.fillStyle = `hsl(${220 - (v + 3) * 36} 80% ${28 + (v + 3) * 6}%)`; g.fillRect(x, y, 6, 6); } g.strokeStyle = '#ffffff55'; for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(0, (H / 6) * i); g.lineTo(W, (H / 6) * i); g.stroke(); } g.fillStyle = '#fff'; g.font = 'bold 22px sans-serif'; g.fillText(kind === 'map' ? 'TMI MAP - SURVEY BLOCK 07' : 'RESISTIVITY / IP COMPOSITE', 12, 28); }
    else if (kind === 'dash') { g.fillStyle = '#62d9ff'; g.font = 'bold 22px sans-serif'; g.fillText('FIELD OPERATIONS', 12, 28); for (let i = 0; i < 6; i++) { const w = 80 + 300 * (0.5 + 0.5 * Math.sin(t * 0.4 + i)); g.fillStyle = ['#48b9e8', '#e7c84b', '#5bcfba', '#b385ea', '#f07a42', '#8fd36b'][i]; g.fillRect(12, 50 + i * 34, w, 22); g.fillStyle = '#9fb3c4'; g.font = '14px monospace'; g.fillText(`SENSOR ${i + 1}  ${(w / 3.8).toFixed(0)}%`, 20 + w, 66 + i * 34); } }
    else { g.fillStyle = '#e8c06a'; g.font = 'bold 22px sans-serif'; g.fillText('GEOLOGICAL CROSS-SECTION', 12, 28); for (let k = 0; k < 6; k++) { g.strokeStyle = ['#8a6a45', '#a98a5e', '#6b7d8a', '#5a6b4a', '#7a5a4a', '#4a5a6a'][k]; g.lineWidth = 8; g.beginPath(); for (let x = 0; x <= W; x += 8) { const y = 70 + k * 36 + 14 * Math.sin(x * 0.02 + k + t * 0.1); x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); } }
    tex.needsUpdate = true;
  };

  // ---------------------------------------------------------------- publish + per frame
  let lastPub = -1;
  function publish(force = false) {
    if (!force && A.clock - lastPub < 0.25) return; lastPub = A.clock;
    const g = goalOf(); A.goal = g;
    store.set({ aorvis: { open: A.panel || A.reportOpen, reportOpen: A.reportOpen, step: A.step, rjdLine: A.rjdLine, draft: A.draft, drawMap: A.drawMap, mapMin: A.mapMin, pickSensor: A.pickSensor, pickMount: A.pickMount, choice: A.choice ?? null, hasArchived: !!A.ats?.hasArchived?.(), pickJobs: A.step === 'pickjob' ? (A.ats?.clientWaiting?.() ?? []).map((j) => ({ id: j.id, name: j.name, company: j.company, mineral: j.mineral, area: j.area, reward: j.reward })) : null, canSurvey: A.ats ? A.ats.canSurvey() : true, contract: C(), objective: g && { id: g.id, text: g.text, x: g.x, z: g.z, label: g.label, dist: g.x != null ? Math.hypot(player.pos.x - g.x, player.pos.z - g.z) : null }, prompt: A.prompt, dialog: A.dialog ? { speaker: A.dialog.speaker, text: A.dialog.lines[A.dialog.i], more: A.dialog.i < A.dialog.lines.length - 1 } : null, items: A.items, limit: MAX_PCT, territory: TERRITORY, equipment: C() ? equipmentName(C()) : null, canRequest: canRequest(C()) } });
  }
  let screenT = 0, saveT = 0;
  A.update = (dt) => {
    A.clock += dt; const px = player.pos.x, pz = player.pos.z, room = AV.roomOf(px, pz, player.pos.y), near = AV.inside(px, pz, -14);
    for (const n of Object.values(npcs)) { if (n.readT > 0) { n.readT -= dt; if (n.readT <= 0) n.onRead?.(); } if ((!near && n.mode !== 'goto' && n.mode !== 'hidden') || A.ats?.away) continue; stepNpc(n, dt); }   // (A.ats.away: the player is in Map 2; the clocks run, the people wait)
    for (let k = timers.length - 1; k >= 0; k--) { timers[k].t -= dt; if (timers[k].t <= 0) { const f = timers.splice(k, 1)[0].f; f(); } }
    for (const n of [sg, nitish]) if (n.lingerT > 0) { n.lingerT -= dt; if (n.lingerT <= 0) leaveChair(n); }
    if (A.dialog?.timeout) { A.dialog.idle -= dt; if (A.dialog.idle <= 0) { const d = A.dialog; A.dialog = null; d.onClose?.(); if (conv && !inFlight && !A.dialog) endConv(); publish(true); } }    // 3 s without a press: the conversation ends
    if (conv?.window && !A.dialog && !inFlight) { conv.idle -= dt; if (conv.idle <= 0) endConv(); }
    if (work) { work.t += dt; const pr = Math.min(1, work.t / work.secs); paintDesk(work.i, [...work.lines, pr < 1 ? 'WORKING...' : 'COMPLETE'], pr, pr >= 1); if (pr >= 1) { const w = work; work = null; paintDesk(w.i, [...w.lines, 'COMPLETE'], 1, true); setPose(w.n, null); w.done(); } }
    for (let i = 0; i < DESKS.length; i++) if (deskStage[i] === 'greeted' && Math.hypot(px - AV.desks[i].stand.x, pz - AV.desks[i].stand.z) > 5) deskStage[i] = 'none';
    // the contract drives the sequence
    const c = C();
    if (c && isActive(c)) {
      if (c.submitted && c.etaSec && !c.teamDeparted && !fetch && !engaged && !(sg.lingerT > 0) && !A.ats?.away) startFetch();
      if (fetch && !A.ats?.away) updateFetch(dt);
      if (c.teamDeparted && !c.dataDelivered && !delivery) { const el = A.clock - c.departAt; if (el >= c.etaSec) { if (field.active) field.hide(); if (!A.ats?.away) startDelivery(); } else if (!m2(c)) field.update(c, el); }
      if (delivery && !A.ats?.away) updateDelivery(dt);
    }
    if (bill && !A.ats?.away) updateBill(dt);
    // study the survey area, then move on to the equipment
    if (A.step === 'study') { A.studyT -= dt; if (A.studyT <= 0) { A.step = 'equip'; rjdLine('Now the equipment: which instrument, and how will it be carried?'); publish(true); } }
    // furniture
    almOpen += (almTarget() - almOpen) * Math.min(1, dt * 4); for (const d of doors) d.piv.rotation.y = -d.s * almOpen * 1.9;
    lidOpen += (lidTarget - lidOpen) * Math.min(1, dt * 3); lid.rotation.x = lidOpen * 1.9; if (lidTarget === 0 && lidOpen < 0.05) kitG.visible = false;
    lamp.visible = !!room; if (room) { const r = ROOMS[room]; lamp.position.set(r[0], (room === 'director' ? r[1] : Y + r[1]), r[2]); }
    screenT -= dt; if (screenT <= 0 && near) { screenT = 1.2; for (const s of screens) paintScreen(s, A.clock); if (!work) idleDesks(); }
    // prompt
    const n = nearest(); if ((n?.text ?? null) !== (A.prompt?.text ?? null)) { A.prompt = n ? { key: 'I', id: n.id, text: n.text } : null; publish(true); }
    if ((saveT -= dt) <= 0) { saveT = 8; save(); }
    publish();
  };
  A.history_ = () => A.history;
  /** test / UAT scaffolding: runs the survey and fills in the department stages the way the real chain would, so a flow test can start at the final report */
  A.finishForTest_ = () => {
    const c = C(); if (!c || !isActive(c) || c.flow.finalSubmitted) return false;
    if (!c.survey) c.survey = runContractSurvey(c, geo, A.clock);
    Object.assign(c, { submitted: true, etaSec: c.etaSec ?? 130, teamDeparted: true, departAt: c.departAt ?? A.clock, dataDelivered: true, sgBack: true, status: STATUS.FINAL_READY }); c.ai = aiAnalyse(c.survey, A.clock);
    Object.assign(c.flow, { rawSubmitted: true, processed: true, qaqc: true, aiLeaveSeen: true, adminDone: true, aiDone: true, sdeIntegrated: true, reportViewed: true });
    const rp = buildFinalReport(c); A.items = [makeItem(c, ITEM.FINAL, { findings: rp.anomalies, potentialTargets: rp.potentialTargets })]; save(); publish(true); return true;
  };
  /** the field survey for the J panel and the HUD (null when nobody is out) */
  A.fieldInfo = () => {
    const c = C(); if (!c?.teamDeparted || c.dataDelivered || delivery || !field.active) return null;
    const el = A.clock - c.departAt, st = field.state, at = field.sgAt(), PH = { drive: 'DRIVING TO THE SURVEY AREA', setup: 'SETTING UP THE EQUIPMENT', survey: 'SURVEYING', pack: 'PACKING UP', back: 'DRIVING BACK TO AORVIS', done: 'FINISHING' };
    return { contract: c.id, phase: st?.phase ?? 'drive', label: PH[st?.phase] ?? 'ON THE WAY', left: Math.max(0, c.etaSec - el), total: c.etaSec, progress: Math.min(1, el / c.etaSec), survey: st?.progress ?? 0, nav: !!A.nav, x: at?.x ?? null, z: at?.z ?? null, dist: at ? Math.hypot(at.x - player.pos.x, at.z - player.pos.z) : null, mount: c.mount, sensor: c.sensor };
  };
  A.setNav = (on) => { A.nav = !!on; publish(true); };
  /** SKIP: no waiting for the team: SG is with you at once, with the report */
  A.skipSurvey = () => {
    const c = C(); if (!(c?.teamDeparted && !c.dataDelivered && !delivery)) return false;
    c.departAt = A.clock - c.etaSec; field.hide(); A.nav = false; notify(store, 'SURVEY SKIPPED: SG IS COMING TO YOU WITH THE DATA', 'info'); save(); publish(true); return true;
  };
  A.conv_ = () => conv; A.work_ = () => work; A.contract_ = C; A.npcs = npcs; A.nearest = nearest; A.save = save; A.goal_ = goalOf; A.state = () => ({ fetch, delivery, csStage, engaged: engaged?.key ?? null });
  // restore what was worn / carried
  if (C()?.teamDeparted && !C().dataDelivered) { for (const n of [sg, nikhil, soel]) { n.mode = 'hidden'; n.shown = false; n.fade = 0; n.p.root.visible = false; } }
  publish(true); return A;
}
