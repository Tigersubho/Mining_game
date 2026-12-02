# ROCKY QA - Golden River Casino walkthrough

Tester persona: ROCKY, paying casino-goer. Build tested: `out/` built 2026-12-02 16:56. Screenshots in `out/casino_qa/`. Scripts: `tests/uat/rocky_*.mjs`.

**Important build note:** while this run was going, `src/engine/gameplay/casino/core.js`, `wallet.js`, `index.js`, `Hud.jsx`, `player.js`, `casinoCars.js`, `ats.js` were edited (17:06-17:07), AFTER the build. The cashier / chips / `[I]` wiring in `core.js` is NOT in the tested build (its strings are absent from `out/_next`). Findings about money and `[I]` describe the build; they need a re-test after the next build.

Tags: BROKEN (bug) / MISSING / UGLY / NICE. Severity: blocker / major / minor.

## Verdict (Rocky)
"I drove up in my best mood and a full thirst. I can sit on nearly anything and spend money on none of it." In the tested build there is no way to cash in, bet, spin, drink, pay for a dance or valet a car.

## Top 15, ranked
| # | Tag, severity | Finding | Where (world x,y,z) | Screenshot (out/casino_qa/) |
|---|---|---|---|---|
| 1 | MISSING blocker | No cashier / chips / wallet UI: [I] does nothing, no CASHIER sign | (877,12.2,-36) | 43-cashier-clerk-side |
| 2 | MISSING blocker | No playable roulette, blackjack, poker or slots | (886,12.2,9..36), (934,12.2,-42) | 22-blackjack-seated-I, 34-slot-side |
| 3 | MISSING blocker | No bar order / drink, no paid dance, no valet flow | (916,12.2,67), (889,19.7,-57), (856,12.2,-4) | 30-bar-I, 54-booth-seated, 92-valet-I |
| 4 | UGLY/BROKEN major | Interior is black-on-black; at night the gaming hall is nearly invisible | all floors | 16-door-C-inside, 80-night-inside |
| 5 | BROKEN major | All parked cars and the limo render pure black (source fix is newer than build) | forecourt, car park | 07-forecourt-cars, 72-carpark-aisle |
| 6 | BROKEN major | Seating poses: table stools 0.95 m from table, legs straight out into pedestals/cabinets; bar stool 0.78 m vs seatH 0.5, seat pokes through torso | (886,12.2,9), (912,12.9,74) | 26-players-side, 33-bar-drinkers |
| 7 | BROKEN major | Walking guards/waitresses/gamblers pass through columns (8 walkers in 60 s) | e.g. (930,12.2,55) | 61-npc-in-column |
| 8 | BROKEN major | No railings on stair openings; you fall in | (884,19.6,-22), (873,12.2,-7.5) | 47-stairwell-fall, 76-stairP-side |
| 9 | BROKEN major | Lounge sofa and its guest hang over stair-B opening | (888,19.6,52) | 63-sofa-over-stairs |
| 10 | BROKEN major | City 2 drawn through the closed building: ~2660 calls / 1.8M tris vs ~200 / 0.4M, frame time about 2x | floor facing -x, (915,12.2,-4) | 19-lobby-back, 45-cashier-front |
| 11 | BROKEN major | Chase camera clips: canopy fills screen gold/magenta at the doors; seated at a slot Rocky's head fills the view | (856,12.2,-4), (934,12.2,-42) | 92-valet-I, 40-slot-seated |
| 12 | BROKEN major | Side cornice and neon bands centred on z=0, not building centre: float 17 m past the front, 17 m short at back | facade sides | 14-side-hill, 15-aerial-top |
| 13 | BROKEN major | Limo parked across the centre door blocks the walk in; valets stand inside the lobby with no desk | (849,12.2,10), (859,12.2,-4) | 06-dropoff, 94-valet-closeup |
| 14 | MISSING major | Restaurant empty; 3 of 4 poker tables dead; club has no crowd; high-limit has no sign/rope/limits | (867,12.2,56), (886,12.2,22) | 96-restaurant, 23-poker-table, 56-club-wide |
| 15 | UGLY major | Blown-out white forecourt, stair-like ramp, portal that looks shut, flat grey car park, HUD zone says "Construction Site" | exterior | 05-ramp-top, 03-ramp-bottom, 70-portal-approach, 74-carpark-wide |

## Rocky liked
1. The exterior at night and the big, readable, un-mirrored GOLDEN RIVER CASINO sign (79-night-exterior, 08-forecourt-front).
2. The nightclub: animated rainbow floor, four showgirls with poles, DJ (51-club-dancefloor, 52-stage).
3. Getting around just works: front door, stairs, car park, ramp on foot and by truck; SIT / STAND UP on key 1 at tables, bar, slots, booth, lounge; staff name tags.

## Raw findings (appended as I go)

### 1. Arrival and forecourt (script rocky_01_arrive)
- [BROKEN/UGLY, major] All parked luxury cars and the drop-off limo render pure black: no paint, glass, chrome or wheels distinguishable. World about (820-870, 12.2, -10..30). `07-forecourt-cars.png`, `08-forecourt-front.png`, `06-dropoff.png`. Expect: shiny coloured supercars.
- [UGLY, major] Forecourt deck is flat blown-out white (reads as snow): no texture, joints or kerbs; the painted bay lines are white on white and vanish. `05-ramp-top.png`, `07-forecourt-cars.png`.
- [BROKEN, minor] Fountain (world 835, 12.2, 60) shows no water: water disc top (GR+0.65) is inside the solid basin cylinder (top GR+0.7) in `src/engine/world/casino.js` forecourt block. Just a white puck with a post. `11-fountain.png`. Expect: water, spray, light.
- [UGLY, major] Car ramp (world 759..813, -34) is a visible staircase of flat slabs with black gaps, not a smooth road; no lane paint, no sign "Casino entrance". `03-ramp-bottom.png`, `04-ramp-mid.png`.
- [BROKEN, major] Drop-off limo (world about 849, 12.2, 10) is parked straight across the front-centre door: walking from the forecourt to the door gets stuck against it (`walkTo` stuck at x=847.5). `06-dropoff.png`. Expect: clear path from kerb to door.
- [MISSING, minor] HUD ZONE reads "Construction Site" on the whole casino site; never says Golden River Casino. `05-ramp-top.png`.
- [UGLY, minor] Underside of porte-cochere is one solid magenta slab that fills the top of the chase camera. `06-dropoff.png`.
- [UGLY, minor] Facade windows are flat opaque olive rectangles; front "doors" are bare holes (no doors, glass, red carpet, ropes, steps). `08-forecourt-front.png`, `09-doorman.png`.
- [UGLY, minor] Palms are flat green discs on sticks. `07-forecourt-cars.png`.
- [LIKED] Big facade sign is huge, readable, not mirrored (`08-forecourt-front.png`). Doorman in top hat stands facing out by the centre door (`09-doorman.png`).
- perf: forecourt frame 282 draw calls, 502k tris (renderer.info).

### 2. Approach and front doors (rocky_02_doors)
- [BROKEN, major] Side-wall gold cornice and magenta/cyan neon bands are centred on local z=0 instead of the building centre (z=-17): they stick out ~17 m past the front facade as floating beams over the forecourt and stop ~17 m short at the back. `casino.js` facade block `box(B0.x0, 0, 1.0, 91, ...)` and the side `G.box(...pos(B0.x0 - 0.34, 0, y), ...)`. World about (840..857, 12..28, -61 and 81). `14-side-hill.png`, `15-aerial-top.png`, `13-road-gap.png`.
- [MISSING, minor] Between ring road and podium is bare sand: no drive loop, kerbs, landscaping or lights; the ramp and car-park road are two disconnected stubs. `12-aerial-approach.png`.
- Ramp walk-up with W+Shift is smooth (y 8.65 to 12.25), no snag.
- Front-C door: walks in cleanly once you get around the limo. Doors W/E (world z=-2 / 22) lead straight into a blank black wall at x=876.4 with no sign or direction to the 18 m opening in the middle. `16-door-W-inside.png`.
- [BROKEN, minor] Cyan neon strip in the lobby runs across all three door openings at head height, and the pixel "GOLDEN RIVER" logo (no "CASINO") rests on the door lintels. `19-lobby-back.png` (world ~857, 15.5, 10).
- [UGLY, minor] "Planters" are bare white slabs lying on the carpet INSIDE the building (local z=25.5 is inside the facade z=28). `18-lobby-wide.png`, `19-lobby-back.png`.
- [UGLY, major] Interior is a black box: black ceiling, black columns, black walls, one flat maroon carpet, ceiling panels that light nothing visibly. `16-door-C-inside.png`, `17-lobby.png`.
- [BROKEN, major perf] Looking from the gaming hall out through the lobby doors toward City 2: 2665 draw calls / 1.82M triangles (vs ~260 / 0.5M facing the other way). `19-lobby-back.png`.
- Note: `casinoCars.js` was edited at 17:06 (after the build) with a fix comment about GLB vertex colours rendering the cars black; needs a rebuild to confirm.
- Infra note: one headless load timed out (page `goto` > 180 s) and each boot is slow on this machine (a `next dev` server was also running).

### 3. Table games (rocky_03_tables; roulette t-19 ~(886,12.2,36), blackjack t-17 ~(886,12.2,8.6), poker t-18 ~(886,12.2,22))
- [LIKED] "SIT" / "STAND UP" prompt on key 1 works at all three table types, standing up puts you back cleanly; table colliders stop you walking through. NPC name tags ("Sofia - Croupier"). `20-roulette-prompt.png`, `21-roulette-seated.png`.
- [MISSING, blocker] No game at any table: seated + [I] does nothing in the tested build (no panel, no message, no bets, no chips). Ball never lands, wheel never spins. `22-blackjack-seated-I.png`.
- [BROKEN, major] 3 of the 4 poker tables have no dealer and no players (only `pokers[0]` is staffed in `casinoNpcs.js`); t-18 is dead. `23-poker-table.png`, `21-poker-seated.png`.
- [BROKEN, major] Seated pose: stools are ~0.95 m from the table edge so nobody can reach it; legs stick straight out horizontally into the table pedestal (player and NPCs), hands wave in the air, NPC skirts/lower bodies run through the stool. `23-blackjack-table.png`, `26-players-side.png`, `25-dealer-closeup.png`.
- [UGLY, minor] Felt has no betting boxes/text; roulette layout has no numbers or 0 labels; "bet limit plate" is a blank yellow card, so minimum bet is unknown. No cards ever on the felt. `23-roulette-table.png`, `25-dealer-closeup.png`.
- [UGLY, minor] Dealers wear a green cap with striped shirt (reads as referee/convict). `25-dealer-closeup.png`.
- [BROKEN, minor] Chairs/stools have no collider: you walk straight through the stool row up to the table.
- [UGLY, major] Cashier-side room is a huge bare black box (one column, nothing to see). `27-floor-overview.png` (camera (860,18,-30)).
- [MISSING] HUD shows CASH $0 and no chips; Rocky starts broke with no hint where to get money.
- Perf at tables: 136-302 draw calls, 320k-580k tris.

### Environment note for the main session
- Machine had ~0.5 GB free RAM. Leftover headless Chrome/node from an earlier session (27-11, scratchpad `278ecef3...`, PIDs 17564/19020/10400/3172) still burn CPU; I did not kill them. Game boot to "entered" took ~190 s in this state.

### 4. Bar and slots (rocky_04_bar; bar stool-7 ~(916,12.2,67), slots ~(934,12.2,-42))
- [BROKEN, major] Bar stools are 0.78 m high but registered as 0.5 m seats: seated people sink into them, the red seat sticks out through the patron's back/torso; legs stick straight out in the air. `33-bar-drinkers.png` (~(912,12.9,74)), `30-bar-seated.png`.
- [MISSING, blocker] No ordering at the bar: sit + [I] gives nothing, bartender cannot be talked to, no menu, no glass in Rocky's hand, no drinking. Only NPCs hold glasses. `30-bar-I.png`.
- [BROKEN, minor] Bar stools have no collider (stand inside them) and the bartenders' gate lets any punter walk behind the counter. `30-bar-prompt.png`, `32-bartender.png`.
- [UGLY, minor] Back bar is one flat pale-grey board with tiny sparse bottles; neon "card suits" on the walls read as random blobs/arrows. `32-bartender.png`, `31-bar-wide.png`. [LIKED] pink BAR sign readable, not mirrored; bartenders shake/pour.
- [MISSING, blocker] Slot screens/toppers are solid colour squares: no reels, symbols, paytable, price, or play. `34-slot-prompt.png`, `34-slot-side.png`.
- Slot bank colliders stop you walking through (walkTo into row stuck at x=925.2).

### 5. Cashier, slot seat, stairwell (rocky_05_cash_stairs)
- [MISSING, blocker] Cashier: three clerks, no way to cash in. [I] at the window does nothing in this build; no sign "CASHIER", no cage/glass, CASH stays $0. `43-cashier-clerk-side.png`, `45-cashier-front.png` (window world ~(877,12.2,-36)). (Wiring exists in `gameplay/casino/core.js`, newer than the build.)
- [BROKEN, minor] Clerks stand about 3.3 m behind their counter (local z 11.5 vs counter 8.2), and a customer can stroll round into the staff room behind them (via lobby door world (866,-16)). `43-cashier-clerk-side.png`.
- [BROKEN, major] No railing round the stair openings on the first floor: walking sideways from (884,19.6,-25) to (884,-20) drops you into the stairwell (y 19.65 -> 15.9). `47-stairwell-fall.png`.
- [BROKEN, major camera] Seated at a slot machine the chase camera jams into the back of Rocky's head, which fills the screen; legs go straight into the cabinet. `40-slot-seated.png`, `41-slot-seated-side.png` (~(934.5,12.2,-42)).
- Slot seat works when approached from beside the stool.
- [BROKEN perf, major] Camera (886.5,14.8,-31) looking -x through the casino: 2449 draw calls / 1.54M tris. `45-cashier-front.png`.

### 6. Stairs, nightclub, booths, lounge, high-limit (rocky_06_club)
- [LIKED] Stairs climb smoothly with plain W, head-on or from the side (y 12.25 -> 19.65), world (877.5..892,-20). But the first step is only ~0.8 m from the lobby/gaming wall, no handrail, no "Nightclub upstairs" sign. `50-first-floor-arrive.png`.
- [LIKED] Nightclub: rainbow animated dance floor, CLUB and DJ signs readable, four showgirls dancing on stage with poles. `51-club-dancefloor.png`, `52-stage.png`. Stage collider holds (cannot rush the stage).
- [MISSING, blocker] Booths: sit works, but no dancer comes, no price, no pay, no tip; [I] does nothing. `54-booth-seated.png`, `55-booth.png` (~(889,19.7,-57)).
- [MISSING, major] Nobody on the dance floor, no crowd, booths empty; the club is a huge empty black hall with pillars. `56-club-wide.png`.
- [UGLY, minor] DJ's anchor is inside the desk footprint (only chest up visible, legs buried). `53-dj.png`.
- [BROKEN, major] Lounge sofa/patron at local (42,-3) sits on top of the stair-B opening (hole x 37.9..42.1, z -4.3..7.2): sofa, table and a drinking guest hang over the stairwell. World about (888,19.6,52). `58-lounge.png`, `57-lounge-seated.png`.
- [BROKEN, minor] Lounge sofa could not be sat on when approached from its side (solid collider leaves seat 1.57 m away, prompt radius 1.5). `57-lounge-seated.png` (876,19.7,53.6).
- [MISSING, major] High-limit room: no sign, rope, doorman, minimum bet or play; High Roller can be named but not talked to. `59-highlimit.png`, `60-high-roller.png` (~(929,19.6,52)). The "Lounge Crooner" is not in the lounge and does not sing (he is seated at ground-floor poker t-3 per `casinoNpcs.js`).

### 7. People and lounge (rocky_07_npcs)
- [BROKEN, major] Walking NPCs (guards, waitresses, wanderers) walk straight THROUGH the columns: over 60 s game time, 8 different walkers entered a column footprint (about 16% of all moving samples). Cause: `WANDER_X`/`WANDER_Z` grid and `SECURITY_ROUTES`/`WAITRESS_LOOPS` points lie exactly on `COLUMNS` (x -7,7,21,35; z -45,-33,-21,-9) in `casinoNpcs.js`. `61-npc-in-column.png` (~(930,12.2,55)).
- [BROKEN, major] Confirmed lounge sofa + guest hanging over stair-B opening. `63-sofa-over-stairs.png` (~(888,19.6,52)). Stair-B itself is still climbable. `62-stairB-top.png`.
- Lounge sofa sit works from the front; legs stick straight out through the air. `65-lounge-sofa-side.png`.
- "Lounge Crooner" sits silently at ground-floor poker t-3 (~(936,12.2,38)): no mic, no song, no lounge. `66-crooner-poker.png`.

### 8. Car park, leaving, night (rocky_08_carpark)
- Walk-in through the portal, down the lanes and up stair-P to the lobby all work with W (y 8.65 -> 12.25). Leaving: lobby, centre door, forecourt, ramp down, no snags.
- [UGLY, major] From the road the portal looks like a closed blank grey garage door; you cannot tell it is open. `70-portal-approach.png` (world 813,8.6,56).
- [UGLY/BROKEN, major] Car park interior is a flat untextured grey/tan void: ceiling, walls and floor same tone, no signage, bay numbers, exit/stairs signs hard to find. `71-carpark-inside.png`, `74-carpark-wide.png`. All parked cars black. `72-carpark-aisle.png`, `73-parked-cars.png`.
- [BROKEN, major] Stair-P opening in the lobby has no railing: walking sideways from (873,-4) drops you into it (y 12.25 -> 10.7). `76-stairP-side.png`.
- [MISSING, blocker for valet flow] No car park attendant, key hand-over, ticket or "bring my car"; Rocky has no car of his own there.
- [BROKEN, major] At night (F6) the gaming hall is nearly pitch black: floor, columns and people barely visible, indoor lighting follows the sun. `80-night-inside.png` (~(866,12.2,10)).
- [LIKED] Night exterior: lit windows, neon bands and the big sign look great. `79-night-exterior.png`. Parked cars become black cut-outs.

### 9. Driving, valet, doorman, perf (rocky_09_drive)
- [LIKED] A spawned pickup drives up the ramp (y 8.63 -> 12.22) and in through the car-park portal without snagging. `90-drive-ramp-top.png`, `91-drive-carpark.png`.
- [BROKEN, major] "Valet" and "Valet Ticket Desk" stand INSIDE the lobby beside the side doors (local z 25.8, facade is z 28), with no desk mesh at all (`casino.js` builds none for VALET.desk/ticketDesk). Nobody greets cars at the kerb. `94-valet-closeup.png` (~(859,12.2,-4)).
- [MISSING, blocker] [I] at the valet and at the doorman does nothing (no dialogue, no key hand-over). `92-valet-I.png`.
- [BROKEN, major camera] Walking up to the front wall under the porte-cochere, the chase camera goes into the canopy and the whole screen turns flat gold. `92-valet-I.png` (player (856.5,12.2,-4)); magenta version `06-dropoff.png`.
- Colliders hold: limo (stop x=847.5), outer front wall (x=856.3).
- Perf proxy (same loaded machine, relative only): forecourt facing casino 291 calls / 525k tris / 53 ms; facing City 2 2765 / 1.83M / 143 ms; gaming floor facing back 200 / 400k / 65 ms; gaming floor facing City 2 (through walls) 2661 / 1.81M / 127 ms; club 123 / 371k / 67 ms. City 2 is drawn even from deep inside the closed casino.

### 10. Restaurant, side exit, slot hall, lift (rocky_10_rest)
- [MISSING, major] Restaurant is completely empty: no tables, chairs, diners, waiter or menu. `96-restaurant.png`, `97-restaurant-wide.png` (~(867,12.2,56)).
- [BROKEN, minor] Stray gold door-frame posts stand in the middle of the floor at ~(870.9,12.2,50.1) and ~(883.2,12.2,50.1): the facade frame filter `/^(front|restaurant|exit)/` in `casino.js` also matches `restaurant-gaming` and treats it as a side door. `97-restaurant-wide.png` (the (870.9) post).
- [MISSING, minor] No lift cab or doors at the lift anchor; no roof terrace. `100-lift-lobby.png` (also 2530 calls / 1.69M tris from there).
- Side exit (west) and restaurant front door let you walk out cleanly. `98-side-exit.png`.
- [UGLY, minor] 120 slot cabinets are good in number but identical dark blocks with one flat colour panel. `99-slot-hall.png`.

## Not checked / limits of this run
- Sound/music (headless, cannot hear). Real frame rate (machine was memory-starved; ms figures are relative only).
- Source edited after the 16:56 build (cashier/chips/[I] core, player.js, Hud.jsx, car colour fix): re-test after rebuild.
- Chase-camera screenshots taken right after a long teleport sometimes show only sky (`01-road-start.png`, `67-night-forecourt.png`, `78-night-forecourt.png`): treated as a harness artefact, not reported as a bug.
- Once, the SIT prompt at a slot stool next to an occupied one did not seat on key 1 (`34-slot-seated.png`); retry from beside the stool worked. Not reproduced.
