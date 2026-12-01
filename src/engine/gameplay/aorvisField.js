import * as THREE from 'three';
import { heightAt, waterLevelAt } from '../world/terrain.js';
import { bridgeDeckY } from '../world/layout.js';
import { createVehicleModel } from '../agents/vehicleModels.js';
import { createHandSensor, createRover, createDrone } from '../survey/models.js';
import { AV } from '../world/aorvisHall.js';
import { WORLD_R } from '../config.js';
import { planField, stateAt } from './aorvis/field.js';

/**
 * The AORVIS field team at work: SG, Nikhil and Soel leave in a branded pickup, drive to the survey area, set up, survey it with the
 * contract's sensor and mount (hand, rover or drone, all at 3x speed) while the player can watch, pack up and drive back.
 * Everything is drawn from the pure timeline in aorvis/field.js; this file only places the models.
 */
export function createField({ scene, propMat, world, npcs, mesh: meshFn }) {
  const root = new THREE.Group(); root.name = 'AORVIS FIELD TEAM'; root.visible = false; scene.add(root);
  const R = world.physics?.R, rapier = world.physics?.world, ball = R ? new R.Ball(2.2) : null, rot0 = { x: 0, y: 0, z: 0, w: 1 };
  let memo = new Map();
  const solid = (x, z) => !!(rapier && ball && rapier.intersectionWithShape({ x, y: heightAt(x, z) + 3.2, z }, rot0, ball, R.QueryFilterFlags.EXCLUDE_DYNAMIC));
  /** ground the pickup cannot use: water (bridges are fine), steep slopes, anything solid standing there, the rim of the island */
  function blocked(x, z) {
    if (Math.hypot(x, z) > WORLD_R - 20) return true;
    const k = `${Math.round(x / 3)},${Math.round(z / 3)}`, hit = memo.get(k); if (hit !== undefined) return hit;
    const y = heightAt(x, z), slope = Math.max(Math.abs(heightAt(x + 3, z) - y), Math.abs(heightAt(x, z + 3) - y)) / 3;
    const onDeck = bridgeDeckY(x, z) !== null, b = (!onDeck && y < waterLevelAt(x, z) + 0.45) || slope > 0.5 || solid(x, z);
    memo.set(k, b); return b;
  }
  const wet = (x, z) => heightAt(x, z) < waterLevelAt(x, z) + 0.3 && bridgeDeckY(x, z) === null;
  const groundY = (x, z) => bridgeDeckY(x, z) ?? heightAt(x, z);

  // ---------------------------------------------------------------- the truck: an AORVIS pickup
  const decal = (text, sub, w, h) => {
    if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w); const g = c.getContext('2d');
    g.fillStyle = '#0b141c'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#62d9ff'; g.fillRect(0, 0, c.width, 8); g.fillRect(0, c.height - 8, c.width, 8);
    g.fillStyle = '#62d9ff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${Math.round(c.height * (sub ? 0.52 : 0.64))}px sans-serif`; g.fillText(text, c.width / 2, c.height * (sub ? 0.38 : 0.52));
    if (sub) { g.fillStyle = '#e8f6fc'; g.font = `600 ${Math.round(c.height * 0.22)}px sans-serif`; g.fillText(sub, c.width / 2, c.height * 0.78); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
  };
  const truck = createVehicleModel('ptruck', propMat, { color: 0xeef2f5 }); truck.visible = false; root.add(truck);
  for (const s of [-1, 1]) {
    const d = decal('AORVIS', 'GEOPHYSICAL SURVEY', 2.3, 0.46), bed = decal('AORVIS', null, 1.5, 0.36);
    if (d) { d.position.set(s * 0.955, 0.76, 0.3); d.rotation.y = s * Math.PI / 2; truck.add(d); }
    if (bed) { bed.position.set(s * 1.005, 1.2, -1.5); bed.rotation.y = s * Math.PI / 2; truck.add(bed); }
  }
  const tail = decal('AORVIS', 'SURVEY TEAM', 1.6, 0.4); if (tail) { tail.position.set(0, 1.2, -2.61); tail.rotation.y = Math.PI; truck.add(tail); }
  const roof = decal('AORVIS', null, 1.5, 0.9); if (roof) { roof.position.set(0, 1.9, 0.3); roof.rotation.x = -Math.PI / 2; truck.add(roof); }       // (readable from the air)
  const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.18), new THREE.MeshBasicMaterial({ color: 0xff9a1a })); beacon.position.set(0, 1.96, -0.4); truck.add(beacon);
  const rover = createRover(), drone = createDrone(); for (const m of [rover, drone]) { m.visible = false; root.add(m); }

  let plan = null, planId = null, carried = [];
  const planFor = (c) => { if (plan && planId === c.id) return plan; memo = new Map(); plan = planField(c, { start: { x: AV.street.x + 5, z: AV.street.z - 4 }, blocked, wet }); planId = c.id; return plan; };
  const hold = (n, model, x, y, z) => { n.p.armR.add(model); model.position.set(x, y, z); carried.push(model); };
  function drop() { for (const m of carried) m.removeFromParent(); carried = []; }

  const api = {
    /** the estimate SG gives: out, set up, survey at 3x, pack up, back (rounded up to ten seconds) */
    eta: (c) => { const p = planFor(c); return Math.ceil(p.total / 10) * 10; },
    /** the team leaves now */
    start(c) {
      const { sg, nikhil, soel } = npcs; planFor(c); drop(); root.visible = true; truck.visible = true; api.on = true;
      if (c.mount === 'hand') { const s = createHandSensor(c.sensor); s.scale.setScalar(1.3); hold(nikhil, s, 0, -0.62, 0.12); }
      const tb = new THREE.Group(); tb.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.2), new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.7, flatShading: true }))); hold(soel, tb, 0, -0.62, 0.12);
      for (const n of [sg, nikhil, soel]) { n.mode = 'field'; n.shown = false; n.fade = 0; }
    },
    get active() { return !!api.on; },
    /** every frame while the team is out: `elapsed` seconds since it left */
    update(c, elapsed) {
      const p = planFor(c), t = Math.min(elapsed, p.total), s = stateAt(p, t), { sg, nikhil, soel } = npcs;
      if (!api.on) { api.on = true; root.visible = true; truck.visible = true; }                                   // (a saved game: carry on where they were)
      const ty = groundY(s.truck.x, s.truck.z); truck.position.set(s.truck.x, ty, s.truck.z); truck.rotation.set(0, s.truck.h, 0);
      if (s.phase === 'survey' || s.phase === 'setup' || s.phase === 'pack') { const yf = groundY(s.truck.x + Math.sin(s.truck.h) * 1.6, s.truck.z + Math.cos(s.truck.h) * 1.6), yr = groundY(s.truck.x - Math.sin(s.truck.h) * 1.6, s.truck.z - Math.cos(s.truck.h) * 1.6); truck.rotation.x = -Math.atan2(yf - yr, 3.2); } else truck.rotation.x = 0;
      for (const [n, q] of [[sg, s.people.sg], [nikhil, s.people.nikhil], [soel, s.people.soel]]) {
        n.mode = 'field'; n.shown = !q.inTruck; n.x = q.x; n.z = q.z; n.h = q.h; n.y = groundY(q.x, q.z); n.anim = q.anim ?? 'idle'; if (q.inTruck) { n.y = ty; }
      }
      const m = s.machine;
      rover.visible = m?.kind === 'rover'; drone.visible = m?.kind === 'drone';
      if (m?.kind === 'rover') { rover.position.set(m.x, groundY(m.x, m.z), m.z); rover.rotation.y = m.h; }
      if (m?.kind === 'drone') { drone.position.set(m.x, groundY(m.x, m.z) + 12 + Math.sin(t * 2) * 0.3, m.z); drone.rotation.y = m.h; drone.rotation.z = Math.sin(t * 1.4) * 0.04; }
      api.state = s; api.plan = p;
      return s;
    },
    /** everything goes away (the report is delivered, or Skip was pressed) */
    hide() { const { sg, nikhil, soel } = npcs; drop(); api.on = false; root.visible = false; truck.visible = false; rover.visible = false; drone.visible = false; api.state = null; for (const n of [sg, nikhil, soel]) { n.mode = 'hidden'; n.shown = false; n.fade = 0; n.p.root.visible = false; } },
    /** where SG is right now (for the navigator): the truck on the road, SG beside it at the site */
    sgAt() { const q = api.state?.people.sg; return q ? { x: q.x, z: q.z } : null; },
    on: false, state: null, plan: null, truck, rover, drone,
  };
  void meshFn;
  return api;
}
