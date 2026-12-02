import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { planCasinoCars, prepareCar, CARS, FORECOURT_SLOT } from '../../src/engine/world/casinoCars.js';
import { PARKING, CANOPY } from '../../src/engine/world/casinoLayout.js';

const { plan, freeLotSlots } = planCasinoCars(7);
const kinds = plan.map((p) => CARS[p.model].kind);

describe('planCasinoCars', () => {
  it('fills every forecourt slot', () => {
    for (const s of PARKING.forecourtSlots) expect(plan.some((p) => p.slotId === s.id)).toBe(true);
  });
  it('no model is too big for its slot', () => {
    for (const p of plan) {
      const c = CARS[p.model];
      if (p.slotId === 'dropoff') expect(c.lengthM).toBeLessThanOrEqual(CANOPY.w);
      else if (p.slotId.startsWith('fc-')) expect(c.lengthM <= FORECOURT_SLOT.d && c.widthM <= FORECOURT_SLOT.w).toBe(true);
      else expect(c.lengthM <= PARKING.bay.d && c.widthM <= PARKING.bay.w).toBe(true);
    }
  });
  it('keeps the 8 slots nearest the portal free', () => {
    expect(freeLotSlots.length).toBeGreaterThanOrEqual(8);
    for (const id of freeLotSlots) expect(plan.some((p) => p.slotId === id)).toBe(false);
    const d = (s) => Math.hypot(s.x - PARKING.portal.x, s.z - PARKING.portal.z);
    const free = PARKING.lotSlots.filter((s) => freeLotSlots.includes(s.id)), rest = PARKING.lotSlots.filter((s) => !freeLotSlots.includes(s.id));
    expect(Math.max(...free.map(d))).toBeLessThanOrEqual(Math.min(...rest.map(d)));
  });
  it('fills about 55-65% of the lot and is deterministic', () => {
    const lot = plan.filter((p) => p.slotId.startsWith('lot-')).length / PARKING.lotSlots.length;
    expect(lot).toBeGreaterThan(0.5); expect(lot).toBeLessThan(0.7);
    expect(planCasinoCars(7)).toEqual({ plan, freeLotSlots });
  });
  it('mix has 2+ lambos, 2+ ferraris and the limo', () => {
    expect(kinds.filter((k) => k === 'lambo').length).toBeGreaterThanOrEqual(2);
    expect(kinds.filter((k) => k === 'ferrari').length).toBeGreaterThanOrEqual(2);
    expect(kinds).toContain('limo');
  });
});

describe('prepareCar', () => {
  it.each(Object.values(CARS))('$id keeps its baked paint, is not metallic and is full size', async (c) => {
    const b = readFileSync(`public/models/luxury/${c.file}`);
    const gltf = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
    const car = prepareCar(gltf.scene);
    expect(car.children.length).toBeGreaterThan(0);
    for (const m of car.children) {
      expect(m.material.vertexColors).toBe(true);        // (so the colour attribute must have survived mergeByMaterial)
      expect(m.material.metalness).toBeLessThan(0.5);
      expect(m.geometry.attributes.color.array.some((v) => v > 0.1)).toBe(true);
    }
    expect(new Box3().setFromObject(car).getSize(new Vector3()).z).toBeCloseTo(c.lengthM, 1);
  });
});
