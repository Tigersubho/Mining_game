import { SENSORS, MODES, footprint } from '../../survey/sensors.js';
import { Channel } from '../../survey/grid.js';
import { detect, interpret, intensityOf } from '../../survey/analysis.js';
import { DEPOSIT_MINERALS } from '../../survey/minerals.js';
import { heightAt, waterLevelAt } from '../../world/terrain.js';
import { mulberry32 } from '../../noise.js';

/**
 * The company's field survey of ONE contract: the selected sensor, carried the selected way, measures the contract rectangle on parallel
 * lines. It uses the game's own physics: geology.measure() for the signal, the sensor's noise / footprint / quality, the sparse
 * interpolating grid (Channel) and the anomaly detector (analysis.detect). Nothing is invented afterwards:
 *   - readings exist only where the team walked / drove / flew (water is skipped unless it is a drone), the rest stays unclassified
 *   - findings are anomalies the detector picked from those readings, inside the contract rectangle
 *   - the real body under a finding (if any) goes into the protected-deposit registry, so no mineral shift can move or delete it
 * The result is plain data (JSON) kept on the contract.
 */
const LINE = { hand: 8, rover: 12, drone: 20, plane2: 30, plane6: 40 }, STEP = { hand: 4, rover: 6, drone: 8, plane2: 10, plane6: 12 }; // line spacing and reading spacing (m)
const MAX_SAMPLES = 30000, RASTER = 72, JOIN = 28, MERGE = 14;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r4 = (v) => (Number.isFinite(v) ? +v.toPrecision(5) : null);

export const CLASSES = ['Strong mineralisation indicator', 'Possible mineralisation', 'Geological anomaly requiring further investigation', 'Low-confidence target'];
const mineralName = (t) => DEPOSIT_MINERALS[t]?.name ?? t.toUpperCase();

/** survey the contract area; returns the persistent survey record (and protects what lies under the findings) */
export function runContractSurvey(contract, geo, now = 0) {
  const { sensor, mount, area } = contract, sd = SENSORS[sensor], md = MODES[mount], rng = mulberry32(7000 + contract.seq * 131);
  const gauss = () => { let u = 0; while (!u) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()); };
  const W = area.x1 - area.x0, H = area.z1 - area.z0;
  let line = LINE[mount], step = STEP[mount]; const n0 = (W / line) * (H / step); if (n0 > MAX_SAMPLES) { const k = Math.sqrt(n0 / MAX_SAMPLES); line *= k; step *= k; }
  const prevLayer = geo.layer; geo.layer = 'surface';
  const chans = Object.fromEntries(sd.channels.map((c) => [c.id, new Channel(sensor, c.id)]));
  const rad = footprint(sensor, mount, md.height), nm = (1.6 - 0.6 * sd.accuracy) * (mount === 'drone' || md.plane ? 1.3 : 1), out = {};
  let samples = 0, flip = 1;
  for (let x = area.x0 + line / 2; x < area.x1; x += line, flip = -flip) {
    for (let k = 0; k * step < H; k++) {
      const z = flip > 0 ? area.z0 + step / 2 + k * step : area.z1 - step / 2 - k * step; if (z < area.z0 || z > area.z1) continue;
      if (mount !== 'drone' && !md.plane && heightAt(x, z) < waterLevelAt(x, z) + 0.3) continue; // nobody walks or drives across open water
      const raw = geo.measure(sensor, x, z, md.height, out); samples++;
      for (const ch of sd.channels) {
        let v = sensor === 'gamma' ? out[ch.id] : raw; if (ch.mode === 'log') v = Math.log10(Math.max(0.1, v));
        v += sd.noise[ch.id] * nm * gauss() * (sensor === 'gamma' ? Math.sqrt(Math.max(0.3, v) / 2) : 1);
        chans[ch.id].splat(x, z, v, rad, md.quality);
      }
    }
  }
  // ---- anomalies picked from those readings (same detector as the live survey), kept only inside the contract rectangle
  const inside = (p) => p.x >= area.x0 && p.x <= area.x1 && p.z >= area.z0 && p.z <= area.z1;
  const anoms = []; let nextA = 1;
  for (const ch of sd.channels) {
    const chan = chans[ch.id];
    for (const d of detect(chan, chan.refreshStats(sd.noise[ch.id]))) {
      if (!inside(d) || !(chan.at(d.x, d.z) === chan.at(d.x, d.z))) continue; // outside the contract, or on unclassified ground
      const ex = anoms.find((a) => a.ch === d.ch && a.sign === d.sign && Math.hypot(a.x - d.x, a.z - d.z) < MERGE);
      if (ex) { if (d.zscore > ex.zscore) Object.assign(ex, { x: d.x, z: d.z, peak: d.peak, zscore: d.zscore, area: Math.max(ex.area, d.area), elong: d.elong, depth: d.depth }); continue; }
      anoms.push({ id: nextA++, ...d, layer: 'surface', intensity: intensityOf(d.zscore) });
    }
  }
  // ---- findings: anomalies of all channels that sit together are ONE finding
  const order = anoms.slice().sort((a, b) => b.zscore - a.zscore), used = new Set(), findings = [];
  for (const top of order) {
    if (used.has(top.id)) continue;
    const members = order.filter((a) => !used.has(a.id) && Math.hypot(a.x - top.x, a.z - top.z) < JOIN); members.forEach((m) => used.add(m.id));
    const it = interpret(anoms, top.x, top.z, JOIN, 'surface'), n = findings.length + 1;
    const L = Math.sqrt(top.area * top.elong), Wd = Math.sqrt(top.area / top.elong);
    const depthOk = sensor !== 'gamma', mid = clamp(top.depth, 0.3, sd.depth);
    const depth = depthOk ? { lo: +clamp(mid * 0.7, 0.3, sd.depth).toFixed(1), hi: +clamp(mid * 1.4, 0.8, sd.depth).toFixed(1), basis: `${sd.short} half-width rule, ${sd.depth} m investigation depth`, approx: sensor !== 'gpr' } : { lo: null, hi: null, basis: 'Radiometrics see only the top ~0.5 m: depth is not estimable from this sensor', approx: true };
    const thick = depthOk ? +clamp(Wd * 0.35, 1, 8).toFixed(1) : null;
    const f = {
      id: `${contract.id}-F${String(n).padStart(2, '0')}`, n, contractId: contract.id, x: +top.x.toFixed(2), z: +top.z.toFixed(2), sensor, mount,
      anomalies: members.map((m) => ({ ch: m.ch, sign: m.sign, peak: r4(m.peak), zscore: +m.zscore.toFixed(1), intensity: m.intensity, area: Math.round(m.area), elong: +m.elong.toFixed(2) })),
      channels: [...new Set(members.map((m) => m.ch))], intensity: top.intensity, zscore: +top.zscore.toFixed(1), peak: r4(top.peak), sign: top.sign,
      type: it.title, interpretation: it.text, confidence: it.confidence, sensors: it.sensors,
      minerals: it.targets.map((t, i) => ({ id: t, name: mineralName(t), rank: i + 1 })), extent: { length: Math.round(L), width: Math.round(Wd), area: Math.round(top.area), strike: null },
      depth, thickness: thick, volume: depthOk ? Math.round(L * Wd * thick * 0.6) : null,
      volumeNote: depthOk ? 'estimated volume of the anomalous body (length x width x assumed thickness x 0.6); NOT a recoverable mineral quantity' : 'not estimable from radiometrics alone',
      featureId: null, featureSnap: null,
    };
    // the real body under it (a deposit or a decoy: the survey cannot tell) becomes world state that no reshuffle may touch
    const body = geo.protectNear(f.x, f.z, 'surface', JOIN);
    if (body) { f.featureId = body.id; f.featureSnap = geo.exportFeature(body); } else geo.exclude(f.x, f.z, 'surface', 20);
    findings.push(f);
  }
  // ---- gridded results for the report's contour maps (null = unclassified: never surveyed enough)
  const cw = W / RASTER, ch = H / RASTER, rasters = {}, stats = {};
  let covered = 0;
  for (const c of sd.channels) {
    const chan = chans[c.id], st = chan.refreshStats(sd.noise[c.id]); stats[c.id] = { bg: r4(st.bg), sd: r4(st.sd), lo: r4(st.lo), hi: r4(st.hi) }; const vals = [];
    for (let j = 0; j < RASTER; j++) for (let i = 0; i < RASTER; i++) vals.push(r4(chan.at(area.x0 + (i + 0.5) * cw, area.z0 + (j + 0.5) * ch)));
    rasters[c.id] = vals;
  }
  const first = rasters[sd.channels[0].id]; for (const v of first) if (v !== null) covered++;
  geo.layer = prevLayer;
  const frac = covered / (RASTER * RASTER);
  return {
    contractId: contract.id, sensor, mount, at: now, area: { ...area }, samples, lineSpacing: +line.toFixed(1), readingSpacing: +step.toFixed(1), footprint: +rad.toFixed(1),
    raster: { w: RASTER, h: RASTER }, rasters, stats, channels: sd.channels.map((c) => ({ id: c.id, label: c.label, unit: c.unit, mode: c.mode })),
    coverage: { fraction: +frac.toFixed(3), surveyedM2: Math.round(frac * area.m2), totalM2: Math.round(area.m2) },
    status: samples < 20 ? 'INSUFFICIENT DATA' : frac >= 0.5 ? 'COMPLETE' : 'PARTIAL', findings,
  };
}

/**
 * The AI module: reads the persistent findings (and nothing else) and grades them. Strength of evidence = signal intensity, the number of
 * channels / instruments that agree, the interpretation confidence and whether a target class could be named.
 */
export function aiAnalyse(survey, now = 0) {
  const graded = survey.findings.map((f) => {
    const agree = f.channels.length + f.sensors.length - 1, score = Math.round(0.45 * f.intensity + 0.3 * f.confidence + 7 * agree + 5 * Math.min(3, f.minerals.length));
    const cls = f.minerals.length && f.confidence >= 55 && f.zscore >= 10 && agree >= 2 ? CLASSES[0] : f.minerals.length && f.confidence >= 33 ? CLASSES[1] : f.confidence >= 26 || f.intensity >= 45 ? CLASSES[2] : CLASSES[3];
    return { id: f.id, score, class: cls, rank: 0 };
  }).sort((a, b) => b.score - a.score).map((g, i) => ({ ...g, rank: i + 1 }));
  const potential = graded.filter((g) => g.class !== CLASSES[3] && survey.findings.find((f) => f.id === g.id).minerals.length).length;
  return { contractId: survey.contractId, at: now, findings: graded, potentialTargets: potential, total: survey.findings.length, digest: `${survey.contractId}:${survey.samples}:${survey.findings.map((f) => f.id).join(',')}` };
}

/** everything the full-screen report shows, assembled from the survey record and the AI grading */
export function buildFinalReport(contract) {
  const sv = contract.survey, ai = contract.ai; if (!sv || !ai) return null;
  const grade = Object.fromEntries(ai.findings.map((g) => [g.id, g]));
  return {
    id: `${contract.id}-FINAL`, contractId: contract.id, sensor: contract.sensor, mount: contract.mount, area: sv.area, coverage: sv.coverage, status: sv.status, samples: sv.samples,
    anomalies: sv.findings.length, potentialTargets: ai.potentialTargets, survey: sv,
    findings: sv.findings.map((f) => ({ ...f, class: grade[f.id].class, aiScore: grade[f.id].score, aiRank: grade[f.id].rank })).sort((a, b) => a.aiRank - b.aiRank),
  };
}
