import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createSurvey } from '../../src/engine/survey/survey.js';
import { createAorvis } from '../../src/engine/gameplay/aorvis.js';
import { createAts } from '../../src/engine/gameplay/ats.js';
import { BoatExcavator, BOAT_DOCK } from '../../src/engine/survey/boatExcavator.js';
import { createExcavator } from '../../src/engine/survey/models.js';
import * as CL from '../../src/engine/gameplay/ats/clients.js';
import * as M from '../../src/engine/gameplay/ats/model.js';
import { ATS } from '../../src/engine/world/atsHall.js';
import { consLoc, CONS_AXIS } from '../../src/engine/config.js';
import { heightAt, waterLevelAt } from '../../src/engine/world/terrain.js';
import { getGeology } from '../../src/engine/survey/geology.js';

if (typeof document === 'undefined') { const noop = () => {}, c2d = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : noop), set: () => true }); globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => c2d, style: {} }) }; }
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
const geo = getGeology();

/** one real survey + AORVIS + ATS on one player/store/geology (the engine's wiring), with the boat as the survey carrier */
function make() {
  mem.clear(); geo.protected.clear(); geo.exclusions.length = 0; geo.nextId = 1; geo.reshuffle(0);
  const state = { notices: [] };
  const store = { get: () => state, set: (p) => Object.assign(state, typeof p === 'function' ? p(state) : p) };
  const player = { pos: { x: 0, y: 0, z: 0 }, facing: 0, equipped: true, vx: 0, vz: 0, car: null, drone: null, water: null, setTool() {}, exitCar() {}, fleet: { spawnPersonal: (k, x, z, h) => ({ x, z, h, speed: 5, kind: 'boat' }), place(v, x, z, h) { Object.assign(v, { x, z, h }); } }, char: { held: null, setHeld(m) { this.held = m; }, setEquipped() {}, wear() {} } };
  const [ex, ez] = consLoc(88, -62), [ox, oz] = consLoc(83.2, -57.4), mesh = createExcavator(); mesh.position.set(ex, heightAt(ex, ez), ez);
  const siteExc = { mesh, x: ex, z: ez, ry: Math.atan2(CONS_AXIS[0], CONS_AXIS[1]) + 2.4, collider: {}, idle: true, operator: { x: ox, z: oz } };
  const col = { addBox: () => ({}), surfaceY: () => player.pos.y, cast: () => null, world: { removeCollider() {} } };
  const world = { propMat: new THREE.MeshBasicMaterial(), siteExc, caves: [], ore: { add() {} }, particles: { burst() {} }, physics: { col } };
  const scene = new THREE.Scene(); scene.add(mesh);
  const survey = createSurvey({ scene, world, store, player });
  const aorvis = createAorvis({ scene, store, player, world });
  const ats = createAts({ scene, store, player, world, aorvis, survey }); aorvis.ats = ats; survey.ats = ats;
  const run = (secs, dt = 0.1) => { for (let t = 0; t < secs; t += dt) { survey.update(dt); aorvis.update(dt); ats.update(dt); } };
  const press = () => aorvis.interact() || ats.interact();
  const until = (cond, max = 120, dt = 0.1) => { for (let t = 0; t < max; t += dt) { if (cond()) return true; if (aorvis.dialog || ats.dialog) press(); run(dt, dt); } return cond(); };
  const go = (x, z, y = heightAt(x, z)) => { player.pos.x = x; player.pos.z = z; player.pos.y = y; };
  return { state, player, survey, aorvis, ats, run, press, until, go, S: () => ats.state_() };
}

/** a water deposit the boat can sail to from the quay, shallow enough to be a clear echo */
function pick() {
  const probe = new BoatExcavator(new THREE.Scene(), { burst() {} });
  return geo.deposits.filter((f) => f.layer === 'water' && f.waterDepth >= 1 && f.depth <= 1.2 && f.x < 10000).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).find((f) => { const ok = probe.call({ x: f.x, z: f.z, depth: f.depth }) != null; probe.reset(); return ok; });
}

describe('client contracts include underwater deposits', () => {
  it('a generated contract can be about a deep-bed mineral, and the area really holds it', () => {
    const deps = geo.deposits.filter((d) => d.layer === 'water' && d.waterDepth >= 1).map((d) => ({ type: d.type, x: d.x, z: d.z, quantity: d.quantity, remaining: d.remaining, layer: d.layer }));
    let n = 0; for (let seed = 1; seed < 40; seed++) { const o = CL.makeOffer({}, deps, seed, 'khan'); if (o) { n++; expect(deps.some((d) => d.type === o.type && d.x >= o.area.x0 && d.x <= o.area.x1 && d.z >= o.area.z0 && d.z <= o.area.z1)).toBe(true); } }
    expect(n).toBeGreaterThan(5);
  });
});

describe('underwater deposit: echosounder -> saved -> ATS order -> dredge boat -> excavated', () => {
  const T = make(), { survey: S, player, ats, state } = T;
  const f = pick(); let alert = null, wp = null, wo = null, rep = null;
  it('0. a reachable water deposit exists', () => { expect(f).toBeTruthy(); expect(f.underwater).toBe(true); });
  it('1. MBES on the survey boat, sailed over the deposit, raises an anomaly on it', () => {
    T.go(f.x, f.z); expect(S.deploy('mbes', 'boat')).toBe(true); const boat = S.surveyBoat; player.car = boat; expect(S.mode).toBe('boat'); expect(S.sensor).toBe('mbes');
    for (let dz = -40; dz <= 40; dz += 5) for (let x = f.x - 60; x <= f.x + 60; x += 0.8) {
      boat.x = x; boat.z = f.z + dz; if (waterLevelAt(x, boat.z) - heightAt(x, boat.z) < 0.5) continue; player.pos.x = x; player.pos.z = boat.z; T.run(0.2);
    }
    const a = S.anomalies.filter((q) => Math.hypot(q.x - f.x, q.z - f.z) < 20);
    console.log('anomalies near deposit:', a.map((q) => `${q.title}/${q.layer}/f${q.featureId}`), 'deposit', f.id, f.type, f.waterDepth, f.depth);
    expect(a.length).toBeGreaterThan(0); expect(a[0].featureId).toBe(f.id); alert = a[0];
  });
  it('2. saving the anomaly (X) keeps a waypoint on the real water body, protected', () => {
    wp = S.saveAnomaly(alert.id); expect(wp).toBeTruthy(); expect(wp.depositId).toBe(f.id); expect(geo.protected.has(f.id)).toBe(true);
    expect(f.underwater).toBe(true);
  });
  it('2b. the finding goes into a project and ATS takes it as a report with the water deposit', () => {
    const fd = S.fused.find((q) => Math.hypot(q.x - f.x, q.z - f.z) < 25); expect(fd, 'no finding fused').toBeTruthy();
    const it = S.saveFinding(fd.id, 'new'); expect(it.dep, 'finding item has no deposit').toBeTruthy(); expect(it.dep.underwater).toBe(true); expect(it.dep.waterDepth).toBeGreaterThan(0);
    const prj = S.projects[0]; rep = S.sendProject(prj.id); expect(rep, 'ATS refused the project').toBeTruthy();
    expect(rep.deposits).toHaveLength(1); expect(M.isWater(rep.deposits[0])).toBe(true); expect(rep.deposits[0].snap.waterDepth).toBeGreaterThan(0);
  });
  let job = null;
  it('2c. a client contract on that mineral is surveyed by this report and, once the boat has dug, excavated', () => {
    const dep = { type: f.type, x: f.x, z: f.z, quantity: f.quantity, remaining: f.remaining, layer: 'water' }, St = T.S();
    job = CL.offerFor(St, 'khan', [dep], 3); expect(job).toBeTruthy(); CL.accept(St, 'khan', 0); expect(CL.surveyed(St, job.id, rep).status).toBe('SURVEYED');
  });
  it('3. CAT -> Harshit -> work order; RAVI refuses it and points to MARCO; MARCO takes it', () => {
    const { until, press, go, run, aorvis } = T; player.car = null; go(ATS.cat.stand.x, ATS.cat.stand.z, ATS.floors[2]); run(0.3); expect(ats.prompt.text).toBe('TALK TO CAT'); press(); ats.selectReport(rep.id); expect(ats.confirm()).toBe(true);
    expect(until(() => T.S().workOrders.some((w) => w.status === M.ORDER.ISSUED), 150)).toBe(true);
    const hd = ATS.desks.find((d) => d.id === 'harshit'); for (let i = 0; i < 20 && (aorvis.dialog || ats.dialog); i++) press(); go(hd.stand.x, hd.stand.z, ATS.floors[2]); run(0.3); expect(ats.prompt.text).toBe('COLLECT THE WORK ORDER FROM HARSHIT'); press(); wo = T.S().workOrders.at(-1); expect(until(() => wo.status === M.ORDER.COLLECTED, 15)).toBe(true);
    expect(wo.deposits).toHaveLength(1); expect(M.isWater(wo.deposits[0])).toBe(true);
    const sx = T.state.ats; void sx;
    for (let i = 0; i < 20 && ats.dialog; i++) press(); const op = ats.people.operator; go(op.x + 1.5, op.z + 0.5); run(0.3); expect(ats.prompt.text).toBe('HAND THE WORK ORDER TO THE EXCAVATOR OPERATOR'); press(); T.run(8); expect(ats.dialog?.speaker ?? 'RAVI').toBe('RAVI');
    expect(wo.status).toBe(M.ORDER.COLLECTED); expect(ats.op_()).toBeNull();
    for (let i = 0; i < 10 && ats.dialog; i++) press();
    const c = ats.people.captain; go(c.x + 1.2, c.z + 0.4, c.y); run(0.3); expect(ats.prompt?.text).toBe('HAND THE WORK ORDER TO THE DREDGE BOAT CAPTAIN'); press();
    expect(until(() => !!S.boatExc.busy, 30)).toBe(true);
  });
  it('4. the boat sails from the quay, digs on the deposit, comes home; the body is excavated and the order done and billed', () => {
    const seen = new Set(), b = S.boatExc; let farthest = 0;
    for (let t = 0; t < 400 && state.ats.panel !== 'result'; t += 0.1) { if (ats.dialog) T.press(); T.run(0.1); seen.add(b.state); farthest = Math.max(farthest, Math.hypot(b.x - BOAT_DOCK.x, b.z - BOAT_DOCK.z)); }
    console.log('boat states', [...seen], 'farthest', farthest.toFixed(0));
    expect([...seen]).toEqual(expect.arrayContaining(['going', 'digging', 'returning'])); expect(farthest).toBeGreaterThan(20);
    expect(wo.status).toBe(M.ORDER.DONE); expect(wo.deposits[0].extracted).toBe(true); expect(f.excavated).toBe(true); expect(f.remaining).toBe(0);
    expect(T.S().extracted[wo.deposits[0].bodyKey ?? Object.keys(T.S().extracted)[0]] ?? Object.keys(T.S().extracted).length).toBeTruthy();
    expect(state.ats.result.deposits).toBe(1); expect(T.S().invoices.length).toBeGreaterThan(0); expect(b.state).toBe('docked'); expect(CL.jobById(T.S(), job.id).status).toBe('EXCAVATED');
  });
  it('5. a water waypoint is dredgeable by hand (Y / DREDGE button): the boat digs, the marker resolves, the ore is exposed', () => {
    const probe = new BoatExcavator(new THREE.Scene(), { burst() {} });
    const g = geo.deposits.find((q) => q.layer === 'water' && q !== f && q.waterDepth >= 1 && q.x < 10000 && (probe.call({ x: q.x, z: q.z, depth: q.depth }) != null || false)); probe.reset();
    player.car = null; const w2 = S.addMarker(g.x, g.z); expect(w2.depositId).toBe(g.id); expect(S.wayLayer(w2)).toBe('water');
    const rem = g.remaining, ws = S.callExcavator(w2); expect(ws?.layer).toBe('water'); expect(S.boatExc.busy).toBe(true);
    for (let t = 0; t < 400 && S.boatExc.busy; t += 0.1) T.run(0.1);
    expect(ws.done).toBe(true); expect(ws.result).toBe(g.type); expect(g.remaining).toBeLessThan(rem); expect(w2.status).toBe('resolved'); expect(S.boatExc.state).toBe('docked');
  });
});
