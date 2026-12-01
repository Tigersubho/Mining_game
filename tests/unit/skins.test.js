import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SKINS, SKIN_IDS, savedSkin, swapChar } from '../../src/engine/player/skins.js';
import { OUTFIT_IDS } from '../../src/engine/player/outfits.js';
import { loadCharacter } from '../../src/engine/player/loadCharacter.js';
import { LowPolyCharacter } from '../../src/engine/player/lowPolyCharacter.js';
import { RiggedCharacter, HERO_OUTFITS } from '../../src/engine/player/riggedCharacter.js';

globalThis.self ??= globalThis;
const mat = () => new THREE.MeshStandardMaterial({ vertexColors: true });
const load = async (f) => { const b = fs.readFileSync(f); return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''); };
const files = { hero_f: await load('public/models/hero.glb'), hero_m: await load('public/models/hero_m.glb') }, gltf = files.hero_f;
const rig = (skin = 'hero_f') => new RiggedCharacter(mat(), files[skin], skin);

describe('skins', () => {
  it('has classic (default) and hero; nothing saved means classic', () => {
    expect(SKIN_IDS).toEqual(['classic', 'hero_f', 'hero_m', 'surveyor']); expect(SKINS.hero_f.name).toBe('FEMALE'); expect(SKINS.hero_m.name).toBe('MALE'); expect(savedSkin()).toBe('classic');
  });
  it('the old saved key hero reads as the female skin; unknown keys as classic', () => {
    const store = { k: 'hero' }; globalThis.localStorage = { getItem: () => store.k }; try { expect(savedSkin()).toBe('hero_f'); store.k = 'hero_m'; expect(savedSkin()).toBe('hero_m'); store.k = 'zzz'; expect(savedSkin()).toBe('classic'); } finally { delete globalThis.localStorage; }
  });
  it('falls back to the classic body when hero.glb cannot be loaded (no server here)', async () => {
    for (const k of ['hero_f', 'hero_m']) { const c = await loadCharacter(mat(), k); expect(c).toBeInstanceOf(LowPolyCharacter); expect(c.skin).toBe('classic'); }
  });
  for (const skin of ['hero_f', 'hero_m']) it(`${skin} is one skinned mesh of about 1.75 m, under the triangle budget, and every outfit is handled by it and by classic`, () => {
    const h = rig(skin), box = new THREE.Box3().setFromObject(h.root);
    expect(h.root.getObjectsByProperty('isSkinnedMesh', true)).toHaveLength(1);
    expect(h.body.geometry.attributes.position.count / 3).toBeLessThan(8000);
    expect(box.max.y - box.min.y).toBeGreaterThan(1.6); expect(box.max.y - box.min.y).toBeLessThan(2.0);
    expect(Object.keys(HERO_OUTFITS).sort()).toEqual([...OUTFIT_IDS].sort());
    const classic = new LowPolyCharacter(mat());
    for (const k of OUTFIT_IDS) { for (const c of [h, classic]) { c.setOutfit(k === 'miner' ? 'suit' : 'miner'); expect(c.setOutfit(k)).toBe(true); expect(c.outfit).toBe(k); } }
    expect(h.setOutfit('nope')).toBe(false);
  });
  for (const skin of ['hero_f', 'hero_m']) it(`${skin} runs every state and swings the pickaxe with an impact`, () => {
    const h = rig(skin); let hit = 0; h.onImpact = () => hit++;
    h.setEquipped(true); expect(h.swing()).toBe(true);
    for (const s of [{ speed: 0, grounded: true }, { speed: 5.4, grounded: true }, { speed: 3, swimming: true }, { speed: 0, swimming: true }, { speed: 0, grounded: false, vy: 3 }, { speed: 0, grounded: true, sitting: true }]) for (let i = 0; i < 45; i++) h.update(1 / 60, s);
    expect(hit).toBe(1); expect(h.swingT).toBe(-1);
    h.model.updateMatrixWorld(true); const q = new THREE.Box3().setFromObject(h.root); expect(Number.isFinite(q.min.y)).toBe(true);
  });
  it('surveyor: the clip arm pose survives the per-frame bone reset (static tracks are written once)', async () => {
    const b = fs.readFileSync('public/models/surveyor.glb'), h = new RiggedCharacter(mat(), await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''), 'surveyor');
    for (let i = 0; i < 5; i++) h.update(1 / 30, { speed: 0, grounded: true, vy: 0, swimming: false });
    expect(h.bones.uaR.quaternion.z).toBeGreaterThan(0.3);   // arm down, not the T-pose identity
  });
  it('swapping the skin keeps outfit, tool, equipped, carried things, gear and place', () => {
    const a = new LowPolyCharacter(mat()), sensor = new THREE.Group(); a.setOutfit('army'); a.setSensorModel(sensor); a.tool = 'sensor'; a.setEquipped(true);
    a.root.position.set(3, 1, 4); a.root.rotation.y = 1.2; const scene = new THREE.Scene(); scene.add(a.root); const cb = () => {}; a.onImpact = cb;
    const h = rig('hero_m'); swapChar(a, h, { scuba: true, lamp: true });
    expect(h.outfit).toBe('army'); expect(h.tool).toBe('sensor'); expect(h.equipped).toBe(true); expect(h.sensor).toBe(sensor); expect(sensor.parent).toBe(h.bones.hand);
    expect(h.root.parent).toBe(scene); expect(a.root.parent).toBeNull(); expect(h.root.position.toArray()).toEqual([3, 1, 4]); expect(h.root.rotation.y).toBeCloseTo(1.2);
    expect(h.scubaBack.visible).toBe(true); expect(h.lampMesh.visible).toBe(true); expect(h.onImpact).toBe(cb);
    swapChar(h, new LowPolyCharacter(mat()));   // and back
  });
});
