import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SKINS, SKIN_IDS, savedSkin, swapChar } from '../../src/engine/player/skins.js';
import { OUTFIT_IDS } from '../../src/engine/player/outfits.js';
import { loadCharacter } from '../../src/engine/player/loadCharacter.js';
import { LowPolyCharacter } from '../../src/engine/player/lowPolyCharacter.js';
import { RiggedCharacter } from '../../src/engine/player/riggedCharacter.js';

globalThis.self ??= globalThis;
const mat = () => new THREE.MeshStandardMaterial({ vertexColors: true });
const load = async (f) => { const b = fs.readFileSync(f); return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''); };
const POLY = ['surveyor', 'baggage', 'engineer', 'erector'], files = {};
for (const k of [...POLY, 'site_manager']) files[k] = await load(`public/models/${k}.glb`);
files.baggage.animations = files.surveyor.animations;   // (baggage.glb ships without clips; loadCharacter borrows the surveyor's)
files.sitemanager = files.site_manager;
const rig = (skin = 'surveyor') => new RiggedCharacter(mat(), files[skin], skin);

describe('skins', () => {
  it('has classic (default) and the four Polyfork skins; nothing saved means classic', () => {
    expect(SKIN_IDS).toEqual(['classic', ...POLY]); expect(SKINS.baggage.name).toBe('BAGGAGE HANDLER'); expect(SKINS.erector.badge).toBe('PF'); expect(savedSkin()).toBe('classic');
  });
  it('saved keys: valid ones kept; the removed hero / hero_f / hero_m and unknown ones read as classic', () => {
    const store = { k: 'erector' }; globalThis.localStorage = { getItem: () => store.k };
    try { expect(savedSkin()).toBe('erector'); for (const k of ['hero', 'hero_f', 'hero_m', 'zzz']) { store.k = k; expect(savedSkin()).toBe('classic'); } } finally { delete globalThis.localStorage; }
  });
  it('falls back to the classic body when the .glb cannot be loaded (no server here)', async () => {
    for (const k of POLY) { const c = await loadCharacter(mat(), k); expect(c).toBeInstanceOf(LowPolyCharacter); expect(c.skin).toBe('classic'); }
  });
  for (const skin of [...POLY, 'sitemanager']) it(`${skin} stands about 1.75 m, hides its hand props and runs every state with a pickaxe impact`, () => {
    const h = rig(skin), box = new THREE.Box3().setFromObject(h.root); let hit = 0; h.onImpact = () => hit++;
    expect(box.max.y - box.min.y).toBeGreaterThan(1.6); expect(box.max.y - box.min.y).toBeLessThan(2.0);
    h.model.traverse((o) => { if (/^attach-(right|left)hand-mesh$/.test(o.name)) expect(o.visible).toBe(false); });
    expect(h.setOutfit('suit')).toBe(true); expect(h.setOutfit('nope')).toBe(false);
    h.setEquipped(true); expect(h.swing()).toBe(true);
    for (const s of [{ speed: 0, grounded: true }, { speed: 5.4, grounded: true }, { speed: 3, swimming: true }, { speed: 0, swimming: true }, { speed: 0, grounded: false, vy: 3 }, { speed: 0, grounded: true, sitting: true }]) for (let i = 0; i < 45; i++) h.update(1 / 60, s);
    expect(hit).toBe(1); expect(h.swingT).toBe(-1);
    h.model.updateMatrixWorld(true); expect(Number.isFinite(new THREE.Box3().setFromObject(h.root).min.y)).toBe(true);
  });
  it('the clip arm pose survives the per-frame bone reset (static tracks are written once)', () => {
    const h = rig('surveyor');
    for (let i = 0; i < 5; i++) h.update(1 / 30, { speed: 0, grounded: true, vy: 0, swimming: false });
    expect(h.bones.uaR.quaternion.z).toBeGreaterThan(0.3);   // arm down, not the T-pose identity
  });
  it('swapping the skin keeps outfit, tool, equipped, carried things, gear and place', () => {
    const a = new LowPolyCharacter(mat()), sensor = new THREE.Group(); a.setOutfit('army'); a.setSensorModel(sensor); a.tool = 'sensor'; a.setEquipped(true);
    a.root.position.set(3, 1, 4); a.root.rotation.y = 1.2; const scene = new THREE.Scene(); scene.add(a.root); const cb = () => {}; a.onImpact = cb;
    const h = rig('erector'); swapChar(a, h, { scuba: true, lamp: true });
    expect(h.outfit).toBe('army'); expect(h.tool).toBe('sensor'); expect(h.equipped).toBe(true); expect(h.sensor).toBe(sensor); expect(sensor.parent).toBe(h.bones.hand);
    expect(h.root.parent).toBe(scene); expect(a.root.parent).toBeNull(); expect(h.root.position.toArray()).toEqual([3, 1, 4]); expect(h.root.rotation.y).toBeCloseTo(1.2);
    expect(h.scubaBack.visible).toBe(true); expect(h.lampMesh.visible).toBe(true); expect(h.onImpact).toBe(cb);
    swapChar(h, new LowPolyCharacter(mat()));   // and back
  });
});
