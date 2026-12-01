import * as THREE from 'three';
import { BRIDGES } from '../world/layout.js';
import '../world/railwayBridges.js';
import { heightAt } from '../world/terrain.js';
import { HALL } from '../world/shmsHall.js';
import { Puppet } from '../agents/puppet.js';
import { findSpot } from './spawnSpot.js';
import { notify } from '../../ui/store.js';
import {
  SENSORS, SENSOR_BY_ID, COMPONENTS, FOLLOW_UP, SEV_COLOR, LEVEL_COLOR, describeBridge, freshBridge, mountPoint, componentBox, deckY, at,
  readSensor, seriesFor, assess, buildReport, isMonitored, bridgeStatus, serialize, restore,
} from './shms/model.js';
import * as SH from './shms/shop.js';
import { sensorModel, bracketModel, paperModel, caseModel, overlayBox } from './shms/props.js';

export { SENSORS as SHMS_SENSORS };
const KEY = 'mining-haven-shms-v2';
const REACH = 3.4;          // how close you must be to a point to use it (m)
const REP_SPEED = 2.3;
const ease = (k) => 1 - (1 - k) ** 3;

/**
 * The Structural Health Monitoring workflow, connected end to end:
 * control room monitor -> pick a bridge -> navigate -> collect the DCU kit -> install six instruments on the bridge ->
 * dashboard -> assessment -> report -> printer -> City Council representative -> follow-up -> maintenance completed.
 * All progress (instrument world positions, reports, council visits) is saved and restored.
 */
export function createShms({ scene, store, player, world }) {
  const col = world.physics?.col, propMat = world.propMat ?? new THREE.MeshStandardMaterial({ vertexColors: true });
  const roads = BRIDGES.filter((b) => b.kind === 'road');
  // (a flyover's long ramps are not part of the structure the instruments are bolted to: the SHMS sees its level span, with the usual short approaches)
  const spanOf = (w) => ((w.ramp ?? 5) > 5 ? { ...w, length: w.length - 2 * (w.ramp - 5) } : w);
  const bridges = roads.map((w, i) => ({ ...freshBridge(describeBridge(w, i, roads), w), world: spanOf(w) }));
  const byId = (id) => bridges.find((b) => b.id === id);
  const S = { shop: SH.newShop(), wallet: null, events: null, room: HALL, bridges, clock: 0, selected: null, goal: false, inventory: [], held: null, kitTaken: {}, paper: { state: 'none', bridgeId: null, t: 0 }, council: { phase: 'idle', bridgeId: null, fileAt: 0, spawnAt: 0 }, dialog: null, panel: false, prompt: null, nav: null, seq: 0, visitedHall: false };

  // ---------------------------------------------------------------- persistence
  const load = () => {
    let text = null; try { text = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY); } catch { /* private mode */ }
    if (!text) return;
    const x = restore(bridges, text); if (!x) return;
    S.clock = x.clock ?? 0; S.selected = x.selected ?? null; S.inventory = x.inventory ?? []; S.kitTaken = x.kitTaken ?? {}; S.seq = x.seq ?? 0; S.goal = !!x.goal; S.shop = SH.restoreShop(x.shop);
    if (x.paper) S.paper = { ...x.paper, t: 0 }; if (x.council) S.council = { ...S.council, ...x.council, spawnAt: 0 };
  };
  const save = () => { try { if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, serialize(bridges, { clock: S.clock, selected: S.selected, inventory: S.inventory, kitTaken: S.kitTaken, seq: S.seq, goal: S.goal, paper: S.paper, council: S.council, shop: S.shop })); } catch { /* quota */ } };

  load();
  // sensors are bought, never found: the stock is what the shop holds; instruments from an older (free-kit) save are adopted as owned
  SH.adoptLegacy(S.shop, bridges, S.clock);
  const N = () => bridges.length;                                           // N = the eligible bridges of both cities: at most N of each sensor type
  const syncInv = () => { S.inventory = SH.stockTypes(S.shop); };
  syncInv();

  // ---------------------------------------------------------------- scene objects
  const root = new THREE.Group(); root.name = 'SHMS'; scene.add(root);
  const objs = new Map();   // installed instruments: `${bridge}.${sensor}` -> group
  const anims = [];         // flying instruments, sparks
  const sel = () => byId(S.selected);
  const yawOut = (b, lat) => { const px = -b.dirz, pz = b.dirx, s = Math.sign(lat) || 1; return Math.atan2(px * s, pz * s); };

  function mountObject(b, sensorId) {
    const w = b.world, m = mountPoint(w, sensorId), g = new THREE.Group(), y0 = deckY(w) + (m.kind === 'post' ? 0.93 : m.kind === 'mast' ? 0.93 : 0);
    const bracket = bracketModel(m.kind, m.kind === 'post' || m.kind === 'mast' ? y0 : m.mount.y, m.mount.y); bracket.position.set(0, m.kind === 'post' || m.kind === 'mast' ? y0 - m.mount.y : 0, 0); g.add(bracket);
    const s = sensorModel(sensorId); g.add(s); g.userData.sensor = s;
    g.position.set(m.mount.x, m.mount.y, m.mount.z); g.rotation.y = yawOut(w, m.lat); root.add(g); objs.set(`${b.id}.${sensorId}`, g); return g;
  }
  for (const b of bridges) for (const id of Object.keys(b.installed)) if (SENSOR_BY_ID[id]) mountObject(b, id); // restore after a reload

  const spark = (x, y, z, color) => { const r = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.32, 20), new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false })); r.position.set(x, y, z); r.rotation.x = -Math.PI / 2; root.add(r); anims.push({ kind: 'spark', obj: r, t: 0, dur: 0.7 }); };

  // the DCU sensor case, beside the selected bridge
  const kit = caseModel(); kit.visible = false; root.add(kit);
  /** the case stands 3 m beyond the end of the bridge that faces the control room, off the roadway */
  const casePos = (b) => { const w = b.world, side = Math.sign((HALL.front.x - w.x) * w.dirx + (HALL.front.z - w.z) * w.dirz) || 1, p = at(w, side * (0.5 + 3 / w.length), w.width / 2 + 1.8); return { x: p.x, z: p.z, y: heightAt(p.x, p.z) }; };
  function placeCase() {
    const b = sel(); if (!b) { kit.visible = false; return; }
    const c = casePos(b); kit.position.set(c.x, c.y, c.z); kit.rotation.y = Math.atan2(-b.world.dirz, b.world.dirx) + Math.PI / 2; kit.visible = false;   // (no free kit beside the bridge any more)
    const taken = !!S.kitTaken[b.id]; kit.userData.lid.rotation.x = taken ? -1.9 : 0; for (let k = 0; k < 6; k++) { const m = kit.getObjectByName(`kit${k}`); m.visible = false; }
  }

  // placement indicator for the instrument in the player's hand: ring on the deck, a beam to the mounting point, a ghost instrument there
  const guide = new THREE.Group(); guide.visible = false; root.add(guide);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.35, 28), new THREE.MeshBasicMaterial({ color: 0x58d8ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; guide.add(ring);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 6), new THREE.MeshBasicMaterial({ color: 0x58d8ff, transparent: true, opacity: 0.6, depthWrite: false })); guide.add(beam);
  let ghost = null;
  const navBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 70, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0x58d8ff, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })); navBeam.visible = false; root.add(navBeam);
  const navRing = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.9, 32), new THREE.MeshBasicMaterial({ color: 0x58d8ff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false })); navRing.rotation.x = -Math.PI / 2; navRing.visible = false; root.add(navRing);

  // the structural colour overlay shown after an assessment
  const overlay = new THREE.Group(); root.add(overlay);
  function showOverlay(b, a) {
    overlay.clear(); if (!b || !a?.ready) return;
    for (const c of a.comps) { const def = COMPONENTS.find((q) => q.id === c.id), bx = componentBox(b.world, def), m = overlayBox(SEV_COLOR[c.severity]); m.position.set(bx.x, bx.y, bx.z); m.scale.set(bx.sx, bx.sy, bx.sz); m.rotation.y = bx.ry; overlay.add(m); }
  }

  // ---------------------------------------------------------------- the control room: live monitor, printer, light
  const mon = HALL.monitor; let screen = null, screenCtx = null, screenTex = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 410; screenCtx = c.getContext('2d'); screenTex = new THREE.CanvasTexture(c); screenTex.colorSpace = THREE.SRGBColorSpace;
    screen = new THREE.Mesh(new THREE.PlaneGeometry(mon.w, mon.h), new THREE.MeshBasicMaterial({ map: screenTex })); screen.position.set(mon.x, mon.y, mon.z); screen.rotation.y = Math.PI; root.add(screen);
  }
  const hallLight = new THREE.PointLight(0xe8f2ff, 220, 34, 1.5); hallLight.position.set(HALL.light.x, HALL.light.y, HALL.light.z); root.add(hallLight);
  const hallLight2 = new THREE.PointLight(0x9fd8ff, 70, 22, 1.6); hallLight2.position.set(HALL.cx, HALL.light.y - 2.2, 171.5); root.add(hallLight2);
  const sheet = paperModel(); sheet.visible = false; root.add(sheet);
  const sheetAt = (x) => { sheet.position.set(x, HALL.printer.y + 0.1, HALL.printer.z); sheet.rotation.set(-Math.PI / 2, 0, Math.PI / 2); };
  let screenT = 0;
  function drawScreen() {
    if (!screenCtx) return; const g = screenCtx, W = 1024, H = 410;
    g.fillStyle = '#071018'; g.fillRect(0, 0, W, H); g.fillStyle = '#0d2233'; g.fillRect(0, 0, W, 44);
    g.fillStyle = '#62d9ff'; g.font = 'bold 24px sans-serif'; g.textAlign = 'left'; g.fillText('SHMS  -  CITY BRIDGE NETWORK', 16, 30); g.textAlign = 'right'; g.fillStyle = '#9fb3c4'; g.font = '16px monospace'; g.fillText(`T+${Math.floor(S.clock / 60)}:${String(Math.floor(S.clock % 60)).padStart(2, '0')}`, W - 16, 28);
    g.textAlign = 'left'; g.font = '15px monospace'; const per = Math.ceil(bridges.length / 2);
    bridges.forEach((b, i) => {
      const col = Math.floor(i / per), row = i % per, x = 16 + col * 506, y = 70 + row * 40, st = bridgeStatus(b), a = isMonitored(b) ? assess(b, S.clock) : null, lvl = a?.ready ? a.level : null;
      g.fillStyle = b.id === S.selected ? '#12384f' : '#0b1c28'; g.fillRect(x, y - 20, 490, 34);
      g.fillStyle = lvl ? LEVEL_COLOR[lvl] : '#4a5a68'; g.fillRect(x, y - 20, 8, 34);
      g.fillStyle = '#e6eef5'; g.fillText(`${b.id}  ${b.name}`, x + 18, y + 2); g.fillStyle = '#9fb3c4'; g.textAlign = 'right'; g.fillText(`${st}${lvl ? '  ' + lvl : ''}`, x + 480, y + 2); g.textAlign = 'left';
    });
    g.fillStyle = '#62d9ff'; g.font = '14px monospace'; g.fillText(S.selected ? `SELECTED: ${byId(S.selected).name}` : 'SELECT A BRIDGE AT THE CONSOLE', 16, H - 12);
    screenTex.needsUpdate = true;
  }

  // ---------------------------------------------------------------- the City Council representative
  const rep = new Puppet('official', propMat, 3); rep.root.visible = false; scene.add(rep.root);
  const repPaper = paperModel(); repPaper.visible = false; rep.armR.add(repPaper); repPaper.position.set(0.02, -0.55, 0.1); repPaper.rotation.set(0.3, 0, 0);
  const R = { x: 0, z: 0, y: 0, h: 0, active: false, path: [], leaving: false, fade: 0, anim: 'idle' };
  const placeRep = () => { rep.place(R.x, R.y, R.z, R.h); rep.root.scale.setScalar(Math.max(0.01, R.fade)); rep.root.visible = R.active && R.fade > 0.02; };
  function repSpawn(x, z, y, path) { Object.assign(R, { x, z, y: y ?? heightAt(x, z), active: true, path: path ?? [], leaving: false, fade: 0.01 }); R.h = Math.atan2(-(x - player.pos.x), -(z - player.pos.z)) + Math.PI; placeRep(); }
  function repWalk(dt, tx, tz, speed = REP_SPEED) {
    const dx = tx - R.x, dz = tz - R.z, d = Math.hypot(dx, dz); if (d < 0.05) return 0;
    const step = Math.min(d, speed * dt); R.x += (dx / d) * step; R.z += (dz / d) * step; R.y += ((col?.surfaceY ? (col.surfaceY(R.x, R.z, player.pos.y + 6) ?? heightAt(R.x, R.z)) : heightAt(R.x, R.z)) - R.y) * Math.min(1, dt * 8);
    let e = Math.atan2(dx, dz) - R.h; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI; R.h += e * Math.min(1, dt * 7); return d - step;
  }
  const freeSpot = () => findSpot(player, col, { inside: HALL.inside });
  const repDistance = () => Math.hypot(R.x - player.pos.x, R.z - player.pos.z);
  const faceTo = (x, z, dt) => { let e = Math.atan2(x - R.x, z - R.z) - R.h; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI; R.h += e * Math.min(1, dt * 8); };

  function updateRep(dt) {
    const c = S.council, b = byId(c.bridgeId);
    if (c.phase === 'inbound' && !R.active && S.clock >= c.spawnAt) { const s = HALL.spawn; repSpawn(s.x, s.z, heightAt(s.x, s.z), [[HALL.front.x, HALL.front.z], [HALL.door.x, HALL.door.z + 1.4]]); }
    if (c.phase === 'filed' && S.clock - c.fileAt >= FOLLOW_UP && !R.active) {
      const p = freeSpot(); if (p) { c.phase = 'followup'; repSpawn(p.x, p.z, p.y, []); notify(store, 'The City Council representative is looking for you', 'info'); save(); }
    }
    if (!R.active) { placeRep(); return; }
    R.fade = Math.min(1, R.fade + dt * (R.leaving ? -0.5 : 2.2)); if (R.leaving && R.fade <= 0.05) { R.active = false; R.leaving = false; repPaper.visible = false; placeRep(); return; }
    let anim = 'idle';
    if (R.leaving) { const w = R.path[0]; if (w) { if (repWalk(dt, w[0], w[1]) < 0.3) R.path.shift(); anim = 'walk'; } else R.fade -= dt * 0.8; }
    else if (R.path.length) { const w = R.path[0]; if (repWalk(dt, w[0], w[1]) < 0.4) R.path.shift(); anim = 'walk'; }
    else if (c.phase === 'inbound' || c.phase === 'followup') {
      const d = repDistance();
      if (d > 1.9) { repWalk(dt, player.pos.x, player.pos.z); anim = 'walk'; }
      else { faceTo(player.pos.x, player.pos.z, dt); if (c.phase === 'inbound' && !R.arrived) { R.arrived = true; notify(store, 'City Council representative has arrived', 'ok'); } }
    }
    rep.animate(dt, anim, anim === 'walk' ? 1.2 : 0); placeRep();
  }
  function repLeave() { R.leaving = true; const s = HALL.spawn; R.path = HALL.inside(R.x, R.z) ? [[HALL.door.x, HALL.door.z + 1.2], [HALL.front.x, HALL.front.z], [s.x, s.z]] : [[R.x + (R.x - player.pos.x) * 3, R.z + (R.z - player.pos.z) * 3]]; }

  // ---------------------------------------------------------------- dialogue
  const say = (speaker, lines, onClose) => { S.dialog = { speaker, lines, i: 0, onClose }; publish(true); };
  S.advance = () => { const d = S.dialog; if (!d) return false; if (d.i < d.lines.length - 1) { d.i++; publish(true); return true; } S.dialog = null; d.onClose?.(); publish(true); return true; };

  // ---------------------------------------------------------------- held items
  function hold(item) {
    S.held = item;
    let model = null;
    if (item === 'report') { const lvl = sel()?.report?.level; model = paperModel(lvl, LEVEL_COLOR[lvl] ?? '#4fd36b'); model.scale.setScalar(1.2); }
    else if (item) { model = sensorModel(item); model.scale.setScalar(1.5); }
    player.char?.setHeld?.(model);
    if (item && player.equipped === false) player.char?.setEquipped?.(false);
    refreshGuide(); publish(true);
  }
  S.stow = () => { if (!S.held) return; if (S.held === 'report') notify(store, 'Report tucked under your arm', 'info'); S.held = null; player.char?.setHeld?.(null); refreshGuide(); publish(true); };
  S.pick = (id) => {
    if (typeof id === 'number') id = SENSORS[id - 1]?.id;
    if (!id || !SENSOR_BY_ID[id]) return;
    if (S.held === id) return S.stow();
    if (!S.inventory.includes(id)) return notify(store, `${SENSOR_BY_ID[id].name} is not in stock: buy it at the SHMS monitor (SENSOR STORE)`, 'warn');
    if (!S.selected) return notify(store, 'Select a bridge at the control room monitor first', 'warn');
    hold(id); notify(store, `${SENSOR_BY_ID[id].name} in hand: go to the highlighted point and press I`, 'info');
  };
  function refreshGuide() {
    const b = sel(), id = S.held && SENSOR_BY_ID[S.held] ? S.held : null;
    guide.visible = !!(b && id); if (ghost) { guide.remove(ghost); ghost = null; }
    if (!guide.visible) return;
    const m = mountPoint(b.world, id); ghost = sensorModel(id); ghost.traverse((o) => { if (o.material) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.55; } }); ghost.position.set(m.mount.x, m.mount.y, m.mount.z); guide.add(ghost);
    ring.position.set(m.stand.x, m.stand.y + 0.07, m.stand.z);
    const a = new THREE.Vector3(m.stand.x, m.stand.y, m.stand.z), c = new THREE.Vector3(m.mount.x, m.mount.y, m.mount.z), mid = a.clone().add(c).multiplyScalar(0.5);
    beam.position.copy(mid); beam.scale.set(1, Math.max(0.1, a.distanceTo(c)), 1); beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.clone().sub(a).normalize());
  }

  // ---------------------------------------------------------------- actions
  S.openPanel = () => { S.panel = true; publish(true); };
  S.closePanel = () => { S.panel = false; publish(true); };
  S.select = (id) => { const b = byId(id); if (!b) return null; S.selected = id; placeCase(); refreshGuide(); overlay.clear(); if (b.report) showOverlay(b, assess(b, b.report.at)); notify(store, `${b.name} selected`, 'ok'); save(); publish(true); return b; };
  S.navigate = (id) => { const b = S.select(id); if (!b) return; S.goal = true; S.panel = false; notify(store, `Navigation set: ${b.name}. Collect the DCU sensor kit at the bridge`, 'ok'); save(); publish(true); };
  S.cancelNav = () => { S.goal = false; publish(true); };
  S.collect = () => notify(store, 'Sensors are bought at the SHMS Control Room monitor (SENSOR STORE tab)', 'info');
  /** buy `qty` sensors of one type from the shop: the wallet pays the configured price, the cap is N per type */
  S.buy = (type, qty = 1, bridgeId = null) => {
    if (!S.wallet) return { ok: false, reason: 'No wallet.' };
    const r = SH.buy(S.shop, type, qty, N(), S.wallet.cash(), S.clock); if (!r.ok) { notify(store, r.reason, 'warn'); return r; }
    S.wallet.spend(r.cost, `SHMS sensors: ${qty} x ${SENSOR_BY_ID[type].name}`); syncInv();
    notify(store, `PURCHASED ${qty} x ${SENSOR_BY_ID[type].short} ($${r.cost})`, 'ok'); S.events?.({ type: 'purchase', types: [type], cost: r.cost, units: r.units, bridgeId }); save(); publish(true); return r;
  };
  /** buy exactly what a bridge still lacks (instruments already installed there, or already in stock, are not bought again) */
  S.buyMissing = (bridgeId = S.selected) => {
    const b = byId(bridgeId); if (!b) return { ok: false, reason: 'Select a bridge first.' };
    const need = SH.toBuy(S.shop, b.installed); if (!need.length) { notify(store, 'Nothing to buy: every missing sensor is already in stock', 'info'); return { ok: true, cost: 0, units: [] }; }
    const r = SH.buyKit(S.shop, need, N(), S.wallet?.cash?.() ?? 0, S.clock); if (!r.ok) { notify(store, r.reason, 'warn'); return r; }
    S.wallet.spend(r.cost, `SHMS sensors for ${b.name}: ${need.length} missing`); syncInv();
    notify(store, `PURCHASED ${need.length} MISSING SENSOR${need.length > 1 ? 'S' : ''} FOR ${b.name} ($${r.cost})`, 'ok'); S.events?.({ type: 'purchase', types: need, cost: r.cost, units: r.units, bridgeId: b.id }); save(); publish(true); return r;
  };
  S.install = () => {
    const b = sel(), id = S.held && SENSOR_BY_ID[S.held] ? S.held : null;
    if (!b || !id) return false;
    const m = mountPoint(b.world, id), d = Math.hypot(player.pos.x - m.stand.x, player.pos.z - m.stand.z);
    if (d > REACH || Math.abs(player.pos.y - m.stand.y) > 3.5) { notify(store, `Move to the highlighted installation point (${Math.round(d)} m away)`, 'warn'); return false; }
    const unit = SH.install(S.shop, id, b.id, S.clock); if (!unit) { notify(store, `${SENSOR_BY_ID[id].name} is not in stock`, 'warn'); return false; }
    syncInv(); S.held = null; player.char?.setHeld?.(null); guide.visible = false;
    const model = sensorModel(id), from = new THREE.Vector3(player.pos.x + Math.sin(player.facing) * 0.5, player.pos.y + 1.2, player.pos.z + Math.cos(player.facing) * 0.5);
    root.add(model); model.position.copy(from);
    anims.push({ kind: 'install', obj: model, from, to: new THREE.Vector3(m.mount.x, m.mount.y, m.mount.z), t: 0, dur: 0.9, bridge: b.id, sensor: id, unit: unit.id });
    publish(true); return true;
  };
  function finishInstall(a) {
    const b = byId(a.bridge), id = a.sensor; root.remove(a.obj); b.installed[id] = { t: S.clock, mount: mountPoint(b.world, id).mount, unit: a.unit ?? null };
    const g = mountObject(b, id); spark(g.position.x, g.position.y + 0.2, g.position.z, SENSOR_BY_ID[id].hex);
    const n = Object.keys(b.installed).length;
    notify(store, `${SENSOR_BY_ID[id].name} INSTALLED SUCCESSFULLY (${n}/6)`, 'ok');
    if (n === 6) { notify(store, `${b.name}: all six sensors installed. Return to the SHMS Control Room`, 'ok'); S.goal = true; }
    save(); publish(true);
  }
  S.generate = () => {
    const b = sel(); if (!b || !isMonitored(b)) return null;
    const rp = buildReport(b, S.clock, b.reports + 1, S.contractMeta?.(b.id) ?? null); if (!rp) { notify(store, 'Not enough monitoring data yet: wait a few seconds', 'warn'); return null; }
    b.reports++; b.report = rp; showOverlay(b, assess(b, rp.at)); notify(store, `SHMS report ${rp.id} generated: threat level ${rp.level}`, 'ok'); save(); publish(true); return rp;
  };
  S.print = () => {
    const b = sel(); if (!b?.report) return notify(store, 'Generate the report first', 'warn');
    if (!HALL.inside(player.pos.x, player.pos.z, -2)) return notify(store, 'The printer is in the control room', 'warn');
    if (S.paper.state === 'printing') return;
    S.paper = { state: 'printing', bridgeId: b.id, t: 0 }; sheet.visible = true; sheetAt(HALL.printer.x + 0.1); notify(store, 'Printer active: printing the SHMS report', 'ok'); save(); publish(true);
  };
  S.collectReport = () => {
    if (S.paper.state !== 'tray') return false; if (Math.hypot(player.pos.x - HALL.printer.x, player.pos.z - HALL.printer.z) > REACH) { notify(store, 'Go to the printer to collect the report', 'warn'); return false; }
    S.paper.state = 'carried'; sheet.visible = false; hold('report'); notify(store, 'Report collected: hand it to the City Council representative', 'ok'); save(); publish(true); return true;
  };
  S.contact = () => {
    const b = byId(S.paper.bridgeId); if (!b?.report || !['tray', 'carried'].includes(S.paper.state)) return notify(store, 'Print the report first', 'warn');
    if (S.council.phase !== 'idle' && S.council.phase !== 'done') return notify(store, 'A council visit is already under way', 'warn');
    R.arrived = false; S.council = { phase: 'inbound', bridgeId: b.id, fileAt: 0, spawnAt: S.clock + 4 }; S.panel = false; notify(store, 'City Council has been contacted: a representative is on the way', 'ok'); save(); publish(true);
  };
  S.handover = () => {
    const c = S.council, b = byId(c.bridgeId); if (c.phase !== 'inbound' || !R.active || repDistance() > 3.2) return false;
    if (S.paper.state !== 'carried') { notify(store, 'Collect the printed report from the printer first', 'warn'); return false; }
    S.held = null; player.char?.setHeld?.(null); repPaper.visible = true; S.paper = { state: 'submitted', bridgeId: b.id, t: 0 }; c.contractId = b.report.contract ?? null;
    b.report.submitted = true; b.submittedAt = S.clock; b.maintenance = 'REQUESTED'; c.phase = 'filed'; c.fileAt = S.clock; overlay.clear();
    say('CITY COUNCIL', [`Thank you. I have your SHMS report for ${b.name}${b.report.cityName ? ` (${b.report.cityName})` : ''}: threat level ${b.report.level}.`, b.report.contract ? `This is for contract ${b.report.contract}${b.report.mayor ? ` with Mayor ${b.report.mayor}` : ''}. I will file it and request the maintenance team. We will be in touch.` : 'I will file it and request the maintenance team. We will be in touch.'], () => { repLeave(); });
    notify(store, 'Report submitted to the City Council', 'ok'); save(); publish(true); return true;
  };
  S.talk = () => {
    const c = S.council, b = byId(c.bridgeId); if (c.phase !== 'followup' || !R.active || repDistance() > 3.2) return false;
    say('CITY COUNCIL', [`Your structural health monitoring report for ${b.name}${b.report?.cityName ? ` (${b.report.cityName})` : ''} has been reviewed. The maintenance team has completed the required corrective work on the bridge.`, `The identified issues have been addressed, and the bridge has been cleared for normal use.${(c.contractId ?? b.report?.contract) ? ` Execution is confirmed for contract ${c.contractId ?? b.report.contract}.` : ''}`], () => {
      b.maintenance = 'COMPLETED'; b.repairedAt = S.clock; c.phase = 'done'; S.paper = { state: 'none', bridgeId: null, t: 0 }; overlay.clear();
      notify(store, `${b.name}: maintenance complete, cleared for normal use`, 'ok'); repLeave(); save(); publish(true);
    });
    return true;
  };

  // ---------------------------------------------------------------- what the I key does here and now
  function nearest() {
    const b = sel(), px = player.pos.x, pz = player.pos.z, out = [];
    if (S.dialog) return { id: 'dialog', text: 'CONTINUE' };
    if (HALL.inside(px, pz) && Math.hypot(px - HALL.use.x, pz - HALL.use.z) < HALL.use.r) out.push({ d: 2, id: 'monitor', text: 'USE SHMS MONITOR' });
    if (S.paper.state === 'tray' && Math.hypot(px - HALL.printer.x, pz - HALL.printer.z) < REACH) out.push({ d: 0, id: 'report', text: 'COLLECT PRINTED REPORT' });
    if (R.active && !R.leaving && repDistance() < 3.2) { if (S.council.phase === 'followup') out.push({ d: 0, id: 'talk', text: 'SPEAK TO CITY COUNCIL REPRESENTATIVE' }); else if (S.council.phase === 'inbound') out.push({ d: 0, id: 'handover', text: S.paper.state === 'carried' ? 'HAND OVER SHMS REPORT' : 'COLLECT THE PRINTED REPORT FIRST' }); }
    if (b && S.held && SENSOR_BY_ID[S.held]) { const m = mountPoint(b.world, S.held); const d = Math.hypot(px - m.stand.x, pz - m.stand.z); if (d < REACH && Math.abs(player.pos.y - m.stand.y) < 3.5) out.push({ d: 0, id: 'install', text: `INSTALL ${SENSOR_BY_ID[S.held].name}` }); }
    return out.sort((a, c) => a.d - c.d)[0] ?? null;
  }
  S.interact = () => {
    const n = nearest(); if (!n || player.car || player.drone) return false;
    ({ dialog: S.advance, monitor: S.openPanel, report: S.collectReport, talk: S.talk, handover: S.handover, kit: S.collect, install: S.install })[n.id]?.();
    return true;
  };

  // ---------------------------------------------------------------- where to go next (the navigation marker)
  function goal() {
    const b = sel(); if (!b || !S.goal) return null;
    const w = b.world, c = { x: w.x, z: w.z, y: deckY(w) };
    if (isMonitored(b)) return b.report || HALL.inside(player.pos.x, player.pos.z) ? null : { label: 'RETURN TO SHMS CONTROL ROOM', name: 'SHMS CONTROL ROOM', x: HALL.front.x, z: HALL.front.z, y: heightAt(HALL.front.x, HALL.front.z) };
    if (S.held && SENSOR_BY_ID[S.held]) { const m = mountPoint(w, S.held); return { label: `INSTALL ${SENSOR_BY_ID[S.held].short}`, name: b.name, x: m.stand.x, z: m.stand.z, y: m.stand.y }; }
    const far = Math.hypot(player.pos.x - w.x, player.pos.z - w.z) > 40;
    if (far) return { label: b.name, name: b.name, x: c.x, z: c.z, y: c.y };
    if (!S.inventory.length) return { label: 'BUY SENSORS AT THE SHMS MONITOR', name: 'SHMS CONTROL ROOM', x: HALL.front.x, z: HALL.front.z, y: heightAt(HALL.front.x, HALL.front.z) };
    return { label: S.inventory.length ? 'TAKE A SENSOR (1-6)' : b.name, name: b.name, x: c.x, z: c.z, y: c.y };
  }

  // ---------------------------------------------------------------- publishing to the UI
  const brief = (b) => { const a = isMonitored(b) ? assess(b, S.clock) : null; return { id: b.id, name: b.name, region: b.region, city: b.city, type: b.type, contract: S.contractOf?.(b.id) ?? null, x: b.world.x, z: b.world.z, dirx: b.world.dirx, dirz: b.world.dirz, length: b.world.length, width: b.world.width, deckY: deckY(b.world), status: bridgeStatus(b), level: a?.ready ? a.level : null, installed: Object.keys(b.installed), monitored: isMonitored(b), maintenance: b.maintenance, report: b.report ? { id: b.report.id, level: b.report.level, submitted: b.report.submitted } : null }; };
  const detail = (b) => {
    const sensors = SENSORS.map((s) => { const inst = b.installed[s.id], ser = seriesFor(b, s.id, S.clock, 90); return { id: s.id, installed: !!inst, mount: inst?.mount ?? null, series: ser, latest: ser.at(-1) ?? (inst ? { t: S.clock, ...readSensor(b, s.id, S.clock) } : null) }; });
    return { id: b.id, sensors, assessment: isMonitored(b) ? assess(b, S.clock) : null, report: b.report, repairedAt: b.repairedAt, submittedAt: b.submittedAt };
  };
  let lastPub = -1;
  function publish(force = false) {
    if (!force && S.clock - lastPub < 0.25) return; lastPub = S.clock;
    const b = sel(), g = goal();
    S.nav = g ? { ...g, dist: Math.hypot(player.pos.x - g.x, player.pos.z - g.z) } : null;
    store.set({ shms: { open: S.panel, room: { x: HALL.cx, z: HALL.cz }, clock: S.clock, selected: S.selected, bridges: bridges.map(brief), shop: shopView(), detail: S.panel && b ? detail(b) : null, inventory: S.inventory.slice(), held: S.held, kitTaken: { ...S.kitTaken }, paper: { ...S.paper }, council: { phase: S.council.phase, bridgeId: S.council.bridgeId, busy: !['idle', 'done'].includes(S.council.phase), since: S.council.fileAt, followIn: S.council.phase === 'filed' ? Math.max(0, FOLLOW_UP - (S.clock - S.council.fileAt)) : null }, dialog: S.dialog ? { speaker: S.dialog.speaker, text: S.dialog.lines[S.dialog.i], more: S.dialog.i < S.dialog.lines.length - 1 } : null, prompt: S.prompt, nav: S.nav } });
  }

  // ---------------------------------------------------------------- per frame
  let saveT = 0;
  /** the SENSOR STORE for the screen: prices, what you own, the cap, your cash, and what the selected bridge still lacks */
  function shopView() {
    const b = sel(), miss = b ? SH.missing(b.installed) : [], need = b ? SH.toBuy(S.shop, b.installed) : [];
    return { N: N(), cash: S.wallet?.cash?.() ?? 0, counts: SH.countsOf(S.shop, N()), kitPrice: SH.kitPrice(), units: S.shop.units.slice(-40), purchases: S.shop.purchases.slice(-8).reverse(),
      bridge: b ? { id: b.id, name: b.name, missing: miss, toBuy: need, cost: SH.kitPrice(need) } : null };
  }
  S.update = (dt) => {
    S.clock += dt;
    const px = player.pos.x, pz = player.pos.z, inHall = HALL.inside(px, pz, -8);
    if (HALL.inside(px, pz)) { S.visitedHall = true; const b = sel(); if (S.goal && b && isMonitored(b)) S.goal = false; } // back at the control room: the trip is done
    // flying instruments, sparks
    for (let i = anims.length - 1; i >= 0; i--) {
      const a = anims[i]; a.t += dt; const k = Math.min(1, a.t / a.dur);
      if (a.kind === 'install') { a.obj.position.lerpVectors(a.from, a.to, ease(k)); a.obj.position.y += Math.sin(k * Math.PI) * 0.5; a.obj.rotation.y += dt * 9; a.obj.scale.setScalar(1.5 - 0.5 * ease(k)); if (k >= 1) { anims.splice(i, 1); finishInstall(a); } }
      else { a.obj.scale.setScalar(1 + k * 5); a.obj.material.opacity = 1 - k; if (k >= 1) { root.remove(a.obj); anims.splice(i, 1); } }
    }
    // printer
    if (S.paper.state === 'printing') { S.paper.t += dt; const k = Math.min(1, S.paper.t / 3.2); sheet.visible = true; sheetAt(HALL.printer.x + 0.1 - 0.75 * ease(k)); if (k >= 1) { S.paper.state = 'tray'; notify(store, 'Report printed: collect it from the printer', 'ok'); save(); publish(true); } }
    // the control room screen, and the lights only while you are near the building
    hallLight.visible = hallLight2.visible = inHall || S.panel; screenT -= dt; if (screenT <= 0 && (inHall || S.panel)) { screenT = 1; drawScreen(); }
    // markers
    const g = goal(), pulse = 0.65 + 0.35 * Math.sin(S.clock * 4);
    navBeam.visible = navRing.visible = !!g && Math.hypot(px - g.x, pz - g.z) > 3;
    if (g) { navBeam.position.set(g.x, (g.y ?? 0) + 35, g.z); navRing.position.set(g.x, (g.y ?? 0) + 0.12, g.z); navRing.material.opacity = pulse; }
    if (guide.visible) { const m = mountPoint(sel().world, S.held); const near = Math.hypot(px - m.stand.x, pz - m.stand.z) < REACH; ring.material.color.setHex(near ? 0x58e07a : 0x58d8ff); beam.material.color.copy(ring.material.color); ring.material.opacity = pulse; }
    // the council
    updateRep(dt);
    // the status LEDs on installed instruments blink slowly
    for (const g2 of objs.values()) { const led = g2.userData.sensor?.userData.led; if (led) led.visible = Math.sin(S.clock * 3 + g2.position.x) > -0.3; }
    // prompt
    const n = player.car || player.drone ? null : nearest(); const text = n ? `I  ${n.text}` : null; if (text !== (S.prompt?.text ?? null)) { S.prompt = n ? { key: 'I', text: n.text, id: n.id } : null; publish(true); }
    if ((saveT -= dt) <= 0) { saveT = 8; save(); }
    publish();
  };
  S.assess = (id = S.selected) => { const b = byId(id); return b ? assess(b, S.clock) : null; };
  S.readings = (id = S.selected) => { const b = byId(id); return b ? Object.fromEntries(SENSORS.map((s) => [s.id, b.installed[s.id] ? readSensor(b, s.id, S.clock) : null])) : null; };
  S.rep = R; S.goal_ = goal; S.casePos = (id = S.selected) => { const b = byId(id); return b ? casePos(b) : null; };
  S.standOf = (id) => { const b = sel(); return b ? mountPoint(b.world, id).stand : null; }; S.mountOf = (id) => { const b = sel(); return b ? mountPoint(b.world, id).mount : null; };
  S.overlay = overlay; S.mounted = objs; S.nearest = nearest; S.save = save; S.byId = byId;
  placeCase(); if (S.selected && sel()?.report) showOverlay(sel(), assess(sel(), sel().report.at));
  if (S.paper.state === 'carried') hold('report'); if (S.paper.state === 'printing') S.paper.state = 'tray'; if (S.paper.state === 'tray') { sheet.visible = true; sheetAt(HALL.printer.x - 0.65); }
  if (S.council.phase === 'inbound') S.council.spawnAt = S.clock + 4; // a reloaded visit starts over
  publish(true); return S;
}
