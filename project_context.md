# Mining Haven — Project Context

## Overview
**Stack:** Next.js 16 static export · Three.js · Rapier physics  
**Root:** `d:\GOBT\Portfolio_Mining`  
**Deploy:** Netlify static (same link each push)

---

## World

### City 1 (the original town)
- Centre roughly at world origin
- Streets, parks, buildings (city.js)

### City 2 — GUWAHATI (`src/engine/config.js: CITY2`)
- `{ x: 630, z: 10, grid: 44, half: 69, gate: 128, name: 'GUWAHATI' }`
- 17 buildings (`city2Grid.js: BUILDINGS2`)
- Plaza, works yard, welcome arch, highway sign
- Flattened pad: r 128 m, blend 72 m (declared in `PADS_OUTER`)
- 5 intercity cars circle the full highway loop

### Highway (City 1 ↔ Guwahati)
- Two legs: `HIGHWAY2.a` and `HIGHWAY2.b`, bridging the river
- Ground beneath levelled via `CORRIDORS` (flat 9 m each side, 20 m shoulder blend)
- Registered in `layout.js`, consumed by `terrain.js`

### Roadside (along the highway)
- 10–12 shops, diners, hotels, motels, gas stops (`city2Plan.js: roadsidePlan()`)

---

## NPCs

### Original townspeople (18 spawns, City 1)
- No conversation system

### Guwahati crew (50 people, `jobs.js: CREW`)
- 32 job roles, each with costume + brain role + walk-graph tags
- Costumes: hats (hard, chef, pillbox, beanie, beret, visor), tools held in right hand, aprons, long coats, scarves, bowties, packs, glasses
- Defined in `puppet.js`, merged into `brain.js` and `walkWorld.js`

### Conversations (`talk.js`)
- 32 job types each have: greeting, 3 Q&A pairs, goodbye
- Per-person variation: name in greeting, rotated question order, mood suffix, bye variant
- State machine: `openTalk` → `choose` → done
- Controller: `talkControl.js` — press **I** within 3.4 m to start, 1–4 to answer, I/Esc to close
- UI: `Talk.jsx` — bottom dialogue box
- Player cannot move while talking (`store.talk` check in `player.js`)

### Pets (`pets.js`)
- 3 dogs + 2 cats, random walk on Guwahati sidewalk graph, culled beyond 200 m
- Low-poly bodies with swinging legs and wagging tails

---

## Player Vehicles (`Survey.jsx` → U menu → Vehicles tab)

| Vehicle  | Speed    | Boost (Shift) | Key to board |
|----------|----------|---------------|--------------|
| Bike     | 55 km/h  | 60 km/h       | K            |
| Tuktuk   | 45 km/h  | 50 km/h       | K            |
| Pickup   | 32 km/h  | 37 km/h       | K            |

- Models in `vehicleModels.js`: `BUILD.bike`, `BUILD.tuktuk`, `BUILD.ptruck`
- Bike rider sits hips-on-seat, thighs to tank, shins to pegs, leaning forward
- Calling a vehicle: appears 4.5 m ahead; prior personal vehicle removed unless being driven

---

## Key Systems

| System        | Files                                                   |
|---------------|---------------------------------------------------------|
| Terrain       | `world/terrain.js` (heightAt, PADS, CORRIDORS)         |
| Roads         | `world/layout.js`, `world/roadplan.js`                  |
| City 2        | `world/city2Grid.js`, `world/city2Plan.js`, `world/city2.js` |
| Fleet (AI)    | `agents/fleet.js`, `agents/vehicles.js`                 |
| Player drive  | `agents/drive.js` (SPECS), `player/player.js`           |
| NPCs          | `agents/npcs.js`, `agents/brain.js`, `agents/walkWorld.js` |
| Jobs          | `agents/jobs.js` (JOBS, CREW, CREW_SIZE)                |
| Costumes      | `agents/puppet.js` (COSTUMES, holdItem)                 |
| Dialogue      | `agents/talk.js`, `agents/talkControl.js`, `Talk.jsx`   |
| Pets          | `agents/pets.js`                                        |
| Survey/Ore    | `survey/`, `gameplay/mineralSpread.js`, `gameplay/ore.js` |
| AORVIS        | `gameplay/aorvis.js`, `gameplay/aorvis/`, `Aorvis.jsx`  |
| SHMS          | `gameplay/shms.js`, `gameplay/shms/`, `Shms.jsx`        |
| Minimap       | `minimap.js`                                            |
| Store         | `ui/store.js` (npcLabel, talk, surveyMenu, shms, aorvis…) |
| HUD           | `components/Hud.jsx`, `components/Screens.jsx`          |
| Engine entry  | `engine/index.js`                                       |

---

## Controls (in-game)
- **WASD / arrows** — walk
- **K** — board / exit vehicle
- **Shift** — sprint / vehicle boost
- **I** — interact (talk, AORVIS, SHMS)
- **1–4** — pick dialogue choice while talking
- **U** — Survey / Vehicles menu
- **M** — minimap
- **Esc** — pause menu (RETURN TO HUB, RESET)

---

## Testing
- `npx vitest run` works now (the old shim is no longer needed). `format.test.js` was fixed (settings gained `audio` and `tod`).
- Unit test suites: city2 (16), fleet (23), walkWorld (48), drive (8), personalVehicles (6), agents (13), roads (19), plus aorvis, survey, persistence, shms
- Bash heredocs with apostrophes fail — use the Write tool + python patch scripts in the scratchpad

---

## Recent Changes (this session)
1. Highway corridor terrain levelling
2. Guwahati rename (arch, sign, map, README, config)
3. Guwahati pad enlarged (r 128, blend 72)
4. Conversations for all 50 crew (talk.js, talkControl.js, Talk.jsx)
5. 3 dogs + 2 cats in Guwahati (pets.js)
6. Bike speed raised to 55 / 60 km/h
7. Personal vehicles tab (bike, tuktuk, pickup) in U menu
8. Vehicle speeds: bike 55/60, tuktuk 25/30, pickup 32/37
9. 5 intercity cars on City 1 ↔ Guwahati loop
10. 50 job-costumed NPCs in Guwahati + roadside
11. City 2 buildings (17), roadside (10–12), walkWorld (50 crew)
12. RESET button in Esc menu
13. AORVIS confirm-area button fix
14. RJD final-report fix (old saves treated as completed)
15. Duplicate HUD key fix

---

## Added since the first version of this file

- **Island is twice the area** (TERRAIN_SIZE 2380, WORLD_R 1090). New land is the outer ring; everything old keeps its coordinates.
- **Railway** (`world/railway.js` plan, `railwayBuild.js` geometry + village, `agents/train.js` train and passengers): City 1 station -> river bridge -> Jungle Village halt (huts, fire, well) -> outer edge, two tunnel ridges (`HILLS` in config) -> second river bridge -> Guwahati terminus. One engine + two coaches, 22 m/s, 20 s dwell, people board and alight at every station.
- **ATS Mining** (`gameplay/ats.js`, `ats/model.js`): reports archive, CAT approval, Harshit's work order, excavator run (40 km/h, countdown, Skip), invoices. Finance: earnings credited on completion, AORVIS + ATS bills capped at 25% of the earning, paid at the two Accounts desks; unpaid AORVIS bill blocks surveys, unpaid ATS bill blocks excavation.
- **Income Tax Department** (`world/taxHall.js`): tax 2% per project, file then pay; two unpaid projects -> police visit, 4 min deadline, then jail 60 s.
- **Closet** (U menu tab): miner, suit, casual, camouflage army (`player/outfits.js`, `LowPolyCharacter.setOutfit`).
- **Helicopter** (Vehicles tab): `SPECS.heli` (100 km/h), flight in `agents/vehicles.js` (`fly`), Space climb, C descend, land to exit.
- **City 1**: 20+ infill buildings, trimmed street stubs, two police cars, 32 working people with 16 jobs (`CITY_JOBS`).
- Excavator pits and spoil heaps heal after 20 s (`HEAL_SECONDS`).
- Tests: `tests/unit/{ats,atsFlow,railway,train,cityInfill,cityCrew}.test.js`; UAT scripts in `tests/uat/` (`ats_flow`, `ats_shots`, `rail_shots`, `closet_shots`, `heli_flow`, `aerial`).
- **Client offers** (`gameplay/ats/clients.js`, hooks in `ats.js`/`aorvis.js`, `ClientPanel` in `Ats.jsx`): a businessman visits every 4-7 min (first after 90 s) with a one-mineral survey job, area <= 6% of the island, reward 1.5x ore value; DO IT MYSELF (own confirmed find) or VIA AORVIS (area pre-drawn at RJD, paid on the final report). AORVIS area % is now of the circle (pi*WORLD_R^2).

## Latest session (physics, field survey, sitting, sound)

- **Client offers** (`ats/clients.js`): speech bubble above the businessman (sprite in `ats.js`), no modal; **J** (`input.js` action `clients`) opens the client messages panel (`ClientPanel` in `Ats.jsx`): offer + DO IT MYSELF / VIA AORVIS / DECLINE, active job, history. Offers wait 300 s, jobs 20 min. HUD banner and bottom button removed.
- **AORVIS field survey** (`aorvis/field.js` pure timeline: `planField`, `stateAt`, SPEEDUP 3, survey part clamped 45-300 s; `aorvisField.js` runtime: AORVIS pickup with canvas decals, rover/drone models, team positions; `aorvis.js` hooks `field.start/update/hide`, `A.fieldInfo`, `A.setNav`, `A.skipSurvey`). `c.etaSec = field.eta(c)` replaces the fixed 2-3 min. J panel section + HUD banner with SKIP SURVEY. Tests: `field.test.js`; UAT `field_shots.mjs`.
- **Collision of moving things** (`agents/collide.js`: oriented-box overlap, `mustYield`, `planAvoid`; `vehicles.js` blocks `drive()` into other vehicles, `guardAuto` yields / goes round via `v.lat` / stops for walkers (`fleet.walkers`); `brain.js` `hold/off/offT`, `npcs.js` `courtesy`). Tests: `collide.test.js`.
- **Solid train** (`train.js`: kinematic Rapier body per car, `createRailLife({physics})`) and **station colliders** (`railwayBuild.js`: platform roof, posts, benches, lamps, building roof). Audits: `tests/uat/collision_audit.mjs` (side-on), `collision_roofs.mjs` (from above); `probe.mjs` is a scratch helper. The side-on audit's ~400 flagged spots (mostly small merged meshes) are not yet triaged.
- **Sitting**: `world/seats.js` (`addSeat`, `addRow`, `nearestSeat`; builders register seats), `gameplay/sit.js` (key 1, `player.sitDown/standUp/updateSeated`, `LowPolyCharacter` `sitting`), HUD `SitPrompt`. Tests: `sit.test.js`; UAT `sit_check.mjs`.
- **Audio** (`engine/audio.js`, Web Audio): music + ambience only; settings `audio {master, music, ambience, effects}` in `ui/settings.js`, Esc menu tab MUSIC & SOUND. Effects removed on request (to return one at a time). `attach()` is a no-op.
- `FIND SG`, `J`, `1` added to the controls list.
- **Planned, not started**: the Two-City expansion / dual-Mayor SHMS contract spec (City 2 x3 with 25+ buildings, more bridges + a unified bridge registry, two Town Halls with Mayors, alternating 5-minute offers with accept / reject / delay, price negotiation, shared sensor purchasing, recurring payments, J notifications).


## Latest session: two cities, Mayors, shop, City 2 expansion

- **Municipalities** (`world/municipal.js`): data for the two cities and Mayors (Andrew, Dipankar); `cityOfPoint` assigns a bridge to the nearest centre. SHMS bridges carry `city` and `type` (`shms/model.js describeBridge`); the list in `Shms.jsx` is grouped by city.
- **Mayor rules** (pure, `gameplay/mayor/model.js`): alternating scheduler (`tickOffers`, 300 s gap), reject / delay (600 s, same offer), `requestProject` (direct, own city only), `propose` / `answerCounter` (negotiation, ceiling `budgetFor`), contract states NEGOTIATING -> AGREED -> INSTALLED -> REPORTED -> SUBMITTED -> ACTIVE, `tickPayments` (every 600 s, once each), notes with keys (no duplicates). Runtime `gameplay/mayors.js` (state in `mining-haven-mayors-v1`, J view, SHMS events, wallet via `ats.credit`). Tests: `mayor.test.js`, `mayorFlow.test.js` (full flow, no extra fees, save/load).
- **Town Halls**: `world/townHall.js` (builder with two designs, `hallOf`, `hallRoute`), `gameplay/townHalls.js` (Mayors, staff, walk-to-player offers, talking, sitting down again). Hooked in `city.js` (block -90,168) and `city2.js` (replaces the old shell). Tests: `townHalls.test.js`. UAT `halls_shots.mjs`.
- **Shop** (`gameplay/shms/shop.js`, `shms.js` S.buy / S.buyMissing, `StoreTab` in `Shms.jsx`, `ats.cash/spend`): PRICES, cap N, unit ids, legacy adoption. Reports carry `cityName`, `contract`, `mayor`; the Council dialogue names them. Tests: `shop.test.js`.
- **City 2 expansion**: `city2Grid.js` (O = six streets, `NB` = 5, 32 new buildings `n_*`, `GATE2`/`WORKS2` moved), `city2.js` (new dressing: school, college, library, court, warehouse, factory, bus, cinema; `parking`, per-building lamps / trees / benches), `config.js` (CITY2 half 113, gate 176, pad r 178), `layout.js` / `roadplan.js` / `city2Plan.js` radii, `walkWorld.js` + `fleet.js` indices. Guwahati streets are skipped by `joinDeadEnds`.
- **Station overbridges** (`world/railwayBridges.js`): `ped` bridges in BRIDGES (ignored by `bridgeDeckY`, car crossings and the road graph; `ramp` field in `roads.js`). Limitation: no road flyovers or new river bridges; City 2 has 3 SHMS bridges, City 1 has 14.
- **Other**: `agents/gender.js` + `Puppet(..., { female })`; roof colliders in `shmsHall.js`, `aorvisHall.js`, `atsHall.js`, `taxHall.js`; invoices removed from the HUD (`ats.js items()`, `bills` in J). Sound effects are still off (music and ambience only).
- **Not done**: office routines for hall staff (clerks only sit), walk-in interiors for the new Guwahati buildings, a save/load test mid-offer, the untriaged side-on collision audit.

## Latest session: Guwahati redesign, GLB cars, time of day
- `world/city2Grid.js`: 4x4 grid (O=[-88,-44,0,44,88]), AVENUE_W 10, STREET_W 7, ring road (RING2), `PLACE` band packer, 39 buildings. `world/city2.js`: dressing, roundabout, and `walkInBuilding()` (WALK_KINDS set: lower storey with a doorway, furniture, seats, colliders; `WALKIN` flag turns `door()` into a no-op).
- `world/railwayBridges.js`: station overbridges, approach roads (`connectBridgeEnds`), the North Road flyover. Kept out of layout.js on purpose (importing railway.js into layout.js changed terrain/farm placement).
- `agents/vehicleGlb.js`: loads `jeep.glb` / `taxi.glb` as rigs (steer then spin pivots); `vehicles.js` updates the wheels from real motion; `setNight` lights the lamps.
- `world/timeOfDay.js`: keyframed look, modes day/midday/night/auto, `snap()` for tests; applied in `engine/index.js`; setting `tod`, key F6.
- Tests: `tests/uat/walkin_shots.mjs` (interior screenshots), plus tod_shots, cars_glb, overbridge_shots.
- Guwahati now has two flyovers (`flyover()` in `railwayBridges.js`: North and West, each with connecting roads) plus the station overbridge and 2 ring-road bridges. Night/AUTO/cave/underwater checks done (`tests/uat/flyover_night.mjs`, `tod_auto.mjs`, `cave_night.mjs`; AUTO cycle covered by `tests/unit/timeOfDay.test.js`).
- Known open items: cinema/cafe/bus/court interiors not yet viewed in the game; Guwahati has fewer SHMS bridges than City 1 (14).

## Latest: JCB excavator, spawned cars, performance
- `survey/jcbModel.js` rigs `public/models/jcb.glb` (wheel groups, swing -> arm -> bucket; the loader arm is static); `survey/jcbArm.js` installs it on any `createExcavator()` group and maps the low-poly arm poses (`armToJcb`), so the called excavator, the construction-site machine and the ATS runs all use it. The low-poly machine stays as the fallback. While digging the machine turns round (backhoe at the rear) and edges up so the bucket reaches the dig point.
- `agents/vehicles.js`: the player's own jeep/taxi (`spawnPersonal`) use the 3D models and their wheel rigs too (`carModels` cache).
- Performance so far: lights switched off are hidden, the sun shadow map is redrawn only when needed (3 m moved, sun moved, or 0.5 s), `camera.far` 880. `tests/uat/perf_probe.mjs` measures it (about 5 min per spot in headless software GL). Planned but not done: hide building interiors when far, distance-based simulation rates, lazy car loading.
- Interiors (perf 5.3): `ctx.interior(x, z, r)` in `world/index.js` gives a building its own furniture/lighting meshes; `world.interiors` is toggled by distance in `engine/index.js` (every 0.25 s, radius = half the building's diagonal + 55 m). Used by `walkInBuilding()` in city2.js (21 interiors). Town Halls are not split yet (their structure and furniture are mixed). `tests/uat/interiors_check.mjs` checks it.
- GMC pickup (U menu `ptruck`): `agents/vehicleGlb.js` `loadTruck()` loads `gmc_sierra_hd2500.glb` (saved at an angle: aligned to +z from the wheel groups and the bonnet; wheels are the outermost `wheel_lfchild*` groups, steer -> spin pivots); it is white with the game's lighting; the U-tab preview shows it too. `engineSound.js`: engine sound (V8 firing-frequency synthesis, cold/warm start with starter, high cold idle, 4-speed automatic with shifts and kick-down, intake/exhaust noise, lift-off crackle); `stepEngine` is the pure tested model, `audio.js` plays it while the player drives the `ptruck` (all other sound effects stay off).
- J panel (`Ats.jsx` ClientPanel): your cash bar and four sub-tabs: OFFERS & JOBS, FIELD SURVEY, BILLS, MAYORS (counts as badges; a new offer switches to its tab).

## Map 2 - THE HIGHLANDS (second map, through the expressway tunnel)

- **Where**: an 8 km square centred on x = 20 000 in the same coordinate space (`world/map2Terrain.js` `MAP2`; `terrain.js` sends every query with x > 10 000 there). No city: jungle-covered hills, a mountain rim, an airbase, and a sea on the far (south, -z) side with an oil rig.
- **Going there** (`gameplay/portals.js`): there is no sign at the end of the tunnel. The screen darkens as you go deeper (`DARK_FROM`..`DARK_TO`); Map 2 starts building the moment you enter the tunnel; at full black it swaps. If Map 2 is not ready a "LOADING THE HIGHLANDS - n%" counter shows. You land in Map 2's tunnel next to the mouth (`ARRIVE2`) and the screen fades in. The same tunnel leads back. The first build runs in a web worker (`map2Worker.js`) plus chunked main-thread work.
- **Terrain** (`map2Terrain.js`): `HEIGHT_LAYERS` / `COLOR_LAYERS` add the airbase pad (`AIR`, flat at `MAP2.baseY`), the south coast and sea (`SEA`, `seaDist`; sea level 30 m, `waterLevelAt` returns it for lz < -1300), and the jungle colour. `ROAD2` runs from the tunnel to the airbase.
- **Features** (`map2Features.js`, called from `buildMap2`): jungle trees in 1 km tiles (palms on the beach), the airbase (runway, taxiway, apron, hangars, tower, tanks), the sea plane, the oil rig and its pier. `operate()` makes the airbase work: two planes taxi / take off / leave / return / land / park, a fuel truck patrols, the radar turns, the beacon flashes, the windsock swings (only updated while Map 2 is the active map).
- **Oil rig** (`SEA.oil` = local x -350, z -2900, well inside the rim): legs on the sea bed, decks, derrick, helipad, flare, crane. A solid pier (8 m wide) runs from the beach and a 46-step staircase climbs to the main deck, so it can be reached on foot (and by helicopter). Kept inside the playable map for the planned petroleum survey. The rig deck has no rails.
- **Map 1 while you are in Map 2**: logical clocks keep counting (`ats`, `aorvis`, `shms`, offices, tax, bills, the mineral-shift clock `spread`). Anything that walks to the player (police visit, ATS/AORVIS invoice and report deliveries, SG fetch) is paused while `ats.away` is set (`index.js`) and carries on when you are back. Map 1's traffic, people, train and farmers are not simulated and are hidden.
- **Engine fixes made for Map 2**: the island-edge clamp is per map (`terrain.js` `outOfWorld`; `player.js`, `vehicles.js`), the camera ground clamp ignores Map 2's tunnel hill (`world.tunnel2`), `portals.js` accepts `keep` as an array and shows the Map 2 root after loading.
- **Tests**: `maps.test.js`, `map2Content.test.js` (pad flat, sea, rim, rig inside the map), `portal.test.js`. `format.test.js` currently fails (settings defaults gained `audio` and `tod`).
- **Tools**: the `obscura-plugin` marketplace plugin is installed in Claude Code (headless browser for reading web pages; it has no WebGL, so the game itself still needs Chrome for UAT).
- **AORVIS + ATS in the Highlands**: RJD's area map has two tabs, MAP 1 (Mining Haven) and MAP 2 (The Highlands); you draw the survey rectangle on either (`aorvis/model.js` `MAPS`, `mapOf`, `normRect(a, b, map)`, `validateArea` - the 10% limit is of that map's own area; `aorvis.js` `A.drawMap`, `A.setMap`; `Aorvis.jsx` `AreaMap`, picture from `ui/map2Image.js`). A client's pre-drawn job is always Map 1. The contract's `area.map` says where. A Map 2 survey has no visible drive (the team "flies out", ETA 150 s) and starts building Map 2 (`portals.preload()`). `survey/geology.js` `generateMap2()` puts ~150 deposits and 90 decoys on Highlands land (same registry, same sensors; Map 1's generation is unchanged). ATS: a Map 2 work order puts the excavator on the airbase apron (`STAGE2`), routes with `findRoute(..., { cx: MAP2.cx, limit: 4000 })`, and `portals.setHome(mesh, 2)` makes the machine and its pits belong to Map 2 while it works; when the run ends it is back at the Map 1 yard. Tests: `map2Survey.test.js`.
- **Map 2 loader**: `world/map2.js` `gridsOffThread` has a 4 s silence watchdog: if the web worker never answers it computes on the main thread (the grids take about 0.6 s of CPU). `portals.js` shows "LOADING THE HIGHLANDS - n%" and the load steps up to the jungle tiles.


## Latest: findings, projects, plane sensors, airbase aircraft
- **Airbase aircraft**: the two-seater, six-seater and cargo helicopter are NOT in the U tab: they are parked at the Highlands airbase stands. Taking one out brings a fresh one to the stand after 10 s; a used one left empty and more than 200 m from the player is removed (`map2Airbase.js` `parkFlyables`).
- **Plane sensor mounts**: `survey/sensors.js` `MODES.plane2` / `plane6` (U menu and AORVIS): board the airbase plane (K) and fly; it records only while airborne at the plane's height (capped 60 m), wide swath, blurry. Ground-contact sensors (res, ip, seis) cannot mount on planes (same as the drone).
- **Anomalies**: roughly twice as many deposits and decoys in both maps (`survey/geology.js`).
- **Findings and projects (P)**: `survey/findings.js` joins the anomalies of every instrument within 26 m into one finding and lists the bodies that explain exactly that set (a response must be one the body really gives; a surveyed blank rules out a loud body; one instrument gives a class, a mineral is named only when 2+ instruments narrow it to 1-2). P opens the right-hand tab (FINDINGS / PROJECTS); only findings (never raw anomalies) can be saved to PRJ-n (edit, move, remove, rename). "SEND TO ATS MINING" turns a project into an archived, already-referred report (`ats/model.js` `reportFromProject`, `ats.js` `A.registerProject`): CAT excavates it, no AORVIS survey invoice. There is no gravity instrument in the game.
- **Excavators**: three extra machines stand beside the site excavator (`world/construction.js` `siteExcs`); orders of more than 3 deposits, or spanning both maps, are split among all four (`ats.js` `splitStops`, `op.subs`). Highlands work still uses the low-loader hand-off.
- **Tests**: `findings.test.js`.
