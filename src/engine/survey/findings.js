import { DEPOSIT_TYPES, DECOY_TYPES } from './geology.js';
import { DEPOSIT_MINERALS } from './minerals.js';

/**
 * FINDINGS: the instrument anomalies that lie on the same ground, read together.
 *
 * An anomaly is one instrument's response (a magnetic high, a potassium high ...). A FINDING joins every anomaly within LINK metres of each
 * other, whichever instrument or platform (hand, rover, drone, plane) recorded it, and says what ground could produce exactly that set.
 * The reasoning is physical and uses only what was MEASURED:
 *   - every response that was seen must be one the candidate body really gives (thorium does not light up a magnetometer),
 *   - an instrument that surveyed the spot and saw nothing rules out a body that would have been loud on it,
 *   - one instrument alone only ever gives a CLASS of ground; a body is named only when independent instruments narrow it to one or two.
 */
const LINK = 26;                   // m: anomalies closer than this belong to one finding
const NEED = 0.8;                  // a response must be at least this fraction of the instrument's threshold to count as "given by this body"
const LOUD = 2.5;                  // a body this many times over the threshold would certainly show: a surveyed blank rules it out

/** what each response key needs from a body (props) to be detectable, and the key's instrument */
const KEYS = {
  mag: { sensor: 'mag', need: (p) => p.mag / 60, label: 'MAGNETIC' },
  emi: { sensor: 'emi', need: (p) => p.em / 12, label: 'CONDUCTIVITY' },
  ip: { sensor: 'ip', need: (p) => p.ip / 10, label: 'CHARGEABILITY' },
  'res-': { sensor: 'res', need: (p) => -p.res / 0.3, label: 'LOW RESISTIVITY' },
  'res+': { sensor: 'res', need: (p) => p.res / 0.3, label: 'HIGH RESISTIVITY' },
  'seis-': { sensor: 'seis', need: (p) => -p.vel / 150, label: 'LOW VELOCITY' },
  'seis+': { sensor: 'seis', need: (p) => p.vel / 150, label: 'HIGH VELOCITY' },
  sbes: { sensor: 'sbes', need: (p) => (p.dens ?? 0) / 0.35, label: 'BED MOUND' },   // an echosounder sees a heavy, hard body as a mound / hard return
  mbes: { sensor: 'mbes', need: (p) => (p.dens ?? 0) / 0.35, label: 'BED MOUND / HARD RETURN' },
  gpr: { sensor: 'gpr', need: (p) => p.gpr / 0.4, label: 'RADAR' },
  'grav+': { sensor: 'grav', need: (p) => (p.dens ?? 0) / 0.35, label: 'GRAVITY HIGH' },
  'grav-': { sensor: 'grav', need: (p) => -(p.dens ?? 0) / 0.35, label: 'GRAVITY LOW' },
  K: { sensor: 'gamma', need: (p) => p.K / 0.8, label: 'POTASSIUM' },
  U: { sensor: 'gamma', need: (p) => p.U / 1.5, label: 'URANIUM' },
  Th: { sensor: 'gamma', need: (p) => p.Th / 3, label: 'THORIUM' },
};
export const SENSOR_LABEL = { mag: 'MAG', emi: 'EMI', ip: 'IP', res: 'RES', seis: 'SEIS', gpr: 'GPR', gamma: 'GAMMA', grav: 'GRAV', sbes: 'SBES', mbes: 'MBES' };

/** the response key of one anomaly */
export function keyOf(a) {
  if (a.sensor === 'gamma') return a.ch;                       // K / U / Th
  if (a.sensor === 'res' || a.sensor === 'seis' || a.sensor === 'grav') return `${a.sensor}${a.sign < 0 ? '-' : '+'}`;
  return a.sensor;                                             // mag, emi, ip, gpr
}

const mineralShort = (t) => DEPOSIT_MINERALS[t]?.name.replace(/ \(.*\)$/, '').replace(/ Ore$/, '') ?? t;
const BODIES = [
  ...Object.entries(DEPOSIT_TYPES).map(([type, b]) => ({ type, barren: false, name: mineralShort(type), props: b.props, elong: b.elong })),
  ...Object.entries(DECOY_TYPES).map(([type, b]) => ({ type, barren: true, name: `barren ${b.label.replace(/^barren /, '')}`, props: b.props, elong: b.elong })),
];

/**
 * Rank the bodies that explain `seen` (keys seen) given `blank` (keys of instruments that covered the spot and saw nothing).
 * Returns [{ type, name, barren, score }] best first (only bodies consistent with all the evidence).
 */
export function candidates(seen, blank, linear = false) {
  const out = [];
  for (const b of BODIES) {
    let ok = true, score = 0;
    for (const k of seen) { const n = KEYS[k].need(b.props); if (!(n >= NEED)) { ok = false; break; } score += Math.min(3, n); }
    if (!ok) continue;
    for (const k of blank) if (KEYS[k].need(b.props) >= LOUD) { ok = false; break; }
    if (!ok) continue;
    if (linear) score += b.elong >= 2.5 ? 1 : -1;
    out.push({ type: b.type, name: b.name, barren: b.barren, score: +score.toFixed(2) });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** which instruments would help to tell the remaining candidates apart (loud on one, quiet on another) and have not surveyed here yet */
function advice(cands, seenSensors, surveyedSensors) {
  if (cands.length < 2) return [];
  const score = new Map();
  for (const [k, d] of Object.entries(KEYS)) {
    if (seenSensors.has(d.sensor) || surveyedSensors.has(d.sensor)) continue;
    let yes = 0; for (const c of cands) { const b = BODIES.find((q) => q.type === c.type); if (d.need(b.props) >= 1) yes++; }
    if (yes > 0 && yes < cands.length) score.set(d.sensor, Math.max(score.get(d.sensor) ?? 0, Math.min(yes, cands.length - yes)));
  }
  return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s).slice(0, 3);
}

/**
 * Group the anomalies into findings.
 *   anoms     the active anomalies ({ id, layer, sensor, ch, sign, x, z, zscore, elong, depth, intensity })
 *   covered   (sensor, x, z, layer) -> true when that instrument has readings at the spot
 *   previous  the findings of the last pass (ids are kept for a finding that is still there)
 *   nextId    () -> a new numeric id
 */
export function fuse(anoms, covered, previous = [], nextId = () => 1) {
  const list = anoms.filter((a) => a.status === 'active'), parent = list.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    if (list[i].layer === list[j].layer && Math.hypot(list[i].x - list[j].x, list[i].z - list[j].z) < LINK) parent[find(i)] = find(j);
  }
  const groups = new Map(); list.forEach((a, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(a); });
  const used = new Set(), out = [];
  for (const g of groups.values()) {
    let sw = 0, cx = 0, cz = 0; for (const a of g) { const w = 1 + a.intensity; sw += w; cx += a.x * w; cz += a.z * w; }
    cx /= sw; cz /= sw; const layer = g[0].layer;
    const seen = [...new Set(g.map(keyOf))], sensors = [...new Set(g.map((a) => a.sensor))];
    const surveyed = new Set(Object.values(KEYS).map((d) => d.sensor).filter((s) => covered(s, cx, cz, layer)));
    const blank = Object.entries(KEYS).filter(([k, d]) => !seen.includes(k) && !sensors.includes(d.sensor) && surveyed.has(d.sensor)).map(([k]) => k);
    const linear = g.some((a) => a.sensor === 'mag' && a.elong > 3.5);
    const cands = candidates(seen, blank, linear), real = cands.filter((c) => !c.barren), top = cands.slice(0, 4);
    const level = sensors.length >= 3 ? 'multi' : sensors.length === 2 ? 'dual' : 'single';
    const named = sensors.length >= 2 && cands.length > 0 && cands.length <= 2;
    const intensity = Math.max(...g.map((a) => a.intensity));
    const prev = previous.find((p) => !used.has(p.id) && p.layer === layer && Math.hypot(p.x - cx, p.z - cz) < LINK + 6);
    if (prev) used.add(prev.id);
    const sensorText = sensors.map((s) => SENSOR_LABEL[s]).join(' + ');
    let title, text;
    if (!cands.length) { title = `UNEXPLAINED ${sensorText} RESPONSE`; text = 'No known body gives exactly this combination of instrument responses: re-survey the spot with a second pass or another instrument.'; }
    else if (cands.every((c) => c.barren)) { title = level === 'single' ? `${KEYS[seen[0]].label} ANOMALY: BARREN LOOKING` : `JOINT ${sensorText}: BARREN LOOKING`; text = `Fits ${cands.slice(0, 2).map((c) => c.name).join(' or ')}: nothing worth digging.`; }
    else if (named) { title = `${level === 'dual' ? 'JOINT' : 'COMBINED'} ${sensorText}: ${cands.map((c) => c.name.toUpperCase()).join(' / ')}`; text = `${sensors.length} independent instruments agree on ${cands.map((c) => c.name).join(' or ')}${cands.some((c) => c.barren) ? ' (a barren look-alike is still possible)' : ''}. Digging settles it.`; }
    else { title = level === 'single' ? `${KEYS[seen[0]].label} ANOMALY: CLASS ONLY` : `JOINT ${sensorText}: NARROWED`; text = `Could be ${top.map((c) => c.name).join(', ')}${cands.length > top.length ? ' ...' : ''}. ${level === 'single' ? 'One instrument cannot name the ground: survey it with another.' : 'More instruments will narrow it further.'}`; }
    const confidence = Math.round(Math.min(95, 14 + 22 * Math.min(3, sensors.length - 1) + (named ? 18 : 0) + intensity / 8 + (cands.length ? Math.max(0, 14 - 3 * cands.length) : -10)));
    out.push({
      id: prev?.id ?? nextId(), layer, x: cx, z: cz, anomalyIds: g.map((a) => a.id), sensors, keys: seen, level, named, title, text, confidence: Math.max(5, confidence), intensity,
      depth: Math.min(...g.map((a) => a.depth ?? 99)), candidates: top, targets: real.slice(0, 4).map((c) => c.type), minerals: named ? real.map((c) => c.name) : [],
      more: advice(cands, new Set(sensors), surveyed), barren: cands.length > 0 && cands.every((c) => c.barren),
    });
  }
  return out.sort((a, b) => b.sensors.length - a.sensors.length || b.confidence - a.confidence);
}
