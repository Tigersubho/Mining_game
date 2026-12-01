import * as THREE from 'three';
import { Batch } from '../world/batch.js';
import { heightAt } from '../world/terrain.js';
import { mulberry32 } from '../noise.js';

/**
 * The dogs and cats of Guwahati: low-poly four-legged animals that wander the sidewalks (a random walk on the town's walk graph), stop to
 * sniff about, and trot or pad on. Pure toy behaviour: they ignore the player and cannot be hurt.
 */
const LOOKS = {
  dog: [{ coat: 0x8a5a2b, belly: 0xe0d2b0 }, { coat: 0xe6d9bd, belly: 0xffffff }, { coat: 0x2f2f33, belly: 0x6a6a70 }],
  cat: [{ coat: 0x8a8f96, belly: 0xe8e8e8 }, { coat: 0xd9893a, belly: 0xf3d9b0 }],
};

function build(kind, look, material) {
  const cat = kind === 'cat', k = cat ? 0.68 : 1;                       // everything in dog sizes, a cat is scaled down
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const part = (parent, fn, x = 0, y = 0, z = 0) => { const b = new Batch(); fn(b); const m = b.build(material); m.position.set(x, y, z); parent.add(m); return m; };
  const c = look.coat, w = look.belly;
  part(body, (b) => {
    b.box(0, 0.4, 0, 0.24, 0.24, 0.6, c); b.box(0, 0.31, 0.02, 0.2, 0.06, 0.5, w);                                 // trunk + pale belly
    b.box(0, 0.56, 0.38, 0.19, 0.19, 0.22, c); b.box(0, 0.5, 0.52, 0.11, 0.09, 0.14, cat ? c : w);                 // head, muzzle
    b.box(0, 0.51, 0.595, 0.04, 0.03, 0.02, 0x111111);                                                               // nose
    for (const s of [-1, 1]) {
      if (cat) b.cone(s * 0.07, 0.7, 0.36, 0.05, 0.12, c, 4); else b.box(s * 0.095, 0.62, 0.34, 0.06, 0.14, 0.09, 0x3a2a1c, 0, 0, s * 0.2);   // ears
      b.box(s * 0.05, 0.6, 0.485, 0.03, 0.03, 0.02, 0x111111);                                                       // eyes
    }
  });
  const tail = new THREE.Group(); tail.position.set(0, 0.46, -0.3); body.add(tail);
  part(tail, (b) => { if (cat) { b.box(0, 0.16, -0.04, 0.05, 0.34, 0.05, c, 0, -0.35); } else b.box(0, 0.06, -0.12, 0.06, 0.06, 0.28, c, 0, 0.5); });
  const legs = [[-1, 0.22], [1, 0.22], [-1, -0.22], [1, -0.22]].map(([s, z]) => { const g = new THREE.Group(); g.position.set(s * 0.085, 0.3, z); body.add(g); part(g, (b) => { b.box(0, -0.14, 0, 0.07, 0.3, 0.07, c); b.box(0, -0.29, 0.02, 0.08, 0.04, 0.11, w); }); return g; });
  root.scale.setScalar(k * (kind === 'dog' ? 1.0 : 1) * 1.15);
  return { root, body, tail, legs };
}

export function createPets({ scene, material, graph, spawns }) {
  const rng = mulberry32(777), api = { pets: [], observer: null, update };
  spawns.forEach((s, i) => {
    const looks = LOOKS[s.kind], m = build(s.kind, looks[i % looks.length], material), n = graph.nodes[s.node];
    scene.add(m.root);
    api.pets.push({ ...s, ...m, x: n.x, z: n.z, h: rng() * 6.28, node: s.node, prev: -1, to: -1, wait: rng() * 3, speed: s.kind === 'dog' ? 1.7 : 1.1, phase: rng() * 6, t: 0 });
  });

  function next(p) {
    const edges = graph.adj[p.node].filter((e) => e.to !== p.prev);
    const pool = edges.length ? edges : graph.adj[p.node];
    p.to = pool.length ? pool[Math.floor(rng() * pool.length)].to : -1;
  }
  function update(dt) {
    const ob = api.observer;
    for (const p of api.pets) {
      p.t += dt;
      if (p.wait > 0) { p.wait -= dt; if (p.wait <= 0) next(p); }
      else if (p.to >= 0) {
        const to = graph.nodes[p.to], dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz), step = p.speed * dt;
        const want = Math.atan2(dx, dz); let dh = want - p.h; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
        p.h += dh * Math.min(1, dt * 6);
        if (d <= step) { p.x = to.x; p.z = to.z; p.prev = p.node; p.node = p.to; p.to = -1; if (rng() < 0.55) p.wait = 1.5 + rng() * 5; else next(p); }
        else { p.x += (dx / d) * step; p.z += (dz / d) * step; }
      } else next(p);
      const moving = p.wait <= 0 && p.to >= 0, far = ob && (p.x - ob.x) ** 2 + (p.z - ob.z) ** 2 > 200 * 200;
      p.root.visible = !far;
      if (far) continue;
      p.phase += dt * (moving ? 9 * (p.speed / 1.5) : 0);
      const sw = moving ? 0.7 : 0;
      p.legs.forEach((g, i) => { g.rotation.x = Math.sin(p.phase + (i === 0 || i === 3 ? 0 : Math.PI)) * sw; });
      p.tail.rotation.y = Math.sin(p.t * (moving ? 6 : 9)) * (p.kind === 'dog' ? 0.5 : 0.2);
      p.body.position.y = moving ? Math.abs(Math.sin(p.phase)) * 0.02 : 0;
      p.root.position.set(p.x, heightAt(p.x, p.z), p.z); p.root.rotation.y = p.h;
    }
  }
  return api;
}
