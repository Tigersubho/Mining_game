import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RiggedCharacter } from '../player/riggedCharacter.js';

const files = {}; // each parsed .glb, fetched once (null when it cannot be had)
export const loadGlb = (url) => (files[url] ??= new GLTFLoader().loadAsync(url).catch(() => null));

/** A Puppet look-alike (root, head, armR, place, animate, wear) whose body is a rigged GLB; only what ats.js calls on a Puppet. */
export class GlbPuppet {
  constructor(material, gltf, skin) {
    this.body = new RiggedCharacter(material, gltf, skin); this.root = this.body.root;
    this.head = new THREE.Object3D();                                  // ats.js turns this to gaze: the rigged body has no such pivot, so it is a stub
    this.armR = new THREE.Group(); this.armR.position.set(-0.3, 1.4, 0); this.root.add(this.armR);   // a held paper hangs from here, like the Puppet's shoulder pivot
  }
  place(x, y, z, h) { this.root.position.set(x, y, z); this.root.rotation.y = h; }
  wear() {}   // the model's own hat and vest stay
  animate(dt, anim, speed, sitting = false) {
    this.body.update(dt, { speed: anim === 'walk' ? speed : 0, grounded: true, vy: 0, swimming: false, sitting: sitting || anim === 'sit' || anim === 'type' });
  }
}

/** Swap `n.p` (a Puppet) for a GLB body once the file arrives; keeps the Puppet when it fails. Tag and held paper move over. */
export async function swapToGlb(n, scene, material, url, skin) {
  const gltf = await loadGlb(url); if (!gltf) return;
  let g; try { g = new GlbPuppet(material, gltf, skin); } catch (e) { console.warn(`${skin} body unavailable:`, e.message); return; }
  const old = n.p; g.root.visible = old.root.visible; g.root.scale.copy(old.root.scale); g.root.position.copy(old.root.position); g.root.rotation.y = old.root.rotation.y;
  if (n.tag) g.root.add(n.tag);
  for (const c of [...old.armR.children]) g.armR.add(c);
  scene.add(g.root); old.root.removeFromParent(); n.p = g;
}
