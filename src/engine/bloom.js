import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * Optional night bloom (quality 'high', E.night > 0.05 only; the caller draws with plain renderer.render otherwise, so this costs nothing by day).
 * Scene -> 4x multisampled half-float target -> bright-pass bloom -> OutputPass (tone mapping + sRGB, same as the plain render). Loaded on demand (import()).
 * The threshold is high so only emissives (lit windows, bulbs, neon, the moon) glow, not lit walls.
 */
export function createBloom(renderer, scene, camera) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.5, 0.55, 0.85);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const api = {
    /** call when the canvas or the pixel ratio changes (css pixels) */
    setSize(w, h, pr) { composer.setPixelRatio(pr); composer.setSize(w, h); },
    /** night 0..1: a lower threshold and more glow as it gets darker */
    render(dt, night) { bloom.threshold = 0.95 - 0.15 * Math.min(1, night); bloom.strength = 0.25 + 0.3 * Math.min(1, night); composer.render(dt); },
    dispose() { composer.dispose?.(); target.dispose(); },
  };
  return api;
}
