import { Brain } from './brain.js';
import { Puppet } from './puppet.js';
import { isFemale } from './gender.js';
import { buildWalkWorld } from './walkWorld.js';
import { heightAt, waterLevelAt } from '../world/terrain.js';
import { mulberry32 } from '../noise.js';
import { JOBS } from './jobs.js';
import { createPets } from './pets.js';
import { planAvoid } from './collide.js';

/** where a person's feet go: on the ground, or - if the ground is under water - floating at the surface, swimming */
export function npcHeight(mode, ground, level, depth) {
  if (mode === 'dive') return { y: level - depth - 0.9, swim: depth > 0.3 };
  if (ground < level - 0.6) return { y: level - 0.95, swim: true };
  return { y: ground, swim: false };
}

/** The 18 townspeople + the 50 working people of City 2 and the roadside: each a Brain (what it does) + a Puppet (how it looks). Riders disappear into their vehicle. */
const LOD_FAR = 60;     // beyond this a person's limbs are posed every third frame
const STEP_FAR = 110;   // beyond this the brains are stepped 4 times a second instead of every frame
const FAR = 240;   // people further than this from the player are not drawn or animated (their day carries on)
export function createNpcs({ scene, world, fleet, propMat, bubbles }) {
  const W = buildWalkWorld();
  const rng = mulberry32(4242);
  const env = {
    rng, graph: W.graph, stops: W.stops,
    vehicleAt: (stopId, kinds) => fleet.vehicles.find((v) => v.atStop === stopId && kinds.includes(v.kind) && v.passengers.length < v.seats) ?? null,
  };
  const col = world.physics.col;
  const people = [...W.spawns, ...W.crew, ...W.cityCrew].map((s, i) => {
    const brain = new Brain({ id: `${s.type}-${i}`, type: s.type, graph: W.graph, node: s.node, rng: mulberry32(i * 97 + 11), diveSpot: W.diveSpot });
    const puppet = new Puppet(s.type, propMat, i + 1, { female: isFemale(s.name) });
    scene.add(puppet.root);
    return { brain, puppet, y: heightAt(brain.x, brain.z), t: 0, index: i, talking: false, name: s.name ?? null, job: JOBS[s.type]?.title ?? null };
  });

  const pets = createPets({ scene, material: propMat, graph: W.graph, spawns: W.pets });
  fleet.walkers = () => people;                                  // cars stop for people crossing
  const NEAR = 70, KEEP = 1.7;
  /** two people about to bump: the one with the higher number stops, the other steps round, then the first walks on (a wall on one side makes the step go the other way) */
  function courtesy(dt, ob) {
    const near = people.filter((p) => p.puppet.root.visible && p.brain.mode !== 'dive' && (!ob || (p.brain.x - ob.x) ** 2 + (p.brain.z - ob.z) ** 2 < NEAR * NEAR));
    const list = near.map((p) => ({ id: p.index, index: p.index, x: p.brain.x + Math.cos(p.brain.h) * p.brain.off, z: p.brain.z - Math.sin(p.brain.h) * p.brain.off, h: p.brain.h, moving: p.brain.mode === 'walk' && !p.talking, p }));
    const extra = ob ? [{ x: ob.x, z: ob.z, moving: false }] : [];
    const blocked = (a, side) => { const b = a.p.brain; return col.cast(a.x, a.p.y + 0.9, a.z, Math.cos(b.h) * side, 0, -Math.sin(b.h) * side, 1.1) !== null; };
    const plan = planAvoid(list, extra, blocked);
    for (const a of list) {
      const b = a.p.brain, r = plan.get(a.id); b.hold = r.hold;
      let side = r.side;
      if (!side && Math.abs(b.offT) > 0.01 && list.some((o) => o !== a && Math.hypot(o.x - a.x, o.z - a.z) < KEEP)) side = Math.sign(b.offT);   // stay out until they have passed
      b.offT = side * 1.0;
    }
    for (const p of people) { const b = p.brain; b.off += (b.offT - b.off) * Math.min(1, dt * 4); if (!p.puppet.root.visible && !b.offT) b.off = 0; }
  }
  const api = { people, env, graph: W.graph, observer: null, update, pets };
  function update(dt) {
    const ob = api.observer; pets.observer = ob; pets.update(dt);
    courtesy(dt, ob);
    for (const p of people) {
      const b = p.brain, pu = p.puppet;
      const was = b.mode;
      if (p.talking) { if (ob) b.h = Math.atan2(ob.x - b.x, ob.z - b.z); b.timer = Math.max(b.timer, 2); }
      else if (ob && (b.x - ob.x) ** 2 + (b.z - ob.z) ** 2 > STEP_FAR * STEP_FAR) { p.acc = (p.acc ?? 0) + dt; if (p.acc >= 0.25) { b.step(p.acc, env); p.acc = 0; } }   // far away: their day advances in coarser steps
      else { b.step((p.acc ?? 0) + dt, env); p.acc = 0; }   // (someone you are talking to waits for you, facing you)
      pu.root.visible = b.visible && (!ob || (b.x - ob.x) ** 2 + (b.z - ob.z) ** 2 < FAR * FAR);
      if (!pu.root.visible) continue; // inside a vehicle, or too far away to matter
      const level = waterLevelAt(b.x, b.z);
      if (was === 'dive' && b.mode !== 'dive') p.y = Math.max(p.y, level - 0.9); // surfaced
      const g = b.mode === 'dive' ? 0 : col.surfaceY(b.x, b.z, Math.max(p.y, level) + 2.5) ?? heightAt(b.x, b.z);
      const { y, swim: inWater } = npcHeight(b.mode, g, level, b.depth);
      p.y += (y - p.y) * Math.min(1, dt * 12);
      const sit = b.mode === 'idle' && (b.tag === 'bench' || b.tag === 'bench_bank');
      const fish = b.mode === 'idle' && b.tag === 'fish_spot';
      const swim = inWater;
      // level of detail: beyond 60 m a person is a speck - their limbs are re-posed every third frame (with the time that passed), not every frame
      const far = ob && (b.x - ob.x) ** 2 + (b.z - ob.z) ** 2 > LOD_FAR * LOD_FAR; p.lodT = (p.lodT ?? 0) + dt;
      if (!far || ((p.lodN = ((p.lodN ?? p.index) + 1) % 3) === 0)) { pu.animate(p.lodT, swim ? 'swim' : b.mode === 'walk' && !b.hold ? 'walk' : sit ? 'sit' : fish ? 'fish' : 'idle', b.speed); p.lodT = 0; }
      pu.place(b.x + Math.cos(b.h) * b.off, p.y + (sit ? -0.25 : 0), b.z - Math.sin(b.h) * b.off, b.h);
      if (swim && bubbles && (p.t -= dt) <= 0) { p.t = 1.2; bubbles.burst(b.x, p.y + 1.2, b.z, 0xffffff, 3, 0.3, 0.8); }
      void was;
    }
  }
  return api;
}
