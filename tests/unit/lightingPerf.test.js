import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LIGHT_QUALITY, lightTier, clockInfo, fmtHour, phaseAtHour, gearGlow, propLightsOn, nearFade } from '../../src/engine/lightingQuality.js';
import { POOL_SIZE } from '../../src/engine/world/lampPool.js';
import { newLamp, lampBeam, LAMP_LOW } from '../../src/engine/player/headlamp.js';
import { createLampCone, CONE } from '../../src/engine/player/lampCone.js';
import { createRover, createDrone, createHandSensor, setGearNight, setScan } from '../../src/engine/survey/models.js';

describe('lighting quality tiers', () => {
  it('the pooled light counts match the lamp pool', () => { for (const q of ['low', 'medium', 'high']) expect(LIGHT_QUALITY[q].pool).toBe(POOL_SIZE[q]); });
  it('low and medium never bloom; only high does, and only while the governor is at level 0', () => {
    expect(lightTier('low').bloom).toBe(false); expect(lightTier('medium').bloom).toBe(false);
    expect(lightTier('high', 0).bloom).toBe(true); expect(lightTier('high', 1).bloom).toBe(false);
  });
  it('low has no glow sprites, medium a smaller near-camera glow cap than high', () => {
    expect(lightTier('low').sprites).toBe(false); expect(lightTier('low').glowNearPx).toBe(0);
    expect(lightTier('medium').glowNearPx).toBeGreaterThan(0); expect(lightTier('medium').glowNearPx).toBeLessThan(lightTier('high').glowNearPx);
    expect(lightTier('high', 2).glowNearPx).toBeLessThan(lightTier('high', 0).glowNearPx);
  });
  it('fewer pooled lights on lower quality and at governor level 2+; the headlamp cone goes at level 3', () => {
    expect(lightTier('low').pool).toBeLessThan(lightTier('medium').pool); expect(lightTier('medium').pool).toBeLessThan(lightTier('high').pool);
    expect(lightTier('high', 2).pool).toBe(4); expect(lightTier('low', 2).pool).toBe(2);
    expect(lightTier('high', 2).cone).toBe(true); expect(lightTier('high', 3).cone).toBe(false);
  });
  it('is allocation-free (cached) and tolerant of bad input', () => { expect(lightTier('high', 1)).toBe(lightTier('high', 1)); expect(lightTier('nope', 99)).toBe(lightTier('high', 3)); });
});

describe('HUD clock', () => {
  it('formats hours', () => { expect(fmtHour(0)).toBe('00:00'); expect(fmtHour(17.75)).toBe('17:45'); expect(fmtHour(23.999)).toBe('23:59'); expect(fmtHour(25.5)).toBe('01:30'); expect(fmtHour(-1)).toBe('23:00'); });
  it('phases follow the time-of-day keys', () => {
    expect(phaseAtHour(11)).toBe('DAY'); expect(phaseAtHour(17.9)).toBe('EVENING'); expect(phaseAtHour(23)).toBe('NIGHT'); expect(phaseAtHour(2)).toBe('NIGHT'); expect(phaseAtHour(5.5)).toBe('DAWN');
  });
  it('fixed modes show their own label and no time; AUTO shows the phase of the hour and hh:mm', () => {
    expect(clockInfo('evening', 17.9)).toMatchObject({ phase: 'EVENING', icon: 'dusk', time: null });
    expect(clockInfo('night', 23)).toMatchObject({ phase: 'NIGHT', icon: 'moon', time: null });
    expect(clockInfo('day', 11)).toMatchObject({ phase: 'DAY', icon: 'sun' });
    expect(clockInfo('auto', 13.25)).toMatchObject({ phase: 'DAY', icon: 'sun', time: '13:15' });
    expect(clockInfo('auto', 22)).toMatchObject({ phase: 'NIGHT', icon: 'moon' });
  });
});

describe('gear and prop lights', () => {
  it('glow is 0 by day and 1 at night; props light up from evening', () => {
    expect(gearGlow(0)).toBe(0); expect(gearGlow(1)).toBe(1); expect(gearGlow(0.18)).toBeGreaterThan(0.3);
    expect(propLightsOn(0)).toBe(false); expect(propLightsOn(0.2)).toBe(true);
  });
  it('nearFade: 0 at the camera, 1 far away (caps the additive overdraw)', () => { expect(nearFade(0.5)).toBe(0); expect(nearFade(20)).toBe(1); expect(nearFade(5)).toBeGreaterThan(0); });
  it('setGearNight changes only emissive intensity of the shared screen / light-bar materials', () => {
    const hand = createHandSensor('gamma'), rover = createRover();
    const mats = []; for (const o of [hand, rover]) o.traverse((m) => { if (m.isMesh && m.material.emissive && m.material.emissive.getHex() !== 0) mats.push(m.material); });
    expect(mats.length).toBeGreaterThan(1);
    setGearNight(0); const day = mats.map((m) => m.emissiveIntensity); setGearNight(1); const night = mats.map((m) => m.emissiveIntensity);
    night.forEach((v, i) => expect(v).toBeGreaterThan(day[i]));
  });
  it('the drone scan glow follows collecting, fades near the camera and hides when off', () => {
    const d = createDrone(), scan = d.userData.scan;
    expect(scan.visible).toBe(false);
    setScan(scan, 1, 8, 30); expect(scan.visible).toBe(true); const c = scan.material.color.g;
    setScan(scan, 1, 8, 2); expect(scan.material.color.g).toBeLessThan(c);
    setScan(scan, 1, 8, 1); expect(scan.visible).toBe(false);
    setScan(scan, 0, 8, 30); expect(scan.visible).toBe(false);
  });
});

describe('headlamp beam look', () => {
  const on = { ...newLamp(), on: true };
  it('has a visible cone only in a cave or under water, never in open air, and no flicker (same input, same output)', () => {
    expect(lampBeam(on, { cave: 0 }).cone).toBe(0);
    expect(lampBeam(on, { cave: 1 }).cone).toBeGreaterThan(0.05); expect(lampBeam(on, { underwater: true }).cone).toBeGreaterThan(0.05);
    expect(lampBeam(on, { cave: 1 })).toEqual(lampBeam(on, { cave: 1 })); expect(lampBeam(newLamp()).cone).toBe(0);
  });
  it('is a soft wide cone plus a narrow long one, slightly warm; reuses the output object (no allocation)', () => {
    const out = {}, b = lampBeam(on, { cave: 1 }, out);
    expect(b).toBe(out); expect(b.angle).toBeGreaterThan(b.reachAngle * 2); expect(b.reachDistance).toBeGreaterThan(b.distance); expect(b.penumbra).toBeGreaterThan(0.5);
    const warm = new THREE.Color(b.color); expect(warm.r).toBeGreaterThan(warm.b);
  });
  it('dims smoothly with the battery', () => {
    const lo = lampBeam({ ...on, battery: LAMP_LOW / 2 }, { cave: 1 }), full = lampBeam(on, { cave: 1 });
    expect(lo.intensity).toBeLessThan(full.intensity); expect(lo.cone).toBeLessThan(full.cone);
  });
  it('the cone mesh opens from the lamp (apex at the origin) along +z', () => {
    const c = createLampCone(); c.geometry.computeBoundingBox(); const b = c.geometry.boundingBox;
    expect(b.min.z).toBeCloseTo(0, 3); expect(b.max.z).toBeCloseTo(CONE.len, 3); expect(c.mesh.visible).toBe(false);
    c.update(0.1, new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)); expect(c.mesh.visible).toBe(true);
    c.update(0, new THREE.Vector3(), new THREE.Vector3(0, 0, 1)); expect(c.mesh.visible).toBe(false);
  });
});
