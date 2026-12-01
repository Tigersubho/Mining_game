# Suggestions: low-resolution models and textures to replace the plain low-poly parts

Status: PLAN ONLY. Nothing has been downloaded or changed. Say "start suggestions.md" and I will begin with phase 1.

## Why this, and what it must not break
- The world is built from vertex-coloured boxes and cylinders merged into a few big meshes (`Batch`). That is cheap for the CPU, but it looks flat and samey. A few real textures and a handful of better models would lift the look a lot.
- The game is **CPU / draw-call bound** (Task Manager shows an idle GPU). So every new asset must be *instanced or merged*, never added as hundreds of separate meshes. Textured parts need a **texture atlas or a texture array**, otherwise each material adds a draw call.
- Keep the art direction: stylised low-res, not photo-realistic. Mixed styles (a photoreal car next to a flat box house) look worse than the current consistent look.
- Size budget: the models folder is already 88 MB. New assets must be small (target: total added under 10 MB, no single file over 1 MB, textures 512 px, 1024 px only for hero items).

## Where to get assets (free, safe licences)
Only take **CC0 / public domain** (no credit needed) or CC-BY (credit in a `CREDITS.md`). Never take "personal use only" or unclear licences.
- **Kenney.nl** (CC0): hundreds of low-poly vehicles, road pieces, city props, nature, signs. Same stylised look as the game. Best first source.
- **Quaternius** (CC0): low-poly cars, trees, rocks, characters, buildings.
- **Poly Haven** (CC0): textures (asphalt, gravel, concrete, dirt, rock) and a few models. Download at 1k, convert to 512.
- **ambientCG** (CC0): tileable PBR textures: asphalt with cracks, pavement, soil, sand, grass.
- **Sketchfab** (filter: downloadable + CC0 / CC-BY, under 20k triangles): street lamps, extra cars. Check each licence by hand.
I will download only after you say go, and I will keep a `CREDITS.md` with the source URL and licence of every file.

## Phase 1: roads (biggest visual win, almost free in cost)
1. Tileable textures: asphalt (clean + worn), lane markings strip, sidewalk/paving, gravel/dirt road, concrete, kerb. 512 px each, in ONE atlas image (`public/textures/roads_atlas.png`) with a small JSON of UV rects.
2. Use them through the existing road builders (`roads.js`, `roadDress.js`, `map2Roads.js`): switch the road material from vertex colour to a textured material with UVs in world metres (so a 10 m strip repeats every 10 m). Lane markings stay as separate thin decals or part of the atlas.
3. Add a normal-map-free "wet at night" trick: raise road roughness/darker colour at evening and night; works with the new lamp pools.
4. Test: road tile seams (no stretching on curves), highway in Map 2, City 1/2 streets. Check the draw-call count (`renderer.info.render.calls`) before and after; it must not grow by more than a few calls.

## Phase 2: terrain and ground
1. Terrain splat: grass, dirt, rock, sand textures blended by the existing colour layers (slope, height, biome). One shader change in `terrainMesh.js` (a 4-texture blend with triplanar for cliffs). Cheap on the GPU, no extra draw calls.
2. Same idea for Map 2 mesas/canyon (red rock texture) and the beach (sand, wet sand near the water line).
3. Keep the current vertex colours as a tint, so the day/evening/night grading and the slope warming still work.

## Phase 3: street lights and props (instanced)
1. Replace the box-and-cylinder lamp posts with 2-3 low-poly lamp models (street lamp, highway arm lamp, park lamp, floodlight mast). Instance them (`InstancedMesh`) at the positions the lamp pool already knows (`ctx.lamps`); the glow, pool and light logic stay as they are.
2. Same for: traffic cones, jersey barriers, bollards, road signs (use a sign atlas), bins, benches, fire hydrants, bus shelters, containers. Kenney's city/road kits cover almost all of it.
3. Budget: each prop type = 1 instanced draw call for the whole map.

## Phase 4: vehicles
1. Keep the current GLB vehicles that work (taxi, jeep, pickup, gmc, jcb, truck, sub). Compress them first (see "Model compression" below).
2. Add 6-8 more low-poly cars/vans/buses/trucks (Kenney / Quaternius) so traffic is less repetitive. Each needs the same rig contract `vehicleGlb.js` expects (named wheel nodes, `yaw` fix, light anchors for `vehicleLights.js`). I would write one small import helper that checks every new model: scale, forward axis, wheel names.
3. Recolour variants through a per-instance colour (instance colour or a body-material tint), so 8 models look like 30 cars.

## Phase 5: buildings
1. Facade textures (brick, concrete, glass curtain wall, plaster) in an atlas, applied to the existing building boxes through UVs. The window shader already makes lit windows; keep it, put the facade texture under it.
2. Roof textures (tiles, metal, flat gravel) and a few "hero" prefab buildings (shops, a petrol station, a warehouse) for variety.

## Phase 6: nature
1. A few low-poly trees (palm, pine, broadleaf), bushes, rocks and reeds, instanced, replacing the single tree shape. Keep the foliage grade and wind shader (they work on any material that goes through `foliage.js`).
2. Rock outcrops and boulders (Poly Haven / Quaternius) to dress the Map 2 canyons.

## Model compression (the thing started now, and part of every phase)
- Pipeline with `gltf-transform` (already used): `weld -> simplify (ratio 0.5, small error) -> resize textures (2048 max for car bodies, 1024 elsewhere) -> quantize -> dedup -> prune`. No Draco or meshopt compression until the loader has the decoders (`DRACOLoader` / `MeshoptDecoder`): that would be a small change in `vehicleGlb.js` and gives another 30-50%.
- Keep originals in a git-ignored folder (`models_original/`), ship only the reduced versions. Check each reduced model by eye (wheels, lights, doors) before replacing.
- Longer term: KTX2/Basis texture compression (GPU-compressed textures, 4-8x less memory) needs the `KTX2Loader` and the Basis transcoder files: worthwhile if texture memory becomes a problem on weak machines.

## Process and checks for every phase
1. Download only CC0/CC-BY, add `CREDITS.md`.
2. Convert and compress in a script (`scripts/assets/*.mjs`) so it can be repeated; never hand-edit the shipped files.
3. Integrate behind a quality flag where it costs GPU (low quality keeps the flat look).
4. Measure: draw calls, triangles, texture memory, load time, `?perf` frame times on the Intel GPU, before and after.
5. Screenshot the same spots in day / evening / night (the GPU headless browser makes this fast) and compare.
6. One phase at a time, each in its own change so it can be reverted.

## Risks
- Textures add memory and load time: keep atlases small and lazy-load Map 2 assets when the tunnel is entered.
- Mixed art styles: choose ONE source family (Kenney first) for props and vehicles.
- Licence mistakes: only CC0/CC-BY, record the source for every file.
- Draw-call growth: the main technical risk; instancing and atlases are mandatory.
- Time: phase 1 (roads) about half a day of agent work; phases 2-3 about a day each; phases 4-6 about two days together, plus your review rounds.

## Suggested order
Roads -> terrain splat -> street lights/props -> extra vehicles -> building facades -> trees/rocks. Stop after any phase if the look is good enough or the frame time suffers.
