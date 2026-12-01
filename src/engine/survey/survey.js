import * as THREE from 'three';
import { getGeology, HAND_DEPTH } from './geology.js';
import { Excavator, HEAL_SECONDS } from './excavator.js';
import { BoatExcavator } from './boatExcavator.js';
import { SENSORS, SENSOR_IDS, MODES, footprint, fmtValue, canMountOn } from './sensors.js';
import { Channel, TILE_M } from './grid.js';
import { detect, interpret, intensityOf, describe } from './analysis.js';
import { fuse } from './findings.js';
import { Rover, Drone } from './platforms.js';
import { createHandSensor } from './models.js';
import { DEPOSIT_MINERALS } from './minerals.js';
import { heightAt, waterLevelAt } from '../world/terrain.js';
import { TERRAIN_SIZE, WORLD_R } from '../config.js';
import { W_MIN } from './grid.js';
import { notify } from '../../ui/store.js';
import { clamp } from '../math.js';

const gauss = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); };
const brg = (dx, dz) => ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
const MAP_PX = 512; // coverage layer resolution (matches the site map canvases)
const toPx = (v) => ((v + TERRAIN_SIZE / 2) / TERRAIN_SIZE) * MAP_PX;
const ALERT_SECONDS = 16, ALERT_MIN = 28, ANALYSE_EVERY = 0.8;

/**
 * The geophysical survey system: instrument + platform configuration, data collection georeferenced to the
 * player / rover / drone, the interpolated grids, anomaly picking, saved locations, navigation targets and
 * excavation. Everything the HUD shows is pushed to the store as `survey` (~6x/s); the maps paint straight from
 * this object (render.js).
 */
export function createSurvey({ scene, world, store, player }) {
  const geo = getGeology(), col = world.physics.col;
  const S = {
    geo, store, player, world,
    sensor: null, lastSensor: null, mode: 'hand', tool: 'pick',
    channels: new Map(), battery: Object.fromEntries(SENSOR_IDS.map((id) => [id, 100])),
    tracks: [], track: null, recent: [], pts: {}, anomalies: [], fused: [], projects: [], ats: null, waypoints: [], excavations: [], finds: [], dismissed: [], inactive: [],
    target: null, alert: null, carrier: null, collecting: false, status: 'NO SENSOR', quality: 1, signal: 0, zNow: 0, last: null,
    nextId: 1, acc: 0, lastRead: null, sinceRead: 0, analyseT: 0, pubT: 0, version: 0, time: 0, droneCtl: null,
  };
  S.rover = new Rover(scene, col, geo);
  S.exc = new Excavator(scene, world.particles);
  S.boatExc = new BoatExcavator(scene, world.particles);   // the dredge boat: ore under water
  S.layer = 'surface';
  S.handDepth = HAND_DEPTH; // how deep a pickaxe reaches (deeper ore needs the excavator)
  S.drone = new Drone(scene, col);
  if (typeof document !== 'undefined') { S.cov = document.createElement('canvas'); S.cov.width = S.cov.height = MAP_PX; }
  const handModels = {};
  const beacons = new THREE.Group(); scene.add(beacons);
  const pulse = new THREE.Mesh(new THREE.RingGeometry(2.2, 3, 32), new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
  pulse.rotation.x = -Math.PI / 2; pulse.visible = false; scene.add(pulse);

  // ---------------------------------------------------------------- data channels
  /** data is kept per layer (surface / cave0 / cave1 / water) so a cave survey never mixes into the hill above it */
  S.lk = (sensor) => (S.layer === 'surface' ? sensor : `${S.layer}.${sensor}`);
  S.chan = (sensor, ch) => {
    const k = `${S.layer === 'surface' ? '' : S.layer + ':'}${sensor}.${ch}`;
    if (!S.channels.has(k)) S.channels.set(k, new Channel(sensor, ch));
    return S.channels.get(k);
  };
  S.primary = (sensor = S.sensor) => (sensor ? S.chan(sensor, SENSORS[sensor].channels[sensor === 'gamma' ? 2 : 0].id) : null);
  S.stats = (sensor, ch) => S.chan(sensor, ch).refreshStats(SENSORS[sensor].noise[ch]);

  // ---------------------------------------------------------------- configuration
  S.canMount = (sensor, mode) => canMountOn(sensor, mode);

  /** fit `sensor` to `mode` (from the equipment menu) */
  S.deploy = (sensor, mode) => {
    const sd = SENSORS[sensor];
    if (!S.canMount(sensor, mode)) { notify(store, sd.mounts ? `${sd.short} is a precision instrument: fit it to the survey rover or a plane` : `${sd.short} needs ground contact: it cannot fly on the drone`, 'warn'); return false; }
    if (player.drone && mode !== 'drone') player.exitDrone(true);
    let wet = null;
    if (mode === 'boat') {   // the survey boat is put on the nearest deep water within 40 m
      const p0 = player.pos;
      for (let r = 4; r <= 40 && !wet; r += 4) for (let k = 0; k < 16 && !wet; k++) { const a = (k * Math.PI) / 8, x = p0.x + Math.cos(a) * r, z = p0.z + Math.sin(a) * r; if (waterLevelAt(x, z) - heightAt(x, z) > 1.2) wet = [x, z, a]; }
      if (!wet) { notify(store, 'Stand within 40 m of deep water: the survey boat has to be launched on it', 'warn'); return false; }
      if (player.car && player.car === S.surveyBoat) player.exitCar(true);
      const v = player.fleet?.spawnPersonal('boat', wet[0], wet[1], wet[2]); if (!v) { notify(store, 'Leave your current vehicle first (K)', 'warn'); return false; }
      player.fleet.place(v, wet[0], wet[1], wet[2] + Math.PI / 2, waterLevelAt(wet[0], wet[1]) - 0.3);
      v.adjust = (ctl) => { ctl.throttle = clamp(ctl.throttle, -0.3, 0.3); ctl.boost = false; };   // survey speed only: about 1.6 m/s, it is not a means of travel
      S.surveyBoat = v;
    }
    S.sensor = sensor; S.lastSensor = sensor; S.mode = mode; S.recent = []; S.lastRead = null;
    const p = player.pos, fx = Math.sin(player.facing), fz = Math.cos(player.facing);
    const spot = (d) => { let x = p.x + fx * d, z = p.z + fz * d; if (heightAt(x, z) < waterLevelAt(x, z) + 0.3) { x = p.x; z = p.z; } return [x, z]; };
    if (mode === 'hand') {
      handModels[sensor] ??= createHandSensor(sensor);
      player.char.setSensorModel?.(handModels[sensor]);
      player.setTool('sensor', true);
      notify(store, `${sd.name} in hand. Walk to survey - Z map - X save - Q swap to pickaxe`, 'info');
    } else if (mode === 'boat') {
      player.char.setSensorModel?.(null); player.setTool('pick', false);
      notify(store, `${sd.short} fitted to the survey boat. Walk to it and press K, then sail lines at any speed (W/S, A/D, Shift boost): it surveys while you steer`, 'info');
    } else if (MODES[mode].plane) {
      player.char.setSensorModel?.(null);
      player.setTool('pick', false);
      notify(store, `${sd.short} fitted to the ${MODES[mode].label.toLowerCase()}. Board it at the airbase (K) and fly: it records while you are airborne`, 'info');
    } else {
      player.char.setSensorModel?.(null);
      player.setTool('pick', false);
      const plat = mode === 'rover' ? S.rover : S.drone;
      const busy = mode === 'rover' ? player.car === S.rover : player.drone;
      if (!busy && (!plat.deployed || Math.hypot(plat.x - p.x, plat.z - p.z) > 15)) {
        const [x, z] = spot(mode === 'rover' ? 4 : 3.5);
        if (mode === 'rover') S.rover.place(x, z, player.facing); else S.drone.place(x, z, player.facing);
      }
      plat.mount(sensor);
      notify(store, mode === 'rover' ? `${sd.short} mounted on the survey rover. Walk up and press K to drive it` : `${sd.short} slung under the drone. Walk up and press K to launch`, 'info');
    }
    publish(true);
    return true;
  };
  /** U menu: take the instrument off whatever carries it (readings stay; the left-hand sensor panel goes away) */
  S.unequip = () => {
    if (!S.sensor) return false;
    const name = SENSORS[S.sensor].short;
    if (S.mode === 'hand') { player.char.setSensorModel?.(null); player.setTool('pick', false); }
    else if (S.mode === 'rover') S.rover.mount(null);
    else if (S.mode === 'drone') S.drone.mount(null);
    else if (S.mode === 'boat' && player.car === S.surveyBoat) player.exitCar(true);
    S.sensor = null; S.collecting = false; S.recent = []; S.lastRead = null; S.last = null; S.signal = 0; S.status = 'NO SENSOR';
    notify(store, `${name} taken off`, 'info'); publish(true);
    return true;
  };
  S.recallDrone = () => { if (!S.drone.deployed) return; if (player.drone) player.exitDrone(true); S.drone.recall(player.pos.x, player.pos.z); notify(store, 'Drone returning to you', 'info'); };

  // ---------------------------------------------------------------- collection
  /** which hidden layer the player is in: the rock of cave 0 / 1, the lake-river-pit beds (diving), or the open surface */
  function layerNow() {
    const p = player.pos;
    for (let i = 0; i < world.caves.length; i++) { const c = world.caves[i]; if (p.y >= c.floorY - 1 && p.y <= c.floorY + c.height + 1 && c.open(p.x, p.z)) return `cave${i}`; }
    // diving, or wading over a lake / river / pit bed that is under water: those beds are their own layer (hand-dug, never by excavator)
    if (player.water === 'dive') return 'water';
    const gy = heightAt(p.x, p.z);
    return gy < waterLevelAt(p.x, p.z) - 0.1 && p.y - gy < 2.5 ? 'water' : 'surface';
  }
  S.layerNow = layerNow;
  /** the solid floor of a layer at (x, z): the cave floor, the lake / river / pit bed, or the ground */
  const floorOf = (layer, x, z) => (layer.startsWith('cave') ? world.caves[+layer.slice(4)].floorY : heightAt(x, z));

  function carrier() {
    if (!S.sensor) return null;
    if (S.mode === 'hand') {
      if (S.tool !== 'sensor' || !player.equipped || player.car || player.drone || (player.swimming && !player.diving)) return null;
      const lay = layerNow(), up = lay === 'surface' ? 0 : Math.max(0, player.pos.y - floorOf(lay, player.pos.x, player.pos.z)); // a diver above the bed holds the sensor further from the rock
      return { x: player.pos.x, z: player.pos.z, h: MODES.hand.height + up, speed: Math.hypot(player.vx, player.vz), kind: 'hand' };
    }
    if (S.mode === 'rover') return player.car === S.rover && S.rover.sensor === S.sensor ? { x: S.rover.x, z: S.rover.z, h: MODES.rover.height, speed: Math.abs(S.rover.speed), kind: 'rover' } : null;
    if (S.mode === 'boat') { const b = S.surveyBoat; return b && player.car === b && SENSORS[S.sensor].water && waterLevelAt(b.x, b.z) - heightAt(b.x, b.z) > 0.3 ? { x: b.x, z: b.z, h: 0.3, speed: Math.abs(b.speed), kind: 'boat' } : null; }
    if (MODES[S.mode].plane) { const c = player.car; return c && c.kind === S.mode && c.mode === 'driven' && c.air ? { x: c.x, z: c.z, h: Math.min(60, Math.max(0.5, c.y - heightAt(c.x, c.z))), speed: Math.abs(c.speed), kind: 'plane' } : null; }
    const d = S.drone;
    if (SENSORS[S.sensor].water && d.y > waterLevelAt(d.x, d.z) - 0.2) return null;   // an echosounder works only submerged: dive the UAV into the water (C)
    return d.possessed && d.state === 'flying' && d.sensor === S.sensor ? { x: d.x, z: d.z, h: Math.max(0.5, d.agl), speed: Math.hypot(d.vx, d.vz), kind: 'drone' } : null;
  }

  /** where the "you are here" arrow goes on the survey map: the drone, the car / rover, or the player */
  S.pose = () => {
    if (player.drone) return { x: S.drone.x, z: S.drone.z, h: S.drone.yaw };
    if (player.car) return { x: player.car.x, z: player.car.z, h: player.car.h };
    return { x: player.pos.x, z: player.pos.z, h: player.facing };
  };

  function reading(c, q) {
    const sd = SENSORS[S.sensor], md = MODES[S.mode], out = {};
    const raw = geo.measure(S.sensor, c.x, c.z, c.h, out), rad = footprint(S.sensor, S.mode, c.h);
    const nm = (1 / Math.max(0.2, q)) * (1.6 - 0.6 * sd.accuracy) * (S.mode === 'drone' || MODES[S.mode].plane ? 1.3 : 1);
    const values = {};
    let zMax = 0;
    for (const ch of sd.channels) {
      let v = sd.multi ? out[ch.id] : raw;
      if (ch.mode === 'log') v = Math.log10(Math.max(0.1, v));
      v += sd.noise[ch.id] * nm * gauss() * (S.sensor === 'gamma' ? Math.sqrt(Math.max(0.3, v) / 2) : 1);
      values[ch.id] = v;
      const chan = S.chan(S.sensor, ch.id);
      chan.splat(c.x, c.z, v, rad, q * md.quality);
      const st = chan.stats;
      if (st.n) zMax = Math.max(zMax, Math.abs(v - st.bg) / (st.sd || 1));
    }
    S.zNow = zMax; S.signal = Math.min(1, zMax / 14);
    S.last = { values, x: c.x, z: c.z, h: c.h };
    const pk = S.lk(S.sensor);
    (S.pts[pk] ??= []).push(c.x, c.z);
    if (S.pts[pk].length > 60000) S.pts[pk].splice(0, 20000);
    if (S.recent.length && (S.recent[0].sensor !== S.sensor || S.recent[0].layer !== S.layer)) S.recent = []; // the line profile belongs to one instrument
    const prev = S.recent[S.recent.length - 1], step = prev ? Math.hypot(c.x - prev.x, c.z - prev.z) : 0;
    if (!prev || step > 0.3) {
      S.recent.push({ sensor: S.sensor, layer: S.layer, x: c.x, z: c.z, s: (prev?.s ?? 0) + step, h: c.h, v: values });
      while (S.recent.length > 2 && S.recent[S.recent.length - 1].s - S.recent[0].s > 140) S.recent.shift();
    }
    if (S.cov) { const g = S.cov.getContext('2d'); g.fillStyle = sd.css + '55'; const r = Math.max(1.2, (rad / TERRAIN_SIZE) * MAP_PX * 1.6); g.fillRect(toPx(c.x) - r / 2, toPx(c.z) - r / 2, r, r); }
    S.version++;
  }

  function collect(c, dt) {
    const sd = SENSORS[S.sensor], md = MODES[S.mode];
    const ideal = sd.speed * md.speedMul;
    const q = c.speed <= ideal * 1.5 || S.mode === 'drone' || S.mode === 'boat' ? 1 :   // (a drone or boat surveys at full speed, Shift included: no data penalty)
       Math.max(0.2, (ideal * 1.5) / c.speed);
    S.quality = q;
    S.status = S.battery[S.sensor] <= 0 ? 'BATTERY FLAT' : q < 0.6 ? 'TOO FAST - DATA DEGRADED' : 'COLLECTING';
    if (S.battery[S.sensor] <= 0) { S.collecting = false; return; }
    S.collecting = true;
    S.battery[S.sensor] = Math.max(0, S.battery[S.sensor] - (sd.drain / 60) * md.drainMul * dt);
    S.acc += dt * sd.rate; S.sinceRead += dt;
    let n = 0;
    while (S.acc >= 1 && n < 4) {
      S.acc -= 1;
      const moved = S.lastRead ? Math.hypot(c.x - S.lastRead[0], c.z - S.lastRead[1]) : 99;
      if (moved < 0.3 && S.sinceRead < 1.5) continue; // standing still: don't stack hundreds of readings on one spot
      reading(c, q); S.lastRead = [c.x, c.z]; S.sinceRead = 0; n++;
    }
    // the survey track (a polyline per sensor / platform run)
    const tr = S.track;
    if (!tr || tr.sensor !== S.sensor || tr.mode !== S.mode || tr.layer !== S.layer) { S.track = { sensor: S.sensor, mode: S.mode, layer: S.layer, pts: [c.x, c.z] }; S.tracks.push(S.track); }
    else {
      const L = tr.pts.length, d = Math.hypot(c.x - tr.pts[L - 2], c.z - tr.pts[L - 1]);
      if (d > 1.2) {
        if (d > 30) { S.track = { sensor: S.sensor, mode: S.mode, layer: S.layer, pts: [c.x, c.z] }; S.tracks.push(S.track); }
        else {
          if (S.cov) { const g = S.cov.getContext('2d'); g.strokeStyle = sd.css; g.lineWidth = 1; g.beginPath(); g.moveTo(toPx(tr.pts[L - 2]), toPx(tr.pts[L - 1])); g.lineTo(toPx(c.x), toPx(c.z)); g.stroke(); }
          tr.pts.push(c.x, c.z);
        }
      }
    }
  }

  // ---------------------------------------------------------------- anomalies
  function analyse() {
    if (!S.sensor || SENSORS[S.sensor].noAnom) return;   // (a laser scan / echosounder maps the surface: it has no anomalies)
    for (const ch of SENSORS[S.sensor].channels) {
      const chan = S.chan(S.sensor, ch.id), st = chan.refreshStats(SENSORS[S.sensor].noise[ch.id]);
      for (const d of detect(chan, st)) merge(d);
    }
    for (const w of S.waypoints) if (!w.manual && w.layer === S.layer) Object.assign(w, pick(interpret(S.anomalies, w.x, w.z, 28, w.layer)));
    refuse();
  }
  // ---------------------------------------------------------------- findings (the anomalies of every instrument read together) and projects
  const covered = (sensor, x, z, layer) => {
    const pre = layer === 'surface' ? '' : `${layer}:`, ch = SENSORS[sensor].channels[sensor === 'gamma' ? 2 : 0].id, c = S.channels.get(`${pre}${sensor}.${ch}`); if (!c) return false;
    const i = Math.floor(x / 2), j = Math.floor(z / 2); let n = 0; for (let dj = -3; dj <= 3; dj += 3) for (let di = -3; di <= 3; di += 3) n += c.support(i + di, j + dj); return n >= 2;
  };
  function refuse() { S.fused = fuse(S.anomalies, covered, S.fused, () => S.nextId++); S.version++; }
  S.findingById = (id) => S.fused.find((f) => f.id === id) ?? null;
  const prjOf = (id) => S.projects.find((p) => p.id === id) ?? null;
  const nextPrj = () => { let n = 1; while (S.projects.some((p) => p.id === `PRJ-${n}`)) n++; return `PRJ-${n}`; };
  S.newProject = (name) => { const id = nextPrj(); const p = { id, name: name || id, items: [], sentAt: null }; S.projects.push(p); publish(true); return p; };
  /** a finding (never a bare anomaly) goes into a project; `to` = a project id, or 'new'. The item keeps its own copy, so a reshuffle never takes it away. */
  S.saveFinding = (fid, to) => {
    const f = S.findingById(fid); if (!f) return null;
    const p = to === 'new' || !prjOf(to) ? S.newProject() : prjOf(to);
    for (const q of S.projects) { const k = q.items.findIndex((it) => it.fid === fid); if (k >= 0) { const [it] = q.items.splice(k, 1); p.items.push(it); notify(store, `Moved to ${p.name}`, 'info'); publish(true); return it; } }
    const body = f.layer === 'surface' ? geo.protectNear(f.x, f.z, f.layer, 24) : null, dep = body?.kind === 'deposit' ? geo.exportFeature(body) : null;
    const it = { id: S.nextId++, fid, label: f.title, x: f.x, z: f.z, layer: f.layer, sensors: f.sensors.slice(), level: f.level, targets: f.targets.slice(), candidates: f.candidates.map((c) => c.name), confidence: f.confidence, depth: f.depth, dep, map: f.x > 10000 ? 2 : 1, note: '' };
    p.items.push(it); notify(store, `Finding saved to ${p.name}`, 'ok'); publish(true); return it;
  };
  S.moveItem = (itemId, to) => { for (const q of S.projects) { const k = q.items.findIndex((it) => it.id === itemId); if (k < 0) continue; const dst = to === 'new' ? S.newProject() : prjOf(to); if (!dst || dst === q) return; dst.items.push(q.items.splice(k, 1)[0]); publish(true); return; } };
  S.editItem = (itemId, patch) => { for (const q of S.projects) { const it = q.items.find((i) => i.id === itemId); if (it) { if (typeof patch.label === 'string') it.label = patch.label.slice(0, 60); if (typeof patch.note === 'string') it.note = patch.note.slice(0, 120); publish(true); return; } } };
  S.removeItem = (itemId) => { for (const q of S.projects) { const k = q.items.findIndex((i) => i.id === itemId); if (k >= 0) { q.items.splice(k, 1); publish(true); return; } } };
  S.renameProject = (id, name) => { const p = prjOf(id); if (p && name.trim()) { p.name = name.trim().slice(0, 24); publish(true); } };
  S.removeProject = (id) => { const k = S.projects.findIndex((p) => p.id === id); if (k >= 0) { S.projects.splice(k, 1); publish(true); } };
  /** hand a project's locations to ATS Mining as an excavation report (CAT picks it up at the ATS office) */
  S.sendProject = (id) => {
    const p = prjOf(id); if (!p) return null;
    const r = S.ats?.registerProject?.(p); if (!r) { notify(store, 'ATS Mining cannot take this project: it has no excavatable ore yet', 'warn'); return null; }
    p.sentAt = S.time; p.reportId = r.id; notify(store, `${p.name} sent to ATS Mining: see CAT at the ATS office`, 'ok'); publish(true); return r;
  };

  const pick = (it) => ({ title: it.title, text: it.text, confidence: it.confidence, sensors: it.sensors, targets: it.targets });

  function merge(d) {
    const ex = S.anomalies.find((a) => a.layer === S.layer && a.sensor === d.sensor && a.ch === d.ch && a.sign === d.sign && Math.hypot(a.x - d.x, a.z - d.z) < 14);
    const desc = describe(d.sensor, d.ch, d.sign, d.zscore, d.elong);
    if (ex) {
      if (d.zscore >= ex.zscore * 0.85) Object.assign(ex, { x: d.x, z: d.z, peak: d.peak, area: Math.max(ex.area, d.area), elong: d.elong, depth: d.depth });
      ex.zscore = Math.max(ex.zscore, d.zscore); ex.intensity = intensityOf(ex.zscore); Object.assign(ex, desc);
      return;
    }
    if (S.inactive.some((q) => q.layer === S.layer && Math.hypot(q.x - d.x, q.z - d.z) < 22)) return;
    const a = { id: S.nextId++, ...d, ...desc, layer: S.layer, intensity: intensityOf(d.zscore), mode: S.mode, time: S.time, saved: false, status: 'active' };
    a.featureId = geo.protectNear(d.x, d.z, S.layer, 22)?.id ?? null; // detected: whatever is really there now stays there (deposit registry)
    S.anomalies.push(a);
    if (a.intensity >= ALERT_MIN && (!S.alert || a.intensity > S.alert.intensity)) {
      S.alert = { id: a.id, t: ALERT_SECONDS };
      notify(store, `${a.title} (${a.intensity}%)`, 'warn');
    }
  }

  S.skipAlert = () => { S.alert = null; publish(true); };
  // ---------------------------------------------------------------- how much of each layer is mapped, per sensor (the world coverage map)
  const areas = {};
  /** area (m2) of ground that can be surveyed in a layer: dry land, the floor of a cave, or the beds under water */
  S.areaOf = (layer) => {
    if (areas[layer] !== undefined) return areas[layer];
    let a = 0;
    if (layer.startsWith('cave')) { for (const r of world.caves[+layer.slice(4)].floors) a += 4 * r.hx * r.hz; }
    else for (let x = -WORLD_R + 6; x < WORLD_R; x += 12) for (let z = -WORLD_R + 6; z < WORLD_R; z += 12) {
      if (Math.hypot(x, z) > WORLD_R - 30) continue;
      const h = heightAt(x, z), w = waterLevelAt(x, z);
      if (layer === 'water' ? h < w - 1.0 : h >= w + 0.3) a += 144;
    }
    return (areas[layer] = a);
  };
  const covCache = { key: '', value: null };
  /** { area, sensors: { id: { m2, pct } }, union: { m2, pct } } for a layer (cached until the data changes) */
  S.coverage = (layer) => {
    const key = `${layer}:${S.version}`;
    if (covCache.key === key) return covCache.value;
    const area = S.areaOf(layer), prefix = layer === 'surface' ? '' : `${layer}:`, masks = new Map(), sensors = {};
    for (const id of SENSOR_IDS) {
      const chan = S.channels.get(`${prefix}${id}.${SENSORS[id].channels[id === 'gamma' ? 2 : 0].id}`);
      let m2 = 0;
      if (chan) for (const t of chan.tiles.values()) {
        m2 += t.covered * 4;
        const k = t.tx * 65536 + t.tz; let m = masks.get(k); if (!m) masks.set(k, (m = new Uint8Array(t.ws.length)));
        for (let i = 0; i < m.length; i++) if (t.ws[i] >= W_MIN) m[i] = 1;
      }
      sensors[id] = { m2, pct: area ? (100 * m2) / area : 0 };
    }
    let u = 0; for (const m of masks.values()) for (let i = 0; i < m.length; i++) u += m[i] * 4;
    covCache.key = key; covCache.value = { area, sensors, union: { m2: u, pct: area ? (100 * u) / area : 0 } };
    return covCache.value;
  };

  /** A reshuffle invalidates unprotected readings, but saved / resolved world targets keep their real deposits. */
  S.onReshuffle = () => {
    S.channels.clear(); S.anomalies = S.anomalies.filter((a) => a.saved || (a.featureId != null && geo.protected.has(a.featureId))); S.tracks = []; S.track = null; S.recent = []; S.pts = {}; S.alert = null; S.last = null; S.lastRead = null;
    S.target = S.waypoints.some((w) => w.id === S.target && w.status === 'active') ? S.target : null;
    S.alert = null;
    const keep = S.exc.busy ? S.exc.site : null; // (a job in progress finishes on the ore it was sent for)
    for (const e of S.excavations) if (e !== keep && e.mesh) scene.remove(e.mesh);
    S.excavations = keep ? [keep] : [];
    if (S.cov) S.cov.getContext('2d').clearRect(0, 0, S.cov.width, S.cov.height);
    S.version++; publish(true);
  };
  /** X: save the alerted anomaly, else the nearest one, else drop a manual marker */
  S.saveAlert = () => {
    if (S.alert) return S.saveAnomaly(S.alert.id);
    const c = S.carrier ?? { x: player.pos.x, z: player.pos.z };
    const near = S.anomalies.filter((a) => a.layer === S.layer && !a.saved && Math.hypot(a.x - c.x, a.z - c.z) < 35).sort((a, b) => b.intensity - a.intensity)[0];
    if (near) return S.saveAnomaly(near.id);
    return S.addMarker(c.x, c.z);
  };
  S.saveAnomaly = (id) => {
    const a = S.anomalies.find((q) => q.id === id);
    if (!a) return null;
    if (S.alert?.id === id) S.alert = null;
    if (a.saved) { notify(store, 'Already saved', 'info'); return null; }
    a.saved = true;
    const deposit = geo.protectNear(a.x, a.z, a.layer);
    const w = { id: S.nextId++, anomalyId: a.id, depositId: deposit?.id ?? null, layer: a.layer, x: a.x, z: a.z, sensor: a.sensor, ch: a.ch, intensity: a.intensity, depth: a.depth, peak: a.peak, mode: a.mode, time: S.time, confirmed: null, status: 'active', ...pick(interpret(S.anomalies, a.x, a.z, 28, a.layer)) };
    S.waypoints.push(w); beacon(w);
    if (!S.target) S.target = w.id;
    notify(store, `Location saved: ${w.title}`, 'ok');
    publish(true);
    return w;
  };
  S.addMarker = (x, z) => {
    const it = interpret(S.anomalies, x, z, 18, S.layer);
    const deposit = geo.protectNear(x, z, S.layer, 12);
    const w = { id: S.nextId++, depositId: deposit?.id ?? null, layer: S.layer, x, z, sensor: S.sensor, intensity: 0, depth: null, mode: S.mode, time: S.time, confirmed: null, status: 'active', manual: !it.count, ...(it.count ? pick(it) : { title: 'SURVEY MARKER', text: 'Manual marker', confidence: 0, sensors: [], targets: [] }) };
    S.waypoints.push(w); beacon(w);
    notify(store, 'Marker placed on the map', 'ok');
    publish(true);
    return w;
  };
  /** Active -> Visited -> Excavated (deposit found / nothing found) -> Dismissed */
  const stateOf = (w) => (w.status === 'dismissed' ? 'DISMISSED' : w.status === 'resolved' ? 'EXCAVATED - DEPOSIT FOUND' : w.status === 'empty' ? 'EXCAVATED - NOTHING FOUND' : w.visited ? 'VISITED' : 'ACTIVE');
  S.stateOf = stateOf;
  S.setTarget = (id) => { S.target = S.target === id ? null : id; publish(true); };
  S.removeWaypoint = (id) => {
    const i = S.waypoints.findIndex((w) => w.id === id); if (i < 0) return;
    const w = S.waypoints[i]; S.waypoints.splice(i, 1); if (w.mesh) beacons.remove(w.mesh);
    const a = S.anomalies.find((q) => q.id === w.anomalyId); if (a) a.saved = false;
    if (S.target === id) S.target = null;
    publish(true);
  };
  /** Dismiss only an investigated empty target; retain a record so it cannot return next shift. */
  S.dismissWaypoint = (id) => {
    const w = S.waypoints.find((q) => q.id === id);
    if (!w || w.status !== 'empty') return;
    w.status = 'dismissed'; S.dismissed.push({ x: w.x, z: w.z, layer: w.layer }); S.inactive.push({ x: w.x, z: w.z, layer: w.layer });
    geo.exclude(w.x, w.z, w.layer, 22); // the next shift rolls nothing here either
    const an = S.anomalies.find((q) => q.id === w.anomalyId); if (an) an.status = 'dismissed';
    if (w.mesh) w.mesh.visible = false;
    if (S.target === id) S.target = null;
    notify(store, 'Empty anomaly dismissed', 'info'); publish(true);
  };

  /** a low-poly survey stake with a flag in the sensor colour, so a saved spot can be found on the ground */
  function beacon(w) {
    const g = new THREE.Group(), col = new THREE.Color(w.sensor ? SENSORS[w.sensor].color : 0xffffff);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 5), new THREE.MeshStandardMaterial({ color: 0xe8e8e8, flatShading: true }));
    pole.position.y = 1.2; g.add(pole);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.35, 0.6), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.5, flatShading: true }));
    flag.position.set(0, 2.2, 0.3); g.add(flag);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.35, 24), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; g.add(ring);
    g.position.set(w.x, heightAt(w.x, w.z), w.z);
    beacons.add(g); w.mesh = g;
  }

  // ---------------------------------------------------------------- excavation
  const holeMat = new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 1, flatShading: true });
  const moundMat = new THREE.MeshStandardMaterial({ color: 0x6b5236, roughness: 1, flatShading: true });
  const holeFor = (x, y, z, scale) => {
    const g = new THREE.Group();
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.7, 0.3, 9), holeMat); hole.position.y = -0.1; g.add(hole);
    const mound = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.28, 4, 10), moundMat); mound.rotation.x = Math.PI / 2; mound.position.y = 0.05; g.add(mound);
    g.position.set(x, y, z); g.scale.setScalar(scale); scene.add(g);
    return g;
  };
  const bodyIn = (x, z, layer) => geo.bodyAt(x, z, layer);
  /** a boat / UAV echosounder survey runs in 'surface', but what it marks over open water lies in the bed: that is the 'water' layer (dredge boat, not excavator) */
  const wayLayer = (w) => ((w.layer ?? 'surface') === 'surface' && waterLevelAt(w.x, w.z) - heightAt(w.x, w.z) > 0.3 ? 'water' : (w.layer ?? 'surface'));
  S.wayLayer = wayLayer;
  const NO_MACHINE = 'An excavator cannot get into a cave: dig that rock with the pickaxe';

  /**
   * A pickaxe blow that hit no rock lands here; returns true if it dug. A pickaxe only opens the top HAND_DEPTH (1.5 m): it finds what
   * lies within that and says NOTHING about what is deeper (only the sensors can tell you that). Deeper ore needs the excavator (Y).
   * Works in the caves and on the lake / river / pit beds too, where the ore sits just under the rock face.
   */
  S.dig = (x, z, feetY) => {
    const layer = layerNow(), gy = floorOf(layer, x, z);
    if (layer === 'surface' && gy < waterLevelAt(x, z) + 0.2) return false; // standing in the shallows: nothing to dig
    if (layer !== 'surface' && feetY - gy > 3) return false;                // swimming well above the bed
    let site = S.excavations.find((e) => !e.done && e.hand && e.layer === layer && Math.hypot(e.x - x, e.z - z) < 2.4);
    if (!site) {
      if (S.excavations.some((e) => e.done && e.layer === layer && Math.hypot(e.x - x, e.z - z) < 1.6)) { notify(store, 'Already dug here - try a little further along', 'info'); return true; }
      const body = bodyIn(x, z, layer), reach = !!body && body.depth <= HAND_DEPTH;
      site = { id: S.nextId++, x, z, y: gy, layer, hits: 0, need: reach ? 2 + Math.ceil(body.depth * 1.3) : 4, depth: reach ? body.depth : HAND_DEPTH, body: reach ? body : null, done: false, result: null, ok: false, hand: true };
      site.mesh = holeFor(x, gy, z, 0.35);
      S.excavations.push(site);
    }
    site.hits++;
    world.particles.burst(x, gy + 0.15, z, 0x5a4330, 9, 3.2, 3.8);
    site.mesh.scale.setScalar(0.35 + 0.65 * Math.min(1, site.hits / site.need));
    if (site.hits >= site.need) finish(site);
    else notify(store, `Digging ${site.hits}/${site.need} - ${(site.depth * site.hits / site.need).toFixed(1)} m down`, 'info');
    publish(true);
    return true;
  };

  /**
   * Y: call an excavator to the selected target (or a given saved location, or the spot just ahead of you). It drives in from the yard,
   * scoops the soil out (about 15-40 s, longer the deeper it goes) and leaves whatever is down there exposed for you to collect.
   */
  S.callExcavator = (w = null) => {
    const tw = w ?? S.waypoints.find((q) => q.id === S.target), x = tw ? tw.x : player.pos.x + Math.sin(player.facing) * 6, z = tw ? tw.z : player.pos.z + Math.cos(player.facing) * 6;
    const layer = tw ? wayLayer(tw) : layerNow(), water = layer === 'water';
    if (!water && layer !== 'surface') return notify(store, NO_MACHINE, 'warn');
    const mach = water ? S.boatExc : S.exc, name = water ? 'The dredge boat' : 'The excavator';
    if (mach.busy && !(water && mach.state === 'returning')) return notify(store, `${name} is already on a job`, 'warn');
    const gy = heightAt(x, z);
    if (!water && gy < waterLevelAt(x, z) + 0.4) return notify(store, 'That spot is under water: the excavator only works on dry land (ore under water: the dredge boat, aimed at an underwater target)', 'warn');
    if (S.excavations.some((e) => e.done && e.machine && Math.hypot(e.x - x, e.z - z) < 4)) return notify(store, `${name} has already opened this spot`, 'warn');
    if (water) {
      const wb = (tw?.depositId != null && geo.protected.get(tw.depositId)?.layer === 'water' ? geo.protected.get(tw.depositId) : null) ?? bodyIn(x, z, 'water'), ws = { id: S.nextId++, x, z, y: gy, layer: 'water', hits: 0, need: 1, depth: wb ? wb.depth : 4, body: wb, done: false, result: null, ok: false, machine: true };
      const eta = S.boatExc.call(ws);
      if (eta == null) return notify(store, 'The dredge boat cannot reach that spot over water', 'warn');
      S.excavations.push(ws); notify(store, `Dredge boat leaving the quay: about ${Math.round(eta)} s to open the bed`, 'ok'); publish(true); return ws;
    }
    const body = bodyIn(x, z, 'surface');
    const site = { id: S.nextId++, x, z, y: gy, layer: 'surface', hits: 0, need: 1, depth: body ? body.depth : 4, body, done: false, result: null, ok: false, machine: true };
    site.mesh = holeFor(x, gy, z, 0.5); S.excavations.push(site);
    const eta = S.exc.call(site);
    notify(store, `Excavator dispatched from the yard: about ${Math.round(eta)} s to open the ground`, 'ok');
    publish(true);
    return site;
  };

  function finish(site) {
    site.done = true;
    const b = site.body;
    const inLayer = S.waypoints.filter((w) => wayLayer(w) === site.layer && w.status === 'active');
    const d2 = (w) => Math.hypot(w.x - site.x, w.z - site.z);
    // a find resolves the markers of THAT deposit (or sitting on this spot); an empty pit only empties markers right here
    const near = b && b.kind === 'deposit' ? inLayer.filter((w) => w.depositId === b.id || (d2(w) < 22 && (w.depositId == null || w.depositId === b.id))) : inLayer.filter((w) => d2(w) < 8);
    const resolveAnomalies = () => { for (const a of S.anomalies) if (wayLayer(a) === site.layer && a.status === 'active' && Math.hypot(a.x - site.x, a.z - site.z) < 22) { a.status = 'resolved'; if (!S.inactive.some((q) => q.layer === a.layer && Math.hypot(q.x - a.x, q.z - a.z) < 1)) S.inactive.push({ x: a.x, z: a.z, layer: a.layer }); } };
    const setStatus = (w, status) => {
      w.status = status;
      const a = S.anomalies.find((q) => q.id === w.anomalyId);
      if (a && status === 'resolved') a.status = 'resolved';
      if (status === 'resolved' && !S.inactive.some((q) => q.layer === w.layer && Math.hypot(q.x - w.x, q.z - w.z) < 1)) S.inactive.push({ x: w.x, z: w.z, layer: w.layer });
      if (w.mesh && status === 'resolved') w.mesh.visible = false;
      if (S.target === w.id && status !== 'active') S.target = null;
    };
    if (b && b.kind === 'deposit' && b.remaining > 0) {
      geo.protect(b);
      const amt = Math.min(b.remaining, 2 + Math.round(b.grade * 4 + b.R / 6));
      b.remaining -= amt;
      world.ore.add(site.x, site.z, b.type, site.y - 0.25, amt);
      site.result = b.type; site.ok = true;
      S.finds.push({ id: S.nextId++, x: site.x, z: site.z, type: b.type, amount: amt, grade: b.grade, host: b.label });
      near.forEach((w) => { w.confirmed = b.type; setStatus(w, 'resolved'); }); resolveAnomalies();
      notify(store, `MINERAL CONFIRMED: ${DEPOSIT_MINERALS[b.type].name} in ${b.label}. Grade ${Math.round(b.grade * 100)}%, ${amt} units exposed - swing to collect`, 'ok');
    } else if (b && b.kind === 'deposit') {
      geo.protect(b); site.result = 'exhausted'; near.forEach((w) => setStatus(w, 'resolved')); resolveAnomalies(); notify(store, 'This part of the deposit is worked out. Try elsewhere on the anomaly.', 'warn');
    } else if (b) {
      site.result = 'barren'; near.forEach((w) => { w.confirmed = 'barren'; setStatus(w, 'empty'); });
      notify(store, `No ore: ${b.label}. The anomaly was real, the mineral was not.`, 'warn');
    } else if (site.hand) { // (the same words whether or not something lies deeper: a pickaxe pit tells you nothing about that)
      site.result = 'shallow'; near.forEach((w) => { w.confirmed = 'barren'; setStatus(w, 'empty'); }); notify(store, `Nothing within reach of a pickaxe (${HAND_DEPTH} m). If your survey puts a target deeper here, call the excavator (Y)`, 'warn');
    } else {
      site.result = 'barren'; near.forEach((w) => { w.confirmed = 'barren'; setStatus(w, 'empty'); });
      notify(store, 'Barren ground: soil and weathered rock all the way down.', 'warn');
    }
  }

  // ---------------------------------------------------------------- input + per-frame update
  S.ui = (patch) => { store.set(patch); };
  S.input = (input) => {
    const st = store.get();
    if (input.take('surveyMenu')) store.set({ surveyMenu: !st.surveyMenu, surveyMap: false });
    if (input.take('surveyMap')) store.set({ surveyMap: !st.surveyMap, surveyMenu: false });
    if (input.take('findings')) store.set({ findingsOpen: !st.findingsOpen });
    if (input.take('closeUi') && (st.surveyMenu || st.surveyMap || st.findingsOpen)) store.set({ surveyMenu: false, surveyMap: false, findingsOpen: false });
    if (input.take('saveAnom')) S.saveAlert();
    if (input.take('skipAnom') && S.alert) S.skipAlert();
    if (input.take('callExc')) S.callExcavator();
  };

  S.update = (dt) => {
    S.time += dt;
    S.drone.update(dt, S.droneCtl, { x: player.pos.x, z: player.pos.z }); S.droneCtl = null;
    for (const [m, name] of [[S.exc, 'The excavator'], [S.boatExc, 'The dredge boat']]) {
      const es = m.site, ev = m.update(dt);   // (the site is read first: the machine clears it when it reports 'gone')
      if (ev && es?.job) es.job(ev);                                    // a work-order site (ATS Mining): its own handler takes the result
      else if (ev === 'dug') { es.done = false; finish(es); es.healT = HEAL_SECONDS; notify(store, es.layer === 'water' ? 'Dredge boat finished: the bed is open - dive down and collect' : 'Excavator finished: the ground is open - walk up and collect', 'ok'); }
      else if (ev === 'gone') notify(store, `${name} has left the site`, 'info');
      if (m.state === 'digging' && es?.mesh) es.mesh.scale.setScalar(0.5 + 2.0 * m.progress);
    }
    for (let i = S.excavations.length - 1; i >= 0; i--) {      // a hole the machine dug heals over: 20 s after it was opened it is back to ground
      const e = S.excavations[i]; if (e.healT == null || !e.machine) continue;
      e.healT -= dt; if (e.healT > 3 || !e.mesh) { if (!e.mesh && e.healT <= 0) S.excavations.splice(i, 1); continue; }
      if (e.healT <= 0) { scene.remove(e.mesh); S.excavations.splice(i, 1); } else { e.base ??= e.mesh.scale.x; e.mesh.scale.setScalar(Math.max(0.01, e.base * (e.healT / 3))); }
    }
    S.rover.mode = player.car === S.rover ? 'driven' : 'parked';
    S.rover.update(dt);
    S.layer = S.mode === 'hand' && !player.car && !player.drone ? layerNow() : 'surface';
    geo.layer = S.layer;
    const c = S.carrier = carrier();
    if (c) collect(c, dt);
    else {
      S.collecting = false; S.signal *= Math.exp(-dt * 2);
      S.status = !S.sensor ? 'NO SENSOR' : S.mode === 'hand' ? (S.tool === 'sensor' && player.equipped ? 'PAUSED' : 'STOWED') : S.mode === 'rover' ? 'ROVER PARKED' : S.mode === 'boat' ? 'BOAT: BOARD IT (K)' : SENSORS[S.sensor].water && player.drone ? 'DIVE INTO THE WATER (C)' : MODES[S.mode].plane ? 'PLANE: FLY TO SURVEY' : 'DRONE ON STANDBY';
      for (const id of SENSOR_IDS) S.battery[id] = Math.min(100, S.battery[id] + dt * 0.5);
    }
    if ((S.analyseT -= dt) <= 0) { S.analyseT = ANALYSE_EVERY; analyse(); }
    if (S.alert && (S.alert.t -= dt) <= 0) S.alert = null;
    const al = S.alert && S.anomalies.find((a) => a.id === S.alert.id);
    pulse.visible = !!al;
    if (al) { const k = (S.time * 0.8) % 1; pulse.position.set(al.x, heightAt(al.x, al.z) + 0.15, al.z); pulse.scale.setScalar(1 + k * 3); pulse.material.opacity = 0.7 * (1 - k); }
    for (const w of S.waypoints) if (!w.visited && (w.layer ?? 'surface') === S.layer && Math.hypot(w.x - player.pos.x, w.z - player.pos.z) < 4) w.visited = true;
    for (const w of S.waypoints) if (w.mesh) w.mesh.children[1].rotation.y = Math.sin(S.time * 2 + w.id) * 0.4;
    if ((S.pubT -= dt) <= 0) publish();
  };

  // ---------------------------------------------------------------- store snapshot for the HUD
  function publish(force = false) {
    S.pubT = 0.16;
    const p = player.pos, sd = S.sensor && SENSORS[S.sensor];
    const c = S.carrier ?? (S.mode === 'drone' && player.drone ? { x: S.drone.x, z: S.drone.z } : { x: p.x, z: p.z });
    let coverage = 0, area = 0, value = null;
    if (sd) {
      const pc = S.primary(), tx = Math.floor(c.x / TILE_M), tz = Math.floor(c.z / TILE_M);
      coverage = pc.coverage(tx, tz); area = pc.measuredArea();
      if (S.last) value = sd.channels.map((ch) => `${fmtValue(ch, S.last.values[ch.id])} ${ch.unit}`).join('  ');
    }
    const tw = S.waypoints.find((w) => w.id === S.target);
    const al = S.alert && S.anomalies.find((a) => a.id === S.alert.id);
    const wp = (w) => ({ id: w.id, layer: w.layer ?? 'surface', water: wayLayer(w) === 'water', machine: (w.layer ?? 'surface') === 'surface' && w.depth != null && w.depth > HAND_DEPTH, x: w.x, z: w.z, sensor: w.sensor, title: w.title, text: w.text, intensity: w.intensity, depth: w.depth, confidence: w.confidence, sensors: w.sensors, targets: w.targets, confirmed: w.confirmed, status: w.status, state: stateOf(w), dist: Math.hypot(w.x - p.x, w.z - p.z), bearing: brg(w.x - p.x, w.z - p.z) });
    store.set({
      survey: {
        sensor: S.sensor, lastSensor: S.lastSensor, mode: S.mode, boat: !!(S.surveyBoat && player.car === S.surveyBoat), tool: S.tool, layer: S.layer, collecting: S.collecting, status: S.status, quality: S.quality, signal: S.signal, z: S.zNow, value,
        coverage, area, anomalies: S.anomalies.length, speedNow: S.carrier?.speed ?? 0, heightNow: S.carrier?.h ?? null, battery: S.sensor ? S.battery[S.sensor] : 100, batteries: { ...S.battery },
        drone: S.drone.deployed ? { active: !!player.drone, state: S.drone.state, battery: S.drone.battery, alt: S.drone.agl, speed: Math.hypot(S.drone.vx, S.drone.vz), sensor: S.drone.sensor, dist: Math.hypot(S.drone.x - p.x, S.drone.z - p.z) } : null,
        rover: S.rover.deployed ? { driving: player.car === S.rover, terrain: S.rover.terrain.label, factor: S.rover.terrain.f, sensor: S.rover.sensor, dist: Math.hypot(S.rover.x - p.x, S.rover.z - p.z) } : null,
        alert: al ? { id: al.id, title: al.title, text: al.text, intensity: al.intensity, x: al.x, z: al.z, sensor: al.sensor, depth: al.depth, t: S.alert.t, dist: Math.hypot(al.x - c.x, al.z - c.z) } : null,
        target: tw ? wp(tw) : null,
        waypoints: S.waypoints.filter((w) => w.status === 'active' || w.status === 'empty').map(wp),
        list: S.anomalies.filter((a) => a.status === 'active').slice().sort((a, b) => b.intensity - a.intensity).slice(0, 60).map((a) => ({ id: a.id, layer: a.layer, sensor: a.sensor, ch: a.ch, title: a.title, intensity: a.intensity, depth: a.depth, saved: a.saved, x: a.x, z: a.z, dist: Math.hypot(a.x - p.x, a.z - p.z) })),
        findings: S.fused.slice(0, 40).map((f) => ({ id: f.id, layer: f.layer, x: f.x, z: f.z, sensors: f.sensors, level: f.level, named: f.named, title: f.title, text: f.text, confidence: f.confidence, intensity: f.intensity, depth: f.depth, candidates: f.candidates.map((c) => ({ name: c.name, barren: c.barren })), more: f.more, barren: f.barren, dist: Math.hypot(f.x - p.x, f.z - p.z), prj: S.projects.find((q) => q.items.some((i) => i.fid === f.id))?.id ?? null })),
        projects: S.projects.map((q) => ({ id: q.id, name: q.name, sent: q.sentAt != null, reportId: q.reportId ?? null, items: q.items.map((i) => ({ id: i.id, fid: i.fid, label: i.label, note: i.note, x: i.x, z: i.z, layer: i.layer, map: i.map, sensors: i.sensors, level: i.level, candidates: i.candidates, confidence: i.confidence, ore: !!i.dep, dist: Math.hypot(i.x - p.x, i.z - p.z) })) })),
        finds: S.finds.length, digs: S.excavations.length,
        excavator: S.exc.busy ? { state: S.exc.state, progress: S.exc.progress, eta: Math.max(0, S.exc.eta - S.exc.t - (S.exc.state === 'mobilising' ? 0 : 6)) } : S.boatExc.busy ? { state: S.boatExc.state, progress: S.boatExc.progress, eta: Math.max(0, S.boatExc.state === 'digging' ? S.boatExc.dur - S.boatExc.t : S.boatExc.state === 'going' ? S.boatExc.eta : 0), boat: true } : null,
      },
    });
    if (force) S.version++;
  }
  publish(true);
  return S;
}
