# RECAP - where we stopped (read this first, then continue)

Restart prompt for the user to give: **"Follow recap.md and continue."**
Working style requested by the user: use `/ponytail` (smallest complete change, end each reply with what was skipped / unchecked), split big work between agents with DISJOINT file ownership, never `git stash/checkout/reset` (the working tree has ~190 uncommitted changes), never run two `next build`s at once (they clash on `out/`), tell agents not to build, and do builds + browser checks yourself afterwards. Nothing has been committed. Today's date when written: 2026-11-24.

## 0. First 10 minutes on restart
1. `cd` to the project, run `npx vitest run`. Expected: everything passes except `tests/unit/format.test.js` (old, unrelated: settings defaults gained `audio` and `tod`; fix by updating the test's expected object or the defaults).
2. Check whether the **MAP DESIGNER agent** finished (see section 2). It was still running when this was written and may have left files half-edited: `src/engine/world/map2Terrain.js`, `map2Features.js`, `map2Villages.js`, `map2Water.js`, `map2Worker.js`, `src/ui/map2Image.js`, `tests/unit/map2Content.test.js`, `tests/unit/map2Design.test.js`. If `map2Villages.js` / `map2Water.js` do not exist, or `npx vitest run` shows failures in map2/maps tests, finish or redo that part (spec in section 2).
3. **Verify `map2Features.js` still calls `addAirbase(ctx)`** (imported from `./map2Airbase.js`) inside `addMap2Features`; the designer owns that file and could have overwritten the call. Also check it still calls its own villages/water modules.
4. `npx next build` (alone), then browser-check (section 4).

## 1. What is DONE this session (all unit-tested; most NOT yet seen on screen)
**Tunnel / Map switching** (`src/engine/gameplay/portals.js`, `world/map2.js`, `world/roadDress.js`)
- The glowing board at the tunnel end was removed. Screen darkens with depth (`DARK_FROM`/`DARK_TO`), Map 2 starts building when you enter the tunnel, black at the end, loading counter "LOADING THE HIGHLANDS - n%" if not ready, you land next to the Map 2 tunnel mouth (`ARRIVE2`). Same tunnel goes back.
- Bugs fixed on the way: `keep` array vs function in portals; Map 2 root never shown; island-edge clamp per map (`terrain.js` `outOfWorld`, `player.js`, `vehicles.js`); camera ground clamp ignores Map 2's tunnel hill (`world.tunnel2`).
- **Loader stuck at 0%** (user report, they run `npm run dev` in Brave/Edge): `gridsOffThread` in `map2.js` now has a 4 s silence watchdog and falls back to computing on the main thread (grid compute is only ~0.6 s). Tested with a worker that never answers. **Still ask the user to confirm on their machine.** If it still sticks, the fallback to the user's idea: after the screen goes dark show a popup "Visit Map 2?" and on YES load them straight to the Map 2 airbase (user said last option only).
- Vehicles (helicopter etc.) invisible in Map 2: fixed in `portals.js` `applyVisibility` (anything with `position.x > 10000` belongs to Map 2). `portals.setHome(obj, map)` / `portals.preload()` exist.
- Highway road surface was missing in Map 2 (asphalt culled, wrong winding for a -z road): `map2.js` sets the dress mesh material `DoubleSide`. Not yet re-verified visually.
- Map 1 clocks keep running while in Map 2 (`ats.away` in `index.js`); NPC walkers (police visit, invoice and report deliveries) pause until you return; mineral-shift clock keeps counting.

**Map 2 (The Highlands), now 5 km x 5 km** (`world/map2Terrain.js` has all constants: `MAP2` size 5000, cell 5, chunk 50, centre x=20000; `TUNNEL2` (0,1900 local); `ROAD2` highway x=0 z 1900->850; `AIR` pad |x|<800 z 400..1000, runway z=640; `AIR_GATE` (0,1030); `SEA` coast z=-1500, oil rig (-250,-2000); `VILLAGES2` HAFLONG (-1300,300), JATINGA (800,-450); `RIVER2` KOPILI polyline + canyon + waterfall (1450,600) drop 22; `WATER_LEVELS` + `water2()` hooks for rivers). Local coords are relative to (20000, 0).
- Oil rig + 8 m pier + 46-step staircase to the rig deck (`map2Features.js`), walkable (tested on foot).
- Jungle trees per 1 km tile, sea plane, no city.

**AORVIS / ATS in Map 2**: RJD's area map has MAP 1 / MAP 2 tabs (`aorvis/model.js` `MAPS`, `mapOf`, `normRect(a,b,map)`; `aorvis.js` `A.setMap`; `components/Aorvis.jsx`; `ui/map2Image.js`). Geology has Map 2 deposits (`survey/geology.js` `generateMap2`). ATS excavator for Map 2 orders: staged at the airbase apron (`STAGE2` in `ats.js`), routed with `findRoute(..., {cx})`, machine belongs to Map 2 while working (`portals.setHome`). Tests: `tests/unit/map2Survey.test.js`.

**Minimap**: pressing M in Map 2 now enlarges a real Map 2 map (`minimap.js` `drawMinimapBg2`/`drawMinimapFg2`, wired in `index.js`; shown and verified with a screenshot).

**Performance work** (3 agents, verified: 545 tests, build, 4 spots in Map 1, tunnel trip): shadow map every 2nd frame + adaptive quality governor + campfire light only near + allocation fixes (`index.js`, `jungle.js`); `Batch.buildChunked` (150 m cells) for all big world batches (`world/batch.js`, `world/index.js`, test `batchChunks.test.js`); Map 1 terrain 3-level LOD + near-only terrain shadows (`world/terrainMesh.js`, test `terrainLod.test.js`). Not done on purpose: light pool (only ~7 lights), street-facing walls only, model compression. Optional: add a line in `components/Game.jsx` to show the governor level (`gov`, `ema`) in the `?perf` readout.

**Four-agent Map 2 build** (this is the big current work):
| Agent | Status | Files | Result |
|---|---|---|---|
| AIRCRAFT | DONE | `agents/drive.js`, `agents/vehicles.js` (`flyPlane`, `spawnStatic`), `agents/vehicleModels.js`, `player/player.js`, `components/Survey.jsx` | `plane2` (top 200 km/h), `plane6` (250), `cargoheli` (70) vs helicopter 100 km/h. Controls: W/S power, A/D turn, Space nose up, C nose down, K board/exit (exit only on ground, <1.5 m/s). API `fleet.spawnStatic(kind, x, z, headingRad, y)` (0 = nose +z, PI/2 = nose +x). 43 tests in `aircraft.test.js`. |
| AIRBASE | DONE | `world/map2Airbase.js`, `map2Flights.js`, `map2Planes.js`, `gameplay/atc.js` | Runway 09/27 with lights/PAPI, taxiway, apron stands, terminal, tower at (262,900) local, 3 hangars, fuel farm, fire station, gate with barriers at (0,1030). Parked flyables at stands: plane2 (-205,822), plane6 (-150,822), cargoheli (-80,822) (heading PI); scripted private jet (stand 4) and airliner (stand 5) fly a 600 s loop (data table in `map2Flights.js`, TODO second base). 5 NPCs. ATC voice (speechSynthesis + squelch) every 20-45 s, only within 600 m of the base in Map 2. 21 tests in `atc.test.js`. |
| TRAFFIC | DONE (wired) | `agents/fleet.js`, `agents/trafficMap2.js`, `world/map2Roads.js` | Map 1 vehicles 27 -> 17 road cars (-37%). Map 2: 11 vehicles (highway: truck, bus, pickup, sedan; gate/base ring: taxi, fuel tanker, airport van, patrol jeep; villages: tuktuk, farm jeep, bike), recycled near the player when far and out of view. Village roads + base ring road meshes. `addMap2Roads(ctx2)` is now called in `map2.js` after `addMap2Features`. 38 tests in `trafficMap2.test.js`. |
| MAP DESIGNER | WAS STILL RUNNING | see top of this file | Spec: valleys, 2 canyons (river canyon + a dry one), river KOPILI (carved bed, `WATER_LEVELS` function so you can swim, animated ribbon mesh), waterfall (22 m step, foam, mist), beautiful colours/props, two villages (HAFLONG hill/stilt houses, JATINGA river village with jetty/boats), 4-5 NPCs each using `agents/puppet.js`, trees avoiding river/canyon/villages/roads, grid compute < ~3 s. Must keep flat: highway corridor, airbase pad + 170 m blend, tunnel hill, beach/pier/rig. |

## 2. Map designer: how to finish if incomplete
Own files: `map2Terrain.js` (only HEIGHT_LAYERS, COLOR_LAYERS, WATER_LEVELS, base relief), `map2Features.js`, new `map2Water.js`, `map2Villages.js`, `map2Worker.js`, `ui/map2Image.js`, tests `map2Content.test.js`, `map2Design.test.js`. Do NOT change the constants listed in section 1 (other modules depend on them). Hook the new modules from `addMap2Features` (`ctx.scene` Map 2 root, `ctx.updaters` per-frame callbacks guarded by `ctx.scene.visible`, `ctx.col`, `ctx.glow`, `ctx.propMat`, `ctx.game` = {fleet, player, store, world}). Existing tests that must keep passing: `maps.test.js`, `map2Content.test.js`, `map2Survey.test.js`. Known ugliness to fix: a boxy sandy patch on the south coast (colour layer + plain layer) and a harsh square white mountain rim seen on the minimap.

## 3. Known risks / unverified (all agent work has only been unit-tested; no one has SEEN it)
- Airbase hangars/terminal/car park were laid out without seeing the highway end at z=850 (may overlap road dressing). Traffic base ring (z 930..970, x +-340) may clash with airbase buildings, fences, people. Moving vehicles are not aware of the apron people (`fleet.map2Walkers()` hook exists but unused).
- Parked planes have no collider (player walks through); runway overlay is 0.12 m above the pad so wheels sit 12 cm in.
- Aircraft models only checked by bounding boxes/triangle counts. Camera feel and HUD (BOOST bar shows throttle for planes) unchecked.
- Scripted jet cannot reach 4x heli speed (map too small), it does ~3.5-3.9x. Airliner ~3.1-3.2x.
- Terrain LOD: beyond ~520 m terrain can sit slightly off roads/props; skirts may not hide steep chunk edges.
- Speech voices vary by browser; ATC cancelled when tab hidden.
- City 2 static parked cars: traffic agent suggests changing the expression `% 3 !== 0` to `% 5 < 2` in the parking helper in `world/city2.js` (one expression, not applied).
- Not tested end to end: return trip Map 2 -> Map 1; RJD Map 1/Map 2 tab UI on screen (the browser check failed on a harness "detached frame" error); Map 2 survey + excavation played through; a 3-minute NPC visit while in Map 2 (only the clock was observed).
- ATS scars/pits in Map 2 are placed at scene level and belong to Map 2.

## 4. How to verify in the browser (what I used)
- `npx next build` (alone, ~10 s), then puppeteer scripts using `tests/uat/lib.mjs` (`startServer(port)`, `launch()`, `openGame`, `waitReady`, `installHelpers`). Page hooks: `window.__game.go(x, z, dirX, dirZ, y)`, `.simulate(dt)`, `.run(seconds, keys)`, `.store`, `.portals`, `.aorvis`, `.renderer.info`. Scripts may need `page.on('pageerror')`. The headless browser is SLOW (software GL): step the simulation manually with `simulate(0.1)` loops instead of waiting real time; an intermittent "detached frame" error on the first `evaluate` is a harness flake, just rerun. The old scratch scripts lived in the session scratchpad and may be gone: rewrite them.
- Map 1 tunnel: at world (x=-820, z=542), direction +z, length 150; `go(-820 + 0, 542 + a, 0, 1, 4)`: depth a=8 no fade, a=139 black/swap. Map 2 spots (world): tunnel mouth (20000, 1900), arrival (20007, 1910), highway (20003, 1500), airbase apron (20000, 700..960), gate (20000, 1030), coast (20000, -1500), oil rig (19750, -2000).
- Things to look at on screen, in order: tunnel arrival camera (was green wall; fixed), the highway asphalt visible in Map 2, airbase look + parked planes + moving scripted planes, press K near a parked plane and fly it, ATC voice near the base, traffic on highway/gate/villages (no sedan in the jungle), river/waterfall/canyons/villages + their NPCs, M map, RJD map tabs, Map 1 still fine and lighter.
- Also ask the user to try `npm run dev` in Brave/Edge: walk through the tunnel, confirm the loader moves and lands in Map 2.

## 5. Other facts worth remembering
- `obscura-plugin` (headless browser skills `/obscura-fetch`, `/obscura-scrape`, ...) is installed in Claude Code (user scope); its binaries are in `%LOCALAPPDATA%\Programs\obscura`. It cannot run this WebGL game. The `claude` CLI is not on PATH: use `%USERPROFILE%\.vscode\extensions\anthropic.claude-code-*\resources\native-binary\claude.exe`.
- Docs already updated this session: `project_context.md` (Map 2 section, AORVIS/ATS in the Highlands, loader watchdog) and `README.md` (Highlands row). Still to add after the current work lands: the 5 km size, villages/river/waterfall, airbase + aircraft + ATC, Map 2 traffic and Map 1 reduction, the performance changes, the Map 2 minimap, and the M key; update `project_context.md` Testing notes (vitest works now).
- Local agent ids from this session are gone after a restart; just redo any unfinished part per section 2.
- The user's goals for later: a petroleum survey at the oil rig (keep the rig reachable and inside the map), a second airbase later (flight table is data-driven).

---
# UPDATE 2026-11-27 (end of day) - restart prompt: "Follow recap.md and continue"
Nothing has been committed. Nothing from the lighting work has ever run in a browser.
## Done in code (all unit-tested, 796/798 pass; the 2 failures are old map2Design: waterfall steepness + grid under 3 s)
- Three looks DAY / EVENING / NIGHT (+AUTO), F6 cycles, F7 photo mode, HUD clock (`world/timeOfDay.js`, `engine/lightingQuality.js`).
- Lighting phases: cities (`lampPool.js`, `windowLight.js`, `cityLights.js`, bloom `engine/bloom.js`), Map 1 sky/terrain/trees/fog/water (`skyLook.js`, `sky.js`), train + villages + farms (`railLights.js`), rest of Map 1 (`siteLights.js`, construction, tunnel, caves), Map 2 airbase + roads (`map2NightLights.js`), cars + flyable planes (`agents/vehicleLights.js`), Map 2 terrain/river/sea shader (`map2Look.js`), oil rig + beach (`map2Rig.js` createSiteLights), interiors (`interiorLights.js`), rover/drone/headlamp gear.
- Gravimeter (`sensors.js` grav, rover/plane only), findings + projects (P panel), plane sensor mounts, 4 excavators, Map 2 terrain/rig rework, parked-plane colliders.
- `tests/uat/lib.mjs` `launch()` now uses the real GPU (d3d11, ~11x faster); `SOFTWARE_GL=1` forces SwiftShader.
- Hud.jsx had a stray Latin-1 byte (broke `next build`): fixed; no other bad bytes in src/tests/public.
## First thing next session
1. `npx next build` (alone). It has NOT succeeded since the lighting work: it only failed on the Hud.jsx byte so far, other errors may follow.
2. Load the game in day / evening / night and list console + shader compile errors BEFORE any screenshots. Then screenshots (city, terrain, train, site, tunnel, caves, offices, cars, Map 2, sea, rig) and feature checks (gravimeter refuses hand/drone, P panel, F7, 10 s plane respawn).
3. Profile the CPU (game is CPU-bound: Task Manager shows idle GPU, WebGL is hardware accelerated). Count draw calls (`renderer.info.render.calls`), fix the worst.
## Known open performance items (from the S2 audit)
lampPool.js:132 visible-light count changes -> shader recompiles when the governor halves it (keep count constant, set intensity 0); lampPool.js:74 fixed 96 px sprite clamp (`glowNearPx` unused); siteLights.js:73 / railLights.js:47 beam cones need a near-camera fade; bloom.js first-frame HDR compile hitch (add warm()); vehicleLights.js:250 setNight loops all vehicles daily; jungle.js:144 campfire light visibility toggles recompile.
## Other unverified
Beach has no road link; foam around pier/rig legs missing; rig flare light 1400 may wash out the deck; farm/lamp/glow brightness values are guesses; minimap lacks the beach settlement; vehicle `outOfWorld` still 2460.

---
# UPDATE 2026-11-28 (end of day 2) - restart prompt: "Follow recap.md and continue"
Nothing is committed (~200+ uncommitted changes: never git stash/checkout/reset). Working style: smallest complete change (/ponytail ultra), agents with DISJOINT file ownership, agents never run `next build` (the main session builds once, then boots the game and takes screenshots), no `rm` (use `mv` into `models_original/`, which is git-ignored).
## State
- The game BUILDS and BOOTS with 0 console/shader errors in day / evening / night (boot check script pattern: tests/uat/lib.mjs `launch()` now uses the real GPU (d3d11, about 11x faster than SwiftShader; `SOFTWARE_GL=1` forces software), then startServer/openGame/waitReady/enter, `window.__game.player.teleport(x, z, yaw, fromY)`, `.simulate(dt)`, `.tod.snap(mode)`, `.portals.go(2, true)` for Map 2).
- DEPLOYED to production on Netlify (site mining-haven-game-subhodeep-2026, https://mining-haven-game-subhodeep-2026.netlify.app) at the end of this session: `npx netlify-cli deploy --dir=out --prod` (first attempt failed on DNS, second worked). The deploy was made BEFORE the bridge fix below finished. out/ is ~49 MB.
- Unit tests: ~800 pass; 2 old failures in tests/unit/map2Design.test.js (waterfall steepness 4.97 vs 5, grid compute under 3 s); mayorFlow is flaky under load.
## Done this session (all in code; screenshots taken for most)
- Lighting: DAY / EVENING / NIGHT looks (F6, F7 photo mode, HUD clock); lamp pool + glow sprites, window shader, sky dome, sea shader, bloom (high quality), lights on vehicles, train, rig, airbase, roads, interiors, caves, construction site, villages, farms. See earlier sections of this file for the files.
- Gravimeter (rover / plane only), findings + projects (P panel, send to ATS), plane sensor mounts, 4 excavators, Map 2 terrain/river/sea/beach/rig rework, parked-plane colliders, respawn fix for Map 2, cave camera fix, UI overlaps fixed, submarine REMOVED (files moved to models_original/removed_submarine and submarine.glb; scuba kept).
- Waterfall/river: the ribbon meshes were wound facing down (culled from above): fixed with DoubleSide in map2Water.js; water is visible now.
- Assets (CREDITS.md lists every source/licence): textured roads + bridges + pavement (public/textures/roads_atlas.jpg, roadAtlas.js), terrain ground splat (ground_atlas.jpg, groundAtlas.js, grass/dirt/rock/sand), new jeep (CC0 UAZ, 282 KB), construction fleet vehicle renamed `sitetruck` (yellow dump truck CC-BY, public/models/sitetruck.glb; the digging JCB excavators and public/models/jcb.glb (shrunk 6.2 MB) are separate and untouched), train engine/coach (Quaternius CC0), village hut/well, rail ballast/sleepers/poles/canopy, props.glb (lamps, bench, barrier, container, floodlight mast: instanced, propInstances.js).
- Models shrunk with gltf-transform (originals in models_original/): gmc 18 MB, truck1 9 MB, jcb 6.2 MB, submarine moved, willow 1 MB (unused). The taxi and jeep originals are back/replaced (shrinking broke wheels). Known: shrunk gmc renders as a plain black truck (unconfirmed if that is its real look).
- Plans written (text only): suggestions.md (asset replacement phases: roads DONE, terrain DONE, street lights/props DONE (own primitives, only lamp/bench/jersey/container/floodlight mast), vehicles/train/villages partly DONE, remaining: extra vehicles, building facades, trees/rocks, bins/hydrants/bollards/bus shelters/signs/fences) and future_suggst.md (customer-feedback roadmap WP1..WP16: onboarding, UI declutter, survey planner, realism, finance, compliance...).
## In progress when this was written
- BRIDGE FIX agent (running): bridges such as the railway-station overbridge are too narrow with sudden steep ramps; it widens decks and lengthens ramps to <= 8% (footbridge ramps <= 15%), adds tests/unit/bridgeGrades.test.js. When it finishes: run the bridge tests, `npx next build`, boot check, look at the station overbridge and City 1 expressway, then redeploy (`npx netlify-cli deploy --dir=out --prod`).
## Next steps (suggested order)
1. Finish/verify the bridge fix + redeploy.
2. Visual verification still missing: bridge decks outside City 1, tunnel, Map 2 airbase pavement, evening/night terrain, cliffs/mesas, Map 2 villages, train in motion, dump truck in traffic (width 3.0 m), excavator arm with shrunk jcb.glb.
3. CPU profile (the game is CPU/draw-call bound; Task Manager shows an idle GPU): count `renderer.info.render.calls`, fix biggest; performance items from the S2 audit: bloom first-frame hitch (warm()), cone near-camera fade (siteLights.js:73, railLights.js:47), vehicleLights setNight loop, campfire visibility toggle. (lampPool constant light count and sprite clamp were fixed.)
4. suggestions.md remaining phases; then future_suggst.md work packages (start with WP1 onboarding + UI declutter).
5. Optional: compress models further (Draco/meshopt needs loader support), long-cache header for /models/* in netlify.toml, compress the 24 MB gmc.
## Known risks
Pre-existing: beach has no road link; foam around pier/rig legs missing; Map 2 airbase hangars/road overlap tests exist but never seen; minimap lacks the beach settlement; vehicle outOfWorld still 2460; flare light 1400 may wash out the rig deck.
