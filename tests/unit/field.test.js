import { describe, it, expect } from 'vitest';
import { planField, stateAt, trapDist, trapTime, surveyTrack, trackAt, SPEEDUP, TRUCK, SURVEY_MIN, SURVEY_MAX } from '../../src/engine/gameplay/aorvis/field.js';

const area = (x0, z0, x1, z1) => ({ x0, z0, x1, z1, m2: (x1 - x0) * (z1 - z0) });
const contract = (a, sensor = 'mag', mount = 'drone') => ({ area: a, sensor, mount });
const env = { start: { x: 54, z: 150 }, blocked: () => false, wet: () => false };

describe('the AORVIS field survey timeline', () => {
  it('a drive is smooth and never faster than 3x the pickup', () => {
    const len = 900, v = TRUCK * SPEEDUP; let last = 0, maxV = 0;
    for (let t = 0; t <= trapTime(len, v) + 1; t += 0.1) { const d = trapDist(len, v, t); maxV = Math.max(maxV, (d - last) / 0.1); expect(d >= last - 1e-9).toBe(true); last = d; }
    expect(Math.abs(last - len) < 1e-6).toBe(true); expect(maxV <= v + 0.2).toBe(true);
  });
  it('the survey lines cover the area, and the survey time stays within bounds for any size', () => {
    for (const [a, mount] of [[area(100, 200, 160, 260), 'hand'], [area(-300, -300, 100, 100), 'rover'], [area(-500, -300, 100, 200), 'drone'], [area(-100, 300, 200, 700), 'hand']]) {
      const p = planField(contract(a, 'mag', mount), env);
      expect(p.survey >= SURVEY_MIN && p.survey <= SURVEY_MAX).toBe(true); expect(p.track.length > 0).toBe(true);
      expect(p.total).toBeGreaterThan(p.drive * 2 + p.survey); expect(p.eta % 10).toBe(0);
    }
  });
  it('phases run in order: out, set up, survey, pack, back, done; the team is in the truck only on the road', () => {
    const p = planField(contract(area(300, 100, 500, 300), 'gpr', 'rover'), env), seen = [];
    for (let t = 0; t <= p.total + 5; t += 1) { const s = stateAt(p, t); if (seen.at(-1) !== s.phase) seen.push(s.phase); const road = s.phase === 'drive' || s.phase === 'back' || s.phase === 'done'; for (const q of Object.values(s.people)) expect(q.inTruck).toBe(road); }
    expect(seen).toEqual(['drive', 'setup', 'survey', 'pack', 'back', 'done']);
  });
  it('the truck starts at the office, parks inside the area and returns to the office; no jumps', () => {
    const a = area(300, 100, 500, 300), p = planField(contract(a, 'mag', 'hand'), env); let prev = stateAt(p, 0).truck;
    expect(Math.hypot(prev.x - 54, prev.z - 150) < 1).toBe(true);
    for (let t = 0.5; t <= p.total; t += 0.5) { const q = stateAt(p, t).truck; expect(Math.hypot(q.x - prev.x, q.z - prev.z) <= TRUCK * SPEEDUP * 0.5 + 0.5).toBe(true); prev = q; }
    expect(Math.hypot(prev.x - 54, prev.z - 150) < 2).toBe(true);
    const mid = stateAt(p, p.t2 + 1).truck; expect(mid.x >= a.x0 && mid.x <= a.x1 && mid.z >= a.z0 && mid.z <= a.z1).toBe(true);
  });
  it('the hand survey: Nikhil walks the lines inside the area; a drone or rover is shown as a machine', () => {
    const a = area(300, 100, 500, 300), hand = planField(contract(a, 'mag', 'hand'), env), drone = planField(contract(a, 'mag', 'drone'), env), rover = planField(contract(a, 'mag', 'rover'), env);
    for (let k = 0.1; k < 1; k += 0.2) { const s = stateAt(hand, hand.t2 + k * hand.survey).people.nikhil; expect(s.x >= a.x0 - 1 && s.x <= a.x1 + 1 && s.z >= a.z0 - 1 && s.z <= a.z1 + 1).toBe(true); expect(s.anim).toBe('walk'); }
    expect(stateAt(drone, drone.t2 + 5).machine.kind).toBe('drone'); expect(stateAt(rover, rover.t2 + 5).machine.kind).toBe('rover'); expect(stateAt(hand, hand.t2 + 5).machine).toBe(null);
    expect(stateAt(hand, hand.t2 + hand.survey * 0.5).progress).toBeCloseTo(0.5, 1);
  });
  it('water is skipped: no track point in the lake', () => {
    const wet = (x) => x > 350 && x < 400, tr = surveyTrack(area(300, 100, 500, 300), 20, wet);
    expect(tr.pts.every((q) => !wet(q[0]))).toBe(true); const q = trackAt(tr, tr.length * 0.5); expect(wet(q.x)).toBe(false);
  });
});
