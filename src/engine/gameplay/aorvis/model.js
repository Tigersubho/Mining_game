import { TERRAIN_SIZE, WORLD_R } from '../../config.js';
import { SENSORS, SENSOR_IDS, MODES, canMountOn } from '../../survey/sensors.js';
import { MAP2 } from '../../world/map2Terrain.js';

/**
 * AORVIS survey contracts: the pure rules and the persistent contract record (no three.js, no DOM).
 * The sensor catalogue and the three mounts are the survey system's own (survey/sensors.js): nothing is duplicated here.
 */
export const MAX_PCT = 10;                                   // a contract may cover at most 10% of the map
export const TERRITORY = { x0: -TERRAIN_SIZE / 2, z0: -TERRAIN_SIZE / 2, x1: TERRAIN_SIZE / 2, z1: TERRAIN_SIZE / 2 };
export const TERRITORY_M2 = Math.PI * WORLD_R * WORLD_R;     // the accessible island is the circle, not the square map around it
/** the two maps RJD offers: 1 = Mining Haven (the island), 2 = The Highlands (an 8 km square). `m2` is the whole map's area, for the percentage limit. */
export const MAPS = {
  1: { id: 1, name: 'MINING HAVEN', what: 'the island', territory: TERRITORY, m2: TERRITORY_M2 },
  2: { id: 2, name: 'THE HIGHLANDS', what: 'the Highlands', territory: { x0: MAP2.cx - MAP2.half, z0: MAP2.cz - MAP2.half, x1: MAP2.cx + MAP2.half, z1: MAP2.cz + MAP2.half }, m2: MAP2.size * MAP2.size },
};
export const mapOf = (r) => (r?.map === 2 || (r?.x0 ?? 0) > 10000 ? 2 : 1);   // (a rectangle in Map 2's coordinates is a Map 2 area)
export const ETA_MIN = 120, ETA_MAX = 180;                   // (the old fixed estimate: now SG's estimate comes from the real trip, see aorvis/field.js)
export { SENSORS, SENSOR_IDS, MODES };

/** the seven desks of the office room, and which colleague greets you at each */
export const DESKS = [
  { id: 'chief', label: 'CHIEF SURVEYOR', npc: 'sg' }, { id: 'dataproc', label: 'DATA PROCESSING', npc: 'sg' }, { id: 'qaqc', label: 'DATA QA/QC', npc: 'sg' },
  { id: 'admin', label: 'ADMIN', npc: 'sg' }, { id: 'ai', label: 'INTERPRETATION ASSISTANT', npc: 'sg' }, { id: 'sde', label: 'SDE', npc: 'nitish' }, { id: 'acct', label: 'ACCOUNTANT', npc: 'nitish' },
];
export const NPC_NAMES = { sg: 'SG', nitish: 'NITISH', nikhil: 'NIKHIL', soel: 'SOEL', rjd: 'RJD' };
export const GREETING = { sg: 'Hey, I am SG.', nitish: 'Hey, I am Nitish.' };
export const PPE = ['helmet', 'vest', 'boots'];
export const PPE_NAME = { helmet: 'SAFETY HELMET', vest: 'HIGH-VISIBILITY VEST', boots: 'GUMBOOTS' };

// ------------------------------------------------------------------ the survey area
/** the part of a rectangle that lies inside the accessible circle (exact: integrate the chord length over x) */
export function rectArea(r) {
  if (mapOf(r) === 2) return Math.max(0, r.x1 - r.x0) * Math.max(0, r.z1 - r.z0);                   // (Map 2 is a plain square)
  const lo = Math.max(r.x0, -WORLD_R), hi = Math.min(r.x1, WORLD_R);
  if (hi <= lo || r.z1 <= r.z0) return 0;
  // area of {x0<=x<=x1, z0<=z<=z1, x2+z2<=R2} = integral over x of the overlap of [z0,z1] with [-h,h]
  const N = 400, dx = (hi - lo) / N; let a = 0;
  for (let i = 0; i < N; i++) { const x = lo + (i + 0.5) * dx, h = Math.sqrt(Math.max(0, WORLD_R * WORLD_R - x * x)); a += Math.max(0, Math.min(r.z1, h) - Math.max(r.z0, -h)) * dx; }
  return a;
}
/** a rectangle from two corners (any order), clamped to the territory */
export function normRect(a, b, map = 1) {
  const c = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), T = MAPS[map].territory;
  return { map, x0: c(Math.min(a.x, b.x), T.x0, T.x1), z0: c(Math.min(a.z, b.z), T.z0, T.z1), x1: c(Math.max(a.x, b.x), T.x0, T.x1), z1: c(Math.max(a.z, b.z), T.z0, T.z1) };
}
/** area, percentage of the whole map, and whether the contract rules allow it */
export function validateArea(r) {
  const M = MAPS[mapOf(r)], m2 = rectArea(r), pct = (100 * m2) / M.m2;
  if (m2 < 2500) return { ...r, m2, pct, ok: false, reason: 'Select a larger area: at least 50 m by 50 m.' };
  if (pct > MAX_PCT + 1e-9) return { ...r, m2, pct, ok: false, reason: `That is ${pct.toFixed(1)}% of ${M.what}. A single contract may cover at most ${MAX_PCT}%: resize or redraw the selection.` };
  return { ...r, m2, pct, ok: true, reason: null };
}
export const polygonOf = (r) => [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]];

// ------------------------------------------------------------------ equipment (the survey system's own rules)
export const canMount = (sensor, mount) => !!SENSORS[sensor] && !!MODES[mount] && canMountOn(sensor, mount);
export const equipmentName = (c) => `${SENSORS[c.sensor].name} (${SENSORS[c.sensor].short}) - ${MODES[c.mount].label}`;

// ------------------------------------------------------------------ the contract record
export const STATUS = { ACCEPTED: 'ACCEPTED', SUBMITTED: 'SUBMITTED', IN_FIELD: 'IN FIELD', DATA_DELIVERED: 'RAW DATA DELIVERED', PROCESSED: 'DATA PROCESSED', QAQC: 'QA/QC APPROVED', AI_DONE: 'AI ANALYSIS COMPLETE', INTEGRATED: 'AI MODULE INTEGRATED', FINAL_READY: 'FINAL REPORT READY', FINAL_SUBMITTED: 'FINAL FINDINGS SUBMITTED TO DIRECTOR', COMPLETED: 'COMPLETED', CANCELLED: 'CANCELLED' };
/** a contract is active until it is completed, cancelled, or its final findings have been handed to the Director (older saves kept the old status text) */
export const isActive = (c) => !!c && c.status !== STATUS.COMPLETED && c.status !== STATUS.CANCELLED && !c.flow?.finalSubmitted;
/** only one active contract at a time */
export const canRequest = (c) => !isActive(c);
export function newContract(seq, area, sensor, mount, year = 2026) {
  if (!area?.ok) throw new Error('invalid survey area');
  if (!canMount(sensor, mount)) throw new Error('invalid sensor / mount');
  return {
    id: `AOR-${year}-${String(seq).padStart(4, '0')}`, seq, status: STATUS.ACCEPTED, accepted: true,
    area: { map: mapOf(area), x0: area.x0, z0: area.z0, x1: area.x1, z1: area.z1, m2: area.m2, pct: area.pct }, polygon: polygonOf(area), sensor, mount,
    assignment: `Geophysical survey of ${(area.m2 / 1e6).toFixed(3)} km2 (${area.pct.toFixed(1)}% of ${MAPS[mapOf(area)].what}) with ${SENSORS[sensor].name}, ${MODES[mount].label.toLowerCase()}`,
    submitted: false, etaSec: null, ppe: { helmet: false, vest: false, boots: false }, sensorRetrieved: false, kit: null, teamDeparted: false, departAt: null, dataDelivered: false, usb: null, sgBack: false,
    flow: { rawSubmitted: false, processed: false, qaqc: false, aiLeaveSeen: false, adminDone: false, aiDone: false, sdeIntegrated: false, reportViewed: false, finalSubmitted: false },
    survey: null, ai: null, finalReport: null, docs: {},
  };
}
/** SG's estimate, drawn ONCE when the contract is submitted (whole seconds, 2:00 to 3:00) and kept */
export const drawEta = (rng = Math.random) => ETA_MIN + Math.floor(rng() * (ETA_MAX - ETA_MIN + 1));
export const fmtEta = (s) => `${Math.floor(s / 60)} minute${Math.floor(s / 60) === 1 ? '' : 's'} ${String(s % 60).padStart(2, '0')} seconds`;
export const ppeComplete = (c) => PPE.every((k) => c?.ppe[k]);
export const nextPpe = (c) => PPE.find((k) => !c?.ppe[k]) ?? null;
/** the USB drive: the raw data package of THIS contract */
export const makeUsb = (c, at) => ({ contractId: c.id, sensor: c.sensor, mount: c.mount, area: { ...c.area }, polygon: c.polygon, assignment: c.assignment, at, label: `RAW ${SENSORS[c.sensor].short} ${c.id}` });

/** the documents and drives that pass between the departments; each belongs to ONE contract and cannot be used for another */
export const ITEM = { RAW_USB: 'raw-usb', PROCESSING: 'processing-report', AI_USB: 'ai-usb', FINAL: 'final-report' };
export const itemId = (c, kind) => `${c.id}:${kind}`;
export const hasItem = (items, c, kind) => !!c && items.some((q) => q.id === itemId(c, kind) && q.contractId === c.id);
export const ITEM_LABEL = { [ITEM.RAW_USB]: 'RAW DATA USB', [ITEM.PROCESSING]: 'PROCESSING REPORT', [ITEM.AI_USB]: 'INTERPRETATION USB', [ITEM.FINAL]: 'FINAL FINDINGS REPORT' };
export const makeItem = (c, kind, extra = {}) => ({ id: itemId(c, kind), kind, type: kind.endsWith('usb') ? 'usb' : 'doc', contractId: c.id, label: `${ITEM_LABEL[kind]} ${c.id}`, sensor: c.sensor, mount: c.mount, area: { ...c.area }, ...extra });

/** what the player is told to do next */
export function objectiveFor(c, deliverIn = null) {
  if (!isActive(c)) return null;
  const f = c.flow ?? {};
  if (f.reportViewed) return { id: 'rjd', text: 'RETURN TO DIRECTOR RJD AND SUBMIT THE FINAL FINDINGS REPORT.', target: 'rjd' };
  if (f.sdeIntegrated) return { id: 'sde-report', text: 'OPEN THE FINDINGS REPORT AT THE SDE WORKSTATION', target: 'sde' };
  if (f.aiDone) return { id: 'sde', text: 'SUBMIT AI ANALYSIS DATA TO SDE.', target: 'sde' };
  if (f.adminDone) return { id: 'ai2', text: 'RETURN TO THE INTERPRETATION ASSISTANT DEPARTMENT.', target: 'ai' };
  if (f.aiLeaveSeen) return { id: 'admin', text: 'REPORT TO ADMIN DEPARTMENT.', target: 'admin' };
  if (f.qaqc) return { id: 'ai', text: 'PROCEED TO THE INTERPRETATION ASSISTANT DEPARTMENT.', target: 'ai' };
  if (f.processed) return { id: 'qaqc', text: 'SUBMIT PROCESSING REPORT TO DATA QA/QC.', target: 'qaqc' };
  if (c.dataDelivered) return { id: 'return', text: 'RETURN TO AORVIS - DATA PROCESSING DEPARTMENT', target: 'dataproc' };
  if (c.teamDeparted) return { id: 'field', text: `FIELD TEAM DEPLOYED - SG WILL BRING THE RAW DATA${deliverIn != null ? ` (about ${Math.max(0, Math.ceil(deliverIn))} s)` : ''}`, target: null };
  if (c.submitted) return { id: 'fetch', text: `SG IS PREPARING THE FIELD TEAM AND YOUR ${c.sensor.toUpperCase()} EQUIPMENT${c.etaSec ? ` - ESTIMATED SURVEY TIME ${fmtEta(c.etaSec)}` : ''}`, target: null };
  return { id: 'report', text: 'PROCEED TO THE AORVIS OFFICE ROOM AND REPORT TO THE CHIEF SURVEYOR.', target: 'chief' };
}

// ------------------------------------------------------------------ persistence
export const serialize = (state) => JSON.stringify({ v: 1, ...state });
export function restore(text) { try { const d = JSON.parse(text); return d?.v === 1 ? d : null; } catch { return null; } }
