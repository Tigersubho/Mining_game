import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildWorld } from './world/index.js';
import { Player } from './player/player.js';
import { loadCharacter } from './player/loadCharacter.js';
import { SKINS, SKIN_KEY } from './player/skins.js';
import { createFleet } from './agents/vehicles.js';
import { createNpcs } from './agents/npcs.js';
import { createTalk } from './agents/talkControl.js';
import { createFarmers } from './agents/farmers.js';
import { createCasinoNpcs } from './agents/casinoNpcs.js';
import { Input } from './input.js';
import { SUN_DIR } from './world/water.js';
import { HORIZON, ZENITH, createStars } from './world/sky.js';
import { updateGrade, createGrade, fireflyTarget, waterLook } from './world/skyLook.js';
import { setMap2Look } from './world/map2Look.js';
import { wind } from './world/foliage.js';
import { createTimeOfDay, MODES, MODE_LABEL } from './world/timeOfDay.js';
import { BRIDGES } from './world/layout.js';
import { drawMinimapBg, drawMinimapFg, drawMinimapBg2, drawMinimapFg2 } from './minimap.js';
import { damp } from './math.js';
import { caveFactor, blend, insideCave, underwaterOptics } from './ambience.js';
import { waterLevelAt } from './world/terrain.js';
import { Particles } from './gameplay/particles.js';
import { createSurvey } from './survey/survey.js';
import { createMineralSpread } from './gameplay/mineralSpread.js';
import { lampBeam } from './player/headlamp.js';
import { createLampCone } from './player/lampCone.js';
import { setGearNight, setScan } from './survey/models.js';
import { lightTier, clockInfo, gearGlow, propLightsOn } from './lightingQuality.js';
import { createShms } from './gameplay/shms.js';
import { createAorvis } from './gameplay/aorvis.js';
import { createAts } from './gameplay/ats.js';
import { createAudio } from './audio.js';
import { createSit } from './gameplay/sit.js';
import { createCasino } from './gameplay/casino/core.js';
import { createBar } from './gameplay/casino/bar.js';
import { createDance } from './gameplay/casino/dance.js';
import { createValet } from './gameplay/casino/valet.js';
import { createMayors } from './gameplay/mayors.js';
import { createTownHalls } from './gameplay/townHalls.js';
import { createCompanies } from './gameplay/companies.js';
import { createNhidcl } from './gameplay/nhidcl.js';
import { createPortals } from './gameplay/portals.js';
import { ROUTES, HIGHWAY2, EXPRESSWAY_ROUTE, NETWORK } from './world/layout.js';
import { createRailLife } from './agents/train.js';
import { notify } from '../ui/store.js';
import { CAMPFIRE } from './world/jungle.js';
import { applyNightLook } from './world/windowLight.js';
import { createCasinoCull } from './world/casinoCull.js';
import { lotCarsVisible } from './world/casinoCars.js';
import { setRoadQuality } from './world/roadAtlas.js';
import { setGroundQuality } from './world/groundAtlas.js';

export const QUALITY = {
  low: { pixelRatio: 1, shadow: 0 },
  medium: { pixelRatio: 1.25, shadow: 1024 },
  high: { pixelRatio: 1.5, shadow: 2048 },       // (1.5, not 1.75: still sharper than medium's 1.25, but ~27% fewer pixels to shade on hi-dpi screens)
};
const SHADOW_R = 56;
// ---- adaptive quality governor (see `govern` in the frame loop). Levels, each applied on top of the player's own quality setting (which is the ceiling):
//   0 as chosen | 1 lower pixel ratio (never below 1) | 2 shadow map redrawn only every 3rd frame | 3 shadows off
const GOV = { MAX: 3, HIGH_MS: 22, LOW_MS: 18, DOWN_AFTER: 2, UP_AFTER: 6, MIN_GAP: 3, SPIKE: 0.2 };   // (LOW_MS is 18, not 14: on a 60 Hz screen a frame never takes less than 16.7 ms, so 14 could never be reached and quality would never come back)

/**
 * Boots the 3D world into `canvas`. All UI talks to it through `store` (state out) and the
 * returned handle (commands in). Nothing here touches React.
 */
export async function startEngine({ canvas, store, onProgress = () => {} }) {
  const input = new Input();
  const detachInput = input.attach();

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;                       // the sun's shadow map is redrawn only when it can have changed (see `refreshShadow` in the frame)
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  // image-based lighting so metals (vehicles, ore, steel) reflect something instead of rendering black
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.4;
  scene.fog = new THREE.FogExp2(HORIZON, 0.0024);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 880);
  const hemi = new THREE.HemisphereLight(0xc4d8ea, 0x6b5a3d, 1.0);
  scene.add(hemi, camera);
  // headlamp (L): a wide beam round you and a narrow long one ahead, both worn on the head and aimed where the camera looks
  const lamp = new THREE.SpotLight(0xffe9c4, 0, 46, 0.95, 1.0, 1.25), lampFar = new THREE.SpotLight(0xffe9c4, 0, 95, 0.24, 0.75, 1.1);   // (angle / penumbra / decay are set each frame from lampBeam: BEAM_LOOK in player/headlamp.js)
  scene.add(lamp, lamp.target, lampFar, lampFar.target);
  const lampDir = new THREE.Vector3(), lampAt = new THREE.Vector3(), BEAM = {}, LAMP_OPTS = { cave: 0, underwater: false }, POOL_OPTS = { cave: 0, height: 800, fov: 60 };
  const lampCone = createLampCone(); scene.add(lampCone.mesh);        // the faint visible cone of the headlamp: only in a cave (dust) or under water
  const lampSpots = [lamp, lampFar];
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.8);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -SHADOW_R, right: SHADOW_R, top: SHADOW_R, bottom: -SHADOW_R, near: 1, far: 320 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;
  scene.add(sun, sun.target);
  // time of day: the moon (a second light, no shadows), the stars and the moon disc follow the camera
  const moon = new THREE.DirectionalLight(0x9db4ff, 0); scene.add(moon, moon.target);
  const tod = createTimeOfDay({ azimuth: SUN_DIR });
  const stars = createStars(); scene.add(stars);       // (a shader field of 1800 stars with a twinkle: world/sky.js)
  const moonDisc = new THREE.Mesh(new THREE.SphereGeometry(14, 20, 12), new THREE.MeshBasicMaterial({ color: 0xeef2ff, fog: false, depthWrite: false })); moonDisc.renderOrder = -8; moonDisc.frustumCulled = false; scene.add(moonDisc);
  const grade = createGrade(), WL = waterLook(tod.cur, 0), WARM = new THREE.Color(0xffb878);

  let shadowSize = 0, shadowDirty = true, quality = 'high';
  const gov = { level: 0, ema: 1000 / 60, over: 0, under: 0, lastChange: 0, upHold: GOV.UP_AFTER, upAt: -1e9 };
  /** the pixel ratio for the chosen quality, lowered at governor level 1 (never below 1.0, never above the chosen one) */
  const ratioFor = (level) => {
    const base = Math.min(window.devicePixelRatio || 1, (QUALITY[quality] ?? QUALITY.high).pixelRatio);
    return level >= 1 ? Math.min(base, Math.max(1, base * 0.7)) : base;
  };
  /** put the chosen quality + the governor level into effect (the shadow map itself is only ever recreated by a manual quality change) */
  const applyLevel = () => {
    const p = QUALITY[quality] ?? QUALITY.high;
    const r = ratioFor(gov.level); if (r !== renderer.getPixelRatio()) renderer.setPixelRatio(r);
    const cast = p.shadow > 0 && gov.level < 3;
    if (cast !== sun.castShadow) shadowDirty = true;
    sun.castShadow = cast;
    setGroundQuality(quality);   // (terrain splat: low = vertex colour only, medium = no triplanar cliffs)
    setRoadQuality(quality);   // (low: roads are vertex colour only, no atlas texture)
    world.lamps?.setQuality(quality, gov.level);   // (low: 3 lamp lights and no glow sprites, medium 5, high 8; see lightTier in lightingQuality.js)
    if (p.shadow && p.shadow !== shadowSize) {
      shadowSize = p.shadow; shadowDirty = true;
      sun.shadow.map?.dispose(); sun.shadow.map = null;
      sun.shadow.mapSize.set(shadowSize, shadowSize);
    }
    resize();
  };
  const applyQuality = (q = 'high') => {
    quality = QUALITY[q] ? q : 'high';
    gov.level = 0; gov.over = gov.under = 0; gov.ema = 1000 / 60; gov.lastChange = performance.now() / 1000;   // a manual choice resets the governor
    applyLevel();
  };
  /** does governor level `l` change anything under the chosen quality? (no point stepping to "lower pixel ratio" when it is already 1, or to a shadow level when shadows are off) */
  const levelUseful = (l) => l === 0 || (l === 1 ? ratioFor(1) < ratioFor(0) - 0.01 : (QUALITY[quality] ?? QUALITY.high).shadow > 0);
  const govStep = (dir, nowS) => {
    let l = gov.level + dir;
    while (l >= 1 && l <= GOV.MAX && !levelUseful(l)) l += dir;
    if (l < 0 || l > GOV.MAX) return false;
    if (dir < 0) gov.upAt = nowS; else if (nowS - gov.upAt < 30) gov.upHold = Math.min(gov.upHold * 2, 48);   // stepped down soon after stepping up: wait longer before trying again
    else gov.upHold = GOV.UP_AFTER;
    gov.level = l; gov.over = gov.under = 0; gov.ema = 1000 / 60; gov.lastChange = nowS;
    applyLevel();
    return true;
  };
  /** called once per frame with the real (unclamped) frame time in seconds */
  const govern = (raw, nowS) => {
    const paused = store.get().transition || store.get().phase !== 'playing' || (typeof document !== 'undefined' && document.hidden);
    if (paused || raw > GOV.SPIKE) { gov.over = gov.under = 0; gov.ema = 1000 / 60; if (paused) gov.lastChange = Math.max(gov.lastChange, nowS - GOV.MIN_GAP + 1); return; }   // (loading, fades, pauses and tab switches say nothing about how the game runs)
    gov.ema += (raw * 1000 - gov.ema) * Math.min(1, raw / 0.5);                                // moving average over about half a second
    gov.over = gov.ema > GOV.HIGH_MS ? gov.over + raw : 0;
    gov.under = gov.ema < GOV.LOW_MS && gov.level > 0 ? gov.under + raw : 0;
    if (nowS - gov.lastChange < GOV.MIN_GAP) return;
    if (gov.over >= GOV.DOWN_AFTER) govStep(1, nowS);
    else if (gov.under >= gov.upHold) govStep(-1, nowS);
  };
  let bloom = null, bloomLoading = false;                       // night bloom: loaded on demand, only used on 'high' quality in the dark (see the render call)
  const resize = () => {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    bloom?.setSize(w, h, renderer.getPixelRatio());
  };
  window.addEventListener('resize', resize);

  onProgress(0.1, 'Preparing');
  await new Promise((r) => setTimeout(r, 30)); // let the loading screen paint
  const world = await buildWorld(scene, onProgress);
  onProgress(0.85, 'Starting simulation');
  const bubbles = new Particles(scene, 140, { gravity: -1.3, sphere: true, size: 0.07, color: 0xdff6ff });
  const player = new Player({ scene, camera, world, input, store, bubbles, character: await loadCharacter(world.propMat) });
  const fleet = createFleet({ scene, world, propMat: world.propMat });
  player.fleet = fleet;
  fleet.observer = player.pos;
  const npcs = createNpcs({ scene, world, fleet, propMat: world.propMat, bubbles });
  { try { const k = typeof localStorage === 'undefined' ? null : localStorage.getItem('mining-haven-outfit'); if (k) player.char.setOutfit?.(k); store.set({ outfit: player.char.outfit ?? 'miner', skin: player.char.skin }); } catch { /* none */ } }
  const rail = createRailLife({ scene, material: world.propMat, observer: player.pos, physics: world.physics, lamps: world.lamps });   // the train, its passengers and the jungle villagers
  const casinoNpcs = createCasinoNpcs({ scene, propMat: world.propMat, player });
  const sit = createSit({ player, store, col: world.physics.col, occupants: () => [
    ...npcs.people.filter((p) => p.puppet.root.visible).map((p) => ({ x: p.brain.x, z: p.brain.z, y: p.y })),
    ...casinoNpcs.npcs.filter((n) => n.puppet.root.visible).map((n) => ({ x: n.x, z: n.z, y: n.y })),
    ...Object.values(aorvis.npcs ?? {}).filter((n) => n.shown && n.mode !== 'hidden').map((n) => ({ x: n.x, z: n.z, y: n.y })),
    ...halls.people.filter((n) => n.p.root.visible).map((n) => ({ x: n.x, z: n.z, y: n.y })),
    ...companies.people.filter((n) => n.p.root.visible).map((n) => ({ x: n.x, z: n.z, y: n.y })),
    ...nhidcl.people.filter((n) => n.p.root.visible).map((n) => ({ x: n.x, z: n.z, y: n.y })),
    ...Object.values(ats.people ?? {}).filter((n) => n.shown && n.mode !== 'away').map((n) => ({ x: n.x, z: n.z, y: n.y })),
  ] });
  const talk = createTalk({ store, npcs, player });
  npcs.observer = player.pos;                                           // far-away people are not drawn
  const farmers = createFarmers({ scene, propMat: world.propMat, lamps: world.lamps });
  const survey = createSurvey({ scene, world, store, player });
  const shms = createShms({ scene, store, player, world });
  const aorvis = createAorvis({ scene, store, player, world });
  const audio = createAudio({ store, player, npcs, fleet, rail, world, survey, ats: null, getCave: () => cave });
  const ats = createAts({ scene, store, player, world, aorvis, survey }); aorvis.ats = ats; const mayors = createMayors({ store, shms, ats }); ats.mayors = mayors; shms.wallet = { cash: () => ats.cash(), spend: (n, t) => ats.spend(n, t) }; const halls = createTownHalls({ scene, propMat: world.propMat, player, store, ats, mayors }); audio.setAts(ats); audio.attach(world.particles); const companies = createCompanies({ scene, propMat: world.propMat, player, ats }); const portals = createPortals({ scene, world, player, fleet, store, keep: () => [world.sky, world.clouds, stars, moonDisc, player.char.root, bubbles.mesh, world.particles.mesh].filter(Boolean) });   // ATS Mining: the report archive, CAT, the excavation
  const nhidcl = createNhidcl({ scene, propMat: world.propMat, player, ats, survey });   // NHIDCL: DGM Pandey's LiDAR work orders and reports
  const casino = createCasino({ store, player, ats });   // chips, cashier, [I] at tables / bar / booths / valet
  casino.bar = createBar({ purse: casino.purse, player, npcs: casinoNpcs, publish: (v) => store.set({ casinoBar: v }) });
  casino.dance = createDance({ purse: casino.purse, player, npcs: casinoNpcs, publish: (v) => store.set({ casinoDance: v }) });
  casino.valet = createValet({ purse: casino.purse, player, fleet, store, publish: (v) => store.set({ casinoValet: v }) });
  ats.portals = portals; aorvis.portals = portals; survey.ats = ats;   // (Highlands work: the excavator and its pits belong to Map 2; AORVIS and ATS start its build)
  const spread = createMineralSpread({ geo: survey.geo, survey, store }); // the minerals shift every 15 min of play
  player.survey = survey;
  player.switchMap = (m) => portals.go(m, true);   // (R / RETURN TO HUB while in Map 2 and heading home: switch maps properly)
  setTimeout(() => { fleet.loadJeep(); fleet.loadTaxi(); fleet.loadPtruck(); fleet.loadSiteTruck(); }, 1500);   // after the first frames: the car models (about 20 MB) are no part of the start-up, the low-poly cars show until each is ready   // the safari jeep and the taxi are the 3D models (/models/jeep.glb, /models/taxi.glb); every other vehicle stays low-poly
  // (the other .glb models stay switched off: low-poly stand-ins only (fleet.loadGmc() / loadTaxi() / loadJeep() / loadTruck() bring them back)
  store.set({ oreTotal: world.ore.total });
  applyQuality(store.get().settings.quality);
  // compile the shaders once WITH the lamp pool's lights, so the first dusk does not hitch on a shader recompile (three caches the programs for the with-lights state)
  // (also with the headlamp's two spot lights on: pressing L in a cave by day, or at night, would otherwise compile every material on the spot; and the moon stays "visible" at intensity 0, see the frame)
  try {
    const P = world.lamps;
    if (P) {
      lamp.visible = lampFar.visible = false; P.forceVisible = true; P.update(0, camera.position, 0);
      renderer.compile(scene, camera);                                              // pool on, headlamp off
      lamp.visible = lampFar.visible = true; renderer.compile(scene, camera);       // pool on, headlamp on (night, caves)
      P.forceVisible = false; P.update(0, camera.position, 0);
      renderer.compile(scene, camera);                                              // pool off, headlamp on (a cave by day, deep water)
      lamp.visible = lampFar.visible = false;
    }
  } catch { /* the first lit frame compiles instead */ }
  lamp.visible = lampFar.visible = false;
  // the survey rover and drone: night lights (blinking nav lights, strobe, headlight beam), added to their models; ticked each frame in the frame loop
  const propLights = { rover: fleet.lights?.attachProp(survey.rover.mesh, 'rover') ?? null, drone: fleet.lights?.attachProp(survey.drone.mesh, 'drone') ?? null, lamp: world.lamps?.add({ x: 0, y: 0, z: 0, color: 0xfff0cc, intensity: 0, range: 14, onAt: 9, prio: 0.8, moving: true }) ?? null,   // (the rover's headlight: one record, made now so the pool's sprite buffer is not rebuilt in play)
    TICK: { on: false, dist: 0 } };
  let photo = false;

  const casinoCull = createCasinoCull(scene, new Set([world.clouds, player.char.root]));   // inside the casino, City 2 (and the land) behind its walls is not drawn

  // ---- simulation (shared by the render loop and by tests)
  let time = 0, tagT = 0, interiorT = 0;
  let lapAt = 0; const lap = (k) => { if (!PERF_ON) return; const t = performance.now(); PERF.parts[k] = (PERF.parts[k] ?? 0) + t - lapAt; lapAt = t; };   // (?perf: milliseconds spent in each part of the simulation)
  const simulate = (dt) => {
    lapAt = performance.now();
    time += dt;
    input.poll();
    if (input.take('map')) store.set((s) => ({ mapOpen: !s.mapOpen }));
    survey.input(input);
    if (store.get().shms?.open && input.take('closeUi')) shms.closePanel();
    if (store.get().aorvis?.open && input.take('closeUi')) { aorvis.closeReport(); aorvis.closePanel(); }
    if (store.get().ats?.panel && input.take('closeUi')) ats.closePanel();
    if (store.get().casino?.panel) { if (input.take('closeUi')) casino.close(); for (let k = 1; k <= 6; k++) input.take(`shms${k}`); input.take('shmsStow'); }
    if (input.take('timeOfDay')) { const cur = store.get().settings?.tod ?? 'day', next = MODES[(MODES.indexOf(cur) + 1) % MODES.length], s2 = { ...store.get().settings, tod: next }; store.set({ settings: s2 }); try { localStorage.setItem('mining-haven:settings', JSON.stringify(s2)); } catch { /* private mode */ } notify(store, `TIME OF DAY: ${MODE_LABEL[next]}`, 'info'); }
    if (input.take('photo')) { photo = !photo; store.set({ photo }); }
    if (input.take('clients')) { if (store.get().ats?.panel === 'client') ats.closePanel(); else if (!uiOpen()) ats.openClient(); }
    if (store.get().talk && input.take('closeUi')) talk.close();
    if (talk.active) { for (let k = 1; k <= 4; k++) if (input.take(`shms${k}`)) talk.choose(k - 1); }
    if (input.take('interact')) { if (talk.active) talk.interact(); else if (!casino.interact() && !aorvis.interact() && !ats.interact() && !(talk.nearest() && talk.start())) shms.interact(); }
    if (sit.wants() && input.take('shms1')) sit.toggle();                                  // 1: sit on a free seat / stand up again (takes the key from the SHMS instrument pick)
    for (let k = 1; k <= 6; k++) if (input.take(`shms${k}`)) shms.pick(k);
    if (input.take('shmsStow')) shms.stow();
    sit.update(); casino.update();
    player.update(dt, time); lap('player');
    survey.update(dt); lap('survey');
    shms.update(dt); mayors.update(dt); halls.update(dt); companies.update(dt); nhidcl.update(dt); lap('offices');
    aorvis.update(dt); lap('aorvis');
    ats.away = portals.active !== 1; ats.update(dt); lap('ats');                          // (away in Map 2: Map 1's clocks, bills, tax and jobs keep counting, but nobody walks to you until you are back)
    cave = damp(cave, caveFactor(insideCave(world.caves, player.pos.x, player.pos.z, player.pos.y)), 4, dt);
    world.step(dt); lap('physics');
    if ((interiorT -= dt) <= 0) { interiorT = 0.25; for (const it of world.interiors ?? []) { const on = Math.hypot(player.pos.x - it.x, player.pos.z - it.z) < it.r; if (on !== it.on) { it.on = on; for (const m of it.meshes) m.visible = on; } } }   // building interiors are drawn only near the building
    world.ore.update(dt, time); lap('ore');
    world.particles.update(dt);
    bubbles.update(dt);
    const here = portals.active === 1;                                                    // Map 1's own life (traffic, people, the train, the mineral shift) runs only while the player is in Map 1
    fleet.update(dt, !here); lap('fleet');
    world.forest?.update(player.pos.x, player.pos.z); lap('forest');
    if (here) npcs.update(dt); lap('npcs'); talk.update(); if (here) rail.update(dt); lap('rail'); audio.update(dt); lap('audio');
    portals.update(dt); if (here) casinoNpcs.update(dt); casino.bar.update(dt); casino.dance.update(dt); casino.valet.update(dt);
    if ((tagT -= dt) <= 0) { tagT = 0.25; let q = null, qd = 6; for (const p of npcs.people) { if (!p.job || !p.puppet.root.visible) continue; const d = Math.hypot(p.brain.x - player.pos.x, p.brain.z - player.pos.z); if (d < qd) { qd = d; q = p; } } let c = null; for (const n of casinoNpcs.npcs) { if (!n.puppet.root.visible || Math.abs(n.y - player.pos.y) > 3) continue; const d = Math.hypot(n.x - player.pos.x, n.z - player.pos.z); if (d < qd) { qd = d; c = n; } } const label = c ? `${c.name} - ${c.job}` : q ? `${q.name} - ${q.job}${talk.nearest() === q && !talk.active ? '   [I] TALK' : ''}` : null; if (store.get().npcLabel !== label) store.set({ npcLabel: label }); }
    if (here) farmers.update(dt); spread.update(dt); lap('farmers+spread');   // (the mineral-shift clock is just a number: it counts in Map 2 too)
    for (const u of world.updaters) u(dt, time); lap('world updaters');
    for (const u of portals.map2()?.updaters ?? []) u(dt, time);
  };

  const PERF_ON = typeof location !== 'undefined' && /[?&]perf/.test(location.search), PERF = { parts: {}, n: 0, sim: 0, prep: 0, submit: 0, frame: 0, since: 0, lastNow: performance.now() };
  renderer.info.autoReset = true;
  let minimap = null, last = performance.now(), running = true, cave = 0, mmT = 0, cfT = 0, shadowFrame = 0;
  let clockT = 0, clockKey = '';
  const DARK = new THREE.Color(0x0b0e13), TEAL = new THREE.Color(0x0e6a74), TEAL_T = new THREE.Color(), CAVE_SKY = new THREE.Color(0x8aa0c0);
  // the shadow map is drawn centred on this point with this sun direction; it is kept (not re-centred) until the player is 6 m away from it or the sun has moved ~0.4 degrees
  let shCx = NaN, shCy = 0, shCz = 0; const shDir = new THREE.Vector3();
  const frame = (now) => {
    if (!running) return;
    const raw = (now - last) / 1000, dt = Math.min(0.05, raw);
    last = now;
    const t0 = performance.now();
    if (store.get().phase === 'playing') simulate(dt);
    else time += dt;
    const t1 = performance.now();
    world.clouds.userData.update(dt);
    world.water.material.uniforms.uTime.value = time;
    const f = world.fireflies?.uniforms;
    if (f) { f.uTime.value = time; f.uCenter.value.set(player.pos.x, player.pos.y, player.pos.z); f.uAlpha.value = damp(f.uAlpha.value, fireflyTarget(tod.cur.night, player.jungleW), 2, dt); }
    wind.uTime.value = time;                                      // (the trees sway)
    // underground: pitch dark and dusty - only the headlamp (L) lights it
    const uw = underwaterOptics(waterLevelAt(camera.position.x, camera.position.z) - camera.position.y);
    // (inside a cave it is dim and cold but you can still make out the rock; the headlamp is what really lights the way)
    const mode = store.get().settings?.tod ?? 'day';
    if (photo && store.get().phase !== 'playing') { photo = false; store.set({ photo }); }          // (pausing leaves photo mode)
    { const h0 = tod.hour; tod.update(dt, mode); if (photo && mode === 'auto') tod.hour = h0; }    // PHOTO MODE (F7) holds the AUTO clock: the current look stays
    const E = tod.cur;
    SUN_DIR.copy(tod.sunDir); HORIZON.copy(E.hor); ZENITH.copy(E.zen);
    scene.environmentIntensity = blend(cave, E.env, 0.22 * (1 - E.night * 0.7)); hemi.intensity = blend(cave, E.hemiI, 0.85); sun.intensity = blend(cave, E.sunI, 0); sun.color.copy(E.sun);
    moon.intensity = blend(cave, E.moonI, 0);          // (the moon stays visible at intensity 0: hiding it changes the light count and recompiles every shader at dusk and dawn)
    moon.position.copy(camera.position).addScaledVector(tod.moonDir, 100); moon.target.position.copy(camera.position);
    const GR = updateGrade(E, tod.sunDir, grade);                  // evening / night grade of the ground + trees, the fog density, the sky's sunset band
    renderer.toneMappingExposure = E.exp * GR.expMul;
    hemi.color.copy(cave > 0.5 ? CAVE_SKY : E.sky); if (cave < 0.5) hemi.color.lerp(WARM, GR.hemiWarm); hemi.groundColor.copy(E.gnd);
    stars.position.copy(camera.position); stars.userData.update(Math.max(0, (E.night - 0.35) / 0.65) * (1 - cave), time); moonDisc.visible = false;   // (the moon is drawn, with its halo, by the sky shader)
    world.sky.userData.update(E, tod.moonDir, GR);
    { const wl = waterLook(E, GR.dusk, WL), wu = world.water.material.uniforms; wu.uSky.value.copy(wl.sky); wu.uTint.value.copy(wl.tint); wu.uSunCol.value.copy(E.sun); wu.uMoon.value.copy(tod.moonDir); wu.uGlint.value.set(wl.sunGlint, wl.moonGlint); }
    world.clouds.userData.setLook(E, GR.dusk);
    setMap2Look(E, tod.sunDir, tod.moonDir, GR);                    // (Map 2: the same look for its sea, river, mist and night insects)
    applyNightLook(world, E.night); world.casino?.lights.update(1 / 60, E.night); fleet.setNight?.(E.night); rail.setNight?.(E.night);       // lit windows (some on, some off), lit shop fronts, bulbs
    if (E.night > 0.05) hemi.intensity += 0.1 * E.night * (1 - cave);                        // a gentle fill so the city is never black at night
    POOL_OPTS.cave = cave; POOL_OPTS.height = renderer.domElement.height; POOL_OPTS.fov = camera.fov;
    world.lamps?.update(dt, camera.position, E.night, POOL_OPTS);   // street / sign / porch lamps: glow sprites + the nearest few real lights
    LAMP_OPTS.cave = cave; LAMP_OPTS.underwater = !!uw.f;
    const beam = lampBeam(player.lamp, LAMP_OPTS, BEAM), tier = lightTier(quality, gov.level);
    const body = player.char.root.visible && !player.car && !player.drone;
    camera.getWorldDirection(lampDir);
    if (body) lampAt.set(player.pos.x, player.visY + 1.75, player.pos.z).addScaledVector(lampDir, 0.35); else lampAt.copy(camera.position);
    for (let li = 0; li < 2; li++) {
      const L = lampSpots[li], I = li ? beam.reach : beam.intensity, D = li ? beam.reachDistance : beam.distance;
      L.position.copy(lampAt); L.target.position.copy(lampAt).addScaledVector(lampDir, 12);
      L.angle = li ? beam.reachAngle : beam.angle; L.penumbra = li ? beam.reachPenumbra : beam.penumbra; L.decay = li ? beam.reachDecay : beam.decay;
      L.intensity = damp(L.intensity, I, 14, dt); L.distance = D; L.color.setHex(beam.color); L.visible = L.intensity > 0.004 || I > 0.004;      // (a light that is off costs nothing: it is left out of every material's shader; both programs are pre-compiled at start)
    }
    lampCone.update(tier.cone && lamp.visible ? beam.cone * Math.min(1, lamp.intensity / Math.max(1, beam.intensity)) : 0, lampAt, lampDir, beam.color);   // (the faint cone only in a cave / under water; follows the smoothed intensity, never flickers)
    // survey hardware at night: screens / light bars glow (one uniform each), the rover and drone get their nav / strobe / headlight lights, the drone a scan glow while it collects
    { const night = E.night, sv = survey, on = propLightsOn(night) && tier.propGlow;
      setGearNight(gearGlow(night));
      const ob = player.pos, T = propLights.TICK;
      if (propLights.rover) { const r = sv.rover; T.on = on && r.deployed; T.dist = Math.hypot(r.x - ob.x, r.z - ob.z); propLights.rover.tick(dt, T); }
      if (propLights.drone) { const d = sv.drone; T.on = on && d.deployed; T.dist = Math.hypot(d.x - ob.x, d.z - ob.z); propLights.drone.tick(dt, T); setScan(d.mesh.userData.scan, on && sv.collecting && sv.mode === 'drone' ? 1 : 0, d.agl, camera.position.distanceTo(d.mesh.position)); }
      // the rover's real headlight: ONE moving record in the lamp pool (the pool lights it only when it is among the nearest)
      const P = world.lamps, r = sv.rover;
      if (P) {
        const lp = propLights.lamp;
        if (lp) { const drv = player.car === r && on, f = Math.sin(r.h), g2 = Math.cos(r.h); if (drv) { lp.x = r.x + f * 6; lp.y = r.y + 0.7; lp.z = r.z + g2 * 6; lp.onAt = 0.05; lp.intensity = 34; } else { lp.onAt = 9; lp.intensity = 0; } }
      }
    }
    scene.fog.color.copy(HORIZON).lerp(DARK, cave);
    // under water: green-blue, murky, dim; the sky disappears (the surface is overhead)
    world.sky.visible = world.clouds.visible = !uw.f;
    if (uw.f) {
      scene.fog.color.lerp(TEAL_T.copy(TEAL).multiplyScalar(0.15 + 0.85 * uw.light), 1);
      sun.intensity *= uw.light; hemi.intensity *= uw.light; scene.environmentIntensity *= uw.light;
      hemi.intensity = Math.max(hemi.intensity, cave * 0.55); scene.environmentIntensity = Math.max(scene.environmentIntensity, cave * 0.16); // a flooded cave is still not black
      renderer.setClearColor(scene.fog.color);
    }
    scene.fog.density = uw.f ? uw.fog * blend(cave, 1, 0.55) : damp(scene.fog.density, blend(cave, GR.fog + player.jungleW * 0.0016, 0.016), 3, dt);
    world.sky.position.copy(camera.position);
    // the sun and its shadow map (autoUpdate is off, so it is drawn only when `needsUpdate` is set): every 2nd frame (every 3rd at governor level 2) so moving things keep a live shadow,
    // and at once when the map is re-centred on the player (snapped to whole texels so it does not shimmer; only once he is 6 m from the centre, the map is +-56 m) or the sun has moved
    sun.visible = sun.intensity > 0.01;
    if (sun.castShadow) {
      const texel = (SHADOW_R * 2) / (shadowSize || 2048);
      const sx = Math.round(player.pos.x / texel) * texel, sz = Math.round(player.pos.z / texel) * texel, sy = Math.round(player.pos.y / texel) * texel;
      let redraw = false;
      if (shadowDirty || !(Math.abs(sx - shCx) <= 6 && Math.abs(sz - shCz) <= 6 && Math.abs(sy - shCy) <= 6) || shDir.distanceToSquared(SUN_DIR) > 4e-5) {
        shCx = sx; shCy = sy; shCz = sz; shDir.copy(SUN_DIR); shadowDirty = false; redraw = true;
        sun.target.position.set(sx, sy, sz);
        sun.position.set(sx + SUN_DIR.x * 150, sy + SUN_DIR.y * 150, sz + SUN_DIR.z * 150);
        sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
      }
      if (redraw || ++shadowFrame >= (gov.level >= 2 ? 3 : 2)) { renderer.shadowMap.needsUpdate = true; shadowFrame = 0; }
    }
    // the camp fire's point light: on only within ~60 m (70 m to switch off again); adding / removing a light recompiles shaders, so this is checked twice a second and never flickers
    if ((cfT -= dt) <= 0) { cfT = 0.5; const L = CAMPFIRE.light; if (L) { const d = Math.hypot(player.pos.x - CAMPFIRE.x, player.pos.z - CAMPFIRE.z), on = d < (L.visible ? 70 : 60); if (on !== L.visible) L.visible = on; } }
    const useBloom = tier.bloom && E.night > 0.05 && cave < 0.3 && !uw.f && !store.get().transition;
    if (useBloom && !bloom && !bloomLoading) { bloomLoading = true; import('./bloom.js').then((m) => { bloom = m.createBloom(renderer, scene, camera); resize(); }).catch(() => { /* no bloom: the plain render stays */ }); }
    { const lot = world.casino?.cars?.lot; if (lot) lot.visible = lotCarsVisible(player.pos); }
    casinoCull.before(player.pos, camera.position);
    const t2 = performance.now(); if (useBloom && bloom) bloom.render(dt, E.night); else renderer.render(scene, camera); const t3 = performance.now();
    casinoCull.after();
    govern(raw, now / 1000);
    if ((clockT -= dt) <= 0) { clockT = 0.25; const c = clockInfo(mode, tod.hour), key = `${c.phase}|${c.time}`; if (key !== clockKey) { clockKey = key; store.set({ clock: c }); } }
    // ---- frame-time readout (add ?perf to the address): where the CPU time goes, and what the GPU is asked to draw
    PERF.n++; PERF.sim += t1 - t0; PERF.prep += t2 - t1; PERF.submit += t3 - t2; PERF.frame += now - PERF.lastNow; PERF.lastNow = now;
    if (PERF_ON && now - PERF.since > 500) {
      const i = renderer.info.render, n = PERF.n || 1;
      store.set({ perf: { fps: Math.round((1000 * n) / (PERF.frame || 1)), sim: +(PERF.sim / n).toFixed(1), prep: +(PERF.prep / n).toFixed(1), submit: +(PERF.submit / n).toFixed(1), calls: i.calls, tris: i.triangles, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures, pr: renderer.getPixelRatio(), gov: gov.level, ema: +gov.ema.toFixed(1), parts: Object.entries(PERF.parts).map(([k, v]) => [k, +(v / n).toFixed(2)]).sort((a, b) => b[1] - a[1]).slice(0, 6).concat([['lamps', `${world.lamps?.lights.filter((q) => q.visible && q.intensity > 0.002).length ?? 0}/${tier.pool} lit of ${world.lamps?.count ?? 0}`], ['glow', tier.sprites ? 'sprites' : 'off'], ['bloom', useBloom && bloom ? 'on' : 'off'], ['q', `${quality}/gov${gov.level}`]]) } });
      PERF.parts = {};
      Object.assign(PERF, { n: 0, sim: 0, prep: 0, submit: 0, frame: 0, since: now });
    }
    if (minimap && minimap.map !== portals.active && (portals.active === 1 || portals.map2())) { minimap.map = portals.active; if (portals.active === 1) drawMinimapBg(minimap.bg, world.terrain); else drawMinimapBg2(minimap.bg, portals.map2()); }   // (the site map shows the map you are in)
    if (minimap && !photo && (mmT -= dt) <= 0) { mmT = 0.1; if (portals.active === 1) drawMinimapFg(minimap.fg, player, { fleet, npcs, survey, rail, big: store.get().mapOpen }); else drawMinimapFg2(minimap.fg, player, { fleet, big: store.get().mapOpen }); }                 // (the minimap's 2D canvas is redrawn 10 times a second, not every frame)
  };
  renderer.setAnimationLoop(frame);

  // ---- pointer lock (desktop)
  // the survey menu / map need the mouse: opening one frees the pointer WITHOUT pausing, closing one takes it back
  const uiOpen = () => store.get().findingsOpen || store.get().surveyMenu || store.get().surveyMap || store.get().shms?.open || store.get().aorvis?.open || store.get().ats?.panel || store.get().casino?.panel;
  const onLockChange = () => {
    const locked = document.pointerLockElement === canvas;
    store.set({ locked });
    if (!locked && store.get().phase === 'playing' && !store.get().touch && !uiOpen()) store.set({ phase: 'paused' });
  };
  const onMouseMove = (e) => { if (document.pointerLockElement === canvas) input.addLook(e.movementX, e.movementY); };
  const onMouseDown = (e) => {
    if (document.pointerLockElement === canvas) { if (e.button === 0) input.press('swing'); }
    else if (store.get().phase === 'playing' && !store.get().touch && !uiOpen()) handle.lock();
  };
  const onWheel = (e) => player.zoom(Math.sign(e.deltaY) * 0.8);
  // pausing by ANY route (menu button, touch pause, ...) must hand the mouse back to the UI
  let wasUi = false;
  const offPhase = store.subscribe(() => {
    const st = store.get(), ui = !!uiOpen();
    if ((st.phase === 'paused' || ui) && document.pointerLockElement === canvas) document.exitPointerLock();
    if (wasUi && !ui && st.phase === 'playing' && !st.touch) handle.lock();
    wasUi = ui;
  });
  document.addEventListener('pointerlockchange', onLockChange);
  window.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('wheel', onWheel, { passive: true });

  const handle = {
    roads: { ROUTES, HIGHWAY2, EXPRESSWAY_ROUTE, NETWORK }, portals,
    tod, halls, companies, mayors, sit, audio, THREE, input, player, world, scene, camera, renderer, simulate, fleet, npcs, talk, farmers, survey, spread, shms, aorvis, ats, rail, casino,
    get caveFactor() { return cave; }, // 0 outdoors .. 1 deep underground
    /** pause / resume drawing (the simulation clock is separate). Handy for tests and for background tabs. */
    setRendering(on) { renderer.setAnimationLoop(on ? frame : null); },
    /** one frame by hand (tests and the performance probe): `dt` seconds after the last one */
    frameOnce(dt = 1 / 60) { frame(last + dt * 1000); },
    lock() { try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* unsupported */ } },
    unlock() { document.exitPointerLock?.(); },
    applyQuality,
    /** PHOTO MODE (F7): hides the HUD and holds the AUTO clock */
    togglePhoto() { photo = !photo; store.set({ photo }); },
    attachMinimap(bg, fg) { minimap = { bg, fg, map: 0 }; },                           // (the picture for the map you are in is drawn on the next frame: see the minimap block in the loop)
    detachMinimap() { minimap = null; },
    /** the closet: put on one of the outfits (kept for the next visit) */
    setOutfit(key) { if (player.char.setOutfit?.(key) || player.char.outfit === key) { store.set({ outfit: key }); try { localStorage.setItem('mining-haven-outfit', key); } catch { /* private window */ } return true; } return false; },
    /** the skin tab: change the player's body ('classic' | 'hero'; kept for the next visit). Returns the skin you got. */
    async setSkin(key) { if (!SKINS[key]) return player.char.skin; const got = await player.setSkin(key); store.set({ skin: got }); try { localStorage.setItem(SKIN_KEY, got); } catch { /* private window */ } return got; },
    dispose() {
      running = false;
      renderer.setAnimationLoop(null);
      detachInput();
      offPhase();
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('pointerlockchange', onLockChange);
      bloom?.dispose(); renderer.dispose(); audio.dispose();
    },
  };
  onProgress(1, 'Ready');
  handle.BRIDGES = BRIDGES;
  return handle;
}








