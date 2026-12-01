import { describe, it, expect } from 'vitest';
import { respawnPoint } from '../../src/engine/player/respawn.js';
import { caveCameraDist } from '../../src/engine/player/caveCamera.js';
import { inMap2 } from '../../src/engine/world/terrain.js';

describe('respawnPoint', () => {
  it('Map 1 uses the spawn', () => expect(respawnPoint(1, { x: -454, z: 108, yaw: 1 })).toEqual({ x: -454, z: 108, yaw: 1 }));
  it('Map 2 stays inside Map 2, at the beach by the pier gate', () => {
    const p = respawnPoint(2, { x: -454, z: 108, yaw: 1 });
    expect(inMap2(p.x)).toBe(true);
    expect(p.z).toBeLessThan(-1300); expect(p.z).toBeGreaterThan(-1500);
  });
});

describe('caveCameraDist', () => {
  const cave = { floorY: 0, height: 3.8, open: (x) => x > -3 && x < 3 };
  const pos = { x: 0, y: 0, z: 0 };
  it('pulls in before the ceiling', () => {
    const d = caveCameraDist([cave], pos, { x: 0, y: 1.5, z: 0 }, { x: 0, y: 0.6, z: 0.8 }, 7.5);
    expect(1.5 + 0.6 * d).toBeLessThanOrEqual(3.8 - 0.45 + 1e-6);
  });
  it('pulls in before a wall and leaves open air alone', () => {
    expect(caveCameraDist([cave], pos, { x: 0, y: 1.5, z: 0 }, { x: 1, y: 0, z: 0 }, 7.5)).toBeLessThanOrEqual(3);
    expect(caveCameraDist([], pos, { x: 0, y: 1.5, z: 0 }, { x: 1, y: 0, z: 0 }, 7.5)).toBe(7.5);
  });
});
