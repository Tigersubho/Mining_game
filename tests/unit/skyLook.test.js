import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { lookAt, MODE_HOURS } from '../../src/engine/world/timeOfDay.js';
import { duskAmount, fogDensityFor, fireflyTarget, starField, updateGrade, createGrade, waterLook, GRADE_U, FOG_BASE } from '../../src/engine/world/skyLook.js';

const look = (m) => lookAt(MODE_HOURS[m]);
describe('sky / ground look', () => {
  it('dusk is strong in the evening look only', () => {
    expect(duskAmount(look('day').el)).toBeLessThan(0.05);
    expect(duskAmount(look('evening').el)).toBeGreaterThan(0.7);
    expect(duskAmount(look('night').el)).toBe(0);
  });
  it('fog: unchanged by day, hazier at evening, denser at night', () => {
    const d = (m) => { const E = look(m); return fogDensityFor(duskAmount(E.el), E.night); };
    expect(d('day')).toBeCloseTo(FOG_BASE, 4); expect(d('evening')).toBeGreaterThan(d('day')); expect(d('night')).toBeGreaterThan(d('day'));
  });
  it('fireflies are off by day, on at night, brightest in the jungle', () => {
    expect(fireflyTarget(0, 1)).toBe(0);
    expect(fireflyTarget(1, 1)).toBeGreaterThan(fireflyTarget(1, 0));
    expect(fireflyTarget(1, 0)).toBeGreaterThan(0);
    expect(fireflyTarget(0.3, 1)).toBe(0);
  });
  it('star field is deterministic, in the upper sky, mostly dim with a few bright', () => {
    const a = starField(500, 3), b = starField(500, 3);
    expect(Array.from(a.pos.slice(0, 30))).toEqual(Array.from(b.pos.slice(0, 30)));
    for (let i = 0; i < 500; i++) { expect(a.pos[i * 3 + 1]).toBeGreaterThan(-0.06 * 640 - 1); expect(Math.hypot(a.pos[i * 3], a.pos[i * 3 + 1], a.pos[i * 3 + 2])).toBeCloseTo(640, 0); }
    const bright = Array.from(a.mag).filter((m) => m > 0.5).length; expect(bright).toBeGreaterThan(0); expect(bright).toBeLessThan(120);
  });
  it('grade: warm rim at evening, cool dark foliage at night, nothing by day', () => {
    const g = createGrade(), sun = new THREE.Vector3(0.5, 0.2, 0.4).normalize();
    updateGrade(look('day'), sun, g); expect(GRADE_U.uFRim.value.r).toBeLessThan(0.02); expect(GRADE_U.uFTint.value.r).toBeCloseTo(1, 2);
    updateGrade(look('evening'), sun, g); expect(GRADE_U.uFRim.value.r).toBeGreaterThan(GRADE_U.uFRim.value.b); expect(g.hemiWarm).toBeGreaterThan(0.1); expect(g.expMul).toBeGreaterThan(1.03);
    updateGrade(look('night'), sun, g); expect(GRADE_U.uFTint.value.b).toBeGreaterThan(GRADE_U.uFTint.value.r); expect(GRADE_U.uGTint.value.b).toBeGreaterThan(GRADE_U.uGTint.value.r);
  });
  it('water reflects the look: orange at evening, dim at night with a moon glint, sun glint by day', () => {
    const w = (m) => { const E = look(m); return waterLook(E, duskAmount(E.el), { sky: new THREE.Color(), tint: new THREE.Color(), sunGlint: 0, moonGlint: 0 }); };
    expect(w('evening').sky.r).toBeGreaterThan(w('evening').sky.b * 0.9);
    expect(w('day').sky.b).toBeGreaterThan(w('day').sky.r);
    expect(w('night').tint.r).toBeLessThan(0.3); expect(w('night').moonGlint).toBeGreaterThan(0.5); expect(w('night').sunGlint).toBe(0); expect(w('day').moonGlint).toBe(0);
  });
});
