# Credits

## Road textures (`public/textures/roads_atlas.jpg`, built by `scripts/assets/make_road_atlas.mjs`)
Colour maps (1K-JPG) from ambientCG, licence CC0 1.0 (public domain, https://docs.ambientcg.com/license/). Downscaled to 496 px, partly desaturated, packed into one atlas.

| Cell | Asset | URL |
|---|---|---|
| asphalt | Asphalt031 | https://ambientcg.com/view?id=Asphalt031 |
| asphaltWorn | Asphalt026C | https://ambientcg.com/view?id=Asphalt026C |
| gravel | Gravel023 | https://ambientcg.com/view?id=Gravel023 |
| dirt | Ground037 | https://ambientcg.com/view?id=Ground037 |
| concrete | Concrete034 | https://ambientcg.com/view?id=Concrete034 |
| kerb | Concrete026 | https://ambientcg.com/view?id=Concrete026 |
| paving | PavingStones132 | https://ambientcg.com/view?id=PavingStones132 |
| cobble | PavingStones070 | https://ambientcg.com/view?id=PavingStones070 |

## Terrain ground textures (`public/textures/ground_atlas.jpg`, built by `scripts/assets/make_ground_atlas.mjs`)
Colour maps (1K-JPG) from ambientCG, licence CC0 1.0 (public domain, https://docs.ambientcg.com/license/). Downscaled to 496 px, partly desaturated, packed into one 1024 px atlas (used as a detail layer on the terrain, tinted by the vertex colours).

| Cell | Asset | URL |
|---|---|---|
| grass | Grass004 | https://ambientcg.com/view?id=Grass004 |
| dirt | Ground048 | https://ambientcg.com/view?id=Ground048 |
| rock | Rock030 | https://ambientcg.com/view?id=Rock030 |
| sand | Ground080 | https://ambientcg.com/view?id=Ground080 |

## Safari jeep (`public/models/jeep.glb`)
"soviet military off-road vehicle" (low-poly olive 4x4) by Artie31 (Artyom Shebunin), OpenGameArt.org, licence CC0 1.0 (public domain). https://opengameart.org/content/soviet-military-off-road-vehicle
Converted from the FBX to GLB (vertex-welded, wheels split into Wheel_FL/FR/RL/RR meshes, scaled to 3.9 m, materials recoloured/tidied); no attribution required, credited anyway.

## Site truck (`public/models/sitetruck.glb`)
"Dump truck" (low-poly yellow haul / dump truck) by jeremy, via Poly Pizza, licence CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/). https://poly.pizza/m/1BpGYg14QGD
Modified: the single mesh was split into body parts and four separate Wheel_FL/FR/RL/RR meshes (tyre + hub, vertex-coloured) so the wheels spin and steer, turned to nose +z, scaled to 6.5 m (body 20 % narrower), re-coloured to construction yellow (#f2b705) with dark tyres, lamp meshes renamed Lamp_Head/Tail/Turn. About 2.9k triangles, 151 KB, no textures. It is the fleet vehicle `sitetruck` that drives the construction route (rigged by `agents/vehicleGlb.js`).
Previously (kept as a note, not used any more): Quaternius "Truck" (CC0) via Poly Pizza, https://poly.pizza/m/cXw6oiFtZ8; backup of that file in `models_original/sitetruck_quaternius.glb`.

## Train (`public/models/train_engine.glb`, `train_coach.glb`, built by `scripts/assets/make_train_models.mjs`)
- Engine: "Cargo Train Front" by Quaternius, via Poly Pizza, CC0 1.0. https://poly.pizza/m/CdAKX30G6x (https://quaternius.com). Recoloured (blue / orange), scaled to 12 m, nose +z, baked to one vertex-coloured mesh (211 KB) with its windows and lamps in a separate `lit` mesh.
- Coach: "Locomotive Passenger Carriage" by Quaternius, CC0 1.0. https://poly.pizza/m/woQPFlzPHM. Two bodies joined and scaled to one 15 m coach, recoloured (142 KB). The doors at DOOR_AT and the rear lamps are added in code (agents/train.js).

## Village models (`village_hut.glb`, `village_well.glb`, built by `scripts/assets/make_village_models.mjs`)
- Hut: "Hut" by Jarlan Perez, via Poly Pizza, CC-BY 4.0 (credit required). https://poly.pizza/m/3OlnbRfwPLc. Recoloured and scaled to a 3.8 m round hut (28 KB). Used by the Jungle Village.
- Well: "Well" by Quaternius, CC0 1.0. https://poly.pizza/m/QlqncKYxXb (41 KB). Used by the Jungle Village and both Map 2 villages.

## Railway track textures
No new files: the ballast, platforms, bridge decks and tunnel faces reuse the road atlas cells (Gravel023, PavingStones132, Concrete034, PavingStones070 from ambientCG, CC0; see the road table above).

## Street furniture (`public/models/props.glb`, built by `scripts/assets/make_props.mjs`)
Original low-poly models authored from primitives by the script (no third-party asset), released CC0 1.0: city arm lamp, park lamp, median double-arm lamp, floodlight mast, bench, jersey barrier, shipping container (about 215 KB, 1 file, vertex colours, 52 to 620 triangles each). Drawn as instanced meshes by `src/engine/world/propInstances.js`.

## Surveyor player skin (`public/models/surveyor.glb`)
"Surveyor" by Polyfork (https://polyfork.dev/asset/surveyor-82e5c7), licence CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Credit line: "Surveyor by Polyfork (https://polyfork.dev/asset/surveyor-82e5c7), CC BY 4.0". Downloaded from https://polyfork.dev/cdn/surveyor-82e5c7.glb (Mixamo bone names, clips Idle / Walk / Run, its own vertex-coloured clothes).
Used as downloaded; the game scales it to 1.75 m (the `surveyor` entry of MODELS in `src/engine/player/riggedCharacter.js`). Outfit choices do not recolour it.

## More Polyfork characters (`public/models/baggage.glb`, `engineer.glb`, `erector.glb`, `site_manager.glb`)
All CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), downloaded as is from https://polyfork.dev/cdn/<id>.glb (same Mixamo rig; hand props hidden in code, see `MODELS` in `src/engine/player/riggedCharacter.js`). `baggage.glb` ships without clips: the game borrows the Surveyor's Idle / Walk / Run.
- Baggage Handler by Polyfork (https://polyfork.dev/asset/baggage-handler-0823f5), CC BY 4.0 (skin)
- Aircraft Maintenance Engineer by Polyfork (https://polyfork.dev/asset/aircraft-maintenance-engineer-8bd28d), CC BY 4.0 (skin)
- Steel Erector by Polyfork (https://polyfork.dev/asset/steel-erector-124bef), CC BY 4.0 (skin)
- Site Manager by Polyfork (https://polyfork.dev/asset/site-manager-d60b95), CC BY 4.0 (NPC Ravi, not a skin)

Removed: the Quaternius female / male player skins (hero.glb, hero_m.glb, now in the git-ignored `models_original/`).

## Casino parked cars (`public/models/luxury/`, see manifest.json)

Parked luxury cars in `public/models/luxury/` (see manifest.json). All from Polyfork, licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); downloaded as is from https://polyfork.dev/cdn/<id>.glb. Vertex colours of some were recoloured by us (modification).

- Wedge-coupe-80s by Polyfork (https://polyfork.dev/asset/wedge-coupe-80s-9f8b5e), CC BY 4.0  (files: lambo_1.glb, lambo_2.glb)
- GT3 Gymkhana Car by Polyfork (https://polyfork.dev/asset/model-of-a-gt3-32b70d), CC BY 4.0  (files: ferrari_1.glb, ferrari_2.glb)
- Stretch Limousine by Polyfork (https://polyfork.dev/asset/stretch-limousine-284b73), CC BY 4.0  (files: limo.glb)
- Family Crossover SUV by Polyfork (https://polyfork.dev/asset/family-crossover-suv-42027f), CC BY 4.0  (files: suv.glb)
- Convertible-60s by Polyfork (https://polyfork.dev/asset/convertible-60s-b76f89), CC BY 4.0  (files: convertible_1.glb)
- Jackpot Prize Convertible by Polyfork (https://polyfork.dev/asset/jackpot-prize-convertible-81bca8), CC BY 4.0  (files: convertible_2.glb)
- Town Car by Polyfork (https://polyfork.dev/asset/town-car-56eeb6), CC BY 4.0  (files: sedan.glb)

## Casino showgirls (`public/models/showgirl.glb`)
"Showgirl" by Polyfork, licence CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). https://polyfork.dev/asset/showgirl-5bfa7a
Downloaded as is from https://polyfork.dev/dl/showgirl-5bfa7a.glb?clip=Dance (model and clothing unchanged). Its `Dance` and `Idle` clips are from the Universal Animation Library by Quaternius (https://quaternius.com), CC0 1.0, retargeted by Polyfork. At load time `agents/glbDancer.js` re-solves their legs so the feet stay planted, takes out some of the forward stoop, and adds four dance clips keyframed by us (sway, present, bras, hips).

## Audio

No audio files are shipped and nothing is downloaded or copied from any game (including Minecraft). Every sound is synthesised at run time with the Web Audio API:
engines (src/engine/engineSound.js), helicopter / propeller / drone / boat hull (src/engine/audio/vehicleSound.js), footsteps and splashes (src/engine/audio/footsteps.js),
ambience and music (src/engine/audio.js). Licence: same as the project; no third-party attribution is required.

Round 2: real samples were looked for again (Kenney starter-kit repos on GitHub, CC0). They only hold one generic walking.ogg / land.ogg each, with no per-surface or splash clips, so none were used. Still no files shipped (0 bytes).

Measurements: scripts/audioMeasure.mjs renders every voice offline and writes tests/unit/audioMeasured.json (needs node-web-audio-api installed outside the repo: AUDIO_NWA=<path> node scripts/audioMeasure.mjs).
