/**
 * Structural Health Monitoring: the pure model (no three.js, no DOM), so it can be tested and saved.
 *
 *  - SENSORS: the six DCU instruments, each with its own identity, unit, mounting point and data logic.
 *  - A deterministic monitoring simulation: every reading is a pure function of (bridge, sensor, clock seconds), so a
 *    graph, the dashboard and the report always agree and nothing is re-randomised when a screen opens.
 *  - Each bridge has a hidden condition (its defects). The dashboard never shows it: the ASSESSMENT infers component
 *    condition from what the sensors measured, against fixed engineering thresholds.
 */
import { cityOfPoint } from '../../world/municipal.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;

// ------------------------------------------------------------------ deterministic noise
const hash = (a, b = 0) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** smooth 1-D value noise in -1..1, a different stream per seed */
export const n1 = (seed, x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (hash(seed, i) * (1 - u) + hash(seed, i + 1) * u) * 2 - 1; };

// ------------------------------------------------------------------ the instruments
export const DAY = 480; // one simulated day lasts 8 minutes of play: temperature and humidity visibly cycle
/** thresholds (engineering limits) used by the assessment: [yellow, orange, red] */
export const LIMITS = {
  tilt: [0.7, 1.8, 3.5],        // mrad, mean pier inclination
  strain: [200, 280, 360],      // microstrain, 95th percentile of the girder gauge
  loss: [160, 300, 480],        // um of steel section lost
  corrRate: [45, 85, 140],      // um / year
};
export const SENSORS = [
  { id: 'anemometer', code: 'ANE', name: 'ULTRASONIC ANEMOMETER', short: 'WIND', color: '#48b9e8', hex: 0x48b9e8, unit: 'm/s', measures: 'wind speed and direction', where: 'Mast on the parapet, 4 m above the deck', comp: null },
  { id: 'temperature', code: 'TMP', name: 'TEMPERATURE SENSOR', short: 'TEMP', color: '#f07a42', hex: 0xf07a42, unit: '°C', measures: 'ambient temperature', where: 'Parapet post on the deck', comp: null },
  { id: 'humidity', code: 'HUM', name: 'HUMIDITY SENSOR', short: 'HUMIDITY', color: '#5bcfba', hex: 0x5bcfba, unit: '%RH', measures: 'relative humidity', where: 'Parapet post near the deck', comp: null },
  { id: 'strain', code: 'STR', name: 'STRAIN SENSOR', short: 'STRAIN', color: '#e7c84b', hex: 0xe7c84b, unit: 'µε', measures: 'girder strain', where: 'Steel edge girder under the deck', comp: 'G' },
  { id: 'tilt', code: 'TLT', name: 'TILT METER', short: 'TILT', color: '#b385ea', hex: 0xb385ea, unit: 'mrad', measures: 'pier inclination', where: 'Pier column below the deck', comp: 'P' },
  { id: 'corrosion', code: 'COR', name: 'CORROSION SENSOR', short: 'CORROSION', color: '#e0685a', hex: 0xe0685a, unit: 'µm/yr', measures: 'corrosion rate and steel section loss', where: 'Steel bearing at the pier cap', comp: 'M' },
];
export const SENSOR_BY_ID = Object.fromEntries(SENSORS.map((s) => [s.id, s]));

// ------------------------------------------------------------------ bridges: names, structure, mounting points
export const PIER_T = [-0.3, 0.3];             // pier bents, as a fraction of the bridge length from its centre
export const SPAN_T = [[-0.5, -0.3], [-0.3, 0.3], [0.3, 0.5]];
export const COMPONENTS = [
  { id: 'P1', type: 'pier', label: 'PIER 1', t: PIER_T[0] }, { id: 'P2', type: 'pier', label: 'PIER 2', t: PIER_T[1] },
  { id: 'D1', type: 'deck', label: 'DECK SPAN 1', t0: SPAN_T[0][0], t1: SPAN_T[0][1] }, { id: 'D2', type: 'deck', label: 'DECK SPAN 2', t0: SPAN_T[1][0], t1: SPAN_T[1][1] }, { id: 'D3', type: 'deck', label: 'DECK SPAN 3', t0: SPAN_T[2][0], t1: SPAN_T[2][1] },
  { id: 'G1', type: 'girder', label: 'EDGE GIRDER A', side: -1 }, { id: 'G2', type: 'girder', label: 'EDGE GIRDER B', side: 1 },
  { id: 'M1', type: 'steel', label: 'BEARING 1', t: PIER_T[0] }, { id: 'M2', type: 'steel', label: 'BEARING 2', t: PIER_T[1] },
];

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];
/** a bridge from the world list -> a stable id and name */
export function describeBridge(b, index, all) {
  const region = b.flyover ? 'FLYOVER' : b.ped ? 'STATION' : b.hub ? 'HUB' : b.outer ? 'RING ROAD' : 'RIVER';
  const lead = b.hub ? { 90: 'CITY', 210: 'JUNGLE', 330: 'MINING' }[b.sector] ?? '' : '';
  const peers = all.filter((q) => (q.flyover ? 'FLYOVER' : q.ped ? 'STATION' : q.hub ? 'HUB' : q.outer ? 'RING ROAD' : 'RIVER') === region);
  const n = peers.indexOf(b) + 1;
  const name = b.ped || b.flyover ? b.label : b.hub ? `HUB ${lead} BRIDGE` : `${region} BRIDGE ${ROMAN[n - 1] ?? n}`;
  const city = cityOfPoint(b.x, b.z), type = b.flyover ? 'ROAD FLYOVER' : b.ped ? 'STATION OVERBRIDGE' : b.hub ? 'HUB ROAD BRIDGE' : b.outer ? 'RING ROAD BRIDGE' : 'RIVER BRIDGE';
  return { id: `BR-${String(index + 1).padStart(2, '0')}`, name, region, index, city, type };
}
export const deckY = (b) => b.h + 0.08;
/** along-axis / lateral -> world */
export const at = (b, t, lat) => ({ x: b.x + b.dirx * t * b.length - b.dirz * lat, z: b.z + b.dirz * t * b.length + b.dirx * lat });

/**
 * Where each sensor is bolted on. `stand` is the spot on the deck the player walks to; `mount` is where the instrument ends up.
 * Elevated or hidden mounts are reached from the deck: the instrument is bolted on within arm's reach of `stand`.
 */
export function mountPoint(b, sensorId) {
  const y = deckY(b), hw = b.width / 2;
  const P = (t, lat, dy, standLat = lat) => { const m = at(b, t, lat), s = at(b, t, standLat); return { mount: { x: m.x, y: y + dy, z: m.z }, stand: { x: s.x, y: y, z: s.z }, t, lat }; };
  switch (sensorId) {
    case 'anemometer': return { ...P(0.1, hw - 0.3, 4.1, hw - 1.6), kind: 'mast' };
    case 'temperature': return { ...P(-0.14, -(hw - 0.2), 1.35, -(hw - 1.4)), kind: 'post' };
    case 'humidity': return { ...P(-0.36, hw - 0.2, 1.35, hw - 1.4), kind: 'post' };
    case 'strain': return { ...P(0.12, -(hw + 0.35), -0.8, -(hw - 1.4)), kind: 'girder' };
    case 'tilt': return { ...P(PIER_T[1] + 0.62 / b.length, hw - 1.2, -1.7, hw - 1.4), kind: 'pier' };
    case 'corrosion': return { ...P(PIER_T[0] - 0.62 / b.length, -(hw - 1.2), -0.95, -(hw - 1.4)), kind: 'bearing' };
    default: throw new Error(`unknown sensor ${sensorId}`);
  }
}
/** world position of a structural component (for the colour overlay): {x,y,z,sx,sy,sz,ry} */
export function componentBox(b, c) {
  const y = deckY(b), hw = b.width / 2, ry = -Math.atan2(b.dirz, b.dirx);
  if (c.type === 'pier') { const p = at(b, c.t, 0); return { x: p.x, y: y - 1.9, z: p.z, sx: 1.8, sy: 3.4, sz: b.width - 0.4, ry }; }
  if (c.type === 'deck') { const p = at(b, (c.t0 + c.t1) / 2, 0); return { x: p.x, y: y - 0.04, z: p.z, sx: (c.t1 - c.t0) * b.length - 0.3, sy: 0.22, sz: b.width - 1.4, ry }; }
  if (c.type === 'girder') { const p = at(b, 0, c.side * (hw + 0.05)); return { x: p.x, y: y - 0.78, z: p.z, sx: b.length * 0.62, sy: 0.55, sz: 0.5, ry }; }
  const p = at(b, c.t, (c.t < 0 ? -1 : 1) * (hw - 1.2)); return { x: p.x, y: y - 0.95, z: p.z, sx: 0.9, sy: 0.5, sz: 0.9, ry };
}

// ------------------------------------------------------------------ the hidden condition of each bridge
/** target outcomes, handed out in turn, so the city has bridges in every condition */
export const TARGETS = ['MODERATE', 'LOW', 'HIGH', 'MODERATE', 'CRITICAL', 'LOW', 'HIGH', 'MODERATE', 'LOW', 'HIGH', 'LOW', 'MODERATE', 'CRITICAL', 'LOW', 'HIGH', 'MODERATE'];
/**
 * What is really wrong with a bridge: tilt of the pier (mrad), a strain multiplier and offset on the girders and deck spans,
 * steel already lost (um) and an exposure multiplier on the corrosion rate. `part` says how it is spread over the components.
 */
export function conditionFor(index) {
  const level = TARGETS[index % TARGETS.length], r = (k) => hash(index + 1, k);
  const spread = (k, hot) => ({ P1: hot ? 0.55 + 0.4 * r(k) : 0.3, P2: hot ? 1 : 0.35, D1: 0.4 + 0.4 * r(k + 1), D2: hot ? 1 : 0.45, D3: 0.4 + 0.4 * r(k + 2), G1: hot ? 0.75 + 0.25 * r(k + 3) : 0.5, G2: 0.5 + 0.2 * r(k + 4), M1: hot ? 1 : 0.4, M2: 0.35 + 0.3 * r(k + 5) });
  switch (level) {
    case 'LOW': return { level, tilt: 0.18 + 0.1 * r(1), strain: 0.72, strainAdd: 0, loss: 40 + 40 * r(2), exposure: 0.8, part: spread(10, false) };
    case 'MODERATE': return { level, tilt: 0.9 + 0.2 * r(3), strain: 0.95, strainAdd: 14, loss: 150 + 40 * r(4), exposure: 1.1, part: spread(20, false) };
    case 'HIGH': return { level, tilt: 2.4 + 0.5 * r(5), strain: 1.2, strainAdd: 45, loss: 330 + 50 * r(6), exposure: 1.5, part: spread(30, true) };
    default: return { level, tilt: 4.4 + 0.8 * r(7), strain: 1.45, strainAdd: 105, loss: 560 + 60 * r(8), exposure: 2.1, part: spread(40, true) };
  }
}
const HEALTHY = { level: 'LOW', tilt: 0.15, strain: 0.7, strainAdd: 0, loss: 35, exposure: 0.8, part: Object.fromEntries(COMPONENTS.map((c) => [c.id, 0.3])) };

// ------------------------------------------------------------------ the monitoring simulation
/** the condition in force at clock time t: the defects until the maintenance crew has been, then a repaired bridge */
const conditionAt = (bridge, t) => (bridge.repairedAt != null && t >= bridge.repairedAt ? HEALTHY : bridge.condition);

export function weather(bridge, t) {
  const s = bridge.index * 17 + 3, day = t / DAY;
  const temp = 24.5 + 6.5 * Math.sin(TAU * (day - 0.3)) + 1.3 * n1(s, t / 40) + (hash(s, 1) - 0.5) * 3;
  const gust = Math.max(0, n1(s + 5, t / 9)) ** 2;
  const wind = clamp(4.6 + 2.6 * n1(s + 2, t / 70) + 4.5 * gust, 0.3, 24);
  const dir = (((200 + 75 * n1(s + 3, t / 110) + 14 * n1(s + 4, t / 14)) % 360) + 360) % 360;
  const rh = clamp(66 - 1.9 * (temp - 24.5) + 7 * n1(s + 6, t / 55) + 6 * (bridge.region === 'RIVER' ? 1 : 0.4), 28, 98);
  return { temp, wind, dir, rh };
}
/** a heavy vehicle crossing: pulses every ~25 s, each with its own weight */
function traffic(bridge, t) {
  const slot = 26, k = Math.floor(t / slot); let load = 0;
  for (let j = k - 1; j <= k; j++) { const t0 = j * slot + hash(bridge.index + 9, j) * (slot - 8), w = 0.3 + 0.7 * hash(bridge.index + 4, j + 100), x = t - t0; if (x > -1 && x < 8) load += w * Math.exp(-(((x - 3.5) / 1.6) ** 2)); }
  return load;
}
/** the true, noise-free physical state; the instruments add their own noise on top */
export function physical(bridge, t) {
  const c = conditionAt(bridge, t), w = weather(bridge, t), load = traffic(bridge, t);
  const strain = 70 + c.strainAdd + (11 * (w.temp - 20) * 0.4 + 52 * load * c.strain + 0.9 * w.wind * w.wind * 0.4) * (0.6 + 0.4 * c.strain);
  const tilt = c.tilt + 0.012 * (w.temp - 24.5) + 0.04 * n1(bridge.index + 77, t / 5) + c.tilt * 0.06 * (1 - Math.exp(-t / 3000));
  const exposure = c.exposure * (0.45 + (w.rh / 100) * 1.1) * (0.7 + 0.012 * w.temp);
  const rate = 26 * exposure;
  const loss = c.loss + 45 * c.exposure * (1 - Math.exp(-t / 4000)); // evolves slowly, saturating
  return { ...w, strain, tilt, rate, loss, load, cond: c };
}
const noise = (bridge, sensor, t, amp) => amp * n1(bridge.index * 31 + sensor.length, t * 1.7);
/** what one instrument reports at clock time t */
export function readSensor(bridge, sensorId, t) {
  const p = physical(bridge, t);
  switch (sensorId) {
    case 'anemometer': return { value: +(p.wind + noise(bridge, 'a', t, 0.18)).toFixed(2), speed: +(p.wind + noise(bridge, 'a', t, 0.18)).toFixed(2), dir: Math.round(p.dir) };
    case 'temperature': return { value: +(p.temp + noise(bridge, 't', t, 0.05)).toFixed(2) };
    case 'humidity': return { value: +clamp(p.rh + noise(bridge, 'h', t, 0.4), 0, 100).toFixed(1) };
    case 'strain': return { value: Math.round(p.strain + noise(bridge, 's', t, 3)) };
    case 'tilt': return { value: +(p.tilt + noise(bridge, 'l', t, 0.012)).toFixed(3) };
    case 'corrosion': return { value: +(p.rate + noise(bridge, 'c', t, 0.5)).toFixed(1), rate: +(p.rate + noise(bridge, 'c', t, 0.5)).toFixed(1), loss: Math.round(p.loss) };
    default: return null;
  }
}
export const SAMPLE_STEP = 4; // seconds between logged samples
/** logged history (oldest first) between the install time of that instrument and `now` */
export function seriesFor(bridge, sensorId, now, count = 90) {
  const inst = bridge.installed[sensorId]; if (!inst) return [];
  const last = Math.floor(now / SAMPLE_STEP) * SAMPLE_STEP, out = [];
  for (let k = count - 1; k >= 0; k--) { const t = last - k * SAMPLE_STEP; if (t >= inst.t) out.push({ t, ...readSensor(bridge, sensorId, t) }); }
  return out;
}
export const isMonitored = (bridge) => SENSORS.every((s) => bridge.installed[s.id]);
/** the moment the last instrument went in = the start of the bridge's monitoring record */
export const monitorStart = (bridge) => (isMonitored(bridge) ? Math.max(...SENSORS.map((s) => bridge.installed[s.id].t)) : null);

// ------------------------------------------------------------------ assessment
export const SEVERITY = ['NORMAL', 'WARNING', 'ANOMALY', 'CRITICAL'];
export const SEV_COLOR = ['#4fd36b', '#e6cc3d', '#f08a2c', '#e8493f'];
const band = (v, lim) => (v >= lim[2] ? 3 : v >= lim[1] ? 2 : v >= lim[0] ? 1 : 0);
const pct = (arr, q) => { const s = arr.slice().sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };
export const LEVELS = ['LOW', 'MODERATE', 'HIGH', 'CRITICAL'];
export const LEVEL_COLOR = { LOW: '#4fd36b', MODERATE: '#e6cc3d', HIGH: '#f08a2c', CRITICAL: '#e8493f' };

/**
 * Condition of each component from what the sensors recorded over the monitoring window (the last `window` seconds since
 * installation). Each instrument sees ONE place, so the rest of the structure is rated from it with that component's
 * load share (a pier next to the instrumented one carries part of the same movement).
 */
export function assess(bridge, now, window = 240) {
  if (!isMonitored(bridge)) return null;
  const from = Math.max(monitorStart(bridge), bridge.repairedAt ?? 0, now - window), pts = []; // after a repair only the post-repair record counts
  for (let t = Math.ceil(from / SAMPLE_STEP) * SAMPLE_STEP; t <= now; t += SAMPLE_STEP) pts.push(t);
  if (pts.length < 3) return { ready: false, samples: pts.length };
  const get = (id, f) => pts.map((t) => f(readSensor(bridge, id, t)));
  const strain95 = pct(get('strain', (r) => r.value), 0.95), tiltMean = get('tilt', (r) => r.value).reduce((a, b) => a + b, 0) / pts.length;
  const rateMean = get('corrosion', (r) => r.rate).reduce((a, b) => a + b, 0) / pts.length, loss = Math.max(...get('corrosion', (r) => r.loss));
  const hum = get('humidity', (r) => r.value).reduce((a, b) => a + b, 0) / pts.length, wind95 = pct(get('anemometer', (r) => r.value), 0.95);
  const part = conditionAt(bridge, now).part;
  const comps = COMPONENTS.map((c) => {
    const k = part[c.id] ?? 0.4; let sev = 0, measure = '', note = '';
    if (c.type === 'pier') { const v = tiltMean * (c.id === 'P2' ? 1 : 0.35 + 0.65 * (part.P1 ?? 0.3)); sev = band(v, LIMITS.tilt); measure = `tilt ${v.toFixed(2)} mrad`; note = sev >= 2 ? 'Abnormal inclination: possible foundation settlement or scour' : sev ? 'Inclination above the normal band: re-survey the foundation' : 'Inclination normal'; }
    else if (c.type === 'deck') { const v = (strain95 - 70) * (0.55 + 0.45 * k) + 70; sev = band(v, LIMITS.strain); measure = `peak strain ${Math.round(v)} µε`; note = sev >= 2 ? 'Strain beyond design range: inspect the wearing surface for cracking, schedule resurfacing' : sev ? 'Elevated strain under traffic: inspect the road surface' : 'Surface and slab response normal'; }
    else if (c.type === 'girder') { const v = (strain95 - 70) * (0.6 + 0.4 * k) + 70; sev = band(v, LIMITS.strain); measure = `peak strain ${Math.round(v)} µε`; note = sev >= 2 ? 'Girder overstressed: check for fatigue cracking and loss of section' : sev ? 'Strain above the normal band' : 'Strain within limits'; }
    else { const l = loss * (0.55 + 0.45 * k), r = rateMean * (0.7 + 0.3 * k); sev = Math.max(band(l, LIMITS.loss), band(r, LIMITS.corrRate)); measure = `loss ${Math.round(l)} µm, ${r.toFixed(0)} µm/yr`; note = sev >= 2 ? 'Significant section loss: clean, treat and recoat; check bearing seating' : sev ? 'Corrosion developing: schedule coating repair' : 'Coating intact, corrosion rate low'; }
    return { id: c.id, type: c.type, label: c.label, severity: sev, state: SEVERITY[sev], measure, note };
  });
  const score = comps.reduce((s, c) => s + [0, 1, 3, 6][c.severity], 0), worst = Math.max(...comps.map((c) => c.severity));
  const level = worst >= 3 || score >= 16 ? 'CRITICAL' : worst >= 2 || score >= 5 ? 'HIGH' : score >= 1 ? 'MODERATE' : 'LOW';
  const anomalies = [];
  if (tiltMean >= LIMITS.tilt[0]) anomalies.push({ sev: band(tiltMean, LIMITS.tilt), text: `Pier tilt ${tiltMean.toFixed(2)} mrad exceeds the ${LIMITS.tilt[0]} mrad normal band` });
  if (strain95 >= LIMITS.strain[0]) anomalies.push({ sev: band(strain95, LIMITS.strain), text: `Girder strain peaks at ${Math.round(strain95)} µε (normal < ${LIMITS.strain[0]} µε)` });
  if (loss >= LIMITS.loss[0] || rateMean >= LIMITS.corrRate[0]) anomalies.push({ sev: Math.max(band(loss, LIMITS.loss), band(rateMean, LIMITS.corrRate)), text: `Steel section loss ${Math.round(loss)} µm at ${rateMean.toFixed(0)} µm/yr` });
  if (wind95 > 14) anomalies.push({ sev: 1, text: `Wind gusts reach ${wind95.toFixed(1)} m/s: restrict high-sided vehicles` });
  if (hum > 82) anomalies.push({ sev: 1, text: `Humidity averages ${Math.round(hum)}%RH: accelerated corrosion conditions` });
  const recs = [...new Set(comps.filter((c) => c.severity > 0).map((c) => `${c.label}: ${c.note}`))];
  if (!recs.length) recs.push('No corrective action required. Continue routine monitoring.');
  if (level === 'CRITICAL') recs.unshift('URGENT: restrict heavy traffic and carry out an immediate structural inspection.');
  return { ready: true, level, score, comps, anomalies: anomalies.sort((a, b) => b.sev - a.sev), recs, window: pts[pts.length - 1] - pts[0], samples: pts.length, now, stats: { strain95, tiltMean, rateMean, loss, hum, wind95 } };
}

/** the engineering report: everything needed to print it, frozen at the moment it is generated */
export function buildReport(bridge, now, seq = 1, meta = null) {
  const a = assess(bridge, now); if (!a?.ready) return null;
  return {
    id: `SHMS-${bridge.id}-${String(seq).padStart(3, '0')}`, bridgeId: bridge.id, bridgeName: bridge.name, cityId: bridge.city ?? null, cityName: meta?.cityName ?? null, contract: meta?.contractId ?? null, mayor: meta?.mayorName ?? null, at: now, level: a.level, score: a.score,
    window: a.window, comps: a.comps, anomalies: a.anomalies, recs: a.recs, stats: a.stats,
    sensors: SENSORS.map((s) => { const ser = seriesFor(bridge, s.id, now, 60), v = ser.map((q) => q.value), cur = ser.at(-1) ?? null; return { id: s.id, name: s.name, unit: s.unit, mount: bridge.installed[s.id].mount, latest: cur, min: Math.min(...v), max: Math.max(...v), mean: +(v.reduce((x, y) => x + y, 0) / v.length).toFixed(2), series: ser.filter((_, i) => i % 3 === 0).map((q) => q.value) }; }),
    submitted: false,
  };
}

// ------------------------------------------------------------------ per-bridge state, and the council workflow
export function freshBridge(desc, bridgeWorld) {
  return { ...desc, region: desc.region, length: bridgeWorld.length, installed: {}, condition: conditionFor(desc.index), repairedAt: null, maintenance: 'NONE', report: null, reports: 0, submittedAt: null, visited: false };
}
export const maintenanceLabel = { NONE: 'NO REQUEST', REQUESTED: 'MAINTENANCE REQUESTED', COMPLETED: 'MAINTENANCE COMPLETED' };
export const FOLLOW_UP = 60; // seconds after the report is handed over
export const bridgeStatus = (b) => (b.maintenance === 'COMPLETED' ? 'REPAIRED' : b.maintenance === 'REQUESTED' ? 'MAINT. REQUESTED' : isMonitored(b) ? 'MONITORED' : Object.keys(b.installed).length ? `INSTALLING ${Object.keys(b.installed).length}/6` : 'UNMONITORED');

/** keep only what must survive a reload (the rest is derived) */
export const serialize = (bridges, extra) => JSON.stringify({ v: 2, extra, bridges: Object.fromEntries(bridges.map((b) => [b.id, { installed: b.installed, repairedAt: b.repairedAt, maintenance: b.maintenance, report: b.report, reports: b.reports, submittedAt: b.submittedAt, visited: b.visited }])) });
export function restore(bridges, text) {
  let data; try { data = JSON.parse(text); } catch { return null; }
  if (data?.v !== 2) return null;
  for (const b of bridges) { const s = data.bridges?.[b.id]; if (s) Object.assign(b, { installed: s.installed ?? {}, repairedAt: s.repairedAt ?? null, maintenance: s.maintenance ?? 'NONE', report: s.report ?? null, reports: s.reports ?? 0, submittedAt: s.submittedAt ?? null, visited: !!s.visited }); }
  return data.extra ?? {};
}
