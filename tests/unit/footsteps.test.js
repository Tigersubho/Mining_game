import { SURFACES } from '../../src/engine/audio/footsteps.js';
import { surfaceAt } from '../../src/engine/audio/surface.js';
import { describe, it, expect } from 'vitest';
describe('footstep surfaces', () => {
  it('always names a known surface; wading is water; a raised deck is wood; indoors is stone', () => {
    for (const [x, z] of [[0, 0], [300, 100], [-300, 200], [100, -400], [700, 50]]) expect(SURFACES).toContain(surfaceAt(x, z, 0.3));
    expect(surfaceAt(0, 0, 0, false, true)).toBe('water'); expect(surfaceAt(0, 0, 50)).toBe('wood'); expect(surfaceAt(0, 0, 0, true)).toBe('stone');
  });
});
