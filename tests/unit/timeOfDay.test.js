import { createTimeOfDay, lookAt } from '../../src/engine/world/timeOfDay.js';
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
describe('time of day', () => {
  it('the AUTO cycle advances one hour per real minute', () => { const t = createTimeOfDay({ azimuth: new THREE.Vector3(1, 0, 0.3) }); t.update(0.016, 'auto'); const h = t.hour; for (let i = 0; i < 3750; i++) t.update(0.016, 'auto'); expect(Math.abs(t.hour - h - 1) < 0.01).toBe(true); });
  it('midday is bright and night is dark with the stars out', () => { expect(lookAt(12).night).toBe(0); expect(lookAt(23).night).toBe(1); expect(lookAt(12).sunI > lookAt(23).sunI).toBe(true); });
});
