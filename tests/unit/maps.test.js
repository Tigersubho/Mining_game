import { describe, it, expect } from 'vitest';
import { heightAt, waterLevelAt, regionName, MAP2_X0, inMap2 } from '../../src/engine/world/terrain.js';
import { MAP2, TUNNEL2, ARRIVE2, height2 } from '../../src/engine/world/map2.js';
import { SEA } from '../../src/engine/world/map2Terrain.js';
import { newTransition, stepTransition, FADE_SECONDS } from '../../src/engine/gameplay/portals.js';
import { WORLD_R } from '../../src/engine/config.js';

describe('Map 2 shares the world coordinate space, far from Map 1', () => {
  it('lives at x > 10 000, well clear of Map 1 and beyond its camera range', () => {
    expect(MAP2.cx - MAP2.half).toBeGreaterThan(MAP2_X0); expect(MAP2_X0).toBeGreaterThan(WORLD_R * 5); expect(MAP2.size).toBeGreaterThanOrEqual(5000); expect(inMap2(MAP2.cx)).toBe(true); expect(inMap2(0)).toBe(false);
  });
  it('terrain queries are sent to the right map', () => {
    expect(heightAt(MAP2.cx, MAP2.cz + 100)).toBe(height2(MAP2.cx, MAP2.cz + 100)); expect(regionName(MAP2.cx, 0)).toBe('THE HIGHLANDS'); expect(waterLevelAt(MAP2.cx, 0)).toBeLessThan(-100);
    expect(heightAt(0, 0)).toBeLessThan(10); expect(regionName(0, 0)).toBe('Mining Haven Hub');                                  // Map 1 is untouched
  });
  it('the road where you arrive is level, and a hill stands over the tunnel', () => {
    for (const dz of [-60, -300, -700]) for (const dx of [-12, 0, 12]) expect(Math.abs(heightAt(TUNNEL2.ax + dx, TUNNEL2.az + dz) - MAP2.baseY), `${dx},${dz}`).toBeLessThan(0.6);
    expect(heightAt(TUNNEL2.ax, TUNNEL2.az + TUNNEL2.L / 2) - TUNNEL2.y).toBeGreaterThan(15);
    for (const [x, z] of [[MAP2.cx - MAP2.half + 5, 0], [MAP2.cx + MAP2.half - 5, 0], [MAP2.cx, MAP2.half - 5]]) expect(heightAt(x, z)).toBeGreaterThan(MAP2.baseY + 300);   // a mountain rim closes the map on the east, west and north; the south is open sea (no rim): see map2Coast.test.js
    expect(heightAt(MAP2.cx, -MAP2.half + 5)).toBeLessThan(SEA.y);
  });
  it('you arrive inside the tunnel, in the right-hand lane, well away from the trigger (no trip back at once)', () => {
    const a = ARRIVE2(); expect(a.z).toBeGreaterThan(TUNNEL2.az + 4); expect(a.z).toBeLessThan(TUNNEL2.az + 14);   // (next to the mouth, where the screen is not yet dark: no trip back at once) expect(Math.abs(a.x - TUNNEL2.ax)).toBeGreaterThan(2); expect(Math.abs(Math.abs(a.yaw) - Math.PI)).toBeLessThan(1e-6);
  });
});

describe('the fade-to-black trip', () => {
  it('fades out, swaps once, fades in, and is idle again', () => {
    const T = { ...newTransition(), state: 'out', dest: 2 }; let swaps = 0, done = false, maxFade = 0;
    for (let i = 0; i < 400 && !done; i++) { const r = stepTransition(T, 0.05, { needsLoad: false, loaded: true }); if (r.swap) { swaps++; expect(T.fade).toBeGreaterThanOrEqual(1); } if (r.done) done = true; maxFade = Math.max(maxFade, T.fade); }
    expect(swaps).toBe(1); expect(done).toBe(true); expect(maxFade).toBe(1); expect(T.fade).toBe(0); expect(T.state).toBe('idle');
  });
  it('the first trip to Map 2 waits for it to load (behind the black screen), once', () => {
    const T = { ...newTransition(), state: 'out', dest: 2 }; let loads = 0, swaps = 0;
    for (let i = 0; i < 60; i++) { const r = stepTransition(T, 0.05, { needsLoad: true, loaded: false }); loads += r.load ? 1 : 0; swaps += r.swap ? 1 : 0; }
    expect(loads).toBe(1); expect(swaps).toBe(0); expect(T.state).toBe('loading'); expect(T.fade).toBe(1);
    T.state = 'swap'; const r = stepTransition(T, 0.05, { needsLoad: true, loaded: true }); expect(r.swap).toBe(true); expect(T.state).toBe('in');
    expect(FADE_SECONDS).toBeGreaterThan(0.3);
  });
});
