import { armPose, CYCLE } from '../../src/engine/survey/excavator.js';
import { armToJcb } from '../../src/engine/survey/jcbArm.js';
import { describe, it, expect } from 'vitest';
describe('JCB arm mapping', () => {
  it('a scoop cycle sweeps the JCB arm, bucket and swing through a useful range, always within the joint limits', () => {
    const r = { arm: [9, -9], bucket: [9, -9], swing: [9, -9] };
    for (let c = 0; c <= 1.0001; c += 0.02) { const g = armToJcb(armPose(c * CYCLE, 40)); for (const k of Object.keys(r)) { r[k][0] = Math.min(r[k][0], g[k]); r[k][1] = Math.max(r[k][1], g[k]); } }
    console.log('RANGES', JSON.stringify(r));
    expect(r.arm[1] - r.arm[0] > 0.4).toBe(true);        // the arm lifts and lowers
    expect(r.bucket[1] - r.bucket[0] > 1.0).toBe(true);  // the bucket curls and opens
    expect(r.swing[1] - r.swing[0] > 1).toBe(true);      // it swings to the spoil heap and back
    expect(r.arm[0] >= 0 && r.arm[1] <= 0.85 && r.bucket[0] >= -0.95 && r.bucket[1] <= 0.95).toBe(true);
  });
});
