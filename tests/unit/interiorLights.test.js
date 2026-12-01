import { describe, expect, it } from 'vitest';
import { LampPool } from '../../src/engine/world/lampPool.js';
import { MOODS, roomLamp, roomLamps, exitSign, deskLamp, screenSpill } from '../../src/engine/world/interiorLights.js';

const mkCtx = () => { const boxes = []; return { boxes, glow: { lamps: new LampPool(), box: (...a) => boxes.push(a) } }; };

describe('interior lights', () => {
  it('every mood is a complete look', () => {
    for (const m of Object.values(MOODS)) { expect(m.panel).toBeTypeOf('number'); expect(m.lamp).toBeTypeOf('number'); expect(m.intensity).toBeGreaterThan(0); expect(m.range).toBeGreaterThan(4); }
    expect(MOODS.tax.panel).not.toBe(MOODS.ats.panel);
  });
  it('room lamps are lit day and night (onAt -1) with no glow sprite by default', () => {
    const c = mkCtx(); const l = roomLamp(c, 'ats', 1, 2, 3);
    expect(l.onAt).toBe(-1); expect(l.size).toBe(0); expect(c.glow.lamps.nAlways).toBe(1);
    roomLamps(c, 'aorvis', 4, [[0, 0], [5, 5, 0.5]]); expect(c.glow.lamps.count).toBe(3);
  });
  it('a lamp pool with only interior lamps is lit at DAY near them and constant in light count', () => {
    const c = mkCtx(); roomLamps(c, 'shms', 5, Array.from({ length: 20 }, (_, i) => [i * 3, 0]));
    const p = c.glow.lamps; for (let i = 0; i < 40; i++) p.update(0.05, { x: 0, y: 1.6, z: 0 }, 0);
    expect(p.lights.length).toBe(8); expect(p.lights.filter((x) => x.visible).length).toBe(8); expect(p.lights[0].intensity).toBeGreaterThan(20);
  });
  it('helpers add glow geometry and degrade without a pool', () => {
    const c = mkCtx(); exitSign(c, 0, 3, 0); deskLamp(c, 1, 1, 1); screenSpill(c, 'aorvis', 0, 2, 0);
    expect(c.boxes.length).toBeGreaterThanOrEqual(3);
    const n = { glow: { box() {} } }; expect(roomLamp(n, 'ats', 0, 0, 0)).toBeNull();
  });
});
