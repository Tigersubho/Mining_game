import * as THREE from 'three';
import { createPhysics, addTerrainCollider } from './physics.js';
import { Dynamics } from './dynamics.js';
import { TERRAIN_SIZE } from '../config.js';
import { Batch, Flats } from './batch.js';
import { loadPropModels, beginProps, endProps } from './propInstances.js';
import { getRoadMaterial, CELL, walkCell } from './roadAtlas.js';
import { buildTerrain } from './terrainMesh.js';
import { cellHeld, registerHole } from './terrain.js';
import { EXPRESSWAY } from './highways.js';
import { createWaterMaterial } from './water.js';
import { createSky, createClouds } from './sky.js';
import { buildRouteMesh, buildBridges } from './roads.js';
import { buildRoadDress, TUNNEL_PORTAL } from './roadDress.js';
import { buildExpresswaySide } from './expresswaySide.js';
import { buildHub, SPAWN } from './hub.js';
import { buildCity } from './city.js';
import { buildCity2 } from './city2.js';
import { buildCasino } from './casino.js';
import { buildCasinoTables } from './casinoTables.js';
import { buildCasinoSlots } from './casinoSlots.js';
import { buildCasinoBar } from './casinoBar.js';
import { buildCasinoClub } from './casinoClub.js';
import { buildCasinoLights } from './casinoLights.js';
import { buildCasinoCars } from './casinoCars.js';
import { addCasinoSeats } from './casinoSeats.js';
import { buildCasinoEntrance } from './casinoEntrance.js';
import { buildJungle } from './jungle.js';
import { buildConstruction } from './construction.js';
import { buildFarms } from './farms.js';
import { buildRail, loadVehicles } from './rail.js';
import './railwayBridges.js';
import { buildRailway } from './railwayBuild.js';
import { loadVcModels } from './vcModels.js';
import { SITES_LIST } from './caveSites.js';
import { buildDiveBase } from './diveBase.js';
import { windowTexture, windowNightTexture } from './textures.js';
import { patchWindowMaterial } from './windowLight.js';
import { LampPool } from './lampPool.js';
import { OreField } from '../gameplay/ore.js';
import { Particles } from '../gameplay/particles.js';

const flatMat = (offset) => new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset,
});

/** Builds the whole Mining Haven world into `scene`. */
export async function buildWorld(scene, onProgress = () => {}) {
  const physics = await createPhysics();
  await loadVcModels();
  await loadPropModels();                                // the instanced street furniture (props.glb: lamps, bench, jersey, container, mast); a missing file keeps the procedural props                                  // the low-poly rail / village models (a missing file keeps the procedural boxes)
  const col = physics.col;
  col.dyn = new Dynamics(scene, physics.R, physics.world);

  const propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05, flatShading: true });
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const windowMat = new THREE.MeshStandardMaterial({ map: windowTexture(), vertexColors: true, roughness: 0.55, metalness: 0.1, emissive: 0xffffff, emissiveMap: windowNightTexture(), emissiveIntensity: 0 });
  patchWindowMaterial(windowMat);                       // which windows glow is decided per window in the shader (windowLight.js)
  const shopMat = new THREE.MeshBasicMaterial({ vertexColors: true });   // lit shop fronts: dark glass by day, warm light at night (its colour is driven by applyNightLook)
  const lamps = new LampPool();                         // every street / sign / porch lamp: glow sprite + a small pool of real lights (lampPool.js)

  const ctx = {
    scene, col, propMat, windowMat, lamps,
    b: { hub: new Batch(), bridge: new Batch(), bridgeRoad: new Batch({ road: true }), railBed: new Batch({ road: true }), city: new Batch(), jungle: new Batch(), cons: new Batch(), ridge: new Batch(), grotto: new Batch(), dive: new Batch(), farm: new Batch(), city2: new Batch(), casino: new Batch(), rail: new Batch() },
    glow: new Batch(),
    shop: new Batch(),
    buildings: new Batch({ uv: true }),
    flats: { road: new Flats({ cell: CELL.ASPHALT }), walk: new Flats({ cell: CELL.PAVING, cellOf: walkCell }), mark: new Flats() },
    updaters: [],
    oreSpots: [],
    interiorList: [],
    /** a building's furniture and inside lighting as its OWN mesh: it is drawn only when you are near (see `world.interiors`), and the camera culls it on its own */
    interior(x, z, r) { const it = { B: new Batch(), G: new Batch(), x, z, r }; ctx.interiorList.push(it); return it; },
  };

  beginProps();                                          // from here the prop helpers record placements (propInstances.js) instead of drawing boxes; flushed below as InstancedMeshes
  ctx.glow.lamps = lamps;                                // (props.lamp() registers each street lamp it builds through the glow batch)
  // ground + water + sky
  SITES_LIST.forEach((s) => s.registerHoles()); // before the terrain is meshed
  { const H = EXPRESSWAY.tunnel.hole; registerHole((x, z) => (H.held(x, z) ? H.floorY : null)); }   // the expressway tunnel runs through a real hole in the hill
  const waterMat = createWaterMaterial();
  const terrain = buildTerrain(waterMat, (p) => onProgress(0.2 + p * 0.35, 'Generating terrain'));
  scene.add(terrain.group, terrain.waterGroup);
  addTerrainCollider(physics, terrain.heights, terrain.N, TERRAIN_SIZE, { zones: [...SITES_LIST.map((s) => s.zone()), EXPRESSWAY.tunnel.hole.zone], isHole: cellHeld });
  const water = { material: waterMat };
  const sky = createSky();
  scene.add(sky);
  const clouds = createClouds();
  scene.add(clouds);

  // roads, bridges and the four regions
  scene.add(buildRouteMesh());
  buildBridges(ctx);
  buildRoadDress(ctx);
  buildExpresswaySide(ctx);                             // the service road's buildings: fuel stops, diners, a motel, a truck stop, billboards                                  // lane lines, medians with solid barriers, lamps, gantries and the expressway tunnel
  buildHub(ctx);
  buildCity(ctx);
  buildCity2(ctx);
  buildCasino(ctx);                                      // the casino complex east of Guwahati (casinoLayout.js is its layout)
  const casino = { tables: buildCasinoTables(ctx), slots: buildCasinoSlots(ctx), bar: buildCasinoBar(ctx), club: buildCasinoClub(ctx), lights: buildCasinoLights(ctx) };
  buildCasinoCars(ctx).then((c) => { casino.cars = c; }).catch((e) => console.warn('casino cars unavailable:', e.message));   // (the car .glb files load after start-up)
  ctx.updaters.push((dt) => { casino.tables.update(dt); casino.slots.update(dt); casino.club.update(dt); });
  addCasinoSeats();
  buildCasinoEntrance(ctx);                              // the valet desk and the ticket desk
  buildJungle(ctx);
  buildConstruction(ctx);
  buildFarms(ctx);
  SITES_LIST.forEach((s) => s.build(ctx));
  buildDiveBase(ctx);
  buildRail(ctx);
  buildRailway(ctx);

  // flush batches into per-cell chunk meshes (one Group per batch): the camera and the sun's shadow pass cull far / behind cells
  for (const b of Object.values(ctx.b)) {
    const m = b.buildChunked(b.road ? getRoadMaterial({ offset: 0 }) : propMat);   // (bridgeRoad: decks and parapets in the shared textured road material)
    if (m) scene.add(m);
  }
  { const inst = endProps(propMat); if (inst) scene.add(inst); }   // (one InstancedMesh per prop type per 200 m cell)
  const interiors = [];
  for (const it of ctx.interiorList) {
    const ms = [it.B.build(propMat, { castShadow: false }), it.G.build(glowMat, { castShadow: false, receiveShadow: false })].filter(Boolean);
    ms.forEach((m) => scene.add(m)); interiors.push({ meshes: ms, x: it.x, z: it.z, r: it.r });
  }
  const bld = ctx.buildings.buildChunked(windowMat);
  if (bld) scene.add(bld);
  const glow = ctx.glow.buildChunked(glowMat, { castShadow: false, receiveShadow: false });
  if (glow) scene.add(glow);
  const shop = ctx.shop.buildChunked(shopMat, { castShadow: false, receiveShadow: false });
  if (shop) scene.add(shop);
  ctx.site?.finish(scene);                              // the night look of the sites (floodlight beams, beacons: siteLights.js)
  lamps.attach(scene);
  const walk = ctx.flats.walk.build(getRoadMaterial({ offset: -1 }));        // (the textured road material: one shared instance per polygon offset; markings stay plain vertex colour on top)
  const road = ctx.flats.road.build(getRoadMaterial({ offset: -2 }));
  const mark = ctx.flats.mark.build(flatMat(-4));
  [walk, road, mark].forEach((m) => m && scene.add(m));

  const vehicles = Promise.resolve(); // the .glb tanker wagons are switched off for now (loadVehicles(ctx) brings them back)

  // gameplay
  const particles = new Particles(scene);
  const ore = new OreField(scene, ctx.oreSpots, particles);

  /** advance physics one frame (variable dt, clamped) and sync loose props */
  const step = (dt) => {
    physics.world.timestep = Math.min(1 / 30, Math.max(1 / 240, dt));
    physics.world.step();
    col.dyn.update();
  };

  return {
    physics, col, step, ore, vehicles, propMat, windowMat, shopMat, glowMat, lamps, caves: SITES_LIST.map((s) => s.cave()), particles, water, sky, clouds, terrain,
    fireflies: ctx.fireflies, siteExc: ctx.siteExc, siteExcs: ctx.siteExcs ?? [], interiors,
    updaters: ctx.updaters, forest: ctx.forest, casino,
    spawn: SPAWN, tunnel: TUNNEL_PORTAL,
  };
}







