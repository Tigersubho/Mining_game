import { describe, it, expect } from 'vitest';
import { BRIDGES } from '../../src/engine/world/layout.js';
import { SENSORS, TARGETS, LIMITS, describeBridge, freshBridge, mountPoint, readSensor, seriesFor, assess, buildReport, isMonitored, monitorStart, weather, serialize, restore, componentBox, COMPONENTS, deckY } from '../../src/engine/gameplay/shms/model.js';

const roads = BRIDGES.filter((b) => b.kind === 'road');
const make = (i, t0 = 0) => { const b = freshBridge(describeBridge(roads[i], i, roads), roads[i]); for (const s of SENSORS) b.installed[s.id] = { t: t0, mount: mountPoint(roads[i], s.id).mount }; return b; };

describe('bridges and their instruments', () => {
  it('every road bridge has a stable id and a distinct name', () => {
    const d = roads.map((b, i) => describeBridge(b, i, roads));
    expect(new Set(d.map((q) => q.id)).size).toBe(roads.length); expect(new Set(d.map((q) => q.name)).size).toBe(roads.length);
    expect(roads.length).toBeGreaterThanOrEqual(9);
  });
  it('the six sensors each have their own unit and a mounting point ON the bridge', () => {
    expect(SENSORS.map((s) => s.id)).toEqual(['anemometer', 'temperature', 'humidity', 'strain', 'tilt', 'corrosion']);
    for (const b of roads) {
      const spots = SENSORS.map((s) => mountPoint(b, s.id));
      for (const m of spots) {
        const dx = m.stand.x - b.x, dz = m.stand.z - b.z, u = dx * b.dirx + dz * b.dirz, w = -dx * b.dirz + dz * b.dirx;
        expect(Math.abs(u)).toBeLessThan(b.length / 2); expect(Math.abs(w)).toBeLessThan(b.width / 2 + 0.2);
        expect(m.mount.y).toBeGreaterThan(deckY(b) - 2.2); expect(m.mount.y).toBeLessThan(deckY(b) + 4.5);
      }
      expect(new Set(spots.map((m) => `${m.mount.x.toFixed(1)},${m.mount.z.toFixed(1)},${m.mount.y.toFixed(1)}`)).size).toBe(6);
    }
  });
  it('the dashboard only exists once all six are in', () => {
    const b = make(0); delete b.installed.tilt; expect(isMonitored(b)).toBe(false); expect(monitorStart(b)).toBeNull(); expect(assess(b, 100)).toBeNull();
    b.installed.tilt = { t: 50, mount: {} }; expect(isMonitored(b)).toBe(true); expect(monitorStart(b)).toBe(50);
  });
});

describe('the monitoring simulation is one consistent record', () => {
  it('a reading is a pure function of bridge, sensor and time (nothing is re-randomised)', () => {
    const b = make(2); for (const s of SENSORS) expect(readSensor(b, s.id, 123)).toEqual(readSensor(b, s.id, 123));
    expect(seriesFor(b, 'strain', 300)).toEqual(seriesFor(b, 'strain', 300));
  });
  it('series only start when the instrument was installed', () => {
    const b = make(1, 200); expect(seriesFor(b, 'temperature', 190)).toEqual([]); const s = seriesFor(b, 'temperature', 260); expect(s.length).toBeGreaterThan(5); expect(s[0].t).toBeGreaterThanOrEqual(200);
  });
  it('behaves like real data: wind and temperature drift gradually, temperature follows a day cycle, humidity opposes it', () => {
    const b = make(3); let maxStep = 0; for (let t = 0; t < 600; t += 4) maxStep = Math.max(maxStep, Math.abs(readSensor(b, 'temperature', t + 4).value - readSensor(b, 'temperature', t).value));
    expect(maxStep).toBeLessThan(1.6);
    const temps = []; for (let t = 0; t < 480; t += 8) temps.push(weather(b, t).temp); expect(Math.max(...temps) - Math.min(...temps)).toBeGreaterThan(8);
    let wmax = 0; for (let t = 0; t < 600; t += 4) wmax = Math.max(wmax, Math.abs(readSensor(b, 'anemometer', t + 4).value - readSensor(b, 'anemometer', t).value)); expect(wmax).toBeLessThan(6);
    const hot = weather(b, 480 * 0.3 + 120), cold = weather(b, 480 * 0.3 + 360); expect(hot.temp).toBeGreaterThan(cold.temp); expect(hot.rh).toBeLessThan(cold.rh);
  });
  it('strain responds to traffic loading; corrosion evolves slowly (never jumps)', () => {
    const b = make(0); const st = []; for (let t = 0; t < 400; t += 2) st.push(readSensor(b, 'strain', t).value); expect(Math.max(...st) - Math.min(...st)).toBeGreaterThan(25);
    let jump = 0; for (let t = 0; t < 900; t += 4) jump = Math.max(jump, Math.abs(readSensor(b, 'corrosion', t + 4).loss - readSensor(b, 'corrosion', t).loss)); expect(jump).toBeLessThanOrEqual(2);
  });
});

describe('assessment: the level comes from thresholds on the measurements, never from chance', () => {
  it('every bridge in the city ends up at the level it was built to have, however long you wait or when you installed', () => {
    for (let i = 0; i < roads.length; i++) for (const t0 of [0, 137, 900]) {
      const b = make(i, t0), a = assess(b, t0 + 260);
      expect(a.ready, `bridge ${i}`).toBe(true); expect(a.level, `bridge ${i} (${TARGETS[i % TARGETS.length]}) installed ${t0}`).toBe(TARGETS[i % TARGETS.length]);
    }
  });
  it('the city has bridges in all four conditions', () => { expect(new Set(roads.map((_, i) => TARGETS[i % TARGETS.length])).size).toBe(4); });
  it('components are colour-coded from the data: a settling pier is flagged, a healthy one is not', () => {
    const bad = roads.findIndex((_, i) => TARGETS[i % TARGETS.length] === 'CRITICAL'), good = roads.findIndex((_, i) => TARGETS[i % TARGETS.length] === 'LOW');
    const a = assess(make(bad), 300), g = assess(make(good), 300);
    expect(a.comps.filter((c) => c.type === 'pier').some((c) => c.severity >= 2)).toBe(true); expect(a.anomalies.length).toBeGreaterThan(0); expect(a.recs[0]).toMatch(/URGENT/);
    expect(g.comps.every((c) => c.severity === 0)).toBe(true); expect(g.anomalies).toEqual([]); expect(g.level).toBe('LOW');
    expect(a.stats.tiltMean).toBeGreaterThan(LIMITS.tilt[2]);
  });
  it('after maintenance is completed the same bridge reads healthy', () => {
    const i = roads.findIndex((_, k) => TARGETS[k % TARGETS.length] === 'HIGH'), b = make(i); expect(assess(b, 300).level).toBe('HIGH');
    b.repairedAt = 400; expect(assess(b, 405).ready).toBe(false); expect(assess(b, 700, 120).level).toBe('LOW');
  });
  it('the report is built from the actual assessment and carries every sensor', () => {
    const b = make(2, 0), r = buildReport(b, 300, 1);
    expect(r.level).toBe(assess(b, 300).level); expect(r.sensors).toHaveLength(6); expect(r.bridgeId).toBe(b.id); expect(r.id).toMatch(/^SHMS-BR-\d\d-001$/);
    expect(r.comps).toHaveLength(COMPONENTS.length); expect(r.sensors.every((s) => s.series.length > 3 && s.mount)).toBe(true); expect(r.recs.length).toBeGreaterThan(0);
  });
  it('every component has a box on the bridge to colour', () => { for (const c of COMPONENTS) { const bx = componentBox(roads[0], c); expect(Number.isFinite(bx.x + bx.y + bx.z)).toBe(true); } });
});

describe('persistence', () => {
  it('installed sensors (with world coordinates), reports and maintenance survive a save and load', () => {
    const bs = roads.map((b, i) => freshBridge(describeBridge(b, i, roads), b)); bs[0].installed = make(0, 5).installed; bs[0].report = buildReport(make(0, 5), 300); bs[0].maintenance = 'REQUESTED'; bs[0].submittedAt = 310;
    const text = serialize(bs, { clock: 321 }), fresh = roads.map((b, i) => freshBridge(describeBridge(b, i, roads), b));
    expect(restore(fresh, text)).toEqual({ clock: 321 });
    expect(fresh[0].installed.strain.mount).toEqual(bs[0].installed.strain.mount); expect(fresh[0].maintenance).toBe('REQUESTED'); expect(fresh[0].report.level).toBe(bs[0].report.level); expect(fresh[1].installed).toEqual({});
    expect(restore(fresh, 'not json')).toBeNull();
  });
});
