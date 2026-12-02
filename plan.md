# plan.md - Casino build, broken into small tasks

Owner decisions (locked): classic low-poly bodies and classic puppet animations first (Polyfork bodies later);
fast option first; no drunk meter (drinking animation only); valet = fade and teleport; light loss warning (no hard limit);
all cars (front and lot) are props; one drivable car = the player's own, handed to the valet. Games: roulette, blackjack, slots, three-card poker + hold'em. No hotel tower.

## Rules so agents do not stall (every task below follows them)
1. One concern per task. Target 10-20 tool calls, one agent, one small set of files.
2. WRITE the first file within the first 5 tool calls; save as you go. A stall must never lose all work.
3. Disjoint file ownership (listed per task). Never edit another task's files; ask the main session.
4. No `next build`, no git stash/checkout/reset, no rm (move to models_original/). Main session builds, screenshots, pushes, deploys.
5. Read `src/engine/world/casinoLayout.js` (the single source of truth for coordinates) instead of exploring the world.
6. Each task ends with: files changed, tests run, what is unverified. Tests: one small vitest per task; run only that file plus neighbours.
7. If a task has no output after ~10 min, the main session checks it with ListAgents and re-splits it.

## Status key: DONE / RUNNING / TODO (dep = depends on)

### Wave 1 (parallel, no dependencies)
| id | task | owner files | status |
|---|---|---|---|
| W1-A | Site, shell, parking podium + ramp, exterior, casinoLayout.js (all anchors) | world/casino.js, world/casinoLayout.js, wiring lines in world/index.js + pad/road registration, tests/unit/casino.test.js | RUNNING |
| W1-B | Casino animations, hand props, 16 costumes, player drink pose | agents/puppet.js, jobs.js (CASINO_COSTUMES), casinoPoses.js, player/lowPolyCharacter.js | DONE |
| W1-C | Game maths (roulette, blackjack, slots 3/5, three-card, hold'em, chips, limits) | gameplay/casino/* | DONE |
| W1-D | 9 luxury car GLBs + manifest + credits | public/models/luxury/*, CREDITS_CASINO.md | DONE |

### Wave 2 (starts when W1-A has delivered casinoLayout.js; tasks are independent of each other)
| id | task | owner files | dep | acceptance |
|---|---|---|---|---|
| W2-1 | Floor + wall materials, ceilings, interior lighting, neon strips and signs inside (gaming floor, bar, club) | world/casinoInterior.js (lights/decor only) | W1-A | lights stay within the lamp pool budget; test counts lights |
| W2-2 | Table fixtures: roulette (wheel + layout), blackjack (felt, chip trays, card shoe), poker tables, chairs/seats | world/casinoTables.js | W1-A | one Batch per material; seats match layout.seats; colliders |
| W2-3 | Slot machine rows (instanced, ~120) with screens/lights + stools | world/casinoSlots.js | W1-A | instanced draw call count asserted |
| W2-4 | Bar counter, back shelves with bottles, stools, taps; nightclub stage, DJ booth, dance floor lights, booths/sofas | world/casinoBar.js, world/casinoClub.js | W1-A | anchors from layout used; colliders |
| W2-5 | Display cars: place the 9 luxury GLBs (front forecourt + underground slots), load once, instance/clone, ground-snap | world/casinoCars.js | W1-A, W1-D | slot count matches layout; no overlaps; tris budget |
| W2-6 | Casino NPC roster: spawn dealers, gamblers (sit and play), bartender, waitresses, dancers, DJ/crooner, security patrol, doorman, cashier, high roller, with Puppet + casinoPoses animations, simple brain (idle/walk routes), player-distance LOD (only nearby animate fully) | agents/casinoNpcs.js | W1-A, W1-B | NPC cap constant; positions from layout; no NaN over 60 s sim test |
| W2-7 | Seating: player can sit on stools/chairs/sofas/slot stools (reuse seats.js + sit.js), anchor registration | world/seats.js (casino entries only), gameplay/sit.js (only if needed) | W1-A | each seat reachable and sits at the right height |

### Wave 3 (interaction systems and UI; each independent once its inputs exist)
| id | task | owner files | dep | acceptance |
|---|---|---|---|---|
| W3-1 | Cashier + chips + wallet wiring (real `ats.wallet` adapter, cash-in/out panel, HUD chip line, save/restore in localStorage, loss-warning toast) | gameplay/casino/wallet.js, components/CasinoCashier.jsx, small Hud line | W1-C, W2-6 | wallet debit/credit tests; chips persist |
| W3-2 | Roulette UI: betting table panel, wheel + ball animation, results, history | components/CasinoRoulette.jsx, world/casinoRouletteFx.js | W1-C, W2-2, W3-1 | bets locked before spin; payouts match engine |
| W3-3 | Blackjack UI: hand panel, dealt cards on the felt, actions (hit/stand/double/split/insurance), dealer NPC deals | components/CasinoBlackjack.jsx | W1-C, W2-2, W3-1 | legal actions only; hole card hidden |
| W3-4 | Slots UI: reels panel, spin animation, paytable, lever pull + win lights | components/CasinoSlots.jsx | W1-C, W2-3, W3-1 | stops match engine result |
| W3-5 | Poker UI: three-card (ante/play/pair-plus) and hold'em vs the crooner NPC | components/CasinoPoker.jsx | W1-C, W2-2, W3-1 | illegal moves impossible |
| W3-6 | Bar: talk to bartender, drink menu (~12 drinks, prices), drink appears in hand, drinking animation, waitress delivers to seat | gameplay/casino/bar.js, components/CasinoBar.jsx | W1-B, W2-4, W3-1 | pays from wallet; animation plays; no drunk meter |
| W3-7 | Personal dance: pay the dancer, go to booth, timed dance with progress bar, tip option | gameplay/casino/dance.js, components/CasinoDance.jsx | W1-B, W2-4, W3-1 | price tiers; dancer returns to stage after |
| W3-8 | Valet: hand over key (fade + teleport to lot slot), car stored (persist), "bring my car" request (fade, appears at drop-off), drive it yourself from the lot, small tip | gameplay/casino/valet.js, components/CasinoValet.jsx | W1-A, W2-6 | state machine test; persists across reload |
| W3-9 | Interaction wiring: casino prompts (E to play/sit/talk), distance checks, input keys, store keys | gameplay/casino/index glue, input.js lines | W3-1..8 | no key clashes with existing input |

### Wave 4 (polish and release)
| id | task | owner files | dep |
|---|---|---|---|
| W4-1 | Casino audio: ambience, slot jingles, chip clinks, roulette ball, crowd, music in the club | audio/casinoSound.js, audio.js hook | W2, W3 |
| W4-2 | Credits screen entry for CC BY models (Polyfork cars) | components/ credits or CREDITS.md merge | W1-D |
| W4-3 | Performance pass: draw calls, NPC LOD, interior visibility (hide interior when far) | world/casino*.js tuning only | W2, W3 |
| W4-4 | Main-session QA: build, screenshots (exterior, lobby, floor, bar, club, car park, each game), fix list | tests/uat/casino_views.mjs | all |
| W4-5 | Fix rounds (bugs from QA), then push + deploy (only when the owner says so) | as needed | W4-4 |

## Main-session steps between waves
1. Read the agents' reports; confirm contracts (names/shapes in casinoLayout.js and the exported APIs).
2. `npx next build`; run the casino unit tests; take a few screenshots; fix or re-assign.
3. Only then start the next wave. Commit when the owner asks. Deploy only when asked.

## Other open items (not casino)
- Deploy the Hud.jsx fix (page crashed when any sensor was mounted on the drone and flown). Fix is in the working folder, not live.
- Dredge boat: could not screenshot it (tab crashed on first shot; find out if it is the script or the boat). Three hub bridges are too low for the boat (deck 2.28 m above water): decide whether to raise them about 1.5 m.
- Persistence test: hand-diggable shallow underwater deposits no longer spawn. Decide whether to restore them.
- Farms: 2 farms instead of 3 after the river fix; roads test may need at least 3.
- Re-check RAVI height, City 2 overbridge width and the farm river areas in the live build.
- Known failing tests (not from recent work as far as known): cityInfill, fleet mining-area, glossary lidar, map2Design waterfall + 3 s grid, persistence pickaxe.
- Credits: Polyfork CC BY credit lines for skins/cars must be shown in the game.
