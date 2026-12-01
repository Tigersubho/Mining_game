# SCALE AUDIT (report only, nothing was changed)

Method: sizes read from code (SPECS, CAR_MODELS, jcbModel, props, railway, bridges, city) and from the GLB accessor boxes (node transforms applied; KHR_mesh_quantization int16 accessors de-normalised by /32767; PCA on vertices for the two models saved at an angle). Screenshots in scratchpad `qa/` were used for the visual check. Scripts: `...\scratchpad\scale\{bb,nodes,pca,jw}.mjs`.
Caveat on screenshots: `veh2_pickup/gmc/jcb/jeep` show the PROCEDURAL stand-ins for gmc, pickup (truck1) and the crane yellow truck (the headless run had not loaded the big GLBs), so they overstate "small car"; the GLB sizes below are the ones the player sees after loading.

## 0. Reference

| Item | Value | Source |
|---|---|---|
| Player / NPC height | **1.75 m** body (hips 0.92 + torso 0.76 + head r 0.16 = 1.84 x model scale 0.95); 1.82 m with the hard hat. Physics capsule 1.8 m, r 0.35, eye/cam 1.55 m, step height 0.7 m | `agents/puppet.js:74,82-88`, `player/motor.js:12`, `player/player.js:15` |
| The character is realistic. Head is 0.32 m (1/5.5 of height, real 1/7.5) and the torso is boxy, so it reads "bigger" than 1.75. | | |

Real-world yardsticks used: sedan 4.5 x 1.8 x 1.5, taxi (Ambassador/Checker) 4.9 x 1.9 x 1.6, jeep 3.9-4.2 x 1.8 x 1.9, GMC/pickup crew cab 5.9-6.3 x 2.0 (2.4 with mirrors) x 2.0, crane/mining truck 8-10 x 2.5 x 3.5-4, JCB 3CX 5.7 x 2.35 x 3.7, dump (site dumper) 6.5-7.5 x 2.5 x 3.0, Indian coach 21 x 3.2 x 4.0, loco 17-19, bus 11-12.

## A) Consistency between vehicles

All final sizes in metres, L x W x H, after the loader/builder scale.

| # | Item | Where | Current (measured) | Real | Factor needed | Severity | Recommended fix |
|---|---|---|---|---|---|---|---|
| A1 | **JCB excavator (the digging machine)**: the GLB has a real JCB's *height:width* (0.0657 : 0.0426 file units = 1.54, real 1.54) but its length axis is 0.1511 units, i.e. the machine is long and narrow once fitted to 5.8 m. After the `0.95` of `createExcavator` the machine is **5.51 L x 1.55 W x 2.40 H**; wheels: front dia 0.66 m, rear dia 0.92 m (real 1.0 / 1.4). So it is **narrower than the jeep (1.87)** and only 1.3x the jeep's height. Everything except length is ~0.64 of real | `survey/jcbModel.js:12 LENGTH = 5.8` (then `survey/models.js:242 g.scale.setScalar(0.95)` which the JCB inherits via `installJcb` `group.add(holder)`) | 5.5 x 1.55 x 2.4; rear wheel 0.92 | 5.7 x 2.4 x 3.7, rear wheel 1.4, front 1.0 | x1.46 for H/W/wheels; length only x1.0 | **HIGHEST**: this is the "different ratio from the jeep" the user sees. Jeep/JCB length 0.71 is right, width and height are not | Raise `LENGTH` 5.8 -> **7.6** (uniform x1.31): final 7.2 x 2.03 x 3.14, rear wheel 1.2, front 0.87. Going to LENGTH 8.5 gives the exactly real H/W/wheels (3.5 / 2.3 / 1.4) but a 8.0 m long machine because the file's stowed backhoe/loader stretch the Z extent: choose 7.6-8.0 as the compromise. Do NOT use a non-uniform scale (the wheels would become ovals). Side effects: `jcbArm.js STAND = 6.2` (the machine parks at the dig point: `shift = STAND - reach`, reach is measured from the tip so it adapts, reach grows 2.6 -> 3.4 m, check the machine does not overlap the dig pit/heap), `construction.js:187-198` placement spacing of the 3 yard excavators, `excavator.js SCALE 0.95` comment, swing clearance, `lightExcavator` beacon/work-light heights (set for 0.95 low-poly cab), wheel `radius` rolling (auto, uses `w.radius *= k`), exhaust/colliders for the yard |
| A2 | **GMC Sierra drawn at two sizes** | `agents/vehicles.js:369` fit `length 5.9` (fleet `gmc`) vs `agents/vehicleGlb.js:17` `ptruck` `length 5.2` (same file `gmc_sierra_hd2500.glb`) | 5.9 vs 5.2 m: **13 % different** copies of the same truck; SPECS `gmc len 5.9`, `ptruck len 5.2` | 6.0-6.3 crew cab | ptruck x1.13 (-> 5.9) | MED (player's own vehicle looks smaller than the NPC GMC) | `vehicleGlb.js:17` `length: 5.9` and `SPECS.ptruck.len` 5.9 (`drive.js:30`). Side effects: garage/spawn spot clearances for the U-menu pickup, `lights` positions (uses glb auto) |
| A3 | GMC width (PCA estimate, uncertain) | `vehicles.js:369` | h/L 0.316 (1.86 m at 5.9: real 2.0, ok); w/L **0.43 -> 2.5 m** (real 2.0 body, 2.4 with mirrors) | 2.0-2.4 | x0.85-0.95 if the PCA is right | LOW (cannot measure exactly: the file is saved rotated 28 deg and the PCA includes mirrors/flares) | leave; re-measure in-engine with `Box3` if the lane looks tight |
| A4 | **Mining Truck / truck1.glb** (`pickup` kind, Kabina+Strela = a boom/crane truck) | `vehicles.js:382` `fit {length: 8.5}`, `SPECS.pickup.len 8.5` | axis-aligned file box 3.26 W : 4.24 H : 13.29 L -> **8.5 x 2.08 x 2.71** (w/L 0.245, h/L 0.319) | 10-11 x 2.5 x 3.5 for an 8-wheel crane truck | x1.23 | MED: looks low/narrow compared to the site truck (3.0 x 3.2) | `fit length` 8.5 -> **10.5** gives 10.5 x 2.57 x 3.35. Update `SPECS.pickup.len` (`drive.js:14`: used in traffic spacing `vehicles.js:75,92,116,273,286,290`, so convoy gaps grow 2 m). Alternatively keep 8.5 and say it is a short truck |
| A5 | Taxi spec length vs model | `drive.js:12 taxi len 4.6`, `vehicleGlb.js:15 taxi length 4.9` | spec 4.6 vs model 4.9 (+0.3: front of one car overlaps the next in tight queues) | 4.9 | x1.065 on spec | LOW | `SPECS.taxi.len = 4.9` (and police/car 4.6 matches the sedan stand-in 4.3 body + bumpers, fine) |
| A6 | Site truck (yellow haul truck) | `vehicleGlb.js:16` 6.5 | **6.5 x 2.99 x 3.22** (w/L 0.46) | rigid dumper 7-7.5 x 2.5-2.9 x 3.0-3.3 | width x0.9 or length x1.1 | LOW-MED: it is 3.0 wide = a full 3.0 m lane of a city street (`city.js XW/ZW=6`) and 3.2 tall = 1.8 x the player | length 6.5 -> **7.2** (x1.1) gives 7.2 x 3.3 x 3.5: bigger, not smaller; leave as is for traffic because it only drives the construction route (`haul` road width 5, `layout.js:394`) |
| A7 | Procedural stand-ins differ from their GLBs (shown during load, and in headless QA) | `vehicleModels.js`: `sitetruck` 8.0 long, `pickup` 4.7 long (GLB `Mining Truck` is 8.5), `jeep` 3.6 / 1.9 ok, `taxi` 4.3 | pop at load: sitetruck 8.0 -> 6.5, pickup 4.7 -> 8.5 | | | LOW (visual pop only) | make the stand-in bodies match their GLB lengths (the pickup stand-in x1.8) or ignore |
| A8 | Tractor | `vehicleModels.js tractor`, `SPECS.tractor len 4.4` | 1.8 W (rear wheels at +-1.1, tyre dia 1.96) x 3.05 H cab; cultivator 2.6 wide | 100 hp tractor 4.4 x 2.4 (tyres) x 2.8 | width x1.2 | LOW | leave |
| A9 | Tuk-tuk, motorbike | `vehicleModels.js` | tuk-tuk 2.8 x 1.5 x 2.1 (canopy), bike 2.1 x 0.74 x 1.12 | tuk-tuk 2.7 x 1.4 x 1.7; bike 2.0 x 0.8 x 1.1 | tuk-tuk H x0.8 | LOW | leave (a canopy 2.1 m high stays above the seated 1.2 m rider) |
| A10 | Jeep, taxi, sedan (reference) | `vehicleGlb.js:14,15`, `props.js:40 car()` | jeep **3.90 x 1.87 x 1.86**, taxi **4.9 x 1.97 x 1.69**, sedan 4.3 x 1.8 x 1.48 | 4.0 x 1.8 x 1.9 / 4.9 x 1.9 x 1.6 / 4.5 x 1.8 x 1.5 | 1.0 / 1.04 / 0.98 | none | **these are correct.** The jeep:taxi:GMC:JCB length ratios are 1 : 1.26 : 1.5 : 1.4 (real 1 : 1.2 : 1.5 : 1.4) once the JCB width/height is fixed |

## B) Vehicles vs character (1.75 m)

| Item | L / W / H (m) | In "character heights" (H) | Real in H | Verdict |
|---|---|---|---|---|
| Sedan roof | 1.48 | 0.85 H | 0.85 H (a 1.75 m person is above a 1.45 m roof) | correct |
| Taxi roof | 1.69 | 0.97 H | 0.93 H | correct |
| Jeep roof | 1.86 | 1.06 H | 1.05 H | correct |
| GMC roof | 1.86 | 1.06 H | 1.15 H | 8 % low |
| Mining Truck | 2.71 | 1.55 H | 2.0 H | 25 % low (A4) |
| Site truck | 3.22 | 1.84 H | 1.9 H | correct |
| JCB (current) | 2.40 | 1.37 H | 2.1 H | **35 % low** (A1) |
| Door of cars | n/a (no interiors) | | | |

Finding: **the cars are NOT undersized by the numbers**, they are 1:1 with a 1.75 m person. Why they still read "small": (1) the character's head is 1.35x a real proportion, shoulders 0.5 m wide x torso box, and a hard hat adds 7 cm, (2) the third-person camera is close behind the player so perspective doubles the character against a car 6 m away, (3) cars are 4-5 m on 6 m wide city streets with 12-14 m crossings and 8-14 m sidewalk+road, so the world around them is scaled up (doors 3.4 m, hall ceilings 7.6 m, shop panes 2.4 m, lamp-spacing). Options (pick one, do not do both):
 - **B1 (recommended if "bigger cars" is wanted): scale the cars +12 %** (jeep 3.9 -> 4.4, taxi 4.9 -> 5.5, GMC 5.9 -> 6.6, truck/site truck x1.12, sedan `car()` stays 4.3: use `b.scale`). Edit `CAR_MODELS.*.length` (`vehicleGlb.js:14-17`), the `fit.length` of gmc/truck (`vehicles.js:369,382`), and `SPECS.*.len` (`drive.js`) by the same factor. Check: traffic spacing, 6 m streets (taxi 2.2 m wide on a 3 m lane is still ok), parking spaces in `city.js/city2*.js` (`car()` calls), garages, ramps, the lane markings, `fleet.js` path radii, `vehicles.js:341 L,W` slope sampling (W = 0.9 fixed: set to 1.0).
 - **B2: shrink the player model** `puppet.js:74 model.scale 0.95 -> 0.88` (1.62 m) – every NPC, the miner and the capsule heights (motor 1.8, cam 1.55, doors/seat heights) have to follow; rejected as too invasive.

## C) Infrastructure widths

| # | Item | Where | Current | Real | Ratio / factor | Severity | Recommendation |
|---|---|---|---|---|---|---|---|
| C1 | **River / ring-road bridge deck** | `layout.js:15 RIVER_BRIDGE_W = 11` (used by `layout.js:29,279`, `railwayBridges.js:66 flyover`) ; `roads.js:79` asphalt = `W-1.4 = 9.6`, parapets 0.95 high x 0.4 (`roads.js:84`) | deck 11.0, asphalt 9.6 = **5.1 jeep widths / 4.9 taxi widths / 2.7 lanes of 3.6**, parapet 0.95 | 2-lane bridge 8.5-11 m, parapet 1.1 m | 0.9-1.0 | **None, it is already real** (the "1.2 car widths" in the brief is not found in the code: no vehicle bridge is narrower than the 4.4 m footbridge = 2.3 jeep widths). The thin look in `br_expressway.png` is the *ramp* viewed from outside, from a camera on the ground. | Raise parapet 0.95 -> **1.1** (`roads.js:84,85` `0.47 -> 0.55`, `0.95 -> 1.1`; and `col.addBox(.. hi + 0.95)` line ~97). If the bridge must look wider to the player: `RIVER_BRIDGE_W` 11 -> **12.5** (lane 3.9 each + 0.35 shoulder) |
| C2 | Hub bridges (island -> bank, wooden deck) | `config.js:23 HUB_BRIDGE.width = 9` ; `roads.js:92` plank type, rail 1.0 high, posts at 0.9 | 9.0 = 4.8 jeep widths, rail 1.0 | | | none | leave |
| C3 | **Station overbridge (footbridge)** | `railwayBridges.js:16 FOOT_W = 4.4` (3.6 m between parapets), span 14 m, clear height 5.8 m over the platform (`:22 h = st.y + 5.8`), ramps 12-15 % | 4.4 = 2.35 jeep widths = 2.5 persons side by side... real footbridge 2.5-3.0 m clear | | 1.2x too wide for foot, correct if vehicles were meant to cross: it is `kind: 'road'` with `ped: true` | LOW | keep: only gets used by players; do not narrow (colliders `col.addDeck hw = W/2`) |
| C4 | Highway 2 deck + viaduct | `city.js:32 HIGHWAY.w = 12`, H 8.6, piers 1.7 x 1.7 every 20 m; barrier `0.95 x 0.22` | 12 m deck, 2 x 3 m lanes + dashes at +-3.4 | 2 lanes 7.3 + 2 shoulders = 11-12 | 1.0 | none | leave |
| C4b | 4-lane / 6-lane roads | `roadSpecs.js:5-9` lanes 3.6 / 3.7 / 3.9, median 1.5-2.0, shoulder 1.4-2.6 | HWY4 2 x 3.6 | 3.5-3.75 | 1.0 | none | leave |
| C5 | City street | `city.js:22-24 XW=[6,6,6,12,6,6,6] ZW=[6,6,14,6,6,6]`, sidewalk 2.4 (`city.js:196 ix0 = x0 + 2.4`) | 6.0 m = 2 x 3.0 lanes = **1.52 lane/ car (jeep 1.87 on 3.0 = 1.6)**; avenue 12, boulevard 14; sidewalk 2.4 | local street 6.5-7.3, sidewalk 1.5-2.5 | lane x1.1 | LOW | widen the 6 m streets to 7 (XW/ZW 6 -> 7) only with a full redo of building footprints: **do not** |
| C6 | Rail gauge, deck | `rail.js:16` rails at +-0.72 (1.44 gauge), bridge deck `railwayBuild.js:70 4.4`, girders at +-2.1 (clear 4.1) | train 2.9 wide / 4.4 deck = 0.66 (real 3.2 / 4.8 = 0.67) | | 1.0 | none | leave |
| C7 | **Platform height** | `railwayBuild.js:17 PLATFORM.height = 0.5`, offset 1.95, width 4.4 | 0.5 m (floor of coach at 0.9 => 0.4 m step up) | Indian high platform 0.84-0.96; train floor 1.1 | x1.7-1.9 | LOW-MED (platform looks like a curb next to a 3.5 m train: `rail_station_day.png`) | `PLATFORM.height` 0.5 -> **0.8**; player `stepHeight` is 0.7 so 0.8 needs a jump or a 3-step ramp at the ends: keep 0.65 as the safe maximum. Side effects: the platform shelters' roof heights, benches, `col.addBox(..st.y+pl.height)`, train door step |
| C8 | Platform length / gap | `railwayBuild.js:94 st.half` ; gap platform edge to train side = 1.95 - 1.45 = 0.50 m | | real 0.2-0.4 | | LOW | leave |
| C9 | Doors of civic halls and shops | `shmsHall.js:17 door 3.6 x 3.4`, `townHall.js:51 3.4 x 3.3`, `city2.js` gap 3.2, ceilings `city2.js:80 CEIL = 4.6`, hall ceiling 7.6 | **3.4 m door = 1.94 H** | 2.1-2.4 door = 1.2-1.4 H | 0.6 | stylised, intentionally | **do not rescale** (listed below) |
| C10 | Village hut door / farm door | `railwayBuild.js:132` 1.0 x 1.8 (hut r 1.95); `farms.js:64` 1.1 x 2.0 | 1.8 m door for a 1.75 m person (clearance 5 cm) | 2.0 | x1.1 | LOW | raise hut door to 2.0 (the hut GLB is 3.77 high, fine): edit the `B.box(..., 1.0, 1.8,` in `railwayBuild.js:132,138` to `1.0, 2.0` and `y + 0.9 -> y + 1.0` |
| C11 | Storey height / windows | `city.js:115` 14.4 m per 4 floors = **3.6 m**, pane 2.0 x 2.1 | | 3.0-3.5 | 1.05 | none | leave |

## D) Props (props.glb, measured with accessor boxes)

| Prop | Measured | Real | Factor | Verdict |
|---|---|---|---|---|
| lamp (city arm lamp) | 6.16 m high, arm 1.6 (scaled by `h/6` in `props.js:13`; most uses `h: 6`, bridge lamps 5.5, footbridge 4.4) | 8-10 m (road), 5-6 on foot-bridge/side streets | 1.4-1.6 for roads | **LOW-MED: street lamps look short** (3.4 persons, real 5). Change the `h: 6` calls to **8.0** (they are all in `city.js:318`, `props` calls; arm 1.2 -> 1.6): `lamp(... { h: 6, arm: 1.2 })`. Side effects: lamp-pool light heights (`glow.lamps y`), `lampPool.js` range 16, shadows, colliders. The lamp light `intensity 70, range 16` may need +25 % |
| park lamp | 3.79 m (`h 3-4.4`) | 3.5-4.5 | 1.0 | correct |
| lamp2 (median) | 8.70 m, arm span 5.6 | 9-10 | 1.07 | ok |
| mast (floodlight) | 11.0 m | 10-12 | 1.0 | correct |
| bench | 1.8 x 0.54 x 0.97 (seat 0.45) | 1.8 x 0.5 x 0.9 | 1.0 | correct |
| jersey barrier | 2.92 x 0.55 x 0.80 | 3.0 x 0.6 x 0.8 | 1.0 | correct |
| container | 6.17 x 2.44 x 2.43 | 6.06 x 2.44 x 2.59 | 1.0 (H x1.06) | correct |
| traffic cone (dynamic) | 0.6 high, r 0.17 (`dynamics.js:29`) | 0.7 | 1.17 | LOW: cones read small beside the jeep; set `ConeGeometry(0.19, 0.7)` and collider 0.35 |
| barrel | 1.0 high x 0.6 dia | 0.88 x 0.58 | 0.9 | ok |
| crate | s (unit) | | | unmeasured (variable) |
| city small tree | 5.1 m (trunk 2.4 + two spheres) | 5-8 | 1.2 | ok; jungle trees 7-19 m, trunk r 0.3-0.5 fine |
| village well | 1.33 x 2.50 x 2.01 | 1.2 x 2.2 | 1.0 | ok |

## E) Buildings / world

| Item | Current | Real | Verdict |
|---|---|---|---|
| City storeys | 3.6 m, buildings 10-26 m (+ tall to 50) | 3.0-3.5 | fine |
| Ground-floor ceilings | `city2.js CEIL 4.6`, halls 7.6 | 3.0-4.0 / 6 | stylised |
| Houses / huts | hut r 2.37, H 3.77; farmhouse 7 x 6 x 3.2 + roof, door 1.1 x 2.0 | hut 4.5 x 3 | fine |
| Excavator pit | dig `STAND 6.2` (jcbArm.js), pit/heap scale `0.35-1.1` | JCB 3CX reach 5.5-6 m; with C-scale 1.31 the machine reach is 7 m+ | follow A1: re-check the heap radius `excavator.js:175,187` |
| Construction yard | containers true size, jersey true size, cone 0.6 | | fine |
| Rocks, willow, trees GLB | `willow.glb` 16 x 13 x 16 file units, tree GLBs switched off (`jungle.js:76`) | | not measurable (not used) |
| Sidewalks | 2.4 | 1.5-2.5 | fine |

## F) Aircraft / train / boats / rig

| Item | Where | Current | Real | Factor | Verdict |
|---|---|---|---|---|---|
| Train **coach** | `train.js:20 TRAIN.coach 15`, `train_coach.glb` 15.0 x 2.90 x 3.54 | 15 | 21-23 x 3.2 x 4.0 | L x1.4, W x1.10, H x1.13 | **MED: short coaches** (`rail_station_day.png`: the carriage is only 1.5 platform widths long). Raise `TRAIN.coach` to **20** and re-export the GLB at 20 m (or scale z x1.33). Check: `DOOR_AT [-4.6, 4.6]` -> [-6.3, 6.3], window rows `z [-6,-3.3,3.3,6]`, the platform length `st.half`, the train length L (see `train.js:21`) and the station dwell stopping marks `rail`, tunnels, bridge clear 5.8 m |
| Train **engine** | `TRAIN.engine 12`, `train_engine.glb` 12.0 x 2.75 x 3.43 | 12 | 17-19 | x1.5 | MED: set to **16** (same re-export) |
| Bogie / wheels | r 0.5 | 0.46 | 1.0 | ok |
| Bus | not in SPECS (no bus model found) | | | unmeasured |
| Helicopter (light) | `SPECS.heli len 9`, cabin 1.9 W x 1.5 H | R44 9 x 1.3 | 1.0 | ok |
| Cargo heli | `len 22 wid 7` | Chinook 30 (rotor span) / 15.5 fuselage | fuselage x0.7 | stylised, fits the 36 m helideck: keep |
| plane2 (twin seat) | `len 8.4 wid 10`, high wing 10 x 1.6, cabin 1.3 x 1.5 | C172 8.3 x 11 | 1.0 | correct |
| plane6 | `len 11.6 wid 14` (builder says 11.2) | Seneca 8.7 x 11.9 / King Air 10.8 x 16.6 | 1.0 | correct |
| Runway | `map2Airbase.js` 1500 x **46 m**, taxiway, 3 hangars 58 x 44 x (wall 8 + arch 5.5 = 13.5 high), open doors 20 x 7.6 | GA runway 18-30 wide; hangar 25-30 x 20 | runway x1.5-2.5 | stylised: planes look small on it, but keeps landings forgiving: **do not rescale** |
| Helipad (rig) | `RIG.helideck 36 x 36` for a 9-22 m heli | 20-30 | 1.2 | ok |
| Boat | `vehicleModels.js boat` 2.3 x 6.6 (cabin 2.0) | 6-7 x 2.3 | 1.0 | correct |
| Oil rig deck | 84 x 84, deck 19.5 m above sea (`map2Rig.js:21`), pier walkway 8 m, ramp 1:4.4 (13 deg) | deck 20-30 high | 1.0 | fine; ramp steeper than the 15 % limit used elsewhere (`bridgeProfile.js GRADE.footMax .15`), 23 % grade: check walkability only |
| Dive base | not measured | | | unmeasured |

## Top 15 (first to rescale = biggest visual win / least breakage)

1. **JCB LENGTH 5.8 -> 7.6** (`survey/jcbModel.js:12`): fixes width 1.55 -> 2.0, height 2.4 -> 3.1, wheels 0.92 -> 1.2. One constant. Check dig reach/STAND, yard spacing.
2. Unify the GMC: `vehicleGlb.js:17 ptruck length 5.2 -> 5.9` and `SPECS.ptruck.len 5.2 -> 5.9`.
3. Mining Truck `vehicles.js:382` 8.5 -> **10.5** and `SPECS.pickup.len` 8.5 -> 10.5 (needs traffic spacing re-test).
4. `SPECS.taxi.len` 4.6 -> 4.9 (one number).
5. Train coach 15 -> 20 m and engine 12 -> 16 m (`train.js:20` + re-export of the 2 GLBs, DOOR_AT, window z rows).
6. Platform height 0.5 -> 0.65 (max safe for `stepHeight 0.7`) in `railwayBuild.js:17`; 0.8 needs a ramp.
7. Street lamps `h: 6 -> 8` (city arm lamp, `props.js` callers in `city.js:318`, `map2*`), bridge lamp 5.5 -> 7 (`roads.js:131`).
8. Bridge parapet 0.95 -> 1.1 (`roads.js:84-97`) (width itself already 11 m).
9. Optional global +12 % for all cars (B1) if the user wants "bigger cars"; touch all `length` constants + SPECS together.
10. Traffic cone 0.6 -> 0.7 (`dynamics.js:29,40`).
11. Hut door 1.8 -> 2.0 (`railwayBuild.js:132`).
12. Site truck: keep, but make its stand-in `vehicleModels.js sitetruck` 8.0 -> 6.5 so the pop at load disappears.
13. Pickup stand-in (`vehicleModels.js pickup`) 4.7 -> 8.5 or hide it until loaded.
14. Tuk-tuk canopy 2.1 -> 1.8 (`vehicleModels.js tuktuk` canopy y 2.07/2.0).
15. `RIVER_BRIDGE_W` 11 -> 12.5 only if bridges must look "wider than the road".

## Do NOT rescale (stylised size is better for gameplay)

- **Character vs doors / hall doors (3.4 x 3.4, ceilings 4.6 / 7.6)**: 1.94 H doors give room for the 3rd-person camera at 1.55 m + hat + the pickaxe swing and avoid camera clipping; shrinking them breaks the interiors, exit signs, light panels, colliders (`shmsHall.js`, `townHall.js`, `city2.js`).
- **City streets 6 m / avenue 12 m / sidewalk 2.4 m**: wide enough that 4.9-8.5 m vehicles turn at the 36 m block spacing with `turn 1.1-1.9`; a more realistic 7 m changes every footprint and the road atlas.
- **Highway/expressway lanes (3.6-3.9 m) and bridge deck 11 m**: already real; widening hurts the 46 m bridge budget and the ramp profile `bridgeProfile.js`.
- **Runway 46 m, hangars 58 x 44, helideck 36 m, rig deck 84 m**: generous, forgiving for gamepad/keyboard landings.
- **Footbridge 4.4 m**: players only, fits 2-3 people and the NPC flow.
- **Player height 1.75 / capsule 1.8 / step 0.7**: the physical base of everything; change cars, not the player.
- **Car widths** (jeep 1.87, taxi 1.97, sedan 1.8): they are real; a 12 % bump (B1) is the only acceptable change.
- **Containers, jersey, bench, park/median/mast lamps**: already 1:1.
- **Cargo helicopter 22 m, planes 8.4 / 11.6 m**: stylised but in proportion to their hangar doors and the flight envelope.

## Not measurable here

- Dive base, bus (no model found), crate/pile variable sizes, `willow.glb` real scale (unused), the NPC fleet's real GLB wheels radius (only for JCB and cars).
- GMC width is a PCA estimate (0.43 w/L) and may include mirrors.
- Exact in-engine bounding boxes need running the game; numbers above come from the GLB data + the fit code, so they are what `Box3` will report to +-2 %.

Count: 9 vehicle mismatches (A1-A9), 3 character-ratio findings (B), 6 infrastructure (C1, C3, C7, C8, C10, C5), 3 prop items (lamp, cone, barrel), 3 train/aircraft items = **~24 items, 15 recommended changes**.

## Round 2 done (infrastructure / props)

- Street lamps 6 -> 8 m (city.js x2, city2.js x4; `lamp()` default h 8); bridge lamps 5.5 -> 7 (roads.js, city.js highway). Lamp model now scales uniformly in x/y (`h/6`), z by arm length; pool y = head height. Verify: lamp heads vs. road width, night glow at new height.
- Bridge/viaduct parapets 0.95 -> 1.1 m (roads.js, structures.js ramps + makeViaduct), footbridge rail posts 1.0 -> 1.1, colliders raised to match. Verify: walking/driving bridge ramps, no clipping at the rail.
- Station platform 0.5 -> 0.65 m (railwayBuild.js PLATFORM.height; benches, lamps, foot blocks lifted 0.15). Verify: boarding/stepping onto the platform (max safe is 0.7), passengers' feet.
- Traffic cone 0.6 -> 0.7 m (dynamics.js geometry r 0.2, collider half 0.35).
- Village hut door 1.8 -> 2.0 m (railwayBuild.js, both hut variants). Verify: door vs. hut wall height.
- Test: tests/unit/infraScale.test.js.

## Round 1 done (vehicles)
- `survey/jcbModel.js` LENGTH 5.8 -> 7.6 (uniform; ~2.0 W x 3.1 H, wheels ~1.2). STAND 6.2 left in jcbArm/excavator/plan (ats.test pins 6.2; `shift = STAND - reach` adapts to the longer reach).
- Excavator colliders `addBox(1.9, 2.6, y+3.2)` -> `(2.5, 3.4, y+4.2)` in `world/construction.js` (x2) and `gameplay/ats.js` (x2). `lightExcavator`: lamp y+4.2 -> y+5.5, pool offset 3.2 -> 4.2, radius 6.5 -> 8. Yard spacing (10-12 m) kept: fits 7.6 m machines. (The low-poly beacon/work-light bar are hidden once the JCB installs; unchanged.)
- `agents/vehicleGlb.js` ptruck length 5.2 -> 5.9; `drive.js` SPECS.ptruck.len 5.2 -> 5.9, taxi 4.6 -> 4.9, pickup 8.5 -> 10.5; `vehicles.js` loadTruck length 8.5 -> 10.5.
- `vehicleLights.js` ROAD_LAYOUT_GLB: ptruck = gmc layout (f 2.62 -> 2.97 ...); pickup f/r 4.27 -> 5.27, hw .85 -> 1.05, thw .95 -> 1.17, hy 1.05 -> 1.3, ty 1.1 -> 1.36; tuktuk roof sprite y 1.85 -> 1.65.
- `vehicleModels.js`: sitetruck stand-in 8.0 -> 6.5 m, pickup stand-in 4.7 -> ~8.6 m (wider, taller, r 0.55 wheels), tuktuk canopy y 2.07/2.0 -> 1.8/1.73 (posts shortened). Fleet GMC stand-in now uses the `ptruck` model (`vehicles.js:35`) so it is not 8.5 m.
- safety/collide/fleet/brain only read `spec.len`, no edits. Test: `tests/unit/vehicleScale.test.js`.
- Verify visually: JCB parks/digs without clipping the pit or neighbours; JCB vs jeep width; mining truck 10.5 m on 3.6 m lanes and at turns; GMC fleet vs player pickup; headlights on the mining truck; no pop when GLBs load.
