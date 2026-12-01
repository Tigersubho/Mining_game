import { loadPropModels, beginProps, endProps } from './propInstances.js';
import * as THREE from 'three';
import { registerMap2Terrain } from './terrain.js';
import { addTerrainCollider } from './physics.js';
import { Batch } from './batch.js';
import { createLodDriver } from './terrainMesh.js';
import { buildTunnel, dressDivided, Soup } from './roadDress.js';
import { EXP6, tunnelHole } from './highways.js';
import { AIRROAD } from './roadSpecs.js';
import { MAP2, TUNNEL2, ROAD2, SEA, HEIGHT_LAYERS, COLOR_LAYERS, height2, water2, computeGrids } from './map2Terrain.js';
import { addMap2Features } from './map2Features.js';
import { gradeTerrain2, createMap2Fireflies } from './map2Look.js';
import { addMap2Roads, AIR_NARROW } from './map2Roads.js';
export { MAP2, TUNNEL2, HEIGHT_LAYERS, COLOR_LAYERS, height2 };

/**
 * MAP 2 - THE HIGHLANDS. A second, much larger map (8 km x 8 km) that shares the coordinate space with Map 1 but lives far away on the +x side (centre x = 20 000),
 * so one physics world and one scene hold both and nothing global has to be rebuilt: world/terrain.js sends every height / water / region query with x > 10 000 here.
 * It is built the first time the player goes through the tunnel (behind a fade to black), as chunked terrain at 8 m cells.
 *
 * THIS FILE IS THE FRAMEWORK (the terrain pipeline, the physics, the tunnel and the road where you arrive, the spawn points). The hills, jungle, snow mountains,
 * roads, mines, towns, airbase and sea are laid on top of it by the next phase through HEIGHT_LAYERS / COLOR_LAYERS and the `features` list.
 */
export const HOLE2 = tunnelHole(TUNNEL2, EXP6.half);                     // the hole through the hill (mesh and collision), as in Map 1

/** where the player appears when they come through the tunnel from Map 1: at the portal end, in the right-hand lane, facing the mouth */
export const ARRIVE2 = () => ({ x: TUNNEL2.ax + EXP6.laneCentre(1), z: TUNNEL2.az + 10, yaw: Math.PI });   // (yaw: the heading, 0 = +z; facing the mouth = -z)

/** things the next phase builds once the terrain exists: (ctx2) => void */
export const FEATURES = [];
registerMap2Terrain({ height: height2, water: water2, region: () => MAP2.name });   // (the sea fills the low ground of the far south)

const tick = () => new Promise((r) => setTimeout(r, 0));
/**
 * Build Map 2 into the scene and the physics world. Async (it yields to the browser so the loading screen keeps painting).
 * Returns { terrain group, portal (the tunnel), spawn, heights }.
 */
/** the heights and colours of the whole map: in a web worker when there is one (the page stays smooth), on the main thread (in slabs) when there is not */
function gridsOffThread(onProgress) {
  const fallback = () => computeGrids(onProgress, tick);
  if (typeof Worker === 'undefined') return fallback();
  return new Promise((resolve) => {
    let w, dog, over = false;
    const finish = (v) => { if (over) return; over = true; clearTimeout(dog); try { w?.terminate(); } catch { /* gone */ } resolve(v); };
    const giveUp = () => { console.warn('Map 2 worker is silent: computing on the main thread'); finish(fallback()); };
    const arm = () => { clearTimeout(dog); dog = setTimeout(giveUp, 4000); };                      // (a worker that never starts says nothing at all: after 4 s of silence do it here instead)
    try { w = new Worker(new URL('./map2Worker.js', import.meta.url), { type: 'module' }); } catch { finish(fallback()); return; }
    onProgress(0, 'Starting');
    w.onmessage = (e) => { const m = e.data; if (over) return; if (m.type === 'progress') { arm(); onProgress(m.p, m.label); } else if (m.type === 'done') finish({ heights: m.heights, colors: m.colors, N: m.N }); else if (m.type === 'error') giveUp(); };
    w.onerror = () => giveUp();
    arm(); w.postMessage('go');
  });
}
export async function buildMap2({ scene, physics, propMat, game = {} }, onProgress = () => {}) {   // game: { fleet, player, store, world } - the live game objects (aircraft, people and sounds in Map 2 need them)
  const { R, world, col } = physics, N = MAP2.seg + 1, CELL = MAP2.cell, CH = MAP2.chunk, half = MAP2.half;
  const { heights, colors } = await gridsOffThread(onProgress);
  const H = (i, j) => heights[Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i))];
  // ---- chunk meshes
  const root = new THREE.Group(); root.name = 'MAP 2 - THE HIGHLANDS'; root.visible = false; scene.add(root);                   // everything of Map 2 hangs off this: it is shown only while the player is in Map 2
  const mat = gradeTerrain2(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 })), group = new THREE.Group(), nc = MAP2.seg / CH, V = CH + 1, shadowChunks = [];
  for (let cj = 0; cj < nc; cj++) {
    for (let ci = 0; ci < nc; ci++) {
      const pos = new Float32Array(V * V * 3), nor = new Float32Array(V * V * 3), col3 = new Float32Array(V * V * 3), idx = [];
      for (let b = 0; b < V; b++) for (let a = 0; a < V; a++) {
        const i = ci * CH + a, j = cj * CH + b, k = b * V + a, g = j * N + i;
        pos[k * 3] = MAP2.cx - half + i * CELL; pos[k * 3 + 1] = heights[g]; pos[k * 3 + 2] = MAP2.cz - half + j * CELL;
        const dx = (H(i + 1, j) - H(i - 1, j)) / (2 * CELL), dz = (H(i, j + 1) - H(i, j - 1)) / (2 * CELL), l = Math.hypot(dx, 1, dz);
        nor[k * 3] = -dx / l; nor[k * 3 + 1] = 1 / l; nor[k * 3 + 2] = -dz / l; col3[k * 3] = colors[g * 3]; col3[k * 3 + 1] = colors[g * 3 + 1]; col3[k * 3 + 2] = colors[g * 3 + 2];
      }
      for (let b = 0; b < CH; b++) for (let a = 0; a < CH; a++) { const k = b * V + a; if (HOLE2.held(MAP2.cx - half + (ci * CH + a + 0.5) * CELL, MAP2.cz - half + (cj * CH + b + 0.5) * CELL)) continue; idx.push(k, k + V, k + 1, k + 1, k + V, k + V + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col3, 3)); g.setIndex(idx); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; group.add(m);   // (castShadow is then switched by the driver below: only chunks within ~75 m of the camera cast)
      const x0 = MAP2.cx - half + ci * CH * CELL, z0 = MAP2.cz - half + cj * CH * CELL; shadowChunks.push({ mesh: m, x0, x1: x0 + CH * CELL, z0, z1: z0 + CH * CELL });
    }
    if (cj % 2 === 0) { onProgress(0.7 + 0.15 * (cj / nc), 'Building the terrain'); await tick(); }
  }
  createLodDriver(group, shadowChunks);   // (no index LOD for Map 2: 8 m cells are already coarse; this only stops far chunks casting shadows)
  root.add(group);
  // ---- physics: one heightfield for the whole map, centred on it (Rapier takes the heights column-major)
  addTerrainCollider(physics, heights, N, MAP2.size, { zones: [HOLE2.zone], isHole: HOLE2.held, ox: MAP2.cx, oz: MAP2.cz });
  onProgress(0.88, 'Opening the tunnel');
  await tick();
  // ---- the tunnel, the road where you arrive, and whatever the next phase adds
  await loadPropModels(); beginProps();   // (Map 2's median / ring lamps: instanced like Map 1's, flushed into this root below)
  const ctx2 = { scene: root, col, propMat, game, heights, N, b: { bridge: new Batch(), city: new Batch(), jungle: new Batch() }, glow: new Batch(), updaters: [], lamps: game?.world?.lamps ?? null, shop: game?.world?.shopMat ? new Batch() : null };   // (lamps / shop: the shared lamp pool and the lit-window material of Map 1, driven by the time of day)
  const portal = buildTunnel(ctx2, TUNNEL2, { name: 'MINING HAVEN TUNNEL', far: 'MINING HAVEN', farSub: 'PORTAL AHEAD  ·  SLOW DOWN' });
  const soup = new Soup(), top = new Soup();
  const lineZ = (za, zb, n) => Array.from({ length: n + 1 }, (_, k) => [ROAD2.x, za + ((zb - za) * k) / n]);
  const roadA = { spec: EXP6, base: true, tunnel: false, id: 'highlands-road', pts: [...lineZ(ROAD2.z0, ROAD2.z0 - 300, 60), ...lineZ(ROAD2.z0 - 300, (MAP2.cz + AIR_NARROW), 120).slice(1)], yFn: () => MAP2.baseY };   // the 6-lane expressway from the tunnel ...
  const roadB = { spec: AIRROAD, base: true, tunnel: false, id: 'highlands-road-base', pts: lineZ((MAP2.cz + AIR_NARROW), ROAD2.z1, 40), yFn: () => MAP2.baseY };                                                          // ... down to a two-lane access road for the last stretch to the gate
  dressDivided(ctx2, roadA, soup, top); dressDivided(ctx2, roadB, soup, top);
  ctx2.glow.lamps = ctx2.lamps;   // (the tunnel's lamps join the shared pool; the highway's own come from map2Roads.js)
  const glowMat = game?.world?.glowMat ?? new THREE.MeshBasicMaterial({ vertexColors: true });   // (Map 1's glow material: a pale fixture by day, full strength at night: windowLight.js drives it)
  const dress = soup.mesh(-9, { double: true }), barriers = top.mesh(0); if (dress) { root.add(dress); } if (barriers) { barriers.castShadow = true; root.add(barriers); }   // (double-sided: this road runs toward -z, so its asphalt faces the other way and would be culled, showing the grass bed instead)
  root.add(createMap2Fireflies(360, MAP2.cz + SEA.coast + 150));            // (night insects of the jungle: one Points system around the camera)
  await addMap2Features(ctx2, onProgress);
  addMap2Roads(ctx2);                                                          // (village roads, the base ring road and the Map 2 traffic: world/map2Roads.js, agents/trafficMap2.js)
  for (const f of FEATURES) await f(ctx2);
  for (const b of Object.values(ctx2.b)) { const m = b.build(propMat); if (m) root.add(m); }
  const glow = ctx2.glow.build(glowMat, { castShadow: false, receiveShadow: false }); if (glow) root.add(glow);
  if (ctx2.shop) { const sm = ctx2.shop.build(game.world.shopMat, { castShadow: false, receiveShadow: false }); if (sm) root.add(sm); }
  { const inst = endProps(propMat); if (inst) root.add(inst); }
  onProgress(1, 'Ready');
  return { root, group, portal, heights, colors, N, updaters: ctx2.updaters };
}
