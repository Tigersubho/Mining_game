import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LowPolyCharacter } from './lowPolyCharacter.js';
import { RiggedCharacter } from './riggedCharacter.js';
import { SKINS, savedSkin } from './skins.js';

const files = {}; // each parsed 3D skin file, fetched once (null when it cannot be had)
const loadModel = (skin) => (files[skin] ??= new GLTFLoader().loadAsync(SKINS[skin].url).catch(() => null));

/** The player's body for a skin: the blocky puppet ('classic', the default) or a rigged 3D character (the Polyfork skins); the puppet also stands in when its .glb is missing or broken. */
export async function loadCharacter(material, skin = savedSkin()) {
  if (SKINS[skin]?.url) {
    const gltf = await loadModel(skin);
    if (gltf && !gltf.animations.length) gltf.animations = (await loadModel('surveyor'))?.animations ?? [];   // baggage.glb ships without clips; the rig is the same Mixamo one
    try { if (gltf) return new RiggedCharacter(material, gltf, skin); } catch (e) { console.warn(`${skin} skin unavailable, using the classic one:`, e.message); }
  }
  return new LowPolyCharacter(material);
}
