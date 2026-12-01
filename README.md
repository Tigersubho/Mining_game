# Mining Haven

An explorable mining world: ~1.7 km across, a village, jungle, construction site with an open-pit mine, a mountain
mine with a cave network, a great lake with a dive base and a flooded cave.
**Next.js + React** UI, **Three.js** rendering, **Rapier** physics. Keyboard + mouse, touch and gamepad.

```bash
npm install
npm run dev                          # http://localhost:3000
npm run build                        # static export into out/ (next.config.mjs: output 'export'); `npm start` does not apply
npx serve out                        # or any static server, to play the production build
npm test                             # unit tests (Vitest)
npm run build && npm run test:uat    # acceptance tests in a real browser (Chrome; CHROME_PATH to override)
node tests/uat/shots.mjs shots.json  # visual check: screenshots at chosen positions
```

## Controls

| Action | Keyboard / mouse | Touch | Gamepad |
| --- | --- | --- | --- |
| Move | W A S D | left joystick | left stick |
| Look | mouse (captured) / arrows | drag the right side | right stick |
| Sprint | Shift | RUN | B / L3 |
| Jump / swim up | Space | JUMP / UP | A / RB |
| Dive / swim down | C or Ctrl | DOWN | LB |
| Pickaxe equip / use | F / E or click | EQUIP / SWING | Y / X |
| Scuba gear | G | SCUBA | - |
| Headlamp (caves, deep water) | L | - | - |
| Site map (**M** toggles full screen: every important place is badged and named) / respawn / pause | M / R / Esc | tap map / - / pause | - |
| **Interact** (SHMS monitor, AORVIS desks, RJD, handovers, dialogue) | I (or click the prompt) | tap the prompt | - |
| SHMS: take instrument 1-6 in hand / stow what you carry | 1-6 / 0 | tap the kit bar | - |
| **Survey:** equipment menu / geophysical map | U / Z | - | - |
| Swap pickaxe <-> hand sensor / save anomaly / continue survey | Q / X / T | - | - |
| Drive car or rover, launch drone / drone off | K / O | - | - |
| Call the excavator to the selected target (ore deeper than 1.5 m) | Y | - | - |

## The world

| Place | What to find |
| --- | --- |
| Hub island | 25 m radius spawn plaza with a **roundabout**; three two-lane bridges (city, jungle, construction) all meet it, so any district can drive to any other |
| City (north) | street grid, towers, elevated highway, traffic; almost every lot is built on |
| **Guwahati** (the second town, east, near the map edge, ~630 m out; its ground is levelled for 125 m round it) | a second town of 17 buildings on levelled ground (hotel, hospital, town hall, bank, police, fire station, restaurant, bakery, cafe, market, pharmacy, post office, two office towers, apartments, garage, flower kiosk), a plaza with fountain and clock tower, and a road works yard |
| The highway to Guwahati | City 1's perimeter -> the ring-A bridge -> City 2's west gate (~525 m), with 11 roadside hotels, motels, diners, shops and fuel stops set back beside it (planned from the real terrain: `world/city2Plan.js`) |
| Jungle (west) | dense forest, camp, temple ruin, legacy mine, trails |
| Construction (east) | building frame + crane, container yard, **open-pit mine (flooded - diveable)**, gate, your pickup |
| **Ridge Mine** (far east) | rail line, portal, ~600 m of tunnels and chambers with stalactites; pitch dark without the headlamp (L); ore hidden in the rock |
| **The Highlands** (Map 2) | drive or walk to the far end of the City 1 expressway tunnel: the screen darkens as you go in, the second map loads behind it (a loading counter shows if it is not ready), and you arrive in its tunnel. Jungle hills, an airbase that is busy (planes taxi, take off and land), and a sea to the south with an oil rig reached by a pier. No city. The same tunnel leads back. Map 1's clocks (jobs, bills, tax, mineral shift) keep running while you are away; the people wait until you return. At RJD's desk you choose **Map 1 or Map 2** to draw a survey area on; AORVIS surveys and ATS excavates there too (the excavator is shipped to the airbase) |
| **Great Lake** (far west) | **dive base** (pier, shed, tanks), two wrecks, ore hidden in the bed, **flooded Sunken Grotto** (scuba + headlamp) |
| The river | feeds the lake; 9 bridges; deep enough to dive near the hub pool |

**Finding ore.** Nothing in the world looks like ore: there are no ore rocks or outcrops above ground at all, nothing glows. Ore only becomes visible when you dig it up. It is found with the survey instruments (below), in four places:
under the surface across the whole map, in the rock of the Ridge Mine, in the flooded grotto, and in the lake, river and pit beds.

**Getting it out.** A pickaxe opens the top 1.5 m and tells you nothing about what is deeper. Ore in the caves and in the beds is shallow,
so there it is always the pickaxe. On the surface, a target the survey puts deeper than 1.5 m needs the **excavator**: select the saved
location and press **Y** (or EXCAVATE in the map). It drives in from the yard on dry ground, scoops the soil out (15-40 s, longer the
deeper), tips it on a heap and leaves whatever is down there exposed: ore to collect with the pickaxe, or a barren dyke. One job at a time;
it cannot enter a cave or work under water.

**The caves.** The Ridge Mine and the flooded Sunken Grotto are pitch dark: press **L** for the headlamp (15 minutes of battery; it recharges
when off, quickly in daylight). The beam is warm and long in the dry mine, tinted and shorter under water. Carry a hand sensor in: a survey
inside a cave reads the rock of that cave, never the hill above it, and is kept on its own map layer.

**The 15-minute shift.** Every 15 minutes of play the hidden deposits and decoys that nobody has found move to new places. You get a
one-minute warning. What you have found stays: a deposit under any detected, saved or excavated anomaly goes into a **protected deposit
registry** (the real body, not just its map marker) and is never moved, deleted or altered by a shift; saved locations and the anomalies
sitting on protected ground stay too. Everything else (the other readings and anomalies) is cleared because it describes ground that has
changed. Dismissed (empty) markers are never re-rolled. A survey contract's findings are protected the same way and saved with the contract.
Ore that is already exposed stays until you collect it. The field kit shows the countdown.

**Anomaly markers.** A saved location is ACTIVE, then VISITED, then EXCAVATED - DEPOSIT FOUND (it deactivates automatically) or
EXCAVATED - NOTHING FOUND (an **X** button removes just that marker). Pickaxe and sensor are separate: Q swaps them without losing data.
Underwater deposits are never more than 1 m below the local water surface, so the pickaxe always reaches them (wading over a bed counts).

Air: free-diving ~45 s (faster with depth), scuba ~12 min near the surface (a third of that at 20 m). Run out of air and the dive team
recovers you at the base. The tank refills there.

## Town life: traffic and people

**Every vehicle works; none sits idle (no parked cars, no parked trucks).** Closed loops, nothing spawns or vanishes: 14 resident/tour cars + 2 haulers + 3 ring-road cars + one tractor per farm, plus 1 boat: 3 taxis (city stands), 2 private cars (city), the **GMC Sierra** (city depot -> hub roundabout -> mine gate -> back, forever), 2 safari jeeps on the jungle **mud loop** (jeeps never leave the jungle), 1 pickup + 1 JCB backhoe (mining area), and 4 tourers: two city cars to the jungle's *edge*, one to the mine, one jeep on the jungle landing trail. **Top speeds** are hard limits: taxi 20, private cars (sedan, GMC) 24, mining pickup 19, safari jeep 14, JCB 15 km/h. Cars on their routes ride the bridge decks and never enter water; a car you leave behind drives home through the nearest bridge; a car that gets stuck brakes, backs up twice, then is moved to a dry spot out of sight. The **river boat** runs hub quay -> jungle landing -> dive-base pier and back, stopping at each.

**68 NPCs** (18 townspeople + 50 working people, see below) with their own routines. The 18 townspeople: 4 office workers, 2 police, 3 civilians, 3 miners, 2 drivers, 2 scuba divers (dive off the pier), 1 fisherman, 1 safari guide. They walk a graph of sidewalks / trails / paths, wait at stops, and board only vehicles that suit them (office -> taxi, miners -> pickups + the GMC, scuba / fisherman -> boat, guide -> jeep, police ride nothing); riders vanish into the vehicle and step out at another stop. All vehicle and NPC models are low-poly placeholders (`src/engine/agents/vehicleModels.js`, `puppet.js`): send final GLBs and they swap in one by one.

**The 50 working people of City 2 and the roadside** each have a dedicated job (`agents/jobs.js`: costume, tools in hand, and the places they work and walk between). They are drawn only within 240 m of you; point the camera near one (within 6 m) and a tag shows `NAME - JOB`.
* Hotel: receptionist x2 (blazer, gold tie), bellhop x2 (red uniform, pillbox hat, suitcase), housekeeper (apron, bucket). Food: chef x3 (toque, whites, pan), waiter x3 (waistcoat, bow tie, tray), barista (apron, cup), baker (baguette), butcher (red apron, cleaver).
* Shops and offices: shopkeeper x2, florist (straw hat, bouquet), pharmacist and bank teller (glasses), office clerk x2.
* Services: doctor x2 and nurse (scrubs, coat, clipboard), firefighter x2 (red helmet, axe), sheriff x2 (hat, badge), security guard x2, mail carrier x2 (satchel), street sweeper x2 (hi-vis, broom), road worker x2 (hard hat, toolbox), mechanic, tourist x3 (camera, backpack).
* Roadside: motel clerk, diner cook and waitress, fuel attendant, store clerk, truck driver, highway crew x2 (cones), highway patrol, souvenir vendor.

**Your own vehicle** (motorbike 55 km/h, 60 with Shift; tuk-tuk 45 / 50; pickup truck 32 / 37; helicopter 100 km/h, flown with Space to climb and C to descend, landed before you can leave it): press **U**, open the **VEHICLES** tab and call a motorbike, a tuk-tuk, a pickup truck or the helicopter (all low poly; one at a time, choosing another replaces it). It appears just ahead of you and stays where you leave it; walk up and press **K** to ride it (the rider / driver is shown seated on the bike and tuk-tuk).

**Talking and pets:** stand within ~3 m of anyone who works in Guwahati or on the road and press **I** (the tag under the crosshair says `[I] TALK`). Each person greets you, you pick what to ask (click or keys 1-4), they answer, and so on for 3-4 turns each way; the lines differ by job and by person. Esc or I ends it. Three dogs and two cats wander Guwahati's sidewalks.

**Five intercity cars** (3 cars, a taxi, a pickup) start round City 2 and drive the highway to City 1 and back for ever.

## Roads and farmland

The land outside the core is served by one connected road network (`world/roadplan.js` A* planner, `world/layout.js`): a perimeter road round the city wedge, three rings (the outer ring crosses the river on three bridges), spokes, farm access roads and city stubs. No road ends abruptly: every end meets another road, a bridge, a street or the water (checked by `roadGraph`, `tests/unit/roads.test.js`).
Open ground carries up to five **farms** (`world/farmsite.js`, `farms.js`): four crop fields, a fenced track, a house, barn and silo on levelled ground. **Farmers** hoe the rows (`agents/farmers.js`), a **tractor** works each farm, and every farm hides deposits and a decoy for the survey.

## Structural Health Monitoring (SHMS)

The **SHMS Control Room** is a walk-in, two-storey building on the city's centre-west block (double-height hall, closed upper floor). At its giant monitor (**I**) you pick a bridge on the city map or by typing its name, then navigate to it, collect the DCU kit from the case beside the bridge and install six low-poly instruments (anemometer, temperature, humidity, strain, tilt, corrosion) at their own marked points (keys **1-6** take one in hand, **0** stows). Back at the monitor, the tabs **BRIDGE HEALTH MONITORING**, **ASSESSMENT**, **SHMS REPORT** and **DIGITAL TWIN** unlock: deterministic sensor data, thresholds-based threat level (LOW to CRITICAL), colour-coded components, a printed report you carry to the City Council representative, and a maintenance follow-up about a minute later. The Digital Twin is an interactive 3D bridge: orbit, zoom, pull parts out, explode, cut apart, X-ray, isolate. Progress is saved. Code: `src/engine/gameplay/shms/` (model, props), `shms.js`, `world/shmsHall.js`, `src/ui/bridgeTwin.js`, `src/components/Shms.jsx`.

## AORVIS: survey contracts and field operations

**AORVIS** is a tall two-storey office east of the HQ tower (5.2 m ceilings): lobby, meeting room, monitoring room (wall screens, five employees), the office room (12.8 x 20.2 m) with **seven named desks** (Chief Surveyor, Data Processing, Data QA/QC, Admin, AI Engineer, SDE, Accountant), the almirah and a steel box, and, up the stairs, Director **RJD**.

* **Contract (RJD, `I`):** drag a rectangle on the full-screen territory map. A contract may cover at most **10%** of the map (exactly 10% is accepted); one active contract at a time. Then pick the instrument and mounting in compact panels (the survey system's own catalogue: seismic, IP and resistivity cannot fly).
* **People:** **SG** is one single NPC who covers five desks (Chief Surveyor, Data Processing, Data QA/QC, Admin, AI Engineer); **Nitish** is one NPC for SDE and Accountant. At a desk, the colleague walks to the chair, sits, greets, and stays seated. After 5 s of silence the conversation ends; he stays in the chair 4 s more (call him to the next desk and he goes straight there), then wanders again. While SG is in the field his desks do nothing.
* **Field team:** the Chief Surveyor reads the contract and quotes 2:00-3:00 (drawn once, stored). SG puts on helmet, vest and gumboots, fetches that contract's sensor and mount from the steel box, Nikhil and Soel walk in and greet you, and the three walk out of the door. When the team leaves, `gameplay/aorvis/survey.js` runs the **real survey**: the contract rectangle, measured with the contract's sensor and mount (geology + sensor noise and footprint + the grid + the anomaly detector). Only findings inside the rectangle exist; unsurveyed ground stays unclassified; the bodies under the findings are protected and saved with the contract.
* **Pipeline:** after exactly the quoted time SG finds you and hands over the raw-data USB -> Data Processing (4 s) -> Data QA/QC (stamp) -> AI Engineer (on leave until you see Admin, where SG puts on the tie) -> AI analysis (5-6 s, a second USB built from the findings) -> SDE (Nitish, 3 s) -> the full-screen **Geophysical Findings Report** (sensor-specific contour maps from the real readings, a radar profile for GPR, a findings map, per-finding depth / extent / volume estimates, interpretation and possible minerals, never "confirmed") -> RJD. Every USB and document carries its contract ID; stages cannot be skipped.
* **Next order:** submitting the final report to RJD completes the contract (kept in the company records) and `I` at RJD takes a new order.

Code: `gameplay/aorvis.js` (controller), `gameplay/aorvis/model.js` (rules, contract record), `gameplay/aorvis/survey.js` (survey, AI grading, report), `world/aorvisHall.js`, `components/Aorvis.jsx`. Progress is saved in the browser (`mining-haven-aorvis-v1`).

## Geophysical exploration

Press **U** for the GEOPHYSICAL EQUIPMENT menu: seven instruments (GPR, magnetometer, gamma-ray spectrometer, EMI, resistivity, IP, seismic), each reading a *different* property of a hidden model of the ground (`src/engine/survey/geology.js`),
and three mountings: **hand** (the pickaxe stays in inventory; Q swaps tools), **rover** (K to drive; slows on rock, stops on steep or wet ground) and **drone** (K to launch; WASD / Space / C / Shift; O = DRONE OFF, the drone lands where it is).
Readings are georeferenced, splatted into sparse 2 m grids and interpolated incrementally; **Z** opens the geophysical map (TMI with sun-shading and contours, K-Th-U ternary, resistivity / IP / EMI / seismic maps, line profiles and a GPR radargram).
Anomalies are picked from the data (regional field removed), interpreted across instruments, and only ever called *possible*: decoys (dykes, clay, black shale, granite, faults, voids) light up some instruments with nothing to dig.
The **WORLD COVERAGE** tab of the map is a complete 2D map per layer (island, Ridge Mine, Sunken Grotto, lake beds): dim ground is unmapped, bright tinted ground is mapped, with a percentage per sensor and a toggle to show or hide each one.
X saves a location to the site map and navigation, with an estimated depth that says whether a pickaxe will do or the excavator is needed; a real deposit exposes ore (16 minerals) you collect by swinging. The drone shows a live circular scanner and a 2.5D subsurface block.

## Architecture

```
src/
  app/ components/   Next.js UI: Game shell, Hud (+ dive gauges), Touch, Screens (start / pause / settings)
  ui/                store.js (engine -> UI), settings, format helpers, islandImage.js (shared map picture), bridgeTwin.js (SHMS digital twin)
  engine/            framework-free game (never imports React)
    index.js           startEngine(): renderer, loop, pointer lock, lighting, underwater / cave ambience
    input.js           keyboard + touch + gamepad -> one model
    ambience.js        cave + underwater light/fog maths (pure)
    player/            motor.js (Rapier character), waterState.js, breath.js, intent.js (pure),
                       player.js, character.js (procedural miner), glbCharacter.js + animMap.js (your rigged model)
    agents/            path.js, follower.js (route following + stops), graph.js, brain.js (NPC behaviour),
                       fleet.js (the 14 + intercity + boat: routes, stops), walkWorld.js (NPC walk graph), vehicles.js (water guard, stuck recovery),
                       safety.js (wetAt / planCrossing over bridges), npcs.js, puppet.js, jobs.js (the 50 jobs: looks + routines)
    survey/            geology.js (hidden deposits), sensors.js, grid.js, analysis.js, survey.js, platforms.js (rover, drone),
                       models.js (low-poly instruments, excavator), render.js (map / profile / scanner / 2.5D painters), minerals.js,
                       excavator.js (drive in, scoop cycle with joint IK, spoil heap)
    world/             terrain.js (height, colour, water levels, holes), terrainMesh.js (chunked), physics.js,
                       cave.js (pure cave generator) + caveSites.js (Ridge Mine, Sunken Grotto),
                       regions (hub, city, jungle, construction), diveBase.js, rail.js, assets.js (GLB helper),
                       roadplan.js (road network planner), farms*.js, landmarks.js (site-map badges), shmsHall.js, aorvisHall.js,
                       city2Grid.js (City 2's plan), city2Plan.js (roadside plan), city2.js (their meshes)
    gameplay/          ore.js (exposed ore only), mineralSpread.js (the 15-minute shift), particles.js, spawnSpot.js,
                       shms.js + shms/ (model, props: structural health monitoring), aorvis.js + aorvis/ (model, survey: the survey company)
tests/
  unit/              Vitest: physics, motor, input, intent, store, format, terrain, caves, portal,
                     underwater, assets, roads, fleet, drive, survey, persistence (deposit registry), shms, shmsModel, aorvis ...
  uat/               run.mjs (acceptance, real browser), lib.mjs (serves out/), shots.mjs, plus flow scripts (shms_flow, gameplay_rules, world_coverage ...)
```

Rules: the engine talks to the UI only through the `store` and the handle from `startEngine()`. Anything that can be
pure is a small module with unit tests first. Caves are one generator shared by the dry mine and the flooded grotto.

## Your models (currently switched off: everything is low-poly until the models are final)

The `.glb` loaders are still in the code (`fleet.loadGmc()` etc., `loadTree`, `loadVehicles` for the wagons, `glbCharacter.js`); they are simply not called. The player is `player/lowPolyCharacter.js`.

* `public/models/gmc_sierra_hd2500.glb` - pickup (2 placed; the model's paint is black), `tanker_wagon.glb` - on the mine siding.
  Placed with `placeGLB()` (auto-scales to metres, merges ~400 meshes into ~100 draw calls).
* **Character:** put a rigged `.glb` (idle / walk / run / jump / swim animations; Mixamo works) in `public/models/` and set
  `"character": "<file>.glb"` in `public/models/manifest.json`. Clip names are matched fuzzily; the pickaxe and scuba gear
  attach to the hand / spine / head bones. Without it you get the built-in miner.
* Attribution: GMC Sierra HD2500 by "01" (CC-BY 4.0). The tanker wagon ("JoTrain The Aussie", Sketchfab Standard licence)
  is fine for private use but must not be redistributed publicly.

## Performance

Settings -> Graphics: LOW (pixel ratio 1, no shadows), MEDIUM, HIGH. Terrain, trees and ore are chunked so the GPU culls
whole groups; distant trees use lower-poly crowns. The whole ~1.7 km world builds in ~4-10 s.


## Later additions

- **Island** is twice the area (circle of radius 1090 m). AORVIS percentages are measured on that circle, not the square map around it.
- **Railway**: City 1 station, river bridge, Jungle Village halt, two tunnels, Guwahati terminus; one engine and two coaches; passengers board and alight.
- **ATS Mining, accounts and tax**: excavation of archived reports, invoices capped at 25% of the earning, accounts desks at both offices, 2% income tax, police and jail.
- **Closet** (U menu): miner, suit, casual, camouflage army.
- **Client offers**: now and then a businessman walks up with a survey job for one mineral in one area (never more than 6% of the island). He pays 1.5 times the normal value of that ore. Do it yourself (a confirmed find of the mineral inside his area) or give it to AORVIS (RJD gets the area pre-drawn; he pays when the report shows the ore).

- **Client offers, reworked**: the businessman arrives with a speech bubble above his head and a toast; nothing locks the screen. Press **J** (client messages) any time to read the offer, pick DO IT MYSELF / VIA AORVIS / DECLINE, review the active job and the last five jobs. Offers wait 5 minutes on J; a job expires after 20.
- **AORVIS field survey**: after the Chief Surveyor, SG, Nikhil and Soel leave in a white AORVIS pickup, drive to the survey area, set up, survey it physically (hand sensor walked by Nikhil, a rover, or a drone) and drive back. The vehicle, drone, rover and sensor run at 3x speed, so the estimate (about 3-9 minutes) comes from the real trip. You can follow them: press **J** -> FIND SG (NAVIGATOR) puts an arrow and distance on the HUD. SKIP SURVEY (J panel or the HUD banner) makes SG walk straight to you with the report.
- **Collision between moving things**: two vehicles never pass through each other (driven or AI). AI cars give way by number, wait for the player, stop for pedestrians crossing and go round a car that is standing in their lane. People about to bump: the higher-numbered one stops, the other steps round (a wall on one side sends the step the other way), then the first walks on. Code: `agents/collide.js`, `agents/vehicles.js`, `agents/npcs.js`.
- **Solid train and stations**: every engine and coach has a moving physics body; platform roofs and posts, benches, lamp poles and station building roofs are solid, so a helicopter or a jumper lands on them.
- **Sitting**: walk up to any free chair, bench, sofa or stool (city benches, cafe chairs, jungle log seats, platform benches, AORVIS / ATS Mining / Tax Department seats) and press **1** to sit, **1** again to stand. A seat with an NPC on it is not offered. Code: `world/seats.js` (registry), `gameplay/sit.js`.
- **Music and ambience**: Esc -> **MUSIC & SOUND**: master, music and ambience sliders (saved). A light plucked tune, city crowd and traffic (more in crowded places), birdsong in the jungle and country, water, wind, cave drips; inside an office the street fades and a subtle keyboard clatter and printer take over. All generated in the browser (`engine/audio.js`). Sound effects (footsteps, engines, digging...) are deliberately off for now: they will be added back one at a time.
- Controls added: **J** client messages, **1** sit / stand.
- Planned (not built yet): a Town Hall in each city with two Mayors (Andrew and a City 2 Mayor), City 2 expanded to three times its size, more bridges and overpasses, and a shared SHMS contract system with alternating mayor offers, sensor purchasing and recurring payments.


## Two cities, two Mayors, one SHMS

- **Guwahati (City 2) is three times bigger**: 5 x 5 blocks (about 2.8x the area, ground levelled to a radius of 178 m) with 32 new buildings: apartments, towers, hotels, restaurants, a school, college, library, court, clinics and a hospital, warehouses, a factory, a bus station, a cinema, a market, a bank, a post office, police and fire posts. They carry their own signs, lamps, benches and parking; the streets, sidewalks, walking paths and the intercity-car loop were extended to match.
- **Two Town Halls** (walk in, press **I** at the reception or the Mayor): City 1's is a classical stone hall with a columned portico; Guwahati's is a terracotta-and-glass civic centre with a clock tower. Each has a reception and waiting hall, Administration, Records, City Administration, a meeting room and a furnished Mayor's office. **Andrew** (City 1) and **Dipankar** (Guwahati) are one persistent NPC each, seated at their desks, with a receptionist and two clerks per hall. Names are data (`world/municipal.js`).
- **Mayor offers** alternate between the two Mayors, at least 5 minutes apart. If you are inside his Town Hall the Mayor gets up, walks to you through the doors and presents the offer; otherwise a small notification says so (he never teleports). Accept / Reject / Delay (back after 10 minutes, same bridge) in the **J** tab. Walking into a Town Hall and talking to the Mayor assigns a bridge of HIS city, at any time.
- **Rate negotiation** (J tab): you propose a rate per 10 minutes, the Mayor accepts or counters; the agreed rate is fixed. After the report is handed to the City Council and its execution confirmed, the rate is paid every 10 minutes, separately for each contract. Reports, printing, hand-over and confirmation cost nothing.
- **Sensor store** (SHMS monitor, tab SENSOR STORE): sensors are bought, with configurable prices, up to N of each type (N = bridges in both cities). Sensors already on a bridge, or already in stock, are never charged again. There is no free kit beside the bridge.
- **J tab** is the permanent log: every event (offer, accept, reject, delay, rate, purchase, install, report, hand-over, execution, payment) with time, city, Mayor, bridge and contract; unpaid ATS / AORVIS bills are listed there too (paid invoices are not shown on screen).
- **Bridges**: the registry (SHMS list, grouped by city) now has 17: two **station overbridges** (City 1 station and Guwahati terminus) were added.
- **Also**: women (by name) are drawn with long hair and a skirt; all hall roofs (SHMS, AORVIS, ATS Mining, Tax) are solid; trains, station roofs, benches and posts have physics.

## Guwahati redesign, 3D-model cars and time of day
- **Guwahati layout**: a 4x4 grid of blocks with a 10 m main avenue (north-south and east-west), 7 m streets, an octagonal ring road, a roundabout with a clock tower at the centre, and 39 buildings packed into the blocks. The avenues run out to the ring; the highway and the North Road leave from it.
- **Walk-in buildings**: the schools, college, library, court, clinic, hospital, bank, post office, bus station, cinema, restaurants, bakery, cafe, pharmacy and mall have a ground floor you can walk into (doorway on the street side, furniture, seats you can sit on with key 1).
- **Bridges and roads**: the Guwahati station overbridge and the North and West Road flyovers each connect to roads at both ends (no overbridge ends abruptly).
- **Cars**: the safari jeep and the taxi are the 3D models `jeep.glb` and `taxi.glb`; their wheels spin with the car's motion and the front ones steer. Lamps glow at night.
- **Time of day**: DAY, MIDDAY, NIGHT or an AUTO cycle (one hour per real minute). Press F6 or use the Esc menu. Night has stars, a moon, lit windows and headlights.
- **Town Halls**: the Mayor and staff keep office routines; invoices only show in the J tab while unpaid; female-named characters use the female model; roofs (including the SHMS building) are solid.
